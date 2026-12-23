// What Easel makes of an answer it did not get: a class it could not ask, a page from something in front of
// Canvas, a file that came late, and a list with a piece missing.
const test = require('node:test');
const assert = require('node:assert/strict');
const { collectSnapshot, collectSyllabus } = require('../extension-only/lib/canvas.js');
const { assignmentText, assignmentLinks } = require('../extension-only/assignment.js');
const { SyllabusLog, readSyllabi } = require('../extension-only/lib/syllabus-store.js');
const { memoryStorage } = require('./support/memory');
const { BASE, fakeCanvas, course } = require('./support/fake-canvas.js');
const { background } = require('./support/background');
const { opened, course: klass, iso, DAY } = require('./support/dashboard-page');
Object.assign(globalThis, { assignmentLinks, assignmentText });
const { collectMaterials } = require('../extension-only/materials.js');

const MINUTE = 60e3;
const BIO = { id: 1, code: 'BIO 101', name: 'Biology' };
const NO = { status: 401, body: { status: 'unauthorized', errors: [{ message: 'user not authorized to perform that action' }] } };
const DOWN = { status: 500, body: {} };
// What a firewall or a school's portal puts in place of an answer: a status Canvas uses too, and no JSON.
const BLOCKED = [[403, '<html><title>403 ERROR</title>Request blocked.</html>'], [401, '<html>Sign in to continue</html>'], [401, ''], [404, '<html>Not found</html>'], [404, '']].map(([status, body]) => ({ status, body }));

// The syllabus of one class, looked at whenever it is due. `on` says what each part answers.
function syllabusOf(on) {
  const time = { ms: Date.parse('2026-09-01T10:00:00Z') };
  const log = new SyllabusLog(memoryStorage().cache, { now: () => time.ms });
  const part = (name) => () => on[name] || { status: 404 };
  const routes = [[/\/courses\/1\?/, part('course')], [/\/front_page/, part('front')], [/\/modules\?/, part('modules')], [/\/pages\//, part('page')],
    [/\/api\/v1\/courses\/1\/files\/\d+/, (url) => ({ body: { id: 7, display_name: on.file, size: 30, updated_at: '2026-08-20T00:00:00Z', url: `${BASE}/files/7/get` } })],
    [/\/files\/\d+\/(get|download)/, part('bytes')]];
  // Resolves [what was logged, how much was asked], or null when it was not due.
  const look = async (after = 0) => {
    time.ms += after;
    if (!log.wanted([1]).length) return null;
    const canvas = fakeCanvas(routes);
    try {
      return [(await readSyllabi(BASE, [BIO], log, { collect: collectSyllabus })).map((e) => e.message), canvas.calls.length];
    } finally {
      canvas.restore();
    }
  };
  return { on, log, look };
}
const page = (body) => ({ body: { id: 1, syllabus_body: body } }); // the class with its syllabus page
const module1 = (...items) => ({ body: [{ id: 1, name: 'Start here', items }] });

test('a class that could not be asked for its syllabus waits ten minutes, five times, then a day, and nothing is said of it', async () => {
  for (const broken of [{ course: page(null), modules: DOWN }, { course: DOWN }]) {
    const { on, log, look } = syllabusOf({ ...broken });
    for (let n = 0; n < 5; n++) {
      assert.deepEqual((await look(n && 2 * MINUTE))[0], []);
      assert.equal(await look(9 * MINUTE), null, 'not with every Refresh');
      assert.deepEqual([log.summary(1), log.text(1), log.version(1), log.saved(1)], [null, null, null, null]);
    }
    assert.deepEqual((await look(2 * MINUTE))[0], []);
    assert.equal(await look(60 * MINUTE), null);
    // The first look that reaches everything is the first there is something to say about.
    Object.assign(on, { course: page(null), modules: module1() });
    assert.deepEqual((await look(DAY))[0], ['Looked for a syllabus for BIO 101: Canvas has none posted.']);
    assert.match(log.text(1), /Canvas has no syllabus text for this class/);
  }
  // The same class, when there is a syllabus after all: it was read, it has not changed.
  const { on, look } = syllabusOf({ course: DOWN });
  await look();
  on.course = page('<p>Midterm: October 4.</p>');
  assert.deepEqual((await look(11 * MINUTE))[0], ['Read the syllabus for BIO 101 from the Canvas syllabus page.']);
  // And one whose syllabus is held keeps it while the class does not answer.
  on.course = DOWN;
  assert.deepEqual(await look(DAY), [[], 1], 'nothing else is asked of a class that does not answer');
  on.course = page('<p>Midterm: October 4.</p>');
  assert.equal(await look(9 * MINUTE), null);
  assert.deepEqual((await look(2 * MINUTE))[0], []);
});

test('a class whose modules keep failing is not asked for its syllabus again by every Refresh', async () => {
  const answer = (url) => {
    const { pathname } = new URL(url);
    if (pathname === '/api/v1/courses') return [course(1, 'BIO 101')];
    if (pathname === '/api/v1/courses/1') return { id: 1, syllabus_body: null };
    return pathname.endsWith('/modules') ? new Response('{}', { status: 500 }) : [];
  };
  const ext = await background({ answer });
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: BASE } });
  const asked = [];
  for (let n = 0; n < 3; n++) {
    const from = ext.net.sent.length;
    await ext.send({ type: 'sync' });
    await ext.send({ type: 'read-syllabi' });
    asked.push(ext.net.sent.slice(from).filter((url) => /syllabus_body/.test(url)).length);
  }
  assert.deepEqual(asked, [1, 0, 0]);
  // The student clicked Refresh: asked again, once for each click, and once it has failed that often as well.
  for (let n = 0; n < 7; n++) {
    const from = ext.net.sent.length;
    await ext.send({ type: 'read-syllabi', asked: true });
    assert.equal(ext.net.sent.slice(from).filter((url) => /syllabus_body/.test(url)).length, 1);
  }
  assert.equal((await ext.send({ type: 'read-syllabi' })).logged, 0);
  const { courses, activity } = (await ext.api().request('/api/data')).body;
  assert.deepEqual([courses[0].syllabus, activity], [null, []]);
});

test('the class card says that Canvas has no syllabus text only when Easel could ask', async () => {
  const now = new Date(2026, 11, 3, 10, 20).getTime();
  const collected = { snapshot: [klass(1, 'BIO 101', [{ id: 11, name: 'Homework', due_at: iso(now + DAY) }])], announcements: [], events: [], warnings: [] };
  const card = async (body) => {
    const p = await opened(collected, { now, before: async (page) => {
      if (body) await page.run('(async (c, body) => { await (await new SyllabusLog(easelStorage().cache).load()).save(c, body); })')(BIO, body);
      page.localStorage.setItem('cm.view', '"classes"');
    } });
    return p.text(p.$('app').querySelector('.card'));
  };
  for (const body of [null, { bodyText: null, pages: [], files: [], unread: true }]) {
    const said = await card(body);
    assert.match(said, /No calculated grade yet\. Easel hasn’t read the syllabus for this class\./);
    assert.doesNotMatch(said, /Canvas has no syllabus text/);
  }
  assert.match(await card({ bodyText: '', pages: [], files: [] }), /No calculated grade\. Canvas has no syllabus text for this class\./);
});

test('a syllabus file the teacher adds is a change, also when its first download fails', async () => {
  const bytes = () => new Response('Midterm moved to October 11.', { headers: { 'Content-Type': 'text/plain' } });
  const file = { type: 'File', title: 'Syllabus update', content_id: 7 };
  const { on, look } = syllabusOf({ course: page('<p>Midterm: October 4.</p>'), modules: module1(), file: 'Syllabus update.txt', bytes: DOWN });
  await look();
  on.modules = module1(file);
  assert.deepEqual((await look(DAY))[0], []);
  assert.deepEqual((await look(11 * MINUTE))[0], [], 'it fails once more');
  on.bytes = bytes();
  assert.deepEqual((await look(11 * MINUTE))[0], ['The syllabus for BIO 101 changed in Canvas. Saved the new version, from the Canvas syllabus page and the file “Syllabus update.txt”.']);

  // One that was there from the first look, or that no look had reached everything before, was only late.
  for (const first of [module1(file), DOWN]) {
    const late = syllabusOf({ course: page('<p>Midterm: October 4.</p>'), modules: first, file: 'Syllabus update.txt', bytes: DOWN });
    await late.look();
    late.on.modules = module1(file);
    await late.look(11 * MINUTE);
    late.on.bytes = bytes();
    assert.deepEqual((await late.look(11 * MINUTE))[0], ['Read more of the syllabus for BIO 101. It now comes from the Canvas syllabus page and the file “Syllabus update.txt”.']);
  }
});

test('only Canvas itself can say that something is not there: a page put in front of it takes nothing away', async () => {
  const syllabus = { type: 'Page', title: 'Syllabus', page_url: 'syl' };
  const text = { body: { url: 'syl', title: 'Syllabus', body: '<p>Midterm: October 4.</p>', updated_at: '2026-08-20T00:00:00Z' } };
  for (const part of ['front', 'modules', 'page']) {
    for (const blocked of BLOCKED) {
      const { on, log, look } = syllabusOf({ course: page(null), front: { body: { title: 'Home', body: '<p>Welcome.</p>' } }, modules: module1(syllabus), page: text });
      await look();
      const saved = log.text(1);
      assert.match(saved, /October 4/);
      const real = on[part];
      on[part] = blocked;
      assert.deepEqual([(await look(DAY))[0], log.text(1)], [[], saved], `${part} ${blocked.status}`);
      on[part] = real;
      assert.deepEqual([(await look(11 * MINUTE))[0], log.text(1)], [[], saved]);
    }
  }
  // Canvas's own "no" is one.
  const { on, look } = syllabusOf({ course: page(null), modules: module1(syllabus), page: text });
  await look();
  on.modules = NO;
  assert.deepEqual((await look(DAY))[0], ['The syllabus for BIO 101 changed in Canvas. It’s now empty.']);

  // The reader of a class's modules, pages, and files goes by the same rule.
  const materials = async (answer) => {
    const canvas = fakeCanvas([[/\/(front_page|modules|announcements)/, () => answer]]);
    try {
      const { failed, unreadPages } = await collectMaterials(BASE, { courseId: 1 });
      return [failed, unreadPages];
    } finally {
      canvas.restore();
    }
  };
  for (const blocked of BLOCKED) assert.deepEqual(await materials(blocked), [['modules', 'announcements'], ['']], String(blocked.status));
  assert.deepEqual(await materials(NO), [[], []]);
});

test('a class that keeps its announcements to itself has none, however many classes are asked with it', async () => {
  const look = async (ids, answer) => {
    const canvas = fakeCanvas([[/^\/api\/v1\/courses\?/, () => ({ body: ids.map((id) => course(id, `C ${id}`)) })],
      [/announcements/, (url) => answer(url.searchParams.getAll('context_codes[]').map((c) => Number(c.slice(7))))], [/./, () => ({ body: [] })]]);
    try {
      const r = await collectSnapshot(BASE, { pause: async () => {} });
      return [r.announcements.length, r.failedAnnouncements, r.warnings];
    } finally {
      canvas.restore();
    }
  };
  const eleven = Array.from({ length: 11 }, (_, n) => n + 1);
  const hides = (last) => (ids) => (ids.includes(last) ? NO : { body: ids.map((id) => ({ id: 100 + id, context_code: `course_${id}`, title: 'News', message: 'x' })) });
  assert.deepEqual(await look([1], hides(1)), [0, [], []]);
  assert.deepEqual(await look(eleven, hides(11)), [10, [], []]);
  assert.deepEqual(await look([1, 2, 3], hides(3)), [2, [], []]);
  // A page from something in front of Canvas is not the class's own no: said, and what was there stays.
  for (const blocked of BLOCKED.filter((b) => b.status !== 404)) assert.deepEqual(await look([1], () => blocked), [0, [1], [`Announcements: Canvas answered ${blocked.status} for /api/v1/announcements`]]);
});

test('a banner about a class with something left out does not call the rest of it out of date', async () => {
  const now = new Date(2026, 11, 3, 10, 20).getTime();
  const left = '1 entry was left out. Easel can’t use the number Canvas gave it.';
  const banners = async (...warnings) => {
    const p = await opened({ snapshot: [klass(1, 'BIO 101', [{ id: 11, name: 'Homework', due_at: iso(now + DAY) }]), klass(2, 'HIS 110', [])], announcements: [], events: [], warnings }, { now });
    return p.$('banners').querySelectorAll('.banner').map((b) => p.text(b));
  };
  assert.deepEqual(await banners(`BIO 101: ${left}`), [`Couldn’t read all of BIO 101 this time, so some work may be missing.Details BIO 101: ${left}Try again`]);
  const cut = 'Canvas sent the rest of /x from another address, so only the first part of it could be read';
  assert.deepEqual(await banners(`BIO 101: ${cut}`, `HIS 110: ${left}`, 'HIS 110: Canvas answered 500', `Announcements: ${left}`, `Calendar: ${left}`, `Classes: ${left}`), [
    `Couldn’t read all announcements this time.Details ${left}Try again`,
    `Couldn’t read the full calendar this time.Details ${left}Try again`,
    `Couldn’t read the full list of classes this time.Details ${left}Try again`,
    'Couldn’t read HIS 110 this time. What’s shown for it may be out of date.Details HIS 110: Error 500Try again',
    `Couldn’t read all of BIO 101 and HIS 110 this time, so some work may be missing.Details BIO 101: ${cut} · HIS 110: ${left}Try again`]);
});

test('only a click on Refresh asks again for the classes that gave no answer', async () => {
  const now = new Date(2026, 11, 3, 10, 20).getTime();
  const collected = { snapshot: [klass(1, 'BIO 101', [{ id: 11, name: 'Homework', due_at: iso(now + DAY) }])], announcements: [], events: [], warnings: [] };
  const p = await opened(collected, { now });
  const asked = () => p.sent.filter((m) => m.type === 'read-syllabi').map((m) => m.asked === true);
  assert.deepEqual(asked(), [false], 'the page as it opens');
  p.$('refresh').click();
  await p.settle();
  assert.deepEqual(asked(), [false, true]);
});
