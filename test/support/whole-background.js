// Easel's background script, loaded the way Chrome loads it, with a made-up Chrome around it. Shared by the extension-only-background tests.
// Easel as an extension (extension-only/): no key in its manifest, nothing that reaches a
// server on this computer, and no key for any AI service. Its background script is loaded
// here the way Chrome loads it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '../..');
const EXT = path.join(ROOT, 'extension-only');
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');
// Everything Easel ships in the folder except the checked-in pdf.js.
const shipped = () => fs.readdirSync(EXT, { recursive: true }).map(String).filter((f) => !f.startsWith('vendor') && /\.(m?js|json|html|css)$/.test(f));
const vm = require('node:vm');
const { EaselApi } = require('../../extension-only/lib/api');
const { chromeArea, indexedArea } = require('../../extension-only/lib/storage');
const { event, fakeStorage, fakeIndexedDB, backgroundFiles, asModule, timer, plain } = require('./background');
const { fakeOpenAI, said, asked: lookedUp } = require('./fake-openai');
const CANVAS = 'https://school.instructure.com';
// A small PDF written by hand: one page of lines, set in Helvetica.
function makePdf(lines) {
  const objects = [];
  const add = (body) => objects.push(body) && objects.length;
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const text = `BT /F1 12 Tf 72 720 Td ${lines.map((l, i) => `${i ? '0 -16 Td ' : ''}(${l}) Tj`).join(' ')} ET`;
  const stream = add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  const page = add(`<< /Type /Page /Parent 4 0 R /MediaBox [0 0 612 792] /Contents ${stream} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`);
  add(`<< /Type /Pages /Kids [${page} 0 R] /Count 1 >>`);
  const catalog = add('<< /Type /Catalog /Pages 4 0 R >>');
  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => { const at = out.length; out += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
let pdfReader = null;
// hold(url): a promise a request to Canvas waits for, to catch a read while it is under way.
async function background(routes, { allowed = () => true, openai = null, hold = null, helperMs = 8000, helper = 'granted', kept = {} } = {}) {
  if (!pdfReader) {
    // On loading in Node, pdf.js notes that it cannot draw here. Easel only reads text.
    const { log, warn } = console;
    console.log = console.warn = () => {};
    try { pdfReader = (await import('../../extension-only/lib/pdf-text.mjs')).pdfText; } finally { Object.assign(console, { log, warn }); }
  }
  const calls = [];
  const changed = event();
  const local = fakeStorage(changed, 'local');
  await local.set(kept); // what was in the browser's storage before this background script started
  const session = fakeStorage(changed, 'session'); // gone when the browser closes
  const indexedDB = fakeIndexedDB();
  const onMessage = [];
  const onClicked = [];
  const onInstalled = [];
  const onConnect = [];
  const native = [];
  const nativePorts = []; // the helper as a long-lived connection, for Ask Easel and the sign-in: a test answers these itself
  const tabs = { open: [], created: [], updated: [], closed: [], heard: new Set() };
  // One end of a port: what was posted to it, and the listeners the other end would call.
  const makePort = (extra = {}) => {
    const port = { posted: [], disconnected: false, messageListeners: [], disconnectListeners: [], ...extra };
    port.postMessage = (m) => { if (port.disconnected) throw new Error('Attempting to use a disconnected port object'); port.posted.push(plain(m)); };
    port.disconnect = () => { port.disconnected = true; };
    port.onMessage = { addListener: (fn) => port.messageListeners.push(fn) };
    port.onDisconnect = { addListener: (fn) => port.disconnectListeners.push(fn) };
    return port;
  };
  // The helper's end of a connection. A single thing asked ('ask') is answered by chrome.helper and counted in
  // `native`, as with sendNativeMessage: only the connection it goes over is one that Easel can let go of.
  const makeHelperPort = (name) => {
    const port = makePort({ name });
    const post = port.postMessage;
    port.postMessage = (m) => {
      post(m);
      if (m.cmd !== 'ask') return nativePorts.push(port);
      native.push([name, m]);
      return Promise.resolve().then(() => chrome.helper(m)).then((answer) => {
        if (!port.disconnected) port.messageListeners.forEach((fn) => fn(answer));
      }, () => port.disconnectListeners.forEach((fn) => fn()));
    };
    return port;
  };
  const needsHelperPermission = (call) => { if (!chrome.granted.includes('nativeMessaging')) throw new Error(`'runtime.${call}' is not available in this context.`); };
  const chrome = {
    runtime: { id: 'easel-only', getURL: (p) => `chrome-extension://easel-only/${p}`, onMessage: { addListener: (fn) => onMessage.push(fn) },
      getManifest: () => JSON.parse(read('manifest.json')),
      onConnect: { addListener: (fn) => onConnect.push(fn) },
      onInstalled: { addListener: (fn) => onInstalled.push(fn) },
      // The two calls that reach a helper are there only for a background script that has them (chrome.bound),
      // and they work only while Chrome counts the permission as given (chrome.granted).
      get connectNative() { return chrome.bound ? (name) => { needsHelperPermission('connectNative'); return makeHelperPort(name); } : undefined; },
      get sendNativeMessage() {
        return chrome.bound ? async (name, message) => { needsHelperPermission('sendNativeMessage'); native.push([name, message]); if (!chrome.helper) throw new Error('Specified native messaging host not found.'); return chrome.helper(message); } : undefined;
      },
      reload: () => { chrome.reloaded = (chrome.reloaded || 0) + 1; } },
    action: { onClicked: { addListener: (fn) => onClicked.push(fn) } },
    // A site Chrome may read, or the permission to talk to a helper program.
    permissions: { contains: async (what) => (what.permissions ? what.permissions.every((p) => chrome.granted.includes(p)) : allowed(what.origins[0])),
      // The sites Chrome has allowed, and those given back.
      getAll: async () => ({ permissions: [...chrome.granted], origins: [...chrome.origins] }),
      remove: async (what) => {
        chrome.removed.push(...(what.origins || []));
        chrome.origins = chrome.origins.filter((o) => !(what.origins || []).includes(o));
        chrome.takenBack.push(...(what.permissions || []));
        chrome.granted = chrome.granted.filter((p) => !(what.permissions || []).includes(p));
        return true;
      } },
    // Talking to the helper, as Chrome sees it. granted: the student said yes (true here unless a test says
    // otherwise: 'never' for a student who has not been asked, 'withdrawn' for one Chrome no longer counts,
    // 'late' for a yes given while this background script was already running, which then lacks the two calls).
    granted: helper === 'granted' || helper === 'late' ? ['nativeMessaging'] : [],
    bound: helper === 'granted' || helper === 'withdrawn',
    takenBack: [],
    origins: ['https://*.instructure.com/*', 'https://*.inscloudgate.net/*'],
    removed: [],
    storage: { local, session, onChanged: changed },
    // A tab that was opened is known by its number: 1 for the first, and so on.
    tabs: { query: async () => tabs.open, create: async (t) => ({ id: tabs.created.push(t.url), windowId: 1 }), update: async (id, t) => tabs.updated.push([id, t]), remove: async (id) => { tabs.closed.push(id); },
      onUpdated: { addListener: (fn) => tabs.heard.add(fn), removeListener: (fn) => tabs.heard.delete(fn) }, onRemoved: { addListener() {}, removeListener() {} } },
    windows: { update() {} },
  };
  const fetch = async (url, options = {}) => {
    // OpenAI is reached only where a test has a stand-in for it (test/support/fake-openai.js).
    if (/^https:\/\/[^/]*openai\.com\//.test(url)) {
      assert.ok(openai, `nothing is to reach OpenAI here: ${url}`);
      return openai.fetch(url, options);
    }
    calls.push(url);
    assert.equal(options.method, undefined, 'Canvas is only ever read with GET');
    if (hold) {
      // A request that is dropped while it waits ends there, as a real one does.
      const held = hold(url);
      const signal = options.signal;
      if (held && signal) await Promise.race([held, new Promise((resolve, reject) => { if (signal.aborted) reject(signal.reason); else signal.addEventListener('abort', () => reject(signal.reason), { once: true }); })]);
      else await held;
    }
    const route = Object.keys(routes).find((r) => url === CANVAS + r || url === r);
    if (!route) return new Response(JSON.stringify({ errors: [{ message: 'The specified resource does not exist.' }] }), { status: 404 }); // as Canvas says it
    const answer = typeof routes[route] === 'function' ? routes[route]() : routes[route];
    return answer instanceof Response ? answer : new Response(JSON.stringify(answer), { headers: { 'Content-Type': 'application/json' } });
  };
  const waits = [];
  const context = vm.createContext({ chrome, indexedDB, fetch, pdfText: pdfReader, URL, URLSearchParams, AbortController, Response, Blob, TextEncoder, TextDecoder, DecompressionStream, AbortSignal, crypto, atob, btoa, structuredClone, console,
    setTimeout: (run, ms, ...rest) => { waits.push(ms); return timer(run, ms === 8000 ? helperMs : ms, ...rest); }, clearTimeout });
  const given = new Set(Object.getOwnPropertyNames(context));
  const defined = new Map();
  for (const file of backgroundFiles()) {
    vm.runInContext(asModule(file), context, { filename: file });
    for (const name of Object.getOwnPropertyNames(context)) {
      if (given.has(name)) continue;
      if (defined.has(name)) assert.equal(context[name], defined.get(name), `${name} is defined a second time by ${file}`);
      else defined.set(name, context[name]);
    }
  }
  const page = { id: 'easel-only', url: 'chrome-extension://easel-only/pages/dashboard.html#todo' };
  // Resolves with the answer, or with undefined when no listener took the message.
  const send = (msg, sender = page) => new Promise((resolve) => {
    const taken = onMessage.map((fn) => fn(msg, sender, (answer) => resolve(plain(answer)))).some((r) => r === true);
    if (!taken) resolve(undefined);
  });
  // The dashboard page's side: the same storage, seen through lib/api.js.
  const storage = { kept: chromeArea(local), cache: indexedArea('easel', indexedDB) };
  // A page opens a port to the background script, as the dashboard does for Ask Easel.
  const connect = (name, sender = page) => { const port = makePort({ name, sender }); onConnect.forEach((fn) => fn(port)); return port; };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 120));
  // The tab opened last goes to an address, and what the settings page is told after that.
  const arrive = async (url) => {
    for (const fn of [...tabs.heard]) fn(tabs.created.length, { status: 'loading', url });
    await settle();
    return send({ type: 'ai-status' });
  };
  return { calls, send, connect, arrive, settle, waits, storage, local, session, chrome, native, nativePorts, tabs, onClicked, onInstalled, page, api: () => new EaselApi(storage), names: [...defined.keys()] };
}
// What the settings page is told about ChatGPT where it was never connected.
const NO_CHATGPT = { signedIn: false, planUse: false, email: null, known: false, signingIn: false, welcomed: false, models: null,
  origins: ['https://auth.openai.com/*', 'https://api.openai.com/*', 'http://127.0.0.1/*'], usagePage: 'https://chatgpt.com/settings/usage' };

const soon = new Date(Date.now() + 26 * 3600e3).toISOString();
const canvasRoutes = () => ({
  '/api/v1/courses?enrollment_state=active&include[]=term&include[]=total_scores&per_page=100': [{ id: 10, name: 'Intro Biology', course_code: 'BIO 101', enrollments: [{ type: 'student', computed_current_score: 88 }] }],
  '/api/v1/courses/10/assignment_groups?per_page=100': [{ id: 1, name: 'Labs', group_weight: 0 }],
  '/api/v1/courses/10/assignments?include[]=submission&include[]=checkpoints&include[]=sub_assignment_submissions&per_page=100': [
    { id: 100, name: 'Lab report', points_possible: 50, due_at: soon, assignment_group_id: 1, html_url: `${CANVAS}/courses/10/assignments/100`, submission_types: ['online_upload'], description: '<p>Write it up.</p><script>alert(1)</script>' },
    { id: 101, name: 'Extra credit quiz', points_possible: 5, assignment_group_id: 1, submission_types: ['online_quiz'] }],
  '/api/v1/courses/10?include[]=syllabus_body': { syllabus_body: '<p>Welcome.</p><a href="/courses/10/files/7/download">Syllabus (PDF)</a>' },
  '/api/v1/courses/10/files/7': { display_name: 'syllabus.pdf', size: 900, updated_at: 'v1', url: `${CANVAS}/files/7/download` },
  '/files/7/download': () => new Response(makePdf(['The final exam is on December 14 at 9 am.'])),
  '/api/v1/courses/10/assignments/100?include[]=submission&include[]=checkpoints': { id: 100, name: 'Lab report', points_possible: 50, description: `<p>Full instructions. Use the <a href="${CANVAS}/courses/10/files/8">template</a>.</p>`, rubric: [] },
  '/api/v1/courses/10/files/8': { display_name: 'template.txt', size: 9, url: 'https://files.inscloudgate.net/8' },
  'https://files.inscloudgate.net/8': () => new Response(Buffer.from('Template.'), { headers: { 'Content-Type': 'text/plain' } }),
});
// What Easel keeps in the browser: its own names in chrome.storage.local and session, and the database.
const keptNow = async (ext) => [...[...ext.local.held.keys()].filter((k) => k.startsWith('easel')), ...[...ext.session.held.keys()].filter((k) => k.startsWith('easel')),
  ...(await ext.storage.cache.keys()).map((k) => `cache/${k}`)].sort();
const claudeHelper = (extra = {}) => (message) => {
  if (message.cmd === 'status') return { ok: true, helper: 3, claude: true, signedIn: true };
  if (message.cmd === 'forget') return extra.forget ? extra.forget() : { ok: true, forgotten: true };
  if (message.kind === 'grades') return { ok: true, json: { found: true, basis: 'percent', categories: [{ name: 'Labs', weight: 100, groups: ['Labs'] }], scale: [] } };
  return { ok: true, json: { summary: `Summary ${message.prompt.length}`, steps: ['Do it'], headsUp: '' } };
};
const chatSays = async (ext) => {
  const port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'What is due?' }));
  await ext.settle();
  return port.posted.map((e) => e.message).join(' ');
};

module.exports = { assert, fs, path, ROOT, EXT, read, shipped, vm, EaselApi, chromeArea, indexedArea, fakeOpenAI, said, lookedUp, CANVAS, plain, makePdf, backgroundFiles, background, NO_CHATGPT, soon, canvasRoutes, keptNow, claudeHelper, chatSays };
