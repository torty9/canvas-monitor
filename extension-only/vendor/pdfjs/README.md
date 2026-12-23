# pdf.js

Mozilla's PDF reader, used by `extension-only/lib/pdf-text.mjs` to pull the text out of a
syllabus PDF. It is the one piece of someone else's code in Easel, and it is here as files
because the Chrome Web Store does not let an extension load code from the network.

- `pdf.mjs` and `pdf.worker.mjs` are copied unchanged from the npm package
  `pdfjs-dist`, at the version named in `version.json`. `LICENSE` is its license
  (Apache-2.0), which has to stay next to them.
- They are the readable files, not the minified ones (`.min.mjs`). On 2026-12-23 the
  Chrome Web Store rejected a package with the minified ones as "obfuscated code", although its
  rules allow minified code. Never put them back.
- They are the package's standard build (`build/`), not its "legacy" build. The legacy
  build brings stand-ins for browsers as old as Internet Explorer, and the lines the store
  quoted were from those: they put the words "script" and "javascript:" together from
  pieces. The standard build has none of that. The few newer functions it uses that Chrome
  120 to 146 may lack are added, where they are missing, by `extension-only/lib/pdf-needs.mjs`.
  When you move to another version, look at what the new one uses (`test/pdf.test.js` reads
  PDFs with all of these functions taken away first).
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
