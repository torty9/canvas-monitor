// The rules for a class's course materials (modules, pages, files, announcements) that need
// nothing but the data: which files are worth reading and in what order, what is kept of
// the outline the Canvas reader delivers, and the numbers the dashboard shows.
//
// Plain JavaScript with nothing from Node. Where the outline and the text of each file are
// kept is materials-store.js's business.
(function (root) {
const { tidyText } = typeof module !== 'undefined' ? require('./syllabus-text') : root;

const MATERIAL_MAX_BYTES = 25 * 1024 * 1024;
const MATERIAL_READABLE = new Set(['pdf', 'docx', 'doc', 'rtf', 'txt', 'html', 'htm', 'pptx']);
// What a file is when its name in Canvas has lost its extension: the type Canvas states.
const BY_TYPE = {
  'application/pdf': 'pdf', 'text/plain': 'txt', 'text/html': 'html', 'application/msword': 'doc', 'application/rtf': 'rtf', 'text/rtf': 'rtf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
};
// The kind of a file by the extension of its name, or else by the type Canvas states for it.
const fileKind = (name, type) => {
  const ext = ((/\.([a-z0-9]+)$/i.exec(String(name || '')) || [])[1] || '').toLowerCase();
  return MATERIAL_READABLE.has(ext) ? ext : BY_TYPE[String(type || '').split(';')[0].trim().toLowerCase()] || ext;
};
// Read these first: they are what a student asks about.
const PRIORITY = /study|review|guide|exam|final|midterm|prompt|rubric|tips|instruction|practice|essay|project|syllabus/i;

const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const fileId = (v) => (/^\d{1,20}$/.test(String(v)) ? String(v) : null);
const isoOrNull = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
// Canvas addresses are kept only when they are web addresses.
const web = (v) => (typeof v === 'string' && /^https?:\/\//i.test(v) ? v.slice(0, 500) : null);

// Why a file is not worth downloading, or null when it should be read.
function materialSkipReason(f) {
  if (f.metaError) return f.metaError;
  if (f.locked) return 'Locked in Canvas.';
  // By the extension of its name, or else by the type Canvas states.
  const ext = fileKind(f.name, f.type);
  // No extension and no type that says what it is: its first bytes will, once it is downloaded.
  const unsaid = !ext && f.type !== undefined && /^(application\/octet-stream)?$/i.test(f.type || '');
  if (!MATERIAL_READABLE.has(ext) && !unsaid) {
    return /^(mp4|mov|m4v|mp3|m4a|wav|avi|webm)$/.test(ext) || /^(video|audio)\//i.test(f.type || '') ? 'A recording, not a document.' : 'Not a document type Easel can read.';
  }
  if (f.size > MATERIAL_MAX_BYTES) return 'Larger than 25 MB.';
  return null;
}

// The files of one class that still have to be downloaded: the ones not tried yet before those a
// try has failed on (one may stop the reader every time), and of these the most useful first.
function materialNeed(rec) {
  return rec.files
    .filter((f) => !materialSkipReason(f) && !(f.heldVersion && f.heldVersion === f.updatedAt) && (f.attempts || 0) < 3)
    .map((f, i) => ({ f, i, first: PRIORITY.test(`${f.name} ${f.from}`) }))
    // After the priority files, the newest part of the course first: that is what the next exam covers.
    .sort((a, b) => ((a.f.attempts || 0) - (b.f.attempts || 0)) || (b.first - a.first) || (b.i - a.i))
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
    // The files it links to, so that they are known without opening the page again while it does not change.
    ...(p && Array.isArray(p.files) ? { files: p.files.map(fileId).filter(Boolean).slice(0, 200) } : {}),
    ...(p && p.front ? { front: true } : {}),
  })).filter((p) => p.slug && p.text);
  const announcements = list(body.announcements, 200).map((a) => ({
    id: str(a && a.id, 30), title: str(a && a.title, 300), postedAt: isoOrNull(a && a.postedAt), url: web(a && a.url), text: str(a && a.text, 12000),
  }));
  const old = new Map(((prev && prev.files) || []).map((f) => [f.id, f]));
  // What Canvas could not be asked about this time keeps what was read of it before, and nothing
  // else does: a whole list ('modules', 'announcements'), one page, or one file (`unreachable`).
  const failed = list(body.failed, 10).map((p) => str(p, 30)).filter((p) => p === 'modules' || p === 'announcements');
  const unreadPages = new Set(list(body.unreadPages, 100).map((s) => str(s, 200)));
  const keep = (part, fresh) => (failed.includes(part) && prev && Array.isArray(prev[part]) ? prev[part] : fresh);
  // A page not read this time stays as it was: one that would not open, the front page when that
  // would not, and every page when the module list (which names them) could not be read.
  const pagesNow = new Set(pages.map((p) => p.slug));
  for (const was of (prev && prev.pages) || []) {
    if (pages.length >= 60 || pagesNow.has(was.slug)) continue;
    if (unreadPages.has(was.slug) || (was.front && unreadPages.has('')) || failed.includes('modules')) pages.push(was);
  }
  // Where files are found: with a list or a page unread, a file not seen may still be there.
  const sourcesUnread = failed.length > 0 || unreadPages.size > 0;
  const seen = new Set();
  const files = [];
  for (const f of list(body.files, 200)) {
    const id = fileId(f && f.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const was = old.get(id);
    if (was && f.unreachable) { files.push(was); continue; }
    const entry = {
      id, name: str(f.name, 300) || 'file', size: Number(f.size) || 0, updatedAt: isoOrNull(f.updatedAt), from: str(f.from, 200),
      locked: Boolean(f.locked), metaError: f.error ? str(f.error, 200) : null, type: f.type ? str(f.type, 120) : null,
      heldVersion: null, chars: 0, error: null, attempts: 0,
    };
    // Keep the text already read, unless the file changed in Canvas since. While it has not
    // changed, a file that keeps failing keeps its count of tries, so it is not tried for ever;
    // one that failed only because Canvas could not be reached is tried again.
    const tries = was && !was.unreachable ? was.attempts || 0 : 0;
    if (was && was.heldVersion && was.heldVersion === entry.updatedAt) Object.assign(entry, { heldVersion: was.heldVersion, chars: was.chars, error: was.error, attempts: tries });
    else if (was && was.updatedAt === entry.updatedAt) Object.assign(entry, { error: was.error, attempts: tries });
    files.push(entry);
  }
  if (sourcesUnread) for (const [id, was] of old) if (!seen.has(id) && files.length < 200) { seen.add(id); files.push(was); }
  const fellShort = [...failed, ...(unreadPages.size ? ['pages'] : []), ...(list(body.files, 200).some((f) => f && f.unreachable) ? ['files'] : [])];
  const incomplete = fellShort.length > 0;
  const rec = {
    courseId: course.id, code: course.code, checkedAt: incomplete && prev ? prev.checkedAt : now, firstReadAt: prev ? prev.firstReadAt : now,
    modules: keep('modules', modules), pages, announcements: keep('announcements', announcements), files,
    warnings: list(body.warnings, 10).map((w) => str(w, 300)),
    announcedDone: Boolean(prev && prev.announcedDone),
    // When a look at the class last fell short, what fell short, and how many looks in a row did:
    // it is tried again soon, and then less and less often (MaterialsLog.wanted).
    failedAt: incomplete ? now : null, failed: fellShort, failures: incomplete ? ((prev && prev.failures) || 0) + 1 : 0,
    // No look at the class has been a full one yet: the first that is, is said in Easel activity.
    partial: incomplete && (!prev || Boolean(prev.partial)),
  };
  if (materialNeed(rec).length) rec.announcedDone = false; // say so again once these are read
  // Text of files that are gone from the class is removed with them, once a listing that worked says so.
  // So is the text of a file Canvas now says the student may not open.
  const refused = files.filter((f) => f.metaError && old.has(f.id) && old.get(f.id) !== f && old.get(f.id).chars > 0).map((f) => f.id);
  return { rec, gone: (sourcesUnread ? [] : [...old.keys()].filter((id) => !seen.has(id))).concat(refused) };
}

// The numbers the dashboard shows.
function materialSummary(rec) {
  if (!rec) return null;
  const read = rec.files.filter((f) => f.heldVersion && f.chars > 0).length;
  return { checkedAt: rec.checkedAt, modules: rec.modules.length, pages: rec.pages.length, announcements: rec.announcements.length,
    files: rec.files.length, readable: rec.files.filter((f) => !materialSkipReason(f)).length, read, pending: materialNeed(rec).length };
}

const api = { MATERIAL_MAX_BYTES, MATERIAL_READABLE, fileKind, materialSkipReason, materialNeed, materialOutline, materialSummary };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
