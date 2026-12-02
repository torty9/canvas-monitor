// The text of a Word file (.docx) using only what a browser has built in, so a syllabus
// can be read without the macOS tools lib/syllabus.js shells out to today.
//
// A .docx is a ZIP archive whose body is word/document.xml. DecompressionStream inflates
// it; no DOM is needed, so this also runs in the extension's background script.
// Not used by the server path yet: see docs/extension-only-plan.md.

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// One entry of a ZIP archive by name, as bytes; null when the archive has no such entry.
// Sizes are taken from the directory at the end, which is right even when the entry itself
// was written before its size was known.
async function unzipEntry(bytes, wanted, limit = 64 * 1024 * 1024) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a ZIP file');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  for (let i = 0; i < count && at + 46 <= bytes.length; i++) {
    if (view.getUint32(at, true) !== 0x02014b50) break;
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    if (name !== wanted) continue;
    // The archive says how large the entry becomes; refuse before inflating anything huge.
    if (size > limit || local + 30 > bytes.length) throw new Error('entry too large or out of range');
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + packed);
    if (method === 0) return data;
    if (method !== 8) throw new Error('unsupported ZIP compression');
    const out = await inflateRaw(data);
    if (out.length > limit) throw new Error('entry too large or out of range');
    return out;
  }
  return null;
}

const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = (text) => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
  if (e[0] !== '#') return XML_ENTITIES[e] ?? all;
  const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});

// Word's XML as plain text: a paragraph is a line, and a table row is one line with a tab
// between its cells, so "Exam 1" and its date stay together. Deleted text and field codes
// (the hidden half of a link or page number) are left out.
function wordXmlToText(xml) {
  let out = '';
  const parts = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr)\b[^>]*\/>|<\/w:(p|tc|tr)>/g;
  let m;
  while ((m = parts.exec(xml))) {
    if (m[1] != null) out += decodeXml(m[1]);
    else if (m[2]) out += m[2] === 'tab' ? '\t' : '\n';
    else if (m[3] === 'p') out += '\n';
    // A cell ends with its last paragraph's line break; the row's last cell ends the line.
    else if (m[3] === 'tc') out = out.replace(/\n$/, '') + '\t';
    else out = out.replace(/\t$/, '') + '\n';
  }
  return out;
}

async function docxText(bytes) {
  const body = await unzipEntry(bytes, 'word/document.xml');
  if (!body) throw new Error('not a Word document');
  return wordXmlToText(new TextDecoder().decode(body));
}

if (typeof module !== 'undefined') module.exports = { docxText, unzipEntry, wordXmlToText };
