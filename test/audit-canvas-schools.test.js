// Moving from one school's Canvas to another: class numbers repeat, so what is kept says where it is
// from. And a class that Canvas renames.
const test = require('node:test');
const assert = require('node:assert/strict');
const { SyllabusLog, readSyllabi } = require('../extension-only/lib/syllabus-store.js');
const { MaterialsLog, readMaterials } = require('../extension-only/lib/materials-store.js');
const { EaselState } = require('../extension-only/lib/state.js');
const { EaselApi } = require('../extension-only/lib/api.js');
const { memoryStorage } = require('./support/memory');

const BASE = 'https://school.instructure.com';
const BIO = { id: 1, code: 'BIO 101', name: 'Biology' };

test('a class of another school with the same number does not show this one’s syllabus, materials or package', async () => {
  const other = 'https://other.instructure.com';
  const storage = memoryStorage();
  const now = () => Date.parse('2026-09-01T10:00:00Z');
  const snapshotOf = (canvas, code) => ({ canvas, snapshot: [{ c: { id: 1, name: code, course_code: code }, groups: [], as: [{ id: 5, name: 'Essay', due_at: null, points_possible: 5, published: true }] }], announcements: [], events: [], warnings: [] });
  const api = new EaselApi(storage, { now });
  await api.state.setCanvas(BASE);
  await api.state.accept(snapshotOf(BASE, 'BIO 101'));
  // Kept by Easel 1.2.0: neither says which Canvas it is from.
  await new SyllabusLog(storage.cache, { now }).save(BIO, { bodyText: 'Exams 60%, homework 40%.', pages: [], files: [] });
  await new MaterialsLog(storage.cache, { now }).saveOutline(BIO, { modules: [{ id: 1, name: 'Week 1', items: [] }], pages: [], announcements: [], files: [] });
  await api.savePacket({ courseId: 1, assignmentId: 5, collectedAt: '2026-09-01T10:00:00Z', assignment: { id: 5, name: 'Essay' }, resources: [], pages: [], warnings: [] });
  const shown = async () => { await api.refresh(); return [Boolean(api.syllabi.text(1)), Boolean(api.materials.record(1)), Boolean((await api.assignmentInput(5)).packet)]; };
  assert.deepEqual(await shown(), [true, true, true]);
  // The background script notes the Canvas they belong to the first time it reads there.
  const log = (await new SyllabusLog(storage.cache, { now }).load()).of(BASE);
  await readSyllabi(BASE, [BIO], log, { collect: async () => null });
  assert.equal((await storage.cache.get('syllabus.1')).canvas, BASE);
  await readMaterials(BASE, [BIO], await new MaterialsLog(storage.cache, { now }).load(), { collect: async () => null });
  const outline = await storage.cache.get('materials.1');
  assert.deepEqual([outline.canvas, outline.modules.length], [BASE, 1]);

  await api.state.setCanvas(other);
  await api.state.accept(snapshotOf(other, 'ART 200'));
  assert.deepEqual(await shown(), [false, false, false]);
  const there = (await new SyllabusLog(storage.cache, { now }).load()).of(other);
  assert.deepEqual(there.wanted([1]), [{ courseId: 1, have: {} }], 'read at once, not after a day');
  const outlines = (await new MaterialsLog(storage.cache, { now }).load()).of(other);
  assert.equal(outlines.wanted([1]).length, 1);
  // Back at the first school, nothing was lost.
  await api.state.setCanvas(BASE);
  await api.state.accept(snapshotOf(BASE, 'BIO 101'));
  assert.deepEqual(await shown(), [true, true, true]);
});

test('Updates shows what happened at the school that is connected, and keeps the rest', async () => {
  const other = 'https://other.instructure.com';
  const storage = memoryStorage();
  // Lines kept before they named their Canvas belong to the one connected now.
  await storage.kept.set('canvas', BASE);
  await storage.kept.set('activity', [{ at: '2026-09-01T10:00:00Z', type: 'syllabus-changed', courseId: 1, message: 'The syllabus for BIO 101 changed in Canvas.' }]);
  let state = await new EaselState(storage).load();
  assert.equal(state.activity.length, 1);
  await state.setCanvas(other);
  assert.deepEqual(state.activity, []);
  await state.log({ type: 'syllabus-read', courseId: 1, message: 'Read the syllabus for ART 200.' });
  assert.deepEqual([state.activity.map((a) => a.message), state.payload().activity.length], [['Read the syllabus for ART 200.'], 1]);
  await state.setCanvas(BASE);
  assert.deepEqual(state.activity.map((a) => a.message), ['The syllabus for BIO 101 changed in Canvas.']);
  assert.equal((await storage.kept.get('activity')).length, 2);
});

test('a renamed class is known by its new name, without a line about it', async () => {
  const state = new EaselState(memoryStorage());
  await state.setCanvas(BASE);
  const look = (courses) => state.accept({ canvas: BASE, snapshot: courses.map(([id, code, name]) => ({ c: { id, course_code: code, name }, groups: [], as: [] })), announcements: [], events: [], warnings: [] });
  await look([[1, 'TBA-2261', 'To be announced'], [2, 'HIS 110', 'History']]);
  const seen = state.classes[1].firstSeen;
  await look([[1, 'BIO 101', 'Biology'], [2, 'HIS 110', 'History']]);
  assert.deepEqual([state.activity, state.classes[1].code, state.classes[1].name, state.classes[1].firstSeen], [[], 'BIO 101', 'Biology', seen]);
  await look([[2, 'HIS 110', 'History']]);
  assert.deepEqual(state.activity.map((a) => a.message), ['BIO 101 is no longer in your Canvas classes.']);
  await look([[1, 'BIO 101H', 'Honors Biology'], [2, 'HIS 110', 'History']]);
  assert.equal(state.activity[0].message, 'BIO 101H is back in your Canvas classes.');
  assert.equal(state.classes[1].code, 'BIO 101H');
});
