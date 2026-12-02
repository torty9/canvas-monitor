// Loads the extension's background script outside Chrome and runs its Canvas readers against a fake Canvas.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const base = 'https://canvas.example.edu';
const source = fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8');

// routes: path (with query) -> body, or a function returning a Response.
// extra: anything the sandbox should see instead of the real thing (a timer that does not wait).
function load(routes, extra = {}) {
  const calls = [];
  const listener = () => ({ addListener() {} });
  const chrome = {
    runtime: { onInstalled: listener(), onStartup: listener(), onMessage: listener(), getManifest: () => ({ version: 'test' }), id: 'test' },
    alarms: { onAlarm: listener(), create() {} },
    action: { onClicked: listener() },
  };
  const fetch = async (url, options = {}) => {
    calls.push(url);
    assert.equal(options.method, undefined, 'Canvas is only ever read with GET');
    const route = Object.keys(routes).find((r) => url === base + r || url === r);
    if (!route) return new Response('not found', { status: 404 });
    const answer = routes[route];
    return typeof answer === 'function' ? answer() : new Response(JSON.stringify(answer), { headers: { 'Content-Type': 'application/json' } });
  };
  const context = vm.createContext({ chrome, fetch, importScripts() {}, URL, Response, console, setTimeout, AbortSignal, btoa, Uint8Array, ...extra });
  vm.runInContext(source, context);
  // Values made inside the sandbox have their own Object and Array; copy them out as plain data.
  const plain = (promise) => promise.then((value) => JSON.parse(JSON.stringify(value)));
  return { calls, collectSnapshot: (...a) => plain(context.collectSnapshot(...a)), collectSyllabus: (...a) => plain(context.collectSyllabus(...a)), htmlToText: context.htmlToText,
    canvasAddress: context.canvasAddress, notReadable: (...a) => plain(context.notReadable(...a)), chrome,
    ensureServer: () => plain(context.ensureServer()), startAndOpen: (...a) => plain(context.startAndOpen(...a)) };
}

const coursesPath = '/api/v1/courses?enrollment_state=active&include[]=term&include[]=total_scores&per_page=100';
const groupsPath = (id) => `/api/v1/courses/${id}/assignment_groups?per_page=100`;
const assignmentsPath = (id) => `/api/v1/courses/${id}/assignments?include[]=submission&include[]=checkpoints&per_page=100`;
const student = { type: 'student', computed_current_score: 91.5, computed_current_grade: 'A-' };

test('snapshot: student classes only, every page, trimmed to what the dashboard uses', async () => {
  const page2 = `${base}/api/v1/courses/10/assignments?page=2`;
  const ext = load({
    [coursesPath]: [
      { id: 10, name: 'Intro Biology', course_code: 'BIO 101', term: { name: 'Fall 2026', id: 1 }, apply_assignment_group_weights: true, enrollments: [student], secret: 'x' },
      { id: 11, name: 'Class I teach', enrollments: [{ type: 'teacher' }] },
      { id: 12, name: 'Ended', access_restricted_by_date: true, enrollments: [student] },
      { id: 13, name: 'Broken', course_code: 'BRK 1', enrollments: [student] },
    ],
    [groupsPath(10)]: [{ id: 1, name: 'Homework', group_weight: 40, rules: { drop_lowest: 1 }, position: 3 }],
    [assignmentsPath(10)]: () => new Response(JSON.stringify([{
      id: 100, name: 'Lab report', points_possible: 50, secure_params: 'x',
      description: '<p>Use the <a href="/courses/10/files/3">template</a> &amp; cite sources.</p><script>alert(1)</script>',
      rubric: [{ description: 'Method', long_description: '<b>Clear</b> steps', points: 20, ratings: [{ description: 'Full', long_description: '', points: 20 }] }],
      submission: { submitted_at: null, workflow_state: 'unsubmitted', preview_url: 'x', sub_assignment_submissions: [{ sub_assignment_tag: 'reply_to_topic', submitted_at: 'y' }] },
    }]), { headers: { link: `<${page2}>; rel="next", <${base}/first>; rel="first"` } }),
    [page2]: [{ id: 101, name: 'Reading quiz', points_possible: 10 }],
    [groupsPath(13)]: () => new Response('boom', { status: 500 }),
    [assignmentsPath(13)]: [],
  });
  // Announcements and calendar are asked for with dates in the address; answer whatever is asked.
  const out = await ext.collectSnapshot(base).catch((err) => err);
  assert.deepEqual(out.snapshot.map((s) => s.c), [{ id: 10, name: 'Intro Biology', course_code: 'BIO 101', term: { name: 'Fall 2026' },
    apply_assignment_group_weights: true, score: 91.5, grade: 'A-' }]);
  assert.deepEqual(out.snapshot[0].groups, [{ id: 1, name: 'Homework', group_weight: 40, rules: { drop_lowest: 1 } }]);
  assert.deepEqual(out.snapshot[0].as.map((a) => a.id), [100, 101]);
  const lab = out.snapshot[0].as[0];
  assert.equal(lab.description, `Use the template (${base}/courses/10/files/3) & cite sources.`);
  assert.deepEqual(lab.rubric, [{ description: 'Method', long_description: 'Clear steps', points: 20, ratings: [{ description: 'Full', long_description: '', points: 20 }] }]);
  assert.deepEqual(lab.submission, { submitted_at: null, workflow_state: 'unsubmitted', subs: [{ tag: 'reply_to_topic', submitted_at: 'y' }] });
  assert.ok(!('secure_params' in lab));
  // The class that failed is named, not silently dropped; the two side reads failed too (404 here).
  assert.deepEqual(out.failed, [13]);
  assert.deepEqual(out.warnings, ['BRK 1: Canvas answered 500 for /api/v1/courses/13/assignment_groups', 'Announcements: Canvas answered 404 for /api/v1/announcements', 'Calendar: Canvas answered 404 for /api/v1/calendar_events']);
  assert.ok(ext.calls.every((url) => url.startsWith(base + '/')));
  assert.ok(!ext.calls.some((url) => url.includes('/courses/11/') || url.includes('/courses/12/')));
});

test('snapshot: being signed out is reported as such, not as empty data', async () => {
  const unauthorized = load({ [coursesPath]: () => new Response('', { status: 401 }) });
  assert.equal((await unauthorized.collectSnapshot(base).catch((err) => err)).code, 'signed_out');

  const blocked = load({ [coursesPath]: () => { throw new TypeError('Failed to fetch'); } });
  assert.equal((await blocked.collectSnapshot(base).catch((err) => err)).code, 'unreachable');

  // Signed out halfway through: the whole sync fails rather than delivering half the classes.
  const midway = load({
    [coursesPath]: [{ id: 10, name: 'Intro Biology', enrollments: [student] }],
    [groupsPath(10)]: [],
    [assignmentsPath(10)]: () => new Response('', { status: 401 }),
  });
  assert.equal((await midway.collectSnapshot(base).catch((err) => err)).code, 'signed_out');
});

test('syllabus: reads the page and its linked files, and skips files already held', async () => {
  const routes = {
    '/api/v1/courses/10?include[]=syllabus_body': { syllabus_body: '<p>Final exam: Dec 14.</p><a href="/courses/10/files/7/download">Schedule</a><a href="/courses/10/files/8">Slides</a>' },
    '/api/v1/courses/10/front_page': { body: '<a href="/courses/10/files/9">Course syllabus (PDF)</a><a href="/courses/10/files/99">Reading list</a>' },
    '/api/v1/courses/10/modules?include[]=items&per_page=50': [{ items: [
      { title: 'Syllabus and policies', type: 'Page', page_url: 'syllabus-and-policies' },
      { title: 'Week 1 notes', type: 'Page', page_url: 'week-1' },
    ] }],
    '/api/v1/courses/10/pages/syllabus-and-policies': { title: 'Policies', body: '<p>Late work loses 10%.</p>' },
    '/api/v1/courses/10/files/7': { display_name: 'schedule.txt', size: 5, updated_at: 'v2', url: `${base}/download/7` },
    '/api/v1/courses/10/files/8': { display_name: 'slides.key', size: 5, updated_at: 'v1', url: `${base}/download/8` },
    '/api/v1/courses/10/files/9': { display_name: 'syllabus.pdf', size: 5, updated_at: 'v1', url: `${base}/download/9` },
    [`${base}/download/7`]: () => new Response(Buffer.from('hello')),
  };
  const ext = load(routes);
  const out = await ext.collectSyllabus(base, { courseId: 10, have: { 9: 'v1' } });
  assert.equal(out.bodyText, 'Final exam: Dec 14.\nSchedule Slides');
  assert.deepEqual(out.pages, [{ title: 'Policies', text: 'Late work loses 10%.' }]);
  assert.deepEqual(out.files, [
    { id: '7', name: 'schedule.txt', size: 5, updatedAt: 'v2', data: Buffer.from('hello').toString('base64') },
    { id: '8', name: 'slides.key', size: 5, updatedAt: 'v1', error: 'Not a document type this can read.' },
    { id: '9', name: 'syllabus.pdf', size: 5, updatedAt: 'v1' }, // unchanged since last time: not downloaded
  ]);
  assert.ok(!ext.calls.some((url) => url.includes('/download/9') || url.includes('/files/99') || url.includes('week-1')));

  assert.equal(await load({}).collectSyllabus(base, { courseId: 10 }), null);
});

test('syllabus files are only downloaded from Canvas or its file servers', async () => {
  const ext = load({
    '/api/v1/courses/10?include[]=syllabus_body': { syllabus_body: '<a href="/courses/10/files/7">A</a><a href="/courses/10/files/8">B</a><a href="/courses/10/files/9">C</a>' },
    '/api/v1/courses/10/files/7': { display_name: 'a.txt', size: 1, updated_at: 'v1', url: 'https://evil.example/a.txt' },
    '/api/v1/courses/10/files/8': { display_name: 'b.txt', size: 1, updated_at: 'v1', url: 'http://canvas.example.edu/b.txt' },
    '/api/v1/courses/10/files/9': { display_name: 'c.txt', size: 1, updated_at: 'v1', url: 'https://cdn.inscloudgate.net/c.txt' },
    'https://cdn.inscloudgate.net/c.txt': () => new Response(Buffer.from('c')),
  });
  const out = await ext.collectSyllabus(base, { courseId: 10 });
  assert.deepEqual(out.files.map((f) => [f.name, f.error || 'downloaded']), [['a.txt', 'Could not download the file.'], ['b.txt', 'Could not download the file.'], ['c.txt', 'downloaded']]);
  assert.ok(!ext.calls.some((url) => url.includes('evil.example') || url.startsWith('http://')));
});

test('cut-off markup does not stall the text converter', () => {
  const { htmlToText } = load({});
  const started = Date.now();
  for (const html of ['<'.repeat(200000), '<img src="x" '.repeat(15000), '<a href='.repeat(25000)]) htmlToText(html, base);
  assert.equal(htmlToText('<p>3 &lt; 5 and <b>bold</b></p> then 2 < 3', base), '3 < 5 and bold\nthen 2 < 3');
  assert.ok(Date.now() - started < 3000, `took ${Date.now() - started} ms`);
});

test('the Canvas address comes from the dashboard, and only an allowed https address is read', async () => {
  const ping = 'http://localhost:4747/api/ping';
  const data = 'http://localhost:4747/api/data';
  const ext = load({ [data]: { baseUrl: 'https://old.instructure.com/' } });
  assert.equal(await ext.canvasAddress({ ok: true, canvas: 'https://canvas.example.edu' }), base);
  assert.equal(await ext.canvasAddress({ ok: true, canvas: 'http://canvas.example.edu' }), null);
  assert.equal(await ext.canvasAddress({ ok: true, canvas: 'javascript:alert(1)' }), null);
  // A dashboard from before the address came with the ping still names it in its data.
  assert.equal(await ext.canvasAddress({ ok: true }), 'https://old.instructure.com');
  assert.ok(!ext.calls.includes(ping));

  // Nothing is read from a Canvas that Chrome has not allowed; the sync reports why instead.
  const asked = [];
  ext.chrome.permissions = { contains: async (what) => (asked.push(what.origins[0]), what.origins[0] === 'https://school.instructure.com/*') };
  assert.equal(await ext.notReadable('https://school.instructure.com'), null);
  const blocked = await ext.notReadable(base);
  assert.equal(blocked.error, 'no_access');
  assert.match(blocked.message, /canvas\.example\.edu/);
  assert.equal((await ext.notReadable(null)).error, 'no_address');
  assert.deepEqual(asked, ['https://school.instructure.com/*', base + '/*']);
});

test('when Easel cannot start, the page gets a short reason code and Try again does not open more tabs', async () => {
  const noWait = { setTimeout: (fn) => setTimeout(fn, 0) };
  const off = () => {
    const ext = load({}, noWait); // nothing answers on localhost: Easel is off
    const opened = [];
    ext.chrome.runtime.getURL = (file) => 'chrome-extension://easel/' + file;
    ext.chrome.tabs = { create: async ({ url }) => opened.push(['new', url]), update: async (id, { url }) => opened.push([id, url]), remove: async (id) => opened.push([id, 'closed']), query: async () => [] };
    return { ext, opened };
  };

  // The helper is not registered with Chrome: sending to it throws.
  const none = off();
  none.ext.chrome.runtime.sendNativeMessage = async () => { throw new Error('Specified native messaging host not found.'); };
  assert.deepEqual(await none.ext.ensureServer(), { ok: false, reason: 'helper' });
  assert.deepEqual(await none.ext.startAndOpen(), { ok: false, reason: 'helper' });
  assert.deepEqual(none.opened, [['new', 'chrome-extension://easel/offline.html#helper']]);
  // Asked by the page's Try again (tab 7): the page shows the reason itself, no tab is opened.
  assert.deepEqual(await none.ext.startAndOpen(7), { ok: false, reason: 'helper' });
  assert.equal(none.opened.length, 1);

  // The helper answered, but Easel never came up; or the helper could not start it.
  const down = off();
  down.ext.chrome.runtime.sendNativeMessage = async () => ({ ok: true, started: true });
  assert.deepEqual(await down.ext.ensureServer(), { ok: false, reason: 'start' });
  down.ext.chrome.runtime.sendNativeMessage = async () => ({ ok: false, error: 'spawn node ENOENT' });
  assert.deepEqual(await down.ext.startAndOpen(), { ok: false, reason: 'start' });
  assert.deepEqual(down.opened, [['new', 'chrome-extension://easel/offline.html#start']]);
  down.ext.chrome.runtime.sendNativeMessage = async () => ({ ok: false, reason: 'canvas' });
  assert.deepEqual(await down.ext.ensureServer(), { ok: false, reason: 'canvas' });

  // Easel is already on: the helper is not asked, and Try again takes its own tab where the click would go.
  const on = (canvas, allowed, tabs = []) => {
    const ext = load({ 'http://localhost:4747/api/ping': { ok: true, app: 'easel', canvas } }, noWait);
    const went = [];
    ext.chrome.runtime.sendNativeMessage = async () => assert.fail('the helper is only asked while Easel is off');
    ext.chrome.runtime.getURL = (file) => 'chrome-extension://easel/' + file;
    ext.chrome.tabs = { create: async ({ url }) => went.push(['new', url]), update: async (id, { url }) => went.push([id, url]), remove: async (id) => went.push([id, 'closed']), query: async () => tabs };
    ext.chrome.windows = { update() {} };
    ext.chrome.permissions = { contains: async () => allowed };
    ext.chrome.action.setBadgeText = ext.chrome.action.setTitle = ext.chrome.action.setBadgeBackgroundColor = () => {};
    ext.chrome.storage = { local: { set: async () => {} } };
    return { ext, went };
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20)); // the sync that follows is not waited for
  const fresh = on('https://school.instructure.com', true);
  assert.deepEqual(await fresh.ext.startAndOpen(7), { ok: true });
  assert.deepEqual(fresh.went, [[7, 'http://localhost:4747/']]);
  await settle();
  const second = on('https://school.instructure.com', true, [{ id: 3, windowId: 1 }]);
  assert.deepEqual(await second.ext.startAndOpen(7), { ok: true });
  assert.deepEqual(second.went, [[3, 'http://localhost:4747/'], [7, 'closed']]);
  await settle();
  const ownAddress = on('https://canvas.example.edu', false);
  assert.deepEqual(await ownAddress.ext.startAndOpen(), { ok: true });
  assert.deepEqual(ownAddress.went, [['new', 'chrome-extension://easel/connect.html']]);
});

// The two pages the toolbar button can open instead of the dashboard.
const page = (name) => fs.readFileSync(path.join(__dirname, '..', 'extension', name), 'utf8');

function loadOffline(hash, answer) {
  const el = () => ({ textContent: '', disabled: false, children: [], listeners: {},
    replaceChildren(...kids) { this.children = kids; this.textContent = kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); },
    addEventListener(type, fn) { this.listeners[type] = fn; } });
  const els = { fix: el(), retry: el(), why: el() };
  const location = { hash };
  const sent = [];
  const context = vm.createContext({
    document: { getElementById: (id) => els[id], createElement: (tag) => ({ tag, textContent: '' }) },
    location,
    history: { replaceState: (a, b, to) => (location.hash = to) },
    chrome: { runtime: { lastError: null, sendMessage: (msg, done) => (sent.push(msg), done(answer)) } },
  });
  vm.runInContext(page('offline.js'), context);
  return { ...els, location, sent: () => JSON.parse(JSON.stringify(sent)) };
}

test('"Easel could not start" gives the fix for the reason it was opened with', () => {
  const helper = loadOffline('#helper');
  assert.equal(helper.fix.textContent, "Easel's helper isn't set up. In Terminal, in the Easel folder, run npm run setup.");
  assert.deepEqual(helper.fix.children.filter((k) => typeof k !== 'string').map((k) => [k.tag, k.textContent]), [['code', 'npm run setup']]);
  assert.equal(loadOffline('#canvas').fix.textContent, "Easel doesn't know your Canvas yet. Run npm run setup.");
  const start = "Easel didn't start. Run npm start in the Easel folder to see why. If you have not run npm run setup yet, do that first.";
  assert.equal(loadOffline('#start').fix.textContent, start);
  // Anything else after the "#" is not shown; the page falls back to the general text.
  for (const hash of ['', '#', '#toString', '#The%20launcher%20is%20not%20set%20up', '#<b>x</b>']) assert.equal(loadOffline(hash).fix.textContent, start, hash);

  // Try again asks the background script to start Easel, and shows the reason it comes back with.
  const again = loadOffline('#helper', { ok: false, reason: 'start' });
  again.retry.listeners.click();
  assert.deepEqual(again.sent(), [{ type: 'start' }]);
  assert.equal(again.fix.textContent, start);
  assert.equal(again.location.hash, '#start');
  assert.equal(again.why.textContent, "Easel still didn't start.");
  assert.deepEqual([again.retry.textContent, again.retry.disabled], ['Try again', false]);
  // When it worked, the background script moves this tab on; the page only waits.
  const worked = loadOffline('#helper', { ok: true });
  worked.retry.listeners.click();
  assert.deepEqual([worked.retry.textContent, worked.retry.disabled, worked.why.textContent], ['Starting…', true, '']);
});

test('the connect and "could not start" pages: one name, the accent button, a focus ring', () => {
  for (const name of ['connect.html', 'offline.html', 'connect.js', 'offline.js']) {
    const text = page(name);
    assert.doesNotMatch(text, /Easel Sync|launcher|Canvas address/i, name);
  }
  for (const name of ['connect.html', 'offline.html']) {
    const css = page(name);
    assert.match(css, /--accent: #0071e3/, name);
    assert.match(css, /button \{[^}]*color: #fff; background: var\(--accent\);[^}]*border-radius: 999px; min-height: 36px;/, name);
    assert.match(css, /:focus-visible \{ outline: 2px solid var\(--ring\); outline-offset: 2px; \}/, name);
    assert.match(css, /\[hidden\] \{ display: none !important; \}/, name);
    // The accent is the same in dark, where the link blue would be too light under white text.
    assert.doesNotMatch(css.slice(css.indexOf('prefers-color-scheme: dark')).split('}')[0], /--accent/, name);
  }
  assert.match(page('offline.html'), /<button id="retry" type="button">Try again<\/button>/);
  assert.match(page('connect.html'), /Wrong Canvas\? Run <code>npm run setup<\/code> in the Easel folder to change it\./);
});

// The materials reader lives in its own file, next to the assignment reader it builds on.
function loadMaterials(routes) {
  const calls = [];
  const fetch = async (url, options = {}) => {
    calls.push(url);
    assert.equal(options.method, undefined, 'Canvas is only ever read with GET');
    const route = Object.keys(routes).find((r) => url === base + r || url === r);
    if (!route) return new Response('not found', { status: 404 });
    const answer = routes[route];
    return typeof answer === 'function' ? answer() : new Response(JSON.stringify(answer), { headers: { 'Content-Type': 'application/json' } });
  };
  const context = vm.createContext({ fetch, URL, Response, console, AbortSignal, btoa, Uint8Array });
  for (const name of ['assignment.js', 'materials.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'extension', name), 'utf8'), context);
  const plain = (promise) => promise.then((value) => JSON.parse(JSON.stringify(value)));
  return { calls, collectMaterials: (...a) => plain(context.collectMaterials(...a)), fetchCourseFile: (...a) => plain(context.fetchCourseFile(...a)) };
}

test('materials: modules, their pages and files, the term\'s announcements, and files linked from them', async () => {
  const ext = loadMaterials({
    '/api/v1/courses/10/modules?include[]=items&include[]=content_details&per_page=50': [
      { id: 1, name: 'Final Exam + Review', items: [
        { type: 'SubHeader', title: 'Read this first' },
        { type: 'File', title: 'Study Guide for Final', content_id: 7, html_url: `${base}/courses/10/modules/items/1` },
        { type: 'Page', title: 'Exam rules', page_url: 'exam-rules' },
        { type: 'Quiz', title: 'Final', content_details: { due_at: '2026-12-10T05:59:00Z', points_possible: 100, locked_for_user: true } },
        { type: 'ExternalUrl', title: 'Textbook', external_url: 'https://book.example.com/ch1' },
      ] },
      { id: 2, name: 'Long module', items_url: 'x' }, // Canvas left the items out
    ],
    '/api/v1/courses/10/modules/2/items?include[]=content_details&per_page=100': [{ type: 'File', title: 'Slides', content_id: 8 }],
    '/api/v1/courses/10/pages/exam-rules': { url: 'exam-rules', title: 'Exam rules', updated_at: 'p1', body: '<p>Closed book. See the <a href="/courses/10/files/9/download?wrap=1">formula sheet</a>.</p>' },
    '/api/v1/courses/10/files/7': { display_name: 'Study Guide for Final.pdf', size: 1000, updated_at: 'v1' },
    '/api/v1/courses/10/files/8': { display_name: 'slides.pptx', size: 2000, updated_at: 'v1', locked_for_user: true },
    '/api/v1/courses/10/files/9': { display_name: 'formulas.docx', size: 300, updated_at: 'v3' },
  });
  const out = await ext.collectMaterials(base, { courseId: 10, linked: [{ id: '11', from: 'instructions of “Essay”' }, { id: 'nope', from: 'x' }] });
  assert.deepEqual(out.modules.map((m) => [m.name, m.items.map((i) => i.type)]), [
    ['Final Exam + Review', ['SubHeader', 'File', 'Page', 'Quiz', 'ExternalUrl']], ['Long module', ['File']]]);
  assert.deepEqual(out.modules[0].items[3], { type: 'Quiz', title: 'Final', indent: 0, url: null, due: '2026-12-10T05:59:00Z', points: 100, locked: true });
  assert.equal(out.modules[0].items[4].link, 'https://book.example.com/ch1');
  assert.deepEqual(out.pages, [{ slug: 'exam-rules', title: 'Exam rules', updatedAt: 'p1', url: null,
    text: `Closed book. See the formula sheet (${base}/courses/10/files/9/download?wrap=1).` }]);
  assert.deepEqual(out.files, [
    { id: '7', name: 'Study Guide for Final.pdf', size: 1000, updatedAt: 'v1', locked: false, from: 'module “Final Exam + Review”' },
    { id: '8', name: 'slides.pptx', size: 2000, updatedAt: 'v1', locked: true, from: 'module “Long module”' },
    { id: '9', name: 'formulas.docx', size: 300, updatedAt: 'v3', locked: false, from: 'page “Exam rules”' },
    { id: '11', name: 'file', from: 'instructions of “Essay”', error: 'Canvas would not open this file.' },
  ]);
  assert.deepEqual(out.warnings, ['Canvas would not list the announcements of this class.']);
  assert.ok(!ext.calls.some((url) => url.includes('download')), 'no file is downloaded while listing');
});

test('materials: a file is downloaded only from Canvas or its file servers, and never when locked', async () => {
  const ext = loadMaterials({
    '/api/v1/courses/10/files/7': { display_name: 'guide.txt', size: 5, updated_at: 'v1', url: 'https://files.inscloudgate.net/7' },
    'https://files.inscloudgate.net/7': () => new Response(Buffer.from('hello')),
    '/api/v1/courses/10/files/8': { display_name: 'b.txt', size: 5, updated_at: 'v1', url: 'https://evil.example.com/8' },
    '/api/v1/courses/10/files/9': { display_name: 'c.txt', size: 5, updated_at: 'v1', locked_for_user: true, url: `${base}/download/9` },
  });
  assert.deepEqual(await ext.fetchCourseFile(base, 10, '7'), { courseId: 10, id: '7', name: 'guide.txt', size: 5, updatedAt: 'v1', data: Buffer.from('hello').toString('base64') });
  assert.equal((await ext.fetchCourseFile(base, 10, '8')).error, 'The file is stored outside Canvas.');
  assert.equal((await ext.fetchCourseFile(base, 10, '9')).error, 'The file is locked in Canvas.');
  assert.equal((await ext.fetchCourseFile(base, 10, '../3')).error, 'Invalid file.');
  assert.ok(!ext.calls.some((url) => url.includes('evil') || url.includes('download/9')));
});
