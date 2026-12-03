// The text of one downloaded course file, whatever kind it is: the one reader Easel has, for
// course files and syllabus files alike.
//
//   .pdf            pdf.js (pdf-text.mjs)
//   .docx, .pptx    the readers next to this file, on the one unzip
//   .html, .htm     htmlToText, as for every Canvas page
//   .txt            read as UTF-8
//   .doc, .rtf      given up: nothing a browser has reads them
//
// Plain JavaScript with nothing from Node. Loaded after canvas.js, syllabus-text.js,
// unzip.js, docx-text.js and pptx-text.js.
(function (root) {
const { htmlToText } = typeof module !== 'undefined' ? require('./canvas') : root;
const { tidyText } = typeof module !== 'undefined' ? require('./syllabus-text') : root;
const { docxText } = typeof module !== 'undefined' ? require('./docx-text') : root;
const { pptxText } = typeof module !== 'undefined' ? require('./pptx-text') : root;
const { unzip } = typeof module !== 'undefined' ? require('./unzip') : root;

const GIVEN_UP = {
  doc: 'An old Word file (.doc), which Easel cannot read. Open it in Canvas.',
  rtf: 'A rich-text file (.rtf), which Easel cannot read. Open it in Canvas.',
};
const KNOWN = new Set(['pdf', 'docx', 'pptx', 'html', 'htm', 'txt', 'doc', 'rtf']);
// What a file is when its name in Canvas has lost its extension: the type Canvas states.
const BY_TYPE = {
  'application/pdf': 'pdf', 'text/plain': 'txt', 'text/html': 'html', 'application/msword': 'doc', 'application/rtf': 'rtf', 'text/rtf': 'rtf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
};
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

// The kind of a file by the extension of its name, or else by the type Canvas states for it.
const fileKind = (name, type) => {
  const ext = ((/\.([a-z0-9]+)$/i.exec(String(name || '')) || [])[1] || '').toLowerCase();
  if (KNOWN.has(ext)) return ext;
  return BY_TYPE[String(type || '').split(';')[0].trim().toLowerCase()] || ext;
};
// Why a file of this name is not even worth downloading, or null: nothing here reads its kind.
const fileGivenUp = (name, type) => GIVEN_UP[fileKind(name, type)] || null;
const decode = (bytes) => new TextDecoder().decode(bytes);

// What the first bytes say a file is, for one whose name and type do not.
function sniff(bytes) {
  const head = decode(bytes.subarray(0, 8));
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
  if (!KNOWN.has(kind)) kind = sniff(bytes) || kind;
  if (GIVEN_UP[kind]) return { text: null, error: GIVEN_UP[kind] };
  let text;
  try {
    if (kind === 'pdf') text = (await (await pdfReader())(bytes)).text;
    else if (kind === 'docx') text = await docxText(bytes);
    else if (kind === 'pptx') text = await pptxText(bytes);
    else if (kind === 'html' || kind === 'htm') text = htmlToText(decode(bytes.subarray(0, HTML_IN_MAX)));
    else if (kind === 'txt') text = decode(bytes.subarray(0, TEXT_IN_MAX));
    else return { text: null, error: 'Not a document type this can read.' };
  } catch (err) {
    if (/password/i.test((err && err.message) || '')) return { text: null, error: 'The PDF is protected by a password, so Easel cannot read it. Open it in Canvas.' };
    return { text: null, error: 'Could not read the text out of this file.' };
  }
  text = tidyText(String(text || '').slice(0, TEXT_IN_MAX));
  return text ? { text, error: null } : { text: null, error: 'No readable text in the file (it may be a scan).' };
}

const api = { fileText, fileKind, fileGivenUp };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
