// Writes the export Ask Easel answers from into a folder of plain files that Claude Code can
// read and search. The extension builds the export (its own chat-context.js says what is
// in it) and hands it to the helper as a Map of path -> text; this puts it on disk.
//
// The export holds grades and course text, so every folder is the owner's alone (0700) and
// every file too (0600), also ones written by an older helper that was less careful.
const fs = require('fs');
const path = require('path');

// A folder only this account can open, made if it is missing and tightened if it is not.
function privateDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if ((fs.statSync(dir).mode & 0o777) !== 0o700) fs.chmodSync(dir, 0o700);
}

const privateFile = (file) => {
  if ((fs.statSync(file).mode & 0o777) !== 0o600) fs.chmodSync(file, 0o600);
};

// Bring the folder in line with `files`: write what changed, remove what is gone.
function writeContext(dir, files) {
  privateDir(dir);
  const keep = new Set();
  for (const [rel, content] of files) {
    const file = path.join(dir, rel);
    keep.add(file);
    let old = null;
    try {
      old = fs.readFileSync(file, 'utf8');
    } catch {
      /* new file */
    }
    if (old === content) {
      privateFile(file);
      continue;
    }
    privateDir(path.dirname(file));
    fs.writeFileSync(file, content, { mode: 0o600 });
    privateFile(file); // a file that was already there keeps its old mode when written over
  }
  // Everything else in the folder is from an earlier export: remove it.
  const sweep = (folder) => {
    let entries = [];
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const file = path.join(folder, e.name);
      if (e.isDirectory()) {
        sweep(file);
        try {
          fs.rmdirSync(file); // only succeeds once it is empty
        } catch {
          privateDir(file); // still in use
        }
      } else if (e.isFile() && !keep.has(file)) fs.unlinkSync(file);
    }
  };
  sweep(dir);
}

module.exports = { writeContext, privateDir };
