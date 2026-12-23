// The half-day re-check of a class's materials when Canvas does not answer, what is kept of
// classes that have left, and a browser storage that refuses what was read
// (extension-only/materials.js, lib/material-rules.js, lib/materials-store.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { assignmentText, assignmentLinks } = require('../extension-only/assignment');
Object.assign(global, { assignmentText, assignmentLinks }); // materials.js finds these as globals, as in the background script
const { collectMaterials, fetchCourseFile } = require('../extension-only/materials');
const { MaterialsLog, readMaterials } = require('../extension-only/lib/materials-store');
const { memoryStorage } = require('./support/memory');

const CANVAS = 'https://canvas.example.edu';
const course = { id: 10, code: 'BIO 101', name: 'Bio' };
const HOUR = 3600e3;

// A Canvas with one module (on two pages of the module list), one file and one page.
function fakeCanvas() {
  const canvas = { down: null, files: ['7'] };
  const json = (url, v, link = '') => ({ ok: true, status: 200, url, headers: { get: (h) => (h === 'link' ? link : null) }, json: async () => v,
    arrayBuffer: async () => new TextEncoder().encode('Exam 2 covers chapters 4-6.').buffer });
  const status = (url, n, body = {}) => ({ ok: false, status: n, url, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
  global.fetch = async (url) => {
    const down = canvas.down && canvas.down(url);
    if (down === 'timeout') throw new DOMException('The operation timed out.', 'TimeoutError');
    if (Array.isArray(down)) return status(url, ...down);
    if (down) return status(url, down);
    if (url.includes('/modules?page=2')) return json(url, [{ id: 2, name: 'Week 2', items: [{ type: 'Page', title: 'Rules', page_url: 'rules' }] }]);
    if (url.includes('/modules?')) return json(url, [{ id: 1, name: 'Week 1', items: canvas.files.map((id) => ({ type: 'File', title: 'Study guide', content_id: Number(id) })) }],
      `<${CANVAS}/api/v1/courses/10/modules?page=2>; rel="next"`);
    if (url.includes('/front_page')) return status(url, 404);
    if (url.includes('/pages/rules')) return json(url, { url: 'rules', title: 'Rules', body: '<p>Closed book.</p>' });
    if (url.includes('/announcements')) return json(url, [{ id: 3, title: 'Hi', message: '<p>Welcome.</p>' }]);
    if (url.includes('/files/7')) return json(url, { display_name: 'Exam 2 study guide.txt', size: 30, updated_at: '2026-11-01T00:00:00Z', url: `${CANVAS}/files/7/download?verifier=x`, 'content-type': 'text/plain' });
    if (url.includes('/download')) return json(url, null);
    return status(url, 404);
  };
  return canvas;
}

async function readOnce() {
  const canvas = fakeCanvas();
  const storage = memoryStorage();
  const clock = { now: Date.parse('2026-12-01T10:00:00Z') };
  const log = await new MaterialsLog(storage.cache, { now: () => clock.now }).load();
  const deps = { collect: collectMaterials, file: fetchCourseFile, now: () => clock.now };
  assert.deepEqual(await readMaterials(CANVAS, [course], log, deps), { outlines: 1, files: 1, pending: 0 });
  return { canvas, storage, clock, log, deps };
}

// How Canvas answers a browser that is signed out, and a student who may not open one thing.
const SIGNED_OUT = { status: 'unauthenticated', errors: [{ message: 'user authorization required' }] };
const NOT_ALLOWED = { status: 'unauthorized', errors: [{ message: 'user not authorized to perform that action' }] };

const FAILURES = {
  'a 401 that says the browser is signed out': () => [401, SIGNED_OUT],
  'a 500': () => 500,
  'a timeout': () => 'timeout',
  'a module list whose second page fails': (url) => (url.includes('page=2') ? 500 : null),
};

for (const [name, down] of Object.entries(FAILURES)) {
  test(`materials re-check: ${name} keeps everything read before, and the class is tried again soon`, async () => {
    const { canvas, storage, clock, log, deps } = await readOnce();
    const before = log.record(10);
    assert.equal(before.modules.length, 2);
    clock.now += 13 * HOUR;
    canvas.down = down;
    await readMaterials(CANVAS, [course], log, deps);
    const rec = log.record(10);
    // Nothing read before is lost, and the file's text is still there.
    assert.equal(rec.modules.length, 2);
    assert.deepEqual(rec.files.map((f) => [f.id, f.chars > 0]), [['7', true]]);
    assert.ok((await storage.cache.keys()).includes('material-text.10.7'));
    assert.equal((await new MaterialsLog(storage.cache).load().then((l) => l.loadTexts())).text(10, '7'), 'Exam 2 covers chapters 4-6.');
    // Not counted as checked: the old time stays, and the class is due again within the hour, not in half a day.
    assert.equal(rec.checkedAt, before.checkedAt);
    assert.ok(rec.failed.includes('modules'), String(rec.failed));
    assert.deepEqual(log.wanted([10]), []);
    clock.now += 11 * 60e3;
    assert.deepEqual(log.wanted([10]), [{ courseId: 10, linked: [] }]);
    // Canvas is back, and the file is no longer listed anywhere: only now is its text removed.
    canvas.down = null;
    canvas.files = [];
    await readMaterials(CANVAS, [course], log, deps);
    assert.deepEqual([log.record(10).files.length, log.record(10).failed, log.record(10).failedAt], [0, [], null]);
    assert.ok(!(await storage.cache.keys()).includes('material-text.10.7'));
  });
}

test('materials collector: Canvas saying there is nothing is not a failure; not being able to ask is, and says which part', async () => {
  const canvas = fakeCanvas();
  let out = await collectMaterials(CANVAS, { courseId: 10 });
  assert.deepEqual(out.failed, []); // the missing front page is a 404: an answer
  canvas.down = (url) => (url.includes('/announcements') ? 503 : null);
  out = await collectMaterials(CANVAS, { courseId: 10 });
  assert.deepEqual([out.failed, out.modules.length, out.files.length], [['announcements'], 2, 1]);
  canvas.down = (url) => (url.includes('/files/7') ? 'timeout' : null);
  out = await collectMaterials(CANVAS, { courseId: 10 });
  assert.deepEqual([out.failed, out.files[0].unreachable], [[], true]); // one file: only that file
  canvas.down = (url) => (url.includes('/pages/rules') ? 502 : null);
  out = await collectMaterials(CANVAS, { courseId: 10 });
  assert.deepEqual([out.failed, out.unreadPages], [[], ['rules']]);
  // A 401 that is not about being signed out is Canvas saying no, like a 403.
  canvas.down = (url) => (url.includes('/pages/rules') || url.includes('/files/7') ? [401, NOT_ALLOWED] : null);
  out = await collectMaterials(CANVAS, { courseId: 10 });
  assert.deepEqual([out.failed, out.unreadPages, out.files[0].unreachable, out.pages.length], [[], [], undefined, 0]);
  canvas.down = (url) => (url.includes('/announcements') ? [401, SIGNED_OUT] : null);
  out = await collectMaterials(CANVAS, { courseId: 10 });
  assert.deepEqual(out.failed, ['announcements']);
  canvas.down = (url) => (url.includes('/files/7') ? 404 : null);
  out = await collectMaterials(CANVAS, { courseId: 10 });
  assert.deepEqual([out.failed, out.files[0].unreachable, out.files[0].error], [[], undefined, 'Couldn’t open this file in Canvas.']);
});

test('a file that keeps failing keeps its count of tries across re-checks, unless Canvas was only out of reach', async () => {
  const { cache } = memoryStorage();
  let now = Date.parse('2026-12-01T10:00:00Z');
  const log = await new MaterialsLog(cache, { now: () => now }).load();
  const outline = { files: [{ id: '7', name: 'a.txt', size: 5, updatedAt: '2026-11-01T00:00:00Z', from: 'x' }, { id: '8', name: 'b.txt', size: 5, updatedAt: '2026-11-01T00:00:00Z', from: 'x' }] };
  await log.saveOutline(course, outline);
  for (let i = 0; i < 3; i++) {
    await log.saveFile(course, { id: '7', error: 'Canvas would not open this file.' });
    await log.saveFile(course, { id: '8', error: 'Canvas would not open this file.', unreachable: true });
  }
  assert.deepEqual(log.wanted([10]), []);
  now += 13 * 3600e3;
  const again = await log.saveOutline(course, outline);
  assert.deepEqual(again.need, ['8']); // 7 failed three times on its own; 8 only while Canvas could not be reached
  assert.equal(log.record(10).files[0].attempts, 3);
});

test('a file is marked as tried before it is read, so one that stops the background script every time is read three times and no more', async () => {
  const { cache } = memoryStorage();
  let seen = null;
  const log = await new MaterialsLog(cache, { read: async () => { seen = await cache.get('material-files.10'); throw new Error('the background script stopped'); } }).load();
  await log.saveOutline(course, { files: [{ id: '7', name: 'a.docx', size: 5, updatedAt: '2026-11-01T00:00:00Z', from: 'x' }] });
  await assert.rejects(log.saveFile(course, { id: '7', updatedAt: '2026-11-01T00:00:00Z', bytes: new Uint8Array([1]) }));
  assert.deepEqual([seen.files[0].attempts, seen.files[0].heldVersion, seen.files[0].error], [1, null, 'Easel stopped while reading this file.']);
  for (const tries of [2, 3]) {
    const next = await new MaterialsLog(cache, { read: () => new Promise(() => {}) }).load(); // never comes back
    assert.deepEqual(next.wanted([10]), [{ courseId: 10, files: ['7'] }]);
    next.saveFile(course, { id: '7', updatedAt: '2026-11-01T00:00:00Z', bytes: new Uint8Array([1]) });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal((await cache.get('material-files.10')).files[0].attempts, tries);
  }
  assert.deepEqual((await new MaterialsLog(cache).load()).wanted([10]), []);
});

test('storage that refuses the text: said on the entry and in Easel activity, the run stops, and the file is not downloaded every run', async () => {
  const { cache } = memoryStorage();
  const set = cache.set;
  cache.set = async (key, value) => { if (key.startsWith('material-text.')) throw new Error('QuotaExceededError'); return set(key, value); };
  let now = Date.parse('2026-12-01T10:00:00Z');
  const log = await new MaterialsLog(cache, { now: () => now }).load();
  const notes = [];
  let downloads = 0;
  const deps = {
    now: () => now,
    collect: async () => ({ files: [{ id: '7', name: 'a.txt', size: 5, updatedAt: '2026-11-01T00:00:00Z', from: 'x' }] }),
    file: async (canvas, courseId, id) => { downloads++; return { id, updatedAt: '2026-11-01T00:00:00Z', bytes: new TextEncoder().encode('Some text.') }; },
    note: (events) => notes.push(...events),
  };
  for (let run = 0; run < 6; run++) await readMaterials(CANVAS, [course], await new MaterialsLog(cache, { now: () => now }).load(), deps).catch(() => {});
  assert.equal(downloads, 3); // three tries, then it waits for the file to change or the next look at the class
  const entry = (await cache.get('material-files.10')).files[0];
  assert.match(entry.error, /couldn’t keep the text in this browser/);
  assert.match(notes.at(-1).message, /^BIO 101: 1 couldn’t be read, because the browser couldn’t keep its text/);
  // The run itself ends with the reason, so the dashboard does not ask again at once.
  now += 13 * 3600e3;
  await assert.rejects(readMaterials(CANVAS, [{ ...course, id: 11 }], log, deps), /couldn’t keep the text in this browser/);
});

test('what belongs to a class no longer in the list is removed, and only the current classes\' texts are loaded', async () => {
  const { cache } = memoryStorage();
  const log = await new MaterialsLog(cache).load();
  for (const id of [10, 20]) {
    const c = { id, code: `C${id}` };
    await log.saveOutline(c, { files: [{ id: '7', name: 'a.txt', size: 5, updatedAt: '2026-11-01T00:00:00Z', from: 'x' }] });
    await log.saveFile(c, { id: '7', updatedAt: '2026-11-01T00:00:00Z', bytes: new TextEncoder().encode(`Text of ${id}.`) });
    await cache.set(`packet.${id}-100`, { courseId: id });
  }
  await cache.set('raw', { snapshot: [] });
  const page = await new MaterialsLog(cache).load();
  await page.loadTexts([10]);
  assert.deepEqual([page.text(10, '7'), page.text(20, '7')], ['Text of 10.', null]);
  await page.forget([10]);
  assert.deepEqual((await cache.keys()).sort(), ['material-files.10', 'material-text.10.7', 'materials.10', 'packet.10-100', 'raw']);
  assert.equal(page.record(20), null);
});

test('the page request: a sync that failed removes nothing, one that worked removes the classes it no longer lists', async () => {
  const { EaselApi } = require('../extension-only/lib/api');
  const storage = memoryStorage();
  const api = new EaselApi(storage);
  await api.request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  const snapshot = (ids) => ({ snapshot: ids.map((id) => ({ c: { id, name: `Class ${id}`, course_code: `C${id}` }, groups: [], as: [] })), announcements: [], events: [], warnings: [], failed: [] });
  await api.state.accept(snapshot([10, 20]));
  const log = await new MaterialsLog(storage.cache).load();
  for (const id of [10, 20]) await log.saveOutline({ id, code: `C${id}` }, { files: [] });
  await api.request('/api/data');
  assert.deepEqual((await storage.cache.keys()).filter((k) => k.startsWith('materials.')).sort(), ['materials.10', 'materials.20']);
  // A sync that failed: class 20 is not in the last good list either way, and nothing goes.
  await api.state.accept(snapshot([10]));
  await api.state.fail('Canvas answered 500');
  await api.request('/api/data');
  assert.deepEqual((await storage.cache.keys()).filter((k) => k.startsWith('materials.')).sort(), ['materials.10', 'materials.20']);
  // The next sync works, and lists only class 10.
  await api.state.accept(snapshot([10]));
  await api.request('/api/data');
  assert.deepEqual((await storage.cache.keys()).filter((k) => k.startsWith('materials.')).sort(), ['materials.10']);
});

// A class with two pages and two files in one module, where the teacher edits and removes things.
function classOfTwo() {
  const canvas = { pages: { a: 'Page A, first version.', b: 'Exam 2 is on Friday, December 4.' }, files: ['7', '8'], answer: () => null };
  const ok = (url, v) => ({ ok: true, status: 200, url, headers: { get: () => null }, json: async () => v, arrayBuffer: async () => new TextEncoder().encode(`Text of ${url.split('/files/')[1]}`).buffer });
  const no = (url, n, body = {}) => ({ ok: false, status: n, url, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
  global.fetch = async (url) => {
    const special = canvas.answer(url);
    if (special) return no(url, ...special);
    if (url.includes('/modules?')) return ok(url, [{ id: 1, name: 'Week 1', items: [
      ...Object.keys(canvas.pages).map((slug) => ({ type: 'Page', title: `Page ${slug}`, page_url: slug })),
      ...canvas.files.map((id) => ({ type: 'File', title: `File ${id}`, content_id: Number(id) }))] }]);
    if (url.includes('/front_page')) return no(url, 404);
    const page = /\/pages\/(\w+)$/.exec(url);
    if (page) return canvas.pages[page[1]] ? ok(url, { url: page[1], title: `Page ${page[1]}`, body: `<p>${canvas.pages[page[1]]}</p>` }) : no(url, 404);
    if (url.includes('/announcements')) return ok(url, []);
    const file = /\/files\/(\d+)$/.exec(url);
    if (file) return ok(url, { display_name: `f${file[1]}.txt`, size: 9, updated_at: '2026-11-01T00:00:00Z', url: `${CANVAS}/files/${file[1]}/download`, 'content-type': 'text/plain' });
    if (url.includes('/download')) return ok(url, null);
    return no(url, 404);
  };
  return canvas;
}

async function readClass(canvas) {
  const storage = memoryStorage();
  const clock = { now: Date.parse('2026-12-01T10:00:00Z') };
  const log = await new MaterialsLog(storage.cache, { now: () => clock.now }).load();
  const deps = { collect: collectMaterials, file: fetchCourseFile, now: () => clock.now };
  await readMaterials(CANVAS, [course], log, deps);
  const again = async () => { clock.now += 13 * HOUR; await readMaterials(CANVAS, [course], log, deps); return log.record(10); };
  return { storage, clock, log, deps, again };
}
const pageText = (rec, slug) => (rec.pages.find((p) => p.slug === slug) || {}).text;

test('a teacher edits page B while page A answers not-allowed: B’s new text arrives, and the class counts as checked', async () => {
  const canvas = classOfTwo();
  const { again, log, clock } = await readClass(canvas);
  canvas.answer = (url) => (url.endsWith('/pages/a') ? [401, NOT_ALLOWED] : null);
  canvas.pages.b = 'Exam 2 is MOVED to Monday, December 7.';
  const rec = await again();
  assert.equal(pageText(rec, 'b'), 'Exam 2 is MOVED to Monday, December 7.');
  assert.equal(pageText(rec, 'a'), undefined); // Canvas said no to it: it is not the student's to read any more
  assert.deepEqual([rec.failed, rec.failedAt, rec.checkedAt], [[], null, new Date(clock.now).toISOString()]);
  clock.now += 11 * 60e3;
  assert.deepEqual(log.wanted([10]), []); // not asked again until the usual half day
});

test('a page that could not be asked keeps only its own last text, and every page that was read is fresh', async () => {
  const canvas = classOfTwo();
  const { again } = await readClass(canvas);
  canvas.answer = (url) => (url.endsWith('/pages/a') ? [503] : null);
  canvas.pages.a = 'Page A, second version.';
  canvas.pages.b = 'Exam 2 is MOVED to Monday, December 7.';
  const rec = await again();
  assert.deepEqual([pageText(rec, 'a'), pageText(rec, 'b'), rec.failed], ['Page A, first version.', 'Exam 2 is MOVED to Monday, December 7.', ['pages']]);
});

test('a file the teacher removed is forgotten while another file answers not-allowed or could not be asked', async () => {
  for (const answer of [[401, NOT_ALLOWED], [500]]) {
    const canvas = classOfTwo();
    const { again, storage } = await readClass(canvas);
    assert.deepEqual((await storage.cache.keys()).filter((k) => k.startsWith('material-text')).sort(), ['material-text.10.7', 'material-text.10.8']);
    canvas.files = ['7'];
    canvas.answer = (url) => (url.endsWith('/files/7') ? answer : null);
    const rec = await again();
    assert.ok(!(await storage.cache.keys()).includes('material-text.10.8'), String(answer));
    assert.ok(!rec.files.some((f) => f.id === '8'));
    // One that could not be asked keeps its own text; one Canvas says no to is no longer read.
    assert.equal((await storage.cache.keys()).includes('material-text.10.7'), answer[0] === 500, String(answer));
  }
});

test('a class that could not be fully read is tried again after 10 minutes, then twice as long each time, up to half a day; a look that works resets it', async () => {
  const canvas = classOfTwo();
  const { log, clock, deps } = await readClass(canvas);
  canvas.answer = () => [503];
  clock.now += 13 * HOUR;
  const waits = [];
  for (let i = 0; i < 9; i++) {
    await readMaterials(CANVAS, [course], log, deps);
    let waited = 0;
    while (!log.wanted([10]).length) { clock.now += 60e3; waited += 1; }
    waits.push(waited);
  }
  assert.deepEqual(waits, [11, 21, 41, 81, 161, 321, 641, 721, 721]);
  // The original case stays fixed: nothing of the class was lost along the way.
  assert.deepEqual([log.record(10).pages.length, log.record(10).files.filter((f) => f.chars > 0).length], [2, 2]);
  canvas.answer = () => null;
  await readMaterials(CANVAS, [course], log, deps);
  assert.deepEqual([log.record(10).failedAt, log.record(10).failures], [null, 0]);
  canvas.answer = () => [503];
  clock.now += 13 * HOUR;
  await readMaterials(CANVAS, [course], log, deps);
  clock.now += 11 * 60e3;
  assert.equal(log.wanted([10]).length, 1);
});
