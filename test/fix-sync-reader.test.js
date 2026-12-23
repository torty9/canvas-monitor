// The Canvas reader (collectSnapshot in extension-only/lib/canvas.js) against a stand-in Canvas
// (test/support/fake-canvas.js): pages, a class that fails, the kinds of 401, a busy Canvas, one that
// never answers, and a page where data should be. Slow classes and next pages from another
// address are in fix-sync-limits.test.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BASE, fakeCanvas, course } = require('./support/fake-canvas');
const { collectSnapshot } = require('../extension-only/lib/canvas');
const { acceptSnapshot } = require('../extension-only/lib/raw');
const { EaselState } = require('../extension-only/lib/state');
const { memoryStorage } = require('./support/memory');

const CLASSES = /^\/api\/v1\/courses\?/;
const PARTS = /^\/api\/v1\/courses\/\d+\/(assignment_groups|assignments)\?/;
const NEWS = /^\/api\/v1\/(announcements|calendar_events)\?/;
const assignment = (id) => ({ id, name: `Homework ${id}`, points_possible: 10, published: true, submission_types: ['online_upload'] });
const pauses = [];
const options = { pause: async (ms) => { pauses.push(ms); } };

async function read(routes, opts = options) {
  const canvas = fakeCanvas(routes);
  try {
    const result = await collectSnapshot(BASE, opts).then((r) => ({ r }), (err) => ({ err }));
    return { ...result, canvas };
  } finally {
    canvas.restore();
  }
}

test('reader: every page of a list is read, and says where it was read', async () => {
  const { r } = await read([
    [CLASSES, () => ({ body: [course(1, 'BIO 101')] })],
    [/assignments\?.*page=2/, () => ({ body: [assignment(3)] })],
    [/assignments\?/, () => ({ body: [assignment(1), assignment(2)], headers: { Link: `<${BASE}/api/v1/courses/1/assignments?per_page=100&page=2>; rel="next"` } })],
    [PARTS, () => ({ body: [] })],
    [NEWS, () => ({ body: [] })],
  ]);
  assert.deepEqual(r.snapshot[0].as.map((a) => a.id), [1, 2, 3]);
  assert.deepEqual([r.canvas, r.warnings, r.failed], [BASE, [], []]);
});

test('reader: a 401 is "signed out" only on the class list or when Canvas says so; otherwise that class alone fails', async () => {
  const unauthorized = { status: 401, body: { status: 'unauthorized', errors: [{ message: 'user not authorized to perform that action' }] } };
  const unauthenticated = { status: 401, body: { status: 'unauthenticated', errors: [{ message: 'user authorization required' }] } };
  // Not allowed into one part of one class: the rest is read.
  let { r, err } = await read([
    [CLASSES, () => ({ body: [course(1, 'BIO 101'), course(2, 'HIS 102')] })],
    [/courses\/2\/assignment_groups/, () => unauthorized],
    [PARTS, () => ({ body: [assignment(5)] })],
    [NEWS, () => ({ body: [] })],
  ]);
  assert.equal(err, undefined);
  assert.deepEqual([r.snapshot.map((x) => x.c.id), r.failed, r.failedClasses], [[1], [2], [{ id: 2, code: 'HIS 102', name: 'HIS 102 name' }]]);
  assert.deepEqual(r.warnings, ['HIS 102: Canvas answered 401 for /api/v1/courses/2/assignment_groups']);
  // Not allowed to read the announcements of the only class in its batch: it has none to show, and that is no failure.
  ({ r, err } = await read([
    [CLASSES, () => ({ body: [course(1, 'BIO 101')] })],
    [PARTS, () => ({ body: [] })],
    [/announcements/, () => unauthorized],
    [NEWS, () => ({ body: [] })],
  ]));
  assert.deepEqual([r.failedAnnouncements, r.failedEvents, r.warnings], [[], [], []]);
  // The class list itself, or Canvas saying "unauthenticated" anywhere: signed out.
  ({ err } = await read([[CLASSES, () => unauthorized]]));
  assert.deepEqual([err.code, err.message], ['signed_out', 'Chrome is signed out of Canvas.']);
  ({ err } = await read([
    [CLASSES, () => ({ body: [course(1, 'BIO 101')] })],
    [PARTS, () => unauthenticated],
  ]));
  assert.equal(err.code, 'signed_out');
});

test('reader: a busy Canvas is asked again after a pause; one that keeps failing fails that class', async () => {
  pauses.length = 0;
  let tries = 0;
  const { r } = await read([
    [CLASSES, () => ({ body: [course(1, 'BIO 101'), course(2, 'HIS 102')] })],
    [/courses\/1\/assignments\?/, () => (++tries === 1 ? { status: 403, body: '403 Forbidden (Rate Limit Exceeded)', headers: { 'X-Rate-Limit-Remaining': '0.0' } } : { body: [assignment(1)] })],
    [/courses\/2\/assignments\?/, () => ({ status: 503, body: {} })],
    [PARTS, () => ({ body: [] })],
    [/announcements/, () => ({ status: 429, body: {} })],
    [NEWS, () => ({ body: [] })],
  ]);
  assert.deepEqual(r.snapshot.map((x) => [x.c.id, x.as.length]), [[1, 1]]);
  assert.deepEqual(r.failed, [2]);
  assert.match(r.warnings.join('\n'), /HIS 102: Canvas answered 503/);
  assert.deepEqual(r.failedAnnouncements, [1, 2]);
  // Once for the rate limit, twice each for the 503 and the 429, each a little longer than the last.
  assert.deepEqual(pauses.sort(), [1000, 1000, 1000, 3000, 3000]);
  // A 403 that is not about the rate is not asked again.
  pauses.length = 0;
  await read([
    [CLASSES, () => ({ body: [course(1, 'BIO 101')] })],
    [PARTS, () => ({ status: 403, body: { status: 'unauthorized' } })],
    [NEWS, () => ({ body: [] })],
  ]);
  assert.deepEqual(pauses, []);
});

test('reader: a few classes at a time, not all at once', async () => {
  const many = Array.from({ length: 8 }, (_, n) => course(n + 1, `C ${n + 1}`));
  const { r, canvas } = await read([[CLASSES, () => ({ body: many })], [PARTS, () => ({ body: [] })], [NEWS, () => ({ body: [] })]]);
  assert.equal(r.snapshot.length, 8);
  assert.deepEqual(r.snapshot.map((x) => x.c.id), [1, 2, 3, 4, 5, 6, 7, 8], 'in the order Canvas lists them');
  assert.ok(canvas.peak <= 6, `${canvas.peak} requests open at once`);
});

test('reader: a Canvas that never answers ends within the time limit (more in fix-sync-limits)', async () => {
  const started = Date.now();
  const { err } = await read([[CLASSES, () => ({ hang: true })]], { ...options, wait: 50 });
  assert.deepEqual([err.code, err.message], ['timeout', 'Canvas did not answer in time.']);
  assert.ok(Date.now() - started < 2000);
});

test('reader: a page in place of data is "could not reach", never a parser\'s message', async () => {
  const login = '<!DOCTYPE html><html><body>Sign in to your school</body></html>';
  let { err } = await read([[CLASSES, () => ({ body: login })]]);
  assert.deepEqual([err.code, err.message], ['unreachable', 'Couldn’t reach Canvas, or Chrome is signed out of it.']);
  // The same page sent as if it were JSON.
  ({ err } = await read([[CLASSES, () => new Response(login, { headers: { 'Content-Type': 'application/json' } })]]));
  assert.equal(err.code, 'unreachable');
  // Canvas's own guard in front of JSON is taken off.
  const { r } = await read([
    [CLASSES, () => new Response('while(1);' + JSON.stringify([course(1, 'BIO 101')]), { headers: { 'Content-Type': 'application/json' } })],
    [PARTS, () => ({ body: [] })], [NEWS, () => ({ body: [] })],
  ]);
  assert.deepEqual(r.snapshot.map((x) => x.c.id), [1]);
});

test('reader: what failed this time keeps what the last sync had', async () => {
  const routes = (fail) => [
    [CLASSES, () => ({ body: [course(1, 'BIO 101')] })],
    [PARTS, () => ({ body: [] })],
    [/announcements/, () => (fail ? { status: 500, body: {} } : { body: [{ id: 5, context_code: 'course_1', title: 'Exam moved', message: '<p>Exam on Friday</p>' }] })],
    [/calendar_events/, () => (fail ? { status: 500, body: {} } : { body: [{ id: 7, context_code: 'course_1', title: 'Midterm', start_at: '2026-12-10T15:00:00Z' }] })],
  ];
  const first = acceptSnapshot(null, BASE, (await read(routes(false))).r, 't1');
  const second = acceptSnapshot(first, BASE, (await read(routes(true))).r, 't2');
  assert.deepEqual([second.announcements.map((a) => a.id), second.events.map((e) => e.id)], [[5], [7]]);
  assert.equal(second.warnings.length, 2);
});

test('reader: what was read from one Canvas is not kept once another is connected', async () => {
  const storage = memoryStorage();
  const state = await new EaselState(storage).load();
  await state.setCanvas(BASE);
  const { r } = await read([[CLASSES, () => ({ body: [course(1, 'BIO 101')] })], [PARTS, () => ({ body: [] })], [NEWS, () => ({ body: [] })]]);
  // The student changes the link while the read is under way.
  await new EaselState(storage).setCanvas('https://other.instructure.com');
  await assert.rejects(state.accept(r), /The Canvas link changed while Easel was reading/);
  assert.equal(await storage.cache.get('raw'), null);
  // What the background script then says is about the change, not about the first school.
  await state.fail('Chrome is signed out of Canvas.', true);
  const view = state.payload();
  assert.deepEqual([view.baseUrl, view.signedOut, view.error], ['https://other.instructure.com', false, 'The Canvas link changed while Easel was reading. Click Refresh to read the new one.']);
});
