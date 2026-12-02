// Small, uncompressed ZIP writer. Keeps original attachment bytes intact; no shell or dependencies.
const { crc32 } = require('zlib');

function zip(files) {
  const local = [], central = [];
  let offset = 0;
  for (const [filename, content] of files) {
    if (filename.startsWith('/') || filename.split('/').includes('..')) throw new Error('Unsafe ZIP path');
    const name = Buffer.from(filename), data = Buffer.isBuffer(content) ? content : Buffer.from(content);
    const crc = crc32(data);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(0x800, 6);
    header.writeUInt16LE(33, 12); // 1980-01-01
    header.writeUInt32LE(crc, 14); header.writeUInt32LE(data.length, 18); header.writeUInt32LE(data.length, 22);
    header.writeUInt16LE(name.length, 26);
    local.push(header, name, data);
    const index = Buffer.alloc(46);
    index.writeUInt32LE(0x02014b50, 0); index.writeUInt16LE(20, 4);
    header.copy(index, 6, 4, 30); index.writeUInt32LE(offset, 42);
    central.push(index, name);
    offset += header.length + name.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.size, 8); end.writeUInt16LE(files.size, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}
module.exports = { zip };
