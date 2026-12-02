// Small, uncompressed ZIP writer. Keeps original attachment bytes intact; no shell or dependencies.
// Bytes in and bytes out (Uint8Array), so it runs in a page of the extension as well as in
// Node. A page offers the result as a download through a Blob.
(function (root) {
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
// Text is written as UTF-8; bytes are taken as they are.
const bytesOf = (content) => (typeof content === 'string' ? new TextEncoder().encode(content)
  : ArrayBuffer.isView(content) ? new Uint8Array(content.buffer, content.byteOffset, content.byteLength) : new Uint8Array(content));

// files: Map(name -> text or bytes). Returns the archive as a Uint8Array.
function zip(files) {
  const local = [], central = [];
  let offset = 0;
  for (const [filename, content] of files) {
    if (filename.startsWith('/') || filename.split('/').includes('..')) throw new Error('Unsafe ZIP path');
    const name = bytesOf(filename), data = bytesOf(content);
    const header = new Uint8Array(30), h = new DataView(header.buffer);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true);
    h.setUint16(12, 33, true); // 1980-01-01
    h.setUint32(14, crc32(data), true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true);
    h.setUint16(26, name.length, true);
    local.push(header, name, data);
    const index = new Uint8Array(46), x = new DataView(index.buffer);
    x.setUint32(0, 0x02014b50, true); x.setUint16(4, 20, true);
    index.set(header.subarray(4, 30), 6); x.setUint32(42, offset, true);
    central.push(index, name);
    offset += header.length + name.length + data.length;
  }
  const directory = central.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22), e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.size, true); e.setUint16(10, files.size, true);
  e.setUint32(12, directory, true); e.setUint32(16, offset, true);
  const out = new Uint8Array(offset + directory + end.length);
  let at = 0;
  for (const part of [...local, ...central, end]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const api = { zip };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
