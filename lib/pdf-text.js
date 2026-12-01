// Run with: osascript -l JavaScript pdf-text.js <file.pdf>
// Prints the text of a PDF using macOS's own PDFKit, so no extra software is needed.
ObjC.import('Quartz');

function run(argv) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));
  if (doc.isNil()) throw new Error('not a readable PDF');
  return ObjC.unwrap(doc.string) || '';
}
