// Writes the export Ask Easel answers from into a folder of plain files that Claude Code can
// read and search. The extension builds the export (its own chat-context.js says what is
// in it) and hands it to the helper as a Map of path -> text; this puts it on disk.
const fs = require('fs');
const path = require('path');

// Bring the folder in line with `files`: write what changed, remove what is gone.
function writeContext(dir, files) {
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
    if (old === content) continue;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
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
          /* still in use */
        }
      } else if (e.isFile() && !keep.has(file)) fs.unlinkSync(file);
    }
  };
  sweep(dir);
}

module.exports = { writeContext };
