// Reading a PDF syllabus with pdf.js instead of macOS's PDFKit.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const vendor = require('../scripts/vendor-pdfjs');

// A small PDF written by hand: each page is a list of lines, set in Helvetica.
function makePdf(pages) {
  const objects = [];
  const add = (body) => objects.push(body) && objects.length;
  const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const pagesId = objects.length + 1 + pages.length * 2; // the page tree comes after every page and its text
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

// On loading in Node, pdf.js notes that it cannot draw here. Easel only reads text, so the notes are not passed on.
async function load() {
  const { log, warn } = console;
  console.log = console.warn = () => {};
  try {
    return await import('../extension-only/lib/pdf-text.mjs');
  } finally {
    Object.assign(console, { log, warn });
  }
}

test('the pdf.js files in the repo are exactly the ones Mozilla published', () => {
  assert.deepEqual(vendor.check(), []);
  assert.match(vendor.recorded.version, /^\d+\.\d+\.\d+$/);
  // Only what reading text needs is checked in: two script files and the license.
  assert.deepEqual(fs.readdirSync(path.join(__dirname, '..', 'extension-only', 'vendor', 'pdfjs')).sort(), ['LICENSE', 'README.md', 'pdf.mjs', 'pdf.worker.mjs', 'version.json']);
});

test('PDF: read as well where Chrome is too old for what pdf.js uses (lib/pdf-needs.mjs)', () => {
  const bytes = makePdf([['Exam 1: September 18, 2:00 pm'], ['Late work loses 10% per day.']]);
  // In a process of its own, with everything taken away that Chrome 120 does not have.
  const script = `
    for (const [owner, names] of [
      [Promise, ['try']], [URL, ['parse']], [Math, ['sumPrecise']],
      [Map.prototype, ['getOrInsert', 'getOrInsertComputed']], [WeakMap.prototype, ['getOrInsert', 'getOrInsertComputed']],
      [Uint8Array, ['fromBase64', 'fromHex']], [Uint8Array.prototype, ['toHex', 'toBase64', 'setFromHex', 'setFromBase64']],
      [Set.prototype, ['union', 'intersection', 'difference', 'symmetricDifference', 'isSubsetOf', 'isSupersetOf', 'isDisjointFrom']],
      [Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]())), ['map', 'filter', 'take', 'drop', 'flatMap', 'reduce', 'toArray', 'forEach', 'some', 'every', 'find', 'join']],
      [globalThis, ['Iterator', 'Float16Array']],
    ]) for (const name of names) delete owner[name];
    console.log = console.warn = () => {};
    const { pdfText } = await import(${JSON.stringify(require('node:url').pathToFileURL(path.join(__dirname, '..', 'extension-only', 'lib', 'pdf-text.mjs')).href)});
    const out = await pdfText(new Uint8Array(Buffer.from('${Buffer.from(bytes).toString('base64')}', 'base64')));
    process.stdout.write(JSON.stringify(out));
    process.exit(0);`;
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' })),
    { text: 'Exam 1: September 18, 2:00 pm\n\nLate work loses 10% per day.', pages: 2 });
});

test('PDF: every line of every page, in order', async () => {
  const { pdfText } = await load();
  const bytes = makePdf([
    ['BIO 110C Syllabus, Fall 2026', 'Homework is 40% of the grade (lowest dropped).', 'Exam 1: September 18, 2:00 pm'],
    ['Late work loses 10% per day.'],
  ]);
  const before = Buffer.from(bytes).toString('latin1');
  const out = await pdfText(bytes);
  assert.equal(out.pages, 2);
  assert.equal(out.text, 'BIO 110C Syllabus, Fall 2026\nHomework is 40% of the grade (lowest dropped).\nExam 1: September 18, 2:00 pm\n\nLate work loses 10% per day.');
  // The caller's bytes are still theirs afterwards (Easel checks their size and version).
  assert.equal(Buffer.from(bytes).toString('latin1'), before);
});

test('PDF: a scan has no text, and what is not a PDF is refused', async () => {
  const { pdfText } = await load();
  assert.deepEqual(await pdfText(makePdf([[]])), { text: '', pages: 1 });
  await assert.rejects(pdfText(new Uint8Array(Buffer.from('PK\u0003\u0004 this is a Word file, not a PDF'))), /not a readable PDF/);
  await assert.rejects(pdfText(new Uint8Array(0)), /not a readable PDF/);
});
