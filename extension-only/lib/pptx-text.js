// The text of a PowerPoint file (.pptx): a ZIP archive with one XML file per slide.
// The same reading as pptxText in lib/unzip.js of the current Easel, with nothing from Node,
// and therefore asynchronous: it resolves the text.
(function (root) {
const { unzip } = typeof module !== 'undefined' ? require('./unzip') : root;

const MAX_ENTRY = 30 * 1024 * 1024;

const xmlText = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n) => {
    const code = n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : Number(n);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  }).replace(/&amp;/g, '&');

// The words on each slide of a PowerPoint file, with the speaker notes.
async function pptxText(bytes) {
  const entries = unzip(bytes);
  const xmlOf = async (name) => new TextDecoder().decode(await entries.get(name)(MAX_ENTRY));
  const numbered = (re) => [...entries.keys()].map((name) => ({ name, n: Number((re.exec(name) || [])[1]) })).filter((x) => x.n).sort((a, b) => a.n - b.n);
  const words = async (name) => {
    const xml = await xmlOf(name);
    return xml.split(/<\/a:p>/).map((para) => [...para.matchAll(/<a:t(?:\s[^>]*)?>([^<]*)<\/a:t>/g)].map((m) => xmlText(m[1])).join('')).map((l) => l.trim()).filter(Boolean);
  };
  // Which notes page belongs to a slide is recorded next to the slide, not in the file names.
  const notesFor = async (n) => {
    const rels = `ppt/slides/_rels/slide${n}.xml.rels`;
    const m = entries.has(rels) && /Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/.exec(await xmlOf(rels));
    return m && entries.has(`ppt/notesSlides/${m[1]}`) ? `ppt/notesSlides/${m[1]}` : null;
  };
  const out = [];
  for (const slide of numbered(/^ppt\/slides\/slide(\d+)\.xml$/)) {
    const lines = await words(slide.name);
    const notes = await notesFor(slide.n);
    // A notes page repeats the slide number as its own line; drop it.
    const said = notes ? (await words(notes)).filter((l) => l !== String(slide.n)) : [];
    if (!lines.length && !said.length) continue;
    out.push(`--- Slide ${slide.n} ---`, ...lines, ...(said.length ? ['Notes:', ...said] : []), '');
  }
  return out.join('\n');
}

const api = { pptxText };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
