// The course materials: what each class holds in Canvas beyond its assignment list. The
// modules and what is in them, the pages, every announcement of the term, and the text of the
// files (lecture slides, study guides, prompts). Ask Easel reads all of it, "Found elsewhere in
// Canvas" searches it, and the dashboard shows how much there is. Kept on the storage layer:
//
//   materials.<courseId>                 the outline, pages and announcements
//   material-files.<courseId>            the list of its files, and how far the reading of each has come
//   material-text.<courseId>.<fileId>    the text read out of one file
//
// The list of files is apart from the rest because it is written twice for every file read, and
// the pages and announcements beside it are ten times its size. Easel 1.2.0 and older kept it in the record
// (`files`), where it is still found until the class is next looked at.
//
// The files themselves are not kept: each is read in memory, by file-text.js, and let go.
// The rules (which files are worth reading, what is kept of an outline) are material-rules.js.
(function (root) {
const { materialOutline, materialNeed, materialSummary, materialSkipReason } = typeof module !== 'undefined' ? require('./material-rules') : root;
const { isCanvasId, recordsOf } = typeof module !== 'undefined' ? require('./raw') : root;
const { fileText, fileGivenUp } = typeof module !== 'undefined' ? require('./file-text') : root;

const RECORD = /^materials\.(\d+)$/;
// What is kept of one class, by the class it belongs to: its record, its list of files, their text, its
// syllabus (syllabus.<courseId>, see syllabus-store.js), and the assignment packages collected for it
// (packet.<courseId>-<assignmentId>, kept by api.js).
const OF_CLASS = /^(?:(?:materials|material-files|syllabus)\.(\d+)|material-text\.(\d+)\.\d+|packet\.(\d+)-\d+)$/;
const RECHECK_MS = 12 * 3600 * 1000;
// A class whose last look fell short (Canvas did not answer for part of it) is tried again after
// this, then after twice as long each time it falls short again, up to the usual half day.
const RETRY_MS = 10 * 60 * 1000;
const retryAfter = (failures) => Math.min(RETRY_MS * 2 ** Math.min(Math.max((failures || 1) - 1, 0), 12), RECHECK_MS);
// What a file says while it is being read, and so what it still says when the reading never ended.
const STOPPED = 'Easel stopped while reading this file.';
const STORE_FAILED = 'Easel couldn’t keep the text in this browser. It tries again later.';
// What is kept of one file, which is where the reader stops too (tidyText). A whole textbook
// ends there, and says so; lecture slides and study guides are far shorter.
const TEXT_MAX = 400000;
const CUT = '\n\n[Easel kept the text up to here. Open the file in Canvas for the rest.]';

const recordKey = (courseId) => `materials.${courseId}`;
const filesKey = (courseId) => `material-files.${courseId}`;
const textKey = (courseId, id) => `material-text.${courseId}.${id}`;
const fileIdOf = (v) => (/^\d{1,20}$/.test(String(v)) ? String(v) : null);
const isoOrNull = (v) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);

// The two halves a class is kept in, and the two put together again: null when there is no
// telling what was read. In `rec` they are always one.
function halves(rec) {
  const { files, announcedDone, ...outline } = rec;
  return { outline, list: { courseId: rec.courseId, files, announcedDone } };
}
function together(outline, list) {
  if (!outline || !isCanvasId(outline.courseId)) return null;
  const from = list && Array.isArray(list.files) ? list : outline;
  if (!Array.isArray(from.files)) return null;
  // Older Easels counted a file that never came through the reader as read, and did not try it again.
  const files = from.files.map((f) => (f && f.error === STOPPED && f.heldVersion ? { ...f, heldVersion: null } : f));
  return { ...outline, files, announcedDone: Boolean(from.announcedDone) };
}

class MaterialsLog {
  // area: where it is kept (the cache of storage.js: all of it can be read from Canvas again).
  // options: { now() -> ms, read(name, bytes) -> { text, error } }, for tests.
  constructor(area, options = {}) {
    this.area = area;
    this.clock = options.now || (() => Date.now());
    this.read = options.read || fileText;
    this.records = new Map();
    this.texts = new Map(); // "<courseId>-<fileId>" -> { version, text }, as far as loadTexts() brought them
    this.given = []; // records that did not name their Canvas yet
  }

  // The outline of every class read so far. To be called once before the rest, and again to
  // see what another writer saved. The files' text is not read here: see loadTexts().
  async load() {
    const keys = await this.area.keys();
    const kept = await Promise.all(keys.filter((key) => RECORD.test(key)).map(async (key) => {
      const list = filesKey(RECORD.exec(key)[1]);
      return together(...await Promise.all([this.area.get(key), keys.includes(list) ? this.area.get(list) : null]));
    }));
    this.records = new Map(kept.filter(Boolean).map((rec) => [rec.courseId, rec]));
    this.keys = keys;
    this.given = [];
    return this;
  }

  // From here on only what was read from this Canvas (see recordsOf in raw.js).
  of(canvas) {
    this.canvas = canvas;
    this.given.push(...recordsOf(canvas, this.records));
    return this;
  }

  // Records kept before they named their Canvas are written once more, with it. For the background script.
  async keepGiven() {
    for (const { courseId } of this.given.splice(0)) await this.area.set(recordKey(courseId), { ...await this.area.get(recordKey(courseId)), canvas: this.canvas });
  }

  // Removes everything kept of classes that are not among these: their records, their files'
  // text, their syllabus, and their assignment packages. Only for the list of a sync that worked: a class missing
  // because Canvas did not answer must not lose anything. Looks at the keys load() saw.
  async forget(courseIds) {
    const keep = new Set(courseIds.map(String));
    const classOf = (key) => { const m = OF_CLASS.exec(key); return m ? m[1] || m[2] || m[3] : null; };
    const stale = new Set((this.keys || []).filter((key) => classOf(key) && !keep.has(classOf(key))));
    for (const key of stale) await this.area.remove(key);
    this.keys = (this.keys || []).filter((key) => !stale.has(key));
    for (const id of [...this.records.keys()]) if (!keep.has(String(id))) this.records.delete(id);
    for (const key of [...this.texts.keys()]) if (!keep.has(key.split('-')[0])) this.texts.delete(key);
    return this;
  }

  // The text of the files of these classes (all classes when none are named), for text().
  // What was brought before and has not changed since is not read again; the text of other
  // classes is let go.
  async loadTexts(courseIds) {
    const wanted = new Set();
    const fetching = [];
    for (const rec of this.records.values()) {
      if (courseIds && !courseIds.includes(rec.courseId)) continue;
      for (const f of rec.files) {
        if (!(f.chars > 0)) continue;
        const key = `${rec.courseId}-${f.id}`;
        wanted.add(key);
        const had = this.texts.get(key);
        if (had && had.version === f.heldVersion) continue;
        fetching.push(this.area.get(textKey(rec.courseId, f.id)).then((text) => {
          this.texts.set(key, { version: f.heldVersion, text: typeof text === 'string' ? text : null });
        }));
      }
    }
    await Promise.all(fetching);
    for (const key of [...this.texts.keys()]) if (!wanted.has(key)) this.texts.delete(key);
    return this;
  }

  // What should be read now: classes never read or not checked for half a day (in full), and
  // classes with files still missing (just those files). linkedFor(courseId) -> the files that
  // assignment instructions of the class link to: [{ id, from }].
  wanted(courseIds, linkedFor) {
    const out = [];
    for (const courseId of courseIds) {
      const rec = this.records.get(courseId);
      const due = !rec || (rec.failedAt ? this.clock() - Date.parse(rec.failedAt) > retryAfter(rec.failures) : this.clock() - Date.parse(rec.checkedAt) > RECHECK_MS);
      if (due) {
        out.push({ courseId, linked: linkedFor ? linkedFor(courseId) : [] });
        continue;
      }
      const files = materialNeed(rec);
      if (files.length) out.push({ courseId, files: files.slice(0, 80) });
    }
    return out;
  }

  // The outline of one class as collectMaterials() delivered it. Resolves { first, whole, need, rec }.
  // first: nothing was known of the class before. whole: this is the first look that got all of it.
  async saveOutline(course, body) {
    const prev = this.records.get(course.id) || null;
    const { rec, gone } = materialOutline(prev, course, body || {}, new Date(this.clock()).toISOString());
    if (this.canvas) rec.canvas = this.canvas;
    for (const f of rec.files) {
      // A kind of file nothing here can read is not downloaded to find that out.
      const givenUp = !materialSkipReason(f) && !f.heldVersion ? fileGivenUp(f.name, f.type) : null;
      if (givenUp) Object.assign(f, { heldVersion: f.updatedAt, chars: 0, error: givenUp, attempts: 3 });
    }
    for (const id of gone) await this.dropText(course.id, id);
    this.records.set(course.id, rec);
    // The list first: should the browser stop between the two, the record is still the old one, and the class is looked at again.
    const { outline, list } = halves(rec);
    await this.area.set(filesKey(course.id), list);
    await this.area.set(recordKey(course.id), outline);
    return { first: !prev, whole: !rec.partial && (!prev || Boolean(prev.partial)), need: materialNeed(rec), rec };
  }

  async dropText(courseId, id) {
    this.texts.delete(`${courseId}-${id}`);
    await this.area.remove(textKey(courseId, id));
  }

  // One downloaded file, as fetchCourseFile() delivered it with its bytes: its text is read out
  // and kept, the file is let go. Resolves { done, entry, rec }; done is true once, when nothing
  // of the class is left to read. When the browser's storage refuses a write, that is said on the
  // entry and the promise rejects with an error marked `storage`: the run stops there.
  async saveFile(course, file) {
    const rec = this.records.get(course.id);
    const id = fileIdOf(file && file.id);
    const entry = rec && rec.files.find((f) => f.id === id);
    if (!entry) throw new Error('unknown file');
    const store = async (key, value) => {
      try {
        await this.area.set(key, value);
      } catch {
        throw Object.assign(new Error(STORE_FAILED), { storage: true });
      }
    };
    const keepList = () => store(filesKey(course.id), halves(rec).list);
    entry.attempts = (entry.attempts || 0) + 1;
    delete entry.unreachable;
    if (file.bytes && file.bytes.length) {
      if (isoOrNull(file.updatedAt)) entry.updatedAt = file.updatedAt;
      if (file.type && !entry.type) entry.type = String(file.type).slice(0, 120);
      // Kept before the reading starts, with this try counted: Chrome may be quit at this moment, and then the
      // file is read next time, but one that stops the background script every time is tried three times and no more.
      entry.heldVersion = null;
      entry.chars = 0;
      entry.error = STOPPED;
      try {
        await keepList();
      } catch (err) {
        entry.error = STORE_FAILED; // nothing was read: tried again, up to three times
        throw err;
      }
      const { text, error } = await this.read(entry.name, file.bytes, entry.type);
      // Whatever came of it, this version has been through the reader: the same bytes will not read better next time.
      entry.heldVersion = entry.updatedAt || 'read';
      if (text) {
        const kept = text.length >= TEXT_MAX ? text.slice(0, TEXT_MAX) + CUT : text;
        try {
          await store(textKey(course.id, id), kept);
        } catch (err) {
          entry.heldVersion = null;
          entry.error = STORE_FAILED;
          await keepList().catch(() => {});
          throw err;
        }
        this.texts.set(`${course.id}-${id}`, { version: entry.heldVersion, text: kept });
        entry.chars = kept.length;
        entry.error = null;
      } else {
        entry.error = String(error || 'Couldn’t read the text out of this file.').slice(0, 200);
        await this.dropText(course.id, id);
      }
    } else {
      entry.error = String((file && file.error) || 'Couldn’t download the file.').slice(0, 200);
      if (file && file.unreachable) entry.unreachable = true;
    }
    const done = !materialNeed(rec).length && !rec.announcedDone;
    if (done) rec.announcedDone = true;
    await keepList();
    return { done, entry, rec };
  }

  record(courseId) {
    return this.records.get(courseId) || null;
  }

  // The text read out of one file, or null. Only what loadTexts() or saveFile() brought.
  text(courseId, id) {
    const had = this.texts.get(`${courseId}-${id}`);
    return had ? had.text : null;
  }

  // The numbers the dashboard shows.
  summary(courseId) {
    return materialSummary(this.records.get(courseId));
  }
}

// The files that the assignment instructions of one class link to, from the last thing Canvas
// said (state.raw): [{ id, from }]. They are read with the class's other files.
function linkedFiles(raw, courseId) {
  const out = new Map();
  const entry = ((raw && raw.snapshot) || []).find((s) => s && s.c && s.c.id === courseId);
  for (const a of (entry && entry.as) || []) {
    const text = a && typeof a.description === 'string' ? a.description : '';
    for (const m of text.matchAll(/\/files\/(\d{1,20})\b/g)) {
      if (!out.has(m[1])) out.set(m[1], { id: m[1], from: `instructions of “${String(a.name || '').slice(0, 120)}”` });
    }
  }
  return [...out.values()].slice(0, 100);
}

// What is worth a line in the dashboard's reading log. what: 'first' (a class was looked at for the
// first time, or in full for the first time) or 'done' (the last of its files was read).
const count = (n, word) => `${n || 'no'} ${word}${n === 1 ? '' : 's'}`;
const listOf = (parts) => (parts.length < 3 ? parts.join(' and ') : `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`);
function materialEvents(course, rec, what) {
  if (what === 'first') {
    const say = (...sentences) => [{ type: 'materials-read', courseId: course.id, message: sentences.filter(Boolean).join(' ') }];
    const readable = rec.files.filter((f) => !materialSkipReason(f) && !f.heldVersion).length;
    const reading = readable ? `Reading ${count(readable, 'file')} now.` : '';
    // What Canvas did not hand over is named as missing, not counted as none. The modules name
    // the pages, so without them the pages are not known either.
    const failed = new Set(rec.failed || []);
    if (failed.has('modules')) failed.add('pages');
    const lists = ['modules', 'pages', 'announcements'];
    const missing = [...lists, 'files'].filter((part) => failed.has(part));
    const parts = lists.filter((part) => rec[part].length || !failed.has(part)).map((part) => count(rec[part].length, part.slice(0, -1)));
    if (!missing.length) return say(`Read ${course.code}: ${listOf(parts)}.`, reading || (rec.files.some((f) => f.chars > 0) ? '' : 'No files to read.'));
    if (!lists.some((part) => rec[part].length)) return say(`Couldn’t read the ${listOf(missing)} of ${course.code} yet.`, 'Easel tries again later.');
    return say(`Read part of ${course.code}: ${listOf(parts)}.`, reading, `Couldn’t read all of its ${listOf(missing)} yet.`, 'Easel tries again later.');
  }
  const read = rec.files.filter((f) => f.heldVersion && f.chars > 0).length;
  const failed = rec.files.filter((f) => !materialSkipReason(f) && !(f.chars > 0)).length;
  return [{ type: 'materials-read', courseId: course.id, message: `Finished reading the files of ${course.code}: ${[read && `${read} read`, failed && `${failed} couldn’t be read`].filter(Boolean).join(', ') || 'no files to read'}.` }];
}

// Reads the materials that are due: classes not read yet or not checked for half a day, and
// files still missing, one class after another. Runs after a sync that worked, for as long as
// deps.until allows; whoever asked asks again for the rest.
//   canvas: the school's address      courses: [{ id, code, name }] as the dashboard has them
//   log: the MaterialsLog             deps: { collect: collectMaterials, file: fetchCourseFile,
//                                             linked(courseId), note(events), until: ms, now(), over() }
// deps.over(): the read was stopped (Easel was closed). Nothing of the class or the file that was
// being read at that moment is kept, and nothing further is asked for.
// Resolves { outlines, files, pending }: classes read from the top, files read, and how much is left.
async function readMaterials(canvas, courses, log, deps) {
  const clock = deps.now || (() => Date.now());
  const until = deps.until == null ? Infinity : deps.until;
  const over = deps.over || (() => false);
  const ids = courses.map((c) => c.id);
  let outlines = 0;
  let files = 0;
  await log.of(canvas).keepGiven();
  for (const want of log.wanted(ids, deps.linked).slice(0, 20)) {
    if (clock() > until || over()) break;
    const course = courses.find((c) => c.id === want.courseId);
    if (!course) continue;
    const events = [];
    // The files as Canvas has just described them, with an address to download each from. It lasts
    // for minutes only, so it is never kept: a file left for a later run is asked about again.
    const known = new Map();
    // Either a list of files still missing, or the whole class from the top.
    let need = Array.isArray(want.files) ? want.files : null;
    if (!need) {
      const before = log.record(course.id);
      const outline = await deps.collect(canvas, before ? { ...want, held: before.pages } : want).catch(() => null);
      if (over()) break;
      if (!outline) continue; // tried again on the next sync
      const saved = await log.saveOutline(course, outline);
      outlines++;
      need = saved.need;
      if (saved.first || saved.whole) events.push(...materialEvents(course, saved.rec, 'first'));
      for (const f of Array.isArray(outline.files) ? outline.files : []) if (f && f.url) known.set(String(f.id), f);
    }
    for (const id of need.slice(0, 200)) {
      if (clock() > until || over()) break;
      const fetched = await deps.file(canvas, course.id, id, { known: known.get(id) }).catch(() => ({ id, error: 'Couldn’t download the file.' }));
      if (over()) break;
      let saved;
      try {
        saved = await log.saveFile(course, fetched);
      } catch (err) {
        // Storage that refuses what was read would have the same file downloaded again on every
        // run: the run stops, and the reading log says so.
        if (err && err.storage && deps.note) {
          await Promise.resolve(deps.note([...events, { type: 'materials-read', courseId: course.id,
            message: `${course.code}: 1 couldn’t be read, because the browser couldn’t keep its text. Easel tries again later.` }])).catch(() => {});
        }
        throw err;
      }
      const { done, rec } = saved;
      files++;
      if (done) events.push(...materialEvents(course, rec, 'done'));
    }
    if (events.length && deps.note) await deps.note(events);
  }
  const left = log.wanted(ids, deps.linked);
  return { outlines, files, pending: left.reduce((n, w) => n + (Array.isArray(w.files) ? w.files.length : 1), 0) };
}

const api = { MaterialsLog, readMaterials, linkedFiles, materialEvents };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
