// The text of a PowerPoint file (.pptx): a ZIP archive with one XML file per slide.
// Nothing from Node, and therefore asynchronous: it resolves the text.
(function (root) {
const { unzip } = typeof module !== 'undefined' ? require('./unzip') : root;

const MAX_ENTRY = 30 * 1024 * 1024;
// The budget of one file, so that a small file cannot unpack to gigabytes: this many slides,
// this much unpacked in all, and no more text than is kept (400,000 characters).
const MAX_SLIDES = 500;
const MAX_TOTAL = 64 * 1024 * 1024;
const TEXT_MAX = 400000;

const xmlText = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n) => {
    const code = n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : Number(n);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  }).replace(/&amp;/g, '&');

// The words on each slide of a PowerPoint file, with the speaker notes and the text of its
// diagrams (SmartArt).
async function pptxText(bytes) {
  const entries = unzip(bytes);
  let unpacked = 0;
  let size = 0;
  // Each entry is charged to the budget; once it is spent, reading stops with what it has.
  const spent = () => unpacked >= MAX_TOTAL || size >= TEXT_MAX;
  const xmlOf = async (name) => {
    const left = MAX_TOTAL - unpacked;
    let data;
    try {
      data = await entries.get(name)(Math.min(MAX_ENTRY, left));
    } catch (err) {
      if (left < MAX_ENTRY) { unpacked = MAX_TOTAL; return ''; }
      throw err;
    }
    unpacked += data.length;
    return new TextDecoder().decode(data);
  };
  const numbered = (re) => [...entries.keys()].map((name) => ({ name, n: Number((re.exec(name) || [])[1]) })).filter((x) => x.n).sort((a, b) => a.n - b.n);
  // A paragraph is a line, and so is each part of it after a soft line break (Shift+Enter).
  const words = async (name) => {
    const xml = await xmlOf(name);
    const lines = [];
    for (const para of xml.split(/<\/a:p>/)) {
      let line = '';
      for (const m of para.matchAll(/<a:t(?:\s[^<>]*)?>([^<]*)<\/a:t>|<a:br\b/g)) line += m[1] != null ? xmlText(m[1]) : '\n';
      for (const l of line.split('\n')) if (l.trim()) lines.push(l.trim());
    }
    return lines;
  };
  // What belongs to a slide (its notes page, its diagrams) is recorded next to the slide, not in the file names.
  const partsOf = async (n) => {
    const rels = `ppt/slides/_rels/slide${n}.xml.rels`;
    const out = { notes: null, drawings: [], data: [] };
    if (!entries.has(rels)) return out;
    for (const m of (await xmlOf(rels)).matchAll(/Target="\.\.\/(notesSlides|diagrams)\/([A-Za-z0-9_]+\.xml)"/g)) {
      const name = `ppt/${m[1]}/${m[2]}`;
      if (!entries.has(name)) continue;
      if (m[1] === 'notesSlides') out.notes = out.notes || name;
      else if (/^drawing/.test(m[2])) out.drawings.push(name);
      else if (/^data/.test(m[2])) out.data.push(name);
    }
    return out;
  };
  const out = [];
  for (const slide of numbered(/^ppt\/slides\/slide(\d+)\.xml$/).slice(0, MAX_SLIDES)) {
    if (spent()) break;
    let lines = await words(slide.name);
    const parts = await partsOf(slide.n);
    // A diagram's text as drawn on the slide; from its data when no drawing was saved.
    for (const name of (parts.drawings.length ? parts.drawings : parts.data).slice(0, 4)) if (!spent()) lines = lines.concat(await words(name));
    // A notes page repeats the slide number as its own line; drop it.
    const said = parts.notes && !spent() ? (await words(parts.notes)).filter((l) => l !== String(slide.n)) : [];
    if (!lines.length && !said.length) continue;
    const block = [`--- Slide ${slide.n} ---`].concat(lines, said.length ? ['Notes:'].concat(said) : [], ['']).join('\n');
    out.push(block);
    size += block.length + 1;
  }
  return out.join('\n');
}

const api = { pptxText };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
