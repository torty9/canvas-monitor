// What the server and the launcher installer need to know about the Chrome extension in ./extension.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const EXTENSION_DIR = path.join(__dirname, '..', 'extension');

const manifest = () => JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, 'manifest.json'), 'utf8'));

// Chrome derives an extension's id from the public key in its manifest, so we
// can tell our own extension apart from every other caller.
function extensionId() {
  const hex = crypto.createHash('sha256').update(Buffer.from(manifest().key, 'base64')).digest('hex').slice(0, 32);
  return hex.replace(/./g, (ch) => String.fromCharCode(97 + parseInt(ch, 16)));
}

// Read from disk on every call: it is how a copy of the extension that Chrome
// loaded earlier finds out the files have been updated since.
function extensionVersion() {
  try {
    return manifest().version;
  } catch {
    return null;
  }
}

module.exports = { EXTENSION_DIR, extensionId, extensionVersion };
