// Small ZIP reader for the text inside office files (a .pptx is a ZIP of XML). No shell or dependencies.
const zlib = require('zlib');

const MAX_ENTRY = 30 * 1024 * 1024;

// Returns Map(name -> () => Buffer) for the entries of a ZIP held in memory.
function unzip(buffer) {
  const entries = new Map();
  // The directory sits at the end, after an optional comment.
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 65535); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('not a ZIP file');
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  for (let n = 0; n < count && at + 46 <= buffer.length; n++) {
    if (buffer.readUInt32LE(at) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(at + 10);
    const packed = buffer.readUInt32LE(at + 20);
    const size = buffer.readUInt32LE(at + 24);
    const nameLen = buffer.readUInt16LE(at + 28);
    const extraLen = buffer.readUInt16LE(at + 30);
    const commentLen = buffer.readUInt16LE(at + 32);
    const local = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLen);
    at += 46 + nameLen + extraLen + commentLen;
    entries.set(name, () => {
      if (size > MAX_ENTRY || local + 30 > buffer.length) throw new Error('entry too large');
      const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const data = buffer.subarray(start, start + packed);
      if (method === 0) return data;
      if (method === 8) return zlib.inflateRawSync(data, { maxOutputLength: MAX_ENTRY });
      throw new Error('unsupported compression');
    });
  }
  return entries;
}

const xmlText = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n) => {
    const code = n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : Number(n);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  }).replace(/&amp;/g, '&');

// The words on each slide of a PowerPoint file, with the speaker notes.
function pptxText(buffer) {
  const entries = unzip(buffer);
  const numbered = (re) => [...entries.keys()].map((name) => ({ name, n: Number((re.exec(name) || [])[1]) })).filter((x) => x.n).sort((a, b) => a.n - b.n);
  const words = (name) => {
    const xml = entries.get(name)().toString('utf8');
    return xml.split(/<\/a:p>/).map((para) => [...para.matchAll(/<a:t(?:\s[^>]*)?>([^<]*)<\/a:t>/g)].map((m) => xmlText(m[1])).join('')).map((l) => l.trim()).filter(Boolean);
  };
  // Which notes page belongs to a slide is recorded next to the slide, not in the file names.
  const notesFor = (n) => {
    const rels = entries.get(`ppt/slides/_rels/slide${n}.xml.rels`);
    const m = rels && /Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/.exec(rels().toString('utf8'));
    return m && entries.has(`ppt/notesSlides/${m[1]}`) ? `ppt/notesSlides/${m[1]}` : null;
  };
  const out = [];
  for (const slide of numbered(/^ppt\/slides\/slide(\d+)\.xml$/)) {
    const lines = words(slide.name);
    const notes = notesFor(slide.n);
    // A notes page repeats the slide number as its own line; drop it.
    const said = notes ? words(notes).filter((l) => l !== String(slide.n)) : [];
    if (!lines.length && !said.length) continue;
    out.push(`--- Slide ${slide.n} ---`, ...lines, ...(said.length ? ['Notes:', ...said] : []), '');
  }
  return out.join('\n');
}

module.exports = { unzip, pptxText };
