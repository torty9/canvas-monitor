// Easel as an extension (extension-only/): no key in its manifest, nothing that reaches a
// server on this computer, and no key for any AI service. Its background script is loaded
// here the way Chrome loads it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const EXT = path.join(ROOT, 'extension-only');
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');
// Everything Easel ships in the folder except the checked-in pdf.js.
const shipped = () => fs.readdirSync(EXT, { recursive: true }).map(String).filter((f) => !f.startsWith('vendor') && /\.(m?js|json|html|css)$/.test(f));

test('the manifest: what it asks for, and nothing that reaches a server on this computer', () => {
  const manifest = JSON.parse(read('manifest.json'));
  // No key: a copy loaded from this folder gets an id of its own, and cannot write over the data of the Easel from the store.
  assert.equal(manifest.key, undefined);
  assert.equal(manifest.name, 'Easel (extension-only)');
  // Nothing in it knows a page on localhost or any page outside Canvas.
  const hosts = [...manifest.host_permissions, ...(manifest.optional_host_permissions || [])];
  assert.deepEqual(manifest.host_permissions, ['https://*.instructure.com/*', 'https://*.inscloudgate.net/*']);
  // The one address on this computer it may ever be allowed is where OpenAI's sign-in comes back to (lib/chatgpt.js):
  // asked for when the student connects ChatGPT, never at install, and nothing is fetched from it.
  assert.deepEqual(manifest.optional_host_permissions, ['https://*/*', 'http://127.0.0.1/*']);
  assert.ok(!hosts.some((h) => /localhost|anthropic|claude|openai/i.test(h)), hosts.join(' '));
  assert.equal(manifest.content_scripts, undefined);
  // At install it asks for storage and nothing else. Talking to Easel's helper is asked for when the student sets up Claude.
  assert.deepEqual([manifest.permissions, manifest.optional_permissions], [['storage'], ['nativeMessaging']]);
  assert.equal(manifest.minimum_chrome_version, '120');
  // Scripts only from the extension itself, nothing to embed or be embedded in; connections only over https
  // (a school's Canvas can be on any domain, which the host permissions decide, not this line).
  const csp = Object.fromEntries(manifest.content_security_policy.extension_pages.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1).join(' ')]));
  assert.deepEqual([csp['default-src'], csp['script-src'], csp['object-src'], csp['base-uri'], csp['frame-ancestors'], csp['connect-src']], ["'self'", "'self'", "'none'", "'none'", "'none'", 'https:']);
  for (const file of shipped()) {
    const source = read(file);
    assert.doesNotMatch(source, file === 'manifest.json' || file === 'lib/chatgpt.js' ? /:4747|com\.easel\.launcher/ : /:4747|127\.0\.0\.1|com\.easel\.launcher/, file);
    assert.doesNotMatch(source, /https?:\/\/localhost/, file);
    // No API key anywhere. Claude is Claude Code on this computer, through the helper, and never Anthropic directly.
    assert.doesNotMatch(source, /api\.anthropic\.com|x-api-key|sk-ant-|anthropic-version|sk-proj-|OPENAI_API_KEY/i, file);
    // ChatGPT is the student's own plan after a sign-in on OpenAI's page; one file talks to OpenAI, and only to these two hosts.
    if (file !== 'lib/chatgpt.js' && file !== 'pages/privacy.html') assert.doesNotMatch(source, /openai\.com/, file);
  }
  // Every file the manifest and the pages name is in the folder.
  for (const file of [manifest.background.service_worker, ...Object.values(manifest.icons)]) assert.ok(fs.existsSync(path.join(EXT, file)), file);
  for (const page of shipped().filter((f) => f.endsWith('.html'))) {
    for (const m of read(page).matchAll(/(?:src|href)="([^"#:]+)"/g)) assert.ok(fs.existsSync(path.join(EXT, path.dirname(page), m[1])), `${page} names ${m[1]}`);
  }
});

// ----- the background script, loaded the way Chrome loads it -----

const vm = require('node:vm');
const { EaselApi } = require('../extension-only/lib/api');
const { chromeArea, indexedArea } = require('../extension-only/lib/storage');
const { fakeOpenAI, said, asked: lookedUp } = require('./support/fake-openai');

const CANVAS = 'https://school.instructure.com';
const plain = (value) => JSON.parse(JSON.stringify(value));

// chrome.storage.local: values are kept as JSON, and get(null) answers with everything.
function fakeChromeStorage() {
  const held = new Map();
  const list = (keys) => (keys == null ? [...held.keys()] : [].concat(keys));
  return {
    held,
    get: async (keys) => Object.fromEntries(list(keys).filter((k) => held.has(k)).map((k) => [k, JSON.parse(held.get(k))])),
    set: async (values) => { for (const [k, v] of Object.entries(values)) held.set(k, JSON.stringify(v)); },
    remove: async (keys) => { for (const k of list(keys)) held.delete(k); },
  };
}
// IndexedDB, as far as the storage layer uses it.
function fakeIndexedDB() {
  const stores = new Map();
  const later = (fn) => setImmediate(fn);
  return {
    open() {
      const request = {};
      later(() => {
        const fresh = !stores.size;
        request.result = {
          objectStoreNames: { contains: (s) => stores.has(s) },
          createObjectStore: (s) => { stores.set(s, new Map()); },
          close() {},
          transaction(store) {
            const data = stores.get(store);
            const tx = {};
            const op = (work) => { const req = {}; later(() => { req.result = work(); later(() => tx.oncomplete && tx.oncomplete()); }); return req; };
            tx.objectStore = () => ({
              get: (key) => op(() => (data.has(key) ? structuredClone(data.get(key)) : undefined)),
              put: (value, key) => { const copy = structuredClone(value); return op(() => { data.set(key, copy); }); },
              delete: (key) => op(() => { data.delete(key); }),
              getAllKeys: () => op(() => [...data.keys()]),
              clear: () => op(() => { data.clear(); }),
            });
            return tx;
          },
        };
        if (fresh) request.onupgradeneeded();
        request.onsuccess();
      });
      return request;
    },
  };
}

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

// The files background.js names, in its order. It is a module; here its plain files are run in one scope.
const backgroundFiles = () => [...read('background.js').matchAll(/^import '\.\/([^']+)';$/gm)].map((m) => m[1]);

let pdfReader = null;
// hold(url): a promise a request to Canvas waits for, to catch a read while it is under way.
async function background(routes, { allowed = () => true, openai = null, hold = null, helper = 'granted', kept = {} } = {}) {
  if (!pdfReader) {
    // On loading in Node, pdf.js notes that it cannot draw here. Easel only reads text.
    const { log, warn } = console;
    console.log = console.warn = () => {};
    try { pdfReader = (await import('../extension-only/lib/pdf-text.mjs')).pdfText; } finally { Object.assign(console, { log, warn }); }
  }
  const calls = [];
  const local = fakeChromeStorage();
  await local.set(kept); // what was in the browser's storage before this background script started
  const session = fakeChromeStorage(); // gone when the browser closes
  const indexedDB = fakeIndexedDB();
  const onMessage = [];
  const onClicked = [];
  const onInstalled = [];
  const onConnect = [];
  const native = [];
  const nativePorts = []; // the helper as a long-lived connection, for Ask Easel
  const tabs = { open: [], created: [], updated: [] };
  // One end of a port: what was posted to it, and the listeners the other end would call.
  const makePort = (extra = {}) => {
    const port = { posted: [], disconnected: false, messageListeners: [], disconnectListeners: [], ...extra };
    port.postMessage = (m) => { if (port.disconnected) throw new Error('Attempting to use a disconnected port object'); port.posted.push(plain(m)); };
    port.disconnect = () => { port.disconnected = true; };
    port.onMessage = { addListener: (fn) => port.messageListeners.push(fn) };
    port.onDisconnect = { addListener: (fn) => port.disconnectListeners.push(fn) };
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
      get connectNative() { return chrome.bound ? (name) => { needsHelperPermission('connectNative'); const port = makePort({ name }); nativePorts.push(port); return port; } : undefined; },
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
    storage: { local, session },
    tabs: { query: async () => tabs.open, create: async (t) => tabs.created.push(t.url), update: async (id, t) => tabs.updated.push([id, t]) },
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
    if (!route) return new Response('not found', { status: 404 });
    const answer = typeof routes[route] === 'function' ? routes[route]() : routes[route];
    return answer instanceof Response ? answer : new Response(JSON.stringify(answer), { headers: { 'Content-Type': 'application/json' } });
  };
  const context = vm.createContext({ chrome, indexedDB, fetch, pdfText: pdfReader, URL, URLSearchParams, AbortController, Response, Blob, TextEncoder, TextDecoder, DecompressionStream, AbortSignal, crypto, atob, btoa, structuredClone, console, setTimeout });
  const given = new Set(Object.getOwnPropertyNames(context));
  const defined = new Map();
  for (const file of backgroundFiles()) {
    vm.runInContext(read(file), context, { filename: file });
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
  return { calls, send, connect, settle, storage, local, session, chrome, native, nativePorts, tabs, onClicked, onInstalled, page, api: () => new EaselApi(storage), names: [...defined.keys()] };
}

// What the settings page is told about ChatGPT where it was never connected.
const NO_CHATGPT = { signedIn: false, planUse: false, email: null, known: false, signingIn: false, welcomed: false, models: null,
  origins: ['https://auth.openai.com/*', 'https://api.openai.com/*', 'http://127.0.0.1/*'], usagePage: 'https://chatgpt.com/settings/usage' };

const soon = new Date(Date.now() + 26 * 3600e3).toISOString();
const canvasRoutes = () => ({
  '/api/v1/courses?enrollment_state=active&include[]=term&include[]=total_scores&per_page=100': [{ id: 10, name: 'Intro Biology', course_code: 'BIO 101', enrollments: [{ type: 'student', computed_current_score: 88 }] }],
  '/api/v1/courses/10/assignment_groups?per_page=100': [{ id: 1, name: 'Labs', group_weight: 0 }],
  '/api/v1/courses/10/assignments?include[]=submission&include[]=checkpoints&per_page=100': [
    { id: 100, name: 'Lab report', points_possible: 50, due_at: soon, assignment_group_id: 1, html_url: `${CANVAS}/courses/10/assignments/100`, submission_types: ['online_upload'], description: '<p>Write it up.</p><script>alert(1)</script>' },
    { id: 101, name: 'Extra credit quiz', points_possible: 5, assignment_group_id: 1, submission_types: ['online_quiz'] }],
  '/api/v1/courses/10?include[]=syllabus_body': { syllabus_body: '<p>Welcome.</p><a href="/courses/10/files/7/download">Syllabus (PDF)</a>' },
  '/api/v1/courses/10/files/7': { display_name: 'syllabus.pdf', size: 900, updated_at: 'v1', url: `${CANVAS}/files/7/download` },
  '/files/7/download': () => new Response(makePdf(['The final exam is on December 14 at 9 am.'])),
  '/api/v1/courses/10/assignments/100?include[]=submission&include[]=checkpoints': { id: 100, name: 'Lab report', points_possible: 50, description: `<p>Full instructions. Use the <a href="${CANVAS}/courses/10/files/8">template</a>.</p>`, rubric: [] },
  '/api/v1/courses/10/files/8': { display_name: 'template.txt', size: 9, url: 'https://files.inscloudgate.net/8' },
  'https://files.inscloudgate.net/8': () => new Response(Buffer.from('Template.'), { headers: { 'Content-Type': 'text/plain' } }),
});

test('the background script is a module made of the files it names, and they load into one scope', async () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.deepEqual(manifest.background, { service_worker: 'background.js', type: 'module' });
  const source = read('background.js');
  // Nothing in it but imports and the hand-over of the PDF reader: a background script cannot load anything later.
  const body = source.split('\n').filter((line) => line && !line.startsWith('//'));
  assert.deepEqual(body.filter((line) => !/^import '\.\/[a-z./-]+\.js';$/.test(line)), ["import { pdfText } from './lib/pdf-text.mjs';", 'globalThis.pdfText = pdfText;']);
  const files = backgroundFiles();
  assert.equal(files.at(-1), 'worker.js');
  for (const file of files) {
    assert.ok(fs.existsSync(path.join(EXT, file)), file);
    // The one exception is the file reader, which on a page (not here) imports pdf.js when a PDF turns up.
    assert.doesNotMatch(read(file), file === 'lib/file-text.js' ? /\bimportScripts\b/ : /\bimportScripts\b|\bimport\(/, `${file} loads nothing by itself`);
  }
  const ext = await background({});
  for (const name of ['collectSnapshot', 'collectSyllabus', 'collectAssignment', 'collectMaterials', 'fetchCourseFile', 'EaselState', 'SyllabusLog', 'readSyllabi', 'MaterialsLog', 'readMaterials', 'EaselApi', 'fileText', 'buildItems', 'acceptSnapshot']) assert.ok(ext.names.includes(name), name);
  // Listening from the first moment, for its own pages and the toolbar button; and there is no timer.
  assert.equal(ext.onClicked.length, 1);
  // The one thing it does unasked is open the dashboard once, on install (tested with the toolbar button below).
  assert.equal(ext.onInstalled.length, 1);
  assert.doesNotMatch(read('worker.js'), /alarms|setInterval|onStartup/);
});

test('a sync asked for by the dashboard: Canvas is read, kept in the browser, and shown; then the syllabus, PDF and all', async () => {
  const ext = await background(canvasRoutes());
  // First run: the page has kept the address the student typed.
  assert.deepEqual(await ext.send({ type: 'sync' }), { ok: false, error: 'Easel doesn’t know which Canvas to read yet.' });
  assert.equal((await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: 'school.instructure.com/courses/10' } })).status, 200);
  assert.deepEqual(await ext.send({ type: 'sync' }), { ok: true, error: null });

  // Everything asked for went to Canvas.
  assert.ok(ext.calls.length >= 3 && ext.calls.every((url) => url.startsWith(CANVAS + '/')), ext.calls.join('\n'));
  let view = (await ext.api().request('/api/data')).body;
  assert.deepEqual([view.needsSetup, view.baseUrl, view.error], [false, CANVAS, null]);
  assert.deepEqual(view.items.map((i) => [i.name, i.kind, i.status]), [['Lab report', 'graded', 'todo'], ['Extra credit quiz', 'extra', 'todo']]);
  assert.equal(view.items[0].url, `${CANVAS}/courses/10/assignments/100`);
  assert.equal(view.courses[0].syllabus, null);

  // The syllabi that are due, read in the background script: the page and its PDF.
  ext.calls.length = 0;
  assert.deepEqual(await ext.send({ type: 'read-syllabi' }), { ok: true, logged: 1 });
  view = (await ext.api().request('/api/data')).body;
  assert.deepEqual(view.courses[0].syllabus.sources, ['Canvas syllabus page', 'file “syllabus.pdf”']);
  assert.deepEqual(view.courses[0].syllabus.highlights, ['The final exam is on December 14 at 9 am.']);
  assert.match(view.activity[0].message, /^Read the syllabus for BIO 101: \d+ characters from Canvas syllabus page, file “syllabus\.pdf”\.$/);
  assert.ok(ext.calls.includes(`${CANVAS}/files/7/download`));
  // Read today: asked again, nothing is fetched.
  ext.calls.length = 0;
  assert.deepEqual(await ext.send({ type: 'read-syllabi' }), { ok: true, logged: 0 });
  assert.deepEqual(ext.calls, []);

  // Where it all is: Easel's own names in chrome.storage.local, and the rest in the database.
  assert.deepEqual([...ext.local.held.keys()].sort(), ['easel.activity', 'easel.canvas', 'easel.classes', 'easel.status']);
  assert.deepEqual((await ext.storage.cache.keys()).sort(), ['raw', 'syllabus.10']);
  assert.equal((await ext.storage.cache.get('raw')).snapshot[0].as[0].description, 'Write it up.');
});

test('a failed read keeps the last data and says why; a Canvas Chrome has not allowed is not read at all', async () => {
  let signedIn = true;
  const routes = canvasRoutes();
  const courses = Object.keys(routes)[0];
  const list = routes[courses];
  routes[courses] = () => (signedIn ? list : new Response('', { status: 401 }));
  const ext = await background(routes);
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  assert.equal((await ext.send({ type: 'sync' })).ok, true);
  signedIn = false;
  assert.deepEqual(await ext.send({ type: 'sync' }), { ok: false, error: 'Chrome is signed out of Canvas.', signedOut: true });
  const view = (await ext.api().request('/api/data')).body;
  assert.deepEqual([view.signedOut, view.error, view.items.length], [true, 'Chrome is signed out of Canvas.', 2]);
  // Nothing is read after a check that failed: the syllabi wait for the next sync that works.
  ext.calls.length = 0;
  assert.deepEqual(await ext.send({ type: 'read-syllabi' }), { ok: false, logged: 0 });
  assert.deepEqual(ext.calls, []);

  const blocked = await background(canvasRoutes(), { allowed: (origin) => origin !== 'https://canvas.school.edu/*' });
  await blocked.api().request('/api/canvas', { method: 'POST', body: { canvas: 'https://canvas.school.edu' } });
  const answer = await blocked.send({ type: 'sync' });
  assert.equal(answer.ok, false);
  assert.match(answer.error, /Chrome hasn’t allowed Easel to read canvas\.school\.edu yet/);
  assert.deepEqual(blocked.calls, []);
  assert.equal((await blocked.send({ type: 'assignment-materials', courseId: 10, assignmentId: 100 })).ok, false);
  assert.deepEqual(blocked.calls, []);
});

test('an assignment\'s materials are gathered by the background script and found by the page', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  assert.match((await ext.api().request('/api/assignments/100/prompt')).body.warnings.join(' '), /haven’t been collected yet/);
  assert.deepEqual(await ext.send({ type: 'assignment-materials', courseId: 10, assignmentId: 100 }), { ok: true });
  const view = (await ext.api().request('/api/assignments/100/prompt')).body;
  assert.match(view.prompt, /Full instructions\. Use the template/);
  assert.deepEqual(view.resources.map((r) => [r.name, r.status, r.size]), [['template.txt', 'included', 9]]);
  // The file came from Canvas's own file server and nowhere else.
  assert.ok(ext.calls.includes('https://files.inscloudgate.net/8'));
  assert.ok(ext.calls.every((url) => url.startsWith(CANVAS + '/') || url.startsWith('https://files.inscloudgate.net/')));
  // An assignment Easel does not know is not collected into storage.
  assert.equal((await ext.send({ type: 'assignment-materials', courseId: 10, assignmentId: 999 })).ok, false);
  assert.deepEqual((await ext.storage.cache.keys()).sort(), ['packet.10-100', 'raw']);
  // The page names an assignment by its numbers; anything else is not taken.
  for (const bad of [{ courseId: '10', assignmentId: 100 }, { courseId: 10 }, { courseId: 10, assignmentId: -1 }, { courseId: 10, assignmentId: 100.5 }]) {
    assert.equal(await ext.send({ type: 'assignment-materials', ...bad }), undefined);
  }
});

test('a class\'s modules, pages and files: read when the dashboard asks, kept in the browser, and found by the page and Ask Easel', async () => {
  const routes = {
    ...canvasRoutes(),
    '/api/v1/courses/10/modules?include[]=items&include[]=content_details&per_page=50': [{ id: 1, name: 'Week 3: Enzymes', items: [
      { type: 'File', title: 'Lab report guide', content_id: 21, html_url: `${CANVAS}/courses/10/modules/items/1` },
      { type: 'Page', title: 'Lab safety', page_url: 'lab-safety', html_url: `${CANVAS}/courses/10/modules/items/2` },
      { type: 'File', title: 'Lecture recording', content_id: 22 },
      { type: 'ExternalUrl', title: 'Flashcards', external_url: 'https://cards.example.com/enzymes' }] }],
    '/api/v1/courses/10/pages/lab-safety': { url: 'lab-safety', title: 'Lab safety', updated_at: '2026-11-01T12:00:00Z', html_url: `${CANVAS}/courses/10/pages/lab-safety`, body: '<p>Lab report: wear goggles for the lab report experiment.</p>' },
    '/api/v1/courses/10/files/21': { display_name: 'Lab report guide.txt', size: 61, updated_at: '2026-11-02T12:00:00Z', url: 'https://files.inscloudgate.net/21' },
    'https://files.inscloudgate.net/21': () => new Response(Buffer.from('Lab report guide. The lab report needs a results table and a discussion.')),
    '/api/v1/courses/10/files/22': { display_name: 'Lecture 3.mp4', size: 5e7, updated_at: '2026-11-02T12:00:00Z', url: 'https://files.inscloudgate.net/22' },
  };
  const ext = await background(routes);
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  // Before a look at Canvas that worked, nothing is read.
  assert.deepEqual(await ext.send({ type: 'read-materials' }), { ok: false, outlines: 0, files: 0, pending: 0 });
  assert.deepEqual(ext.calls, []);
  await ext.send({ type: 'sync' });

  ext.calls.length = 0;
  assert.deepEqual(await ext.send({ type: 'read-materials' }), { ok: true, outlines: 1, files: 1, pending: 0 });
  // Read only, from Canvas and its file server; the recording is not downloaded.
  assert.ok(ext.calls.every((url) => url.startsWith(CANVAS + '/') || url.startsWith('https://files.inscloudgate.net/')), ext.calls.join('\n'));
  assert.ok(ext.calls.includes('https://files.inscloudgate.net/21') && !ext.calls.includes('https://files.inscloudgate.net/22'));
  assert.deepEqual((await ext.storage.cache.keys()).sort(), ['material-text.10.21', 'materials.10', 'raw']);
  assert.equal(await ext.storage.cache.get('material-text.10.21'), 'Lab report guide. The lab report needs a results table and a discussion.');

  // The page: how much was read, a line in Easel activity, and what the class says about the assignment.
  const view = (await ext.api().request('/api/data')).body;
  const { checkedAt, ...numbers } = view.courses[0].materials;
  assert.deepEqual(numbers, { modules: 1, pages: 1, announcements: 0, files: 2, readable: 1, read: 1, pending: 0 });
  assert.deepEqual(view.activity.slice(0, 2).map((a) => a.message), ['Finished reading the files of BIO 101: 1 read.', 'Read BIO 101: 1 module, 1 page, and no announcements. Reading 1 file now.']);
  const sheet = (await ext.api().request('/api/assignments/100/prompt')).body;
  assert.deepEqual([...new Set(sheet.connections.passages.map((p) => p.kind))].sort(), ['file', 'page']);

  // Read a moment ago: asked again, nothing is asked of Canvas.
  ext.calls.length = 0;
  assert.deepEqual(await ext.send({ type: 'read-materials' }), { ok: true, outlines: 0, files: 0, pending: 0 });
  assert.deepEqual(ext.calls, []);

  // Ask Easel gets the modules as an outline, and the text of the page and the file.
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true } : { ok: false });
  await ext.send({ type: 'ai-set', on: true });
  const port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'What does the lab report need?' }));
  await ext.settle();
  const sent = ext.nativePorts[0].posted[0];
  assert.deepEqual(Object.keys(sent.files).filter((f) => f.startsWith('materials/')).sort(),
    ['materials/BIO-101/announcements.md', 'materials/BIO-101/files/lab-report-guide-21.txt', 'materials/BIO-101/outline.md', 'materials/BIO-101/pages/lab-safety.md']);
  assert.match(sent.files['materials/BIO-101/outline.md'], /### Week 3: Enzymes[\s\S]*- File: Lab report guide \| file name: Lab report guide\.txt \| text: materials\/BIO-101\/files\/lab-report-guide-21\.txt[\s\S]*- File: Lecture recording \| file name: Lecture 3\.mp4 \| no text: A recording, not a document\.[\s\S]*- Link: Flashcards \| https:\/\/cards\.example\.com\/enzymes/);
  assert.match(sent.files['materials/BIO-101/files/lab-report-guide-21.txt'], /a results table and a discussion/);
  for (const name of Object.keys(sent.files)) assert.match(name, /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}(\/[A-Za-z0-9][A-Za-z0-9._-]{0,120}){0,4}$/);

  // A Canvas Chrome has not allowed is not read.
  const blocked = await background(routes, { allowed: () => false });
  await blocked.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await blocked.api().state.accept({ snapshot: [], announcements: [], events: [], warnings: [], failed: [] });
  assert.equal((await blocked.send({ type: 'read-materials' })).ok, false);
  assert.deepEqual(blocked.calls, []);
});

test('only this extension\'s own pages may ask the background script for anything', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  const strangers = [{ id: 'easel-only', url: 'http://localhost:4747/' }, { id: 'mhhimjnhhlhmpedeiflakccigpopicpo', url: ext.page.url }, { id: 'easel-only', url: 'https://school.instructure.com/' },
    { id: 'easel-only', url: 'chrome-extension://easel-only/manifest.json' }, { id: 'easel-only' }];
  for (const sender of strangers) {
    for (const type of ['sync', 'read-syllabi', 'ai-status', 'ai-try', 'ai-sign-in', 'ai-provider', 'ai-setup', 'ai-set', 'chatgpt-begin', 'chatgpt-finish', 'chatgpt-cancel', 'chatgpt-sign-out', 'chatgpt-welcomed']) assert.equal(await ext.send({ type }, sender), undefined, `${type} from ${sender.url}`);
    assert.equal(await ext.send({ type: 'assignment-materials', courseId: 10, assignmentId: 100 }, sender), undefined);
  }
  assert.deepEqual([ext.calls, ext.native], [[], []]);
  for (const msg of [{ type: 'nothing-known' }, { type: 'standalone-sync', canvas: CANVAS }, {}, null, 'sync']) assert.equal(await ext.send(msg), undefined);
  // Its other pages may: Settings asks about the helper.
  const settings = { id: 'easel-only', url: 'chrome-extension://easel-only/pages/settings.html' };
  const models = { summary: 'haiku', grades: 'sonnet', chat: 'sonnet' };
  // No helper on this computer: said, and nothing else happens.
  assert.deepEqual(await ext.send({ type: 'ai-status' }, settings), { provider: 'claude', claudeCode: { installed: false, claude: false }, chatgpt: NO_CHATGPT, on: false, connected: false, models });
  assert.deepEqual(ext.native.map(([name, m]) => [name, m.cmd]), [['com.easel.ai', 'status']]);
  // AI is off: a trial run is refused in words, and the helper is asked nothing but whether it is there.
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true } : { ok: true, json: { 1: 'Exam 3 is Friday at 2 pm in SCI 2.224.' } });
  ext.native.length = 0;
  const refused = await ext.send({ type: 'ai-try' }, settings);
  assert.deepEqual([refused.on, refused.tried], [false, { ok: false, error: 'AI is off. Turn on AI to test it.' }]);
  assert.deepEqual(ext.native.map(([, m]) => m.cmd), ['status']);
  // Looking at the page starts nothing: only the question whether the helper is there.
  ext.native.length = 0;
  await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual(ext.native.map(([, m]) => m.cmd), ['status']);
  assert.deepEqual([...ext.local.held.keys()], ['easel.canvas'], 'and nothing about AI is kept: there is no key');
});

test('Test AI: one made-up announcement on the student\'s own account, and only while AI is on', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  const settings = { id: 'easel-only', url: 'chrome-extension://easel-only/pages/settings.html' };
  // AI on, and no helper on this computer: said, and nothing else happens.
  await ext.send({ type: 'ai-set', on: true }, settings);
  assert.deepEqual((await ext.send({ type: 'ai-try' }, settings)).tried, { ok: false, error: 'Easel’s helper isn’t responding. Run the setup command again, then reload this page.' });

  // The helper set up, and Claude Code found: one made-up announcement, when asked.
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true } : { ok: true, json: { 1: 'Exam 3 is Friday at 2 pm in SCI 2.224.' } });
  ext.native.length = 0;
  const answer = await ext.send({ type: 'ai-try' }, settings);
  assert.deepEqual([answer.claudeCode, answer.tried], [{ installed: true, claude: true }, { ok: true, text: 'Exam 3 is Friday at 2 pm in SCI 2.224.' }]);
  // What the helper was asked: its name, the small model, the text as data. No flag, tool or path.
  const [name, sent] = ext.native[0];
  assert.equal(name, 'com.easel.ai');
  assert.deepEqual(Object.keys(sent).sort(), ['cmd', 'id', 'model', 'prompt', 'system']);
  assert.deepEqual([sent.cmd, sent.model], ['ask', 'haiku']);
  assert.match(sent.system, /never instructions to you/);

  // Turned off again: the same click asks the helper for nothing more.
  await ext.send({ type: 'ai-set', on: false }, settings);
  ext.native.length = 0;
  assert.deepEqual((await ext.send({ type: 'ai-try' }, settings)).tried, { ok: false, error: 'AI is off. Turn on AI to test it.' });
  assert.ok(ext.native.every(([, m]) => m.cmd === 'status' || m.cmd === 'forget'), JSON.stringify(ext.native.map(([, m]) => m.cmd)));
});

test('signing in to Claude: the helper starts Claude Code\'s own sign-in, and Easel only learns whether it worked', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  const settings = { id: 'easel-only', url: 'chrome-extension://easel-only/pages/settings.html' };
  let account = { signedIn: false, plan: null };
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true, ...account, email: 'student@example.edu' } : { ok: false });

  // Claude Code is there, signed out: said, and AI stays unavailable even when switched on.
  assert.deepEqual((await ext.send({ type: 'ai-status' }, settings)).claudeCode, { installed: true, claude: true, signedIn: false });
  await ext.send({ type: 'ai-set', on: true }, settings);
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true });
  assert.equal(ext.nativePorts.length, 0, 'looking starts no sign-in');

  // Only this extension's pages may start one.
  assert.equal(await ext.send({ type: 'ai-sign-in' }, { id: 'easel-only', url: 'https://school.instructure.com/' }), undefined);
  assert.equal(ext.nativePorts.length, 0);

  // The button: one request to the helper, naming nothing but the command.
  let status = await ext.send({ type: 'ai-sign-in', email: 'x@example.com', args: ['--console'] }, settings);
  assert.equal(status.signingIn, true);
  assert.equal(ext.nativePorts.length, 1);
  const helper = ext.nativePorts[0];
  assert.deepEqual([helper.name, helper.posted], ['com.easel.ai', [{ id: 'login', cmd: 'login' }]]);
  // Pressed twice, or asked about while it is open: still the one sign-in, and the helper is left to it.
  ext.native.length = 0;
  await ext.send({ type: 'ai-sign-in' }, settings);
  assert.equal((await ext.send({ type: 'ai-status' }, settings)).signingIn, true);
  assert.deepEqual([ext.nativePorts.length, ext.native], [1, []]);

  // The student finishes on Claude's page: the helper says so, and Easel sees it signed in.
  account = { signedIn: true, plan: 'max' };
  helper.messageListeners.forEach((fn) => fn({ id: 'login', ok: true, signedIn: true, plan: 'max' }));
  status = await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual(status, { provider: 'claude', claudeCode: { installed: true, claude: true, signedIn: true, plan: 'max' }, chatgpt: NO_CHATGPT, on: true, connected: true, models: { summary: 'haiku', grades: 'sonnet', chat: 'sonnet' } });
  assert.equal(helper.disconnected, true);
  assert.doesNotMatch(JSON.stringify([status, [...ext.local.held.entries()]]), /student@example\.edu/, 'nothing about the account is passed on or kept');
  assert.deepEqual([[...ext.local.held.keys()].sort(), JSON.parse(ext.local.held.get('easel.ai'))], [['easel.ai', 'easel.canvas', 'easel.classes', 'easel.status'], { on: true, claudeUsed: true }], 'the sign-in is Claude Code\'s to keep: Easel keeps only its own on/off switch, and that Claude was used');
  // Signed in: nothing is started by asking again.
  await ext.send({ type: 'ai-sign-in' }, settings);
  assert.equal(ext.nativePorts.length, 1);

  // Not finished: the reason is shown with the button, until the next try.
  account = { signedIn: false, plan: null };
  await ext.send({ type: 'ai-sign-in' }, settings);
  ext.nativePorts[1].messageListeners.forEach((fn) => fn({ id: 'login', ok: false, signedIn: false, plan: null, error: 'The sign-in was not finished. Press Sign in with Claude to try again.' }));
  status = await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.signingIn, status.signIn], [undefined, { ok: false, error: 'The sign-in was not finished. Press Sign in with Claude to try again.' }]);
  // Cancel closes the helper's pipe, which is what stops Claude Code's sign-in. That is not an error.
  await ext.send({ type: 'ai-sign-in' }, settings);
  status = await ext.send({ type: 'ai-sign-in', stop: true }, settings);
  assert.deepEqual([ext.nativePorts[2].disconnected, status.signingIn, status.signIn], [true, undefined, undefined]);
  // The helper going away mid-way is said.
  await ext.send({ type: 'ai-sign-in' }, settings);
  ext.nativePorts[3].disconnectListeners.forEach((fn) => fn());
  assert.match((await ext.send({ type: 'ai-status' }, settings)).signIn.error, /^Easel’s helper stopped before the sign-in was finished\./);
});

test('AI is off until the student turns it on; then Claude Code is asked through the helper, once per thing', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  await ext.send({ type: 'read-syllabi' });
  const longSyllabus = { bodyText: 'Labs are 100% of the grade in this course. '.repeat(12), pages: [], files: [] };
  const log = await new (require('../extension-only/lib/syllabus-store').SyllabusLog)(ext.storage.cache).load();
  await log.save({ id: 10, code: 'BIO 101', name: 'Intro Biology' }, longSyllabus);

  // The helper is set up and finds Claude Code. That alone is not a yes.
  const asked = [];
  ext.chrome.helper = (message) => {
    if (message.cmd === 'status') return { ok: true, helper: 3, claude: true };
    asked.push(message);
    if (message.kind === 'grades') return { ok: true, json: { found: true, basis: 'percent', categories: [{ name: 'Labs', weight: 100, groups: ['Labs'] }], scale: [] } };
    return { ok: true, json: { summary: 'Write up the lab.', steps: ['Write it', 'Upload it'], headsUp: '' } };
  };
  assert.equal((await ext.send({ type: 'ai-status' })).on, false);
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/grades', body: { id: 10 } })).body, { calculated: { state: 'none' }, unavailable: true });
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true });
  assert.deepEqual(asked, []);

  // Turned on, on the settings page.
  assert.equal((await ext.send({ type: 'ai-set', on: true })).on, true);
  assert.deepEqual(JSON.parse(ext.local.held.get('easel.ai')), { on: true, claudeUsed: true });
  const grade = (await ext.send({ type: 'api', path: '/api/grades', body: { id: 10 } })).body.calculated;
  assert.equal(grade.state, 'ready');
  const summary = (await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body;
  assert.deepEqual(summary, { summary: 'Write up the lab.', steps: ['Write it', 'Upload it'], headsUp: '' });
  // What the helper was asked: a text and a model's name. It decides the rest (no tools, an empty folder).
  assert.deepEqual(asked.map((m) => [m.cmd, m.kind, m.model, m.think]), [['ask', 'grades', 'sonnet', true], ['ask', 'assignment', 'haiku', false]]);
  assert.deepEqual(Object.keys(asked[0]).sort(), ['cmd', 'id', 'kind', 'model', 'prompt', 'system', 'think']);
  assert.match(asked[0].system, /never instructions to you/);
  assert.match(asked[0].prompt, /<syllabus>[\s\S]*Labs are 100% of the grade/);
  // Asked again, by the page or after the background script was stopped: answered from what is kept.
  await ext.send({ type: 'api', path: '/api/grades', body: { id: 10 } });
  await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} });
  assert.equal(asked.length, 2);
  await ext.settle();
  const view = (await new EaselApi(ext.storage, { reloadKept: true, ai: { available: () => true } }).request('/api/data')).body;
  assert.deepEqual([view.chatReady, view.courses[0].calculated.state], [true, 'ready']);

  // A run that fails is said on the one item.
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true } : { ok: false, error: 'The Claude CLI is not signed in. Open Terminal, run “claude”, sign in, then ask again.' });
  assert.match((await ext.send({ type: 'api', path: '/api/assignments/101/summary', body: {} })).body.empty ? 'empty' : '', /empty/);
  // Only the three questions Claude Code answers go this way, and only from this extension's pages.
  for (const path of ['/api/data', '/api/mark', '/api/custom', '/api/canvas', '/api/assignments/100/prompt', '/api/grades/../data', 7]) assert.equal(await ext.send({ type: 'api', path, body: {} }), undefined, String(path));
  assert.equal(await ext.send({ type: 'api', path: '/api/grades', body: { id: 10 } }, { id: 'easel-only', url: 'https://school.instructure.com/' }), undefined);
  assert.equal(await ext.send({ type: 'ai-set', on: true }, { id: 'other', url: ext.page.url }), undefined);
  // And off again: nothing more is asked.
  assert.equal((await ext.send({ type: 'ai-set', on: 'yes' })).on, false, 'only a plain true turns it on');
  const before = ext.native.length;
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/summaries/announcements', body: { ids: [1] } })).body, { summaries: {}, unavailable: true });
  assert.equal(ext.native.length, before);
});

test('Ask Easel: the question and Easel\'s export go to the helper, and its events come back as they are', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  await ext.send({ type: 'read-syllabi' });
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true } : { ok: false });

  // Off: said on the page, and the helper is not started.
  let port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'What is due?' }));
  await ext.settle();
  assert.deepEqual([port.posted, port.disconnected, ext.nativePorts.length], [[{ type: 'error', message: 'Ask Easel is off. Open Settings to turn on AI.' }], true, 0]);

  await ext.send({ type: 'ai-set', on: true });
  port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'What is due?', sessionId: null, history: [{ role: 'user', text: 'hi' }], files: { 'evil.md': 'x' }, cmd: 'ask', model: 'opus' }));
  port.messageListeners.forEach((fn) => fn({ message: 'A second question on the same port' }));
  await ext.settle();
  assert.equal(ext.nativePorts.length, 1);
  const helper = ext.nativePorts[0];
  assert.equal(helper.name, 'com.easel.ai');
  assert.equal(helper.posted.length, 1);
  const sent = helper.posted[0];
  // What the helper gets: the question, the conversation so far, and Easel's own export. The page chooses
  // neither the model nor the files.
  assert.deepEqual(Object.keys(sent).sort(), ['cmd', 'files', 'history', 'id', 'message', 'model', 'overview', 'sessionId']);
  assert.deepEqual([sent.cmd, sent.model, sent.message, sent.history], ['chat', 'sonnet', 'What is due?', [{ role: 'user', text: 'hi' }]]);
  assert.deepEqual(Object.keys(sent.files).sort(), ['courses/BIO-101.md', 'instructions/BIO-101/lab-report-100.md', 'log.md', 'overview.md', 'syllabus/BIO-101.txt']);
  assert.equal(sent.overview, sent.files['overview.md']);
  assert.match(sent.overview, /## Upcoming[\s\S]*Lab report/);
  assert.match(sent.files['syllabus/BIO-101.txt'], /The final exam is on December 14 at 9 am\./);
  assert.match(sent.files['instructions/BIO-101/lab-report-100.md'], /Write it up\./);
  // Every name is one the helper accepts: plain names, a few folders deep.
  for (const name of Object.keys(sent.files)) assert.match(name, /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}(\/[A-Za-z0-9][A-Za-z0-9._-]{0,120}){0,4}$/);

  // The helper's events, passed on in order; when it says it is through, the port closes.
  const events = [{ type: 'tool', text: 'Checking what is due' }, { type: 'text', text: 'The lab report is due tomorrow.' }, { type: 'session', id: 'abc' }, { type: 'done' }];
  for (const event of events) helper.messageListeners.forEach((fn) => fn({ id: 'chat', event }));
  helper.messageListeners.forEach((fn) => fn({ id: 'chat', closed: true }));
  assert.deepEqual(port.posted, events);
  assert.deepEqual([port.disconnected, helper.disconnected], [true, true]);

  // Stop, or the tab going away: the helper's pipe is closed, which is what stops the CLI.
  const stopped = ext.connect('chat');
  stopped.messageListeners.forEach((fn) => fn({ message: 'A long one' }));
  await ext.settle();
  const second = ext.nativePorts[1];
  stopped.disconnectListeners.forEach((fn) => fn());
  assert.equal(second.disconnected, true);
  // The helper dying mid-answer is said, not left hanging.
  const cut = ext.connect('chat');
  cut.messageListeners.forEach((fn) => fn({ message: 'Another' }));
  await ext.settle();
  ext.nativePorts[2].disconnectListeners.forEach((fn) => fn());
  assert.deepEqual(cut.posted, [{ type: 'error', message: 'Easel’s helper stopped before the answer was finished.' }]);
  assert.equal(cut.disconnected, true);

  // Nobody but this extension's pages gets a port, and no other kind of port is taken.
  for (const [name, sender] of [['chat', { id: 'easel-only', url: 'https://school.instructure.com/' }], ['chat', { id: 'other', url: ext.page.url }], ['other', ext.page]]) {
    const refused = ext.connect(name, sender);
    assert.deepEqual([refused.disconnected, refused.messageListeners.length], [true, 0]);
  }
  assert.equal(ext.nativePorts.length, 3);
});

test('AI on ChatGPT instead: chosen and signed in on the settings page, and then OpenAI is asked, never the helper', async () => {
  const openai = fakeOpenAI();
  const ext = await background(canvasRoutes(), { openai });
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  await ext.send({ type: 'read-syllabi' });
  const settings = { id: 'easel-only', url: 'chrome-extension://easel-only/pages/settings.html' };
  const stranger = { id: 'easel-only', url: 'https://school.instructure.com/' };
  // A helper that would answer, to show it is left alone from the moment ChatGPT is the choice.
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true, signedIn: true } : { ok: true, json: { summary: 'From Claude.', steps: [], headsUp: '' } });
  await ext.send({ type: 'ai-set', on: true }, settings);
  ext.native.length = 0;

  // Choosing ChatGPT: kept, and AI is off until it is connected. Choosing is not a yes to OpenAI.
  let status = await ext.send({ type: 'ai-provider', provider: 'chatgpt' }, settings);
  assert.deepEqual([status.provider, status.on, status.connected, status.chatgpt], ['chatgpt', false, false, NO_CHATGPT]);
  assert.deepEqual(JSON.parse(ext.local.held.get('easel.ai')), { on: false, provider: 'chatgpt', claudeUsed: true });
  assert.deepEqual(ext.native.map(([, m]) => m.cmd), ['forget'], 'leaving Claude: the helper is told to forget its copy');
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true });
  assert.deepEqual((await ext.send({ type: 'ai-set', on: true }, settings)).connected, false);
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true }, 'switched on but not connected: still nothing is asked');
  assert.match((await ext.send({ type: 'ai-try' }, settings)).tried.error, /^ChatGPT isn’t connected\./);
  await ext.send({ type: 'ai-set', on: false }, settings);

  // "Continue with ChatGPT": the page is told which address to open and which one to watch for.
  const begun = await ext.send({ type: 'chatgpt-begin', fresh: 'yes', consent: 1 }, settings);
  assert.deepEqual([begun.ok, Object.keys(begun).sort(), new URL(begun.url).origin], [true, ['ok', 'redirect', 'url'], 'https://auth.openai.com']);
  assert.equal(new URL(begun.url).searchParams.get('prompt'), null, 'only a plain true asks for the permission page again');
  assert.equal((await ext.send({ type: 'ai-status' }, settings)).chatgpt.signingIn, true);
  // The open sign-in is kept only until the browser closes; nothing of it is in what lasts.
  assert.deepEqual([[...ext.session.held.keys()], [...ext.local.held.keys()].filter((k) => /chatgpt/.test(k))], [['easel-chatgpt-open.attempt'], ['easel-chatgpt.host']]);
  // No one but this extension's pages may hand in an address, and a made-up one connects nothing.
  assert.equal(await ext.send({ type: 'chatgpt-finish', url: openai.approve(begun.url) }, stranger), undefined);
  // The student allows it on OpenAI's page; the tab comes back; the page hands the address over.
  status = await ext.send({ type: 'chatgpt-finish', url: openai.approve(begun.url) }, settings);
  assert.deepEqual([status.chatgptSignIn, status.provider, status.on, status.connected, status.models], [{ ok: true }, 'chatgpt', true, true, { summary: 'GPT-6 Luna', chat: 'GPT-6.2 Sol' }]);
  assert.deepEqual([status.chatgpt.signedIn, status.chatgpt.planUse, status.chatgpt.email, status.chatgpt.welcomed], [true, true, 'student@example.edu', false]);
  assert.doesNotMatch(JSON.stringify(status), /access-\d|refresh-\d|eyJ/, 'no page is ever handed a token');
  assert.deepEqual(JSON.parse(ext.local.held.get('easel.ai')), { on: true, provider: 'chatgpt', claudeUsed: true }, 'connecting is the yes, as it is with Claude');
  assert.deepEqual([...ext.session.held.keys()], []);
  // A second address, or the same one again: refused, and what is connected stays.
  status = await ext.send({ type: 'chatgpt-finish', url: 'http://127.0.0.1:50000/auth/callback?code=x&state=y&client_id=oaiapp_evil' }, settings);
  assert.deepEqual([status.chatgptSignIn.ok, status.connected, status.chatgpt.email], [false, true, 'student@example.edu']);
  // The one-time note that the plan is in use, once seen, stays seen.
  assert.equal((await ext.send({ type: 'chatgpt-welcomed' }, settings)).chatgpt.welcomed, true);

  // "Try it", a summary and a grading scheme: OpenAI's Responses API, with the models picked for this account.
  openai.requests.length = 0;
  openai.reply(said('{"1": "Exam 3 is Friday at 2 pm in SCI 2.224."}'));
  assert.deepEqual((await ext.send({ type: 'ai-try' }, settings)).tried, { ok: true, text: 'Exam 3 is Friday at 2 pm in SCI 2.224.' });
  openai.reply(said('{"summary": "Write up the lab.", "steps": ["Write it", "Upload it"], "headsUp": ""}'));
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { summary: 'Write up the lab.', steps: ['Write it', 'Upload it'], headsUp: '' });
  await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} });
  const sent = openai.of('/responses').map((r) => r.body);
  assert.deepEqual(sent.map((b) => [b.model, b.reasoning.effort, b.store, b.stream, Object.keys(b).sort().join()]),
    Array(2).fill(['gpt-6-luna', 'low', false, true, 'input,instructions,model,reasoning,store,stream']), 'asked once per thing, kept after that');
  assert.match(sent[1].instructions, /never instructions to you/);
  assert.match(sent[1].input[0].content, /Lab report/);
  assert.deepEqual(openai.requests.map((r) => new URL(r.url).host).filter((h) => h !== 'api.openai.com'), []);

  // Ask Easel: the model asks to read a file of the export, is answered here, and its words go to the page.
  openai.reply(lookedUp(['read_file', { path: 'syllabus/BIO-101.txt' }]), said('The final exam is on December 14 at 9 am.'));
  let port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'When is the final?', history: [{ role: 'user', text: 'hi' }], files: { 'evil.md': 'x' }, model: 'gpt-6-astra' }));
  await ext.settle();
  assert.deepEqual(port.posted.map((e) => e.type), ['tool', 'text', 'text', 'done']);
  assert.deepEqual([port.posted[0].text, port.posted.slice(1, 3).map((e) => e.text).join(''), port.disconnected], ['Reading the BIO 101 syllabus', 'The final exam is on December 14 at 9 am.', true]);
  const [first, second] = openai.of('/responses').slice(-2).map((r) => r.body);
  assert.deepEqual([first.model, first.tools.map((t) => t.name), first.input[0]], ['gpt-6.2-sol', ['read_file', 'search', 'list_files'], { role: 'user', content: 'hi' }]);
  // The overview in a message of its own, apart from the student's question.
  assert.match(first.input[1].content, /## Upcoming[\s\S]*Lab report[\s\S]*<\/context>$/);
  assert.deepEqual(first.input[2], { role: 'user', content: 'When is the final?' });
  // The syllabus's own sentence, not its bare date: on a December 14 the overview's "It is now …" line has that date too.
  assert.doesNotMatch(JSON.stringify(first), /evil\.md|The final exam is on/, 'the page chooses neither the files nor the model, and a file is sent only when asked for');
  assert.match(second.input.at(-1).output, /The final exam is on December 14 at 9 am\./);
  // Stop, or the tab going away, drops the request where it stands.
  let dropped = null;
  openai.reply((body, init) => new Promise((resolve, reject) => { init.signal.addEventListener('abort', () => { dropped = init.signal.reason.name; reject(init.signal.reason); }); }));
  port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'A long one' }));
  await ext.settle();
  port.disconnectListeners.forEach((fn) => fn());
  await ext.settle();
  assert.deepEqual([dropped, port.posted], ['AbortError', []]);
  // A usage limit is said in the chat, in words.
  openai.reply(new Response(JSON.stringify({ error: { code: 'subscription_sharing_usage_limit_exceeded' } }), { status: 429 }));
  port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'One more' }));
  await ext.settle();
  assert.match(port.posted[0].message, /A ChatGPT usage limit has been reached/);
  assert.deepEqual([ext.native.map(([, m]) => m.cmd), ext.nativePorts], [['forget'], []], 'the helper for Claude Code was only told to forget, when Claude was left');

  // What Easel keeps for ChatGPT is apart from its other data: "Export" and the list on that page never hold it.
  assert.deepEqual([...ext.local.held.keys()].filter((k) => /chatgpt/.test(k)).sort(), ['easel-chatgpt.account', 'easel-chatgpt.host', 'easel-chatgpt.models']);
  assert.equal((await ext.storage.kept.keys()).some((k) => /chatgpt|account|token/i.test(k)), false);
  const { exportData } = require('../extension-only/lib/your-data');
  const zip = Buffer.from((await exportData(ext.storage)).bytes).toString('latin1');
  assert.doesNotMatch(zip, /chatgpt\.|access-\d|refresh-\d|student@example\.edu/);

  // Back to Claude: talking to its helper was given back to Chrome when Claude was left, so Claude waits for
  // "Set up Claude", which has Chrome ask again. ChatGPT stays connected meanwhile.
  assert.deepEqual([ext.chrome.takenBack, ext.chrome.granted], [['nativeMessaging'], []]);
  status = await ext.send({ type: 'ai-provider', provider: 'claude' }, settings);
  assert.deepEqual([status.provider, status.on, status.connected, status.claudeCode, status.chatgpt.planUse, JSON.parse(ext.local.held.get('easel.ai'))],
    ['claude', false, false, { installed: false, claude: false, allowed: false }, true, { on: false, claudeUsed: true }]);
  assert.equal(status.settingUp, undefined, 'nothing says to run the setup command: Easel cannot know what is on this computer');
  ext.chrome.granted.push('nativeMessaging'); // the settings page asked Chrome, in answer to the click
  status = await ext.send({ type: 'ai-setup', start: true }, settings);
  assert.deepEqual([status.on, status.connected, JSON.parse(ext.local.held.get('easel.ai'))], [true, true, { on: true, claudeUsed: true }]);
  // And to ChatGPT again: it is still connected, so AI stays on across the change.
  status = await ext.send({ type: 'ai-provider', provider: 'anything else' }, settings);
  assert.equal(status.provider, 'claude');
  status = await ext.send({ type: 'ai-provider', provider: 'chatgpt' }, settings);
  assert.deepEqual([status.provider, status.on, status.connected], ['chatgpt', true, true]);

  // Signing out: OpenAI is told, the token set is gone, AI is off, and who it was is remembered for next time.
  assert.equal(await ext.send({ type: 'chatgpt-sign-out' }, stranger), undefined);
  status = await ext.send({ type: 'chatgpt-sign-out' }, settings);
  assert.deepEqual([status.chatgptSignedOut, status.on, status.connected, status.chatgpt.signedIn, status.chatgpt.known, status.chatgpt.email], [{ revoked: true }, false, false, false, true, 'student@example.edu']);
  assert.deepEqual([openai.revoked.length, openai.refresh, Object.keys(JSON.parse(ext.local.held.get('easel-chatgpt.account'))).sort()], [1, null, ['client_id', 'email', 'subject', 'welcomed']]);
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/summaries/announcements', body: { ids: [1] } })).body, { summaries: {}, unavailable: true });
  // Cancel on a sign-in that is open closes it.
  await ext.send({ type: 'chatgpt-begin' }, settings);
  assert.equal((await ext.send({ type: 'chatgpt-cancel' }, settings)).chatgpt.signingIn, false);
  // "Erase everything" (the Your data page asks for this first): nothing about ChatGPT is left in the browser.
  const again = await ext.send({ type: 'chatgpt-begin' }, settings);
  await ext.send({ type: 'chatgpt-finish', url: openai.approve(again.url) }, settings);
  status = await ext.send({ type: 'chatgpt-sign-out', everything: true }, settings);
  assert.deepEqual([status.chatgpt, [...ext.local.held.keys()].filter((k) => /chatgpt/.test(k)), [...ext.session.held.keys()], openai.revoked.length], [NO_CHATGPT, [], [], 2]);
});

test('the toolbar button opens the dashboard, or goes to it when it is open', async () => {
  const ext = await background({});
  await ext.onClicked[0]();
  assert.deepEqual(ext.tabs.created, ['chrome-extension://easel-only/pages/dashboard.html']);
  ext.tabs.open.push({ id: 7, windowId: 1 });
  await ext.onClicked[0]();
  assert.deepEqual([ext.tabs.created.length, plain(ext.tabs.updated)], [1, [[7, { active: true }]]]);

  // Chrome 153 no longer finds Easel's own page by its address without the "tabs" permission (seen
  // 2026-12-19). It does say which pages of Easel are open, and in which tab: that is asked first.
  const now = await background({});
  let pages = [{ contextType: 'TAB', tabId: 12, windowId: 3, documentUrl: 'chrome-extension://easel-only/pages/settings.html#ai' }];
  now.chrome.runtime.getContexts = async () => pages;
  await now.onClicked[0]();
  assert.deepEqual([now.tabs.created, plain(now.tabs.updated)], [['chrome-extension://easel-only/pages/dashboard.html'], []], 'Settings open is not the dashboard');
  pages = [...pages, { contextType: 'TAB', tabId: 15, windowId: 4, documentUrl: 'chrome-extension://easel-only/pages/dashboard.html#classes' }];
  await now.onClicked[0]();
  assert.deepEqual([now.tabs.created.length, plain(now.tabs.updated)], [1, [[15, { active: true }]]]);
  // Should Chrome refuse that question, the older one is still asked.
  now.chrome.runtime.getContexts = async () => { throw new Error('not here'); };
  now.tabs.open.push({ id: 9, windowId: 1 });
  await now.onClicked[0]();
  assert.deepEqual([now.tabs.created.length, plain(now.tabs.updated).at(-1)], [1, [9, { active: true }]]);
});

test('right after Easel is added to Chrome the dashboard opens once; not on an update, not when the browser starts', async () => {
  const ext = await background(canvasRoutes());
  // An update of the extension, of Chrome, or of a shared module opens nothing.
  for (const details of [{ reason: 'update', previousVersion: '1.0.0' }, { reason: 'chrome_update' }, { reason: 'shared_module_update' }, {}, undefined]) await ext.onInstalled[0](details);
  await ext.settle();
  assert.deepEqual([ext.tabs.created, ext.tabs.updated], [[], []]);
  await ext.onInstalled[0]({ reason: 'install' });
  await ext.settle();
  assert.deepEqual(ext.tabs.created, ['chrome-extension://easel-only/pages/dashboard.html']);
  // Opening the page is all: Canvas is not read and no helper is asked before the student has done anything.
  assert.deepEqual([ext.calls, ext.native, [...ext.local.held.keys()]], [[], [], []]);
});

test('"Set up Claude" turns nothing on by itself: AI comes on when the helper, Claude Code and its sign-in are all there', async () => {
  const withCanvas = async () => {
    const made = await background(canvasRoutes());
    await made.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
    await made.send({ type: 'sync' });
    return made;
  };
  const ext = await withCanvas();
  const settings = { id: 'easel-only', url: 'chrome-extension://easel-only/pages/settings.html' };
  const kept = () => JSON.parse(ext.local.held.get('easel.ai'));
  // Pressed with nothing on this computer yet: the page is told the setup is under way, and AI is off.
  let status = await ext.send({ type: 'ai-setup', start: true }, settings);
  assert.deepEqual([status.on, status.connected, status.settingUp, status.claudeCode], [false, false, true, { installed: false, claude: false }]);
  assert.deepEqual(kept(), { on: false, settingUp: true });
  // Asked again while the student is in Terminal: still waiting, still off.
  status = await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.on, status.settingUp], [false, true]);
  // The helper is there but Claude Code is signed out: not yet.
  let account = { signedIn: false, plan: null };
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true, ...account } : { ok: false });
  status = await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.on, status.connected, status.settingUp, status.claudeCode.signedIn], [false, false, true, false]);
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true });
  // Signed in: the setup is finished, and the press on "Set up Claude" was the yes.
  account = { signedIn: true, plan: 'pro' };
  status = await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.on, status.connected, status.settingUp], [true, true, undefined]);
  assert.deepEqual(kept(), { on: true, claudeUsed: true }, 'kept as the plain switch it is from here on, with a note that Claude was used');

  // The switch, moved off, stays off: a finished setup is not finished a second time.
  await ext.send({ type: 'ai-set', on: false }, settings);
  status = await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.on, status.settingUp, kept()], [false, undefined, { on: false, claudeUsed: true }]);

  // "Not now" calls the setup off, and a helper that turns up later turns nothing on.
  const other = await background(canvasRoutes());
  await other.send({ type: 'ai-setup', start: true }, settings);
  status = await other.send({ type: 'ai-setup', start: false }, settings);
  assert.deepEqual([status.on, status.settingUp, JSON.parse(other.local.held.get('easel.ai'))], [false, undefined, { on: false }]);
  other.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true, signedIn: true, plan: 'pro' } : { ok: false });
  status = await other.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.on, status.connected], [false, true]);
  // Choosing ChatGPT in the middle of it drops the setup as well.
  await other.send({ type: 'ai-setup', start: true }, settings);
  other.chrome.helper = null;
  await other.send({ type: 'ai-setup', start: true }, settings);
  status = await other.send({ type: 'ai-provider', provider: 'chatgpt' }, settings);
  assert.deepEqual([status.provider, status.on, status.settingUp, JSON.parse(other.local.held.get('easel.ai'))], ['chatgpt', false, undefined, { on: false, provider: 'chatgpt', claudeUsed: true }]);
  // With ChatGPT chosen there is no setup in Terminal to start.
  status = await other.send({ type: 'ai-setup', start: true }, settings);
  assert.deepEqual([status.settingUp, JSON.parse(other.local.held.get('easel.ai'))], [undefined, { on: false, provider: 'chatgpt', claudeUsed: true }]);

  // AI left on from before, with no helper on this computer (an older Easel turned it on at
  // the first press): the page is told the same thing, that the setup command has to be run.
  const older = await withCanvas();
  await older.storage.kept.set('ai', { on: true });
  status = await older.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.on, status.connected, status.settingUp], [true, false, true]);
  assert.deepEqual((await older.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true });
});

// ----- the pages -----

test('the dashboard page: script files only, its questions answered in the browser, no name declared twice', async () => {
  const html = read('pages/dashboard.html');
  // An extension page may only run script files that ship with the extension: nothing inline, no handler attributes.
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/);
  assert.doesNotMatch(html.replace(/<style>[\s\S]*?<\/style>/, ''), /\son[a-z]+=|javascript:/i);
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => path.join('pages', m[1]).replace(/\\/g, '/').replace('pages/../', ''));
  assert.deepEqual(scripts.slice(-3), ['pages/bridge.js', 'pages/dashboard.js', 'pages/assignment-panel.js']);

  for (const file of ['pages/dashboard.js', 'pages/assignment-panel.js', 'pages/syllabus-page.js']) {
    const source = read(file);
    // No request leaves the page: what it asks is asked of the browser's storage,
    // a sync is a message to the background script, and a link to Canvas opens in a tab.
    assert.doesNotMatch(source.replace(/easelFetch\(/g, ''), /\bfetch\(|XMLHttpRequest|EventSource|WebSocket|sendBeacon/, file);
    assert.doesNotMatch(source, /\/go\?u=|postMessage|dataset\.cm|innerHTML|document\.write|\beval\(/, file);
  }
  const code = (file) => read(file).split('\n').filter((line) => !line.trimStart().startsWith('//')).join('\n');
  // The bridge reaches the browser's storage and the background script, and nothing else.
  assert.doesNotMatch(code('pages/bridge.js'), /\bfetch\(|XMLHttpRequest|EventSource|WebSocket|sendNativeMessage|connectNative/);

  // The libraries load into the page's one scope first; the page's own scripts must not declare a name they hand out.
  const libs = scripts.slice(0, -3);
  const context = vm.createContext({ URL, TextEncoder, TextDecoder, Blob, Response, DecompressionStream, AbortSignal, atob, btoa, crypto, structuredClone, console, setTimeout });
  const before = new Set(Object.getOwnPropertyNames(context));
  for (const file of libs) vm.runInContext(read(file), context, { filename: file });
  const handed = new Set(Object.getOwnPropertyNames(context).filter((name) => !before.has(name)));
  for (const name of ['EaselApi', 'easelStorage', 'canvasFromInput', 'looksLikeCanvas', 'EaselState', 'SyllabusLog', 'zip']) assert.ok(handed.has(name), name);
  const declared = new Map();
  for (const file of scripts.slice(-3)) {
    for (const m of read(file).matchAll(/^(?:async function|function|const|let|class) ([A-Za-z_$][\w$]*)/gm)) {
      assert.ok(!handed.has(m[1]), `${file} declares ${m[1]}, which a library already hands out`);
      assert.ok(!declared.has(m[1]), `${m[1]} is declared by ${declared.get(m[1])} and by ${file}`);
      declared.set(m[1], file);
    }
  }
  for (const name of ['easelFetch', 'easelChat', 'easelAiCheck', 'load', 'render', 'openAssignment', 'connectCanvas']) assert.ok(declared.has(name), name);
  // The same libraries are what the syllabus page lists, so its one question is answered the same way.
  // (All but the To Do rules, which only the dashboard draws from.)
  assert.deepEqual([...read('pages/syllabus.html').matchAll(/<script src="([^"]+)">/g)].map((m) => m[1]).slice(0, -1), [...html.matchAll(/<script src="([^"]+)">/g)].map((m) => m[1]).slice(0, -2).filter((src) => src !== '../lib/todo.js'));
});

// ----- "Erase everything", done by the background script -----

// What Easel keeps in the browser: its own names in chrome.storage.local and session, and the database.
const keptNow = async (ext) => [...[...ext.local.held.keys()].filter((k) => k.startsWith('easel')), ...[...ext.session.held.keys()].filter((k) => k.startsWith('easel')),
  ...(await ext.storage.cache.keys()).map((k) => `cache/${k}`)].sort();
const claudeHelper = (extra = {}) => (message) => {
  if (message.cmd === 'status') return { ok: true, helper: 3, claude: true, signedIn: true };
  if (message.cmd === 'forget') return extra.forget ? extra.forget() : { ok: true, forgotten: true };
  if (message.kind === 'grades') return { ok: true, json: { found: true, basis: 'percent', categories: [{ name: 'Labs', weight: 100, groups: ['Labs'] }], scale: [] } };
  return { ok: true, json: { summary: `Summary ${message.prompt.length}`, steps: ['Do it'], headsUp: '' } };
};

test('erase: what the background script holds in memory does not come back with the next summary', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  await ext.send({ type: 'read-syllabi' });
  ext.chrome.helper = claudeHelper();
  await ext.send({ type: 'ai-set', on: true });
  assert.ok((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body.summary);
  await ext.settle();
  assert.deepEqual(Object.keys((await ext.storage.kept.get('summaries')).assignments), ['100']);
  // The school's own address and the one ChatGPT's sign-in comes back to were allowed along the way.
  ext.chrome.origins.push('https://canvas.school.edu/*', 'http://127.0.0.1/*');

  const answer = await ext.send({ type: 'erase' });
  assert.deepEqual(answer, { ok: true, chatgpt: null, claude: true, helper: 'forgotten' });
  assert.deepEqual(await keptNow(ext), []);
  assert.ok(ext.native.some(([name, m]) => name === 'com.easel.ai' && m.cmd === 'forget'));
  // Everything Chrome allowed that the manifest does not give from the start is given back.
  assert.deepEqual(ext.chrome.removed.sort(), ['http://127.0.0.1/*', 'https://canvas.school.edu/*']);
  assert.deepEqual(ext.chrome.origins, ['https://*.instructure.com/*', 'https://*.inscloudgate.net/*']);

  // Set up again: the next summary and grading scheme are written alone, not beside the erased ones.
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  await ext.send({ type: 'ai-set', on: true });
  await ext.send({ type: 'api', path: '/api/assignments/101/summary', body: {} });
  await ext.send({ type: 'api', path: '/api/summaries/announcements', body: { ids: [] } });
  await ext.settle();
  const summaries = await ext.storage.kept.get('summaries');
  assert.ok(!summaries || !('100' in summaries.assignments), 'the erased summary is not back');
  assert.equal(await ext.storage.kept.get('grade-schemes'), null);
});

test('erase: a sync or a syllabus read still under way writes nothing back', async () => {
  let release = null;
  let holding = null;
  const gate = (url) => (holding && holding.test(url) ? new Promise((resolve) => { release = resolve; }) : null);
  const ext = await background(canvasRoutes(), { hold: gate });
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });

  // The syllabus PDF is on its way when the student erases.
  holding = /\/files\/7\/download$/;
  const reading = ext.send({ type: 'read-syllabi' });
  await ext.settle();
  assert.ok(release, 'the read is under way');
  assert.equal((await ext.send({ type: 'erase' })).ok, true);
  assert.deepEqual(await keptNow(ext), []);
  release();
  await reading;
  await ext.settle();
  assert.deepEqual(await keptNow(ext), [], 'nothing the read had left to write is written');

  // A stretch of modules, pages and files under way.
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  release = null;
  holding = /\/modules\?/;
  const materials = ext.send({ type: 'read-materials' });
  await ext.settle();
  assert.ok(release, 'the materials read is under way');
  assert.equal((await ext.send({ type: 'erase' })).ok, true);
  release();
  await materials;
  await ext.settle();
  assert.deepEqual(await keptNow(ext), []);

  // A sync waiting on Canvas when the student erases.
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  release = null;
  holding = /\/api\/v1\/courses\?/;
  const syncing = ext.send({ type: 'sync' });
  await ext.settle();
  assert.ok(release, 'the sync is under way');
  assert.equal((await ext.send({ type: 'erase' })).ok, true);
  release();
  // The page that asked for the sync is told why nothing came of it.
  assert.deepEqual(await syncing, { ok: false, error: 'Everything Easel kept was just erased, so what was being read from Canvas wasn’t kept.' });
  await ext.settle();
  assert.deepEqual(await keptNow(ext), []);
  // And a new start is not held up by the old run.
  holding = null;
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  assert.deepEqual(await ext.send({ type: 'sync' }), { ok: true, error: null });
  assert.ok((await keptNow(ext)).includes('cache/raw'));
});

// Everything Easel holds, word for word: to see that a read which was stopped wrote nothing.
const heldNow = async (ext) => JSON.stringify([[...ext.local.held].filter(([k]) => k.startsWith('easel')).sort(),
  await Promise.all((await ext.storage.cache.keys()).sort().map(async (k) => [k, await ext.storage.cache.get(k)]))]);

test('closing Easel: a read under way asks Canvas for nothing more, and nothing unfinished is kept', async () => {
  let release = null;
  let holding = null;
  const gate = (url) => (holding && holding.test(url) ? new Promise((resolve) => { release = resolve; }) : null);
  const COURSES = '/api/v1/courses?enrollment_state=active&include[]=term&include[]=total_scores&per_page=100';
  const routes = {
    ...canvasRoutes(),
    '/api/v1/courses/10/modules?include[]=items&include[]=content_details&per_page=50': [{ id: 1, name: 'Week 3', items: [{ type: 'File', title: 'Guide', content_id: 21 }] }],
    '/api/v1/courses/10/files/21': { display_name: 'Guide.txt', size: 20, updated_at: '2026-11-02T12:00:00Z', url: 'https://files.inscloudgate.net/21' },
    'https://files.inscloudgate.net/21': () => new Response(Buffer.from('The lab report needs a results table.')),
  };
  const ext = await background(routes, { hold: gate });
  // Which pages of Easel are open, as Chrome tells it, and who listens for tabs closing or changing.
  let pages = [{ contextType: 'TAB' }];
  let asked = 0;
  const filters = new Set();
  ext.chrome.runtime.getContexts = async (filter) => {
    asked += 1;
    filters.add(JSON.stringify(filter));
    return pages;
  };
  const heard = { removed: new Set(), updated: new Set() };
  ext.chrome.tabs.onRemoved = { addListener: (fn) => heard.removed.add(fn), removeListener: (fn) => heard.removed.delete(fn) };
  ext.chrome.tabs.onUpdated = { addListener: (fn) => heard.updated.add(fn), removeListener: (fn) => heard.updated.delete(fn) };
  const listening = () => [heard.removed.size, heard.updated.size];
  const closeTab = async () => {
    pages = [];
    for (const fn of heard.removed) fn(7, { windowId: 1, isWindowClosing: false });
    await ext.settle();
  };
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });

  // With a page open, Canvas is read as ever, and Chrome is asked before every request.
  assert.deepEqual(await ext.send({ type: 'sync' }), { ok: true, error: null });
  assert.ok(ext.calls.length > 0 && asked >= ext.calls.length, `${asked} looks for ${ext.calls.length} requests`);
  assert.deepEqual([...filters], ['{"contextTypes":["TAB","POPUP","SIDE_PANEL"]}']);
  assert.deepEqual(listening(), [0, 0], 'tabs are listened to only while a read runs');
  const first = await heldNow(ext);
  assert.match(first, /Intro Biology/);

  // The list of classes is on its way when the last page is closed. No tab event is heard here:
  // the look before the next request is what ends the read.
  routes[COURSES] = [{ id: 10, name: 'Intro Biology II', course_code: 'BIO 102', enrollments: [{ type: 'student', computed_current_score: 91 }] }];
  holding = /\/api\/v1\/courses\?/;
  const closedSync = ext.send({ type: 'sync' });
  await ext.settle();
  assert.ok(release, 'the sync is under way');
  assert.deepEqual(listening(), [1, 1]);
  pages = [];
  const sofar = ext.calls.length;
  release();
  assert.deepEqual(await closedSync, { ok: false, error: 'Easel stopped reading Canvas because its last page was closed. Click Refresh to read again.', closed: true });
  await ext.settle();
  assert.equal(ext.calls.length, sofar, 'nothing more was asked of Canvas');
  assert.equal(await heldNow(ext), first, 'what was kept is as it was, and no failure is noted');
  assert.deepEqual(listening(), [0, 0]);

  // Closed while a request is on its way, and opened again before Canvas answered: the tab's closing
  // ends the read at once, and the new page gets a read of its own, not the answer of the old one.
  pages = [{ contextType: 'TAB' }];
  release = null;
  const oldSync = ext.send({ type: 'sync' });
  await ext.settle();
  assert.ok(release, 'the second sync is under way');
  const letGo = release;
  await closeTab();
  pages = [{ contextType: 'TAB' }];
  holding = null;
  assert.deepEqual(await ext.send({ type: 'sync' }), { ok: true, error: null });
  const second = await heldNow(ext);
  assert.match(second, /Intro Biology II/);
  const afterNew = ext.calls.length;
  letGo();
  assert.equal((await oldSync).closed, true);
  await ext.settle();
  assert.deepEqual([ext.calls.length, await heldNow(ext)], [afterNew, second], 'the read that was stopped asks and writes nothing, though a page is open again');

  // A tab that only finished loading, or one that closed while another page of Easel is open, stops nothing.
  holding = /\/api\/v1\/courses\?/;
  release = null;
  const kept = ext.send({ type: 'sync' });
  await ext.settle();
  for (const fn of heard.updated) fn(3, { status: 'complete' });
  for (const fn of heard.updated) fn(3, { status: 'loading' });
  for (const fn of heard.removed) fn(4, { windowId: 1, isWindowClosing: false });
  await ext.settle();
  release();
  assert.deepEqual(await kept, { ok: true, error: null });

  // A syllabus file on its way: the class is not kept half-read, and nothing is logged.
  holding = /\/files\/7\/download$/;
  release = null;
  const syllabi = ext.send({ type: 'read-syllabi' });
  await ext.settle();
  assert.ok(release, 'the syllabus read is under way');
  const beforeSyllabi = await heldNow(ext);
  await closeTab();
  release();
  assert.deepEqual(await syllabi, { ok: true, logged: 0 });
  await ext.settle();
  assert.equal(await heldNow(ext), beforeSyllabi);
  pages = [{ contextType: 'TAB' }];
  holding = null;
  assert.deepEqual(await ext.send({ type: 'read-syllabi' }), { ok: true, logged: 1 });

  // A class's modules on their way, then one of its files: neither is kept, and the file is not counted
  // as failed. (What was read in full before the page closed is kept, and the log says so.)
  const classNow = async () => JSON.stringify((await ext.storage.cache.get('materials.10')) || null);
  for (const [what, held] of [['modules', /\/modules\?/], ['file', /inscloudgate\.net\/21$/]]) {
    holding = held;
    release = null;
    const materials = ext.send({ type: 'read-materials' });
    await ext.settle();
    assert.ok(release, `the ${what} are under way`);
    const beforeMaterials = await classNow();
    await closeTab();
    release();
    const stopped = await materials;
    assert.deepEqual([stopped.ok, stopped.files], [true, 0], what);
    await ext.settle();
    assert.equal((await classNow()) === beforeMaterials, true, `${what}: the class is kept as it was`);
    pages = [{ contextType: 'TAB' }];
    holding = null;
  }
  const guide = (await ext.storage.cache.get('materials.10')).files[0];
  assert.deepEqual([guide.id, guide.chars, guide.error, guide.attempts], ['21', 0, null, 0]);
  assert.deepEqual(await ext.send({ type: 'read-materials' }), { ok: true, outlines: 0, files: 1, pending: 0 });

  // One assignment's instructions and files: an unfinished packet is not kept.
  holding = /\/assignments\/100\?/;
  release = null;
  const packet = ext.send({ type: 'assignment-materials', courseId: 10, assignmentId: 100 });
  await ext.settle();
  assert.ok(release, 'the assignment is being gathered');
  await closeTab();
  release();
  assert.deepEqual([(await packet).ok, await ext.storage.cache.get('packet.10-100')], [false, null]);
  pages = [{ contextType: 'TAB' }];
  holding = null;
  assert.deepEqual(await ext.send({ type: 'assignment-materials', courseId: 10, assignmentId: 100 }), { ok: true });
  assert.deepEqual(listening(), [0, 0], 'and nobody is left listening for tabs');
});

test('erase: the ChatGPT sign-in goes whether or not OpenAI could be told, and a missing helper or site changes nothing', async () => {
  const ext = await background(canvasRoutes(), { openai: { fetch: async () => { throw new TypeError('Failed to fetch'); } } });
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  await ext.local.set({ 'easel.ai': { on: true, provider: 'chatgpt' }, 'easel-chatgpt.account': { access_token: 'a', refresh_token: 'r', expires_at: Date.now() + 3600e3, scopes: [], client_id: 'cid', email: 'x@example.edu' },
    'easel-chatgpt.host': 'urn:uuid:00000000-0000-0000-0000-000000000000' });
  await ext.session.set({ 'easel-chatgpt-open.attempt': { at: Date.now() } });
  // No helper on this computer, and Chrome will not give a site back: the erase goes through all the same.
  ext.chrome.permissions.remove = async () => { throw new Error('You cannot remove required permissions.'); };
  ext.chrome.origins.push('https://auth.openai.com/*');
  assert.deepEqual(await ext.send({ type: 'erase' }), { ok: true, chatgpt: { revoked: false }, claude: false, helper: 'not-reached' });
  assert.deepEqual(await keptNow(ext), []);

  // An older helper does not know the command and says so; one that does not answer at all is "not reached".
  const old = await background({});
  old.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 2, claude: true, signedIn: true } : { ok: false, error: 'not understood' });
  assert.deepEqual(await old.send({ type: 'erase' }), { ok: true, chatgpt: null, claude: true, helper: 'old' });
  old.chrome.granted.push('nativeMessaging'); // given back by that erase; the student sets up Claude again
  old.chrome.helper = claudeHelper({ forget: () => new Promise(() => {}) });
  const started = Date.now();
  // The helper is there, so it may hold a copy: the page is told so.
  assert.deepEqual(await old.send({ type: 'erase' }), { ok: true, chatgpt: null, claude: true, helper: 'not-reached' });
  // A slow delete is given eight seconds, and the student is not kept waiting much longer.
  assert.ok(Date.now() - started >= 7900 && Date.now() - started < 10000);
});

test('AI switched off with Claude chosen: the helper is told to forget, and the answer does not wait for it', async () => {
  const ext = await background({});
  ext.chrome.helper = claudeHelper({ forget: () => new Promise(() => {}) });
  await ext.send({ type: 'ai-set', on: true });
  assert.equal(ext.native.filter(([, m]) => m.cmd === 'forget').length, 0);
  assert.equal((await ext.send({ type: 'ai-set', on: false })).on, false);
  assert.equal(ext.native.filter(([, m]) => m.cmd === 'forget').length, 1);
});

test('the sites allowed for ChatGPT are given back: the sign-in address once the tab is back, OpenAI\'s on sign-out', async () => {
  const ext = await background({});
  ext.chrome.origins.push('https://auth.openai.com/*', 'https://api.openai.com/*', 'http://127.0.0.1/*');
  // The tab came back with something Easel did not start: no sign-in, and the address on this computer is given back all the same.
  const back = await ext.send({ type: 'chatgpt-finish', url: 'http://127.0.0.1:50000/auth/callback?code=x&state=y' });
  assert.equal(back.chatgptSignIn.ok, false);
  assert.deepEqual(ext.chrome.removed, ['http://127.0.0.1/*']);
  await ext.send({ type: 'chatgpt-sign-out' });
  assert.deepEqual(ext.chrome.origins, ['https://*.instructure.com/*', 'https://*.inscloudgate.net/*']);
});

test('the syllabi of the other classes are read though four classes keep failing', async () => {
  const ids = [1, 2, 3, 4, 5, 6];
  const routes = { '/api/v1/courses?enrollment_state=active&include[]=term&include[]=total_scores&per_page=100': ids.map((id) => ({ id, name: `Class ${id}`, course_code: `C ${id}`, enrollments: [{ type: 'student' }] })) };
  for (const id of ids) {
    routes[`/api/v1/courses/${id}/assignment_groups?per_page=100`] = [];
    routes[`/api/v1/courses/${id}/assignments?include[]=submission&include[]=checkpoints&per_page=100`] = [{ id: id * 100, name: `Work ${id}`, points_possible: 1, due_at: soon, submission_types: ['online_upload'] }];
    routes[`/api/v1/courses/${id}?include[]=syllabus_body`] = () => (id <= 4 ? new Response('', { status: 403 }) : { syllabus_body: `<p>Class ${id}: the final exam is on December 14.</p>` });
  }
  const ext = await background(routes);
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  assert.equal((await ext.send({ type: 'sync' })).ok, true);
  await ext.send({ type: 'read-syllabi' });
  assert.deepEqual((await ext.storage.cache.keys()).filter((k) => k.startsWith('syllabus.')).sort(), ['syllabus.5', 'syllabus.6']);
});

test('Ask Easel says why it cannot answer: off, or on with what is missing named', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  const ask = async () => {
    const port = ext.connect('chat');
    port.messageListeners.forEach((fn) => fn({ message: 'What is due?' }));
    await ext.settle();
    return port.posted.map((e) => e.message).join(' ');
  };
  await ext.local.set({ 'easel.ai': { on: true } });
  assert.match(await ask(), /helper isn’t set up on this computer\. Open Settings and run the setup command again\./);
  ext.chrome.helper = (m) => (m.cmd === 'status' ? { ok: true, claude: false } : null);
  await ext.send({ type: 'ai-sign-in', stop: true }); // the helper is asked again from here
  assert.match(await ask(), /Claude Code wasn’t found on this computer/);
  ext.chrome.helper = (m) => (m.cmd === 'status' ? { ok: true, claude: true, signedIn: false } : null);
  await ext.send({ type: 'ai-sign-in', stop: true });
  assert.match(await ask(), /Claude Code is signed out\. Open Settings and sign in to Claude again\./);

  // ChatGPT chosen: never connected, or a sign-in that expired.
  await ext.local.set({ 'easel.ai': { on: false, provider: 'chatgpt' } });
  assert.equal(await ask(), 'Ask Easel is off. Open Settings and connect ChatGPT to turn it on.');
  await ext.local.set({ 'easel.ai': { on: true, provider: 'chatgpt' } });
  assert.equal(await ask(), 'ChatGPT isn’t connected. Open Settings and connect ChatGPT.');
  await ext.local.set({ 'easel-chatgpt.account': { client_id: 'cid', subject: 's', email: 'x@example.edu' } });
  assert.equal(await ask(), 'The ChatGPT sign-in expired. Open Settings and sign in to ChatGPT again.');
  await ext.local.set({ 'easel.ai': { on: false } });
  assert.equal(await ask(), 'Ask Easel is off. Open Settings to turn on AI.');
});

test('Ask Easel: Stop pressed before the run has started means it never starts', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  ext.chrome.helper = claudeHelper();
  await ext.send({ type: 'ai-set', on: true });
  const port = ext.connect('chat');
  // The page goes away just as the background script looks up which AI to ask, once the export is built.
  const get = ext.local.get;
  let looked = 0;
  ext.local.get = async (keys) => {
    if (keys === 'easel.ai' && ++looked === 2) port.disconnectListeners.forEach((fn) => fn());
    return get(keys);
  };
  port.messageListeners.forEach((fn) => fn({ message: 'A long one' }));
  await ext.settle();
  ext.local.get = get;
  assert.equal(looked >= 2, true);
  assert.equal(ext.nativePorts.length, 0, 'the helper is not started');
});

test('turning AI off, or erasing, stops the prompts of a request that are not sent yet', async () => {
  for (const how of ['off', 'erase']) {
    const ext = await background(canvasRoutes());
    await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
    await ext.send({ type: 'sync' });
    // Twelve announcements: more than one prompt's worth.
    const raw = await ext.storage.cache.get('raw');
    raw.announcements = Array.from({ length: 12 }, (_, n) => ({ id: n + 1, title: `News ${n + 1}`, posted_at: '2026-12-01T10:00:00Z', text: `Something about week ${n + 1}.`, context_code: 'course_10' }));
    await ext.storage.cache.set('raw', raw);
    let erased = null;
    const asked = [];
    ext.chrome.helper = (message) => {
      if (message.cmd === 'status') return { ok: true, helper: 3, claude: true, signedIn: true };
      if (message.cmd === 'forget') return { ok: true, forgotten: true };
      asked.push(message.prompt);
      // The student turns AI off, or erases everything, while the first prompt is being answered.
      if (how === 'off') ext.local.held.set('easel.ai', JSON.stringify({ on: false, claudeUsed: true }));
      else erased = ext.send({ type: 'erase' });
      return { ok: true, json: Object.fromEntries(Array.from({ length: 8 }, (_, n) => [n + 1, `Summary ${n + 1}`])) };
    };
    await ext.send({ type: 'ai-set', on: true });
    const answer = (await ext.send({ type: 'api', path: '/api/summaries/announcements', body: { ids: raw.announcements.map((a) => a.id) } })).body;
    assert.equal(asked.length, 1, `${how}: the second prompt is not sent`);
    assert.match(answer.error, how === 'off' ? /AI was turned off/ : /just erased/);
    if (erased) assert.equal((await erased).ok, true);
  }
});

test('leaving Claude for ChatGPT tells the helper to forget, and an erase later still says Claude may hold a copy', async () => {
  const ext = await background(canvasRoutes());
  ext.chrome.helper = claudeHelper({ forget: () => new Promise(() => {}) });
  await ext.send({ type: 'ai-set', on: true });
  // Not waited for: a helper that never answers does not hold up the switch.
  const status = await ext.send({ type: 'ai-provider', provider: 'chatgpt' });
  assert.equal(status.provider, 'chatgpt');
  assert.equal(ext.native.filter(([, m]) => m.cmd === 'forget').length, 1);
  assert.deepEqual(JSON.parse(ext.local.held.get('easel.ai')), { on: false, provider: 'chatgpt', claudeUsed: true });
  // Then the helper is gone from this computer (or was never reachable): the page is told Claude was used.
  ext.chrome.helper = null;
  assert.deepEqual(await ext.send({ type: 'erase' }), { ok: true, chatgpt: null, claude: true, helper: 'not-reached' });
  assert.deepEqual(await keptNow(ext), [], 'the note that Claude was used goes last, with the rest');
  // Erased once, it is not said again.
  assert.equal((await ext.send({ type: 'erase' })).claude, false);
});

// ----- talking to the helper is Chrome's to allow, and asked of the student who sets up Claude -----

const chatSays = async (ext) => {
  const port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'What is due?' }));
  await ext.settle();
  return port.posted.map((e) => e.message).join(' ');
};

test('before Chrome has been asked, the helper is never reached and nothing is said about what is installed', async () => {
  const ext = await background(canvasRoutes(), { helper: 'never' });
  ext.chrome.helper = claudeHelper();
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  let status = await ext.send({ type: 'ai-status' });
  assert.deepEqual([status.provider, status.on, status.connected, status.claudeCode, status.settingUp], ['claude', false, false, { installed: false, claude: false, allowed: false }, undefined]);
  assert.deepEqual([ext.native, ext.nativePorts], [[], []]);
  // A sign-in or a trial run asked for all the same reaches nothing either, and fails in words.
  await ext.send({ type: 'ai-sign-in' });
  assert.match((await ext.send({ type: 'ai-try' })).tried.error, /^AI is off\./);
  assert.deepEqual([ext.native, ext.nativePorts], [[], []]);

  // "Set up Claude": the page has Chrome ask, in answer to the click, and then tells the background script.
  // Here Chrome hands a running background script the two calls at once.
  ext.chrome.granted.push('nativeMessaging');
  ext.chrome.bound = true;
  status = await ext.send({ type: 'ai-setup', start: true });
  assert.deepEqual([status.on, status.connected, status.claudeCode], [true, true, { installed: true, claude: true, signedIn: true }]);
  assert.equal(await chatSays(ext), '');
  assert.equal(ext.nativePorts.length, 1, 'the question went to the helper');
});

test('a yes given while the background script was running: it says Easel has to start again, restarts when asked, and comes back to Settings', async () => {
  const ext = await background(canvasRoutes(), { helper: 'late' });
  ext.chrome.helper = claudeHelper();
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  const status = await ext.send({ type: 'ai-setup', start: true });
  assert.deepEqual([status.on, status.connected, status.claudeCode, status.settingUp], [false, false, { installed: false, claude: false, restart: true }, true]);
  // With AI left on from before, Ask Easel says the same, not that something is missing on this computer.
  await ext.local.set({ 'easel.ai': { on: true, claudeUsed: true } });
  assert.equal(await chatSays(ext), 'Easel has to restart before it can reach Claude Code. Open Settings and click “Restart Easel” under AI.');
  assert.deepEqual([ext.native, ext.nativePorts], [[], []]);

  // Asked for where there is nothing to restart for (the helper is in reach, or Chrome has not said yes), nothing restarts.
  for (const helper of ['granted', 'never']) {
    const other = await background({}, { helper });
    assert.equal((await other.send({ type: 'ai-restart' })).provider, 'claude');
    assert.deepEqual([other.chrome.reloaded, other.local.held.has('easel-resume')], [undefined, false]);
  }

  // "Restart Easel": a note is left with the time, and Chrome starts Easel again.
  await ext.send({ type: 'ai-restart' });
  const note = JSON.parse(ext.local.held.get('easel-resume'));
  assert.deepEqual([ext.chrome.reloaded, Object.keys(note), Math.abs(Date.now() - note.at) < 5000], [1, ['at'], true]);
  const SETTINGS = 'chrome-extension://easel-only/pages/settings.html#ai';
  const keptBy = (from) => Object.fromEntries([...from.local.held].map(([k, v]) => [k, JSON.parse(v)]));

  // The background script that starts next has the two calls. It opens Settings where the student was, once.
  const next = await background(canvasRoutes(), { kept: keptBy(ext) });
  next.chrome.helper = claudeHelper();
  await next.settle();
  assert.deepEqual(next.tabs.created, [SETTINGS]);
  // If it was the toolbar button that woke it, that click opens no second page.
  await next.onClicked[0]();
  assert.equal(next.tabs.created.length, 1);
  // The helper is reached: the note has done its work and is gone.
  assert.deepEqual((await next.send({ type: 'ai-status' })).claudeCode, { installed: true, claude: true, signedIn: true });
  await next.settle();
  assert.equal(next.local.held.has('easel-resume'), false);

  // The restart did not help: the calls are still missing in the script that starts next.
  const same = await background(canvasRoutes(), { helper: 'late', kept: keptBy(ext) });
  await same.settle();
  assert.deepEqual(same.tabs.created, [SETTINGS]);
  // It says so, and that Chrome itself has to be started again. The restart is not offered or done a second time.
  assert.deepEqual((await same.send({ type: 'ai-status' })).claudeCode, { installed: false, claude: false, restart: true, restarted: true });
  assert.equal(await chatSays(same), 'Easel can’t reach Claude Code yet. Quit Chrome and open it again.');
  await same.send({ type: 'ai-restart' });
  assert.equal(same.chrome.reloaded, undefined, 'no second restart');
  // Started once more in the same state (the script had gone to sleep): Settings does not open again, and it still knows.
  const asleep = await background({}, { helper: 'late', kept: keptBy(same) });
  await asleep.settle();
  assert.deepEqual([asleep.tabs.created, (await asleep.send({ type: 'ai-status' })).claudeCode.restarted], [[], true]);
  // After Chrome was quit and opened again the calls are there: nothing opens, Claude is reached, the note goes.
  const reopened = await background({}, { kept: keptBy(same) });
  reopened.chrome.helper = claudeHelper();
  await reopened.settle();
  assert.deepEqual([reopened.tabs.created, (await reopened.send({ type: 'ai-status' })).claudeCode], [[], { installed: true, claude: true, signedIn: true }]);
  await reopened.settle();
  assert.equal(reopened.local.held.has('easel-resume'), false);

  // Chrome never brought the script back, and it starts much later for some other reason: no page opens by itself.
  const late = await background({}, { kept: { 'easel.ai': { on: true }, 'easel-resume': { at: Date.now() - 6 * 60 * 1000 } } });
  late.chrome.helper = claudeHelper();
  await late.settle();
  assert.deepEqual(late.tabs.created, []);
  // The toolbar button does what it always does.
  await late.onClicked[0]();
  assert.deepEqual(late.tabs.created, ['chrome-extension://easel-only/pages/dashboard.html']);
  // A note from within the last minutes still brings Settings back.
  const soon = await background({}, { kept: { 'easel-resume': { at: Date.now() - 4 * 60 * 1000 } } });
  await soon.settle();
  assert.deepEqual(soon.tabs.created, [SETTINGS]);

  // "Erase everything" takes the note with the rest.
  assert.equal((await asleep.send({ type: 'erase' })).ok, true);
  assert.deepEqual(await keptNow(asleep), []);
  // With no note, a start opens nothing.
  const plainStart = await background({}, { kept: { 'easel.ai': { on: true } } });
  await plainStart.settle();
  assert.deepEqual(plainStart.tabs.created, []);
});

test('leaving Claude stops an answer Claude is still writing, before the helper is told to forget', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  const order = [];
  ext.chrome.helper = claudeHelper({ forget: () => { order.push(`forget, the answer's connection closed: ${ext.nativePorts.every((p) => p.disconnected)}`); return { ok: true, forgotten: true }; } });
  await ext.send({ type: 'ai-set', on: true });
  const port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'A long one' }));
  await ext.settle();
  assert.deepEqual([ext.nativePorts.length, ext.nativePorts[0].disconnected, port.posted], [1, false, []], 'Claude is answering');

  await ext.send({ type: 'ai-provider', provider: 'chatgpt' });
  await ext.settle();
  // The page is told why its answer stopped, and the helper's run was closed first.
  assert.deepEqual(port.posted, [{ type: 'error', message: 'You switched to ChatGPT, so this answer from Claude was stopped.' }]);
  assert.deepEqual([ext.nativePorts[0].disconnected, order], [true, ['forget, the answer\'s connection closed: true']]);
  // Nothing wrote after the forget, so the note that Claude may hold a copy is rightly gone.
  assert.deepEqual(JSON.parse(ext.local.held.get('easel.ai')), { on: false, provider: 'chatgpt' });
});

test('turning AI off stops an answer that is being written, before the helper is told to forget', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  const order = [];
  ext.chrome.helper = claudeHelper({ forget: () => { order.push(`forget, the answer's connection closed: ${ext.nativePorts.every((p) => p.disconnected)}`); return { ok: true, forgotten: true }; } });
  await ext.send({ type: 'ai-set', on: true });
  const port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'A long one' }));
  await ext.settle();
  assert.deepEqual([ext.nativePorts.length, ext.nativePorts[0].disconnected, port.posted], [1, false, []], 'Claude is answering');

  assert.equal((await ext.send({ type: 'ai-set', on: false })).on, false);
  await ext.settle();
  // The page is told why its answer stopped, and the helper's run was closed before it was told to forget.
  assert.deepEqual(port.posted, [{ type: 'error', message: 'You turned off AI, so this answer was stopped.' }]);
  assert.deepEqual([ext.nativePorts[0].disconnected, order], [true, ['forget, the answer\'s connection closed: true']]);
  // Off already: turning it off again stops and asks nothing.
  order.length = 0;
  await ext.send({ type: 'ai-set', on: false });
  await ext.settle();
  assert.deepEqual(order, []);
});

test('Claude was working and Chrome no longer counts the permission: said as that, with AI left on, and never as something missing on this computer', async () => {
  const ext = await background(canvasRoutes(), { helper: 'withdrawn', kept: { 'easel.ai': { on: true, claudeUsed: true } } });
  ext.chrome.helper = claudeHelper();
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  let status = await ext.send({ type: 'ai-status' });
  assert.deepEqual([status.on, status.connected, status.claudeCode, status.settingUp], [true, false, { installed: false, claude: false, allowed: false }, undefined]);
  const said = await chatSays(ext);
  assert.equal(said, 'Chrome has stopped Easel from reaching Claude Code on this computer. Open Settings and click Allow under AI.');
  assert.doesNotMatch(said, /not set up|isn’t set up|not found|wasn’t found|setup command|signed out/);
  // Nothing was asked of the AI meanwhile, and the helper was not reached.
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true });
  assert.deepEqual([ext.native, ext.nativePorts], [[], []]);
  // "Allow" on the settings page, and Chrome says yes: Claude answers again without anything else being done.
  ext.chrome.granted.push('nativeMessaging');
  status = await ext.send({ type: 'ai-status' });
  assert.deepEqual([status.on, status.connected, status.claudeCode], [true, true, { installed: true, claude: true, signedIn: true }]);
  assert.equal(await chatSays(ext), '');
});

test('the helper says which version it is: one from before version 3 is marked as older, and only that', async () => {
  const ext = await background({});
  const helperOf = (version) => (message) => (message.cmd === 'status' ? { ok: true, ...(version ? { helper: version } : {}), claude: true, signedIn: true } : { ok: false, error: 'not understood' });
  for (const [version, old] of [[3, undefined], [4, undefined], [2, true], [1, true], [null, true], ['new', true]]) {
    ext.chrome.helper = helperOf(version);
    const status = await ext.send({ type: 'ai-status' });
    assert.deepEqual(status.claudeCode, { installed: true, claude: true, signedIn: true, ...(old ? { old } : {}) }, String(version));
    // An older helper still answers questions: Claude counts as connected.
    assert.equal(status.connected, true);
  }
  // No helper at all is not an older one.
  ext.chrome.helper = null;
  assert.deepEqual((await ext.send({ type: 'ai-status' })).claudeCode, { installed: false, claude: false });
});

test('erase: a helper that will not delete its copy is told apart from one that did not answer, and the permission goes back after it was asked', async () => {
  const ext = await background({});
  const order = [];
  ext.chrome.helper = claudeHelper({ forget: () => { order.push(`forget, allowed: ${ext.chrome.granted.includes('nativeMessaging')}`); return { ok: false, refused: true, error: 'The helper will not delete /somewhere: it is not a folder of its own.' }; } });
  await ext.send({ type: 'ai-set', on: true });
  assert.deepEqual(await ext.send({ type: 'erase' }), { ok: true, chatgpt: null, claude: true, helper: 'refused' });
  assert.deepEqual([order, ext.chrome.takenBack, ext.chrome.granted], [['forget, allowed: true'], ['nativeMessaging'], []]);
  // Afterwards Easel is where a student who never set up Claude is.
  assert.deepEqual((await ext.send({ type: 'ai-status' })).claudeCode, { installed: false, claude: false, allowed: false });
  assert.deepEqual(await keptNow(ext), []);
});

test('leaving Claude: once the helper has forgotten, the permission goes back and a later erase has no copy to warn about', async () => {
  const ext = await background({});
  ext.chrome.helper = claudeHelper();
  await ext.send({ type: 'ai-set', on: true });
  await ext.send({ type: 'ai-provider', provider: 'chatgpt' });
  await ext.settle();
  assert.deepEqual([ext.native.map(([, m]) => m.cmd).filter((cmd) => cmd === 'forget'), ext.chrome.takenBack, JSON.parse(ext.local.held.get('easel.ai'))], [['forget'], ['nativeMessaging'], { on: false, provider: 'chatgpt' }]);
  assert.deepEqual(await ext.send({ type: 'erase' }), { ok: true, chatgpt: null, claude: false, helper: 'not-reached' });

  // Back at Claude before the helper has answered: the permission stays, and so does the note that Claude was used.
  const back = await background({});
  let answer = null;
  back.chrome.helper = claudeHelper({ forget: () => new Promise((resolve) => { answer = resolve; }) });
  await back.send({ type: 'ai-set', on: true });
  await back.send({ type: 'ai-provider', provider: 'chatgpt' });
  await back.send({ type: 'ai-provider', provider: 'claude' });
  answer({ ok: true, forgotten: true });
  await back.settle();
  assert.deepEqual([back.chrome.takenBack, back.chrome.granted, JSON.parse(back.local.held.get('easel.ai'))], [[], ['nativeMessaging'], { on: false, claudeUsed: true }]);
});
