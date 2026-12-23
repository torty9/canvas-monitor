// The page of one saved syllabus asks for that and nothing else: the text of every class's files,
// which can be many megabytes, is not read to answer it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EaselApi } = require('../extension-only/lib/api');
const { memoryStorage } = require('./support/memory');
const { SyllabusLog } = require('../extension-only/lib/syllabus-store');
const { MaterialsLog } = require('../extension-only/lib/materials-store');
const { iso, course } = require('./support/dashboard-page');

const CANVAS = 'https://school.instructure.com';
const NOW = new Date(2026, 11, 1, 10).getTime();

test('a saved syllabus is answered without reading the files of the classes', async () => {
  const storage = memoryStorage();
  const now = () => NOW;
  const first = new EaselApi(storage, { now });
  await first.state.setCanvas(CANVAS);
  await first.state.accept({ snapshot: [course(10, 'BIO 101'), course(20, 'ART 110')], announcements: [], events: [], warnings: [], failed: [] });
  const syllabi = await new SyllabusLog(storage.cache, { now }).load();
  await syllabi.save({ id: 10, code: 'BIO 101', name: 'Biology' }, { bodyText: 'The final exam is on December 14 at 9 am.', pages: [], files: [] });
  const materials = await new MaterialsLog(storage.cache, { now, read: async () => ({ text: 'word '.repeat(2000), error: null }) }).load();
  const biology = { id: 10, code: 'BIO 101', name: 'Biology' };
  await materials.saveOutline(biology, { modules: [], pages: [], files: [{ id: '7', name: 'notes.txt', size: 100, updatedAt: iso(NOW), locked: false, from: 'module' }] });
  await materials.saveFile(biology, { id: '7', updatedAt: iso(NOW), bytes: new Uint8Array(3) });

  const read = [];
  const { get } = storage.cache;
  storage.cache.get = (key) => { read.push(key); return get.call(storage.cache, key); };
  const ask = (path) => new EaselApi(storage, { now }).request(path);
  const { status, body } = await ask('/syllabus/10');
  assert.equal(status, 200);
  assert.match(body.text, /The final exam is on December 14 at 9 am\./);
  assert.deepEqual([body.code, body.name], ['BIO 101', 'Biology']);
  assert.ok(read.includes('syllabus.10'), read.join());
  assert.deepEqual(read.filter((key) => key.startsWith('material')), []);
  assert.deepEqual(await ask('/syllabus/20'), { status: 404, body: { error: 'No syllabus saved for this class yet.' } });
  assert.deepEqual(read.filter((key) => key.startsWith('material')), []);

  // A question about the classes themselves does read them.
  await ask('/api/data');
  assert.ok(read.some((key) => key.startsWith('material')));
});
