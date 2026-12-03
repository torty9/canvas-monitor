// The text of one downloaded course file, whatever kind it is: the one reader for an Easel
// with no server, in place of the macOS tools lib/syllabus.js shells out to.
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

const GIVEN_UP = {
  doc: 'An old Word file (.doc), which Easel cannot read. Open it in Canvas.',
  rtf: 'A rich-text file (.rtf), which Easel cannot read. Open it in Canvas.',
};

// pdf.js is an ES module, so its reader cannot be listed with the plain scripts. A page, and
// Node, import it the first time a PDF turns up. A service worker may not import anything
// once it runs: there the module that starts it imports pdf-text.mjs up front and hands the
// reader over as globalThis.pdfText.
async function pdfReader() {
  if (typeof root.pdfText === 'function') return root.pdfText;
  return (await import('./pdf-text.mjs')).pdfText;
}

const fileKind = (name) => ((/\.([a-z0-9]+)$/i.exec(String(name || '')) || [])[1] || '').toLowerCase();
// Why a file of this name is not even worth downloading, or null: nothing here reads its kind.
const fileGivenUp = (name) => GIVEN_UP[fileKind(name)] || null;
const decode = (bytes) => new TextDecoder().decode(bytes);

// name: the file's name in Canvas. bytes: the file, as a Uint8Array.
// Resolves { text, error }: the text as Easel keeps it, or null and the reason, in the
// words the dashboard shows. Never rejects: a file that cannot be read is an answer too.
async function fileText(name, bytes) {
  const kind = fileKind(name);
  if (GIVEN_UP[kind]) return { text: null, error: GIVEN_UP[kind] };
  let text;
  try {
    if (kind === 'pdf') text = (await (await pdfReader())(bytes)).text;
    else if (kind === 'docx') text = await docxText(bytes);
    else if (kind === 'pptx') text = await pptxText(bytes);
    else if (kind === 'html' || kind === 'htm') text = htmlToText(decode(bytes));
    else if (kind === 'txt') text = decode(bytes);
    else return { text: null, error: 'Not a document type this can read.' };
  } catch {
    return { text: null, error: 'Could not read the text out of this file.' };
  }
  text = tidyText(text);
  return text ? { text, error: null } : { text: null, error: 'No readable text in the file (it may be a scan).' };
}

const api = { fileText, fileKind, fileGivenUp };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
