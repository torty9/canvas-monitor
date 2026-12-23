// The background script: how it loads, reads Canvas and answers the pages.
const { test } = require('node:test');
const { assert, fs, path, EXT, read, shipped, vm, said, CANVAS, plain, backgroundFiles, background, NO_CHATGPT, soon, canvasRoutes, keptNow, claudeHelper, chatSays } = require('./support/whole-background');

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
  assert.deepEqual(view.courses[0].syllabus.sources, ['the Canvas syllabus page', 'the file “syllabus.pdf”']);
  assert.deepEqual(view.courses[0].syllabus.highlights, ['The final exam is on December 14 at 9 am.']);
  assert.match(view.activity[0].message, /^Read the syllabus for BIO 101 from the Canvas syllabus page and the file “syllabus\.pdf”\.$/);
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
  const routes = canvasRoutes();
  const ext = await background(routes);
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
  assert.deepEqual((await ext.storage.cache.keys()).sort(), ['packet.10-100', 'packets', 'raw']);
  // The page names an assignment by its numbers; anything else is not taken.
  for (const bad of [{ courseId: '10', assignmentId: 100 }, { courseId: 10 }, { courseId: 10, assignmentId: -1 }, { courseId: 10, assignmentId: 100.5 }]) {
    assert.equal(await ext.send({ type: 'assignment-materials', ...bad }), undefined);
  }
  // Kept through a sync, and let go with the first one that no longer finds the assignment in Canvas.
  assert.equal((await ext.send({ type: 'sync' })).ok, true);
  assert.ok((await ext.storage.cache.keys()).includes('packet.10-100'));
  const list = Object.keys(routes).find((route) => /\/courses\/10\/assignments\?/.test(route));
  routes[list] = routes[list].filter((a) => a.id !== 100);
  assert.equal((await ext.send({ type: 'sync' })).ok, true);
  assert.deepEqual(await ext.storage.cache.keys(), ['raw']);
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
  assert.deepEqual((await ext.storage.cache.keys()).sort(), ['material-files.10', 'material-text.10.21', 'materials.10', 'raw']);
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
    for (const type of ['sync', 'read-syllabi', 'ai-status', 'ai-try', 'ai-sign-in', 'ai-provider', 'ai-setup', 'ai-set', 'chatgpt-begin', 'chatgpt-cancel', 'chatgpt-sign-out', 'chatgpt-welcomed']) assert.equal(await ext.send({ type }, sender), undefined, `${type} from ${sender.url}`);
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
  // (All but the To Do rules, which only the dashboard draws from, and the look at an address, which only its first page takes.)
  assert.deepEqual([...read('pages/syllabus.html').matchAll(/<script src="([^"]+)">/g)].map((m) => m[1]).slice(0, -1), [...html.matchAll(/<script src="([^"]+)">/g)].map((m) => m[1]).slice(0, -2).filter((src) => !['../lib/todo.js', '../lib/canvas-reach.js'].includes(src)));
});

test('the syllabi of the other classes are read though four classes keep failing', async () => {
  const ids = [1, 2, 3, 4, 5, 6];
  const routes = { '/api/v1/courses?enrollment_state=active&include[]=term&include[]=total_scores&per_page=100': ids.map((id) => ({ id, name: `Class ${id}`, course_code: `C ${id}`, enrollments: [{ type: 'student' }] })) };
  for (const id of ids) {
    routes[`/api/v1/courses/${id}/assignment_groups?per_page=100`] = [];
    routes[`/api/v1/courses/${id}/assignments?include[]=submission&include[]=checkpoints&include[]=sub_assignment_submissions&per_page=100`] = [{ id: id * 100, name: `Work ${id}`, points_possible: 1, due_at: soon, submission_types: ['online_upload'] }];
    routes[`/api/v1/courses/${id}?include[]=syllabus_body`] = () => (id <= 4 ? new Response('', { status: 403 }) : { syllabus_body: `<p>Class ${id}: the final exam is on December 14.</p>` });
  }
  const ext = await background(routes);
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  assert.equal((await ext.send({ type: 'sync' })).ok, true);
  await ext.send({ type: 'read-syllabi' });
  assert.deepEqual((await ext.api().request('/api/data')).body.courses.map((c) => [c.id, Boolean(c.syllabus)]), ids.map((id) => [id, id > 4]));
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
