// Text and web pages in the character sets schools still have, Word's non-breaking hyphen, and
// Office files with a password (extension-only/lib/file-text.js, docx-text.js, canvas.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fileText } = require('../extension-only/lib/file-text');
const { wordXmlToText } = require('../extension-only/lib/docx-text');
const { collectSyllabus } = require('../extension-only/lib/canvas');
const { SyllabusLog } = require('../extension-only/lib/syllabus-store');
const { memoryStorage } = require('./support/memory');
const { BASE, fakeCanvas } = require('./support/fake-canvas');

const SAID = 'Résumé due Dec 4 – “quotes”';
// The one line in windows-1252: accents as in Latin-1, and Word's dash and quotation marks in the part Latin-1 leaves empty.
const cp1252 = (text) => Uint8Array.from(text, (ch) => ({ '–': 0x96, '“': 0x93, '”': 0x94, '’': 0x92, '€': 0x80 })[ch] || ch.charCodeAt(0));
const utf16 = (text, big) => Uint8Array.from([...(big ? [0xfe, 0xff] : [0xff, 0xfe]), ...[...text].flatMap((ch) => { const c = ch.charCodeAt(0); return big ? [c >> 8, c & 255] : [c & 255, c >> 8]; })]);
const utf8 = (text) => new TextEncoder().encode(text);
const read = async (name, bytes) => (await fileText(name, bytes)).text;

test('a text file is read in the character set it was saved in', async () => {
  assert.equal(await read('a.txt', utf8(SAID)), SAID);
  assert.equal(await read('a.txt', utf8('\ufeff' + SAID)), SAID);
  assert.equal(await read('a.txt', utf16(SAID, false)), SAID);
  assert.equal(await read('a.txt', utf16(SAID, true)), SAID);
  assert.equal(await read('a.txt', cp1252(SAID)), SAID);
});

test('a web page is read in the character set it names, and one that names none or the wrong one is read all the same', async () => {
  const page = (meta) => `<html><head>${meta}</head><body><p>${SAID}</p></body></html>`;
  assert.equal(await read('a.html', cp1252(page('<meta charset="windows-1252">'))), SAID);
  assert.equal(await read('a.html', cp1252(page('<META http-equiv=Content-Type content="text/html; charset=windows-1252">'))), SAID);
  assert.equal(await read('a.html', cp1252(page('<meta charset="utf-8">'))), SAID);
  assert.equal(await read('a.html', cp1252(page('<meta charset="no-such-set">'))), SAID);
  assert.equal(await read('a.html', cp1252(page(''))), SAID);
  // UTF-8 stays UTF-8, whatever the page says of itself.
  assert.equal(await read('a.html', utf8(page('<meta charset="iso-8859-1">'))), SAID);
  assert.equal(await read('a.htm', utf16(page('<meta charset="utf-16">'), false)), SAID);
  // Another set, named by the page: "Экзамен" in windows-1251.
  assert.equal(await read('a.html', Uint8Array.from([...utf8('<meta charset="windows-1251"><p>'), 0xdd, 0xea, 0xe7, 0xe0, 0xec, 0xe5, 0xed, ...utf8('</p>')])), 'Экзамен');
});

test('a UTF-8 file with a damaged character, or cut in the middle of one, keeps the rest of its characters', async () => {
  assert.equal(await read('a.txt', Uint8Array.from([...utf8(SAID), 0x20, 0xe9, 0x20, ...utf8('café')])), `${SAID} \ufffd café`);
  // 1,000,000 bytes are looked at: the last of them is the first half of an "é".
  const long = Uint8Array.from([...utf8('é\n'), ...new Uint8Array(999996).fill(97), ...utf8('éé')]);
  const text = await read('a.txt', long);
  assert.equal(text.startsWith('é\naaa'), true);
});

test('Word: a non-breaking hyphen is a hyphen, and an optional one still says nothing', () => {
  const run = (inner) => `<w:p><w:r>${inner}</w:r></w:p>`;
  assert.equal(wordXmlToText(run('<w:t>Exam: 10</w:t><w:noBreakHyphen/><w:t>12</w:t>')), 'Exam: 10-12\n');
  assert.equal(wordXmlToText(run('<w:t>Dec</w:t><w:noBreakHyphen /><w:t>4, 555</w:t><w:noBreakHyphen/><w:t>0142</w:t>')), 'Dec-4, 555-0142\n');
  assert.equal(wordXmlToText(run('<w:t>home</w:t><w:softHyphen/><w:t>work</w:t>')), 'homework\n');
  assert.equal(wordXmlToText(`<w:moveFrom>${run('<w:noBreakHyphen/>')}</w:moveFrom>${run('<w:t>a</w:t>')}`), 'a\n');
});

// The first bytes of the container that a document with a password is saved in, and every old .doc and .ppt.
const LOCKED = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, ...new Uint8Array(600)]);
const SENTENCE = 'The file is protected by a password or saved in an old Office format, so Easel can’t read it. Open it in Canvas.';

test('a Word or PowerPoint file with a password says so', async () => {
  for (const [name, type] of [['Essay prompt.docx'], ['Week 3.pptx'], ['Week 3', 'application/vnd.openxmlformats-officedocument.presentationml.presentation']]) {
    assert.deepEqual(await fileText(name, LOCKED, type), { text: null, error: SENTENCE }, name);
  }
  // A file that is only broken still says that, and one with an old name says what it is.
  assert.equal((await fileText('a.docx', utf8('not a zip'))).error, 'Couldn’t read the text out of this file.');
  assert.match((await fileText('a.doc', LOCKED)).error, /^An old Word file/);
});

test('a syllabus with a password: the same sentence, and it is not downloaded again until it changes', async () => {
  let body = LOCKED;
  const canvas = fakeCanvas([
    [/\/courses\/1\?include/, () => ({ body: { syllabus_body: '<a href="/courses/1/files/9">Syllabus</a>' } })],
    [/\/courses\/1\/files\/9$/, () => ({ body: { id: 9, display_name: 'Syllabus.docx', size: 608, updated_at: '2026-09-01T00:00:00Z', url: `${BASE}/files/9/dl` } })],
    [/^\/files\/9\/dl/, () => new Response(body, { headers: { 'Content-Type': 'application/octet-stream' } })],
  ]);
  try {
    let now = Date.parse('2026-12-01T10:00:00Z');
    const log = await new SyllabusLog(memoryStorage().cache, { now: () => now }).load();
    const look = async () => { const [want] = log.wanted([1]); if (want) await log.save({ id: 1, code: 'BIO 101', name: 'Bio' }, await collectSyllabus(BASE, want)); return Boolean(want); };
    await look();
    assert.deepEqual(log.summary(1).problems, [`Syllabus.docx: ${SENTENCE}`]);
    assert.equal(canvas.calls.filter((url) => /files\/9\/dl|download/.test(url)).length, 1);
    now += 11 * 60e3;
    assert.equal(await look(), false); // not among the downloads that are tried again soon
    now += 25 * 3600e3;
    assert.equal(await look(), true);
    assert.equal(canvas.calls.filter((url) => /files\/9\/dl|download/.test(url)).length, 1);
    // Something else in place of the file is still a download that failed.
    body = utf8('not the file at all');
    const [got] = (await collectSyllabus(BASE, { courseId: 1 })).files;
    assert.deepEqual([got.error, got.retry], ['Couldn’t download the file. Canvas sent something else in its place.', true]);
  } finally {
    canvas.restore();
  }
});
