// The Word reader an extension would use in place of macOS's textutil (see docs/extension-only-plan.md).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { docxText, unzipEntry, wordXmlToText } = require('../extension-only/lib/docx-text');
const { zip } = require('../extension-only/lib/zip');

// A ZIP the way Word writes one: deflated entries. (lib/zip.js only stores.)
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

const p = (...runs) => `<w:p><w:pPr><w:jc w:val="left"/></w:pPr>${runs.join('')}</w:p>`;
const r = (text) => `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
const document = `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>
${p(r('Syllabus: BIO 110C '), r('Fall 2026'))}
${p(r('Homework &amp; quizzes are 40% &#8212; exams &lt;60%&gt;'))}
${p(r('Late work'), '<w:r><w:tab/></w:r>', r('10% off per day'), '<w:r><w:br/></w:r>', r('No exceptions.'))}
<w:tbl><w:tr><w:tc>${p(r('Exam 1'))}</w:tc><w:tc>${p(r('Sept 18'))}</w:tc></w:tr></w:tbl>
${p('<w:r><w:instrText> PAGE </w:instrText></w:r>', '<w:del><w:r><w:delText>struck out</w:delText></w:r></w:del>', r('kept'))}
<w:sectPr/></w:body></w:document>`;

test('Word file: a paragraph is a line, a table row is a line with tabs, hidden text stays out', async () => {
  const text = await docxText(deflatedZip([['[Content_Types].xml', '<Types/>'], ['word/document.xml', document], ['word/styles.xml', '<w:styles/>']]));
  assert.deepEqual(text.split('\n').map((line) => line.trimEnd()).filter(Boolean), [
    'Syllabus: BIO 110C Fall 2026',
    'Homework & quizzes are 40% — exams <60%>',
    'Late work\t10% off per day',
    'No exceptions.',
    'Exam 1\tSept 18',
    'kept',
  ]);
  // The same text when the archive stores its entries instead of deflating them.
  assert.equal(await docxText(new Uint8Array(zip(new Map([['word/document.xml', document]])))), text);
});

test('Word file: anything else is refused, not guessed at', async () => {
  await assert.rejects(docxText(new Uint8Array(Buffer.from('%PDF-1.7 not a zip at all, just some bytes'))), /not a ZIP file/);
  await assert.rejects(docxText(deflatedZip([['xl/workbook.xml', '<workbook/>']])), /not a Word document/);
  assert.equal(await unzipEntry(deflatedZip([['a.txt', 'hello']]), 'b.txt'), null);
  // An entry that claims to unpack to more than the limit is not inflated.
  await assert.rejects(unzipEntry(deflatedZip([['a.txt', 'x'.repeat(5000)]]), 'a.txt', 1000), /too large/);
  assert.equal(wordXmlToText('<w:p><w:r><w:t>&#0;&bogus;&#x41;</w:t></w:r></w:p>'), '&bogus;A\n');
});
