// Moving from one school's Canvas to another through the background script, with the classes and
// assignments of both under the same numbers: neither is ever shown what was read at the other one.
const test = require('node:test');
const assert = require('node:assert/strict');
const { background, plain } = require('./support/background');
const { EaselApi } = require('../extension-only/lib/api');
const { Grades } = require('../extension-only/lib/grades');

const FIRST = 'https://first.instructure.com';
const SECOND = 'https://second.instructure.com';
const words = ' Some words about the class, its rooms, its books, and its people.'.repeat(8);
const SCHOOLS = {
  [FIRST]: { code: 'BIO 101', syllabus: `<p>Midterm on October 4. Exams 90%, homework 10%.${words}</p>`, module: 'Cells' },
  [SECOND]: { code: 'ART 200', syllabus: `<p>Portfolio due December 9. Exams 10%, homework 90%.${words}</p>`, module: 'Color' },
};
// Class 1 at each school, with a graded exam (assignment 5) and graded homework (6).
const answer = (url) => {
  const { origin, pathname } = new URL(url);
  const school = SCHOOLS[origin];
  const work = (id, group, score) => ({ id, name: `Work ${id}`, assignment_group_id: group, points_possible: 100, published: true, submission_types: ['online_upload'], submission: { workflow_state: 'graded', score } });
  if (pathname === '/api/v1/courses') return [{ id: 1, name: school.code, course_code: school.code, enrollments: [{ type: 'student' }] }];
  if (pathname === '/api/v1/courses/1') return { id: 1, syllabus_body: school.syllabus };
  if (pathname.endsWith('/assignment_groups')) return [{ id: 1, name: 'Exams' }, { id: 2, name: 'Homework' }];
  if (pathname.endsWith('/assignments')) return [work(5, 1, 50), work(6, 2, 100)];
  if (pathname.endsWith('/modules')) return [{ id: 1, name: school.module, items: [] }];
  if (pathname.endsWith('/front_page')) return new Response('{"message":"No front page has been set"}', { status: 404 });
  return [];
};
const SCHEME = { found: true, basis: 'percent', scale: [], notes: '', categories: [
  { name: 'Exams', weight: 90, groups: ['Exams'], items: [], drop_lowest: 0 }, { name: 'Homework', weight: 10, groups: ['Homework'], items: [], drop_lowest: 0 }] };

const connect = (ext, canvas) => ext.api().request('/api/canvas', { method: 'POST', body: { canvas } });
// What a click on Refresh does. Resolves how often a syllabus was asked for.
async function refresh(ext) {
  const from = ext.net.sent.length;
  assert.deepEqual(await ext.send({ type: 'sync' }), { ok: true, error: null });
  assert.equal((await ext.send({ type: 'read-syllabi' })).ok, true);
  return ext.net.sent.slice(from).filter((url) => /syllabus_body/.test(url)).length;
}
const theClass = async (ext) => plain((await ext.api().request('/api/data')).body.courses[0]);
const updates = async (ext) => (await ext.api().request('/api/data')).body.activity.map((a) => a.message);
// As Easel 1.2.0 kept it: without the Canvas it is from.
async function forgetWhere(area, key) {
  const { canvas, ...rest } = await area.get(key);
  await area.set(key, rest);
}

for (const [who, older] of [['an older Easel', true], ['this one', false]]) {
  test(`a syllabus kept by ${who}: the class with that number at the next school gets its own at once`, async () => {
    const ext = await background({ answer });
    const { cache } = ext.storage;
    await connect(ext, FIRST);
    assert.equal(await refresh(ext), 1);
    if (older) await forgetWhere(cache, 'syllabus.1');
    // Nothing is due any more, and where the syllabus is from is noted all the same.
    assert.equal(await refresh(ext), 0);
    assert.equal((await cache.get('syllabus.1')).canvas, FIRST);

    for (const [canvas, code, line] of [[SECOND, 'ART 200', /Portfolio due December 9/], [FIRST, 'BIO 101', /Midterm on October 4/]]) {
      await connect(ext, canvas);
      assert.equal(await refresh(ext), 1, 'asked for with the first Refresh');
      const c = await theClass(ext);
      assert.equal(c.code, code);
      assert.match(c.syllabus.highlights.join(' '), line);
      assert.deepEqual((await updates(ext)).filter((m) => /changed/.test(m)), []);
    }
  });
}

test('all that is kept by the number of a class or an assignment stays with its school, also what an older Easel kept', async () => {
  for (const older of [true, false]) {
    for (const way of [[SECOND], [null, SECOND]]) { // the link changed, or taken away first
      const ext = await background({ answer });
      const { kept, cache } = ext.storage;
      await connect(ext, FIRST);
      await refresh(ext);
      await ext.send({ type: 'read-materials' });
      await ext.api().savePacket({ courseId: 1, assignmentId: 5, collectedAt: '2026-12-01T10:00:00Z', assignment: { id: 5, name: 'Work 5' }, resources: [], pages: [], warnings: [] });
      const ai = new EaselApi(ext.storage, { ai: { available: () => true, ask: async () => SCHEME } });
      assert.equal((await ai.request('/api/grades', { method: 'POST', body: { id: 1 } })).body.calculated.percent, 55);
      if (older) {
        for (const key of ['syllabus.1', 'materials.1', 'packet.1-5']) await forgetWhere(cache, key);
        await kept.set('grade-schemes', Object.fromEntries(Object.entries(await kept.get('grade-schemes')).map(([id, { canvas, ...scheme }]) => [id, scheme])));
      }
      const holds = async () => {
        const api = await ext.api().refresh();
        return { modules: (api.materials.record(1) || { modules: [] }).modules.map((m) => m.name), packet: Boolean((await api.assignmentInput('5')).packet),
          syllabus: Boolean(api.syllabi.text(1)), grade: api.calculated(1).percent };
      };
      const all = { modules: ['Cells'], packet: true, syllabus: true, grade: 55 };
      assert.deepEqual(await holds(), all);

      for (const canvas of way) await connect(ext, canvas);
      assert.deepEqual(await ext.send({ type: 'sync' }), { ok: true, error: null });
      assert.deepEqual(await holds(), { modules: [], packet: false, syllabus: false, grade: undefined });
      // With its own syllabus read, and nobody to read the weights out of it: no grade, rather than the other school's.
      await ext.send({ type: 'read-syllabi' });
      assert.deepEqual((await theClass(ext)).calculated, { state: 'none' });

      // Nothing was lost: back at the first school the package is there, and its grade once its syllabus is read again.
      await connect(ext, FIRST);
      await refresh(ext);
      assert.deepEqual(await holds(), all);
    }
  }
});

test('weights read from a syllabus are kept for the school they were asked for, though the link changed meanwhile', async () => {
  const entry = { c: { id: 1 }, groups: [{ id: 1, name: 'Exams' }, { id: 2, name: 'Homework' }], as: [] };
  let go;
  let saved = null;
  const grades = new Grades({ file: 'f', load: () => null, save: (file, value) => { saved = plain(value); }, model: 'sonnet', ask: () => new Promise((resolve) => { go = () => resolve(SCHEME); }) });
  grades.of(FIRST);
  const reading = grades.read(1, 'BIO 101', entry, 'Exams 90%, homework 10%.', 'v1');
  await new Promise(setImmediate);
  grades.of(SECOND);
  go();
  assert.equal((await reading).state, 'none', 'not the class that has this number now');
  assert.deepEqual([saved[1].canvas, grades.of(FIRST).kept(1).scheme.found], [FIRST, true]);
});
