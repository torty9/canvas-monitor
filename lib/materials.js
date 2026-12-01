// Keeps what each class holds in Canvas beyond the assignment list: the modules and what is in
// them, the pages, every announcement of the term, and the text of the files (lecture slides,
// study guides, prompts). The chat reads all of it; the dashboard only shows how much there is.
//
//   data/materials/<courseId>.json          the outline, pages, announcements and the list of files
//   data/materials/text/<courseId>-<id>.txt the text read out of one file
//
// The files themselves are not kept: each is written to a temporary file, read, and removed.
const fs = require('fs');
const path = require('path');
const { extractText, tidy } = require('./syllabus');
const { pptxText } = require('./unzip');

const HOUR = 3600 * 1000;
const RECHECK_MS = 12 * HOUR;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const READABLE = new Set(['pdf', 'docx', 'doc', 'rtf', 'txt', 'html', 'htm', 'pptx']);
// Read these first: they are what a student asks about.
const PRIORITY = /study|review|guide|exam|final|midterm|prompt|rubric|tips|instruction|practice|essay|project|syllabus/i;

const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const fileId = (v) => (/^\d{1,20}$/.test(String(v)) ? String(v) : null);
const isoOrNull = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
const extOf = (name) => ((/\.([a-z0-9]+)$/i.exec(name) || [])[1] || '').toLowerCase();
// Canvas addresses are kept only when they are web addresses.
const web = (v) => (typeof v === 'string' && /^https?:\/\//i.test(v) ? v.slice(0, 500) : null);

class MaterialsStore {
  constructor(dir) {
    this.dir = dir;
    this.textDir = path.join(dir, 'text');
    this.records = new Map();
    this.texts = new Map(); // "<courseId>-<fileId>" -> text, loaded when first asked for
    try {
      for (const name of fs.readdirSync(dir)) {
        if (!/^\d+\.json$/.test(name)) continue;
        const rec = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
        this.records.set(rec.courseId, rec);
      }
    } catch {
      /* nothing read yet */
    }
  }

  // Why a file is not worth downloading, or null when it should be read.
  static skipReason(f) {
    if (f.metaError) return f.metaError;
    if (f.locked) return 'Locked in Canvas.';
    const ext = extOf(f.name);
    if (!READABLE.has(ext)) return /^(mp4|mov|m4v|mp3|m4a|wav|avi|webm)$/.test(ext) ? 'A recording, not a document.' : 'Not a document type Easel can read.';
    if (f.size > MAX_FILE_BYTES) return 'Larger than 25 MB.';
    return null;
  }

  // The files of one class that still have to be downloaded, most useful first.
  need(rec) {
    return rec.files
      .filter((f) => !MaterialsStore.skipReason(f) && !(f.heldVersion && f.heldVersion === f.updatedAt) && (f.attempts || 0) < 3)
      .map((f, i) => ({ f, i, first: PRIORITY.test(`${f.name} ${f.from}`) }))
      // After the priority files, the newest part of the course first: that is what the next exam covers.
      .sort((a, b) => (b.first - a.first) || (b.i - a.i))
      .map((x) => x.f.id);
  }

  // What the extension should read now: classes never read or not checked for half a day (in
  // full), and classes with files still missing (just those files).
  wanted(courseIds, linkedFor) {
    const out = [];
    for (const courseId of courseIds) {
      const rec = this.records.get(courseId);
      if (!rec || Date.now() - Date.parse(rec.checkedAt) > RECHECK_MS) {
        out.push({ courseId, linked: linkedFor ? linkedFor(courseId) : [] });
        continue;
      }
      const files = this.need(rec);
      if (files.length) out.push({ courseId, files: files.slice(0, 80) });
    }
    return out;
  }

  write(rec) {
    fs.mkdirSync(this.dir, { recursive: true });
    const file = path.join(this.dir, `${rec.courseId}.json`);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(rec, null, 1));
    fs.renameSync(tmp, file);
  }

  // The outline of one class as the extension delivered it. Returns { first, need }.
  saveOutline(course, body) {
    const prev = this.records.get(course.id);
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
      slug: str(p && p.slug, 200), title: str(p && p.title, 300) || 'Page', updatedAt: isoOrNull(p && p.updatedAt), url: web(p && p.url), text: tidy(p && p.text),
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
    // Text of files that are gone from the class is removed with them.
    for (const [id] of old) if (!seen.has(id)) this.dropText(course.id, id);
    const now = new Date().toISOString();
    const rec = {
      courseId: course.id, code: course.code, checkedAt: now, firstReadAt: prev ? prev.firstReadAt : now,
      modules, pages, announcements, files, warnings: list(body.warnings, 10).map((w) => str(w, 300)),
      announcedDone: Boolean(prev && prev.announcedDone),
    };
    const need = this.need(rec);
    if (need.length) rec.announcedDone = false; // say so again once these are read
    this.records.set(course.id, rec);
    this.write(rec);
    return { first: !prev, need, rec };
  }

  textFile(courseId, id) {
    return path.join(this.textDir, `${courseId}-${id}.txt`);
  }

  dropText(courseId, id) {
    this.texts.delete(`${courseId}-${id}`);
    fs.rmSync(this.textFile(courseId, id), { force: true });
  }

  // One downloaded file: read its text, keep that, discard the file. Returns { done } once
  // nothing of this class is left to read.
  async saveFile(course, body) {
    const rec = this.records.get(course.id);
    const id = fileId(body && body.id);
    const entry = rec && rec.files.find((f) => f.id === id);
    if (!entry) throw new Error('unknown file');
    entry.attempts = (entry.attempts || 0) + 1;
    if (typeof body.data === 'string' && body.data) {
      const ext = extOf(entry.name);
      // Named by ids only, so nothing in a file name can steer where it is written.
      const tmp = path.join(this.dir, `incoming-${course.id}-${id}.${READABLE.has(ext) ? ext : 'bin'}`);
      try {
        if (!READABLE.has(ext)) throw new Error('Not a document type Easel can read.');
        const bytes = Buffer.from(body.data, 'base64');
        if (bytes.length > MAX_FILE_BYTES) throw new Error('Larger than 25 MB.');
        fs.mkdirSync(this.textDir, { recursive: true });
        let text;
        if (ext === 'pptx') text = pptxText(bytes);
        else {
          fs.writeFileSync(tmp, bytes);
          text = await extractText(tmp, ext);
        }
        text = tidy(text);
        fs.writeFileSync(this.textFile(course.id, id), text);
        this.texts.set(`${course.id}-${id}`, text);
        entry.heldVersion = isoOrNull(body.updatedAt) || entry.updatedAt || 'read';
        if (isoOrNull(body.updatedAt)) entry.updatedAt = body.updatedAt;
        entry.chars = text.length;
        entry.error = text ? null : 'No readable text in the file (it may be a scan or only pictures).';
      } catch (err) {
        entry.error = /^(Not a document|Larger than)/.test(err.message) ? err.message : 'Could not read the text out of this file.';
        // The same bytes will not read better next time: count this version as dealt with.
        entry.heldVersion = entry.updatedAt || 'read';
        entry.chars = 0;
        this.dropText(course.id, id);
      } finally {
        fs.rmSync(tmp, { force: true });
      }
    } else {
      entry.error = str(body.error || 'The file was not delivered.', 200);
    }
    const done = !this.need(rec).length && !rec.announcedDone;
    if (done) rec.announcedDone = true;
    this.write(rec);
    return { done, entry, rec };
  }

  record(courseId) {
    return this.records.get(courseId) || null;
  }

  // The text read out of one file, or null.
  text(courseId, id) {
    const key = `${courseId}-${id}`;
    if (!this.texts.has(key)) {
      let text = null;
      try {
        text = fs.readFileSync(this.textFile(courseId, id), 'utf8');
      } catch {
        /* not read */
      }
      this.texts.set(key, text);
    }
    return this.texts.get(key);
  }

  // The numbers the dashboard shows.
  summary(courseId) {
    const rec = this.records.get(courseId);
    if (!rec) return null;
    const read = rec.files.filter((f) => f.heldVersion && f.chars > 0).length;
    return { checkedAt: rec.checkedAt, modules: rec.modules.length, pages: rec.pages.length, announcements: rec.announcements.length,
      files: rec.files.length, readable: rec.files.filter((f) => !MaterialsStore.skipReason(f)).length, read, pending: this.need(rec).length };
  }
}

module.exports = { MaterialsStore };
