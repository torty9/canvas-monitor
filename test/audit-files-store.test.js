// What is kept of a class's files while they are read: their list in an entry of its own, a file
// whose reading was cut short, and what Easel activity says when Canvas hands over only a part
// (extension-only/lib/materials-store.js, material-rules.js, your-data.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MaterialsLog, readMaterials, materialEvents } = require('../extension-only/lib/materials-store');
const { dataInventory, exportData, eraseData } = require('../extension-only/lib/your-data');
const { memoryStorage } = require('./support/memory');

const CANVAS = 'https://canvas.example.edu';
const course = { id: 10, code: 'BIO 101', name: 'Bio' };
const V1 = '2026-11-01T00:00:00Z';
const V2 = '2026-11-20T00:00:00Z';
const START = Date.parse('2026-12-01T10:00:00Z');
const HOUR = 3600e3;
const bytes = (text) => new TextEncoder().encode(text);
const file = (id, more = {}) => ({ id: String(id), name: `Lecture ${id}.txt`, size: 9, updatedAt: V1, from: 'module “Week 1”', type: 'text/plain', ...more });
const outline = (more = {}) => ({
  modules: [{ id: 1, name: 'Week 1', items: [{ type: 'File', title: 'Lecture 7', fileId: '7' }, { type: 'Page', title: 'Rules', page: 'rules' }] }],
  pages: [{ slug: 'rules', title: 'Rules', updatedAt: V1, text: 'Closed book.', files: [] }],
  announcements: [{ id: 3, title: 'Welcome', postedAt: V1, text: 'Welcome.' }],
  files: [file(7), file(8)], failed: [], unreadPages: [], warnings: [], ...more,
});

// A class as Easel 1.1.0 and 1.2.0 kept it: everything in one record, the list of files included.
const oldRecord = (more = {}) => ({
  courseId: 10, code: 'BIO 101', checkedAt: '2026-12-01T09:00:00.000Z', firstReadAt: '2026-11-01T09:00:00.000Z',
  modules: [{ name: 'Week 1', locked: false, unlockAt: null, items: [{ type: 'File', title: 'Lecture 7', url: null, fileId: '7', page: null, link: null, due: null, points: null, locked: false }] }],
  pages: [{ slug: 'rules', title: 'Rules', updatedAt: V1, url: null, text: 'Closed book.' }],
  announcements: [{ id: '3', title: 'Welcome', postedAt: V1, url: null, text: 'Welcome.' }],
  files: [
    { id: '7', name: 'Lecture 7.txt', size: 9, updatedAt: V1, from: 'module “Week 1”', locked: false, metaError: null, type: 'text/plain', heldVersion: V1, chars: 10, error: null, attempts: 1 },
    { id: '8', name: 'Lecture 8.txt', size: 9, updatedAt: V1, from: 'module “Week 1”', locked: false, metaError: null, type: 'text/plain', heldVersion: V1, chars: 0, error: 'No readable text in the file. It may be a scan.', attempts: 1 },
  ],
  warnings: [], announcedDone: true, failedAt: null, failed: [], failures: 0, ...more,
});

test('reading a file writes the small list of files, and the class\'s pages and announcements only once', async () => {
  const { cache } = memoryStorage();
  const written = [];
  const set = cache.set;
  cache.set = (key, value) => { written.push([key, JSON.stringify(value).length]); return set(key, value); };
  const log = await new MaterialsLog(cache, { now: () => START }).load();
  await log.saveOutline(course, outline({ pages: [{ slug: 'rules', title: 'Rules', updatedAt: V1, text: 'Closed book. '.repeat(5000), files: [] }] }));
  for (const id of ['7', '8']) await log.saveFile(course, { id, updatedAt: V1, bytes: bytes(`Text of ${id}.`) });
  assert.deepEqual(written.filter(([key]) => key === 'materials.10').length, 1);
  assert.ok(written.filter(([key]) => key === 'material-files.10').every(([, size]) => size < 1000));
  // Neither entry holds what the other is for.
  assert.equal('files' in (await cache.get('materials.10')), false);
  assert.deepEqual(Object.keys(await cache.get('material-files.10')).sort(), ['announcedDone', 'courseId', 'files']);
  // Put together again, it is the same class.
  const next = await new MaterialsLog(cache, { now: () => START }).load();
  assert.deepEqual(next.record(10), log.record(10));
  assert.deepEqual([next.summary(10).read, next.wanted([10])], [2, []]);
});

test('what an older Easel kept in one record is carried over: nothing is downloaded again, and the texts stay', async () => {
  const storage = memoryStorage({ cache: { 'materials.10': oldRecord(), 'material-text.10.7': 'Old lines.' } });
  let now = START;
  const log = await new MaterialsLog(storage.cache, { now: () => now }).load();
  assert.deepEqual([log.wanted([10]), log.summary(10).read, log.summary(10).files, (await log.loadTexts([10])).text(10, '7')], [[], 1, 2, 'Old lines.']);
  // Half a day later the class is looked at again and nothing has changed.
  now += 13 * HOUR;
  const downloads = [];
  const deps = { now: () => now, collect: async () => outline(), file: async (canvas, courseId, id) => { downloads.push(id); return { id, updatedAt: V1, bytes: bytes('New.') }; } };
  assert.deepEqual(await readMaterials(CANVAS, [course], log, deps), { outlines: 1, files: 0, pending: 0 });
  assert.deepEqual(downloads, []);
  assert.deepEqual((await storage.cache.keys()).sort(), ['material-files.10', 'material-text.10.7', 'materials.10']);
  assert.equal('files' in (await storage.cache.get('materials.10')), false);
  const next = await (await new MaterialsLog(storage.cache, { now: () => now }).load()).loadTexts([10]);
  assert.deepEqual([next.text(10, '7'), next.record(10).files.map((f) => [f.id, f.heldVersion, f.chars, f.attempts]), next.record(10).firstReadAt],
    ['Old lines.', [['7', V1, 10, 1], ['8', V1, 0, 1]], '2026-11-01T09:00:00.000Z']);
});

test('a file read while the old record is still there: the new list counts, not the one left in the record', async () => {
  const old = oldRecord();
  Object.assign(old.files[1], { heldVersion: null, error: null, attempts: 0 });
  const { cache } = memoryStorage({ cache: { 'materials.10': old, 'material-text.10.7': 'Old lines.' } });
  const log = await new MaterialsLog(cache, { now: () => START }).load();
  assert.deepEqual(log.wanted([10]), [{ courseId: 10, files: ['8'] }]);
  await log.saveFile(course, { id: '8', updatedAt: V1, bytes: bytes('Text of 8.') });
  const next = await new MaterialsLog(cache, { now: () => START }).load();
  assert.deepEqual([next.wanted([10]), next.record(10).files.map((f) => f.chars), next.record(10).pages.length], [[], [10, 10], 1]);
});

test('the browser stops between the two entries: the class is looked at again, and nothing read is lost', async () => {
  const { cache } = memoryStorage();
  let now = START;
  const log = await new MaterialsLog(cache, { now: () => now }).load();
  await log.saveOutline(course, outline());
  await log.saveFile(course, { id: '7', updatedAt: V1, bytes: bytes('Text of 7.') });
  now += 13 * HOUR;
  const set = cache.set;
  cache.set = async (key, value) => { if (key === 'materials.10') throw new Error('gone'); return set(key, value); };
  await assert.rejects(log.saveOutline(course, outline({ files: [file(7), file(8), file(9)] })));
  cache.set = set;
  const next = await new MaterialsLog(cache, { now: () => now }).load();
  assert.deepEqual(next.wanted([10]), [{ courseId: 10, linked: [] }]);
  assert.deepEqual(next.record(10).files.map((f) => [f.id, f.chars]), [['7', 10], ['8', 0], ['9', 0]]);
});

test('Settings, the export, "Erase everything", and a class that ended all know the list of files', async () => {
  const storage = memoryStorage({ kept: { classes: { 10: { code: 'BIO 101', name: 'Bio' }, 20: { code: 'CHEM 105', name: 'Chemistry' } } } });
  const log = await new MaterialsLog(storage.cache, { now: () => START }).load();
  for (const c of [course, { id: 20, code: 'CHEM 105', name: 'Chemistry' }]) {
    await log.saveOutline(c, outline());
    await log.saveFile(c, { id: '7', updatedAt: V1, bytes: bytes('Text of 7.') });
  }
  const what = Object.fromEntries((await dataInventory(storage)).map((x) => [x.key, x.what]));
  assert.equal(what['material-files.10'], 'The list of one class’s files, and which of them Easel has read: BIO 101');
  assert.equal(what['materials.20'], 'One class’s modules, pages, and announcements: CHEM 105');
  const { bytes: exported } = await exportData(storage, START);
  assert.ok(Buffer.from(exported).includes('cache/material-files.10.json'));
  await (await new MaterialsLog(storage.cache).load()).forget([10]);
  assert.deepEqual((await storage.cache.keys()).sort(), ['material-files.10', 'material-text.10.7', 'materials.10']);
  await eraseData(storage);
  assert.deepEqual(await storage.cache.keys(), []);
});

// ----- a reading that never ended -----

const never = () => new Promise(() => {});
const moment = () => new Promise((resolve) => setTimeout(resolve, 5));

test('Chrome was quit while a file was being read: the file is read the next time', async () => {
  const { cache } = memoryStorage();
  const log = await new MaterialsLog(cache, { now: () => START, read: never }).load();
  await log.saveOutline(course, outline({ files: [file(7)] }));
  log.saveFile(course, { id: '7', updatedAt: V1, bytes: bytes('Text of 7.') });
  await moment();
  const next = await new MaterialsLog(cache, { now: () => START + HOUR }).load();
  assert.deepEqual([next.summary(10).pending, next.wanted([10])], [1, [{ courseId: 10, files: ['7'] }]]);
  const saved = await next.saveFile(course, { id: '7', updatedAt: V1, bytes: bytes('Text of 7.') });
  assert.deepEqual([saved.done, saved.entry.chars, saved.entry.error, next.text(10, '7')], [true, 10, null, 'Text of 7.']);
});

test('one that Easel 1.2.0 gave up on that way is read after all', async () => {
  const old = oldRecord();
  Object.assign(old.files[1], { chars: 0, error: 'Easel stopped while reading this file.' });
  const { cache } = memoryStorage({ cache: { 'materials.10': old } });
  let now = START;
  let log = await new MaterialsLog(cache, { now: () => now }).load();
  assert.deepEqual(log.wanted([10]), [{ courseId: 10, files: ['8'] }]);
  // Also when the class is looked at again first.
  now += 13 * HOUR;
  log = await new MaterialsLog(cache, { now: () => now }).load();
  assert.deepEqual((await log.saveOutline(course, outline())).need, ['8']);
});

test('a file that stops the reader every time is tried three times, after the others, and again when it changes', async () => {
  const { cache } = memoryStorage();
  let now = START;
  const crash = { read: (name, data) => (name === 'Exam study guide.txt' ? never() : Promise.resolve({ text: new TextDecoder().decode(data), error: null })) };
  let log = await new MaterialsLog(cache, { now: () => now, ...crash }).load();
  await log.saveOutline(course, outline({ files: [file(7, { name: 'Exam study guide.txt' }), file(8), file(9)] }));
  assert.deepEqual(log.wanted([10])[0].files, ['7', '9', '8']); // what a student asks about first
  const order = [];
  for (let opening = 0; opening < 6; opening++) {
    log = await new MaterialsLog(cache, { now: () => now, ...crash }).load();
    for (const { files } of log.wanted([10])) {
      for (const id of files) {
        order.push(id);
        const reading = log.saveFile(course, { id, updatedAt: V1, bytes: bytes(`Text of ${id}.`) });
        if (id === '7') { await moment(); break; } // the background script is gone
        await reading;
      }
    }
  }
  assert.deepEqual(order, ['7', '9', '8', '7', '7']);
  assert.deepEqual([log.record(10).files[0].error, log.record(10).files[0].attempts], ['Easel stopped while reading this file.', 3]);
  // Half a day later it is the same file; a new version of it starts again.
  now += 13 * HOUR;
  assert.deepEqual((await log.saveOutline(course, outline({ files: [file(7, { name: 'Exam study guide.txt' }), file(8), file(9)] }))).need, []);
  assert.deepEqual((await log.saveOutline(course, outline({ files: [file(7, { name: 'Exam study guide.txt', updatedAt: V2 }), file(8), file(9)] }))).need, ['7']);
});

// ----- the first look, when Canvas hands over only a part -----

test('a module list that failed is said as not read yet, and the line that is right follows when it is', async () => {
  const { cache } = memoryStorage();
  let now = START;
  const notes = [];
  let body = outline({ modules: [], pages: [], files: [], failed: ['modules'] });
  const deps = { now: () => now, collect: async () => body, file: async (canvas, courseId, id) => ({ id, updatedAt: V1, bytes: bytes('Text.') }), note: (events) => notes.push(...events.map((e) => e.message)) };
  const read = async () => readMaterials(CANVAS, [course], await new MaterialsLog(cache, { now: () => now }).load(), deps);
  await read();
  assert.deepEqual(notes.splice(0), ['Read part of BIO 101: 1 announcement. Couldn’t read all of its modules and pages yet. Easel tries again later.']);
  // Still not: nothing new to say.
  now += 11 * 60e3;
  await read();
  assert.deepEqual(notes.splice(0), []);
  now += 21 * 60e3;
  body = outline();
  await read();
  assert.deepEqual(notes.splice(0), ['Read BIO 101: 1 module, 1 page, and 1 announcement. Reading 2 files now.', 'Finished reading the files of BIO 101: 2 read.']);
  // Said once. A look that falls short later, and the next good one, change nothing that was said.
  for (const failed of [['modules'], []]) {
    now += 13 * HOUR;
    body = outline({ failed });
    await read();
  }
  assert.deepEqual(notes, []);
});

test('the first line names what is missing and counts what is there, whatever fell short', () => {
  const rec = (failed, more = {}) => ({ modules: [{}, {}], pages: [{}], announcements: [], files: [], failed, ...more });
  const said = (...of) => materialEvents(course, rec(...of), 'first')[0].message;
  assert.equal(said([]), 'Read BIO 101: 2 modules, 1 page, and no announcements. No files to read.');
  assert.equal(said(['announcements']), 'Read part of BIO 101: 2 modules and 1 page. Couldn’t read all of its announcements yet. Easel tries again later.');
  assert.equal(said(['files'], { files: [file(7)] }), 'Read part of BIO 101: 2 modules, 1 page, and no announcements. Reading 1 file now. Couldn’t read all of its files yet. Easel tries again later.');
  assert.equal(said(['modules', 'announcements'], { modules: [], pages: [] }), 'Couldn’t read the modules, pages, and announcements of BIO 101 yet. Easel tries again later.');
  assert.equal(said(['modules', 'pages', 'files'], { modules: [] }), 'Read part of BIO 101: 1 page and no announcements. Couldn’t read all of its modules, pages, and files yet. Easel tries again later.');
  // Old Word files are not read; that is not "already read".
  assert.match(said([], { files: [file(7, { name: 'a.doc', type: null, heldVersion: V1, chars: 0 })] }), /No files to read\.$/);
});
