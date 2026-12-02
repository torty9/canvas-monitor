// The rules for a class's course materials (modules, pages, files, announcements) that need
// nothing but the data: which files are worth reading and in what order, what is kept of
// the outline the Canvas reader delivers, and the numbers the dashboard shows.
//
// The extension-only Easel's own copy of these rules from lib/materials.js in the current
// Easel, which is left as it is. Plain JavaScript with nothing from Node. Where the outline
// and the text of each file are kept is a store's business; that store is not built here yet.
(function (root) {
const { tidyText } = typeof module !== 'undefined' ? require('./syllabus-text') : root;

const MATERIAL_MAX_BYTES = 25 * 1024 * 1024;
const MATERIAL_READABLE = new Set(['pdf', 'docx', 'doc', 'rtf', 'txt', 'html', 'htm', 'pptx']);
// Read these first: they are what a student asks about.
const PRIORITY = /study|review|guide|exam|final|midterm|prompt|rubric|tips|instruction|practice|essay|project|syllabus/i;

const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const fileId = (v) => (/^\d{1,20}$/.test(String(v)) ? String(v) : null);
const isoOrNull = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
const extOf = (name) => ((/\.([a-z0-9]+)$/i.exec(name) || [])[1] || '').toLowerCase();
// Canvas addresses are kept only when they are web addresses.
const web = (v) => (typeof v === 'string' && /^https?:\/\//i.test(v) ? v.slice(0, 500) : null);

// Why a file is not worth downloading, or null when it should be read.
function materialSkipReason(f) {
  if (f.metaError) return f.metaError;
  if (f.locked) return 'Locked in Canvas.';
  const ext = extOf(f.name);
  if (!MATERIAL_READABLE.has(ext)) return /^(mp4|mov|m4v|mp3|m4a|wav|avi|webm)$/.test(ext) ? 'A recording, not a document.' : 'Not a document type Easel can read.';
  if (f.size > MATERIAL_MAX_BYTES) return 'Larger than 25 MB.';
  return null;
}

// The files of one class that still have to be downloaded, most useful first.
function materialNeed(rec) {
  return rec.files
    .filter((f) => !materialSkipReason(f) && !(f.heldVersion && f.heldVersion === f.updatedAt) && (f.attempts || 0) < 3)
    .map((f, i) => ({ f, i, first: PRIORITY.test(`${f.name} ${f.from}`) }))
    // After the priority files, the newest part of the course first: that is what the next exam covers.
    .sort((a, b) => (b.first - a.first) || (b.i - a.i))
    .map((x) => x.f.id);
}

// The outline of one class as the Canvas reader delivered it, bounded and cleaned, with what
// was already read of its files carried over from `prev` (the record on file, or null).
// Returns { rec, gone }: the new record, and the ids of files that left the class.
function materialOutline(prev, course, body, now) {
  const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
  const modules = list(body.modules, 200).map((m) => ({
    name: str(m && m.name, 300),
    locked: Boolean(m && m.locked),
    unlockAt: isoOrNull(m && m.unlockAt),
    items: list(m && m.items, 300).map((it) => ({
      type: str(it && it.type, 30),
      title: str(it && it.title, 300),
      url: web(it && it.url),
      fileId: fileId(it && it.fileId),
      page: it && it.page ? str(it.page, 200) : null,
      link: web(it && it.link),
      due: isoOrNull(it && it.due),
      points: Number.isFinite(it && it.points) ? it.points : null,
      locked: Boolean(it && it.locked),
    })),
  }));
  const pages = list(body.pages, 60).map((p) => ({
    slug: str(p && p.slug, 200), title: str(p && p.title, 300) || 'Page', updatedAt: isoOrNull(p && p.updatedAt), url: web(p && p.url), text: tidyText(p && p.text),
  })).filter((p) => p.slug && p.text);
  const announcements = list(body.announcements, 200).map((a) => ({
    id: str(a && a.id, 30), title: str(a && a.title, 300), postedAt: isoOrNull(a && a.postedAt), url: web(a && a.url), text: str(a && a.text, 12000),
  }));
  const old = new Map(((prev && prev.files) || []).map((f) => [f.id, f]));
  const seen = new Set();
  const files = [];
  for (const f of list(body.files, 200)) {
    const id = fileId(f && f.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const was = old.get(id);
    const entry = {
      id, name: str(f.name, 300) || 'file', size: Number(f.size) || 0, updatedAt: isoOrNull(f.updatedAt), from: str(f.from, 200),
      locked: Boolean(f.locked), metaError: f.error ? str(f.error, 200) : null,
      heldVersion: null, chars: 0, error: null, attempts: 0,
    };
    // Keep the text already read, unless the file changed in Canvas since.
    if (was && was.heldVersion && was.heldVersion === entry.updatedAt) Object.assign(entry, { heldVersion: was.heldVersion, chars: was.chars, error: was.error });
    else if (was && was.updatedAt === entry.updatedAt) entry.error = was.error; // a failed download is tried again
    files.push(entry);
  }
  const rec = {
    courseId: course.id, code: course.code, checkedAt: now, firstReadAt: prev ? prev.firstReadAt : now,
    modules, pages, announcements, files, warnings: list(body.warnings, 10).map((w) => str(w, 300)),
    announcedDone: Boolean(prev && prev.announcedDone),
  };
  if (materialNeed(rec).length) rec.announcedDone = false; // say so again once these are read
  // Text of files that are gone from the class is removed with them.
  return { rec, gone: [...old.keys()].filter((id) => !seen.has(id)) };
}

// The numbers the dashboard shows.
function materialSummary(rec) {
  if (!rec) return null;
  const read = rec.files.filter((f) => f.heldVersion && f.chars > 0).length;
  return { checkedAt: rec.checkedAt, modules: rec.modules.length, pages: rec.pages.length, announcements: rec.announcements.length,
    files: rec.files.length, readable: rec.files.filter((f) => !materialSkipReason(f)).length, read, pending: materialNeed(rec).length };
}

const api = { MATERIAL_MAX_BYTES, MATERIAL_READABLE, materialSkipReason, materialNeed, materialOutline, materialSummary };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
