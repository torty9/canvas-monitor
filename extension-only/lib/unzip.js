// Small ZIP reader for the text inside office files: a .docx and a .pptx are ZIP archives
// of XML. No shell or dependencies. Bytes in (Uint8Array), and the browser's own
// DecompressionStream to inflate, which Node has as well, so one reader serves the Word
// reader and the PowerPoint reader next to this file.
(function (root) {
const ZIP_MAX_ENTRY = 64 * 1024 * 1024;

// Inflates `data`, giving up as soon as more than `limit` bytes have come out.
async function inflateRaw(data, limit) {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      throw new Error('entry too large or out of range');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

// Returns Map(name -> read(limit)) for the entries of a ZIP held in memory; read() resolves
// the entry's bytes. Sizes are taken from the directory at the end, which is right even
// when the entry itself was written before its size was known.
function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = new Map();
  // The directory sits at the end, after an optional comment.
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('not a ZIP file');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const decoder = new TextDecoder();
  // Every entry has its own place in the file. Many names pointing at one packed block is how a
  // small file is made to unpack to gigabytes; nothing that writes office files does it.
  const places = new Set();
  for (let n = 0; n < count && at + 46 <= bytes.length; n++) {
    if (view.getUint32(at, true) !== 0x02014b50) break;
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    if (places.has(local)) throw new Error('ZIP entries overlap');
    places.add(local);
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    entries.set(name, async (limit = ZIP_MAX_ENTRY) => {
      // The archive says how large the entry becomes; refuse before inflating anything huge.
      if (size > limit || local + 30 > bytes.length) throw new Error('entry too large or out of range');
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + packed);
      if (method === 0) return data;
      if (method !== 8) throw new Error('unsupported ZIP compression');
      return inflateRaw(data, limit);
    });
  }
  return entries;
}

// One entry of a ZIP archive by name, as bytes; null when the archive has no such entry.
async function unzipEntry(bytes, wanted, limit) {
  const read = unzip(bytes).get(wanted);
  return read ? read(limit) : null;
}

const api = { unzip, unzipEntry };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
