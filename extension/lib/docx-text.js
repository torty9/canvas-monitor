// The text of a Word file (.docx) using only what a browser has built in, so a syllabus
// can be read without the macOS tools lib/syllabus.js shells out to today.
//
// A .docx is a ZIP archive whose body is word/document.xml. unzip.js next to this file
// opens it; no DOM is needed, so this also runs in the extension's background script.
// Not used by the server path yet: see docs/extension-only-plan.md.

(function (root) {
const { unzipEntry } = typeof module !== 'undefined' ? require('./unzip') : root;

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

const api = { docxText, wordXmlToText };
if (typeof module !== 'undefined') module.exports = { ...api, unzipEntry };
else Object.assign(root, api);
})(globalThis);
