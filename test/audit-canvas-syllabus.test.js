// The saved syllabus when Canvas answers only part of what it is asked: what is held stays, nothing
// is called a change that is none, and it is looked at again soon.
const test = require('node:test');
const assert = require('node:assert/strict');
const { collectSyllabus, canvasReader } = require('../extension-only/lib/canvas.js');
const { assignmentText, assignmentLinks } = require('../extension-only/assignment.js');
const { SyllabusLog, readSyllabi } = require('../extension-only/lib/syllabus-store.js');
const { memoryStorage } = require('./support/memory');
const { BASE, fakeCanvas } = require('./support/fake-canvas.js');
Object.assign(globalThis, { assignmentLinks, assignmentText });
const { collectMaterials } = require('../extension-only/materials.js');

const MINUTE = 60e3, DAY = 864e5;
const BIO = { id: 1, code: 'BIO 101', name: 'Biology' };
const busy = { status: 403, body: '403 Forbidden (Rate Limit Exceeded)', headers: { 'X-Rate-Limit-Remaining': '0.0' } };
const lost = () => { throw new TypeError('Failed to fetch'); };

// A class whose syllabus is in three places: its own page, a page in the modules, and a file the front page links to.
function klass() {
  const on = {
    course: () => ({ body: { id: 1, syllabus_body: '<p>Welcome to Biology.</p>' } }),
    front: () => ({ body: { title: 'Home', body: `<a href="${BASE}/courses/1/files/7">Syllabus (file)</a>` } }),
    modules: () => ({ body: [{ id: 1, name: 'Start here', items: [{ type: 'Page', title: 'Syllabus', page_url: 'syllabus-2' }] }] }),
    page: () => ({ body: { title: 'Syllabus', body: '<p>Midterm: October 4. Exams 60%, homework 40%.</p>' } }),
    file: () => ({ body: { id: 7, display_name: 'Rules.txt', size: 30, updated_at: '2026-08-20T00:00:00Z', url: `${BASE}/files/7/get` } }),
    bytes: () => new Response('Late work loses 10% a day.', { headers: { 'Content-Type': 'text/plain' } }),
  };
  const time = { ms: Date.parse('2026-09-01T10:00:00Z') };
  const storage = memoryStorage();
  const log = new SyllabusLog(storage.cache, { now: () => time.ms });
  const routes = [[/\/courses\/1\?/, 'course'], [/\/front_page/, 'front'], [/\/modules\?/, 'modules'], [/\/pages\/syllabus-2/, 'page'], [/\/api\/v1\/courses\/1\/files\/7/, 'file'], [/\/files\/7\/(get|download)/, 'bytes'], [/public_url/, 'gone']]
    .map(([pattern, part]) => [pattern, (...args) => (on[part] ? on[part](...args) : { status: 404 })]);
  // One look at the class if it is due, as after a sync. Resolves what was logged, or null when it was not due.
  const look = async () => {
    if (!log.wanted([1]).length) return null;
    const canvas = fakeCanvas(routes);
    try {
      return (await readSyllabi(BASE, [BIO], log, { collect: collectSyllabus })).map((e) => `${e.type}: ${e.message}`);
    } finally {
      canvas.restore();
    }
  };
  return { on, time, storage, log, look, text: () => log.text(1) };
}

test('a part of the class that does not answer takes nothing away from the saved syllabus', async () => {
  for (const [part, answer] of [['front', { status: 500, body: {} }], ['modules', busy], ['page', { status: 503, body: {} }], ['front', null], ['modules', null], ['page', { body: '<!DOCTYPE html><p>Sign in</p>' }],
    ['modules', { status: 401, body: { status: 'unauthenticated' } }], ['page', { status: 429, body: {} }]]) {
    const { on, time, log, look, text } = klass();
    assert.match((await look())[0], /^syllabus-read: Read the syllabus for BIO 101 from the Canvas syllabus page, the page “Syllabus”, and the file “Rules\.txt”\.$/);
    const saved = text(), version = log.version(1);
    const real = on[part];
    time.ms += DAY + MINUTE;
    on[part] = answer ? () => answer : lost;
    assert.deepEqual(await look(), [], part);
    assert.deepEqual([text(), log.version(1)], [saved, version], part);
    // Looked at again in ten minutes, not tomorrow; then all is as it was, and it is tomorrow's turn.
    time.ms += 9 * MINUTE;
    assert.equal(await look(), null);
    time.ms += 2 * MINUTE;
    on[part] = real;
    assert.deepEqual(await look(), [], part);
    assert.equal(text(), saved);
    time.ms += 11 * MINUTE;
    assert.equal(await look(), null);
  }
});

test('a list of modules that breaks off after its first page takes nothing away either', async () => {
  const { on, time, look, text } = klass();
  const real = on.modules();
  on.modules = (url) => (url.searchParams.get('page') === '2' ? real : { body: [{ id: 9, name: 'Week 1', items: [] }], headers: { Link: `<${BASE}/api/v1/courses/1/modules?page=2>; rel="next"` } });
  await look();
  const saved = text();
  assert.match(saved, /Midterm: October 4/);
  on.modules = (url) => (url.searchParams.get('page') === '2' ? { status: 502, body: {} } : { body: [], headers: { Link: `<${BASE}/api/v1/courses/1/modules?page=2>; rel="next"` } });
  time.ms += DAY + MINUTE;
  assert.deepEqual([await look(), text()], [[], saved]);
});

test('what is really gone goes, and what really changed is said, also while another part does not answer', async () => {
  const { on, time, look, text } = klass();
  await look();
  time.ms += DAY + MINUTE;
  on.front = () => ({ status: 500, body: {} });
  on.page = () => ({ body: { title: 'Syllabus', body: '<p>Midterm: October 11. Exams 60%, homework 40%.</p>' } });
  assert.deepEqual((await look()).map((e) => e.slice(0, 16)), ['syllabus-changed']);
  assert.match(text(), /October 11/);
  assert.match(text(), /Late work loses 10%/, 'the file was found through the front page, and stays');
  // The teacher takes the page out of the modules, or the class has none at all.
  time.ms += DAY + MINUTE;
  on.front = () => ({ status: 404 });
  on.modules = () => ({ status: 404 });
  assert.deepEqual(await look(), ['syllabus-changed: The syllabus for BIO 101 changed in Canvas. Saved the new version, from the Canvas syllabus page.']);
  assert.doesNotMatch(text(), /Midterm|Late work/);
});

test('a first look that falls short: the rest is no change when it comes', async () => {
  let { on, time, look, log, text } = klass();
  on.modules = () => busy;
  assert.deepEqual(await look(), ['syllabus-read: Read the syllabus for BIO 101 from the Canvas syllabus page and the file “Rules.txt”.']);
  on.modules = () => ({ body: [{ id: 1, items: [{ type: 'Page', title: 'Syllabus', page_url: 'syllabus-2' }] }] });
  time.ms += 11 * MINUTE;
  assert.deepEqual(await look(), ['syllabus-read: Read more of the syllabus for BIO 101. It now comes from the Canvas syllabus page, the page “Syllabus”, and the file “Rules.txt”.']);
  assert.match(text(), /October 4/);
  // From here on, a page that appears is the teacher's doing.
  on.modules = () => ({ body: [{ id: 1, items: [{ type: 'Page', title: 'Syllabus', page_url: 'syllabus-2' }, { type: 'Page', title: 'Syllabus, part 2', page_url: 'more' }] }] });
  time.ms += DAY + MINUTE;
  on.gone = null;
  assert.deepEqual(await look(), [], 'a page Canvas does not have');

  // Nothing found, and not everything asked: not "Canvas has none posted", and nobody is told of a syllabus.
  ({ on, time, look, log, text } = klass());
  Object.assign(on, { course: () => ({ body: { id: 1, syllabus_body: null } }), front: () => ({ status: 404 }), modules: lost });
  assert.deepEqual([await look(), text(), log.summary(1)], [[], null, null]);
  on.modules = () => ({ body: [] });
  time.ms += 11 * MINUTE;
  assert.deepEqual(await look(), ['syllabus-read: Looked for a syllabus for BIO 101: Canvas has none posted.']);
});

test('a file that would not download and comes ten minutes later is not a changed syllabus', async () => {
  let { on, time, look, log } = klass();
  const real = on.bytes;
  on.bytes = () => ({ status: 500, body: {} });
  let said = await look();
  assert.deepEqual(said.map((e) => e.split(':')[0]), ['syllabus-read', 'syllabus-problem']);
  const version = log.version(1);
  on.bytes = real;
  time.ms += 11 * MINUTE;
  assert.deepEqual((await look()).map((e) => e.split(':')[0]), ['syllabus-read']);
  assert.notEqual(log.version(1), version, 'the grade is worked out from the whole of it');
  // The teacher puts up another version of the file: that is a change.
  time.ms += DAY + MINUTE;
  on.file = () => ({ body: { id: 7, display_name: 'Rules.txt', size: 30, updated_at: '2026-09-02T00:00:00Z', url: `${BASE}/files/7/get` } });
  on.bytes = () => new Response('Late work loses 20% a day.', { headers: { 'Content-Type': 'text/plain' } });
  assert.deepEqual((await look()).map((e) => e.split(':')[0]), ['syllabus-changed']);

  // Where the file is all there is, the first try does not say that Canvas has none posted.
  ({ on, time, look } = klass());
  Object.assign(on, { course: () => ({ body: { id: 1, syllabus_body: '' } }), modules: () => ({ body: [] }), bytes: () => ({ status: 500, body: {} }) });
  said = await look();
  assert.deepEqual([said.length, said[0].split(':')[0]], [1, 'syllabus-problem']);
  on.bytes = real;
  time.ms += 11 * MINUTE;
  assert.deepEqual(await look(), ['syllabus-read: Read the syllabus for BIO 101 from the file “Rules.txt”.']);
});

test('a record kept by an older Easel: its pages have no address, and stay when the modules do not answer', async () => {
  const { on, time, storage, look, log, text } = klass();
  await look();
  const rec = await storage.cache.get('syllabus.1');
  const { misses, partial, canvas, ...old } = rec;
  await storage.cache.set('syllabus.1', { ...old, pages: old.pages.map(({ slug, ...p }) => p) });
  await log.load();
  const saved = text();
  time.ms += DAY + MINUTE;
  on.modules = () => busy;
  assert.deepEqual([await look(), text()], [[], saved]);
});

// ----- one reader for the syllabus and the materials -----

test('the materials reader is given what the syllabus reader was just told, and nothing twice', async () => {
  const module = { id: 1, name: 'Start here', items: [{ type: 'Page', title: 'Syllabus', page_url: 'syllabus-2' }] };
  const routes = (front) => [
    [/\/courses\/1\?/, () => ({ body: { id: 1, syllabus_body: '<p>Hello</p>' } })],
    [/\/front_page/, front], [/\/modules\?/, () => ({ body: [module] })],
    [/\/pages\/syllabus-2/, () => ({ body: { url: 'syllabus-2', title: 'Syllabus', body: '<p>Midterm October 4</p>' } })],
    [/\/announcements/, () => ({ body: [] })],
  ];
  const parts = (calls) => ['/front_page', '/modules?', '/pages/syllabus-2'].map((part) => calls.filter((url) => url.includes(part)).length);
  const reader = canvasReader(BASE);
  let canvas = fakeCanvas(routes(() => ({ status: 404 })));
  let got;
  try {
    await collectSyllabus(BASE, { courseId: 1 }, { reader });
    got = await collectMaterials(BASE, { courseId: 1 }, { reader });
    assert.deepEqual(parts(canvas.calls), [1, 1, 1]);
    assert.deepEqual([got.modules.length, got.pages.map((p) => p.slug), got.failed, got.unreadPages], [1, ['syllabus-2'], [], []]);
    // Once given, an answer is not given again: whoever asks next asks Canvas.
    await collectMaterials(BASE, { courseId: 1 }, { reader });
    assert.deepEqual(parts(canvas.calls), [2, 2, 2]);
  } finally {
    canvas.restore();
  }
  // What did not answer is not held: the second reader asks for itself.
  let n = 0;
  canvas = fakeCanvas(routes(() => (++n === 1 ? { status: 500, body: {} } : { body: { url: 'home', title: 'Home', body: '<p>Hi</p>' } })));
  try {
    const again = canvasReader(BASE);
    assert.equal((await collectSyllabus(BASE, { courseId: 1 }, { reader: again })).unread, true);
    got = await collectMaterials(BASE, { courseId: 1 }, { reader: again });
    assert.deepEqual([got.pages.map((p) => p.title), got.unreadPages], [['Home', 'Syllabus'], []]);
  } finally {
    canvas.restore();
  }
});
