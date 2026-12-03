// A Canvas that answers slowly for one class, a list whose next page comes from another address,
// and a browser that will not keep what the AI wrote (extension-only/lib/canvas.js, api.js, storage.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BASE, fakeCanvas, course } = require('./support/fake-canvas');
const { collectSnapshot } = require('../extension-only/lib/canvas');
const { EaselState } = require('../extension-only/lib/state');
const { EaselApi } = require('../extension-only/lib/api');
const { memoryStorage } = require('../extension-only/lib/storage');

const CLASSES = /^\/api\/v1\/courses\?/;
const PARTS = /^\/api\/v1\/courses\/\d+\/(assignment_groups|assignments)\?/;
const NEWS = /^\/api\/v1\/(announcements|calendar_events)\?/;
const assignment = (id) => ({ id, name: `Homework ${id}`, points_possible: 10, published: true, submission_types: ['online_upload'] });

async function read(routes) {
  const pauses = [];
  const canvas = fakeCanvas(routes);
  try {
    const result = await collectSnapshot(BASE, { wait: 50, pause: async (ms) => { pauses.push(ms); } }).then((r) => ({ r }), (err) => ({ err }));
    return { ...result, pauses, calls: canvas.calls };
  } finally {
    canvas.restore();
  }
}

test('limits: one class that does not answer in time fails alone; the others are shown', async () => {
  const { r, err, pauses, calls } = await read([
    [CLASSES, () => ({ body: [course(1, 'BIO 101'), course(2, 'HIS 102'), course(3, 'ART 110')] })],
    [/courses\/2\/assignments\?/, () => ({ hang: true })],
    [/courses\/\d+\/assignments\?/, () => ({ body: [assignment(7)] })],
    [PARTS, () => ({ body: [] })],
    [/calendar_events/, () => ({ hang: true })],
    [NEWS, () => ({ body: [] })],
  ]);
  assert.equal(err, undefined);
  assert.deepEqual([r.snapshot.map((x) => x.c.id), r.failed, r.failedEvents], [[1, 3], [2], [1, 2, 3]]);
  assert.deepEqual(r.warnings, ['HIS 102: Canvas did not answer in time for /api/v1/courses/2/assignments', 'Calendar: Canvas did not answer in time for /api/v1/calendar_events']);
  // A request that ran out of time is not asked again.
  assert.deepEqual([pauses, calls.filter((u) => u.includes('courses/2/assignments')).length], [[], 1]);
});

test('limits: only the class list running out of time fails the sync, and that is not "signed out"', async () => {
  const { err } = await read([[CLASSES, () => ({ hang: true })]]);
  assert.deepEqual([err.code, err.message], ['timeout', 'Canvas did not answer in time.']);
  // As the background script stores it.
  const state = await new EaselState(memoryStorage()).load();
  await state.setCanvas(BASE);
  await state.fail(err.message, err.code === 'signed_out');
  assert.deepEqual([state.payload().error, state.payload().signedOut], ['Canvas did not answer in time.', false]);
});

test('limits: a next page from another address keeps the first part of the list, with a warning', async () => {
  const { r } = await read([
    [CLASSES, () => ({ body: [course(1, 'BIO 101'), course(2, 'HIS 102')] })],
    [/courses\/1\/assignments\?/, () => ({ body: [assignment(1), assignment(2)], headers: { Link: '<https://school.otherhost.edu/api/v1/courses/1/assignments?page=2>; rel="next"' } })],
    [PARTS, () => ({ body: [] })],
    [NEWS, () => ({ body: [] })],
  ]);
  assert.deepEqual(r.snapshot.map((x) => [x.c.id, x.as.map((a) => a.id)]), [[1, [1, 2]], [2, []]]);
  assert.deepEqual(r.failed, []);
  assert.deepEqual(r.warnings, ['BIO 101: Canvas sent the rest of /api/v1/courses/1/assignments from another address, so only the first part of it could be read']);
});

test('limits: what the AI wrote that the browser would not keep is said by the request that wrote it', async () => {
  const CANVAS = 'https://canvas.example.edu';
  const soon = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
  const storage = memoryStorage();
  let refuse = true;
  const set = storage.kept.set.bind(storage.kept);
  storage.kept.set = async (key, value) => {
    if (refuse && /grade-schemes|summaries/.test(key)) throw new Error('QUOTA_BYTES quota exceeded');
    return set(key, value);
  };
  const ai = { ask: async (prompt, options) => {
    if (options.kind === 'grades') return { found: true, basis: 'percent', categories: [{ name: 'Homework', weight: 100, groups: ['Homework'] }], scale: [] };
    if (options.kind === 'announcements') return { 1: 'The exam is Friday.' };
    return { summary: 'Write up the lab.', steps: ['Upload the report'], headsUp: '' };
  } };
  const api = new EaselApi(storage, { ai });
  await api.request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await api.state.accept({
    snapshot: [{ c: { id: 10, name: 'Intro Biology', course_code: 'BIO 101' }, groups: [{ id: 1, name: 'Homework' }],
      as: [{ id: 100, name: 'Lab report', due_at: soon, points_possible: 50, published: true, submission_types: ['online_upload'], assignment_group_id: 1, description: 'Write up the enzyme lab.', rubric: [], submission: {} }] }],
    announcements: [{ id: 1, context_code: 'course_10', title: 'Exam', posted_at: soon, text: 'The exam is Friday.' }], events: [], warnings: [], failed: [],
  });
  await api.syllabi.save({ id: 10, code: 'BIO 101', name: 'Intro Biology' }, { bodyText: 'Homework is all of the grade. '.repeat(20), pages: [], files: [] });
  const post = async (path, body) => (await api.request(path, { method: 'POST', body })).body;
  const said = /^Easel couldn’t keep what the AI wrote in this browser: QUOTA_BYTES quota exceeded$/;

  const grades = await post('/api/grades', { id: 10 });
  assert.equal(grades.calculated.state, 'ready');
  assert.match(grades.error, said);
  assert.match((await post('/api/summaries/announcements', { ids: [1] })).error, said);
  const summary = await post('/api/assignments/100/summary', {});
  assert.equal(summary.summary, undefined, 'not handed over as if it were kept');
  assert.match(summary.error, said);
  // Once the browser keeps things again, nothing more is said.
  refuse = false;
  assert.deepEqual(await post('/api/summaries/announcements', { ids: [1] }), { summaries: { 1: 'The exam is Friday.' }, error: null });
});
