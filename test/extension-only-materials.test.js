// A class's modules, pages and files in the extension-only Easel: kept on the storage layer
// (extension-only/lib/materials-store.js), read a stretch at a time, searched for what a class
// says about its assignments, and laid out for Ask Easel. What must hold is what
// test/materials.test.js asks of the current Easel's store in data/materials/.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MaterialsLog, readMaterials, linkedFiles } = require('../extension-only/lib/materials-store');
const { EaselApi, fitExport } = require('../extension-only/lib/api');
const { memoryStorage } = require('../extension-only/lib/storage');

const CANVAS = 'https://canvas.example.edu';
const course = { id: 10, code: 'BIO 101', name: 'Intro Biology', url: `${CANVAS}/courses/10` };
const bytes = (text) => new TextEncoder().encode(text);
const V1 = '2026-11-01T12:00:00Z';
const V2 = '2026-11-20T12:00:00Z';

// One class as collectMaterials() delivers it.
const outline = (change = {}) => ({
  courseId: 10,
  modules: [{ id: 1, name: 'Exam 2 review', items: [
    { type: 'File', title: 'Study guide', fileId: '7', url: `${CANVAS}/courses/10/modules/items/1` },
    { type: 'Page', title: 'Exam rules', page: 'exam-rules', url: `${CANVAS}/courses/10/pages/exam-rules` },
    { type: 'Assignment', title: 'Lab report', due: '2026-12-10T05:59:00Z', points: 50, url: `${CANVAS}/courses/10/assignments/100` },
  ] }],
  pages: [{ slug: 'exam-rules', title: 'Exam rules', updatedAt: V1, url: `${CANVAS}/courses/10/pages/exam-rules`, text: 'Exam 2 is closed book. Bring a pencil.' }],
  announcements: [{ id: 3, title: 'Welcome', postedAt: '2026-08-25T15:00:00Z', url: `${CANVAS}/courses/10/discussion_topics/3`, text: 'Welcome to Intro Biology. The lab report is due in week 14.' }],
  files: [
    { id: '7', name: 'Exam 2 study guide.txt', size: 60, updatedAt: V1, locked: false, from: 'module “Exam 2 review”' },
    { id: '8', name: 'Old handout.doc', size: 900, updatedAt: V1, locked: false, from: 'module “Exam 2 review”' },
    { id: '9', name: 'Lecture 12.mp4', size: 5e7, updatedAt: V1, locked: false, from: 'module “Exam 2 review”' },
    { id: '11', name: 'Slides week 13.txt', size: 40, updatedAt: V1, locked: true, from: 'module “Exam 2 review”' },
  ],
  warnings: [],
  ...change,
});

test('materials log: the outline is kept, the files worth reading are named, and each file\'s text is read and kept', async () => {
  const { cache } = memoryStorage();
  let now = Date.parse('2026-12-01T10:00:00Z');
  const log = await new MaterialsLog(cache, { now: () => now }).load();
  assert.deepEqual(log.wanted([10], () => [{ id: '12', from: 'instructions of “Essay”' }]), [{ courseId: 10, linked: [{ id: '12', from: 'instructions of “Essay”' }] }]);

  const first = await log.saveOutline(course, outline());
  // The study guide is read. The recording and the locked file are not, and an old Word file is not downloaded to find out that nothing reads it.
  assert.deepEqual([first.first, first.need], [true, ['7']]);
  assert.equal(log.record(10).files.find((f) => f.id === '8').error, 'An old Word file (.doc), which Easel cannot read. Open it in Canvas.');
  assert.deepEqual(log.summary(10), { checkedAt: '2026-12-01T10:00:00.000Z', modules: 1, pages: 1, announcements: 1, files: 4, readable: 2, read: 0, pending: 1 });
  assert.deepEqual(log.wanted([10]), [{ courseId: 10, files: ['7'] }]);

  const saved = await log.saveFile(course, { id: '7', updatedAt: V1, bytes: bytes('Exam 2 covers chapters 5 to 8.\nKnow the Krebs cycle.') });
  assert.deepEqual([saved.done, saved.entry.chars, saved.entry.error], [true, 52, null]);
  assert.equal(log.text(10, '7'), 'Exam 2 covers chapters 5 to 8.\nKnow the Krebs cycle.');
  assert.deepEqual([log.summary(10).read, log.summary(10).pending, log.wanted([10])], [1, 0, []]);
  // Where it is: one record for the class, and one text per file. No file is kept.
  assert.deepEqual((await cache.keys()).sort(), ['material-text.10.7', 'materials.10']);
});

test('materials log: the record holds no file text, and another reader of the same storage finds both', async () => {
  const { cache } = memoryStorage();
  const log = await new MaterialsLog(cache).load();
  await log.saveOutline(course, outline());
  await log.saveFile(course, { id: '7', updatedAt: V1, bytes: bytes('Know the Krebs cycle.') });
  assert.doesNotMatch(JSON.stringify(await cache.get('materials.10')), /Krebs/);

  const page = await new MaterialsLog(cache).load();
  assert.equal(page.summary(10).read, 1);
  assert.equal(page.text(10, '7'), null); // not until it is asked for
  await page.loadTexts();
  assert.equal(page.text(10, '7'), 'Know the Krebs cycle.');
  // Asked again, nothing is read again: the text is the one already here.
  let reads = 0;
  const get = cache.get;
  cache.get = (key) => { reads++; return get(key); };
  await (await page.load()).loadTexts();
  assert.equal(reads, 1); // the record; not the text
  assert.equal(page.text(10, '7'), 'Know the Krebs cycle.');
});

test('materials log: a re-check keeps what was read, reads a changed file again, and drops what left the class', async () => {
  const { cache } = memoryStorage();
  let now = Date.parse('2026-12-01T10:00:00Z');
  const log = await new MaterialsLog(cache, { now: () => now }).load();
  await log.saveOutline(course, outline());
  await log.saveFile(course, { id: '7', updatedAt: V1, bytes: bytes('First version.') });

  // Not due again for half a day.
  now += 11 * 3600e3;
  assert.deepEqual(log.wanted([10]), []);
  now += 2 * 3600e3;
  assert.deepEqual(log.wanted([10]), [{ courseId: 10, linked: [] }]);

  // Unchanged in Canvas: nothing to download, and the text stays.
  let again = await log.saveOutline(course, outline());
  assert.deepEqual([again.first, again.need, log.text(10, '7')], [false, [], 'First version.']);
  // Changed in Canvas: read again.
  const changed = outline();
  changed.files[0].updatedAt = V2;
  again = await log.saveOutline(course, changed);
  assert.deepEqual(again.need, ['7']);
  await log.saveFile(course, { id: '7', updatedAt: V2, bytes: bytes('Second version.') });
  assert.equal(log.text(10, '7'), 'Second version.');

  // Gone from the class: its text goes with it.
  await log.saveOutline(course, outline({ files: [] }));
  assert.deepEqual([log.text(10, '7'), await cache.keys()], [null, ['materials.10']]);
});

test('materials log: a file that will not download is tried three times; one with no text says so; a very long one is cut', async () => {
  const { cache } = memoryStorage();
  const log = await new MaterialsLog(cache).load();
  await log.saveOutline(course, outline({ files: [
    { id: '7', name: 'guide.txt', size: 5, updatedAt: V1, from: 'x' }, { id: '8', name: 'scan.pdf', size: 5, updatedAt: V1, from: 'x' }, { id: '9', name: 'book.txt', size: 5, updatedAt: V1, from: 'x' }] }));
  for (let i = 0; i < 3; i++) {
    assert.ok(log.wanted([10])[0].files.includes('7'));
    await log.saveFile(course, { id: '7', error: 'Canvas answered with an error page instead of the file.' });
  }
  assert.ok(!log.wanted([10])[0].files.includes('7'));
  assert.equal(log.record(10).files[0].error, 'Canvas answered with an error page instead of the file.');

  // Not a PDF at all: said in the reader's words, and not downloaded again.
  const scan = await log.saveFile(course, { id: '8', updatedAt: V1, bytes: bytes('not a pdf') });
  assert.deepEqual([scan.entry.chars, scan.entry.error], [0, 'Could not read the text out of this file.']);
  assert.ok(!log.wanted([10])[0].files.includes('8'));

  const long = await log.saveFile(course, { id: '9', updatedAt: V1, bytes: bytes('word '.repeat(100000)) });
  assert.ok(long.entry.chars < 400100 && log.text(10, '9').endsWith('[Easel kept the text up to here. Open the file in Canvas for the rest.]'));
  assert.equal(long.done, true);
  await assert.rejects(() => log.saveFile(course, { id: '99', bytes: bytes('x') }), /unknown file/);
  await assert.rejects(() => log.saveFile(course, { id: '../7', bytes: bytes('x') }), /unknown file/);
});

test('reading what is due: a class from the top, then its files, a stretch at a time, with a line for the log', async () => {
  const { cache } = memoryStorage();
  let now = Date.parse('2026-12-01T10:00:00Z');
  const log = await new MaterialsLog(cache, { now: () => now }).load();
  const asked = [];
  const notes = [];
  const body = outline({ files: [{ id: '7', name: 'a.txt', size: 5, updatedAt: V1, from: 'module “Exam 2 review”' }, { id: '8', name: 'b.txt', size: 5, updatedAt: V1, from: 'x' }, { id: '9', name: 'c.txt', size: 5, updatedAt: V1, from: 'x' }] });
  const deps = {
    now: () => now,
    collect: async (canvas, want) => { asked.push(['outline', canvas, want.courseId, want.linked]); return body; },
    file: async (canvas, courseId, id, options) => { asked.push(['file', id, options]); now += 30e3; return { id, updatedAt: V1, bytes: bytes(`Text of ${id}.`) }; },
    linked: (id) => [{ id: '12', from: `instructions in ${id}` }],
    note: (events) => notes.push(...events.map((e) => e.message)),
  };
  // A stretch of 40 seconds: the outline and the files that fit; the rest is left, and said.
  let result = await readMaterials(CANVAS, [course], log, { ...deps, until: now + 40e3 });
  assert.deepEqual(result, { outlines: 1, files: 2, pending: 1 });
  assert.deepEqual(asked[0], ['outline', CANVAS, 10, [{ id: '12', from: 'instructions in 10' }]]);
  assert.deepEqual(asked.slice(1).map((a) => a[2]), [{ bytes: true }, { bytes: true }]);
  assert.deepEqual(notes, ['Read the course materials for BIO 101: 1 module, 1 page, 1 announcement. Reading 3 files now.']);
  // Asked again: only what is missing, and the class is not read from the top a second time.
  asked.length = 0;
  result = await readMaterials(CANVAS, [course], log, { ...deps, until: now + 40e3 });
  assert.deepEqual([result, asked.map((a) => a[0])], [{ outlines: 0, files: 1, pending: 0 }, ['file']]);
  assert.equal(notes[1], 'Finished reading the files of BIO 101: 3 read.');
  // And then there is nothing to do, and nothing is asked of Canvas.
  asked.length = 0;
  assert.deepEqual(await readMaterials(CANVAS, [course], log, deps), { outlines: 0, files: 0, pending: 0 });
  assert.deepEqual([asked, notes.length], [[], 2]);
  // A class Canvas will not open is left for the next time, and nothing is kept of it.
  const other = { id: 11, code: 'CHE 301', name: 'Chemistry' };
  assert.deepEqual(await readMaterials(CANVAS, [other], log, { ...deps, collect: async () => { throw new Error('offline'); } }), { outlines: 0, files: 0, pending: 1 });
  assert.equal(log.record(11), null);
});

test('files that assignment instructions link to are read with the class', () => {
  const raw = { snapshot: [{ c: { id: 10 }, as: [
    { name: 'Essay 1', description: `See the <a href="${CANVAS}/courses/10/files/12/download">prompt</a> and https://x.example/files/12 again, and /files/13?wrap=1.` },
    { name: 'Quiz', description: null }] }, { c: { id: 11 }, as: [{ name: 'Other', description: '/files/99' }] }] };
  assert.deepEqual(linkedFiles(raw, 10), [{ id: '12', from: 'instructions of “Essay 1”' }, { id: '13', from: 'instructions of “Essay 1”' }]);
  assert.deepEqual([linkedFiles(raw, 12), linkedFiles(null, 10)], [[], []]);
});

// ----- what the dashboard page and Ask Easel make of it -----

const soon = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
const collected = () => ({
  snapshot: [{
    c: { id: 10, name: 'Intro Biology', course_code: 'BIO 101', score: 91.5, grade: 'A-' },
    groups: [{ id: 1, name: 'Homework', group_weight: 0 }],
    as: [
      { id: 100, name: 'Lab report', html_url: `${CANVAS}/courses/10/assignments/100`, due_at: soon, points_possible: 50, submission_types: ['online_upload'], assignment_group_id: 1, description: 'Write up the enzyme lab.', rubric: [], submission: {} },
      { id: 102, name: 'Field notebook', points_possible: 20, submission_types: ['on_paper'], assignment_group_id: 1, description: '', submission: {} },
    ],
  }],
  announcements: [], events: [], warnings: [], failed: [],
});

test('the page and Ask Easel: how much was read, what the class\'s pages and files say about an assignment, and the export', async () => {
  const storage = memoryStorage();
  const api = new EaselApi(storage);
  await api.request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await api.state.accept(collected());
  // Nothing read yet: the card has no numbers, and the export says so.
  assert.equal((await api.request('/api/data')).body.courses[0].materials, null);
  assert.match(api.chatExport().files.get('courses/BIO-101.md'), /Course materials[^\n]*NOT READ YET/);
  assert.equal((await api.request('/api/assignments/102/prompt')).body.connections.passages.length, 0);

  // The background script reads the class (here: straight into the same storage).
  const log = await new MaterialsLog(storage.cache).load();
  await log.saveOutline(course, outline({
    pages: [{ slug: 'field-work', title: 'Field work', updatedAt: V1, url: `${CANVAS}/courses/10/pages/field-work`, text: 'Field notebook: hand in your field notebook on paper in section. It needs ten dated entries.' }],
    announcements: [{ id: 3, title: 'Field notebook', postedAt: '2026-09-02T15:00:00Z', url: `${CANVAS}/courses/10/discussion_topics/3`, text: 'Start your field notebook this week.' }],
    files: [{ id: '7', name: 'Field notebook guide.txt', size: 60, updatedAt: V1, locked: false, from: 'module “Exam 2 review”' }],
  }));
  await log.saveFile(course, { id: '7', updatedAt: V1, bytes: bytes('Field notebook guide.\nEach entry in the field notebook needs a date, a place and a sketch.') });

  const view = (await api.request('/api/data')).body;
  assert.deepEqual([view.courses[0].materials.modules, view.courses[0].materials.read, view.courses[0].materials.pending], [1, 1, 0]);
  // An assignment that is empty in Canvas, told about on a page, in a file and in an announcement from September.
  const sheet = (await api.request('/api/assignments/102/prompt')).body;
  assert.deepEqual([...new Set(sheet.connections.passages.map((p) => p.kind))].sort(), ['announcement', 'file', 'page']);
  assert.match(sheet.connections.passages.find((p) => p.kind === 'file').quote, /a date, a place and a sketch/);
  assert.match(sheet.prompt, /ten dated entries/);

  const { files, overview } = api.chatExport();
  assert.deepEqual([...files.keys()].filter((f) => f.startsWith('materials/')).sort(),
    ['materials/BIO-101/announcements.md', 'materials/BIO-101/files/field-notebook-guide-7.txt', 'materials/BIO-101/outline.md', 'materials/BIO-101/pages/field-work.md']);
  assert.match(files.get('materials/BIO-101/files/field-notebook-guide-7.txt'), /Open in Canvas: https:\/\/canvas\.example\.edu\/courses\/10\/files\/7[\s\S]*a date, a place and a sketch/);
  assert.match(files.get('materials/BIO-101/outline.md'), /### Exam 2 review[\s\S]*- File: Study guide \| file name: Field notebook guide\.txt \| text: materials\/BIO-101\/files\/field-notebook-guide-7\.txt/);
  assert.match(files.get('courses/BIO-101.md'), /Course materials: materials\/BIO-101\/outline\.md lists every module/);
  assert.doesNotMatch(overview + files.get('courses/BIO-101.md'), /NOT READ YET/);
});

test('the export for Ask Easel fits what the helper takes: the longest course files are cut, and say so', () => {
  const files = new Map([['overview.md', 'x'.repeat(1000)], ['materials/BIO-101/files/book-1.txt', 'a'.repeat(900000)], ['materials/BIO-101/files/notes-2.txt', 'b'.repeat(5000)], ['syllabus/BIO-101.txt', 's'.repeat(300000)]]);
  const before = new Map(files);
  assert.deepEqual([...fitExport(new Map(files), 2e6)], [...before]); // it fits: untouched
  fitExport(files, 500000);
  const total = [...files.values()].reduce((n, t) => n + t.length, 0);
  assert.ok(total <= 500000, String(total));
  assert.match(files.get('materials/BIO-101/files/book-1.txt'), /^a+\n\n\[Easel cut this file here so that everything fits\. Open it in Canvas for the rest\.\]\n$/);
  // Only course files are cut: the syllabus, the overview and a short file are whole.
  assert.deepEqual([files.get('syllabus/BIO-101.txt').length, files.get('overview.md').length, files.get('materials/BIO-101/files/notes-2.txt').length], [300000, 1000, 5000]);
});
