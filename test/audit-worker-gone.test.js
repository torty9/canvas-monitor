// What is kept of a class goes with it, its syllabus too, and only when Canvas has said that it is gone.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { memoryStorage } = require('./support/memory');
const { EaselApi } = require('../extension-only/lib/api');
const { collectSnapshot } = require('../extension-only/lib/canvas');

const CANVAS = 'https://school.instructure.com';

test('the syllabus of a class that left the list is removed with the rest of it, not after a look that fell short', async () => {
  const storage = memoryStorage();
  const api = new EaselApi(storage);
  await api.request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  const look = (ids, more) => ({ snapshot: ids.map((id) => ({ c: { id, name: `Class ${id}`, course_code: `C${id}` }, groups: [], as: [] })), announcements: [], events: [], warnings: [], failed: [], ...more });
  const OF_20 = ['material-files.20', 'material-text.20.7', 'materials.20', 'packet.20-5', 'syllabus.20'];
  const fill = async () => { for (const key of OF_20) if (!(await storage.cache.get(key))) await storage.cache.set(key, key.startsWith('syllabus') ? { courseId: 20, canvas: CANVAS, checkedAt: new Date().toISOString(), bodyText: 'The final exam is on December 14.', pages: [], files: [], chars: 33, history: [] } : { courseId: 20, canvas: CANVAS, files: [], modules: [], pages: [], announcements: [] }); };
  const left = async () => { await api.request('/api/data'); return (await storage.cache.keys()).filter((key) => /\.20\b/.test(key)).sort(); };
  await api.state.accept(look([10, 20]));
  await fill();
  assert.deepEqual(await left(), OF_20);
  // The look failed.
  await api.state.fail('Canvas answered 500');
  assert.deepEqual(await left(), OF_20);
  // The list of classes broke off before this one.
  await api.state.accept(look([10], { cut: true, warnings: ['Classes: Canvas sent the rest of /api/v1/courses from another address, so only the first part of it could be read'] }));
  assert.deepEqual(await left(), OF_20);
  // It is on the list and would not open, and by now the last look has nothing of it to go on with.
  await api.state.accept(look([10], { failed: [20], warnings: ['C20: Canvas answered 500 for /api/v1/courses/20/assignments'] }));
  assert.deepEqual(await left(), OF_20);
  // Canvas lists every class, and this one is not there. What belongs to the other one stays.
  await storage.cache.set('syllabus.10', { ...(await storage.cache.get('syllabus.20')), courseId: 10 });
  await api.state.accept(look([10]));
  assert.deepEqual(await left(), []);
  assert.ok(await storage.cache.get('syllabus.10'));
  // Back again, it is due like a class never seen.
  await api.state.accept(look([10, 20]));
  await api.refresh();
  assert.deepEqual(api.syllabi.wanted([10, 20]).map((want) => want.courseId), [20]);
});

test('a list of classes that broke off is told from one that is whole', async () => {
  const real = global.fetch;
  try {
    for (const next of [null, 'https://elsewhere.example.edu/api/v1/courses?page=2']) {
      global.fetch = async (url) => new Response(JSON.stringify(url.includes('/courses?') ? [{ id: 10, name: 'Biology', course_code: 'BIO 101', enrollments: [{ type: 'student' }] }] : []),
        { headers: { 'content-type': 'application/json', ...(next && url.includes('/courses?') ? { link: `<${next}>; rel="next"` } : {}) } });
      assert.equal((await collectSnapshot(CANVAS)).cut, Boolean(next));
    }
  } finally {
    global.fetch = real;
  }
});
