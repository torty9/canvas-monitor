// What Easel keeps (extension-only/lib/state.js) and answers (api.js) when things happen at once,
// when the Canvas link changes, and when a class or a sync fails.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EaselState } = require('../extension-only/lib/state');
const { EaselApi } = require('../extension-only/lib/api');
const { looksLikeCanvas } = require('../extension-only/lib/canvas-reach');
const { memoryStorage } = require('./support/memory');

const A = 'https://school-a.instructure.com';
const B = 'https://school-b.instructure.com';
const soon = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
const work = (id, sub = {}) => ({ id, name: `Homework ${id}`, points_possible: 10, published: true, due_at: soon, submission_types: ['online_upload'], submission: sub });
const sync = (classes, extra = {}) => ({ snapshot: classes.map(([id, code, as = []]) => ({ c: { id, name: `${code} name`, course_code: code }, groups: [], as })), announcements: [], events: [], warnings: [], failed: [], ...extra });
// Storage that takes a moment to answer, as chrome.storage does.
const slow = (area) => ({ ...area, get: async (k) => { const v = await area.get(k); await new Promise((r) => setTimeout(r, 5)); return v; },
  set: async (k, v) => { await new Promise((r) => setTimeout(r, 5)); return area.set(k, v); } });

test('state: two marks asked at the same moment both land, and so does a mark during a sync', async () => {
  const base = memoryStorage({ kept: { canvas: A } });
  const storage = { kept: slow(base.kept), cache: base.cache };
  const worker = new EaselState(storage);
  const tab1 = new EaselState(storage);
  const tab2 = new EaselState(storage);
  await worker.accept(sync([[1, 'BIO 101', [work(1), work(2), work(3), work(4)]]]));
  await Promise.all([tab1.mark(1, true), tab2.mark(2, true)]);
  assert.deepEqual((await new EaselState(storage).load()).payload().manualDone.sort(), [1, 2]);
  // A sync clears the mark on what Canvas now shows handed in, while a page marks another.
  await Promise.all([worker.accept(sync([[1, 'BIO 101', [work(1, { submitted_at: soon }), work(2), work(3), work(4)]]])), tab1.mark(3, true)]);
  assert.deepEqual((await new EaselState(storage).load()).payload().manualDone.sort(), [2, 3]);
  // Two items added at once, and a log line while a sync logs its own.
  await Promise.all([tab1.addCustom({ name: 'Poster', courseId: 1 }), tab2.addCustom({ name: 'Flyer', courseId: 1 })]);
  assert.deepEqual((await new EaselState(storage).load()).customItems().map((i) => i.name).sort(), ['Flyer', 'Poster']);
  await Promise.all([worker.accept(sync([[1, 'BIO 101', [work(1)]], [2, 'ART 110']])), tab1.log([{ type: 'syllabus-read', courseId: 1, message: 'Read it.' }])]);
  assert.deepEqual((await new EaselState(storage).load()).activity.map((a) => a.message).sort(), ['New class in Canvas: ART 110 (ART 110 name).', 'Read it.']);
});

test('state: hand-added items and marks belong to the Canvas they were made for', async () => {
  const storage = memoryStorage();
  const state = await new EaselState(storage).load();
  await state.setCanvas(A);
  await state.accept(sync([[10, 'CHEM 1', [work(5)]]]));
  const item = await state.addCustom({ name: 'Lab coat', courseId: 10 });
  await state.mark(item.id, true);
  await state.mark(5, true);
  // The other school has a class 10 too, and an assignment 5.
  await state.setCanvas(B);
  await state.accept({ ...sync([[10, 'MATH 1', [work(5)]]]), canvas: B });
  let view = state.payload();
  assert.deepEqual([view.items.filter((i) => i.custom), view.manualDone], [[], []]);
  await state.mark(5, true);
  // Back to the first school: its items and marks are there, and only its own (its classes come
  // with the next sync, as the last one read the other school).
  await state.setCanvas(A);
  view = state.payload();
  assert.deepEqual(state.customItems().map((i) => i.name), ['Lab coat']);
  assert.deepEqual(view.manualDone.sort(), [5, item.id].sort());
  await state.accept({ ...sync([[10, 'CHEM 1', [work(5)]]]), canvas: A });
  assert.deepEqual(state.payload().items.filter((i) => i.custom).map((i) => i.name), ['Lab coat']);
  await state.mark(5, false);
  await state.setCanvas(B);
  assert.deepEqual(state.payload().manualDone, [5], 'the other school\'s mark is its own');
});

test('state: items and marks kept before they carried their Canvas stay with the one connected now', async () => {
  const storage = memoryStorage({ kept: {
    canvas: A,
    custom: { items: [{ id: 'c-1', courseId: 10, name: 'Old item', due: null, kind: 'graded', note: null, url: `${A}/courses/10`, createdAt: soon }] },
    overrides: { done: { 5: soon, 'c-1': soon } },
  } });
  const state = await new EaselState(storage).load();
  await state.accept(sync([[10, 'CHEM 1', [work(5)]]]));
  assert.deepEqual([state.payload().items.filter((i) => i.custom).map((i) => i.name), state.payload().manualDone], [['Old item'], [5, 'c-1']]);
  assert.deepEqual(await storage.kept.get('overrides'), { marks: { [A]: { 5: soon, 'c-1': soon } } });
  assert.equal((await storage.kept.get('custom')).items[0].canvas, A);
  // And they do not follow to another school.
  await state.setCanvas(B);
  assert.deepEqual([state.custom, state.manualDone], [[], {}]);
});

test('state: a class that fails on the first sync is not "new" once it is read', async () => {
  const state = await new EaselState(memoryStorage()).load();
  await state.setCanvas(A);
  await state.accept(sync([[1, 'BIO 1']], { failed: [2], failedClasses: [{ id: 2, code: 'HIS 2', name: 'History' }], warnings: ['HIS 2: Canvas answered 403'] }));
  await state.accept(sync([[1, 'BIO 1'], [2, 'HIS 2']]));
  const view = state.payload();
  assert.deepEqual(view.activity, []);
  assert.deepEqual(view.courses.map((c) => [c.code, c.isNew]), [['BIO 1', false], ['HIS 2', false]]);
  // A known class that fails with nothing kept for it (the cache was cleared) is not "gone" either.
  await state.cache.remove('raw');
  await state.accept(sync([[1, 'BIO 1']], { failed: [2], failedClasses: [{ id: 2, code: 'HIS 2', name: 'History' }] }));
  await state.accept(sync([[1, 'BIO 1'], [2, 'HIS 2']]));
  assert.deepEqual(state.payload().activity, []);
});

test('state: a failed sync drops the older warnings, and a changed or forgotten link drops "signed out"', async () => {
  const storage = memoryStorage();
  const state = await new EaselState(storage).load();
  await state.setCanvas(A);
  await state.accept(sync([[1, 'BIO 1']], { warnings: ['MATH 201: Canvas answered 500'] }));
  await state.fail('Chrome is signed out of Canvas.', true);
  assert.deepEqual([state.payload().warnings, state.payload().signedOut], [[], true]);
  // Forgetting the link: the first page shows no banner about the old one.
  await state.forgetCanvas();
  assert.deepEqual([state.payload().signedOut, state.payload().error, state.payload().needsSetup], [false, null, true]);
  await state.setCanvas(A);
  await state.fail('Chrome is signed out of Canvas.', true);
  await state.setCanvas(B);
  assert.deepEqual([state.payload().signedOut, state.payload().error], [false, null]);
  // The same link again changes nothing.
  await state.fail('Canvas answered 502');
  await state.setCanvas(B);
  assert.equal(state.payload().error, 'Canvas answered 502');
});

test('api: a Canvas answering with a server error is "down", not "not Canvas"', async () => {
  const answer = (status) => async () => new Response('<h1>Service unavailable</h1>', { status, headers: { 'Content-Type': 'text/html' } });
  assert.equal(await looksLikeCanvas(A, answer(503)), 'down');
  assert.equal(await looksLikeCanvas(A, answer(500)), 'down');
  assert.equal(await looksLikeCanvas(A, answer(200)), false);
});

test('api: announcements are summarised one class at a time', async () => {
  const prompts = [];
  const ai = { ask: async (prompt) => {
    prompts.push(prompt);
    const out = {};
    for (const m of prompt.matchAll(/<announcement number="(\d+)"/g)) out[m[1]] = `Summary ${m[1]}`;
    return out;
  } };
  const api = new EaselApi(memoryStorage(), { ai });
  await api.request('/api/canvas', { method: 'POST', body: { canvas: A } });
  const news = (id, course) => ({ id, context_code: `course_${course}`, title: `News ${id}`, posted_at: soon, text: `Text ${id}` });
  await api.state.accept(sync([[1, 'BIO 1'], [2, 'HIS 2']], { announcements: [news(11, 1), news(21, 2), news(12, 1), news(22, 2)] }));
  const { body } = await api.request('/api/summaries/announcements', { method: 'POST', body: { ids: [11, 21, 12, 22] } });
  assert.deepEqual(Object.keys(body.summaries).sort(), ['11', '12', '21', '22']);
  assert.equal(body.error, null);
  assert.equal(prompts.length, 2);
  for (const prompt of prompts) {
    const courses = new Set([...prompt.matchAll(/course="([^"]*)"/g)].map((m) => m[1]));
    assert.equal(courses.size, 1, [...courses].join(', '));
  }
});

test('api: Ask Easel gets the full instructions where the assignment\'s packet holds them', async () => {
  const storage = memoryStorage();
  const api = new EaselApi(storage);
  await api.request('/api/canvas', { method: 'POST', body: { canvas: A } });
  const cut = 'Question 1. '.repeat(10) + '\n\n[The instructions go on in Canvas. Easel kept only this much of them.]';
  await api.state.accept(sync([[1, 'BIO 1', [{ ...work(7), name: 'Case study', description: cut, rubric: [] }]]]));
  await api.refresh();
  assert.match([...api.chatExport().files.values()].join('\n'), /instructions go on in Canvas/);
  await api.savePacket({ courseId: 1, assignmentId: 7, collectedAt: new Date().toISOString(), resources: [], pages: [],
    assignment: { id: 7, name: 'Case study', description: 'Question 1. '.repeat(10) + 'Question 2. The last one.', rubric: [{ description: 'Argument', points: 5, ratings: [] }] } });
  await api.refresh();
  await api.loadPackets();
  const files = [...api.chatExport().files.values()].join('\n');
  assert.match(files, /Question 2\. The last one\./);
  assert.match(files, /- Argument \(5 pts\)/);
  assert.doesNotMatch(files, /instructions go on in Canvas/);
});
