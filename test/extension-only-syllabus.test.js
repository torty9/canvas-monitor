// Syllabus reading inside the extension-only Easel (see docs/extension-only-plan.md, step 4):
// one reader for every kind of file (extension-only/lib/file-text.js), the log on the storage
// layer (extension-only/lib/syllabus-store.js), and the daily re-check. No server, no file on disk,
// and none of the macOS tools lib/syllabus.js shells out to.
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const { fileText } = require('../extension-only/lib/file-text');
const { SyllabusLog, readSyllabi } = require('../extension-only/lib/syllabus-store');
const { syllabusEvents } = require('../extension-only/lib/syllabus-text');
const { memoryStorage } = require('../extension-only/lib/storage');
const { EaselState } = require('../extension-only/lib/state');
const { Grades } = require('../extension-only/lib/grades');
const { zip } = require('../lib/zip');

const CANVAS = 'https://canvas.example.edu';
const bytesOf = (text) => new Uint8Array(Buffer.from(text));
const plain = (value) => JSON.parse(JSON.stringify(value));

// A small PDF written by hand: each page is a list of lines, set in Helvetica.
function makePdf(pages) {
  const objects = [];
  const add = (body) => objects.push(body) && objects.length;
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const pagesId = objects.length + 1 + pages.length * 2;
  const kids = [];
  for (const lines of pages) {
    const esc = (s) => s.replace(/[\\()]/g, (c) => '\\' + c);
    const text = `BT /F1 12 Tf 72 720 Td ${lines.map((l, i) => `${i ? '0 -16 Td ' : ''}(${esc(l)}) Tj`).join(' ')} ET`;
    const stream = add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Contents ${stream} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`));
  }
  add(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`);
  const catalog = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
}

// A ZIP the way Word writes one: deflated entries.
function deflatedZip(files) {
  const local = [], central = [];
  let offset = 0;
  for (const [filename, content] of files) {
    const name = Buffer.from(filename), raw = Buffer.from(content), data = zlib.deflateRawSync(raw);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(8, 8);
    header.writeUInt32LE(zlib.crc32(raw), 14); header.writeUInt32LE(data.length, 18); header.writeUInt32LE(raw.length, 22);
    header.writeUInt16LE(name.length, 26);
    local.push(header, name, data);
    const index = Buffer.alloc(46);
    index.writeUInt32LE(0x02014b50, 0); header.copy(index, 6, 4, 30); index.writeUInt32LE(offset, 42);
    central.push(index, name);
    offset += header.length + name.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...local, directory, end]));
}
const wordFile = (...lines) => deflatedZip([['[Content_Types].xml', '<Types/>'],
  ['word/document.xml', `<w:document><w:body>${lines.map((l) => `<w:p><w:r><w:t xml:space="preserve">${l}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`]]);

// On loading in Node, pdf.js notes that it cannot draw here. Easel only reads text, so the
// notes are not passed on. Loaded once here; the reader then finds it already loaded.
before(async () => {
  const { log, warn } = console;
  console.log = console.warn = () => {};
  try {
    await import('../extension-only/lib/pdf-text.mjs');
  } finally {
    Object.assign(console, { log, warn });
  }
});

test('one reader: a PDF, a Word file, a web page or plain text, picked by the kind of file', async () => {
  const read = async (name, bytes) => fileText(name, bytes);

  assert.deepEqual(await read('Syllabus Fall 2026.PDF', makePdf([['BIO 311C Syllabus', 'The final exam is on December 14 at 9 am.'], ['Homework is 40% of the grade.']])),
    { text: 'BIO 311C Syllabus\nThe final exam is on December 14 at 9 am.\nHomework is 40% of the grade.', error: null });

  assert.deepEqual(await read('policies.docx', wordFile('Late work loses 10% per day.', 'Exam 1 &amp; Exam 2 are 30% each.')),
    { text: 'Late work loses 10% per day.\nExam 1 & Exam 2 are 30% each.', error: null });

  const html = '<!doctype html><html><head><style>p { color: red }</style></head><body><h1>BIO 101</h1>\n<p>Exams are 60% &amp; homework is 40%.</p><script>alert(1)</script><ul><li>Quiz 1 is due   September 18.</li></ul></body></html>';
  for (const name of ['syllabus.html', 'syllabus.htm']) {
    assert.deepEqual(await read(name, bytesOf(html)), { text: 'BIO 101\nExams are 60% & homework is 40%.\nQuiz 1 is due September 18.', error: null }, name);
  }

  // Plain text is UTF-8, with or without a mark at its start, and kept the way every text is kept.
  assert.deepEqual(await read('schedule.txt', bytesOf('﻿Quiz 1 is due   September 18.\r\n\r\n  Office hours: Tue 2–3 pm ✓  ')),
    { text: 'Quiz 1 is due September 18.\nOffice hours: Tue 2–3 pm ✓', error: null });

  // The same reader takes the slides a class posts.
  const deck = zip(new Map([['ppt/slides/slide1.xml', '<a:p><a:r><a:t>Swing era</a:t></a:r></a:p>']]));
  assert.deepEqual(await read('Lecture 1.pptx', new Uint8Array(deck)), { text: '--- Slide 1 ---\nSwing era', error: null });
});

test('one reader: what cannot be read says why, and nothing is thrown', async () => {
  // Given up on purpose: nothing a browser has reads these. Said without opening the file.
  assert.deepEqual(await fileText('Syllabus 2019.doc', null), { text: null, error: 'An old Word file (.doc), which Easel cannot read. Open it in Canvas.' });
  assert.deepEqual(await fileText('syllabus.RTF', bytesOf('{\\rtf1 Exam on Friday}')), { text: null, error: 'A rich-text file (.rtf), which Easel cannot read. Open it in Canvas.' });

  for (const name of ['slides.key', 'photo.png', 'no extension', '', null, '.pdf.exe']) {
    assert.deepEqual(await fileText(name, bytesOf('x')), { text: null, error: 'Not a document type this can read.' }, String(name));
  }
  // A scan has pages and no text.
  assert.deepEqual(await fileText('scan.pdf', makePdf([[]])), { text: null, error: 'No readable text in the file (it may be a scan).' });
  assert.deepEqual(await fileText('empty.txt', bytesOf('  \n\n ')), { text: null, error: 'No readable text in the file (it may be a scan).' });
  // The name says one thing and the bytes another: refused by the reader the name picked, not guessed at.
  const broken = { text: null, error: 'Could not read the text out of this file.' };
  assert.deepEqual(await fileText('renamed.pdf', wordFile('Not a PDF.')), broken);
  assert.deepEqual(await fileText('renamed.docx', makePdf([['Not a Word file.']])), broken);
  assert.deepEqual(await fileText('workbook.docx', deflatedZip([['xl/workbook.xml', '<workbook/>']])), broken);
  assert.deepEqual(await fileText('cut-off.pdf', new Uint8Array(0)), broken);
  assert.deepEqual(await fileText('nothing.docx', undefined), broken);
  // A very long text is kept up to the bound every stored text has.
  assert.equal((await fileText('long.txt', bytesOf('word '.repeat(100000)))).text.length, 400000);
});

test('one reader: it loads in a page as a plain script, and a service worker is handed the PDF reader', async () => {
  const handed = [];
  // What a module service worker does: it imported pdf-text.mjs up front and put the reader here.
  const pdfText = async (bytes) => { handed.push(bytes.length); return { text: 'Read by the reader that was handed over.', pages: 1 }; };
  const page = vm.createContext({ pdfText, URL, TextEncoder, TextDecoder, Blob, Response, DecompressionStream, console, crypto });
  const before = new Set(Object.getOwnPropertyNames(page));
  for (const file of ['lib/canvas.js', 'lib/syllabus-text.js', 'lib/unzip.js', 'lib/docx-text.js', 'lib/pptx-text.js', 'lib/file-text.js', 'lib/syllabus-store.js']) {
    const source = fs.readFileSync(path.join(__dirname, '..', 'extension-only', file), 'utf8');
    vm.runInContext(source, page, { filename: file });
    if (/file-text|syllabus-store/.test(file)) {
      const body = source.split('\n').filter((line) => !/typeof module !== 'undefined' \? require\(/.test(line)).join('\n');
      assert.doesNotMatch(body, /\brequire\(|\bBuffer\b|\bprocess\.|\bfs\.|\bchrome\./, file);
    }
  }
  const added = Object.getOwnPropertyNames(page).filter((name) => !before.has(name));
  for (const name of ['fileText', 'fileKind', 'SyllabusLog', 'readSyllabi']) assert.ok(added.includes(name), name);

  const pdf = makePdf([['A real PDF.']]);
  assert.deepEqual(plain(await page.fileText('syllabus.pdf', pdf)), { text: 'Read by the reader that was handed over.', error: null });
  assert.deepEqual(handed, [pdf.length]);
  assert.deepEqual(plain(await page.fileText('policies.docx', wordFile('Late work loses 10% per day.'))), { text: 'Late work loses 10% per day.', error: null });
  assert.deepEqual(plain(await page.fileText('a.html', bytesOf('<p>Exam on <b>Friday</b>.</p>'))), { text: 'Exam on Friday .', error: null });
});

// ----- the log -----

const course = { id: 10, code: 'BIO 101', name: 'Intro Biology' };
const DAY = 24 * 3600 * 1000;
// A clock the test moves.
function clock(start = Date.parse('2026-12-01T15:00:00Z')) {
  const c = { at: start, now: () => c.at, forward: (ms) => { c.at += ms; } };
  return c;
}

test('syllabus log on the storage layer: new, same, changed, and what the dashboard shows of it', async () => {
  const storage = memoryStorage();
  const time = clock();
  const log = await new SyllabusLog(storage.cache, { now: time.now }).load();
  assert.deepEqual(log.wanted([10]), [{ courseId: 10, have: {} }]);
  assert.deepEqual([log.summary(10), log.text(10), log.version(10)], [null, null, null]);

  const body = {
    bodyText: 'Welcome to the class.\nThe final exam is on December 14 at 9 am.\nHomework is 40% of the grade.',
    pages: [{ title: 'Late policy', text: 'Late work loses 10% per day.' }],
    files: [
      { id: 7, name: 'schedule.pdf', size: 30, updatedAt: '2026-08-01T00:00:00Z', bytes: makePdf([['Quiz 1 is due September 18.']]) },
      { id: 8, name: 'slides.key', size: 30, updatedAt: '2026-08-01T00:00:00Z', bytes: bytesOf('x') },
      { id: 9, name: 'gone.pdf', error: 'Canvas would not open this file.' },
      { id: 12, name: 'Syllabus 2019.doc', size: 30, updatedAt: '2026-08-01T00:00:00Z', bytes: bytesOf('old Word bytes') },
    ],
  };
  assert.equal(await log.save(course, body), 'new');
  time.forward(60000);
  assert.equal(await log.save(course, body), 'same');

  const info = log.summary(10);
  assert.deepEqual(info.sources, ['Canvas syllabus page', 'page “Late policy”', 'file “schedule.pdf”']);
  assert.deepEqual(info.problems, ['slides.key: Not a document type this can read.', 'gone.pdf: Canvas would not open this file.',
    'Syllabus 2019.doc: An old Word file (.doc), which Easel cannot read. Open it in Canvas.']);
  for (const line of ['The final exam is on December 14 at 9 am.', 'Homework is 40% of the grade.', 'Late work loses 10% per day.', 'Quiz 1 is due September 18.']) {
    assert.ok(info.highlights.includes(line), line);
  }
  assert.match(log.text(10), /^BIO 101 — Intro Biology\nSyllabus as logged 2026-12-01T15:00:00\.000Z\n\n===== Canvas syllabus page =====\nWelcome to the class\./);
  assert.match(log.text(10), /===== File: schedule\.pdf =====\nQuiz 1 is due September 18\./);
  // Checked a minute later, changed never: the date of the check moved, the date of the content did not.
  assert.deepEqual([info.checkedAt, info.readAt], ['2026-12-01T15:01:00.000Z', '2026-12-01T15:00:00.000Z']);

  // One record per class is all there is: no copy of the text beside it, and none of the files.
  assert.deepEqual(await storage.cache.keys(), ['syllabus.10']);
  const kept = JSON.stringify(await storage.cache.get('syllabus.10'));
  assert.ok(!kept.includes('%PDF') && !kept.includes('old Word bytes'));
  assert.equal(kept.split('Quiz 1 is due September 18.').length, 2, 'the text of the file is kept once');

  // Checked a moment ago, so not wanted again today.
  assert.deepEqual(log.wanted([10, 11]), [{ courseId: 11, have: {} }]);

  // An unchanged file is not sent again; the text already held is kept.
  const unchanged = { ...body, files: body.files.map(({ bytes, ...f }) => f) };
  assert.equal(await log.save(course, { ...unchanged, bodyText: body.bodyText + '\nRoom changed to 2.104.' }), 'changed');
  assert.match(log.text(10), /Quiz 1 is due September 18\./);
  assert.match(log.text(10), /Syllabus as logged 2026-12-01T15:01:00\.000Z/);
  assert.deepEqual(log.summary(10).problems, info.problems, 'and what could not be read is still said');

  // The background script is stopped and started again: the log is read back from storage.
  const again = await new SyllabusLog(storage.cache, { now: time.now }).load();
  assert.equal(again.summary(10).chars, log.summary(10).chars);
  assert.equal(again.text(10), log.text(10));
  time.forward(25 * 3600 * 1000);
  // A day on: wanted again, without the files already dealt with. That is the PDF whose text is held,
  // and the two a reader has already tried in vain. The one Canvas would not open is tried again.
  assert.deepEqual(again.wanted([10]), [{ courseId: 10, have: { 7: '2026-08-01T00:00:00Z', 8: '2026-08-01T00:00:00Z', 12: '2026-08-01T00:00:00Z' } }]);
  // At most four classes are read at a time.
  assert.deepEqual(again.wanted([1, 2, 3, 4, 5, 6]).map((w) => w.courseId), [1, 2, 3, 4]);
});

test('syllabus log: nothing in a file\'s name or id decides where anything is kept', async () => {
  const storage = memoryStorage();
  const log = await new SyllabusLog(storage.cache).load();
  await log.save(course, { files: [{ id: '../../7', name: '../../../escape.txt', bytes: bytesOf('hello') }, { id: 'syllabus.99', name: 'x.txt', bytes: bytesOf('there') }] });
  assert.deepEqual(await storage.cache.keys(), ['syllabus.10']);
  assert.deepEqual(log.records.get(10).files.map((f) => [f.id, f.text]), [['7', 'hello'], ['99', 'there']]);
  // Only what looks like a record of this log is read back.
  await storage.cache.set('syllabus.x', { courseId: 5 });
  await storage.cache.set('raw', { courseId: 6 });
  await storage.cache.set('syllabus.77', 'not a record');
  assert.deepEqual([...(await new SyllabusLog(storage.cache).load()).records.keys()], [10]);
  // At most five files and three pages are kept, however many arrive.
  const many = { pages: Array.from({ length: 9 }, (_, n) => ({ title: `Page ${n}`, text: 'x' })), files: Array.from({ length: 9 }, (_, n) => ({ id: n + 1, name: `${n}.txt`, bytes: bytesOf('y') })) };
  await log.save({ id: 11, code: 'CHM 201', name: 'Chemistry' }, many);
  assert.deepEqual([log.records.get(11).pages.length, log.records.get(11).files.length], [3, 5]);
});

test('syllabus log: a record the server wrote reads here, and is the same syllabus', async (t) => {
  const { SyllabusStore } = require('../lib/syllabus');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-syllabus-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const text = 'Quiz 1 is due September 18.\nOffice hours: Tue 2–3 pm ✓';
  const body = { bodyText: 'The final exam is on December 14 at 9 am.', pages: [{ title: 'Late policy', text: 'Late work loses 10% per day.' }] };
  const file = { id: 7, name: 'schedule.txt', size: 30, updatedAt: '2026-08-01T00:00:00Z' };
  // The server gets a file as base64 and reads it from disk; here it arrives as bytes.
  const server = new SyllabusStore(dir);
  await server.save(course, { ...body, files: [{ ...file, data: Buffer.from(text).toString('base64') }] });
  const written = JSON.parse(fs.readFileSync(path.join(dir, '10.json'), 'utf8'));

  // The one-time import: the record goes into storage as it is.
  const storage = memoryStorage();
  await storage.cache.set('syllabus.10', written);
  const log = await new SyllabusLog(storage.cache).load();
  assert.deepEqual(log.summary(10), server.summary(10));
  assert.equal(log.version(10), written.hash);
  // Read again from Canvas, it is recognised as the syllabus already on file: same hash, nothing to log.
  assert.equal(await log.save(course, { ...body, files: [{ ...file, bytes: bytesOf(text) }] }), 'same');
  assert.equal(log.version(10), written.hash);
  assert.equal(log.records.get(10).firstReadAt, written.firstReadAt);
  // The page of text is the server's, except for its date line: the content's date, not the last check's.
  const lines = (s) => s.split('\n').filter((line) => !line.startsWith('Syllabus as logged'));
  assert.deepEqual(lines(log.text(10)), lines(server.text(10)));
});

test('the daily re-check leaves an unchanged syllabus, and the grade worked out from it, alone', async () => {
  const storage = memoryStorage();
  const time = clock();
  const log = await new SyllabusLog(storage.cache, { now: time.now }).load();
  const body = { bodyText: 'Homework is 40% of the grade and the final exam is 60%. '.repeat(10), pages: [], files: [] };
  await log.save(course, body);

  let asked = 0;
  const grades = new Grades({ file: 'x', load: () => null, save() {}, model: 'sonnet',
    ask: async () => { asked++; return { found: true, basis: 'percent', categories: [{ name: 'Homework', weight: 40, groups: ['Homework'] }, { name: 'Final exam', weight: 60, groups: ['Final'] }], scale: [] }; } });
  const entry = { c: { id: 10 }, groups: [{ id: 1, name: 'Homework' }, { id: 2, name: 'Final' }],
    as: [{ id: 1, name: 'Reading quiz', assignment_group_id: 1, points_possible: 10, submission: { score: 9, workflow_state: 'graded' } }] };
  assert.equal((await grades.read(10, 'BIO 101', entry, log.text(10), log.version(10))).percent, 90);

  // Every day for a week the syllabus is checked again and found the same.
  const text = log.text(10);
  for (let day = 1; day <= 7; day++) {
    time.forward(DAY + 1000);
    assert.deepEqual(log.wanted([10]), [{ courseId: 10, have: {} }]);
    assert.equal(await log.save(course, body), 'same');
    assert.equal(log.text(10), text, 'the text does not carry the day of the check');
    assert.equal(grades.view(10, entry, log.text(10), log.version(10)).state, 'ready');
    await grades.read(10, 'BIO 101', entry, log.text(10), log.version(10));
  }
  assert.equal(asked, 1, 'the scheme was read once, not once a day');
  // A real change is still a change.
  assert.equal(await log.save(course, { ...body, bodyText: body.bodyText + ' The final is now 50%.' }), 'changed');
  assert.equal(grades.view(10, entry, log.text(10), log.version(10)).state, 'stale');
});

test('from Canvas to the log: new classes are read, the rest re-checked daily, and the dashboard is told', async () => {
  const { collectSyllabus } = require('../extension-only/lib/canvas');
  const pdf = makePdf([['Quiz 1 is due September 18.']]);
  let pageBody = '<p>The final exam is on December 14 at 9 am.</p><a href="/courses/10/files/7/download">Schedule</a><a href="/courses/10/files/12">Old syllabus</a>';
  const routes = {
    '/api/v1/courses/10?include[]=syllabus_body': () => ({ syllabus_body: pageBody }),
    '/api/v1/courses/10/files/7': () => ({ display_name: 'schedule.pdf', size: pdf.length, updated_at: 'v1', url: `${CANVAS}/download/7` }),
    '/api/v1/courses/10/files/12': () => ({ display_name: 'Syllabus 2019.doc', size: 5, updated_at: 'v1', url: 'https://files.inscloudgate.net/12' }),
    [`${CANVAS}/download/7`]: () => new Response(pdf),
    'https://files.inscloudgate.net/12': () => new Response(Buffer.from('old Word bytes')),
    '/api/v1/courses/20?include[]=syllabus_body': () => ({ syllabus_body: '' }),
  };
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    calls.push(url.replace(CANVAS, ''));
    assert.equal(options.method, undefined, 'Canvas is only ever read with GET');
    const route = Object.keys(routes).find((r) => url === CANVAS + r || url === r);
    if (!route) return new Response('not found', { status: 404 });
    const answer = routes[route]();
    return answer instanceof Response ? answer : new Response(JSON.stringify(answer), { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    const storage = memoryStorage();
    const time = clock();
    const state = await new EaselState(storage, { now: time.now }).load();
    await state.setCanvas(CANVAS);
    await state.accept({ snapshot: [10, 20, 30].map((id) => ({ c: { id, name: `Class ${id}`, course_code: `C ${id}` }, groups: [], as: [] })) });
    const log = await new SyllabusLog(storage.cache, { now: time.now }).load();
    const deps = { collect: collectSyllabus, note: (events) => state.log(events) };
    const courses = () => state.data.courses;

    // The first sync: every class is new to the log.
    const first = await readSyllabi(CANVAS, courses(), log, deps);
    assert.deepEqual(first.map((e) => [e.type, e.courseId, e.message]), [
      ['syllabus-read', 10, 'Read the syllabus for C 10: 156 characters from Canvas syllabus page, file “schedule.pdf”.'],
      ['syllabus-problem', 10, 'C 10: could not read “Syllabus 2019.doc: An old Word file (.doc), which Easel cannot read. Open it in Canvas.”'],
      ['syllabus-read', 20, 'Looked for a syllabus for C 20: Canvas has none posted.'],
    ]);
    // The files came from Canvas and its file servers and were read here, in memory.
    assert.ok(calls.includes('/download/7') && calls.includes('https://files.inscloudgate.net/12'));
    assert.match(log.text(10), /===== File: schedule\.pdf =====\nQuiz 1 is due September 18\./);
    // The dashboard's log has them newest first, and the class card gets its lines from the syllabus.
    await state.load();
    assert.deepEqual(state.activity.map((a) => a.type), ['syllabus-read', 'syllabus-problem', 'syllabus-read']);
    const card = state.payload({ syllabus: (id) => log.summary(id) }).courses[0].syllabus;
    assert.deepEqual([card.highlights, card.sources], [['The final exam is on December 14 at 9 am.', 'Quiz 1 is due September 18.'], ['Canvas syllabus page', 'file “schedule.pdf”']]);
    assert.deepEqual((await storage.cache.keys()).sort(), ['raw', 'syllabus.10', 'syllabus.20']);

    // The next sync, minutes later: only the class Canvas would not open is tried again.
    calls.length = 0;
    time.forward(5 * 60000);
    assert.deepEqual(await readSyllabi(CANVAS, courses(), log, deps), []);
    assert.ok(calls.length > 0 && calls.every((url) => url.includes('/courses/30')), calls.join('\n'));

    // The next day: checked again. The page and the files' details are asked for, but neither file is
    // downloaded a second time: the PDF's text is held, and the Word file will not read better today.
    calls.length = 0;
    time.forward(DAY);
    const text = log.text(10);
    assert.deepEqual(await readSyllabi(CANVAS, courses(), log, deps), []);
    assert.ok(calls.includes('/api/v1/courses/10?include[]=syllabus_body') && calls.includes('/api/v1/courses/10/files/7'));
    assert.ok(!calls.some((url) => url.includes('download') || url.includes('inscloudgate')), calls.join('\n'));
    assert.equal(log.text(10), text);
    assert.equal(log.summary(10).problems.length, 1);
    await state.load();
    assert.equal(state.activity.length, 3, 'nothing to tell the dashboard');

    // The instructor edits the syllabus page: logged as changed, with what still cannot be read, as the server does.
    pageBody = pageBody.replace('December 14', 'December 15');
    time.forward(DAY);
    assert.deepEqual((await readSyllabi(CANVAS, courses(), log, deps)).map((e) => [e.type, e.message]), [
      ['syllabus-changed', 'The syllabus for C 10 changed in Canvas. Logged the new version (Canvas syllabus page, file “schedule.pdf”).'],
      ['syllabus-problem', 'C 10: could not read “Syllabus 2019.doc: An old Word file (.doc), which Easel cannot read. Open it in Canvas.”']]);
    await state.load();
    assert.deepEqual(state.activity.slice(0, 2).map((a) => a.type), ['syllabus-problem', 'syllabus-changed']);
    // Changed once: the day after, it is the same syllabus again.
    time.forward(DAY);
    assert.deepEqual(await readSyllabi(CANVAS, courses(), log, deps), []);
    // A second copy of the log, as after a restart, has it all.
    assert.match((await new SyllabusLog(storage.cache).load()).text(10), /December 15/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('what is logged about a syllabus is worded as the current Easel words it', () => {
  const info = (sources, problems = []) => ({ chars: 12345, sources, problems });
  const say = (outcome, i) => syllabusEvents(course, outcome, i).map((e) => `${e.type}: ${e.message}`);
  assert.deepEqual(say('new', info([])), ['syllabus-read: Looked for a syllabus for BIO 101: Canvas has none posted.']);
  assert.deepEqual(say('new', info(['Canvas syllabus page'], ['gone.pdf: Canvas would not open this file.'])), [
    'syllabus-read: Read the syllabus for BIO 101: 12,345 characters from Canvas syllabus page.',
    'syllabus-problem: BIO 101: could not read “gone.pdf: Canvas would not open this file.”']);
  assert.deepEqual(say('changed', info([])), ['syllabus-changed: The syllabus for BIO 101 changed in Canvas. Logged the new version (now empty).']);
  assert.deepEqual(say('same', info(['Canvas syllabus page'], ['still unreadable'])), []);
  assert.deepEqual(syllabusEvents(course, 'new', info([]))[0].courseId, 10);
});
