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

// Which files are worth reading, what is kept of an outline and the numbers shown are worked
// out in extension/lib/material-rules.js, where the extension can use them too.
const { MATERIAL_MAX_BYTES: MAX_FILE_BYTES, MATERIAL_READABLE: READABLE, materialSkipReason, materialNeed, materialOutline, materialSummary } = require('../extension/lib/material-rules');

const HOUR = 3600 * 1000;
const RECHECK_MS = 12 * HOUR;

const str = (v, n) => String(v == null ? '' : v).slice(0, n);
const fileId = (v) => (/^\d{1,20}$/.test(String(v)) ? String(v) : null);
const isoOrNull = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
const extOf = (name) => ((/\.([a-z0-9]+)$/i.exec(name) || [])[1] || '').toLowerCase();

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
    return materialSkipReason(f);
  }

  // The files of one class that still have to be downloaded, most useful first.
  need(rec) {
    return materialNeed(rec);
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
    const { rec, gone } = materialOutline(prev, course, body, new Date().toISOString());
    // Text of files that are gone from the class is removed with them.
    for (const id of gone) this.dropText(course.id, id);
    this.records.set(course.id, rec);
    this.write(rec);
    return { first: !prev, need: this.need(rec), rec };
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
        if (ext === 'pptx') text = await pptxText(bytes);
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
    return materialSummary(this.records.get(courseId));
  }
}

module.exports = { MaterialsStore };
