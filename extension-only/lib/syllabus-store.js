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
const { isCanvasId, recordsOf } = typeof module !== 'undefined' ? require('./raw') : root;
const { decodeEntities } = typeof module !== 'undefined' ? require('./canvas') : root;
const { fileText } = typeof module !== 'undefined' ? require('./file-text') : root;

const KEY = /^syllabus\.(\d+)$/;

// SHA-256 as hex, from the browser's own (Node has the same). It answers later, which is fine here.
async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Two readings of the same page: the same one, with or without the name Canvas gives it in its address.
const samePage = (a, b) => (a.slug && b.slug ? a.slug === b.slug : a.title === b.title);
const sameFile = (a, b) => a.id === b.id;
// What was held, each part as it was read just now where it was, then what is new.
function withHeld(held, now, same) {
  const left = [...now];
  const out = held.map((old) => {
    const n = left.findIndex((part) => same(old, part));
    return n < 0 ? old : left.splice(n, 1)[0];
  });
  return [...out, ...left];
}
// A record of a class where nothing was found and no look has reached everything yet: it is only there for when
// to look again. Nobody is told that this class has no syllabus.
const onlyMissed = (rec) => Boolean(rec.partial) && !rec.chars && !rec.files.length;
// A syllabus as it reads. Character codes a text kept by an older Easel still has in it ("&ndash;")
// are no difference.
const reading = (parts) => decodeEntities(syllabusJoined(parts));

class SyllabusLog {
  // area: where the records are kept (the cache of storage.js: a syllabus can be read from
  // Canvas again). options: { now() -> ms, read(name, bytes) -> { text, error } }, for tests.
  constructor(area, options = {}) {
    this.area = area;
    this.clock = options.now || (() => Date.now());
    this.read = options.read || fileText;
    this.records = new Map();
    this.given = []; // records that did not name their Canvas yet
  }

  // Everything logged so far. To be called once before the rest, and again to see what another writer saved.
  // The new list is filled first and then put in place, so a question answered meanwhile still
  // finds every syllabus.
  async load() {
    const records = new Map();
    for (const key of await this.area.keys()) {
      if (!KEY.test(key)) continue;
      const rec = await this.area.get(key);
      if (rec && isCanvasId(rec.courseId)) records.set(rec.courseId, rec);
    }
    this.records = records;
    this.given = [];
    return this;
  }

  // From here on only the syllabi of this Canvas (see recordsOf in raw.js).
  of(canvas) {
    this.canvas = canvas;
    this.given.push(...recordsOf(canvas, this.records));
    return this;
  }

  // Records kept before they named their Canvas are written once more, with it. For the background script.
  async keepGiven() {
    for (const { courseId } of this.given.splice(0)) await this.area.set(`syllabus.${courseId}`, { ...await this.area.get(`syllabus.${courseId}`), canvas: this.canvas });
  }

  // The student clicked Refresh: a class Canvas gave no answer about is due now, not in ten minutes or tomorrow.
  again() {
    for (const [id, rec] of this.records) if (rec.misses) this.records.set(id, { ...rec, checkedAt: new Date(0).toISOString() });
  }

  // Which classes should be read now: never read, or not re-checked for a day.
  wanted(courseIds, limit = 4) {
    return syllabusWanted(this.records, courseIds, limit, this.clock());
  }

  // body: what collectSyllabus() returned, with each downloaded file as `bytes`.
  // Returns 'new', 'changed', 'same' (also when there is nothing to say yet), or 'more': nothing changed in
  // Canvas, but something is here now that could not be read before.
  async save(course, body) {
    const kept = this.records.get(course.id);
    const prev = this.held(course.id);
    let files = [];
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
        // Not there yet when a look had reached everything: the teacher has added it since (see `late` below).
        if (before ? before.added : prev && !prev.partial) entry.added = true;
      }
      files.push(entry);
    }

    let pages = (Array.isArray(body.pages) ? body.pages : []).slice(0, 3).map((p) => ({
      slug: p.slug ? String(p.slug).slice(0, 200) : null,
      title: String(p.title || 'Syllabus').slice(0, 200),
      text: tidyText(p.text),
    }));
    // The class itself did not answer: its syllabus page is as it was.
    const bodyText = body.unread && body.bodyText == null && prev ? prev.bodyText : tidyText(body.bodyText);
    // Part of the class did not answer: what is held and did not come this time may still be there.
    // It stays until a look that reaches everything.
    if (body.unread && prev) {
      pages = withHeld(prev.pages, pages, samePage);
      files = withHeld(prev.files, files, sameFile);
    }
    const text = syllabusJoined({ bodyText, pages, files });
    const hash = await sha256Hex(text);
    const now = new Date(this.clock()).toISOString();

    // Looks in a row that fell short, and whether none has reached everything yet.
    const misses = body.unread ? ((kept && kept.misses) || 0) + 1 : 0;
    const partial = Boolean(body.unread && (!prev || prev.partial));
    let outcome = onlyMissed({ partial, chars: text.length, files }) ? 'same' : 'new';
    if (prev) {
      // What only a request that failed had kept from Easel is no change in Canvas: a file that would not
      // download, unless it is one the teacher added, and all that was not there yet while no look had
      // reached everything.
      const late = (part, before) => (before ? before.text == null && !before.read && !before.added : Boolean(prev.partial));
      const known = { bodyText, pages: pages.filter((p) => !late(p, prev.pages.find((x) => samePage(x, p)))), files: files.filter((f) => !late(f, prev.files.find((x) => sameFile(x, f)))) };
      const before = reading(prev);
      outcome = reading({ bodyText, pages, files }) === before ? 'same' : reading(known) !== before ? 'changed' : prev.chars ? 'more' : 'new';
    }
    const rec = {
      courseId: course.id,
      code: course.code,
      name: course.name,
      checkedAt: now,
      readAt: outcome === 'same' && prev ? prev.readAt : now, // when the content last changed
      firstReadAt: prev ? prev.firstReadAt : now,
      hash,
      chars: text.length,
      bodyText,
      pages,
      files,
      misses,
      partial,
      ...(this.canvas ? { canvas: this.canvas } : {}),
    };
    this.records.set(course.id, rec);
    await this.area.set(`syllabus.${course.id}`, rec);
    return outcome;
  }

  // The record of a class of which something is known, or null.
  held(courseId) {
    const rec = this.records.get(courseId);
    return rec && !onlyMissed(rec) ? rec : null;
  }

  // What the dashboard needs; the full text stays in the record.
  summary(courseId) {
    return syllabusSummary(this.held(courseId));
  }

  // The syllabus as a page of plain text, or null. The same for as long as its content is.
  text(courseId) {
    const rec = this.held(courseId);
    return rec ? syllabusLogged(rec, rec.readAt, syllabusJoined(rec)) : null;
  }

  // The same syllabus in parts, for the page that shows it (pages/syllabus.html): which class,
  // when the text was saved, the text without the heading text() puts above it, and the files
  // that could not be read, each with the reason. Or null.
  saved(courseId) {
    const rec = this.held(courseId);
    return rec ? { code: rec.code, name: rec.name, savedAt: rec.readAt, body: syllabusJoined(rec), problems: rec.files.filter((f) => f.error).map((f) => ({ file: f.name, why: f.error })) } : null;
  }

  // What names this syllabus's content, for the grading scheme read from it (see grades.js).
  version(courseId) {
    const rec = this.held(courseId);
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
  await log.of(canvas).keepGiven();
  for (const want of log.wanted(courses.map((c) => c.id))) {
    if (over()) break;
    const course = courses.find((c) => c.id === want.courseId);
    // A class whose reading broke off is tried again on the next sync.
    const collected = await deps.collect(canvas, want).catch(() => null);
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
