// The export the chat assistant reads is laid out in extension/lib/chat-context.js, where an
// extension page can build it too. What needs the file system stays here: writing it into
// the folder the Claude CLI is started in (data/chat for the server, the helper's own folder
// for the extension).
const fs = require('fs');
const path = require('path');
const { buildContext } = require('../extension/lib/chat-context');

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

module.exports = { buildContext, writeContext };
