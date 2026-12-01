// Loads the extension's background script outside Chrome and runs its Canvas readers against a fake Canvas.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const base = 'https://canvas.example.edu';
const source = fs.readFileSync(path.join(__dirname, '..', 'extension', 'background.js'), 'utf8');

// routes: path (with query) -> body, or a function returning a Response.
function load(routes) {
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
  const context = vm.createContext({ chrome, fetch, importScripts() {}, URL, Response, console, setTimeout, AbortSignal, btoa, Uint8Array });
  vm.runInContext(source, context);
  // Values made inside the sandbox have their own Object and Array; copy them out as plain data.
  const plain = (promise) => promise.then((value) => JSON.parse(JSON.stringify(value)));
  return { calls, collectSnapshot: (...a) => plain(context.collectSnapshot(...a)), collectSyllabus: (...a) => plain(context.collectSyllabus(...a)), htmlToText: context.htmlToText,
    canvasAddress: context.canvasAddress, notReadable: (...a) => plain(context.notReadable(...a)), chrome };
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
