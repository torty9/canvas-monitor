// What Easel knows and what the dashboard is shown, kept on the storage layer (storage.js).
//
//   kept   canvas     the school's Canvas address
//          classes    every class ever seen, so a newly added one can be recognised
//          activity   the log shown on the dashboard, each line with the Canvas it is about
//          custom     things the student added by hand, each with the Canvas it was added for
//          overrides  assignments the student marked done by hand, by Canvas address
//          status     how the last look at Canvas went (gone when the address changes)
//   cache  raw        the last thing Canvas said (see raw.js)
//
// Who writes what: the background script is the only writer of anything read from Canvas;
// a page writes only the student's own marks and items. Both may be at work at once, so
// every change reads the one value it changes from storage, changes it and writes it back,
// and never trusts what this object happened to hold. load() brings this object in line.
// Those changes take turns (oneAtATime), so two asked for at the same moment both land.
(function (root) {
const { buildItems } = typeof module !== 'undefined' ? require('./classify') : root;
const { acceptSnapshot, canvasFromInput, isCanvasId, canvasIdOf } = typeof module !== 'undefined' ? require('./raw') : root;

const ACTIVITY_KEPT = 300;
const NEW_FOR_MS = 21 * 24 * 3600 * 1000;
const LINK_CHANGED = 'The Canvas link changed while Easel was reading. Click Refresh to read the new one.';

// One change to what is kept at a time: across every page and the background script where the
// browser has Web Locks, and within this one script where it does not. Never called from inside itself.
let turn = Promise.resolve();
function oneAtATime(work) {
  const locks = typeof navigator !== 'undefined' && navigator && navigator.locks;
  if (locks && locks.request) return locks.request('easel-kept', () => work());
  const run = turn.then(() => work());
  turn = run.catch(() => {});
  return run;
}

// The marks of one Canvas, from what is kept under 'overrides': { marks: { address: { id: when } } }.
const marksOf = (overrides, canvas) => ({ ...((overrides && overrides.marks && overrides.marks[canvas]) || {}) });

const lately = (down) => (down && Object.keys(down).length ? { down } : {});

// Which classes are new, back, or gone since the last look.
//   classes: { id: { code, name, firstSeen, baseline, gone } }, or null on the very first run
//   failed: the classes Canvas listed but would not open this time, as { id, code, name } or ids.
//           They are neither new, back nor gone because of that; on the very first run they are
//           part of the starting point, so they get no "new" later either.
// Returns { classes, changed, events }, with one event { type, courseId, message } per thing worth logging.
function trackClasses(classes, courses, now, failed = []) {
  const firstRun = !classes;
  const out = firstRun ? {} : { ...classes };
  const events = [];
  let changed = firstRun;
  const failing = new Set();
  for (const f of Array.isArray(failed) ? failed : []) {
    const id = f && typeof f === 'object' ? f.id : f;
    if (!isCanvasId(id)) continue;
    failing.add(String(id));
    if (firstRun && f && typeof f === 'object' && !out[id]) {
      out[id] = { code: String(f.code || f.name || 'Class'), name: String(f.name || ''), firstSeen: now, baseline: true };
    }
  }
  for (const c of courses) {
    const known = out[c.id];
    if (!known) {
      // Whatever is there on the very first run is the starting point, not news.
      out[c.id] = { code: c.code, name: c.name, firstSeen: now, baseline: firstRun };
      if (!firstRun) events.push({ type: 'class-added', courseId: c.id, message: `New class in Canvas: ${c.code} (${c.name}).` });
      changed = true;
    } else if (known.gone) {
      const { gone, ...back } = known;
      out[c.id] = { ...back, code: c.code, name: c.name };
      events.push({ type: 'class-added', courseId: c.id, message: `${c.code} is back in your Canvas classes.` });
      changed = true;
    } else if (known.code !== c.code || known.name !== c.name) {
      // Renamed in Canvas, as many are when a term begins: known by its new name, and no news.
      out[c.id] = { ...known, code: c.code, name: c.name };
      changed = true;
    }
  }
  const present = new Set(courses.map((c) => String(c.id)));
  for (const [id, known] of Object.entries(out)) {
    if (!present.has(id) && !failing.has(id) && !known.gone) {
      out[id] = { ...known, gone: now };
      events.push({ type: 'class-removed', courseId: canvasIdOf(id), message: `${known.code} is no longer in your Canvas classes.` });
      changed = true;
    }
  }
  return { classes: out, changed, events };
}

// The items a teacher sent back to be done again since the snapshot of the last look.
// Work that was handed in again and sent back again between two looks counts too: it was sent back both
// times it was seen, and what tells is that it was handed in at another time.
function sentBack(before, after, items) {
  const known = new Map(); // id -> when the work that was sent back had been handed in, or null for work that was not
  for (const { as } of Array.isArray(before) ? before : []) for (const a of as || []) if (a) known.set(a.id, a.submission && a.submission.redo_request ? a.submission.submitted_at || '' : null);
  const handedIn = new Map(after.flatMap(({ as }) => as.map((a) => [a && a.id, (a && a.submission && a.submission.submitted_at) || ''])));
  return items.filter((item) => item.redo && known.has(item.id) && known.get(item.id) !== handedIn.get(item.id));
}

// A thing the student adds by hand because Canvas does not list it. Throws what the form shows.
function newCustomItem(body, { courses, canvas, now, id }) {
  const name = String((body && body.name) || '').trim().slice(0, 200);
  // The form hands the class's number over as a number, whatever it is in Canvas (see raw.js).
  const chosen = body && body.courseId;
  const { id: courseId } = courses.find((c) => c.id === chosen) || courses.find((c) => Number(c.id) === Number(chosen)) || {};
  const due = body && body.due ? new Date(body.due) : null;
  if (!name) throw new Error('Enter a name.');
  if (courseId == null) throw new Error('Choose a class.');
  if (due && Number.isNaN(due.getTime())) throw new Error('That date doesn’t look right. Choose it again.');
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
    canvas, // shown only while this Canvas is the one connected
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

// What the dashboard is shown: the answer to GET /api/data (see api.js).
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
    needsSetup: !data,
    signedOut: Boolean(status.signedOut),
    fetchedAt: raw ? raw.fetchedAt : null,
    checkedAt: status.checkedAt || null,
    error: status.error || null,
    warnings: status.warnings || [],
    chatReady: Boolean(parts.chatReady),
    manualDone: Object.keys(manualDone).map((k) => canvasIdOf(k) ?? k),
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
    // Items, marks and lines of the log kept before they carried their Canvas belong to the one connected now.
    let [items, marks, log] = [(custom && Array.isArray(custom.items) && custom.items) || [], overrides, Array.isArray(activity) ? activity : []];
    if (this.canvas && (items.some((c) => c && !c.canvas) || (marks && marks.done) || log.some((a) => a && !a.canvas))) {
      await this.adopt(this.canvas);
      [items, marks, log] = await Promise.all([this.kept.get('custom'), this.kept.get('overrides'), this.kept.get('activity')]);
      items = (items && Array.isArray(items.items) && items.items) || [];
      log = Array.isArray(log) ? log : [];
    }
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
    this.activity = log.filter((a) => a && a.canvas === this.canvas);
    this.custom = items.filter((c) => c && c.canvas === this.canvas);
    this.manualDone = marksOf(marks, this.canvas);
    this.status = { checkedAt: null, error: null, signedOut: false, warnings: [], ...(status || {}) };
    return this;
  }

  // The school's Canvas address, as typed or pasted. Throws if it is not an https address.
  async setCanvas(input) {
    const canvas = canvasFromInput(input);
    if (!canvas) throw new Error('That doesn’t look like a Canvas link.');
    await oneAtATime(async () => {
      const before = canvasFromInput(await this.kept.get('canvas'));
      if (before !== canvas) await this.leave(before);
      await this.kept.set('canvas', canvas);
      // How the last look went was about the other address.
      if (before !== canvas) await this.kept.remove('status');
    });
    return this.load();
  }

  // Class and assignment numbers repeat from one school to the next. What is kept by such a number and does
  // not say where it was read (as an older Easel kept it) was read from the Canvas that is about to be left.
  // That is noted now, while it is known, so that it is never taken for the next school's.
  async leave(canvas) {
    if (!canvas) return;
    try {
      const schemes = Object.entries((await this.kept.get('grade-schemes')) || {});
      if (schemes.some(([, s]) => s && !s.canvas)) await this.kept.set('grade-schemes', Object.fromEntries(schemes.map(([id, s]) => [id, s && !s.canvas ? { ...s, canvas } : s])));
      for (const key of await this.cache.keys()) {
        if (!/^(?:syllabus|materials|packet)\.\d/.test(key)) continue;
        const kept = await this.cache.get(key);
        if (kept && !kept.canvas) await this.cache.set(key, { ...kept, canvas });
      }
    } catch { /* a store that is full or out of order does not keep the student from changing the address */ }
  }

  // Back to the first page, to type another address. What was read stays where it is, and is
  // shown again if the same address comes back. How the last look went is not kept.
  async forgetCanvas() {
    await oneAtATime(async () => {
      await this.leave(canvasFromInput(await this.kept.get('canvas')));
      await this.kept.remove('canvas');
      await this.kept.remove('status');
    });
    return this.load();
  }

  // Hand-added items, marks and lines of the log kept before they carried their Canvas: given the one connected now.
  async adopt(canvas) {
    await oneAtATime(async () => {
      const custom = await this.kept.get('custom');
      if (custom && Array.isArray(custom.items) && custom.items.some((c) => c && !c.canvas)) {
        await this.kept.set('custom', { ...custom, items: custom.items.map((c) => (c && !c.canvas ? { ...c, canvas } : c)) });
      }
      const activity = await this.kept.get('activity');
      if (Array.isArray(activity) && activity.some((a) => a && !a.canvas)) await this.kept.set('activity', activity.map((a) => (a && !a.canvas ? { ...a, canvas } : a)));
      const overrides = await this.kept.get('overrides');
      if (overrides && overrides.done) {
        const { done, ...rest } = overrides;
        const marks = { ...(rest.marks || {}) };
        marks[canvas] = { ...done, ...(marks[canvas] || {}) };
        await this.kept.set('overrides', { ...rest, marks });
      }
    });
  }

  // The log shown on the dashboard: classes appearing or leaving, syllabi read or changed.
  async log(events) {
    return oneAtATime(() => this.logNow(events));
  }

  // The same, for a caller that already has its turn.
  async logNow(events) {
    const list = [].concat(events).filter(Boolean);
    if (!list.length) return;
    const at = this.stamp();
    // What happened did so at the Canvas this object was loaded for, whatever is connected by now.
    const canvas = this.canvas || canvasFromInput(await this.kept.get('canvas'));
    const before = (await this.kept.get('activity')) || [];
    // Newest first. The lines of another school are kept, and shown again if it comes back.
    const all = [...list.map((e) => ({ at, type: e.type, courseId: e.courseId, message: e.message, canvas })).reverse(), ...before].slice(0, ACTIVITY_KEPT);
    await this.kept.set('activity', all);
    this.activity = all.filter((a) => a && (!a.canvas || a.canvas === canvas));
  }

  // What collectSnapshot() read from Canvas a moment ago. `down`, here and in fail(): which
  // addresses of Canvas answered with a server error lately, kept for the next look (see canvas.js).
  async accept(collected, down) {
    const canvas = canvasFromInput(await this.kept.get('canvas'));
    if (!canvas) throw new Error('Easel doesn’t know which Canvas to read yet.');
    // Read from an address that is no longer the connected one: not kept under the new one.
    if (collected && collected.canvas && collected.canvas !== canvas) throw new Error(LINK_CHANGED);
    const now = this.stamp();
    const previous = await this.cache.get('raw');
    const raw = acceptSnapshot(previous, canvas, collected, now);
    const data = buildItems(raw.snapshot, canvas, raw);
    await this.cache.set('raw', raw);

    await oneAtATime(async () => {
      // Classes known from another school's Canvas are not compared with this one's.
      const sameSchool = !previous || previous.canvas === canvas;
      const failed = [...(Array.isArray(collected.failedClasses) ? collected.failedClasses : []), ...(Array.isArray(collected.failed) ? collected.failed : [])];
      const tracked = trackClasses(sameSchool ? await this.kept.get('classes') : null, data.courses, now, failed);
      if (tracked.changed) await this.kept.set('classes', tracked.classes);
      // Work the teacher sent back since the last look.
      const back = previous && sameSchool ? sentBack(previous.snapshot, raw.snapshot, data.items) : [];
      const codes = new Map(data.courses.map((c) => [c.id, c.code]));
      await this.logNow([...tracked.events, ...back.map((item) => ({ type: 'sent-back', courseId: item.courseId, message: `“${item.name}” in ${codes.get(item.courseId)} was sent back to redo.` }))]);

      // Once Canvas itself shows an item as done, the manual mark has served its purpose. So has one
      // from before the work was sent back; a mark made after that stays.
      const overrides = (await this.kept.get('overrides')) || {};
      const done = marksOf(overrides, canvas);
      const settled = data.items.filter((item) => (item.status !== 'todo' || back.includes(item)) && done[item.id]);
      if (settled.length) {
        for (const item of settled) delete done[item.id];
        await this.kept.set('overrides', { ...overrides, marks: { ...(overrides.marks || {}), [canvas]: done } });
      }
      // Written last: a page that watches this value (chrome.storage.onChanged) finds everything else in place.
      await this.kept.set('status', { checkedAt: now, error: null, signedOut: false, warnings: raw.warnings, ...lately(down) });
    });
    return this.load();
  }

  // A look at Canvas that did not work. What was read last time stays; the dashboard says how old it is.
  // The warnings of an older sync go: next to this error they would read as news.
  async fail(message, signedOut, down) {
    await oneAtATime(async () => {
      const canvas = canvasFromInput(await this.kept.get('canvas'));
      if (!canvas) return; // nothing is connected now, so there is nothing to say it about
      // The look was at an address that has been changed since: what went wrong there is not this one's.
      const moved = Boolean(this.canvas) && this.canvas !== canvas;
      await this.kept.set('status', { checkedAt: this.stamp(), error: String((moved ? LINK_CHANGED : message) || 'failed').slice(0, 300), signedOut: !moved && Boolean(signedOut), warnings: [], ...(moved ? {} : lately(down)) });
    });
    return this.load();
  }

  async addCustom(body) {
    await this.load();
    const id = `c-${this.clock().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const item = newCustomItem(body, { courses: this.data ? this.data.courses : [], canvas: this.canvas, now: this.stamp(), id });
    await oneAtATime(async () => {
      const custom = (await this.kept.get('custom')) || {};
      await this.kept.set('custom', { ...custom, items: [...(Array.isArray(custom.items) ? custom.items : []), item] });
    });
    await this.load();
    return item;
  }

  async removeCustom(id) {
    await oneAtATime(async () => {
      const items = ((await this.kept.get('custom')) || {}).items || [];
      const left = items.filter((c) => c.id !== id);
      if (left.length === items.length) throw new Error('Unknown item.');
      await this.kept.set('custom', { items: left });
      // Its mark goes with it.
      const overrides = await this.kept.get('overrides');
      const marks = { ...((overrides && overrides.marks) || {}) };
      const marked = Object.keys(marks).filter((canvas) => marks[canvas] && marks[canvas][id]);
      if (marked.length) {
        for (const canvas of marked) {
          marks[canvas] = { ...marks[canvas] };
          delete marks[canvas][id];
        }
        await this.kept.set('overrides', { ...overrides, marks });
      }
    });
    return this.load();
  }

  // Marks an assignment done by hand, for when Canvas has it wrong, or takes the mark away.
  async mark(id, done) {
    await this.load();
    const known = typeof id === 'string' && !isCanvasId(id) ? this.custom.some((c) => c.id === id) : Boolean(this.data) && this.data.items.some((i) => i.id === id);
    if (!known) throw new Error('Unknown assignment.');
    const canvas = this.canvas;
    await oneAtATime(async () => {
      // Read again in its turn: another page or the background script may have changed it a moment ago.
      const overrides = (await this.kept.get('overrides')) || {};
      const marks = marksOf(overrides, canvas);
      if (done) marks[id] = this.stamp();
      else delete marks[id];
      await this.kept.set('overrides', { ...overrides, marks: { ...(overrides.marks || {}), [canvas]: marks } });
    });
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
