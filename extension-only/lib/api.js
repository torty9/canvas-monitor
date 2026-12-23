// What the dashboard page asks, answered from the storage layer. The page asks as it would
// ask a server, by method and path (GET /api/data, POST /api/mark, ...), because it began
// as the page of an Easel that had one. Nothing in this file is a network request:
// request() reads and writes this browser's own storage.
//
// What is not answered here is what needs the background script: reading Canvas (a sync,
// an assignment's materials). The page asks it by message; what it read is then found here.
//
// Plain JavaScript with nothing from Node and nothing of chrome.*: the storage is handed in.
(function (root) {
const { canvasIdOf } = typeof module !== 'undefined' ? require('./raw') : root;
const { EaselState } = typeof module !== 'undefined' ? require('./state') : root;
const { SyllabusLog } = typeof module !== 'undefined' ? require('./syllabus-store') : root;
const { MaterialsLog } = typeof module !== 'undefined' ? require('./materials-store') : root;
const { keptFiles } = typeof module !== 'undefined' ? require('./storage') : root;
const { Grades } = typeof module !== 'undefined' ? require('./grades') : root;
const { Summaries } = typeof module !== 'undefined' ? require('./summaries') : root;
const { buildAssignmentPrompt, validatePacket } = typeof module !== 'undefined' ? require('./assignment-prompt') : root;
const { zip } = typeof module !== 'undefined' ? require('./zip') : root;
const { courseSources, connect, termOf, schemeAliases, allAnnouncements, withFoundDate } = typeof module !== 'undefined' ? require('./connections') : root;
// Only the background script builds the chat's export, so only it loads chat-context.js.
const chatContext = typeof module !== 'undefined' ? require('./chat-context') : root;

const packetKey = (courseId, assignmentId) => `packet.${courseId}-${assignmentId}`;
// A package collected from another school's Canvas is not this one's, though the numbers are the same.
const readHere = (packet, canvas) => (packet && packet.canvas && packet.canvas !== canvas ? null : packet);

// How large each package is and when it was collected, as { key: { bytes, at } }: a package can hold 40 MB, too much to
// read just to say so. A package kept before this was noted is read once, by tidyPackets().
const PACKETS = 'packets';
const PACKET = /^packet\.(\d+)-(\d+)$/;
// The files in it are plain letters and digits, one byte each, so they are counted without being written out.
function aboutPacket(packet) {
  let files = 0;
  const resources = ((packet && packet.resources) || []).map((r) => {
    if (!r || typeof r.data !== 'string') return r;
    files += r.data.length;
    return { ...r, data: '' };
  });
  const rest = packet && packet.resources ? { ...packet, resources } : packet;
  return { bytes: new TextEncoder().encode(JSON.stringify(rest)).length + files, at: (packet && packet.collectedAt) || null };
}
// That list is changed by one thing at a time; all of them are in the background script.
let turn = Promise.resolve();
function inTurn(work) {
  const run = turn.then(work);
  turn = run.catch(() => {});
  return run;
}
// Packages of work that is handed in or closed are let go when it was due this long ago, unless they were collected in the last few days.
const OVER_MS = 42 * 24 * 3600 * 1000;
const JUST_COLLECTED_MS = 7 * 24 * 3600 * 1000;

// What a link in a collected package leads to, however the address is written: the same file or page of Canvas.
function sameThing(link) {
  try {
    const url = new URL(link.url);
    const [, kind, id] = /\/(files)\/(\d+)(?:\/|$)/.exec(url.pathname) || /\/(pages)\/([^/]+)\/?$/.exec(url.pathname) || [];
    return kind ? `${url.origin} ${kind} ${id}` : url.href;
  } catch {
    return String(link.url);
  }
}
// Reasons that are an answer about the file as it is now. An earlier copy would go against them, so it is not put in its place.
const SETTLED = /^(?:This file is locked|This page is locked|Too large|This file is stored outside)/;

// Files and linked pages that did not come this time, though the package collected before has them (`before`): the earlier
// copy stays, with the day it is from as `keptFrom`, which the package says (assignment-prompt.js). Changes `packet`.
function keepEarlier(packet, before) {
  const earlier = Array.isArray(before.resources) ? before.resources : [];
  const { resources, pages } = packet;
  let size = resources.reduce((n, r) => n + (r.size || 0), 0);
  // The list grows on the way: what only a page led to was not looked for either when that page did not come.
  for (let i = 0; i < resources.length; i++) {
    const now = resources[i];
    if (now.status !== 'missing' || SETTLED.test(now.error || '')) continue;
    const old = earlier.find((r) => r.status !== 'missing' && sameThing(r) === sameThing(now));
    if (!old) continue;
    const kept = { ...old, url: now.url, keptFrom: old.keptFrom || before.collectedAt };
    if (old.status === 'included') {
      if (size + old.size > 30 * 1024 * 1024) continue;
      size += old.size;
      resources[i] = { ...kept, path: old.path.replace(/^attachments\/\d+/, `attachments/${String(i + 1).padStart(2, '0')}`) };
      continue;
    }
    const page = (before.pages || []).find((p) => sameThing(p) === sameThing(old));
    if (!page || pages.length >= 12) continue;
    resources[i] = kept;
    pages.push(page);
    for (const r of earlier) {
      if (resources.length >= 100 || !page.text.includes(`(${r.url})`) || resources.some((x) => sameThing(x) === sameThing(r))) continue;
      resources.push({ name: r.name, url: r.url, status: 'missing', error: r.status === 'missing' ? r.error : '' });
    }
  }
}

// The helper for Claude Code takes an export of at most 20 million characters. Where the files
// of the classes add up to more than fits, the longest are cut, and each says so where it ends.
const EXPORT_MAX = 12e6;
const EXPORT_CUT = '\n\n[Easel cut this file here so that everything fits. Open it in Canvas for the rest.]\n';
function fitExport(files, max = EXPORT_MAX) {
  let total = 0;
  for (const text of files.values()) total += text.length;
  if (total <= max) return files;
  const long = [...files.keys()].filter((name) => /^materials\/[^/]+\/files\//.test(name));
  for (const cap of [200000, 100000, 50000, 20000, 8000, 3000]) {
    for (const name of long) {
      const text = files.get(name);
      if (text.length <= cap + EXPORT_CUT.length) continue;
      files.set(name, text.slice(0, cap) + EXPORT_CUT);
      total -= text.length - cap - EXPORT_CUT.length;
    }
    if (total <= max) break;
  }
  return files;
}

class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

class EaselApi {
  // storage: { kept, cache } from storage.js.
  // options: { now() -> ms,
  //            ai: { available() -> whether AI is on and Claude Code is there,
  //                  ask(prompt, { system, model, think, kind }) -> JSON, for whoever does the asking },
  //            reloadKept: read what AI wrote from storage on every question, for a page that
  //                        shows what the background script writes,
  //            breath: for a page, which stands still while this works: how many ms GET /api/data
  //                    may look for dates before it answers with what it has (see payload),
  //            said: a Map that outlives this object, for what the classes were found to say (see
  //                  classSaid): whoever makes a new EaselApi for every question hands in the same one }
  // Without `ai` everything works and nothing is summarised.
  constructor(storage, options = {}) {
    this.storage = storage;
    this.options = options;
    this.state = new EaselState(storage, { now: options.now });
    this.syllabi = new SyllabusLog(storage.cache, { now: options.now });
    this.materials = new MaterialsLog(storage.cache, { now: options.now });
    this.grades = null;
    this.summaries = null;
    this.said = options.said || new Map();
    this.compared = { data: null, classes: new Set() };
  }

  now() {
    return this.options.now ? this.options.now() : Date.now();
  }

  aiReady() {
    const ai = this.options.ai;
    return Boolean(ai && (!ai.available || ai.available()));
  }

  // What AI wrote earlier is kept and shown whether or not AI can be asked now.
  // Made once, however many questions arrive while storage is still being read: two questions that
  // each made their own would each hold their own copy of what is kept, and the second to save
  // would write over what the first had just saved.
  async tools() {
    if (!this.making) {
      this.making = (async () => {
        const files = await keptFiles(this.storage.kept, ['grade-schemes', 'summaries']);
        this.keptFiles = files;
        const ask = (prompt, opts) => {
          if (!this.aiReady() || !this.options.ai.ask) throw new Error('AI is off, or Easel can’t reach it right now.');
          return this.options.ai.ask(prompt, opts);
        };
        this.grades = new Grades({ file: 'grade-schemes', load: files.load, save: files.save, model: 'sonnet', ask, now: this.options.now });
        this.summaries = new Summaries({ file: 'summaries', load: files.load, save: files.save, model: 'haiku', ask, available: () => this.aiReady() });
      })();
    }
    await this.making;
    return this;
  }

  // Null once what the AI wrote is kept, or what the page is to say when it could not be.
  async notKept() {
    try {
      await this.keptFiles.written();
      return null;
    } catch (err) {
      // The browser's reason is a sentence of its own: a capital, and a stop where it has none.
      const why = String((err && err.message) || (typeof err === 'string' ? err : '')).trim();
      return why ? `Easel couldn’t keep what AI wrote in this browser. ${why.charAt(0).toUpperCase()}${why.slice(1)}${/[.!?…][”’"')]?$/.test(why) ? '' : '.'}`
        : 'Easel couldn’t keep what AI wrote in this browser.';
    }
  }

  // Everything as it is in storage right now.
  async refresh() {
    if (this.options.reloadKept) this.making = null; // read again what the background script has written since
    await Promise.all([this.state.load(), this.syllabi.load(), this.materials.load(), this.tools()]);
    this.syllabi.of(this.state.canvas);
    this.materials.of(this.state.canvas);
    this.grades.of(this.state.canvas);
    // The text of the classes' files, for what each class says about its assignments. What is
    // already here and unchanged is not read again.
    // Only the current classes': what is kept of a class that has left the list of a sync that
    // worked is removed, and nothing is removed while the last sync failed, or did not see all of
    // that list. A class that comes back is read again.
    const current = ((this.state.data && this.state.data.courses) || []).map((c) => c.id);
    const { missing = [] } = this.state.raw || {};
    if (current.length && !this.state.status.error && missing) await this.materials.forget([...current, ...missing]);
    await this.materials.loadTexts(current);
    // What was found of a class is compared with what has just been read before it is used again.
    this.compared = { data: null, classes: new Set() };
    if (current.length) for (const id of [...this.said.keys()]) if (!current.includes(id)) this.said.delete(id);
    return this;
  }

  // The instructions and rubric of every assignment whose materials the background script has
  // collected (its packet), in full where the snapshot keeps only the start. For the chat's export.
  async loadPackets() {
    const wanted = new Set();
    for (const { c, as } of (this.state.raw && this.state.raw.snapshot) || []) {
      for (const a of as || []) if (a && c) wanted.add(packetKey(c.id, a.id));
    }
    const packets = new Map();
    for (const key of await this.storage.cache.keys()) {
      if (!wanted.has(key)) continue;
      const packet = readHere(await this.storage.cache.get(key), this.state.canvas);
      const a = packet && packet.assignment;
      if (a && typeof a.description === 'string') packets.set(a.id, { description: a.description, rubric: Array.isArray(a.rubric) ? a.rubric : null });
    }
    this.packets = packets;
    return this;
  }

  // What each assignment asks for, by assignment id, for the chat's export: the collected packet's
  // full text where there is one (see loadPackets), or else what the last sync kept.
  assignmentDetails() {
    const out = new Map();
    for (const { as } of (this.state.raw && this.state.raw.snapshot) || []) {
      for (const a of as || []) {
        if (!a) continue;
        const full = this.packets && this.packets.get(a.id);
        out.set(a.id, {
          description: full ? full.description : typeof a.description === 'string' ? a.description : '',
          rubric: full && full.rubric ? full.rubric : Array.isArray(a.rubric) ? a.rubric : [],
          attempts: Number.isFinite(a.allowed_attempts) ? a.allowed_attempts : null,
          known: Boolean(full) || typeof a.description === 'string',
        });
      }
    }
    return out;
  }

  // Everything Easel knows, laid out as the files Ask Easel reads: { files: Map(path -> text), overview }.
  // The helper for Claude Code writes them into a folder of its own; the CLI may read nothing else.
  chatExport() {
    const { state } = this;
    const built = chatContext.buildContext({
      data: state.data,
      rawAnnouncements: (state.raw && state.raw.announcements) || [],
      details: this.assignmentDetails(),
      custom: state.customItems(),
      manualDone: state.manualDone,
      syllabi: this.syllabi,
      materials: this.materials, // each class's modules, pages and files, as far as they have been read
      connections: (item) => this.connectionsOf(item),
      activity: state.activity,
      warnings: state.status.warnings,
      fetchedAt: state.raw ? state.raw.fetchedAt : null,
      error: state.status.error,
      signedOut: state.status.signedOut,
    }, this.now());
    fitExport(built.files);
    return built;
  }

  calculated(courseId) {
    return this.grades.view(courseId, this.state.gradebookEntry(courseId), this.syllabi.text(courseId), this.syllabi.version(courseId));
  }

  // What is remembered of one class: { key, items, read, sources, options, answers }, or null when there
  // is no such class. `answers` holds what connectionsOf() found, by assignment. read() takes the class's
  // texts apart for the search, into `sources`, once one of its assignments is asked about.
  //
  // Searching a class takes long, so it is done again only when something in it is new. `key` is
  // everything an answer is worked out from: the class's assignments, syllabus, calendar, announcements,
  // modules, pages, files and their text, the names its grading scheme uses, and what decides how
  // a date in it is read: the day, the time zone and the reader's language. The values themselves are
  // compared, not a time or a version, so a sync that brought nothing new costs nothing, and one
  // changed word is enough for the class to be searched afresh.
  classSaid(courseId) {
    const { state } = this;
    if (this.compared.data !== state.data) this.compared = { data: state.data, classes: new Set() };
    if (this.compared.classes.has(courseId)) return this.said.get(courseId) || null;
    this.compared.classes.add(courseId);
    // Out until it is known to be the same: nothing that goes wrong below leaves an old answer standing.
    const had = this.said.get(courseId);
    this.said.delete(courseId);
    const course = state.data.courses.find((c) => c.id === courseId);
    if (!course) return null;
    const rec = this.materials.record(course.id);
    // Every announcement of the term once the materials were read; the last three weeks until then.
    const announcements = allAnnouncements(rec && rec.announcements, ((state.raw && state.raw.announcements) || []).filter((a) => a && a.context_code === `course_${course.id}`), course.url);
    const items = state.data.items.filter((i) => i.courseId === course.id);
    const events = (state.data.events || []).filter((e) => e.courseId === course.id);
    const [pages, modules] = [(rec && rec.pages) || [], (rec && rec.modules) || []];
    const files = ((rec && rec.files) || []).map((f) => ({ id: f.id, name: f.name, from: f.from, updatedAt: f.updatedAt, url: `${course.url}/files/${f.id}` }));
    const texts = files.map((f, n) => (rec.files[n].chars > 0 ? this.materials.text(course.id, f.id) || '' : ''));
    const syllabus = this.syllabi.text(course.id) || '';
    const kept = this.grades && this.grades.kept(course.id);
    const scheme = (kept && kept.scheme) || null;
    const now = this.now();
    const language = typeof navigator === 'object' && navigator ? navigator.language : null;
    const key = [JSON.stringify([course.url, items, events, announcements, pages, modules, files, scheme,
      new Date(now).toDateString(), Intl.DateTimeFormat().resolvedOptions().timeZone, language]), syllabus, ...texts];
    const same = had && had.key.length === key.length && had.key.every((value, n) => value === key[n]);
    const said = same ? had : {
      key,
      items,
      sources: null,
      read: () => courseSources({
        base: course.url,
        syllabus: { text: syllabus, url: `${course.url}/assignments/syllabus` },
        announcements,
        pages,
        files: files.map((f, n) => ({ ...f, text: texts[n] })),
        modules,
        events,
      }),
      options: { aliases: schemeAliases(scheme), term: termOf(items, announcements), now, memory: new WeakMap() },
      answers: new Map(),
    };
    this.said.set(course.id, said);
    return said;
  }

  // What the rest of a class says about one of its assignments (connections.js):
  // { passages, dates, due, links }, or null. An assignment in Canvas is often an empty gradebook
  // column while the syllabus says what to do and an announcement gives the deadline. No AI in it.
  // What is searched: the class's syllabus, its calendar, its announcements, and its modules, pages
  // and the text of its files.
  connectionsOf(item) {
    if (!item || item.custom || !this.state.data) return null;
    let said = null;
    try {
      said = this.classSaid(item.courseId);
      if (said && !said.answers.has(item.id)) {
        if (!said.sources) said.sources = said.read();
        said.answers.set(item.id, connect(item, said.items, said.sources, said.options));
      }
    } catch {
      // The dashboard works without it.
      if (said) said.answers.set(item.id, null);
    }
    return (said && said.answers.get(item.id)) || null;
  }

  // Whether connectionsOf() has its answer ready, or would have to search.
  answered(item) {
    if (item.custom || !this.state.data) return true;
    try {
      const said = this.classSaid(item.courseId);
      return !said || said.answers.has(item.id);
    } catch {
      return true; // there will be none (see connectionsOf)
    }
  }

  // What the dashboard shows. With `breath`, the search for dates ends after that many ms; when it is
  // not through by then the answer says so (`searching`), and what is left comes without a date for now.
  payload({ breath } = {}) {
    const out = this.state.payload({
      syllabus: (id) => this.syllabi.summary(id),
      materials: (id) => this.materials.summary(id),
      calculated: (id) => this.calculated(id),
      summary: (announcement) => this.summaries.announcement(announcement),
      chatReady: this.aiReady(),
    });
    // What is still to do and has no date in Canvas gets the deadline its class states elsewhere.
    const now = this.now();
    const until = breath ? Date.now() + breath : Infinity;
    let looked = false; // at least one is searched for each time, so that asking again always gets further
    if (Array.isArray(out.items)) {
      out.items = out.items.map((i) => {
        if (i.due || i.status !== 'todo') return i;
        if (!this.answered(i)) {
          if (looked && Date.now() >= until) {
            out.searching = true;
            return i;
          }
          looked = true;
        }
        return withFoundDate(i, this.connectionsOf(i), now);
      });
    }
    return out;
  }

  // Everything one assignment's prompt is built from, or null when there is no such assignment.
  async assignmentInput(id) {
    const { state } = this;
    const item = [...((state.data && state.data.items) || []), ...state.customItems()].find((i) => String(i.id) === String(id));
    if (!item) return null;
    const course = state.data && state.data.courses.find((c) => c.id === item.courseId);
    if (!course) return null; // added by hand for a class that has since left Canvas
    const entry = state.gradebookEntry(item.courseId);
    const raw = ((entry && entry.as) || []).find((a) => a.id === item.id) || {};
    // Until the background script has collected the materials, the snapshot is used.
    const packet = item.custom ? null : readHere(await this.storage.cache.get(packetKey(item.courseId, item.id)), state.canvas);
    return { item, course, raw, packet, syllabus: this.syllabi.text(course.id), syllabusInfo: this.syllabi.summary(course.id),
      announcements: ((state.raw && state.raw.announcements) || []).filter((a) => a && a.context_code === `course_${course.id}`),
      fetchedAt: state.raw ? state.raw.fetchedAt : null, syncError: state.status.error, found: this.connectionsOf(item) };
  }

  // What collectAssignment() gathered for one assignment: checked, bounded and kept. For the background script.
  async savePacket(collected) {
    const packet = validatePacket(collected);
    await this.refresh();
    packet.canvas = this.state.canvas; // where it was read: see readHere()
    const input = await this.assignmentInput(String(packet.assignmentId));
    if (!input || input.item.courseId !== packet.courseId) throw new Error('Unknown assignment or class. Click Refresh first.');
    if (input.packet) keepEarlier(packet, input.packet);
    await this.storage.cache.set(packetKey(packet.courseId, packet.assignmentId), packet);
    await inTurn(async () => {
      const about = (await this.storage.cache.get(PACKETS)) || {};
      await this.storage.cache.set(PACKETS, { ...about, [packetKey(packet.courseId, packet.assignmentId)]: aboutPacket(packet) });
    });
  }

  // Lets go of collected files nobody needs any more, up to 30 MB for each assignment: those of an assignment that is no
  // longer in Canvas, or is handed in or closed and was due more than six weeks ago. They are collected again when it is
  // opened. For the background script, after a look at Canvas that worked; `state` is what that look left. (A class that is
  // gone: see forget() in materials-store.js.)
  async tidyPackets(state = this.state) {
    if (!state.data || state.status.error) return;
    const { cache } = this.storage;
    await inTurn(async () => {
      const known = (await cache.get(PACKETS)) || {};
      const about = {};
      const open = await this.sheetsOpen();
      for (const key of (await cache.keys()).filter((k) => PACKET.test(k))) {
        about[key] = known[key] || aboutPacket(await cache.get(key));
        if (open.has(key) || !this.isOver(key, about[key].at, state)) continue;
        await cache.remove(key);
        delete about[key];
      }
      if (JSON.stringify(about) === JSON.stringify(known)) return;
      if (Object.keys(about).length) await cache.set(PACKETS, about);
      else await cache.remove(PACKETS);
    });
  }

  // The packages whose sheet is open in some tab: the sheet holds a lock by that name (openAssignment in assignment-panel.js).
  async sheetsOpen() {
    const locks = typeof navigator === 'object' && navigator && navigator.locks;
    const { held = [] } = locks && locks.query ? await locks.query() : {};
    return new Set(held.map((lock) => lock.name));
  }

  isOver(key, collectedAt, state) {
    const [, courseId, assignmentId] = PACKET.exec(key);
    const course = state.data.courses.find((c) => String(c.id) === courseId);
    if (!course) return false;
    const entry = state.gradebookEntry(course.id);
    const raw = ((entry && entry.as) || []).find((a) => String(a.id) === assignmentId);
    // Missing from a list that did not come whole says nothing.
    if (!raw) return !(state.status.warnings || []).some((w) => String(w).startsWith(`${course.code}:`));
    const now = this.options.now ? this.options.now() : Date.now();
    const item = state.data.items.find((i) => String(i.id) === assignmentId);
    // However long ago it was due: what is not handed in, or was sent back by the teacher, can still be done until it closes.
    if (!item || (item.status === 'todo' && !(item.lockAt && Date.parse(item.lockAt) <= now))) return false;
    // The last of its dates: a discussion can have two. Without any, it is never over.
    const dates = [raw.due_at, item.due, ...(raw.checkpoints || []).map((c) => c && c.due_at)].map((d) => Date.parse(d || '')).filter(Number.isFinite);
    return dates.length > 0 && now - Math.max(...dates) > OVER_MS && !(now - Date.parse(collectedAt || '') < JUST_COLLECTED_MS);
  }

  // One question of the dashboard page. Resolves { status, body }, or { status, bytes, filename } for a download.
  async request(path, { method = 'GET', body } = {}) {
    try {
      return { status: 200, ...(await this.answer(path, method, body || {})) };
    } catch (err) {
      return { status: err.status || 400, body: { error: err.message } };
    }
  }

  async answer(path, method, body) {
    // One saved syllabus: needs none of the rest, least of all the text of every class's files.
    const syllabusPage = /^\/syllabus\/(\d+)$/.exec(path);
    if (method === 'GET' && syllabusPage) {
      const id = canvasIdOf(syllabusPage[1]);
      await Promise.all([this.state.load(), this.syllabi.load()]);
      this.syllabi.of(this.state.canvas);
      const text = this.syllabi.text(id);
      if (text == null) throw new Refused(404, 'No syllabus saved for this class yet.');
      // `text` is the whole page as plain text; the rest is the same in parts. url: where it is in Canvas, for a class of now.
      const course = ((this.state.data && this.state.data.courses) || []).find((c) => c.id === id);
      return { body: { text, ...this.syllabi.saved(id), url: course ? `${course.url}/assignments/syllabus` : null } };
    }
    await this.refresh();
    const { state } = this;
    if (method === 'GET' && path === '/api/data') return { body: this.payload({ breath: this.options.breath }) };
    // The same with the search for dates through to its end, a stretch at a time: in between, the page can scroll and be clicked.
    if (method === 'GET' && path === '/api/data/whole') {
      let body = this.payload({ breath: this.options.breath });
      while (body.searching) {
        await new Promise((resolve) => { setTimeout(resolve); });
        body = this.payload({ breath: this.options.breath });
      }
      return { body };
    }
    // First run: the school's Canvas address, as typed or pasted. With none, back to the first page.
    if (method === 'POST' && path === '/api/canvas') {
      if (body.canvas) await state.setCanvas(body.canvas);
      else await state.forgetCanvas();
      return { body: this.payload() };
    }

    if (method === 'POST' && path === '/api/mark') {
      await state.mark(typeof body.id === 'string' ? body.id : Number(body.id), Boolean(body.done));
      return { body: this.payload() };
    }
    if (method === 'POST' && path === '/api/custom') {
      if (body.remove) await state.removeCustom(String(body.remove));
      else await state.addCustom(body);
      return { body: this.payload() };
    }

    // Reads one class's grading scheme from its syllabus (the first time, or after a change) and answers with the calculation.
    if (method === 'POST' && path === '/api/grades') {
      const course = ((state.data && state.data.courses) || []).find((c) => String(c.id) === String(body.id));
      if (!course) throw new Refused(404, 'Easel can’t find this class. Click Refresh.');
      if (!this.aiReady()) return { body: { calculated: this.calculated(course.id), unavailable: true } };
      try {
        const calculated = await this.grades.read(course.id, course.code, state.gradebookEntry(course.id), this.syllabi.text(course.id), this.syllabi.version(course.id));
        const error = await this.notKept();
        return { body: error ? { calculated, error } : { calculated } };
      } catch (err) {
        return { body: { calculated: this.calculated(course.id), error: err.message } };
      }
    }
    if (method === 'POST' && path === '/api/summaries/announcements') {
      if (!this.aiReady()) return { body: { summaries: {}, unavailable: true } };
      const raw = new Map(((state.raw && state.raw.announcements) || []).filter(Boolean).map((a) => [String(a.id), a]));
      const codes = new Map(((state.data && state.data.courses) || []).map((c) => [`course_${c.id}`, c.code]));
      const wanted = (Array.isArray(body.ids) ? body.ids : []).slice(0, 60).map((id) => raw.get(String(id))).filter(Boolean)
        .map((a) => ({ id: String(a.id), context: a.context_code, course: codes.get(a.context_code) || '', title: a.title, postedAt: a.posted_at, text: a.text }));
      // One class per prompt: nothing one class's teachers write is ever next to another class's announcements.
      const byClass = new Map();
      for (const { context, ...a } of wanted) byClass.set(context, [...(byClass.get(context) || []), a]);
      const out = { summaries: {}, error: null };
      for (const list of byClass.values()) {
        const answer = await this.summaries.announcements(list);
        Object.assign(out.summaries, answer.summaries);
        if (answer.error) {
          out.error = answer.error;
          break;
        }
      }
      out.error = out.error || (await this.notKept());
      return { body: out };
    }

    const summaryRoute = /^\/api\/assignments\/([a-zA-Z0-9-]+)\/summary$/.exec(path);
    if (summaryRoute && method === 'POST') {
      const input = await this.assignmentInput(summaryRoute[1]);
      if (!input) throw new Refused(404, 'Easel can’t find this assignment. Click Refresh, then open it again.');
      const { source, key, hasInstructions } = buildAssignmentPrompt(input, { attachments: false });
      // Nothing to summarise: added by hand, or Canvas holds no instructions for it.
      if (input.item.custom || !hasInstructions) return { body: { empty: true } };
      const have = this.summaries.assignment(input.item.id, source, key);
      if (have) return { body: have };
      if (!this.aiReady()) return { body: { unavailable: true } };
      try {
        const summary = await this.summaries.assignmentSummary(input.item.id, source, key);
        const error = await this.notKept();
        // The page shows a summary whenever one comes, so one that was not kept comes as the error alone.
        return { body: error ? { error } : summary };
      } catch (err) {
        return { body: { error: err.message } };
      }
    }
    // What a score on one assignment would do to the grade of its class. Arithmetic only (grades.js): nothing is asked of the AI.
    const whatIfRoute = /^\/api\/assignments\/([a-zA-Z0-9-]+)\/what-if$/.exec(path);
    if (whatIfRoute && method === 'POST') {
      const item = ((state.data && state.data.items) || []).find((i) => String(i.id) === whatIfRoute[1]);
      const course = item && state.data.courses.find((c) => c.id === item.courseId);
      if (!course) throw new Refused(404, 'Easel can’t find this assignment. Click Refresh, then open it again.');
      const score = typeof body.score === 'number' && body.score >= 0 && body.score <= 1e6 ? body.score : null;
      return { body: { whatIf: this.grades.whatIf(course.id, state.gradebookEntry(course.id), this.syllabi.text(course.id), this.syllabi.version(course.id), item.id, score, course.score) } };
    }
    const assignmentRoute = /^\/api\/assignments\/([a-zA-Z0-9-]+)\/(prompt|package)$/.exec(path);
    if (assignmentRoute && method === 'GET') {
      const input = await this.assignmentInput(assignmentRoute[1]);
      if (!input) throw new Refused(404, 'Easel can’t find this assignment. Click Refresh, then open it again.');
      const wantsFiles = assignmentRoute[2] === 'package';
      const result = buildAssignmentPrompt(input, { attachments: wantsFiles });
      if (wantsFiles) return { bytes: zip(result.files), filename: result.filename };
      const { files, source, key, hasInstructions, ...view } = result;
      return { body: view };
    }
    throw new Refused(404, 'not found');
  }
}

const api = { EaselApi, fitExport };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
