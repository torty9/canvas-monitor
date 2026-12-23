// The text of one downloaded course file, whatever kind it is: the one reader Easel has, for
// course files and syllabus files alike.
//
//   .pdf            pdf.js (pdf-text.mjs)
//   .docx, .pptx    the readers next to this file, on the one unzip
//   .html, .htm     htmlToText, as for every Canvas page
//   .txt            as it was saved: UTF-8, UTF-16, or the older Windows set (textOf)
//   .doc, .rtf      given up: nothing a browser has reads them
//
// Plain JavaScript with nothing from Node. Loaded after canvas.js, syllabus-text.js,
// material-rules.js (which kinds of file there are), unzip.js, docx-text.js and pptx-text.js.
(function (root) {
const { htmlToText } = typeof module !== 'undefined' ? require('./canvas') : root;
const { tidyText } = typeof module !== 'undefined' ? require('./syllabus-text') : root;
const { MATERIAL_READABLE, fileKind } = typeof module !== 'undefined' ? require('./material-rules') : root;
const { docxText } = typeof module !== 'undefined' ? require('./docx-text') : root;
const { pptxText } = typeof module !== 'undefined' ? require('./pptx-text') : root;
const { unzip } = typeof module !== 'undefined' ? require('./unzip') : root;

const GIVEN_UP = {
  doc: 'An old Word file (.doc), which Easel can’t read. Open it in Canvas.',
  rtf: 'A rich-text file (.rtf), which Easel can’t read. Open it in Canvas.',
};
// Office puts a document with a password into the container its old formats used, whatever the
// file is called, so the first bytes cannot tell the two apart. The sentence is true of both.
const LOCKED_OR_OLD = 'The file is protected by a password or saved in an old Office format, so Easel can’t read it. Open it in Canvas.';
const oldContainer = (bytes) => bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
// Text handed to the clean-up patterns is cut first: far more than is ever kept (400,000
// characters), so a file of nothing but blanks cannot hold the background script up.
const TEXT_IN_MAX = 1000000;
const HTML_IN_MAX = 4000000;

// pdf.js is an ES module, so its reader cannot be listed with the plain scripts. A page, and
// Node, import it the first time a PDF turns up. A service worker may not import anything
// once it runs: there the module that starts it imports pdf-text.mjs up front and hands the
// reader over as globalThis.pdfText.
async function pdfReader() {
  if (typeof root.pdfText === 'function') return root.pdfText;
  return (await import('./pdf-text.mjs')).pdfText;
}

// Why a file of this name is not even worth downloading, or null: nothing here reads its kind.
const fileGivenUp = (name, type) => GIVEN_UP[fileKind(name, type)] || null;

// The bytes of a text or web page as text. Few files say how they were saved, so in turn:
//   a mark at the start: UTF-16, which is Windows Notepad's "Unicode", or UTF-8
//   UTF-8, if every byte of it is right; no other set passes for it by accident
//   the character set a web page names in its own markup
//   windows-1252, which older Notepads and Word's "Save as web page" wrote
// A file that is UTF-8 but for a few damaged characters stays UTF-8. `bytes` may have been cut in
// the middle of a character: what is left of that one is dropped, not held against the rest.
function textOf(bytes, page = false) {
  const as = (label, fatal) => new TextDecoder(label, { fatal }).decode(bytes, { stream: true });
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return as('utf-16le');
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return as('utf-16be');
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return as('utf-8');
  try {
    return as('utf-8', true);
  } catch { /* not UTF-8, or not all of it */ }
  const named = page && /<meta\b[^<>]*?\bcharset\s*=\s*["']?\s*([\w.:-]+)/i.exec(new TextDecoder('windows-1252').decode(bytes.subarray(0, 4096)));
  if (named && !/^utf-?(8|16)/i.test(named[1])) {
    try {
      return as(named[1]);
    } catch { /* a set no browser knows */ }
  }
  const text = as('utf-8');
  const damaged = text.split('\ufffd').length - 1;
  const whole = (text.match(/[^\x00-\x7f\ufffd]/g) || []).length;
  return whole > damaged ? text : as('windows-1252');
}

// What the first bytes say a file is, for one whose name and type do not.
function sniff(bytes) {
  const head = String.fromCharCode(...bytes.subarray(0, 8));
  if (head.startsWith('%PDF-')) return 'pdf';
  if (head.startsWith('PK\u0003\u0004')) {
    try {
      const names = unzip(bytes);
      if (names.has('word/document.xml')) return 'docx';
      if (names.has('ppt/presentation.xml') || [...names.keys()].some((n) => n.startsWith('ppt/slides/'))) return 'pptx';
    } catch { /* not a ZIP after all */ }
  }
  return '';
}

// name: the file's name in Canvas. bytes: the file, as a Uint8Array. type: the type Canvas
// states for it, if known. Resolves { text, error }: the text as Easel keeps it, or null and
// the reason, in the words the dashboard shows. Never rejects: a file that cannot be read is
// an answer too.
async function fileText(name, bytes, type) {
  let kind = fileKind(name, type);
  if (!MATERIAL_READABLE.has(kind)) kind = sniff(bytes) || kind;
  if (GIVEN_UP[kind]) return { text: null, error: GIVEN_UP[kind] };
  let text;
  try {
    if ((kind === 'docx' || kind === 'pptx') && oldContainer(bytes)) return { text: null, error: LOCKED_OR_OLD };
    if (kind === 'pdf') text = (await (await pdfReader())(bytes)).text;
    else if (kind === 'docx') text = await docxText(bytes);
    else if (kind === 'pptx') text = await pptxText(bytes);
    else if (kind === 'html' || kind === 'htm') text = htmlToText(textOf(bytes.subarray(0, HTML_IN_MAX), true));
    else if (kind === 'txt') text = textOf(bytes.subarray(0, TEXT_IN_MAX));
    else return { text: null, error: 'Not a document type Easel can read.' };
  } catch (err) {
    if (/password/i.test((err && err.message) || '')) return { text: null, error: 'The PDF is protected by a password, so Easel can’t read it. Open it in Canvas.' };
    return { text: null, error: 'Couldn’t read the text out of this file.' };
  }
  text = tidyText(String(text || '').slice(0, TEXT_IN_MAX));
  return text ? { text, error: null } : { text: null, error: 'No readable text in the file. It may be a scan.' };
}

const api = { fileText, fileGivenUp };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
