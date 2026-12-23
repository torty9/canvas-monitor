// The text of a Word file (.docx) using only what a browser has built in, for syllabus files
// and course files alike.
//
// A .docx is a ZIP archive whose body is word/document.xml, with its footnotes and endnotes
// beside it. unzip.js next to this file opens it; no DOM is needed, so this also runs in the
// extension's background script.

(function (root) {
const { unzip, unzipEntry } = typeof module !== 'undefined' ? require('./unzip') : root;

// How much is unpacked: the body, and a little more for the notes. A real syllabus or reading is
// far smaller; what is kept of any file is 400,000 characters.
const BODY_MAX = 24 * 1024 * 1024;
const NOTES_MAX = 4 * 1024 * 1024;
// Text is collected up to this, and then the reading stops.
const TEXT_MAX = 1000000;

const XML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decodeXml = (text) => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e) => {
  if (e[0] !== '#') return XML_ENTITIES[e] ?? all;
  const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
});

// Word's XML as plain text: a paragraph is a line, and a table row is one line with a tab
// between its cells, so "Exam 1" and its date stay together. Deleted text and field codes
// (the hidden half of a link or page number) are left out, and so are the second copy Word
// keeps of every text box (mc:Fallback) and the old place of text moved with changes tracked.
// A hyphen Word may not break a line at is an element of its own, and is written as a hyphen.
// A text box's own text goes on lines of its own.
// The text is gathered in parts and joined once: no pattern reaches past the next "<", so the
// time grows with the size of the file and no faster.
function wordXmlToText(xml) {
  const parts = [];
  let size = 0;
  let hidden = 0; // inside how many left-out blocks
  const add = (s) => { if (s) { parts.push(s); size += s.length; } };
  // A cell ends with its last paragraph's line break, which is dropped; so is a row's last tab.
  const drop = (ch) => {
    const last = parts[parts.length - 1];
    if (!last || !last.endsWith(ch)) return;
    size--;
    if (last.length === 1) parts.pop();
    else parts[parts.length - 1] = last.slice(0, -1);
  };
  const re = /<w:t(?:\s[^<>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr|noBreakHyphen)\b[^<>]*\/>|<\/w:(p|tc|tr)>|<(\/?)(mc:Fallback|w:moveFrom|w:txbxContent)\b([^<>]*)>/g;
  let m;
  while ((m = re.exec(xml)) && size < TEXT_MAX) {
    // A text box is lines of its own, not part of the sentence it sits in.
    if (m[5] === 'w:txbxContent') {
      if (!hidden) add(parts.length && !parts[parts.length - 1].endsWith('\n') ? '\n' : '');
      continue;
    }
    if (m[5]) {
      if (m[4]) hidden = Math.max(0, hidden - 1);
      else if (!m[6].endsWith('/')) hidden++;
      continue;
    }
    if (hidden) continue;
    if (m[1] != null) add(decodeXml(m[1]));
    else if (m[2]) add(m[2] === 'tab' ? '\t' : m[2] === 'noBreakHyphen' ? '-' : '\n');
    else if (m[3] === 'p') add('\n');
    else if (m[3] === 'tc') { drop('\n'); add('\t'); }
    else { drop('\t'); add('\n'); }
  }
  return parts.join('');
}

async function docxText(bytes) {
  const entries = unzip(bytes);
  if (!entries.has('word/document.xml')) throw new Error('not a Word document');
  const xml = async (name, limit) => new TextDecoder().decode(await entries.get(name)(limit));
  let text = wordXmlToText(await xml('word/document.xml', BODY_MAX));
  // Footnotes and endnotes, where a syllabus often keeps its exceptions, come after the body.
  for (const [name, label] of [['word/footnotes.xml', 'Footnotes:'], ['word/endnotes.xml', 'Endnotes:']]) {
    if (text.length >= TEXT_MAX || !entries.has(name)) continue;
    const notes = wordXmlToText(await xml(name, NOTES_MAX)).trim();
    if (notes) text += `\n${label}\n${notes}\n`;
  }
  return text;
}

const api = { docxText, wordXmlToText };
if (typeof module !== 'undefined') module.exports = { ...api, unzipEntry };
else Object.assign(root, api);
})(globalThis);
