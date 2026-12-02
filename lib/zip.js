// The ZIP writer lives in extension/lib/zip.js, where an extension page can load it too.
// It hands back plain bytes; the server and its tests work with a Buffer.
const { zip } = require('../extension/lib/zip');

module.exports = {
  zip(files) {
    const bytes = zip(files);
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  },
};
