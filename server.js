// Easel: serves a local dashboard of Canvas assignments.
//
// The Chrome extension in ./extension reads Canvas with your normal login and
// posts a snapshot here every few minutes. No access token is involved.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { buildItems } = require('./lib/classify');
const { SyllabusStore } = require('./lib/syllabus');
const { MaterialsStore } = require('./lib/materials');
const { buildContext } = require('./lib/chat-context');
const { Chat } = require('./lib/chat');
const { Summaries } = require('./lib/summaries');
const { Grades } = require('./lib/grades');
const { Usage } = require('./lib/usage');
const { buildAssignmentPrompt, validatePacket } = require('./lib/assignment-prompt');
const { courseSources, connect, termOf, schemeAliases, allAnnouncements, withFoundDate } = require('./lib/connections');
const { zip } = require('./lib/zip');
const { EXTENSION_DIR, extensionId, extensionVersion } = require('./lib/extension');

const ROOT = __dirname;
const ENV_FILE = path.join(ROOT, '.env');
const INDEX_FILE = path.join(ROOT, 'public', 'index.html');

function readEnv() {
  const env = {};
  if (fs.existsSync(ENV_FILE)) {
    for (const line of fs.readFileSync(ENV_FILE, 'utf8').split('\n')) {
      const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m) env[m[1]] = m[2];
    }
  }
  return env;
}

function extensionOrigin() {
  try {
    return `chrome-extension://${extensionId()}`;
  } catch {
    return null;
  }
}

const fileEnv = readEnv();
const config = {
  baseUrl: (process.env.CANVAS_BASE_URL || fileEnv.CANVAS_BASE_URL || '').replace(/\/+$/, ''),
  port: Number(process.env.PORT || fileEnv.PORT || 4747),
  pollMinutes: Math.max(1, Number(process.env.POLL_MINUTES || fileEnv.POLL_MINUTES || 5)),
  extensionOrigin: extensionOrigin(),
};
try {
  config.canvasOrigin = new URL(config.baseUrl).origin;
} catch {
  console.error('Easel does not know your school\'s Canvas address yet. Run "npm run setup" (or set CANVAS_BASE_URL in .env).');
  process.exit(1);
}

// Everything Easel remembers lives in one folder (./data unless DATA_DIR says otherwise).
const DATA_DIR = path.resolve(ROOT, process.env.DATA_DIR || fileEnv.DATA_DIR || 'data');
const OVERRIDES_FILE = path.join(DATA_DIR, 'overrides.json');
const CUSTOM_FILE = path.join(DATA_DIR, 'custom.json');
const RAW_FILE = path.join(DATA_DIR, 'last-sync.json');
const LEGACY_CACHE_FILE = path.join(DATA_DIR, 'cache.json'); // written by earlier versions
const CLASSES_FILE = path.join(DATA_DIR, 'classes.json');
const ACTIVITY_FILE = path.join(DATA_DIR, 'activity.json');
const SYLLABUS_DIR = path.join(DATA_DIR, 'syllabus');
const MATERIALS_DIR = path.join(DATA_DIR, 'materials');
const CHAT_DIR = path.join(DATA_DIR, 'chat');
const PACKET_DIR = path.join(DATA_DIR, 'assignment-packages');
const SUMMARY_FILE = path.join(DATA_DIR, 'summaries.json');
const SUMMARY_DIR = path.join(DATA_DIR, 'summaries');
const GRADE_FILE = path.join(DATA_DIR, 'grade-schemes.json');
const USAGE_FILE = path.join(DATA_DIR, 'usage.json');

function loadJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

// Written to a temporary file first, so a crash mid-write cannot leave half a file behind.
function saveJson(file, value, indent) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, indent));
  fs.renameSync(tmp, file);
}

const state = {
  raw: null, // last thing Canvas told us: { fetchedAt, snapshot, announcements, events, extensionVersion }
  data: null, // { courses, items, announcements, events }
  fetchedAt: null, // last successful update
  checkedAt: null, // last attempt
  error: null,
  signedOut: false,
  warnings: [],
};

// Only the last sync as Canvas delivered it is kept. What the dashboard shows is rebuilt
// from it on every start, so changes to the rules apply without waiting for Canvas.
const saved = loadJson(RAW_FILE, null);
if (saved && Array.isArray(saved.snapshot)) {
  try {
    state.data = buildItems(saved.snapshot, config.baseUrl, saved);
    state.raw = saved;
    state.fetchedAt = saved.fetchedAt || loadJson(LEGACY_CACHE_FILE, {}).fetchedAt || null;
  } catch (err) {
    console.error(`Could not read the last sync (${err.message}); waiting for the next one.`);
  }
}

// The log shown on the dashboard: classes appearing or leaving, syllabi read or changed.
let activity = loadJson(ACTIVITY_FILE, []);

function logActivity(type, courseId, message) {
  activity.unshift({ at: new Date().toISOString(), type, courseId, message });
  activity = activity.slice(0, 300);
  saveJson(ACTIVITY_FILE, activity, 1);
  console.log(`[${activity[0].at}] ${message}`);
}

// Every class ever seen, so a newly added one can be recognised.
let classes = loadJson(CLASSES_FILE, null); // { id: { code, name, firstSeen, baseline, gone } }, null on the first run

function trackClasses(courses) {
  const firstRun = !classes;
  if (firstRun) classes = {};
  const now = new Date().toISOString();
  let changed = firstRun;
  for (const c of courses) {
    const known = classes[c.id];
    if (!known) {
      // Whatever is there on the very first run is the starting point, not news.
      classes[c.id] = { code: c.code, name: c.name, firstSeen: now, baseline: firstRun };
      if (!firstRun) logActivity('class-added', c.id, `New class in Canvas: ${c.code} (${c.name}). Reading its syllabus on this sync.`);
      changed = true;
    } else if (known.gone) {
      delete known.gone;
      logActivity('class-added', c.id, `${c.code} is back in your active Canvas courses.`);
      changed = true;
    }
  }
  const present = new Set(courses.map((c) => String(c.id)));
  for (const [id, known] of Object.entries(classes)) {
    if (!present.has(id) && !known.gone) {
      known.gone = now;
      logActivity('class-removed', Number(id), `${known.code} is no longer in your active Canvas courses.`);
      changed = true;
    }
  }
  if (changed) saveJson(CLASSES_FILE, classes, 1);
}

fs.mkdirSync(SYLLABUS_DIR, { recursive: true });
const syllabi = new SyllabusStore(SYLLABUS_DIR);

async function ingestSyllabus(body) {
  const course = state.data && state.data.courses.find((c) => c.id === Number(body && body.courseId));
  if (!course) throw new Error('unknown class');
  const outcome = await syllabi.save(course, body);
  if (outcome !== 'same') forgetConnections();
  const info = syllabi.summary(course.id);
  const from = info.sources.join(', ');
  if (outcome === 'new' && !info.sources.length) {
    logActivity('syllabus-read', course.id, `Looked for a syllabus for ${course.code}: Canvas has none posted.`);
  } else if (outcome === 'new') {
    logActivity('syllabus-read', course.id, `Read the syllabus for ${course.code}: ${info.chars.toLocaleString('en-US')} characters from ${from}.`);
  } else if (outcome === 'changed') {
    logActivity('syllabus-changed', course.id, `The syllabus for ${course.code} changed in Canvas. Logged the new version (${from || 'now empty'}).`);
  }
  for (const problem of outcome === 'same' ? [] : info.problems) {
    logActivity('syllabus-problem', course.id, `${course.code}: could not read “${problem}”`);
  }
}

// Course materials: modules, pages, every announcement of the term, and the text of the files.
const materials = new MaterialsStore(MATERIALS_DIR);
const courseById = (id) => (state.data && state.data.courses.find((c) => c.id === Number(id))) || null;

// Files that a class's assignment instructions link to, so they are read along with the modules.
function linkedFiles(courseId) {
  const out = new Map();
  const entry = ((state.raw && state.raw.snapshot) || []).find((s) => s && s.c && s.c.id === courseId);
  for (const a of (entry && entry.as) || []) {
    const text = a && typeof a.description === 'string' ? a.description : '';
    for (const m of text.matchAll(/\/files\/(\d{1,20})\b/g)) {
      if (!out.has(m[1])) out.set(m[1], { id: m[1], from: `instructions of “${String(a.name || '').slice(0, 120)}”` });
    }
  }
  return [...out.values()].slice(0, 100);
}

function ingestMaterials(body) {
  const course = courseById(body && body.courseId);
  if (!course) throw new Error('unknown class');
  const { first, need, rec } = materials.saveOutline(course, body);
  forgetConnections();
  if (first) {
    const readable = rec.files.filter((f) => !MaterialsStore.skipReason(f)).length;
    logActivity('materials-read', course.id, `Read the course materials for ${course.code}: ${rec.modules.length} modules, ${rec.pages.length} pages, ${rec.announcements.length} announcements. ${readable ? `Reading ${readable} files now.` : 'No files to read.'}`);
  }
  return { ok: true, need };
}

async function ingestMaterialFile(body) {
  const course = courseById(body && body.courseId);
  if (!course) throw new Error('unknown class');
  const { done, rec } = await materials.saveFile(course, body);
  forgetConnections();
  if (done) {
    const read = rec.files.filter((f) => f.heldVersion && f.chars > 0).length;
    const failed = rec.files.filter((f) => !MaterialsStore.skipReason(f) && !(f.chars > 0)).length;
    logActivity('materials-read', course.id, `Finished reading the files of ${course.code}: ${read} read${failed ? `, ${failed} could not be read` : ''}.`);
  }
  return { ok: true };
}

// Things you added by hand because Canvas does not list them.
let custom = loadJson(CUSTOM_FILE, {}).items || [];
const saveCustom = () => saveJson(CUSTOM_FILE, { items: custom }, 2);

function addCustom(body) {
  const name = String(body.name || '').trim().slice(0, 200);
  const courseId = Number(body.courseId);
  const due = body.due ? new Date(body.due) : null;
  if (!name) throw new Error('Give it a name.');
  if (!state.data || !state.data.courses.some((c) => c.id === courseId)) throw new Error('Pick a class.');
  if (due && Number.isNaN(due.getTime())) throw new Error('That date does not look right.');
  const origin = config.canvasOrigin;
  const url = typeof body.url === 'string' && body.url.startsWith(origin + '/') ? body.url : `${origin}/courses/${courseId}`;
  custom.push({
    id: `c-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    courseId,
    name,
    due: due ? due.toISOString() : null,
    kind: body.kind === 'extra' ? 'extra' : 'graded',
    note: String(body.note || '').trim().slice(0, 300) || null,
    url,
    createdAt: new Date().toISOString(),
  });
  saveCustom();
}

function removeCustom(id) {
  const before = custom.length;
  custom = custom.filter((c) => c.id !== id);
  if (custom.length === before) throw new Error('Unknown item.');
  saveCustom();
  if (manualDone[id]) {
    delete manualDone[id];
    saveManualDone();
  }
}

// Assignments you marked as done by hand, for when Canvas has it wrong: { id: when }.
let manualDone = loadJson(OVERRIDES_FILE, {}).done || {};
const saveManualDone = () => saveJson(OVERRIDES_FILE, { done: manualDone }, 2);

function mark(id, done) {
  const known = typeof id === 'string'
    ? custom.some((c) => c.id === id)
    : state.data && state.data.items.some((i) => i.id === id);
  if (!known) throw new Error('Unknown assignment.');
  if (done) manualDone[id] = new Date().toISOString();
  else delete manualDone[id];
  saveManualDone();
}

function accept(snapshot, warnings, extras = {}) {
  // An older copy of the extension does not send announcements or events; keep the last ones.
  const previous = state.raw || {};
  const now = new Date().toISOString();
  state.raw = {
    fetchedAt: now,
    snapshot,
    announcements: Array.isArray(extras.announcements) ? extras.announcements : previous.announcements || [],
    events: Array.isArray(extras.events) ? extras.events : previous.events || [],
    extensionVersion: extras.extensionVersion || null,
  };
  state.data = buildItems(snapshot, config.baseUrl, state.raw);
  forgetConnections();
  trackClasses(state.data.courses);
  // Once Canvas itself shows an item as done, the manual mark has served its purpose.
  let pruned = false;
  for (const item of state.data.items) {
    if (item.status !== 'todo' && manualDone[item.id]) {
      delete manualDone[item.id];
      pruned = true;
    }
  }
  if (pruned) saveManualDone();
  state.fetchedAt = state.checkedAt = now;
  state.error = null;
  state.signedOut = false;
  state.warnings = warnings;
  saveJson(RAW_FILE, state.raw);
  fs.rmSync(LEGACY_CACHE_FILE, { force: true }); // a second copy of the same data; no longer read once the line above has run
}

function fail(message, signedOut) {
  state.checkedAt = new Date().toISOString();
  state.error = message;
  state.signedOut = Boolean(signedOut);
  console.error(`[${state.checkedAt}] update failed: ${message}`);
}

// Instructions and rubrics are kept for the chat only; make sure they are plain and bounded.
function trimAssignment(a) {
  const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  return {
    ...a,
    description: text(a.description, 12000),
    rubric: (Array.isArray(a.rubric) ? a.rubric : []).slice(0, 20).map((r) => ({
      description: text(r && r.description, 300),
      long_description: text(r && r.long_description, 1500),
      points: Number.isFinite(r && r.points) ? r.points : null,
      ratings: (Array.isArray(r && r.ratings) ? r.ratings : []).slice(0, 8).map((x) => ({
        description: text(x && x.description, 300),
        long_description: text(x && x.long_description, 600),
        points: Number.isFinite(x && x.points) ? x.points : null,
      })),
    })),
  };
}

// What each assignment asks for, by assignment id. Empty until the extension has sent it.
function assignmentDetails() {
  const out = new Map();
  for (const { as } of (state.raw && state.raw.snapshot) || []) {
    for (const a of as || []) {
      if (!a) continue;
      out.set(a.id, {
        description: typeof a.description === 'string' ? a.description : '',
        rubric: Array.isArray(a.rubric) ? a.rubric : [],
        attempts: Number.isFinite(a.allowed_attempts) ? a.allowed_attempts : null,
        // False while Chrome still runs an extension from before instructions were read.
        known: typeof a.description === 'string',
      });
    }
  }
  return out;
}

// Validate what the extension sent before using it.
function ingest(body) {
  if (body && body.error) {
    fail(String(body.message || body.error).slice(0, 300), body.error === 'signed_out');
    return;
  }
  if (!body || !Array.isArray(body.snapshot)) throw new Error('bad snapshot');
  const snapshot = body.snapshot
    .filter((x) => x && x.c && Number.isFinite(x.c.id))
    .map((x) => ({ c: x.c, groups: Array.isArray(x.groups) ? x.groups : [], as: (Array.isArray(x.as) ? x.as : []).filter(Boolean).map(trimAssignment) }));
  // A class Canvas would not open this time (see the warnings) keeps what the last sync had,
  // rather than vanishing from the dashboard and being logged as dropped.
  for (const id of (Array.isArray(body.failed) ? body.failed : []).slice(0, 100)) {
    const last = state.raw && state.raw.snapshot.find((x) => x.c.id === id);
    if (last && !snapshot.some((x) => x.c.id === id)) snapshot.push(last);
  }
  const warnings = (Array.isArray(body.warnings) ? body.warnings : []).map((w) => String(w).slice(0, 300)).slice(0, 20);
  const cap = (list, n) => (Array.isArray(list) ? list.slice(0, n) : undefined);
  accept(snapshot, warnings, {
    announcements: cap(body.announcements, 300),
    events: cap(body.events, 1000),
    extensionVersion: typeof body.extensionVersion === 'string' ? body.extensionVersion.slice(0, 20) : null,
  });
}

function customItems() {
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

// Every run of the Claude CLI is logged with what it used (see /usage).
const usage = new Usage({ file: USAGE_FILE, load: loadJson, save: saveJson });
const onUsage = (kind, used) => usage.record(kind, used);

// Which model does what. Never the CLI's own default: that is its largest model, which costs about
// twice as much per chat question and is not needed for any of this.
const setting = (name, fallback) => process.env[name] || fileEnv[name] || fallback;

// The chat on the dashboard: the Claude CLI, reading an export of everything above.
const chat = new Chat({
  dir: CHAT_DIR,
  bin: setting('CLAUDE_BIN', null),
  model: setting('CHAT_MODEL', 'sonnet'),
  // How long it thinks before answering. Low misread dates and letter-grade cutoffs often enough
  // to matter; medium takes a little longer and gets them right.
  effort: setting('CHAT_EFFORT', 'medium'),
  onUsage,
  context: () =>
    buildContext({
      data: state.data,
      rawAnnouncements: (state.raw && state.raw.announcements) || [],
      details: assignmentDetails(),
      custom: customItems(),
      manualDone,
      syllabi,
      materials,
      connections: connectionsOf,
      activity,
      fetchedAt: state.fetchedAt,
      error: state.error,
      signedOut: state.signedOut,
    }),
});

// The short summaries on the dashboard: the same CLI, given one text at a time and no tools.
const summaries = new Summaries({
  file: SUMMARY_FILE,
  dir: SUMMARY_DIR,
  bin: setting('CLAUDE_BIN', null),
  // The smallest model: a summary is a few sentences, and Haiku writes it in half the time for a third of the cost.
  model: setting('SUMMARY_MODEL', 'haiku'),
  onUsage,
  load: loadJson,
  save: saveJson,
});

// The grade worked out from the gradebook and the syllabus's own breakdown. The CLI reads each
// syllabus once, with time to think; the arithmetic is done in lib/grades.js.
const grades = new Grades({
  file: GRADE_FILE,
  ask: (prompt, options) => summaries.turn(prompt, options),
  model: setting('GRADE_MODEL', 'sonnet'),
  load: loadJson,
  save: saveJson,
});

// One class's gradebook as Canvas delivered it.
const gradebookEntry = (courseId) => ((state.raw && state.raw.snapshot) || []).find((s) => s && s.c && s.c.id === courseId) || null;
const calculatedGrade = (courseId) => grades.view(courseId, gradebookEntry(courseId), syllabi.text(courseId));

// ----- what the rest of each class says about an assignment (lib/connections.js) -----
// An assignment in Canvas is often an empty gradebook column, while the syllabus says what to do
// and an announcement from weeks ago gives the deadline and the form to fill in. Nothing is
// asked of an AI for this: it is worked out here when first needed, and again after a sync or
// when a syllabus, a class's materials or a grade scheme changes.
let known = { classes: new Map(), items: new Map() };
function forgetConnections() {
  known = { classes: new Map(), items: new Map() };
}

// Everything one class holds, cut into passages: its syllabus, every announcement of the term
// (once its materials were read; the last three weeks until then), pages, files, modules, events.
function classKnowledge(course) {
  if (!known.classes.has(course.id)) {
    const rec = materials.record(course.id);
    const recent = ((state.raw && state.raw.announcements) || []).filter((a) => a && a.context_code === `course_${course.id}`);
    const announcements = allAnnouncements(rec && rec.announcements, recent);
    const items = state.data.items.filter((i) => i.courseId === course.id);
    const sources = courseSources({
      syllabus: { text: syllabi.text(course.id) || '', url: `${course.url}/assignments/syllabus` },
      announcements,
      pages: (rec && rec.pages) || [],
      files: ((rec && rec.files) || []).map((f) => ({ id: f.id, name: f.name, from: f.from, updatedAt: f.updatedAt,
        url: `${course.url}/files/${f.id}`, text: f.chars > 0 ? materials.text(course.id, f.id) || '' : '' })),
      modules: (rec && rec.modules) || [],
      events: (state.data.events || []).filter((e) => e.courseId === course.id),
    });
    const kept = grades.schemes[String(course.id)];
    known.classes.set(course.id, { items, sources, options: { aliases: schemeAliases(kept && kept.scheme), term: termOf(items, announcements) } });
  }
  return known.classes.get(course.id);
}

// What the class says about one assignment: { passages, dates, due, links }, or null.
// Null for an item added by hand: it is not Canvas's, so nothing in Canvas is about it by name.
function connectionsOf(item) {
  if (!item || item.custom || !state.data) return null;
  if (!known.items.has(item.id)) {
    const course = state.data.courses.find((c) => c.id === item.courseId);
    let found = null;
    try {
      if (course) {
        const k = classKnowledge(course);
        found = connect(item, k.items, k.sources, k.options);
      }
    } catch (err) {
      console.error(`Could not connect “${item.name}” to its class: ${err.message}`); // the dashboard works without it
    }
    known.items.set(item.id, found);
  }
  return known.items.get(item.id);
}

// Announcements as Canvas delivered them (with their full text), by id.
function rawAnnouncements() {
  return new Map(((state.raw && state.raw.announcements) || []).filter(Boolean).map((a) => [String(a.id), a]));
}

function payload() {
  const raw = rawAnnouncements();
  const now = Date.now();
  return {
    baseUrl: config.baseUrl,
    mode: 'extension',
    needsSetup: !state.data,
    signedOut: state.signedOut,
    fetchedAt: state.fetchedAt,
    checkedAt: state.checkedAt,
    pollMinutes: config.pollMinutes,
    error: state.error,
    warnings: state.warnings,
    extensionPath: EXTENSION_DIR,
    chatReady: Boolean(chat.bin()),
    manualDone: Object.keys(manualDone).map((k) => (/^\d+$/.test(k) ? Number(k) : k)),
    // True when Chrome is still running an older copy of the extension than the one in ./extension.
    extensionOutdated: Boolean(state.raw) && state.raw.extensionVersion !== extensionVersion(),
    courses: state.data
      ? state.data.courses.map((c) => {
          const known = (classes && classes[c.id]) || {};
          return {
            ...c,
            syllabus: syllabi.summary(c.id),
            // How much of the class's modules and files has been read for the chat.
            materials: materials.summary(c.id),
            // Easel's own calculation, next to the grade Canvas reports in `score`.
            calculated: calculatedGrade(c.id),
            // Added since Easel started watching, within the last 3 weeks.
            isNew: !known.baseline && Boolean(known.firstSeen) && Date.now() - Date.parse(known.firstSeen) < 21 * 24 * 3600 * 1000,
          };
        })
      : [],
    activity: activity.slice(0, 40),
    items: state.data ? [...state.data.items.map((i) => (i.due || i.status !== 'todo' ? i : withFoundDate(i, connectionsOf(i), now))), ...customItems()] : [],
    // Each with its summary, once one has been written for the text it has now.
    announcements: ((state.data && state.data.announcements) || []).map((a) => {
      const full = raw.get(String(a.id));
      return { ...a, summary: full ? summaries.announcement(full) : null };
    }),
    events: (state.data && state.data.events) || [],
  };
}

// Sent with every answer. The page may only talk to this server, may not be shown inside another
// site's frame, and nothing it serves is ever guessed to be a different type than it says.
const SECURITY_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
};

function send(res, status, body, type = 'application/json', extra = {}) {
  res.writeHead(status, { 'Content-Type': type, ...SECURITY_HEADERS, ...extra });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function assignmentInput(id) {
  const item = [...(state.data?.items || []), ...customItems()].find((i) => String(i.id) === id);
  if (!item) return null;
  const course = state.data.courses.find((c) => c.id === item.courseId);
  if (!course) return null; // added by hand for a class that has since left Canvas
  const raw = state.raw?.snapshot.find((s) => s.c.id === item.courseId)?.as.find((a) => a.id === item.id) || {};
  let packet = null;
  if (!item.custom) {
    try { packet = JSON.parse(fs.readFileSync(path.join(PACKET_DIR, `${item.courseId}-${item.id}.json`), 'utf8')); }
    catch { /* use snapshot until the extension collects the materials */ }
  }
  return { item, course, raw, packet, syllabus: syllabi.text(course.id), syllabusInfo: syllabi.summary(course.id),
    announcements: (state.raw?.announcements || []).filter((a) => a.context_code === `course_${course.id}`),
    fetchedAt: state.fetchedAt, syncError: state.error, found: connectionsOf(item) };
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (d) => {
      size += d.length;
      if (size <= limit) return chunks.push(d);
      // Stop keeping it, but let the rest arrive so the caller still gets an answer.
      chunks.length = 0;
      reject(new Error('That is too large.'));
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Started by the Chrome extension's toolbar button (through host/host.js), the
// server switches itself off once the last dashboard tab is closed. Started by
// hand with "npm start", it keeps running.
const AUTO_EXIT = process.argv.includes('--auto-exit');
const livePages = new Set();
let exitTimer = null;

function scheduleExit(seconds, why) {
  if (!AUTO_EXIT) return;
  clearTimeout(exitTimer);
  exitTimer = setTimeout(() => {
    if (livePages.size) return;
    console.log(`[${new Date().toISOString()}] ${why}; shutting down.`);
    process.exit(0);
  }, seconds * 1000);
}

// What the extension delivers. Each handler returns the JSON to answer with.
const EXTENSION_ROUTES = new Map([
  ['/api/ingest', async (req) => {
    ingest(JSON.parse(await readBody(req, 8 * 1024 * 1024)));
    // Tell the extension which version is on disk so it can reload itself after an
    // update, and which classes still need their syllabus read (new ones, or a daily re-check).
    const ids = state.data && !state.error ? state.data.courses.map((c) => c.id) : [];
    const needSyllabus = syllabi.wanted(ids);
    // The same for course materials: classes not read yet or due a re-check, and files still missing.
    const needMaterials = materials.wanted(ids, linkedFiles);
    return { ok: true, extensionVersion: extensionVersion(), needSyllabus, needMaterials };
  }],
  ['/api/materials', async (req) => ingestMaterials(JSON.parse(await readBody(req, 16 * 1024 * 1024)))],
  ['/api/material-file', async (req) => ingestMaterialFile(JSON.parse(await readBody(req, 48 * 1024 * 1024)))],
  ['/api/syllabus', async (req) => {
    await ingestSyllabus(JSON.parse(await readBody(req, 48 * 1024 * 1024)));
    return { ok: true };
  }],
  ['/api/assignment-materials', async (req) => {
    const packet = validatePacket(JSON.parse(await readBody(req, 48 * 1024 * 1024)));
    const input = assignmentInput(String(packet.assignmentId));
    if (!input || input.item.courseId !== packet.courseId) throw new Error('Unknown assignment or course. Refresh the dashboard first.');
    saveJson(path.join(PACKET_DIR, `${packet.courseId}-${packet.assignmentId}.json`), packet);
    return { ok: true };
  }],
]);

const server = http.createServer(async (req, res) => {
  // Local-only: refuse anything not addressed to this machine (DNS rebinding).
  const hosts = [`localhost:${config.port}`, `127.0.0.1:${config.port}`];
  if (!hosts.includes(req.headers.host)) return send(res, 403, { error: 'forbidden' });

  const url = new URL(req.url, `http://${req.headers.host}`);
  const origin = req.headers.origin || '';
  const fromPage = hosts.some((h) => origin === `http://${h}`);
  const fromExtension = Boolean(config.extensionOrigin) && origin === config.extensionOrigin;

  try {
    if (EXTENSION_ROUTES.has(url.pathname)) {
      // Only our own extension may deliver data.
      if (!fromExtension) return send(res, 403, { error: 'forbidden' });
      const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'content-type' };
      if (req.method === 'OPTIONS') return send(res, 204, '', 'text/plain', cors);
      if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' }, 'application/json', cors);
      try {
        return send(res, 200, await EXTENSION_ROUTES.get(url.pathname)(req), 'application/json', cors);
      } catch (err) {
        return send(res, 400, { error: err.message }, 'application/json', cors);
      }
    }
    // Summaries start the CLI, so like the chat they are only written for the dashboard page itself.
    const summaryRoute = /^\/api\/assignments\/([a-zA-Z0-9-]+)\/summary$/.exec(url.pathname);
    if (summaryRoute && req.method === 'POST') {
      if (!fromPage) return send(res, 403, { error: 'forbidden' });
      const input = assignmentInput(summaryRoute[1]);
      if (!input) return send(res, 404, { error: 'Assignment not found. Refresh the dashboard.' });
      const { source, hasInstructions } = buildAssignmentPrompt(input, { attachments: false });
      // Nothing to summarise: added by hand, or Canvas holds no instructions for it.
      if (input.item.custom || !hasInstructions) return send(res, 200, { empty: true });
      const body = JSON.parse((await readBody(req, 4096)) || '{}');
      const have = summaries.assignment(input.item.id, source);
      // `cachedOnly` asks what is on file without starting anything.
      if (have || body.cachedOnly) return send(res, 200, have || { pending: true });
      if (!summaries.available()) return send(res, 200, { unavailable: true });
      try {
        return send(res, 200, await summaries.assignmentSummary(input.item.id, source));
      } catch (err) {
        return send(res, 200, { error: err.message });
      }
    }
    // Reads one class's grading scheme from its syllabus (the first time, or after a change) and answers with the calculation.
    if (req.method === 'POST' && url.pathname === '/api/grades') {
      if (!fromPage) return send(res, 403, { error: 'forbidden' });
      const body = JSON.parse(await readBody(req, 4096));
      const course = ((state.data && state.data.courses) || []).find((c) => c.id === Number(body.id));
      if (!course) return send(res, 404, { error: 'Class not found. Refresh the dashboard.' });
      if (!summaries.available()) return send(res, 200, { calculated: calculatedGrade(course.id), unavailable: true });
      try {
        const calculated = await grades.read(course.id, course.code, gradebookEntry(course.id), syllabi.text(course.id));
        forgetConnections(); // a scheme just read may name an assignment the way the syllabus does
        return send(res, 200, { calculated });
      } catch (err) {
        return send(res, 200, { calculated: calculatedGrade(course.id), error: err.message });
      }
    }
    if (req.method === 'POST' && url.pathname === '/api/summaries/announcements') {
      if (!fromPage) return send(res, 403, { error: 'forbidden' });
      const body = JSON.parse(await readBody(req, 64 * 1024));
      if (!summaries.available()) return send(res, 200, { summaries: {}, unavailable: true });
      const raw = rawAnnouncements();
      const codes = new Map(((state.data && state.data.courses) || []).map((c) => [`course_${c.id}`, c.code]));
      const wanted = (Array.isArray(body.ids) ? body.ids : []).slice(0, 60).map((id) => raw.get(String(id))).filter(Boolean)
        .map((a) => ({ id: String(a.id), course: codes.get(a.context_code) || '', title: a.title, postedAt: a.posted_at, text: a.text }));
      return send(res, 200, await summaries.announcements(wanted));
    }
    // What a score on one assignment would do to the grade of its class. Arithmetic only (lib/grades.js): nothing is asked of the CLI.
    const whatIfRoute = /^\/api\/assignments\/([a-zA-Z0-9-]+)\/what-if$/.exec(url.pathname);
    if (whatIfRoute && req.method === 'POST') {
      const item = (state.data?.items || []).find((i) => String(i.id) === whatIfRoute[1]);
      const course = item && state.data.courses.find((c) => c.id === item.courseId);
      if (!course) return send(res, 404, { error: 'Assignment not found. Refresh the dashboard.' });
      const body = JSON.parse((await readBody(req, 4096)) || '{}');
      const score = typeof body.score === 'number' && body.score >= 0 && body.score <= 1e6 ? body.score : null;
      return send(res, 200, { whatIf: grades.whatIf(course.id, gradebookEntry(course.id), syllabi.text(course.id), item.id, score, course.score) });
    }
    const assignmentRoute = /^\/api\/assignments\/([a-zA-Z0-9-]+)\/(prompt|package)$/.exec(url.pathname);
    if (assignmentRoute && req.method === 'GET') {
      const input = assignmentInput(assignmentRoute[1]);
      if (!input) return send(res, 404, { error: 'Assignment not found. Refresh the dashboard.' });
      const wantsFiles = assignmentRoute[2] === 'package';
      const result = buildAssignmentPrompt(input, { attachments: wantsFiles });
      if (wantsFiles) {
        const bytes = zip(result.files);
        res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${result.filename}"`,
          'Content-Length': bytes.length, ...SECURITY_HEADERS });
        return res.end(bytes);
      }
      const { files, source, hasInstructions, ...view } = result;
      return send(res, 200, view);
    }
    const syllabusPage = /^\/syllabus\/(\d+)$/.exec(url.pathname);
    if (req.method === 'GET' && syllabusPage) {
      const text = syllabi.text(Number(syllabusPage[1]));
      if (text == null) return send(res, 404, 'No syllabus logged for this class yet.', 'text/plain; charset=utf-8');
      return send(res, 200, text, 'text/plain; charset=utf-8');
    }
    if (req.method === 'GET' && url.pathname === '/') {
      return send(res, 200, fs.readFileSync(INDEX_FILE, 'utf8'), 'text/html; charset=utf-8');
    }
    if (req.method === 'GET' && url.pathname === '/assignment-panel.js') {
      return send(res, 200, fs.readFileSync(path.join(ROOT, 'public', 'assignment-panel.js'), 'utf8'), 'text/javascript; charset=utf-8');
    }
    if (req.method === 'GET' && url.pathname === '/go') {
      // Canvas links go through this hop. Chrome hands a clicked link straight to an
      // installed "Canvas" web app; a page that then moves itself to Canvas stays in a normal tab.
      const to = url.searchParams.get('u') || '';
      if (!to.startsWith(config.canvasOrigin + '/')) return send(res, 400, 'Not a Canvas link.', 'text/plain; charset=utf-8');
      const target = JSON.stringify(to).replace(/</g, '\\u003c');
      return send(
        res,
        200,
        `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Opening Canvas…</title>` +
          `<body style="font:15px system-ui;padding:24px;color:#666">Opening Canvas… <a id="a">Continue</a>` +
          `<script>const u=${target};document.getElementById('a').href=u;location.replace(u);</script>`,
        'text/html; charset=utf-8'
      );
    }
    if (req.method === 'GET' && url.pathname === '/api/usage') {
      return send(res, 200, usage.report());
    }
    if (req.method === 'GET' && url.pathname === '/usage') {
      return send(res, 200, usage.text(), 'text/plain; charset=utf-8');
    }
    if (req.method === 'GET' && url.pathname === '/api/ping') {
      // The extension reads the school's Canvas address from here, so it is only ever set in .env.
      return send(res, 200, { ok: true, app: 'easel', canvas: config.canvasOrigin });
    }
    if (req.method === 'GET' && url.pathname === '/api/live') {
      // Every open dashboard tab holds one of these connections; it drops the moment the tab closes.
      res.writeHead(200, { 'Content-Type': 'text/event-stream', ...SECURITY_HEADERS, Connection: 'keep-alive' });
      res.write('retry: 2000\n\n');
      livePages.add(res);
      clearTimeout(exitTimer);
      const beat = setInterval(() => res.write(': still here\n\n'), 25000);
      req.on('close', () => {
        clearInterval(beat);
        livePages.delete(res);
        // A short grace period so reloading the tab does not switch Easel off.
        if (!livePages.size) scheduleExit(12, 'Last dashboard tab closed');
      });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/data') {
      return send(res, 200, payload());
    }
    if (req.method === 'POST' && url.pathname === '/api/mark') {
      if (!fromPage) return send(res, 403, { error: 'forbidden' });
      const body = JSON.parse(await readBody(req, 4096));
      mark(typeof body.id === 'string' ? body.id : Number(body.id), Boolean(body.done));
      return send(res, 200, payload());
    }
    if (req.method === 'POST' && url.pathname === '/api/custom') {
      if (!fromPage) return send(res, 403, { error: 'forbidden' });
      const body = JSON.parse(await readBody(req, 4096));
      if (body.remove) removeCustom(String(body.remove));
      else addCustom(body);
      return send(res, 200, payload());
    }
    if (req.method === 'POST' && url.pathname === '/api/chat') {
      if (!fromPage) return send(res, 403, { error: 'forbidden' });
      const body = JSON.parse(await readBody(req, 256 * 1024));
      if (!state.data) return send(res, 400, { error: 'There is no Canvas data to ask about yet. Wait for the first sync.' });
      // The answer is streamed back as one JSON object per line.
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', ...SECURITY_HEADERS });
      const stop = new AbortController();
      res.on('close', () => {
        if (!res.writableFinished) stop.abort(); // the tab went away or pressed Stop
      });
      await chat.ask(body, (event) => !res.writableEnded && res.write(JSON.stringify(event) + '\n'), stop.signal);
      return res.end();
    }
    send(res, 404, { error: 'not found' });
  } catch (err) {
    if (res.headersSent) return res.end();
    send(res, 400, { error: err.message });
  }
});

server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE'
    ? `Port ${config.port} is already in use. Easel is probably running already: open http://localhost:${config.port}`
    : `Could not start: ${err.message}`);
  process.exit(1);
});

server.listen(config.port, '127.0.0.1', () => {
  console.log(`Easel running at http://localhost:${config.port}`);
  console.log('Canvas data is delivered by the Chrome extension in ./extension.');
  if (AUTO_EXIT) {
    console.log('Started from the extension: will switch off when the last dashboard tab closes.');
    scheduleExit(60, 'No dashboard tab opened');
  }
});
