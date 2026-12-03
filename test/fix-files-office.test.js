// The Word and PowerPoint readers on files as Word and PowerPoint write them, and on files made
// to hold the background script up (extension-only/lib/docx-text.js, pptx-text.js, unzip.js,
// file-text.js, material-rules.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { zip } = require('../extension-only/lib/zip');
const { unzip } = require('../extension-only/lib/unzip');
const { docxText, wordXmlToText } = require('../extension-only/lib/docx-text');
const { pptxText } = require('../extension-only/lib/pptx-text');
const { fileText } = require('../extension-only/lib/file-text');
const { materialSkipReason } = require('../extension-only/lib/material-rules');

const files = (entries) => zip(new Map(entries));
const timed = async (fn) => { const t = Date.now(); const out = await fn(); return { out, ms: Date.now() - t }; };

// A deflated ZIP, as Office writes one; `shared` points every entry at the first one's data.
function deflated(entries, { shared = false } = {}) {
  const local = [], central = [];
  let offset = 0;
  for (const [i, [filename, raw]] of entries.entries()) {
    const name = Buffer.from(filename), data = typeof raw === 'string' ? zlib.deflateRawSync(Buffer.from(raw)) : raw.packed;
    const size = typeof raw === 'string' ? Buffer.byteLength(raw) : raw.size;
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(8, 8);
    header.writeUInt32LE(data.length, 18); header.writeUInt32LE(size, 22); header.writeUInt16LE(name.length, 26);
    const index = Buffer.alloc(46);
    index.writeUInt32LE(0x02014b50, 0); header.copy(index, 6, 4, 30); index.writeUInt32LE(shared ? 0 : offset, 42);
    central.push(index, name);
    if (!shared || i === 0) { local.push(header, name, data); offset += header.length + name.length + data.length; }
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...local, directory, end]));
}

// ----- PowerPoint -----

test('PowerPoint: a soft line break is a line break, and SmartArt text is read through the slide\'s relations', async () => {
  const deck = files([
    ['ppt/slides/slide1.xml', '<p:sld><a:p><a:r><a:t>Exam 2</a:t></a:r><a:br><a:rPr lang="en-US"/></a:br><a:r><a:t>Review topics</a:t></a:r></a:p></p:sld>'],
    ['ppt/slides/_rels/slide1.xml.rels', '<Relationships><Relationship Id="rId2" Target="../diagrams/data1.xml"/><Relationship Id="rId3" Target="../diagrams/drawing1.xml"/><Relationship Id="rId4" Target="../notesSlides/notesSlide1.xml"/></Relationships>'],
    ['ppt/diagrams/data1.xml', '<dgm:dataModel><a:p><a:r><a:t>Chapter 4</a:t></a:r></a:p></dgm:dataModel>'],
    ['ppt/diagrams/drawing1.xml', '<dsp:drawing><a:p><a:r><a:t>Chapter 4</a:t></a:r></a:p><a:p><a:r><a:t>Chapter 5</a:t></a:r></a:p></dsp:drawing>'],
    ['ppt/notesSlides/notesSlide1.xml', '<a:p><a:t>Bring a calculator</a:t></a:p>'],
    ['ppt/slides/slide2.xml', '<a:p><a:t>Only a diagram</a:t></a:p>'],
    ['ppt/slides/_rels/slide2.xml.rels', '<Relationship Target="../diagrams/data2.xml"/>'],
    ['ppt/diagrams/data2.xml', '<a:p><a:t>From the data</a:t></a:p>'],
  ]);
  assert.equal(await pptxText(deck),
    '--- Slide 1 ---\nExam 2\nReview topics\nChapter 4\nChapter 5\nNotes:\nBring a calculator\n\n--- Slide 2 ---\nOnly a diagram\nFrom the data\n');
});

test('PowerPoint: an archive whose entries share one packed block is refused at once', async () => {
  const slide = { packed: zlib.deflateRawSync(Buffer.from('<a:p><a:t>' + 'A'.repeat(29 * 1048576) + '</a:t></a:p>')), size: 29 * 1048576 + 22 };
  const bomb = deflated(Array.from({ length: 60 }, (_, i) => [`ppt/slides/slide${i + 1}.xml`, slide]), { shared: true });
  assert.ok(bomb.length < 40000);
  const { out, ms } = await timed(() => fileText('deck.pptx', bomb));
  assert.deepEqual(out, { text: null, error: 'Could not read the text out of this file.' });
  assert.ok(ms < 2000, `${ms} ms`);
  assert.throws(() => unzip(bomb), /overlap/);
});

test('PowerPoint: a file has one budget, for slides, for bytes unpacked and for text', async () => {
  // Many slides that each unpack to 29 MB, each in its own place: reading stops when 64 MB are spent.
  const filler = '<p:x/>'.repeat(Math.floor(29 * 1048576 / 6));
  const big = { packed: zlib.deflateRawSync(Buffer.from('<a:p><a:t>Slide</a:t></a:p>' + filler)), size: 27 + filler.length };
  const heavy = deflated(Array.from({ length: 60 }, (_, i) => [`ppt/slides/slide${i + 1}.xml`, big]));
  const { out, ms } = await timed(() => pptxText(heavy));
  assert.equal((out.match(/--- Slide/g) || []).length, 2);
  assert.ok(ms < 10000, `${ms} ms`);
  // More slides than any deck has: the first 500 are read.
  const many = files(Array.from({ length: 600 }, (_, i) => [`ppt/slides/slide${i + 1}.xml`, `<a:p><a:t>Slide ${i + 1}</a:t></a:p>`]));
  const text = await pptxText(many);
  assert.deepEqual([(text.match(/--- Slide/g) || []).length, text.includes('Slide 500\n'), text.includes('Slide 501\n')], [500, true, false]);
  // Reading stops once more text than is kept has come together.
  const wordy = files(Array.from({ length: 20 }, (_, i) => [`ppt/slides/slide${i + 1}.xml`, `<a:p><a:t>${'word '.repeat(30000)}</a:t></a:p>`]));
  assert.equal(((await pptxText(wordy)).match(/--- Slide/g) || []).length, 3);
});

// ----- Word -----

const doc = (body) => `<w:document><w:body>${body}</w:body></w:document>`;
const para = (t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;

test('Word: a text box once, a tracked move once, and the footnotes and endnotes after the body', async () => {
  const box = (t) => `<w:txbxContent>${para(t)}</w:txbxContent>`;
  const body = doc(`<w:p><w:r><w:t>Before</w:t></w:r><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wps:txbx>${box('Final exam: Dec 12')}</wps:txbx></w:drawing></mc:Choice>`
    + `<mc:Fallback><w:pict><v:textbox>${box('Final exam: Dec 12')}</v:textbox></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>`
    + `<w:moveFromRangeStart w:id="1"/><w:moveFrom w:id="2">${para('Quiz 3 is on Oct 4')}</w:moveFrom><w:moveFromRangeEnd w:id="1"/>`
    + `<w:moveTo w:id="3">${para('Quiz 3 is on Oct 4')}</w:moveTo>${para('Late work loses 10%')}`);
  const word = files([
    ['word/document.xml', body],
    ['word/footnotes.xml', `<w:footnotes><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:id="1">${para('Except with a doctor’s note.')}</w:footnote></w:footnotes>`],
    ['word/endnotes.xml', `<w:endnotes><w:endnote w:id="1">${para('See the handbook.')}</w:endnote></w:endnotes>`],
  ]);
  const text = await docxText(word);
  assert.equal((text.match(/Final exam: Dec 12/g) || []).length, 1);
  assert.equal((text.match(/Quiz 3 is on Oct 4/g) || []).length, 1);
  assert.match(text, /Late work loses 10%\n\nFootnotes:\nExcept with a doctor’s note\.\n\nEndnotes:\nSee the handbook\.\n$/);
});

test('Word: a table is read in time that grows with its size, not with its square', async () => {
  // 6 KB that unpacks to 4 MB of cell ends: 16 seconds before.
  const cells = deflated([['word/document.xml', '</w:tc>'.repeat(Math.floor(4 * 1048576 / 7))]]);
  assert.ok(cells.length < 10000);
  const { ms } = await timed(() => fileText('syllabus.docx', cells));
  assert.ok(ms < 2000, `${ms} ms`);
  // The rule for a table stays: a cell's last line break becomes a tab, and a row ends its line.
  assert.equal(wordXmlToText(`<w:tr><w:tc>${para('Exam 1')}</w:tc><w:tc>${para('Sept 18')}</w:tc></w:tr>`), 'Exam 1\tSept 18\n');
  // Tags that never close are passed over once.
  for (const xml of ['<w:t '.repeat(200000), '<w:tab '.repeat(200000) + '/>', '<mc:Fallback '.repeat(200000) + '>']) {
    const t = Date.now();
    wordXmlToText(xml);
    assert.ok(Date.now() - t < 1000, `${Date.now() - t} ms`);
  }
});

test('Word: the body may not unpack to more than a real document needs', async () => {
  const huge = deflated([['word/document.xml', para('x'.repeat(25 * 1048576))]]);
  assert.deepEqual(await fileText('a.docx', huge), { text: null, error: 'Could not read the text out of this file.' });
});

// ----- what a file is, when its name does not say -----

test('a file whose Canvas name has no extension is judged by the type Canvas states and by its first bytes', async () => {
  const word = files([['word/document.xml', doc(para('Week 5: cell division'))]]);
  assert.deepEqual(await fileText('Week 5 slides', word), { text: 'Week 5: cell division', error: null });
  assert.deepEqual(await fileText('Week 5 notes', new TextEncoder().encode('Read chapter 5.'), 'text/plain'), { text: 'Read chapter 5.', error: null });
  assert.deepEqual(await fileText('Old handout', new Uint8Array([1, 2]), 'application/msword'), { text: null, error: 'An old Word file (.doc), which Easel cannot read. Open it in Canvas.' });
  // Worth downloading: by the stated type, or with no type that says otherwise; a recording is not.
  assert.equal(materialSkipReason({ name: 'Week 5 slides', type: 'application/pdf', size: 10 }), null);
  assert.equal(materialSkipReason({ name: 'Week 5 slides', type: null, size: 10 }), null);
  assert.equal(materialSkipReason({ name: 'Lecture', type: 'video/mp4', size: 10 }), 'A recording, not a document.');
  assert.equal(materialSkipReason({ name: 'Data', type: 'application/zip', size: 10 }), 'Not a document type Easel can read.');
});

test('a PDF that needs a password says so', async () => {
  globalThis.pdfText = async () => { throw new Error('the PDF is protected by a password'); };
  try {
    assert.deepEqual(await fileText('reading.pdf', new TextEncoder().encode('%PDF-1.7')), { text: null, error: 'The PDF is protected by a password, so Easel cannot read it. Open it in Canvas.' });
  } finally {
    delete globalThis.pdfText;
  }
});

test('a plain text file of nothing but blanks is cut before it is cleaned up', async () => {
  const { out, ms } = await timed(() => fileText('notes.txt', new TextEncoder().encode('a' + ' '.repeat(5e6) + 'b')));
  assert.deepEqual(out, { text: 'a', error: null });
  assert.ok(ms < 2000, `${ms} ms`);
});
