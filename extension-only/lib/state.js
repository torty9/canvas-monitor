// What Easel knows and what the dashboard is shown, for an Easel with no server: the same
// rules server.js applies to the files in data/, on the storage layer (storage.js) instead.
//
//   kept   canvas     the school's Canvas address
//          classes    every class ever seen, so a newly added one can be recognised
//          activity   the log shown on the dashboard
//          custom     things the student added by hand
//          overrides  assignments the student marked done by hand
//          status     how the last look at Canvas went
//   cache  raw        the last thing Canvas said (see raw.js)
//
// Who writes what: the background script is the only writer of anything read from Canvas;
// a page writes only the student's own marks and items. Both may be at work at once, so
// every change reads the one value it changes from storage, changes it and writes it back,
// and never trusts what this object happened to hold. load() brings this object in line.
(function (root) {
const { buildItems } = typeof module !== 'undefined' ? require('./classify') : root;
const { acceptSnapshot, canvasFromInput } = typeof module !== 'undefined' ? require('./raw') : root;

const ACTIVITY_KEPT = 300;
const NEW_FOR_MS = 21 * 24 * 3600 * 1000;

// Which classes are new, back, or gone since the last look.
//   classes: { id: { code, name, firstSeen, baseline, gone } }, or null on the very first run
// Returns { classes, changed, events }, with one event { type, courseId, message } per thing worth logging.
function trackClasses(classes, courses, now) {
  const firstRun = !classes;
  const out = firstRun ? {} : { ...classes };
  const events = [];
  let changed = firstRun;
  for (const c of courses) {
    const known = out[c.id];
    if (!known) {
      // Whatever is there on the very first run is the starting point, not news.
      out[c.id] = { code: c.code, name: c.name, firstSeen: now, baseline: firstRun };
      if (!firstRun) events.push({ type: 'class-added', courseId: c.id, message: `New class in Canvas: ${c.code} (${c.name}). Reading its syllabus on this sync.` });
      changed = true;
    } else if (known.gone) {
      const { gone, ...back } = known;
      out[c.id] = back;
      events.push({ type: 'class-added', courseId: c.id, message: `${c.code} is back in your active Canvas courses.` });
      changed = true;
    }
  }
  const present = new Set(courses.map((c) => String(c.id)));
  for (const [id, known] of Object.entries(out)) {
    if (!present.has(id) && !known.gone) {
      out[id] = { ...known, gone: now };
      events.push({ type: 'class-removed', courseId: Number(id), message: `${known.code} is no longer in your active Canvas courses.` });
      changed = true;
    }
  }
  return { classes: out, changed, events };
}

// A thing the student adds by hand because Canvas does not list it. Throws what the form shows.
function newCustomItem(body, { courses, canvas, now, id }) {
  const name = String((body && body.name) || '').trim().slice(0, 200);
  const courseId = Number(body && body.courseId);
  const due = body && body.due ? new Date(body.due) : null;
  if (!name) throw new Error('Give it a name.');
  if (!courses.some((c) => c.id === courseId)) throw new Error('Pick a class.');
  if (due && Number.isNaN(due.getTime())) throw new Error('That date does not look right.');
  // A link is only ever to the school's Canvas.
  const url = typeof body.url === 'string' && body.url.startsWith(canvas + '/') ? body.url : `${canvas}/courses/${courseId}`;
  return {
    id,
    courseId,
    name,
    due: due ? due.toISOString() : null,
    kind: body.kind === 'extra' ? 'extra' : 'graded',
    note: String(body.note || '').trim().slice(0, 300) || null,
    url,
    createdAt: now,
  };
}

// Hand-added things in the shape of the items Canvas delivers.
function customAsItems(custom) {
  return custom.map((c) => ({
    id: c.id,
    courseId: c.courseId,
    name: c.name,
    url: c.url,
    kind: c.kind,
    why: null,
    status: 'todo',
    score: null,
    points: 0,
    due: c.due,
    dueFrom: null,
    steps: null,
    reminderFor: null,
    lockAt: null,
    unlockAt: null,
    locked: false,
    inPerson: false,
    isQuiz: false,
    group: null,
    groupWeight: null,
    custom: true,
    note: c.note,
  }));
}

// What the dashboard is shown: the object the server answers /api/data with.
//   state: { canvas, raw, data, status, classes, activity, custom, manualDone }
//   parts: what other stores add, each optional:
//     syllabus(courseId), materials(courseId), calculated(courseId) -> what the class card shows
//     summary(announcement as Canvas delivered it) -> the summary on file, or null
//     chatReady: whether AI is set up     now: for "is this class new"
function buildPayload(state, parts = {}) {
  const { raw, data, status, classes, manualDone } = state;
  const now = parts.now == null ? Date.now() : parts.now;
  const ask = (fn, ...args) => (fn ? fn(...args) : null);
  // Announcements as Canvas delivered them (with their full text), by id.
  const full = new Map(((raw && raw.announcements) || []).filter(Boolean).map((a) => [String(a.id), a]));
  return {
    baseUrl: state.canvas || '',
    mode: 'standalone', // the server says 'extension': there the data arrives from one
    needsSetup: !data,
    signedOut: Boolean(status.signedOut),
    fetchedAt: raw ? raw.fetchedAt : null,
    checkedAt: status.checkedAt || null,
    pollMinutes: null, // Canvas is read when the dashboard is opened and on Refresh, not on a timer
    error: status.error || null,
    warnings: status.warnings || [],
    extensionPath: null,
    chatReady: Boolean(parts.chatReady),
    manualDone: Object.keys(manualDone).map((k) => (/^\d+$/.test(k) ? Number(k) : k)),
    extensionOutdated: false,
    courses: data
      ? data.courses.map((c) => {
          const known = (classes && classes[c.id]) || {};
          return {
            ...c,
            syllabus: ask(parts.syllabus, c.id),
            // How much of the class's modules and files has been read for the chat.
            materials: ask(parts.materials, c.id),
            // Easel's own calculation, next to the grade Canvas reports in `score`.
            calculated: ask(parts.calculated, c.id),
            // Added since Easel started watching, within the last 3 weeks.
            isNew: !known.baseline && Boolean(known.firstSeen) && now - Date.parse(known.firstSeen) < NEW_FOR_MS,
          };
        })
      : [],
    activity: state.activity.slice(0, 40),
    items: data ? [...data.items, ...customAsItems(state.custom)] : [],
    // Each with its summary, once one has been written for the text it has now.
    announcements: ((data && data.announcements) || []).map((a) => {
      const whole = full.get(String(a.id));
      return { ...a, summary: whole ? ask(parts.summary, whole) : null };
    }),
    events: (data && data.events) || [],
  };
}

class EaselState {
  // storage: { kept, cache } from storage.js. options: { now() -> ms, for tests }.
  constructor(storage, options = {}) {
    this.kept = storage.kept;
    this.cache = storage.cache;
    this.clock = options.now || (() => Date.now());
    Object.assign(this, { canvas: null, raw: null, data: null, classes: null, activity: [], custom: [], manualDone: {}, status: { checkedAt: null, error: null, signedOut: false, warnings: [] } });
  }

  stamp() {
    return new Date(this.clock()).toISOString();
  }

  // Everything as it is in storage right now. What the dashboard shows is rebuilt from the
  // last sync every time, so a change to the rules applies without waiting for Canvas.
  async load() {
    const [canvas, raw, classes, activity, custom, overrides, status] = await Promise.all([
      this.kept.get('canvas'), this.cache.get('raw'), this.kept.get('classes'), this.kept.get('activity'),
      this.kept.get('custom'), this.kept.get('overrides'), this.kept.get('status'),
    ]);
    this.canvas = canvasFromInput(canvas);
    // What was read from another school's Canvas is not shown under this one.
    this.raw = raw && Array.isArray(raw.snapshot) && raw.canvas === this.canvas ? raw : null;
    this.data = null;
    if (this.raw) {
      try {
        this.data = buildItems(this.raw.snapshot, this.canvas, this.raw);
      } catch {
        this.raw = null; // not readable by these rules: wait for the next sync
      }
    }
    this.classes = classes || null;
    this.activity = Array.isArray(activity) ? activity : [];
    this.custom = (custom && Array.isArray(custom.items) && custom.items) || [];
    this.manualDone = (overrides && overrides.done) || {};
    this.status = { checkedAt: null, error: null, signedOut: false, warnings: [], ...(status || {}) };
    return this;
  }

  // The school's Canvas address, as typed or pasted. Throws if it is not an https address.
  async setCanvas(input) {
    const canvas = canvasFromInput(input);
    if (!canvas) throw new Error('That does not look like a Canvas address.');
    await this.kept.set('canvas', canvas);
    return this.load();
  }

  // Back to the first page, to type another address. What was read stays where it is, and is
  // shown again if the same address comes back.
  async forgetCanvas() {
    await this.kept.remove('canvas');
    return this.load();
  }

  // The log shown on the dashboard: classes appearing or leaving, syllabi read or changed.
  async log(events) {
    const list = [].concat(events).filter(Boolean);
    if (!list.length) return;
    const at = this.stamp();
    const before = (await this.kept.get('activity')) || [];
    // Newest first, like the server's.
    this.activity = [...list.map((e) => ({ at, type: e.type, courseId: e.courseId, message: e.message })).reverse(), ...before].slice(0, ACTIVITY_KEPT);
    await this.kept.set('activity', this.activity);
  }

  // What collectSnapshot() read from Canvas a moment ago.
  async accept(collected) {
    const canvas = canvasFromInput(await this.kept.get('canvas'));
    if (!canvas) throw new Error('Easel does not know which Canvas to read yet.');
    const now = this.stamp();
    const previous = await this.cache.get('raw');
    const raw = acceptSnapshot(previous, canvas, collected, now);
    const data = buildItems(raw.snapshot, canvas, raw);
    await this.cache.set('raw', raw);

    // Classes known from another school's Canvas are not compared with this one's.
    const sameSchool = !previous || previous.canvas === canvas;
    const tracked = trackClasses(sameSchool ? await this.kept.get('classes') : null, data.courses, now);
    if (tracked.changed) await this.kept.set('classes', tracked.classes);
    await this.log(tracked.events);

    // Once Canvas itself shows an item as done, the manual mark has served its purpose.
    const done = ((await this.kept.get('overrides')) || {}).done || {};
    const settled = data.items.filter((item) => item.status !== 'todo' && done[item.id]);
    if (settled.length) {
      for (const item of settled) delete done[item.id];
      await this.kept.set('overrides', { done });
    }
    // Written last: a page that watches this value (chrome.storage.onChanged) finds everything else in place.
    await this.kept.set('status', { checkedAt: now, error: null, signedOut: false, warnings: raw.warnings });
    return this.load();
  }

  // A look at Canvas that did not work. What was read last time stays; the dashboard says how old it is.
  async fail(message, signedOut) {
    const status = (await this.kept.get('status')) || {};
    await this.kept.set('status', { warnings: [], ...status, checkedAt: this.stamp(), error: String(message || 'failed').slice(0, 300), signedOut: Boolean(signedOut) });
    return this.load();
  }

  async addCustom(body) {
    await this.load();
    const id = `c-${this.clock().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const item = newCustomItem(body, { courses: this.data ? this.data.courses : [], canvas: this.canvas, now: this.stamp(), id });
    await this.kept.set('custom', { items: [...this.custom, item] });
    await this.load();
    return item;
  }

  async removeCustom(id) {
    const items = ((await this.kept.get('custom')) || {}).items || [];
    const left = items.filter((c) => c.id !== id);
    if (left.length === items.length) throw new Error('Unknown item.');
    await this.kept.set('custom', { items: left });
    const done = ((await this.kept.get('overrides')) || {}).done || {};
    if (done[id]) {
      delete done[id];
      await this.kept.set('overrides', { done });
    }
    return this.load();
  }

  // Marks an assignment done by hand, for when Canvas has it wrong, or takes the mark away.
  async mark(id, done) {
    await this.load();
    const known = typeof id === 'string' ? this.custom.some((c) => c.id === id) : Boolean(this.data) && this.data.items.some((i) => i.id === id);
    if (!known) throw new Error('Unknown assignment.');
    const marks = { ...this.manualDone };
    if (done) marks[id] = this.stamp();
    else delete marks[id];
    await this.kept.set('overrides', { done: marks });
    return this.load();
  }

  customItems() {
    return customAsItems(this.custom);
  }

  // One class's gradebook as Canvas delivered it.
  gradebookEntry(courseId) {
    return ((this.raw && this.raw.snapshot) || []).find((s) => s && s.c && s.c.id === courseId) || null;
  }

  payload(parts) {
    return buildPayload(this, { now: this.clock(), ...parts });
  }
}

const api = { EaselState, buildPayload, trackClasses, newCustomItem, customAsItems };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
