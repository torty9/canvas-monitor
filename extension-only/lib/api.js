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

// Is there a Canvas at this address? Asked for someone's profile without a login, Canvas
// answers 401 with JSON. Resolves true, false, null when the address could not be reached, or
// 'down' when it answered with a server error: not responding right now, which says nothing of
// whether it is Canvas.
async function looksLikeCanvas(address, fetchFn = fetch) {
  try {
    const res = await fetchFn(address + '/api/v1/users/self', { redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(8000) });
    if (res.status >= 500) return 'down';
    return res.status === 401 && /json/i.test(res.headers.get('content-type') || '');
  } catch {
    return null;
  }
}

// Is anything at this address at all? Asked before Chrome's permission prompt, so a typo or a
// username never produces a prompt that names a site which does not exist. Needs no permission:
// the answer itself is not read. Resolves true, false, or null when it took too long to tell.
async function somethingAt(address, fetchFn = fetch) {
  try {
    await fetchFn(address + '/', { mode: 'no-cors', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(2500) });
    return true;
  } catch (err) {
    return err && err.name === 'TimeoutError' ? null : false;
  }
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
  //                        shows what the background script writes }
  // Without `ai` everything works and nothing is summarised.
  constructor(storage, options = {}) {
    this.storage = storage;
    this.options = options;
    this.state = new EaselState(storage, { now: options.now });
    this.syllabi = new SyllabusLog(storage.cache, { now: options.now });
    this.materials = new MaterialsLog(storage.cache, { now: options.now });
    this.grades = null;
    this.summaries = null;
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
        this.grades = new Grades({ file: 'grade-schemes', load: files.load, save: files.save, model: 'sonnet', ask });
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
    // The text of the classes' files, for what each class says about its assignments. What is
    // already here and unchanged is not read again.
    // Only the current classes': what is kept of a class that has left the list of a sync that
    // worked is removed, and nothing is removed while the last sync failed.
    const current = ((this.state.data && this.state.data.courses) || []).map((c) => c.id);
    if (current.length && !this.state.status.error) await this.materials.forget(current);
    await this.materials.loadTexts(current);
    // What each class says about its assignments is worked out from what is read now, and kept
    // for as long as nothing it is worked out from has changed.
    const { state } = this;
    const stamp = JSON.stringify([state.raw && state.raw.fetchedAt, ((state.data && state.data.courses) || []).map((c) => [c.id, this.syllabi.version(c.id)]),
      this.materials.stamp(), this.grades.schemes, Math.floor((this.options.now ? this.options.now() : Date.now()) / 864e5)]);
    if (stamp !== this.knownFor) this.known = null;
    this.knownFor = stamp;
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
      const packet = await this.storage.cache.get(key);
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
      fetchedAt: state.raw ? state.raw.fetchedAt : null,
      error: state.status.error,
      signedOut: state.status.signedOut,
    }, this.options.now ? this.options.now() : Date.now());
    fitExport(built.files);
    return built;
  }

  calculated(courseId) {
    return this.grades.view(courseId, this.state.gradebookEntry(courseId), this.syllabi.text(courseId), this.syllabi.version(courseId));
  }

  // What the rest of a class says about one of its assignments (connections.js):
  // { passages, dates, due, links }, or null. An assignment in Canvas is often an empty gradebook
  // column while the syllabus says what to do and an announcement gives the deadline. No AI in it.
  // What is searched: the class's syllabus, its calendar, its announcements (every one of the
  // term once its materials were read; the last three weeks until then), and its modules, pages
  // and the text of its files.
  connectionsOf(item) {
    const { state } = this;
    if (!item || item.custom || !state.data) return null;
    if (!this.known) this.known = { classes: new Map(), items: new Map() };
    const { classes, items } = this.known;
    if (!items.has(item.id)) {
      let found = null;
      try {
        const course = state.data.courses.find((c) => c.id === item.courseId);
        if (course && !classes.has(course.id)) {
          const rec = this.materials.record(course.id);
          const announcements = allAnnouncements(rec && rec.announcements, ((state.raw && state.raw.announcements) || []).filter((a) => a && a.context_code === `course_${course.id}`), course.url);
          const mine = state.data.items.filter((i) => i.courseId === course.id);
          const kept = this.grades && this.grades.schemes[String(course.id)];
          classes.set(course.id, {
            items: mine,
            sources: courseSources({
              base: course.url,
              syllabus: { text: this.syllabi.text(course.id) || '', url: `${course.url}/assignments/syllabus` },
              announcements,
              pages: (rec && rec.pages) || [],
              files: ((rec && rec.files) || []).map((f) => ({ id: f.id, name: f.name, from: f.from, updatedAt: f.updatedAt,
                url: `${course.url}/files/${f.id}`, text: f.chars > 0 ? this.materials.text(course.id, f.id) || '' : '' })),
              modules: (rec && rec.modules) || [],
              events: (state.data.events || []).filter((e) => e.courseId === course.id),
            }),
            options: { aliases: schemeAliases(kept && kept.scheme), term: termOf(mine, announcements), now: this.options.now ? this.options.now() : Date.now() },
          });
        }
        const k = course && classes.get(course.id);
        if (k) found = connect(item, k.items, k.sources, k.options);
      } catch {
        // The dashboard works without it.
      }
      items.set(item.id, found);
    }
    return items.get(item.id);
  }

  payload() {
    const out = this.state.payload({
      syllabus: (id) => this.syllabi.summary(id),
      materials: (id) => this.materials.summary(id),
      calculated: (id) => this.calculated(id),
      summary: (announcement) => this.summaries.announcement(announcement),
      chatReady: this.aiReady(),
    });
    // What is still to do and has no date in Canvas gets the deadline its class states elsewhere.
    const now = this.options.now ? this.options.now() : Date.now();
    if (Array.isArray(out.items)) out.items = out.items.map((i) => (i.due || i.status !== 'todo' ? i : withFoundDate(i, this.connectionsOf(i), now)));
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
    const packet = item.custom ? null : await this.storage.cache.get(packetKey(item.courseId, item.id));
    return { item, course, raw, packet, syllabus: this.syllabi.text(course.id), syllabusInfo: this.syllabi.summary(course.id),
      announcements: ((state.raw && state.raw.announcements) || []).filter((a) => a && a.context_code === `course_${course.id}`),
      fetchedAt: state.raw ? state.raw.fetchedAt : null, syncError: state.status.error, found: this.connectionsOf(item) };
  }

  // What collectAssignment() gathered for one assignment: checked, bounded and kept. For the background script.
  async savePacket(collected) {
    const packet = validatePacket(collected);
    await this.refresh();
    const input = await this.assignmentInput(String(packet.assignmentId));
    if (!input || input.item.courseId !== packet.courseId) throw new Error('Unknown assignment or class. Press Refresh first.');
    await this.storage.cache.set(packetKey(packet.courseId, packet.assignmentId), packet);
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
    await this.refresh();
    const { state } = this;
    if (method === 'GET' && path === '/api/data') return { body: this.payload() };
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
      const course = ((state.data && state.data.courses) || []).find((c) => c.id === Number(body.id));
      if (!course) throw new Refused(404, 'Easel can’t find this class. Press Refresh.');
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
      if (!input) throw new Refused(404, 'Easel can’t find this assignment. Press Refresh, then open it again.');
      const { source, key, hasInstructions } = buildAssignmentPrompt(input, { attachments: false });
      // Nothing to summarise: added by hand, or Canvas holds no instructions for it.
      if (input.item.custom || !hasInstructions) return { body: { empty: true } };
      const have = this.summaries.assignment(input.item.id, source, key);
      // `cachedOnly` asks what is on file without starting anything.
      if (have || body.cachedOnly) return { body: have || { pending: true } };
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
      if (!course) throw new Refused(404, 'Easel can’t find this assignment. Press Refresh, then open it again.');
      const score = typeof body.score === 'number' && body.score >= 0 && body.score <= 1e6 ? body.score : null;
      return { body: { whatIf: this.grades.whatIf(course.id, state.gradebookEntry(course.id), this.syllabi.text(course.id), this.syllabi.version(course.id), item.id, score, course.score) } };
    }
    const assignmentRoute = /^\/api\/assignments\/([a-zA-Z0-9-]+)\/(prompt|package)$/.exec(path);
    if (assignmentRoute && method === 'GET') {
      const input = await this.assignmentInput(assignmentRoute[1]);
      if (!input) throw new Refused(404, 'Easel can’t find this assignment. Press Refresh, then open it again.');
      const wantsFiles = assignmentRoute[2] === 'package';
      const result = buildAssignmentPrompt(input, { attachments: wantsFiles });
      if (wantsFiles) return { bytes: zip(result.files), filename: result.filename };
      const { files, source, key, hasInstructions, ...view } = result;
      return { body: view };
    }
    const syllabusPage = /^\/syllabus\/(\d+)$/.exec(path);
    if (method === 'GET' && syllabusPage) {
      const text = this.syllabi.text(Number(syllabusPage[1]));
      if (text == null) throw new Refused(404, 'No syllabus saved for this class yet.');
      // `text` is the whole page as plain text; the rest is the same in parts.
      return { body: { text, ...this.syllabi.saved(Number(syllabusPage[1])) } };
    }
    throw new Refused(404, 'not found');
  }
}

const api = { EaselApi, looksLikeCanvas, somethingAt, fitExport };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
