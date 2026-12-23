// Easel's storage layer (extension-only/lib/storage.js), and what Easel knows and shows,
// kept on it (extension-only/lib/state.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromeArea, indexedArea, easelStorage, keptFiles } = require('../extension-only/lib/storage');
const { memoryArea, memoryStorage } = require('./support/memory');
const { EaselState, buildPayload, trackClasses } = require('../extension-only/lib/state');
const { Grades } = require('../extension-only/lib/grades');
const { Summaries } = require('../extension-only/lib/summaries');

const CANVAS = 'https://canvas.example.edu';
const plain = (value) => JSON.parse(JSON.stringify(value));

// ----- stand-ins for what the browser provides -----

// chrome.storage.local: values are kept as JSON, and get(null) answers with everything.
function fakeChromeStorage() {
  const held = new Map();
  const list = (keys) => (keys == null ? [...held.keys()] : [].concat(keys));
  return {
    held,
    get: async (keys) => Object.fromEntries(list(keys).filter((k) => held.has(k)).map((k) => [k, JSON.parse(held.get(k))])),
    set: async (values) => { for (const [k, v] of Object.entries(values)) held.set(k, JSON.stringify(v)); },
    remove: async (keys) => { for (const k of list(keys)) held.delete(k); },
  };
}

// IndexedDB, as far as the wrapper uses it: requests that answer later through onsuccess,
// transactions that complete after their request, a database made on first open.
function fakeIndexedDB() {
  const databases = new Map(); // name -> Map(store name -> Map(key -> value))
  const later = (fn) => setImmediate(fn);
  const connections = [];
  return {
    opened: 0,
    connections,
    open(name) {
      const request = { result: undefined, error: null };
      this.opened++;
      later(() => {
        const fresh = !databases.has(name);
        if (fresh) databases.set(name, new Map());
        const stores = databases.get(name);
        const db = {
          closed: false,
          objectStoreNames: { contains: (store) => stores.has(store) },
          createObjectStore: (store) => { stores.set(store, new Map()); },
          close() { db.closed = true; },
          transaction(store, mode) {
            if (db.closed) throw Object.assign(new Error('The database connection is closing.'), { name: 'InvalidStateError' });
            const data = stores.get(store);
            const tx = { error: null };
            const op = (work, writes) => {
              const req = { result: undefined, error: null };
              later(() => {
                if (writes && mode !== 'readwrite') {
                  tx.error = Object.assign(new Error('The transaction is read-only.'), { name: 'ReadOnlyError' });
                  return tx.onabort && tx.onabort();
                }
                req.result = work();
                if (req.onsuccess) req.onsuccess();
                later(() => tx.oncomplete && tx.oncomplete());
              });
              return req;
            };
            tx.objectStore = () => ({
              get: (key) => op(() => (data.has(key) ? structuredClone(data.get(key)) : undefined)),
              put: (value, key) => { const copy = structuredClone(value); return op(() => { data.set(key, copy); return key; }, true); },
              delete: (key) => op(() => { data.delete(key); }, true),
              getAllKeys: () => op(() => [...data.keys()]),
              clear: () => op(() => { data.clear(); }, true),
            });
            return tx;
          },
        };
        connections.push(db);
        request.result = db;
        if (fresh && request.onupgradeneeded) request.onupgradeneeded();
        if (request.onsuccess) request.onsuccess();
      });
      return request;
    },
  };
}

// ----- one interface, three things behind it -----

const AREAS = {
  'in memory': () => memoryArea(),
  'chrome.storage.local': () => chromeArea(fakeChromeStorage()),
  IndexedDB: () => indexedArea('easel', fakeIndexedDB()),
};

for (const [name, make] of Object.entries(AREAS)) {
  test(`storage, ${name}: what is set is what comes back, as a copy`, async () => {
    const area = make();
    assert.equal(await area.get('classes'), null);
    assert.deepEqual(await area.keys(), []);

    const value = { 10: { code: 'BIO 101', firstSeen: '2026-12-01T10:00:00.000Z', baseline: true }, list: [1, 'two', null, { three: 3.5 }], text: 'Rubric: ✓' };
    await area.set('classes', value);
    value.list.push('changed after it was kept');
    const back = await area.get('classes');
    assert.deepEqual(back.list, [1, 'two', null, { three: 3.5 }]);
    assert.equal(back.text, 'Rubric: ✓');
    back[10].code = 'changed after it was read';
    assert.equal((await area.get('classes'))[10].code, 'BIO 101');

    await area.set('activity', []);
    await area.set('status', undefined); // nothing to keep is kept as nothing
    assert.equal(await area.get('status'), null);
    assert.deepEqual((await area.keys()).sort(), ['activity', 'classes', 'status']);
    await area.set('classes', 'replaced');
    assert.equal(await area.get('classes'), 'replaced');

    await area.remove('classes');
    await area.remove('never there');
    assert.equal(await area.get('classes'), null);
    assert.deepEqual((await area.keys()).sort(), ['activity', 'status']);
    await area.clear();
    assert.deepEqual(await area.keys(), []);
    // Many at once come out whole.
    await Promise.all(Array.from({ length: 20 }, (_, n) => area.set(`k${n}`, { n })));
    assert.deepEqual((await Promise.all(Array.from({ length: 20 }, (_, n) => area.get(`k${n}`)))).map((v) => v.n), Array.from({ length: 20 }, (_, n) => n));
  });
}

test('storage: Easel keeps to its own names in chrome.storage.local', async () => {
  const local = fakeChromeStorage();
  // What the extension already keeps there today, outside Easel's prefix.
  await local.set({ lastSync: { ok: true }, 'standalone.raw': { canvas: CANVAS } });
  const area = chromeArea(local);
  const other = chromeArea(local, 'other.');
  await area.set('custom', { items: [] });
  await other.set('custom', 'someone else');
  assert.deepEqual([...local.held.keys()].sort(), ['easel.custom', 'lastSync', 'other.custom', 'standalone.raw']);
  assert.deepEqual(await area.keys(), ['custom']);
  await area.clear();
  assert.deepEqual([...local.held.keys()].sort(), ['lastSync', 'other.custom', 'standalone.raw']);
  assert.equal(await other.get('custom'), 'someone else');
});

test('storage: the database is opened once, opened again after the browser closes it, and the cache keeps bytes', async () => {
  const idb = fakeIndexedDB();
  const area = indexedArea('easel', idb);
  assert.equal(idb.opened, 0, 'not opened until something is asked of it');
  await Promise.all([area.set('raw', { snapshot: [] }), area.get('raw'), area.keys()]);
  await area.get('raw');
  assert.equal(idb.opened, 1);

  // Another tab upgrades or deletes the database: this one lets go, and the next call opens it again.
  idb.connections[0].onversionchange();
  assert.equal(idb.connections[0].closed, true);
  assert.deepEqual(await area.get('raw'), { snapshot: [] });
  assert.equal(idb.opened, 2);
  // The browser closes the connection by itself (storage pressure): the same.
  idb.connections[1].closed = true;
  await assert.rejects(area.get('raw'), /closing/);
  assert.deepEqual(await area.get('raw'), { snapshot: [] });
  assert.equal(idb.opened, 3);

  // An attachment is kept as the bytes it is, not as text a third larger.
  const bytes = new Uint8Array([0, 1, 2, 255, 254, 128]);
  await area.set('package', { name: 'template.docx', bytes });
  const back = await area.get('package');
  assert.ok(back.bytes instanceof Uint8Array);
  assert.deepEqual([...back.bytes], [...bytes]);
  const memory = memoryStorage();
  await memory.cache.set('package', { bytes });
  assert.deepEqual([...(await memory.cache.get('package')).bytes], [...bytes]);
  // What cannot be kept is refused, not half-kept.
  await assert.rejects(area.set('bad', { fn() {} }));
  assert.equal(await area.get('bad'), null);

  await assert.rejects(indexedArea('easel', null).get('raw'), /no IndexedDB/);
  // The pair the extension uses: its own names in chrome.storage.local, and the database.
  const local = fakeChromeStorage();
  const both = easelStorage({ chrome: { storage: { local } }, indexedDB: fakeIndexedDB() });
  await both.kept.set('canvas', CANVAS);
  await both.cache.set('raw', { snapshot: [] });
  assert.deepEqual([[...local.held.keys()], await both.cache.keys()], [['easel.canvas'], ['raw']]);
});

test('storage: grades and summaries keep what they keep here, as they do in files', async () => {
  const storage = memoryStorage({ kept: { 'grade-schemes': null } });
  const files = await keptFiles(storage.kept, ['grade-schemes', 'summaries']);
  let asked = 0;
  const scheme = { found: true, basis: 'percent', categories: [{ name: 'Homework', weight: 100, groups: ['Homework'] }], scale: [{ letter: 'A', min: 90 }] };
  const grades = new Grades({ file: 'grade-schemes', load: files.load, save: files.save, model: 'sonnet', ask: async () => { asked++; return scheme; } });
  const entry = { c: { id: 7 }, groups: [{ id: 1, name: 'Homework' }], as: [{ id: 1, name: 'HW 1', assignment_group_id: 1, points_possible: 10, submission: { score: 9, workflow_state: 'graded' } }] };
  const syllabus = 'Homework is the whole grade in this course. '.repeat(12);
  assert.equal((await grades.read(7, 'BIO 101', entry, syllabus, 'v1')).percent, 90);
  const summaries = new Summaries({ file: 'summaries', load: files.load, save: files.save, ask: async () => ({ summary: 'Write up the lab.' }) });
  await summaries.assignmentSummary(100, 'Write up the enzyme lab.');
  await files.written();
  assert.equal((await storage.kept.get('grade-schemes'))[7].scheme.found, true);
  assert.equal((await storage.kept.get('summaries')).assignments[100].summary, 'Write up the lab.');

  // The background script is stopped and started again: nothing is read a second time.
  const again = await keptFiles(storage.kept, ['grade-schemes', 'summaries']);
  const later = new Grades({ file: 'grade-schemes', load: again.load, save: again.save, model: 'sonnet', ask: async () => { asked++; return scheme; } });
  assert.equal(later.view(7, entry, syllabus, 'v1').state, 'ready');
  assert.equal(new Summaries({ file: 'summaries', load: again.load, save: again.save }).assignment(100, 'Write up the enzyme lab.').summary, 'Write up the lab.');
  assert.equal(asked, 1);
  // A write that fails is not lost silently.
  const broken = await keptFiles({ get: async () => null, set: async () => { throw new Error('quota exceeded'); } }, ['summaries']);
  broken.save('summaries', [1]);
  await assert.rejects(broken.written(), /quota exceeded/);
});

test('storage and state load in a page of the extension as plain scripts', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const local = fakeChromeStorage();
  // What a page has: chrome, indexedDB, and nothing of Node's.
  const page = vm.createContext({ chrome: { storage: { local } }, indexedDB: fakeIndexedDB(), URL, structuredClone, console, setTimeout });
  const run = (file) => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'extension-only', file), 'utf8'), page, { filename: file });
  // After the two files they build on, which hand out their functions the plain way.
  for (const file of ['lib/classify.js', 'lib/raw.js']) run(file);
  const before = new Set(Object.getOwnPropertyNames(page));
  for (const file of ['lib/storage.js', 'lib/state.js']) run(file);
  const added = Object.getOwnPropertyNames(page).filter((name) => !before.has(name)).sort();
  assert.deepEqual(added, ['EaselState', 'buildPayload', 'chromeArea', 'customAsItems', 'easelStorage', 'indexedArea', 'keptFiles', 'newCustomItem', 'trackClasses']);
  for (const file of ['storage.js', 'state.js']) {
    const source = fs.readFileSync(path.join(__dirname, '..', 'extension-only', 'lib', file), 'utf8').split('\n').filter((line) => !/typeof module !== 'undefined' \? require\(/.test(line)).join('\n');
    assert.doesNotMatch(source, /\brequire\(|\bBuffer\b|\bprocess\.|\bfs\./, file);
  }
  // The whole path in the page: its own storage, a sync, a mark, and the view.
  const view = await vm.runInContext(`(async (collected) => {
    const state = await new EaselState(easelStorage()).load();
    await state.setCanvas('canvas.example.edu');
    await state.accept(collected);
    await state.mark(100, true);
    return JSON.stringify((await new EaselState(easelStorage()).load()).payload({ now: 0 }));
  })`, page)(collected());
  const { state } = await started();
  await state.accept(collected());
  await state.mark(100, true);
  const same = (v) => ({ ...v, fetchedAt: 'then', checkedAt: 'then' });
  assert.deepEqual(same(JSON.parse(view)), same(plain(state.payload({ now: 0 }))));
  assert.deepEqual([...local.held.keys()].sort(), ['easel.canvas', 'easel.classes', 'easel.overrides', 'easel.status']);
});

// ----- the state rules -----

const soon = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
const earlier = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
// What collectSnapshot() hands over.
const collected = () => ({
  snapshot: [{
    c: { id: 10, name: 'Intro Biology', course_code: 'BIO 101', apply_assignment_group_weights: true, score: 91.5, grade: 'A-' },
    groups: [{ id: 1, name: 'Homework', group_weight: 40 }, { id: 2, name: 'Final', group_weight: 60 }],
    as: [
      { id: 100, name: 'Lab report', html_url: `${CANVAS}/courses/10/assignments/100`, due_at: soon, points_possible: 50,
        submission_types: ['online_upload'], assignment_group_id: 1, description: 'Write up the enzyme lab.', rubric: [], submission: {} },
      { id: 101, name: 'Reading quiz', due_at: earlier, points_possible: 10, submission_types: ['online_quiz'], assignment_group_id: 1,
        description: 'Ten questions.', submission: { submitted_at: earlier, workflow_state: 'graded', score: 9 } },
      null,
    ],
  }, { c: { name: 'no id' } }],
  announcements: [{ id: 1, context_code: 'course_10', title: 'Exam room', posted_at: earlier, text: 'The final exam is Friday at 9 am.' }],
  events: [{ id: 5, context_code: 'course_10', title: 'Final exam', start_at: soon }],
  warnings: ['CHM 201: Canvas answered 500'],
  failed: [],
});
const artHistory = { c: { id: 20, name: 'Art History', course_code: 'ART 110' }, groups: [], as: [] };

async function started(storage = memoryStorage()) {
  const state = await new EaselState(storage).load();
  await state.setCanvas('canvas.example.edu/courses/10');
  return { storage, state };
}

test('state: before the first sync the dashboard is told to set up', async () => {
  const state = await new EaselState(memoryStorage()).load();
  const view = state.payload();
  assert.equal(view.needsSetup, true);
  assert.deepEqual([view.items, view.courses, view.fetchedAt, view.activity, view.manualDone], [[], [], null, [], []]);
  // Nothing can be read before Easel knows which Canvas, and only an https address is one.
  await assert.rejects(state.accept(collected()), /which Canvas/);
  await assert.rejects(state.setCanvas('http://canvas.example.edu'), /doesn’t look like a Canvas link/);
  await state.setCanvas('  canvas.example.edu/courses/10?x=1 ');
  assert.equal(state.payload().baseUrl, CANVAS);
  assert.equal(state.payload().needsSetup, true);
  await assert.rejects(state.accept({ snapshot: 'nope' }), /bad snapshot/);
  await assert.rejects(state.mark(100, true), /Unknown assignment/);
  await assert.rejects(state.addCustom({ name: 'x', courseId: 10 }), /Choose a class/);
});

test('state: a sync turns into the dashboard view', async () => {
  const { state, storage } = await started();
  await state.accept(collected());
  const view = plain(state.payload());
  assert.equal(view.needsSetup, false);
  assert.deepEqual([view.baseUrl, view.signedOut, view.error], [CANVAS, false, null]);
  assert.deepEqual(view.warnings, ['CHM 201: Canvas answered 500', 'Classes: 1 entry was left out. Easel can’t use the number Canvas gave it.', 'BIO 101: 1 entry was left out. Easel can’t use the number Canvas gave it.']);
  // Whatever is there on the very first sync is the starting point, not news.
  assert.deepEqual(view.courses.map((c) => [c.id, c.code, c.syllabus, c.materials, c.calculated, c.isNew]), [[10, 'BIO 101', null, null, null, false]]);
  assert.deepEqual(view.activity, []);
  assert.deepEqual(view.items.map((i) => [i.id, i.kind, i.status]), [[100, 'graded', 'todo'], [101, 'graded', 'graded']]);
  assert.equal(view.announcements[0].mentions[0], 'The final exam is Friday at 9 am.');
  assert.equal(view.announcements[0].summary, null);
  assert.equal(view.events[0].key, true);
  assert.ok(Date.now() - Date.parse(view.fetchedAt) < 5000);
  assert.equal(view.checkedAt, view.fetchedAt);
  // Instructions are kept for the chat and never sent to the page.
  assert.ok(!JSON.stringify(view).includes('enzyme lab'));
  assert.equal((await storage.cache.get('raw')).snapshot[0].as[0].description, 'Write up the enzyme lab.');
  assert.equal(state.gradebookEntry(10).as.length, 2);

  // What can be read from Canvas again is in the cache; the small things that cannot are kept apart from it.
  assert.deepEqual(await storage.cache.keys(), ['raw']);
  assert.deepEqual((await storage.kept.keys()).sort(), ['canvas', 'classes', 'status']);
  let keptBytes = 0;
  for (const key of await storage.kept.keys()) keptBytes += JSON.stringify(await storage.kept.get(key)).length;
  assert.ok(keptBytes < 500, `${keptBytes} characters kept outside the cache`);

  // What other stores know about a class or an announcement is added to the view.
  const raw = await storage.cache.get('raw');
  const full = plain(state.payload({
    syllabus: (id) => ({ chars: id * 100 }), materials: () => ({ files: 3 }), calculated: () => ({ state: 'none' }), chatReady: true,
    summary: (a) => (a === undefined ? 'never' : `Summary of “${a.title}”: ${a.text.length} characters`),
  }));
  assert.deepEqual([full.courses[0].syllabus, full.courses[0].materials, full.courses[0].calculated, full.chatReady], [{ chars: 1000 }, { files: 3 }, { state: 'none' }, true]);
  assert.equal(full.announcements[0].summary, `Summary of “Exam room”: ${raw.announcements[0].text.length} characters`);
});

test('state: a failed check keeps the last good data and says what went wrong', async () => {
  const { state } = await started();
  await state.accept(collected());
  const before = state.payload().fetchedAt;
  await new Promise((resolve) => setTimeout(resolve, 5));
  await state.fail('Chrome is signed out of Canvas.', true);
  let view = state.payload();
  assert.deepEqual([view.signedOut, view.error, view.items.length, view.fetchedAt], [true, 'Chrome is signed out of Canvas.', 2, before]);
  assert.ok(view.checkedAt > view.fetchedAt, 'the attempt is dated, the data keeps its own date');
  // The older sync's warnings would read as news next to this error.
  assert.deepEqual(view.warnings, []);
  await state.fail('x'.repeat(999));
  assert.equal(state.payload().error.length, 300);
  await state.accept(collected());
  view = state.payload();
  assert.deepEqual([view.signedOut, view.error], [false, null]);
});

test('state: marking done and hand-added items', async () => {
  const { state } = await started();
  await state.accept(collected());

  assert.deepEqual((await state.mark(100, true)).payload().manualDone, [100]);
  await assert.rejects(state.mark(424242, true), /Unknown assignment/);
  await assert.rejects(state.mark('c-nothing', true), /Unknown assignment/);

  await assert.rejects(state.addCustom({ name: '', courseId: 10 }), /Enter a name/);
  await assert.rejects(state.addCustom({ name: 'x', courseId: 999 }), /Choose a class/);
  await assert.rejects(state.addCustom({ name: 'x', courseId: 10, due: 'never' }), /That date doesn’t look right\. Choose it again\./);
  await state.addCustom({ name: '  Buy lab coat ', courseId: 10, due: soon, kind: 'extra', note: 'bookstore', url: 'https://evil.example/x' });
  const mine = state.payload().items.find((i) => i.custom);
  // A link is only ever to the school's Canvas.
  assert.deepEqual([mine.name, mine.kind, mine.note, mine.url, mine.due, mine.status], ['Buy lab coat', 'extra', 'bookstore', `${CANVAS}/courses/10`, soon, 'todo']);
  await state.addCustom({ name: 'Poster', courseId: 10, url: `${CANVAS}/courses/10/pages/poster`, note: 'x'.repeat(999) });
  const poster = state.payload().items.filter((i) => i.custom)[1];
  assert.deepEqual([poster.url, poster.kind, poster.due, poster.note.length], [`${CANVAS}/courses/10/pages/poster`, 'graded', null, 300]);
  assert.notEqual(poster.id, mine.id);

  assert.deepEqual((await state.mark(mine.id, true)).payload().manualDone, [100, mine.id]);
  await state.removeCustom(mine.id);
  // Its mark goes with it.
  assert.deepEqual([state.payload().items.filter((i) => i.custom).map((i) => i.name), state.payload().manualDone], [['Poster'], [100]]);
  await assert.rejects(state.removeCustom(mine.id), /Unknown item/);
  assert.deepEqual((await state.mark(100, false)).payload().manualDone, []);
});

test('state: once Canvas itself shows an item as done, the manual mark has served its purpose', async () => {
  const { state } = await started();
  await state.accept(collected());
  await state.mark(100, true);
  await state.accept(collected());
  assert.deepEqual(state.payload().manualDone, [100], 'still not handed in: the mark stays');
  const handedIn = collected();
  handedIn.snapshot[0].as[0].submission = { submitted_at: earlier, workflow_state: 'submitted' };
  await state.accept(handedIn);
  assert.deepEqual(state.payload().manualDone, []);
  assert.equal(state.payload().items[0].status, 'submitted');
});

test('state: everything survives the background script being stopped, and a page and it can both be at work', async () => {
  const { state, storage } = await started();
  await state.accept(collected());
  await state.mark(100, true);
  await state.addCustom({ name: 'Poster', courseId: 10 });
  await state.fail('Canvas answered 502');
  const before = plain(state.payload({ now: 0 }));

  // A new start has nothing but what is in storage.
  const again = await new EaselState(storage).load();
  assert.deepEqual(plain(again.payload({ now: 0 })), before);
  assert.equal(again.payload().needsSetup, false);
  // How the last check went is kept too: a background script is stopped after half a minute.
  assert.deepEqual([again.payload().error, again.payload().warnings], ['Canvas answered 502', []]);

  // A page marks an item while the background script still holds what it loaded earlier;
  // the next sync must not write that older picture back over the page's change.
  const worker = await new EaselState(storage).load();
  const page = await new EaselState(storage).load();
  const poster = page.payload().items.find((i) => i.custom).id;
  await page.mark(100, false);
  await page.mark(101, true);
  await page.mark(poster, true);
  await page.addCustom({ name: 'Study group', courseId: 10 });
  assert.deepEqual(worker.payload().manualDone, [100], 'what the background script still holds is out of date');
  await worker.accept(collected());
  const after = (await new EaselState(storage).load()).payload();
  // 101 is graded in Canvas, so the sync drops that mark. Everything else is as the page left it:
  // 100 unmarked, the poster marked, the new item there.
  assert.deepEqual(after.manualDone, [poster]);
  assert.deepEqual(after.items.filter((i) => i.custom).map((i) => i.name), ['Poster', 'Study group']);
  // And the page, still open, sees the sync once it looks again.
  assert.equal((await page.load()).payload().error, null);
});

test('state: a class leaving Canvas is logged, a new one is marked new', async () => {
  const { state } = await started();
  await state.accept(collected());
  await state.mark(100, true);
  await state.addCustom({ name: 'Poster', courseId: 10 });
  await state.accept({ ...collected(), snapshot: [artHistory] });
  let view = state.payload();
  assert.deepEqual(view.courses.map((c) => [c.code, c.isNew]), [['ART 110', true]]);
  assert.deepEqual(view.activity.slice(0, 2).map((a) => [a.type, a.courseId]), [['class-removed', 10], ['class-added', 20]]);
  assert.equal(view.activity[1].message, 'New class in Canvas: ART 110 (Art History).');
  assert.equal(view.activity[0].message, 'BIO 101 is no longer in your Canvas classes.');
  assert.ok(Date.now() - Date.parse(view.activity[0].at) < 5000);
  // The mark is kept: the class may only have been unreachable for one sync.
  assert.deepEqual(view.manualDone, [100]);
  // Nothing more is logged while nothing changes; three weeks on, the class is no longer new.
  await state.accept({ ...collected(), snapshot: [artHistory] });
  assert.equal(state.payload().activity.length, 2);
  assert.equal(state.payload({ now: Date.now() + 22 * 24 * 3600 * 1000 }).courses[0].isNew, false);

  await state.accept(collected());
  view = state.payload();
  assert.deepEqual(view.activity.slice(0, 2).map((a) => a.message), ['ART 110 is no longer in your Canvas classes.', 'BIO 101 is back in your Canvas classes.']);
  assert.equal(view.courses[0].isNew, false, 'known from the first sync, so never new');

  // The log holds 300 lines and no more.
  for (let n = 0; n < 160; n++) await state.log([{ type: 'syllabus-read', courseId: 10, message: `line ${n}` }, { type: 'syllabus-read', courseId: 10, message: `line ${n}b` }]);
  await state.load();
  assert.equal(state.activity.length, 300);
  assert.equal(state.activity[0].message, 'line 159b');
  assert.equal(state.payload().activity.length, 40);
});

test('state: a class Canvas would not open for one sync keeps its last data', async () => {
  const { state } = await started();
  await state.accept(collected());
  const logged = state.payload().activity.length;
  await state.accept({ ...collected(), snapshot: [artHistory], failed: [10, 999, 'x'], warnings: ['BIO 101: Canvas answered 500'] });
  const view = state.payload();
  assert.deepEqual(view.courses.map((c) => c.code), ['ART 110', 'BIO 101']);
  assert.deepEqual(view.items.map((i) => i.id), [100, 101]);
  assert.deepEqual(view.warnings, ['BIO 101: Canvas answered 500']);
  assert.equal(view.activity.length, logged + 1, 'only ART 110 arriving is logged; BIO 101 is not reported as dropped');
});

test('state: another school\'s Canvas starts from nothing', async () => {
  const { state, storage } = await started();
  await state.accept(collected());
  await state.setCanvas('https://other.instructure.com');
  // What was read from the first school is not shown under the second.
  assert.deepEqual([state.payload().needsSetup, state.payload().baseUrl], [true, 'https://other.instructure.com']);
  await state.accept({ snapshot: [artHistory], failed: [10] });
  const view = state.payload();
  assert.deepEqual(view.courses.map((c) => [c.code, c.isNew]), [['ART 110', false]]);
  assert.deepEqual(view.activity, [], 'the other school\'s classes are neither new nor gone');
  assert.equal((await storage.cache.get('raw')).canvas, 'https://other.instructure.com');
});

test('state: the rules themselves need no storage', () => {
  const now = '2026-12-01T10:00:00.000Z';
  const first = trackClasses(null, [{ id: 10, code: 'BIO 101', name: 'Intro Biology' }], now);
  assert.deepEqual(first, { classes: { 10: { code: 'BIO 101', name: 'Intro Biology', firstSeen: now, baseline: true } }, changed: true, events: [] });
  const same = trackClasses(first.classes, [{ id: 10, code: 'BIO 101', name: 'Intro Biology' }], now);
  assert.deepEqual([same.changed, same.events], [false, []]);
  assert.notEqual(same.classes, first.classes, 'what was handed in is left as it was');
  const view = buildPayload({ canvas: CANVAS, raw: null, data: null, status: {}, classes: null, activity: [], custom: [], manualDone: { 100: now, 'c-1': now } });
  assert.deepEqual([view.needsSetup, view.manualDone], [true, [100, 'c-1']]);
});
