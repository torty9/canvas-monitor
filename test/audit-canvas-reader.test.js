// What a look at Canvas makes of a request that fails: Canvas down, a connection that drops, a
// sign-in page, and a group of classes refused for one of them.
const test = require('node:test');
const assert = require('node:assert/strict');
const { collectSnapshot } = require('../extension-only/lib/canvas.js');
const { EaselState } = require('../extension-only/lib/state.js');
const { memoryStorage } = require('./support/memory');
const { BASE, fakeCanvas, course } = require('./support/fake-canvas.js');

const CLASSES = /^\/api\/v1\/courses\?/;
const NONE = [/./, () => ({ body: [] })];
const lostConnection = () => { throw new TypeError('Failed to fetch'); };
const pauses = [];
async function look(routes, options = {}) {
  const canvas = fakeCanvas(routes);
  pauses.length = 0;
  const down = options.down || {};
  try {
    return { r: await collectSnapshot(BASE, { pause: async (ms) => { pauses.push(ms); }, ...options, down }), calls: canvas.calls, down };
  } catch (err) {
    return { err, calls: canvas.calls, down };
  } finally {
    canvas.restore();
  }
}
const some = (...ids) => [CLASSES, () => ({ body: ids.map((id) => course(id, `C ${id}`)) })];
const askedFor = (calls, part) => calls.filter((url) => url.includes(part)).length;

test('Canvas is down: a request Chrome holds back afterwards is still "Canvas answered 503"', async () => {
  // Three tries, then the browser lets nothing through any more.
  let first = await look([[CLASSES, () => ({ status: 503, body: {} })]]);
  assert.deepEqual([first.err.message, first.calls.length], ['Canvas answered 503 for /api/v1/courses', 3]);
  // Held back already within the first look.
  let n = 0;
  first = await look([[CLASSES, () => (++n < 3 ? { status: 503, body: {} } : lostConnection())]]);
  assert.equal(first.err.message, 'Canvas answered 503 for /api/v1/courses');
  // The next looks: one try each, and the same words, never "signed out".
  const next = await look([[CLASSES, lostConnection]], { down: first.down });
  assert.deepEqual([next.err.code, next.err.message, next.calls.length], ['http_503', 'Canvas answered 503 for /api/v1/courses', 1]);
  const still = await look([[CLASSES, () => ({ status: 500, body: {} })]], { down: first.down });
  assert.deepEqual([still.err.message, still.calls.length], ['Canvas answered 500 for /api/v1/courses', 1]);
  // Canvas is back: nothing is remembered.
  const back = await look([some(1), NONE], { down: first.down });
  assert.deepEqual([back.r.snapshot.length, back.down], [1, {}]);
  // Chrome holds a request back for a quarter of an hour at most. After that it is the connection, or the sign-in.
  const old = { '/api/v1/courses': { status: 503, at: new Date(Date.now() - 16 * 60e3).toISOString() } };
  assert.equal((await look([[CLASSES, lostConnection]], { down: old })).err.code, 'unreachable');
});

test('one class answers with an error look after look: that class fails, the others are kept up to date', async () => {
  let down = {};
  const routes = (answer) => [some(1, 2), [/courses\/2\/assignments/, answer], NONE];
  ({ down } = await look(routes(() => ({ status: 500, body: {} }))));
  for (const answer of [lostConnection, lostConnection]) {
    const { r } = await look(routes(answer), { down });
    assert.deepEqual([r.snapshot.map((x) => x.c.id), r.failed, r.warnings], [[1], [2], ['C 2: Canvas answered 500 for /api/v1/courses/2/assignments']]);
  }
});

test('what was down is kept from one look to the next, for as long as it is', async () => {
  const state = new EaselState(memoryStorage());
  await state.setCanvas(BASE);
  const down = { '/api/v1/courses': { status: 503, at: new Date().toISOString() } };
  await state.fail('Canvas answered 503 for /api/v1/courses', false, down);
  const again = await new EaselState({ kept: state.kept, cache: state.cache }).load();
  assert.deepEqual(again.status.down, down);
  await state.accept({ canvas: BASE, snapshot: [], announcements: [], events: [], warnings: [] }, {});
  assert.equal((await again.load()).status.down, undefined);
});

test('a dropped request is asked once more; dropped again, that class alone fails', async () => {
  let n = 0;
  let { r, calls } = await look([some(1, 2), [/courses\/2\/assignments/, () => (++n === 1 ? lostConnection() : { body: [] })], NONE]);
  assert.deepEqual([r.snapshot.map((x) => x.c.id), r.warnings, pauses], [[1, 2], [], [1000]]);
  assert.equal(askedFor(calls, '/courses/2/assignments'), 2);

  ({ r, calls } = await look([some(1, 2, 3), [/courses\/2\/assignments/, lostConnection], NONE]));
  assert.deepEqual([r.snapshot.map((x) => x.c.id), r.failed], [[1, 3], [2]]);
  assert.deepEqual(r.warnings, ['C 2: The connection was lost while reading /api/v1/courses/2/assignments']);
  assert.equal(askedFor(calls, '/courses/2/assignments'), 2);

  // The announcements or the calendar: those alone, too.
  ({ r } = await look([some(1), [/announcements/, lostConnection], NONE]));
  assert.deepEqual([r.snapshot.length, r.failedAnnouncements, r.failedEvents], [1, [1], []]);
  // A page in place of one class's list, as a proxy or a maintenance page sends it.
  ({ r } = await look([some(1, 2), [/courses\/2\/assignments/, () => ({ body: '<!DOCTYPE html><p>Back soon</p>' })], NONE]));
  assert.deepEqual([r.snapshot.map((x) => x.c.id), r.failed, r.warnings], [[1], [2], ['C 2: Canvas sent something unexpected for /api/v1/courses/2/assignments']]);
});

test('the connection went after the list of classes: nothing is called up to date', async () => {
  const { err } = await look([some(1, 2), [/courses\/\d+\//, lostConnection], NONE]);
  assert.deepEqual([err.code, err.message], ['unreachable', 'Couldn’t reach Canvas, or Chrome is signed out of it.']);
});

test('signed out is only what a sign-in answers: a 401, or a redirect to a sign-in page', async () => {
  // The redirect of the first try is blocked and fails like a lost connection; the second looks where it leads.
  const real = globalThis.fetch;
  const modes = [];
  globalThis.fetch = async (url, options) => {
    modes.push(options.redirect);
    if (options.redirect !== 'manual') throw new TypeError('Failed to fetch');
    return { type: 'opaqueredirect', status: 0, ok: false, url, headers: new Headers(), text: async () => '' };
  };
  try {
    await assert.rejects(collectSnapshot(BASE, { pause: async () => {} }), { code: 'signed_out' });
  } finally {
    globalThis.fetch = real;
  }
  assert.deepEqual(modes, [undefined, 'manual']);
});

test('closing Easel ends a look at once, with nothing asked again', async () => {
  const closed = Object.assign(new Error('Easel was closed.'), { code: 'closed', stopped: true });
  let asked = 0;
  const { err, calls } = await look([some(1, 2, 3), NONE], { before: async () => { if (++asked > 1) throw closed; return undefined; } });
  assert.equal(err.code, 'closed');
  assert.deepEqual([calls.length, pauses], [1, []]);
});

test('a group refused for one class is asked class by class', async () => {
  const no = { status: 401, body: { status: 'unauthorized', errors: [{ message: 'user not authorized to perform that action' }] } };
  const news = (id) => ({ id: 100 + id, context_code: `course_${id}`, title: `News ${id}`, message: 'x' });
  const codes = (url) => url.searchParams.getAll('context_codes[]').map((c) => Number(c.slice(7)));
  const answer = (url) => (codes(url).includes(2) ? no : { body: codes(url).map(news) });
  let { r } = await look([some(1, 2, 3), [/announcements/, answer], NONE]);
  assert.deepEqual([r.announcements.map((a) => a.id), r.failedAnnouncements, r.warnings], [[101, 103], [], []]);
  // The calendar the same way, and a class that fails on its own keeps what it had.
  ({ r } = await look([some(1, 2, 3), [/calendar_events/, (url) => (codes(url).length > 1 ? no : codes(url)[0] === 2 ? { status: 500, body: {} } : { body: codes(url).map((id) => ({ id: 200 + id, context_code: `course_${id}`, title: 'E', start_at: '2026-12-10T10:00:00Z' })) })], NONE]));
  assert.deepEqual([r.events.map((e) => e.id), r.failedEvents, r.warnings], [[201, 203], [2], ['Calendar: Canvas answered 500 for /api/v1/calendar_events']]);
  // Every one of them refused: as before, said and kept.
  ({ r } = await look([some(1, 2), [/announcements/, () => no], NONE]));
  assert.deepEqual([r.announcements, r.failedAnnouncements, r.warnings], [[], [1, 2], ['Announcements: Canvas answered 401 for /api/v1/announcements']]);
  // A busy or broken Canvas is not asked ten times over.
  const busy = await look([some(1, 2, 3), [/announcements/, () => ({ status: 503, body: {} })], NONE]);
  assert.equal(askedFor(busy.calls, '/announcements'), 3);
});
