# pdf.js

Mozilla's PDF reader, used by `extension-only/lib/pdf-text.mjs` to pull the text out of a
syllabus PDF. It is the one piece of someone else's code in Easel, and it is here as files
because the Chrome Web Store does not let an extension load code from the network.

- `pdf.min.mjs` and `pdf.worker.min.mjs` are copied unchanged from the npm package
  `pdfjs-dist`, at the version named in `version.json`. `LICENSE` is its license
  (Apache-2.0), which has to stay next to them.
- They are the package's "legacy" build (`legacy/build/`). The standard build uses a
  language feature that only Chrome 140 and later have and that Node does not have yet,
  so it could not be tested here and would lock out older browsers. The legacy build is
  the one Mozilla names for Node, and it runs the same in Chrome.
- Nothing else from the package is included. The parts left out (fonts, character maps,
  image decoders) are for drawing pages; Easel only reads text.
- Nothing is installed and nothing is built. The files are imported as they are.

`version.json` records the version, the checksum npm publishes for the package, and a
checksum of each file. The tests fail if a file here differs from what is recorded.

To check the files against the recorded checksums:

    node scripts/vendor-pdfjs.js --check

To fetch them again, or to move to another version (change `version` in `version.json`
first; the script prints the new checksums to record after you have looked at what
changed):

    node scripts/vendor-pdfjs.js
