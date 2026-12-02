// What the current Easel's server answers its dashboard page with, worked out here from
// the storage layer instead. The dashboard page of the extension-only Easel asks the same
// questions under the same names (GET /api/data, POST /api/mark, ...), so the page itself
// is the current page with its requests pointed here. Nothing in this file is a network
// request: request() reads and writes this browser's own storage.
//
// What is not answered here is what needs the background script: reading Canvas (a sync,
// an assignment's materials). The page asks it by message; what it read is then found here.
//
// Plain JavaScript with nothing from Node and nothing of chrome.*: the storage is handed in.
(function (root) {
const { EaselState } = typeof module !== 'undefined' ? require('./state') : root;
const { SyllabusLog } = typeof module !== 'undefined' ? require('./syllabus-store') : root;
const { keptFiles } = typeof module !== 'undefined' ? require('./storage') : root;
const { Grades } = typeof module !== 'undefined' ? require('./grades') : root;
const { Summaries } = typeof module !== 'undefined' ? require('./summaries') : root;
const { buildAssignmentPrompt, validatePacket } = typeof module !== 'undefined' ? require('./assignment-prompt') : root;
const { zip } = typeof module !== 'undefined' ? require('./zip') : root;

const packetKey = (courseId, assignmentId) => `packet.${courseId}-${assignmentId}`;

// Is there a Canvas at this address? Asked for someone's profile without a login, Canvas
// answers 401 with JSON. Resolves true, false, or null when the address could not be reached.
async function looksLikeCanvas(address, fetchFn = fetch) {
  try {
    const res = await fetchFn(address + '/api/v1/users/self', { redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(8000) });
    return res.status === 401 && /json/i.test(res.headers.get('content-type') || '');
  } catch {
    return null;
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
  //            ai: { available() -> whether Claude Code can be asked, ask(prompt, { system, model, think, kind }) -> JSON } }
  // Without `ai` everything works and nothing is summarised, as in the current Easel without the Claude CLI.
  constructor(storage, options = {}) {
    this.storage = storage;
    this.options = options;
    this.state = new EaselState(storage, { now: options.now });
    this.syllabi = new SyllabusLog(storage.cache, { now: options.now });
    this.grades = null;
    this.summaries = null;
  }

  aiReady() {
    const ai = this.options.ai;
    return Boolean(ai && ai.ask && (!ai.available || ai.available()));
  }

  // What AI wrote earlier is kept and shown whether or not AI can be asked now.
  async tools() {
    if (!this.grades) {
      const files = await keptFiles(this.storage.kept, ['grade-schemes', 'summaries']);
      const ask = (prompt, opts) => {
        if (!this.aiReady()) throw new Error('AI is not set up on this computer.');
        return this.options.ai.ask(prompt, opts);
      };
      this.grades = new Grades({ file: 'grade-schemes', load: files.load, save: files.save, model: 'sonnet', ask });
      this.summaries = new Summaries({ file: 'summaries', load: files.load, save: files.save, model: 'haiku', ask, available: () => this.aiReady() });
    }
    return this;
  }

  // Everything as it is in storage right now.
  async refresh() {
    await Promise.all([this.state.load(), this.syllabi.load(), this.tools()]);
    return this;
  }

  calculated(courseId) {
    return this.grades.view(courseId, this.state.gradebookEntry(courseId), this.syllabi.text(courseId), this.syllabi.version(courseId));
  }

  payload() {
    return this.state.payload({
      syllabus: (id) => this.syllabi.summary(id),
      calculated: (id) => this.calculated(id),
      summary: (announcement) => this.summaries.announcement(announcement),
      chatReady: this.aiReady(),
    });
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
      fetchedAt: state.raw ? state.raw.fetchedAt : null, syncError: state.status.error };
  }

  // What collectAssignment() gathered for one assignment: checked, bounded and kept. For the background script.
  async savePacket(collected) {
    const packet = validatePacket(collected);
    await this.refresh();
    const input = await this.assignmentInput(String(packet.assignmentId));
    if (!input || input.item.courseId !== packet.courseId) throw new Error('Unknown assignment or course. Refresh the dashboard first.');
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
      if (!course) throw new Refused(404, 'Class not found. Refresh the dashboard.');
      if (!this.aiReady()) return { body: { calculated: this.calculated(course.id), unavailable: true } };
      try {
        return { body: { calculated: await this.grades.read(course.id, course.code, state.gradebookEntry(course.id), this.syllabi.text(course.id), this.syllabi.version(course.id)) } };
      } catch (err) {
        return { body: { calculated: this.calculated(course.id), error: err.message } };
      }
    }
    if (method === 'POST' && path === '/api/summaries/announcements') {
      if (!this.aiReady()) return { body: { summaries: {}, unavailable: true } };
      const raw = new Map(((state.raw && state.raw.announcements) || []).filter(Boolean).map((a) => [String(a.id), a]));
      const codes = new Map(((state.data && state.data.courses) || []).map((c) => [`course_${c.id}`, c.code]));
      const wanted = (Array.isArray(body.ids) ? body.ids : []).slice(0, 60).map((id) => raw.get(String(id))).filter(Boolean)
        .map((a) => ({ id: String(a.id), course: codes.get(a.context_code) || '', title: a.title, postedAt: a.posted_at, text: a.text }));
      return { body: await this.summaries.announcements(wanted) };
    }

    const summaryRoute = /^\/api\/assignments\/([a-zA-Z0-9-]+)\/summary$/.exec(path);
    if (summaryRoute && method === 'POST') {
      const input = await this.assignmentInput(summaryRoute[1]);
      if (!input) throw new Refused(404, 'Assignment not found. Refresh the dashboard.');
      const { source, hasInstructions } = buildAssignmentPrompt(input, { attachments: false });
      // Nothing to summarise: added by hand, or Canvas holds no instructions for it.
      if (input.item.custom || !hasInstructions) return { body: { empty: true } };
      const have = this.summaries.assignment(input.item.id, source);
      // `cachedOnly` asks what is on file without starting anything.
      if (have || body.cachedOnly) return { body: have || { pending: true } };
      if (!this.aiReady()) return { body: { unavailable: true } };
      try {
        return { body: await this.summaries.assignmentSummary(input.item.id, source) };
      } catch (err) {
        return { body: { error: err.message } };
      }
    }
    const assignmentRoute = /^\/api\/assignments\/([a-zA-Z0-9-]+)\/(prompt|package)$/.exec(path);
    if (assignmentRoute && method === 'GET') {
      const input = await this.assignmentInput(assignmentRoute[1]);
      if (!input) throw new Refused(404, 'Assignment not found. Refresh the dashboard.');
      const wantsFiles = assignmentRoute[2] === 'package';
      const result = buildAssignmentPrompt(input, { attachments: wantsFiles });
      if (wantsFiles) return { bytes: zip(result.files), filename: result.filename };
      const { files, source, hasInstructions, ...view } = result;
      return { body: view };
    }
    const syllabusPage = /^\/syllabus\/(\d+)$/.exec(path);
    if (method === 'GET' && syllabusPage) {
      const text = this.syllabi.text(Number(syllabusPage[1]));
      if (text == null) throw new Refused(404, 'No syllabus logged for this class yet.');
      return { body: { text } };
    }
    throw new Refused(404, 'not found');
  }
}

const api = { EaselApi, looksLikeCanvas };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
