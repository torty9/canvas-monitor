// The text of a PDF, read with pdf.js (extension/vendor/pdfjs), so a syllabus can be read
// on any computer and not only through the macOS tools lib/syllabus.js shells out to.
//
// An ES module, because pdf.js is one. It runs in an extension page, in the extension's
// background script once that is a module, and in Node for the tests.
// Not used by the server path yet: see docs/extension-only-plan.md.
import * as pdfjs from '../vendor/pdfjs/pdf.min.mjs';
import * as pdfWorker from '../vendor/pdfjs/pdf.worker.min.mjs';

// pdf.js normally starts a worker from a file it loads at run time. A background script
// may do neither, so it is handed its worker code here and runs it in place.
globalThis.pdfjsWorker = pdfWorker;

const MAX_PAGES = 400;

// bytes: the file as a Uint8Array. Resolves { text, pages }. The text has one line per
// line of the page and a blank line between pages. A scan has no text: text is ''.
// Rejects when the file is not a PDF, is damaged beyond reading, or needs a password.
export async function pdfText(bytes) {
  const task = pdfjs.getDocument({
    data: bytes.slice(), // pdf.js takes the buffer over; the caller keeps theirs
    // Nothing in the file is run or drawn: no script evaluation, no image decoders, no fonts.
    isEvalSupported: false,
    useWasm: false,
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  let doc;
  try {
    doc = await task.promise;
  } catch (err) {
    throw new Error(err && err.name === 'PasswordException' ? 'the PDF is protected by a password' : 'not a readable PDF');
  }
  try {
    const pages = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      let text = '';
      for (const item of content.items) text += (item.str || '') + (item.hasEOL ? '\n' : '');
      pages.push(text.trim());
      page.cleanup();
    }
    return { text: pages.filter(Boolean).join('\n\n'), pages: doc.numPages };
  } finally {
    await task.destroy();
  }
}
