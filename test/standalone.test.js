// The parts of Easel that run inside the extension with no server: the classifier where an
// extension page loads it, the To Do lists, what is kept between syncs, and the whole path
// from a (fake) Canvas to those lists without anything on localhost.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { todoView } = require('../extension/lib/todo');
const { canvasFromInput, acceptSnapshot } = require('../extension/lib/raw');

const EXT = path.join(__dirname, '..', 'extension');
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');
const plain = (value) => JSON.parse(JSON.stringify(value));
const base = 'https://canvas.example.edu';

const NOW = Date.parse('2026-12-01T18:00:00Z');
const at = (hours) => new Date(NOW + hours * 3600e3).toISOString();
const item = (id, extra = {}) => ({ id, courseId: 10, name: `Item ${id}`, kind: 'graded', status: 'todo', points: 10, due: null, ...extra });

test('the classifier is one file: the server and an extension page get the same answer from it', () => {
  // An extension page loads these as plain scripts, one after the other, with no `module` and no `require`.
  const page = vm.createContext({ URL });
  for (const file of ['lib/classify.js', 'lib/todo.js', 'lib/raw.js']) vm.runInContext(read(file), page, { filename: file });
  assert.equal(typeof page.buildItems, 'function');
  assert.equal(typeof page.todoView, 'function');
  assert.equal(typeof page.canvasFromInput, 'function');

  const snapshot = [{
    c: { id: 10, name: 'Intro Biology', course_code: 'BIO 101', apply_assignment_group_weights: true, score: 91.5 },
    groups: [{ id: 1, name: 'Homework', group_weight: 100 }],
    as: [
      { id: 1, name: 'Essay', points_possible: 20, assignment_group_id: 1, due_at: at(30), html_url: `${base}/courses/10/assignments/1`, submission_types: ['online_upload'] },
      { id: 2, name: 'Extra credit: museum visit', points_possible: 5, assignment_group_id: 1 },
      { id: 3, name: 'Survey', points_possible: 0, assignment_group_id: 1, due_at: at(50) },
    ],
  }];
  const extras = { announcements: [{ id: 7, context_code: 'course_10', title: 'Exam moved', text: 'The midterm is now due Friday at 5pm.', posted_at: at(-5) }], events: [] };
  const inPage = plain(vm.runInContext('buildItems', page)(snapshot, base, extras));
  assert.deepEqual(inPage, require('../lib/classify').buildItems(snapshot, base, extras));
  assert.deepEqual(inPage.items.map((i) => i.kind), ['graded', 'extra', 'ungraded']);
  // The file stays free of anything only Node or only Chrome has.
  assert.doesNotMatch(read('lib/classify.js'), /\brequire\(|\bchrome\.|\bprocess\.|\bBuffer\b/);
});

test('to do: every item lands on the list the dashboard would put it on', () => {
  const data = {
    items: [
      item(1, { name: 'Due tomorrow', due: at(20) }),
      item(2, { name: 'Late, still open', due: at(-30) }),
      item(3, { name: 'Late, closed', due: at(-30), locked: true }),
      item(4, { name: 'Late, on paper', due: at(-30), inPerson: true }),
      item(5, { name: 'Never dated', kind: 'extra' }),
      item(6, { name: 'Never dated column', inPerson: true }),
      item(7, { name: 'Optional reading', kind: 'ungraded', why: 'Worth 0 points', due: at(40) }),
      item(8, { name: 'Handed in already', status: 'submitted', due: at(21) }),
      item(9, { name: 'Graded last week', status: 'graded', due: at(-200) }),
      item(10, { name: 'Late, marked by hand', due: at(-10) }),
      item(11, { name: 'Lab 4 due', due: at(60), points: 0, reminderFor: 'Lab 4' }),
      item(12, { name: 'Due in three days', due: at(72) }),
    ],
    events: [
      { id: 1, courseId: 10, title: 'Midterm exam', start: at(22), key: true, url: `${base}/calendar` },
      { id: 2, courseId: 10, title: 'Office hours', start: at(23), key: false, url: `${base}/calendar` },
      { id: 3, courseId: 10, title: 'Old exam', start: at(-100), key: true, url: `${base}/calendar` },
    ],
  };
  const view = todoView(data, { now: NOW, manualDone: [10] });
  const names = (list) => list.map((i) => i.name);
  assert.deepEqual(names(view.overdue), ['Late, still open']);
  assert.deepEqual(names(view.marked), ['Late, marked by hand']);
  assert.deepEqual(names(view.nodate), ['Never dated']);
  assert.deepEqual(view.days.map((d) => names(d.items)), [['Due tomorrow', 'Handed in already', 'Midterm exam'], ['Due in three days']]);
  assert.deepEqual(view.hidden.map((x) => [x.item.name, x.reason]), [
    ['Never dated column', 'Gradebook column with no date and nothing to submit online'],
    ['Office hours', 'Calendar event, not an assignment'],
    ['Optional reading', 'Worth 0 points'],
    ['Lab 4 due', 'Date placeholder; the date is shown on “Lab 4”'],
  ]);
  // Counted: what is still left to do. Not the exam on the calendar, not what is handed in.
  assert.deepEqual(view.counts, { overdue: 1, todo: 2, dueToday: 0, dueWeek: 2, extraCredit: 1 });
  // Days are local midnights, in order.
  assert.ok(view.days[0].day < view.days[1].day && new Date(view.days[0].day).getHours() === 0);
  // Nothing is marked by hand unless told so.
  assert.deepEqual(names(todoView(data, { now: NOW }).overdue), ['Late, still open', 'Late, marked by hand']);
});

test('a Canvas address is reduced to its https origin, or refused', () => {
  assert.equal(canvasFromInput('utexas.instructure.com/courses/123?x=1'), 'https://utexas.instructure.com');
  assert.equal(canvasFromInput('  https://canvas.school.edu/ '), 'https://canvas.school.edu');
  for (const bad of ['', null, 'http://canvas.school.edu', 'localhost', 'javascript:alert(1)', 'file:///etc/passwd', 'not an address']) {
    assert.equal(canvasFromInput(bad), null, String(bad));
  }
});

test('what is kept between syncs: bounded, and a class Canvas would not open keeps its last data', () => {
  const entry = (id, as = []) => ({ c: { id, name: `Class ${id}` }, groups: [], as });
  const first = acceptSnapshot(null, base, { snapshot: [entry(1, [{ id: 5 }]), entry(2)], announcements: [{ id: 1 }], events: [{ id: 2 }], warnings: [], failed: [] }, 'T1');
  assert.deepEqual(first, { canvas: base, fetchedAt: 'T1', snapshot: [entry(1, [{ id: 5 }]), entry(2)], announcements: [{ id: 1 }], events: [{ id: 2 }], warnings: [] });

  const second = acceptSnapshot(first, base, { snapshot: [entry(2), { broken: true }, null], failed: [1, 99], warnings: ['Class 1: Canvas answered 500', 'x'.repeat(999)] }, 'T2');
  assert.deepEqual(second.snapshot.map((x) => x.c.id), [2, 1]);
  assert.deepEqual(second.snapshot[1].as, [{ id: 5 }]);
  assert.equal(second.fetchedAt, 'T2');
  // An older collector that sends no announcements keeps the last ones.
  assert.deepEqual(second.announcements, [{ id: 1 }]);
  assert.equal(second.warnings[1].length, 300);

  // A different school: nothing is carried over.
  const moved = acceptSnapshot(first, 'https://other.instructure.com', { snapshot: [entry(2)], failed: [1] }, 'T3');
  assert.deepEqual(moved.snapshot.map((x) => x.c.id), [2]);
  assert.deepEqual(moved.announcements, []);
  assert.throws(() => acceptSnapshot(first, base, { error: 'signed_out' }, 'T4'), /bad snapshot/);
});

// The extension's background scripts in one scope, the way Chrome runs them, against a fake Canvas.
function background(routes) {
  const calls = [];
  const kept = new Map();
  const onMessage = [];
  const listener = () => ({ addListener() {} });
  const chrome = {
    runtime: { onInstalled: listener(), onStartup: listener(), onMessage: { addListener: (fn) => onMessage.push(fn) }, getManifest: () => ({ version: 'test' }), id: 'easel', getURL: (p) => `chrome-extension://easel/${p}` },
    alarms: { onAlarm: listener(), create() {} },
    action: { onClicked: listener() },
    storage: { local: {
      get: async (keys) => Object.fromEntries([].concat(keys).filter((k) => kept.has(k)).map((k) => [k, JSON.parse(kept.get(k))])),
      set: async (values) => { for (const [k, v] of Object.entries(values)) kept.set(k, JSON.stringify(v)); },
    } },
  };
  const fetch = async (url, options = {}) => {
    calls.push(url);
    assert.equal(options.method, undefined, 'Canvas is only ever read with GET');
    const route = Object.keys(routes).find((r) => url === base + r);
    if (!route) return new Response('not found', { status: 404 });
    return typeof routes[route] === 'function' ? routes[route]() : new Response(JSON.stringify(routes[route]), { headers: { 'Content-Type': 'application/json' } });
  };
  // The background script brings in the others itself with importScripts, as it does in Chrome.
  // Loading them into one scope also proves no two of them define the same name.
  const defined = new Map(); // a name -> the function or value a file gave it
  const run = (file) => {
    vm.runInContext(read(file), context, { filename: file });
    for (const name of Object.getOwnPropertyNames(context)) {
      if (given.has(name)) continue;
      if (defined.has(name)) assert.equal(context[name], defined.get(name), `${name} is defined a second time by ${file}`);
      else defined.set(name, context[name]);
    }
  };
  const context = vm.createContext({ chrome, fetch, importScripts: (...files) => files.forEach(run), URL, Response, console, setTimeout, AbortSignal, btoa, Uint8Array });
  const given = new Set(Object.getOwnPropertyNames(context));
  run('background.js');
  // Resolves with the answer, or with undefined when no listener took the message.
  const send = (msg, sender) => new Promise((resolve) => {
    const taken = onMessage.map((fn) => fn(msg, sender, (answer) => resolve(plain(answer)))).some((r) => r === true);
    if (!taken) resolve(undefined);
  });
  const stored = (key) => (kept.has(key) ? JSON.parse(kept.get(key)) : null);
  return { calls, send, stored };
}

const page = { id: 'easel', url: 'chrome-extension://easel/standalone/todo.html' };
const coursesPath = '/api/v1/courses?enrollment_state=active&include[]=term&include[]=total_scores&per_page=100';

test('no server: Canvas is read, kept in the extension, and turned into the To Do lists', async () => {
  const soon = new Date(Date.now() + 26 * 3600e3).toISOString();
  const ext = background({
    [coursesPath]: [{ id: 10, name: 'Intro Biology', course_code: 'BIO 101', enrollments: [{ type: 'student', computed_current_score: 88 }] }],
    '/api/v1/courses/10/assignment_groups?per_page=100': [{ id: 1, name: 'Labs', group_weight: 0 }],
    '/api/v1/courses/10/assignments?include[]=submission&include[]=checkpoints&per_page=100': [
      { id: 100, name: 'Lab report', points_possible: 50, due_at: soon, assignment_group_id: 1, html_url: `${base}/courses/10/assignments/100`, submission_types: ['online_upload'], description: '<p>Write it up.</p><script>alert(1)</script>' },
      { id: 101, name: 'Extra credit quiz', points_possible: 5, assignment_group_id: 1, submission_types: ['online_quiz'] },
    ],
  });
  const status = await ext.send({ type: 'standalone-sync', canvas: 'canvas.example.edu/courses/10' }, page);
  assert.equal(status.ok, true);
  assert.deepEqual(ext.stored('standalone.status'), status);

  // Everything asked for went to Canvas. Nothing went to the dashboard on localhost.
  assert.ok(ext.calls.length >= 3 && ext.calls.every((url) => url.startsWith(base + '/')), ext.calls.join('\n'));

  const raw = ext.stored('standalone.raw');
  assert.equal(raw.canvas, base);
  assert.equal(raw.snapshot[0].as[0].description, 'Write it up.');
  // What the page does with it.
  const data = require('../extension/lib/classify').buildItems(raw.snapshot, raw.canvas, raw);
  const view = todoView(data, { now: Date.now() });
  assert.deepEqual(view.days.map((d) => d.items.map((i) => i.name)), [['Lab report']]);
  assert.deepEqual(view.nodate.map((i) => [i.name, i.kind]), [['Extra credit quiz', 'extra']]);
  assert.equal(view.days[0].items[0].url, `${base}/courses/10/assignments/100`);
  // One sync of one small class: far inside what chrome.storage.local allows (10 MB).
  assert.ok(JSON.stringify(raw).length < 5000);
});

test('no server: a failed read keeps the last data and says why', async () => {
  let signedIn = true;
  const ext = background({
    [coursesPath]: () => (signedIn
      ? new Response(JSON.stringify([{ id: 10, name: 'Intro Biology', enrollments: [{ type: 'student' }] }]), { headers: { 'Content-Type': 'application/json' } })
      : new Response('', { status: 401 })),
    '/api/v1/courses/10/assignment_groups?per_page=100': [],
    '/api/v1/courses/10/assignments?include[]=submission&include[]=checkpoints&per_page=100': [{ id: 1, name: 'Essay', points_possible: 10 }],
  });
  assert.equal((await ext.send({ type: 'standalone-sync', canvas: base }, page)).ok, true);
  const before = ext.stored('standalone.raw');
  signedIn = false;
  const status = await ext.send({ type: 'standalone-sync', canvas: base }, page);
  assert.deepEqual([status.ok, status.signedOut, status.error], [false, true, 'Chrome is signed out of Canvas.']);
  assert.deepEqual(ext.stored('standalone.raw'), before);
});

test('no server: only the extension\'s own preview page may ask, and only for an https address', async () => {
  const ext = background({});
  const ask = { type: 'standalone-sync', canvas: base };
  // The dashboard on localhost, another extension, a page elsewhere in this extension: not answered.
  assert.equal(await ext.send(ask, { id: 'easel', url: 'http://localhost:4747/' }), undefined);
  assert.equal(await ext.send(ask, { id: 'someone-else', url: page.url }), undefined);
  assert.equal(await ext.send(ask, { id: 'easel', url: 'chrome-extension://easel/offline.html' }), undefined);
  assert.equal(await ext.send(ask, { id: 'easel' }), undefined);
  assert.deepEqual(ext.calls, []);

  const refused = await ext.send({ type: 'standalone-sync', canvas: 'http://canvas.example.edu' }, page);
  assert.equal(refused.ok, false);
  assert.deepEqual(ext.calls, []);
  assert.equal(ext.stored('standalone.raw'), null);
  // The messages the dashboard already sends are still left to the listener in background.js.
  assert.equal(await ext.send({ type: 'nothing-known' }, page), undefined);
});
