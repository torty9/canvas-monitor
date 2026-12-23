// The ids of a Canvas that several schools share can be longer than a JavaScript number keeps
// exactly. Such an id is kept as text, every other one stays the number it always was.
const test = require('node:test');
const assert = require('node:assert/strict');
const { collectSnapshot } = require('../extension-only/lib/canvas.js');
const { acceptSnapshot, isCanvasId, canvasIdOf } = require('../extension-only/lib/raw.js');
const { collectAssignment, assignmentLinks, assignmentText } = require('../extension-only/assignment.js');
const { memoryStorage } = require('./support/memory');
const { SyllabusLog } = require('../extension-only/lib/syllabus-store.js');
const { MaterialsLog } = require('../extension-only/lib/materials-store.js');
const { EaselApi } = require('../extension-only/lib/api.js');
const { BASE, fakeCanvas } = require('./support/fake-canvas.js');
Object.assign(globalThis, { assignmentLinks, assignmentText });
const { collectMaterials } = require('../extension-only/materials.js');

const CLASS = '10230000000000457', LAB = '10230000000009001', FILE = '10230000000007003';
// Written out by hand: JSON.stringify could not write these numbers.
const json = (text) => new Response(text, { headers: { 'Content-Type': 'application/json' } });
const LAB_JSON = `{"id":${LAB},"name":"Lab 1","due_at":"2030-01-05T10:00:00Z","points_possible":10,"published":true,"assignment_group_id":10230000000000011,
  "submission_types":["online_upload"],"html_url":"${BASE}/courses/${CLASS}/assignments/${LAB}","submission":{"workflow_state":"unsubmitted"}}`;
const routes = [
  [/^\/api\/v1\/courses\?/, () => json(`[{"id":${CLASS},"name":"Biology","course_code":"BIO 101","enrollments":[{"type":"student"}]},
    {"id":12,"name":"History","course_code":"HIS 110","enrollments":[{"type":"student","computed_current_score":88.12345678901234567}]}]`)],
  [new RegExp(`/courses/${CLASS}/assignment_groups`), () => json('[{"id":10230000000000011,"name":"Labs","group_weight":100}]')],
  [new RegExp(`/courses/${CLASS}/assignments\\?`), () => json(`[${LAB_JSON}]`)],
  [new RegExp(`/courses/${CLASS}/assignments/${LAB}\\?`), () => json(LAB_JSON)],
  [/\/announcements/, () => json(`[{"id":10230000000008001,"context_code":"course_${CLASS}","title":"Exam due Friday","message":"The exam is Friday at 5 pm."}]`)],
  [new RegExp(`/courses/${CLASS}/modules`), () => json(`[{"id":10230000000005001,"name":"Week 1","items":[{"type":"File","title":"Slides","content_id":${FILE}}]}]`)],
  [/\/(front_page|files|pages)/, () => ({ status: 404 })],
  [/./, () => ({ body: [] })],
];
async function withCanvas(work) {
  const canvas = fakeCanvas(routes);
  try {
    return { out: await work(), calls: canvas.calls };
  } finally {
    canvas.restore();
  }
}

test('what counts as an id, and how one is read back from an address or a key', () => {
  assert.deepEqual([12, 0, -3, 1.5, Number(CLASS), '12', CLASS, '../7', null].map(isCanvasId), [true, false, false, false, false, false, true, false, false]);
  assert.deepEqual(['12', CLASS, 'c-1', '', '0', '123456789012345678901'].map(canvasIdOf), [12, CLASS, null, null, null, null]);
});

test('a class with a very long id: its own address is asked, and its work is shown', async () => {
  const { out: collected, calls } = await withCanvas(() => collectSnapshot(BASE, { pause: async () => {} }));
  assert.ok(calls.some((url) => url.includes(`/courses/${CLASS}/assignments?`)), calls.join('\n'));
  assert.deepEqual(collected.snapshot.map((x) => x.c.id), [CLASS, 12]);
  assert.equal(collected.snapshot[1].c.score, 88.12345678901235, 'only ids are kept as text');

  const storage = memoryStorage();
  const api = new EaselApi(storage);
  await api.state.setCanvas(BASE);
  await api.state.accept(collected);
  const ask = async (path, body) => (await api.request(path, body ? { method: 'POST', body } : {})).body;
  let data = await ask('/api/data');
  assert.deepEqual(data.items.map((i) => [i.id, i.courseId, i.name, i.group]), [[LAB, CLASS, 'Lab 1', 'Labs']]);
  assert.deepEqual([data.announcements.map((a) => a.courseId), data.warnings], [[CLASS], []]);

  // Marked done, and an item of the student's own: the form hands the class over as a number.
  data = await ask('/api/mark', { id: LAB, done: true });
  assert.deepEqual(data.manualDone, [LAB]);
  data = await ask('/api/custom', { name: 'Field trip', courseId: Number(CLASS), due: '2030-01-06T10:00' });
  assert.deepEqual(data.items.filter((i) => i.custom).map((i) => [i.courseId, i.url]), [[CLASS, `${BASE}/courses/${CLASS}`]]);

  // The class leaves again.
  await api.state.accept({ ...collected, snapshot: collected.snapshot.slice(1) });
  assert.deepEqual(api.state.activity.map((a) => [a.type, a.courseId]), [['class-removed', CLASS]]);
});

test('its syllabus, its materials and an assignment’s files are read and found again', async () => {
  const storage = memoryStorage();
  const api = new EaselApi(storage);
  await api.state.setCanvas(BASE);
  const klass = { id: CLASS, code: 'BIO 101', name: 'Biology' };
  await new SyllabusLog(storage.cache).save(klass, { bodyText: 'Exam 1 is on October 4.', pages: [], files: [] });
  const { out: collected } = await withCanvas(() => collectSnapshot(BASE, { pause: async () => {} }));
  await api.state.accept(collected);
  const { out: outline, calls } = await withCanvas(() => collectMaterials(BASE, { courseId: CLASS }));
  assert.ok(calls.every((url) => !/courses\/\d/.test(url) || url.includes(`/courses/${CLASS}/`)), calls.join('\n'));
  await new MaterialsLog(storage.cache).saveOutline(klass, outline);
  const { out: packet } = await withCanvas(() => collectAssignment(BASE, CLASS, LAB));
  await api.savePacket(packet);

  await api.refresh();
  assert.match((await api.request(`/syllabus/${CLASS}`)).body.text, /October 4/);
  assert.equal(api.materials.record(CLASS).modules.length, 1);
  assert.equal((await api.assignmentInput(LAB)).packet.assignment.name, 'Lab 1');
});

test('what has to be left out for its id is said', () => {
  const raw = acceptSnapshot(null, BASE, {
    snapshot: [{ c: { id: 1, course_code: 'MUS 101' }, groups: [], as: [{ id: Number(LAB) }, { id: 1.5 }, { id: 7, name: 'Essay' }] }],
    announcements: [{ id: null, context_code: 'course_1' }, { id: 5, context_code: 'course_1' }], events: [], warnings: [],
  }, 'now');
  assert.deepEqual(raw.snapshot[0].as.map((a) => a.id), [7]);
  assert.deepEqual(raw.warnings, ['MUS 101: 2 entries were left out. Easel can’t use the number Canvas gave them.', 'Announcements: 1 entry was left out. Easel can’t use the number Canvas gave it.']);
});
