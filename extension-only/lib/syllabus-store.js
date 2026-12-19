// The syllabus log: a copy of every class's syllabus (the Canvas syllabus page, any
// "syllabus" pages in the modules, and the text of linked files), kept on the storage layer
// as one record per class.
//
//   - the text is read out of each file here, by file-text.js;
//   - the original files are not kept: they are read in memory and let go;
//   - text() builds the page of plain text from the record, headed by the day the content
//     last changed, so it is the same text until the syllabus changes.
//
// A record's hash is the SHA-1 of its content (hash.js).
(function (root) {
const { tidyText, syllabusJoined, syllabusLogged, syllabusWanted, syllabusSummary, syllabusEvents } = typeof module !== 'undefined' ? require('./syllabus-text') : root;
const { fileText } = typeof module !== 'undefined' ? require('./file-text') : root;

const KEY = /^syllabus\.(\d+)$/;

// SHA-256 as hex, from the browser's own (Node has the same). It answers later, which is fine here.
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

class SyllabusLog {
  // area: where the records are kept (the cache of storage.js: a syllabus can be read from
  // Canvas again). options: { now() -> ms, read(name, bytes) -> { text, error } }, for tests.
  constructor(area, options = {}) {
    this.area = area;
    this.clock = options.now || (() => Date.now());
    this.read = options.read || fileText;
    this.records = new Map();
  }

  // Everything logged so far. To be called once before the rest, and again to see what another writer saved.
  // The new list is filled first and then put in place, so a question answered meanwhile still
  // finds every syllabus.
  async load() {
    const records = new Map();
    for (const key of await this.area.keys()) {
      if (!KEY.test(key)) continue;
      const rec = await this.area.get(key);
      if (rec && Number.isFinite(rec.courseId)) records.set(rec.courseId, rec);
    }
    this.records = records;
    return this;
  }

  // Which classes should be read now: never read, or not re-checked for a day.
  wanted(courseIds, limit = 4) {
    return syllabusWanted(this.records, courseIds, limit, this.clock());
  }

  // body: what collectSyllabus() returned, with each downloaded file as `bytes`.
  // Returns 'new', 'changed' or 'same'.
  async save(course, body) {
    const prev = this.records.get(course.id);
    const files = [];
    for (const f of (Array.isArray(body.files) ? body.files : []).slice(0, 5)) {
      // Kept by its Canvas id only: nothing in a file's name decides anything here.
      const id = String(f.id).replace(/\D/g, '').slice(0, 20);
      const name = String(f.name || 'file').slice(0, 200);
      const entry = { id, name, size: Number(f.size) || null, updatedAt: f.updatedAt || null, text: null, error: null };
      const old = prev && prev.files.find((x) => x.id === id && x.updatedAt === entry.updatedAt && (x.text != null || x.read));
      if (f.bytes && f.bytes.length) {
        Object.assign(entry, await this.read(name, f.bytes));
        // This version has been through the reader. If it could not be read, it will not read
        // better tomorrow: it is not downloaded again until the file changes in Canvas.
        entry.read = true;
      } else if (old) Object.assign(entry, { text: old.text, error: old.text != null ? null : old.error, read: true });
      else {
        // Canvas would not hand the file over this time. The text already held for it stays, with
        // the version it came from, so nothing looks changed and it is fetched again next time.
        const held = prev && prev.files.find((x) => x.id === id && x.text != null);
        if (held) Object.assign(entry, { name: held.name, size: held.size, updatedAt: held.updatedAt, text: held.text, read: true });
        entry.error = String(f.error || 'Couldn’t download the file.').slice(0, 200);
        // A download that failed is counted, and tried again soon the first few times (see syllabusWanted).
        const before = prev && prev.files.find((x) => x.id === id);
        if (f.retry) entry.tries = ((before && before.tries) || 0) + 1;
      }
      files.push(entry);
    }

    const pages = (Array.isArray(body.pages) ? body.pages : []).slice(0, 3).map((p) => ({
      title: String(p.title || 'Syllabus').slice(0, 200),
      text: tidyText(p.text),
    }));
    const bodyText = tidyText(body.bodyText);
    const text = syllabusJoined({ bodyText, pages, files });
    const hash = await sha256Hex(text);
    const now = new Date(this.clock()).toISOString();

    const outcome = !prev ? 'new' : prev.hash !== hash ? 'changed' : 'same';
    const rec = {
      courseId: course.id,
      code: course.code,
      name: course.name,
      checkedAt: now,
      readAt: outcome === 'same' ? prev.readAt : now, // when the content last changed
      firstReadAt: prev ? prev.firstReadAt : now,
      hash,
      chars: text.length,
      bodyText,
      pages,
      files,
    };
    this.records.set(course.id, rec);
    await this.area.set(`syllabus.${course.id}`, rec);
    return outcome;
  }

  // What the dashboard needs; the full text stays in the record.
  summary(courseId) {
    return syllabusSummary(this.records.get(courseId));
  }

  // The syllabus as a page of plain text, or null. The same for as long as its content is.
  text(courseId) {
    const rec = this.records.get(courseId);
    return rec ? syllabusLogged(rec, rec.readAt, syllabusJoined(rec)) : null;
  }

  // The same syllabus in parts, for the page that shows it (pages/syllabus.html): which class,
  // when the text was saved, and the text without the heading text() puts above it. Or null.
  saved(courseId) {
    const rec = this.records.get(courseId);
    return rec ? { code: rec.code, name: rec.name, savedAt: rec.readAt, body: syllabusJoined(rec) } : null;
  }

  // What names this syllabus's content, for the grading scheme read from it (see grades.js).
  version(courseId) {
    const rec = this.records.get(courseId);
    return rec ? rec.hash : null;
  }
}

// Reads the syllabi that are due: classes not read yet, and a daily re-check of the rest,
// four at a time. Runs after a sync that worked.
//   canvas: the school's address      courses: [{ id, code, name }] as the dashboard has them
//   log: the SyllabusLog              deps: { collect: collectSyllabus, note(events), over() }
// deps.over(): the read was stopped (Easel was closed). Nothing of a class that was being read
// at that moment is kept, and no further class is asked for.
// Resolves what was worth logging, after handing it to deps.note (the dashboard's activity log).
async function readSyllabi(canvas, courses, log, deps) {
  const events = [];
  const over = deps.over || (() => false);
  for (const want of log.wanted(courses.map((c) => c.id))) {
    if (over()) break;
    const course = courses.find((c) => c.id === want.courseId);
    // A class Canvas would not open is tried again on the next sync.
    const collected = await deps.collect(canvas, want, { bytes: true }).catch(() => null);
    if (over()) break;
    if (!course || !collected) continue;
    const outcome = await log.save(course, collected);
    events.push(...syllabusEvents(course, outcome, log.summary(course.id)));
  }
  if (events.length && deps.note) await deps.note(events);
  return events;
}

const api = { SyllabusLog, readSyllabi };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
