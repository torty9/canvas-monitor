// What the extension-only dashboard page is answered with (extension-only/lib/api.js): the
// questions the current Easel's page puts to its server, answered from storage. What must
// hold is what test/server.test.js asks of the server's routes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EaselApi, looksLikeCanvas, somethingAt } = require('../extension-only/lib/api');
const { memoryStorage } = require('../extension-only/lib/storage');
const { unzip } = require('../extension-only/lib/unzip');

const CANVAS = 'https://canvas.example.edu';
const plain = (value) => JSON.parse(JSON.stringify(value));
const soon = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
const earlier = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
const collected = () => ({
  snapshot: [{
    c: { id: 10, name: 'Intro Biology', course_code: 'BIO 101', apply_assignment_group_weights: true, score: 91.5, grade: 'A-' },
    groups: [{ id: 1, name: 'Homework', group_weight: 40 }, { id: 2, name: 'Final', group_weight: 60 }],
    as: [
      { id: 100, name: 'Lab report', html_url: `${CANVAS}/courses/10/assignments/100`, due_at: soon, points_possible: 50,
        submission_types: ['online_upload'], assignment_group_id: 1, description: 'Write up the enzyme lab.', rubric: [], submission: {} },
      { id: 101, name: 'Reading quiz', due_at: earlier, points_possible: 10, submission_types: ['online_quiz'], assignment_group_id: 1,
        description: '', submission: { submitted_at: earlier, workflow_state: 'graded', score: 9 } },
    ],
  }],
  announcements: [{ id: 1, context_code: 'course_10', title: 'Exam room', posted_at: earlier, text: 'The final exam is Friday at 9 am.' }],
  events: [{ id: 5, context_code: 'course_10', title: 'Final exam', start_at: soon }],
  warnings: [], failed: [],
});

// An api on storage that already holds one sync, as after the background script has read Canvas.
async function synced(options) {
  const storage = memoryStorage();
  const api = new EaselApi(storage, options);
  assert.equal((await api.request('/api/canvas', { method: 'POST', body: { canvas: 'canvas.example.edu/courses/10' } })).status, 200);
  await api.state.accept(collected());
  return { api, storage, get: async (path) => api.request(path), post: async (path, body) => api.request(path, { method: 'POST', body }) };
}

test('api: before anything is known the page is told to set up, and the address is the first thing kept', async () => {
  const api = new EaselApi(memoryStorage());
  let { status, body } = await api.request('/api/data');
  assert.deepEqual([status, body.needsSetup, body.baseUrl, body.items, body.courses, body.chatReady], [200, true, '', [], [], false]);
  ({ status, body } = await api.request('/api/canvas', { method: 'POST', body: { canvas: 'http://canvas.example.edu' } }));
  assert.deepEqual([status, body], [400, { error: 'That does not look like a Canvas link.' }]);
  ({ status, body } = await api.request('/api/canvas', { method: 'POST', body: { canvas: `${CANVAS}/courses/10?x=1` } }));
  assert.deepEqual([status, body.baseUrl, body.needsSetup], [200, CANVAS, true]);
  // And taken back: the first page again.
  ({ body } = await api.request('/api/canvas', { method: 'POST', body: { canvas: null } }));
  assert.deepEqual([body.baseUrl, body.needsSetup], ['', true]);
  assert.deepEqual(plain(await api.request('/nothing-here')), { status: 404, body: { error: 'not found' } });
  assert.equal((await api.request('/api/data', { method: 'POST' })).status, 404);
});

test('api: Canvas is recognised by how it answers without a login', async () => {
  const answer = (status, type) => async (url, options) => {
    assert.equal(url, `${CANVAS}/api/v1/users/self`);
    assert.deepEqual([options.credentials, options.redirect], ['omit', 'manual']); // asked as a stranger: no cookie is sent
    return new Response('{}', { status, headers: { 'Content-Type': type } });
  };
  assert.equal(await looksLikeCanvas(CANVAS, answer(401, 'application/json; charset=utf-8')), true);
  assert.equal(await looksLikeCanvas(CANVAS, answer(200, 'text/html')), false);
  assert.equal(await looksLikeCanvas(CANVAS, answer(401, 'text/html')), false);
  assert.equal(await looksLikeCanvas(CANVAS, async () => { throw new TypeError('Failed to fetch'); }), null);
});

test('api: whether anything is at an address, asked before Chrome\'s permission prompt', async () => {
  const seen = [];
  const there = async (url, options) => { seen.push([url, options.mode, options.credentials]); return new Response(''); };
  assert.equal(await somethingAt(CANVAS, there), true);
  assert.deepEqual(seen, [[`${CANVAS}/`, 'no-cors', 'omit']]); // no permission needed and no cookie sent
  assert.equal(await somethingAt('https://john.smith', async () => { throw new TypeError('Failed to fetch'); }), false);
  // Too slow to tell: the student is asked rather than told the address is wrong.
  assert.equal(await somethingAt(CANVAS, async () => { throw new DOMException('timed out', 'TimeoutError'); }), null);
});

test('api: the view, marks and hand-added items, with the server\'s answers', async () => {
  const { get, post } = await synced();
  const { body } = await get('/api/data');
  assert.deepEqual([body.needsSetup, body.baseUrl, body.chatReady], [false, CANVAS, false]);
  assert.deepEqual(body.items.map((i) => [i.id, i.status]), [[100, 'todo'], [101, 'submitted']]);
  assert.deepEqual(body.courses.map((c) => [c.code, c.syllabus, c.calculated]), [['BIO 101', null, { state: 'no-syllabus' }]]);
  assert.ok(!JSON.stringify(body).includes('enzyme lab'), 'instructions are not part of the view');

  assert.deepEqual((await post('/api/mark', { id: 100, done: true })).body.manualDone, [100]);
  assert.deepEqual(plain(await post('/api/mark', { id: 424242, done: true })), { status: 400, body: { error: 'Unknown assignment.' } });
  assert.deepEqual(plain(await post('/api/mark', { id: '100', done: true })), { status: 400, body: { error: 'Unknown assignment.' } });
  for (const [item, error] of [[{ name: '', courseId: 10 }, 'Give it a name.'], [{ name: 'x', courseId: 999 }, 'Pick a class.'], [{ name: 'x', courseId: 10, due: 'never' }, 'That date does not look right.']]) {
    assert.deepEqual(plain(await post('/api/custom', item)), { status: 400, body: { error } });
  }
  const added = await post('/api/custom', { name: '  Buy lab coat ', courseId: 10, due: soon, kind: 'extra', note: 'bookstore', url: 'https://evil.example/x' });
  const mine = added.body.items.find((i) => i.custom);
  assert.deepEqual([mine.name, mine.kind, mine.note, mine.url, mine.due], ['Buy lab coat', 'extra', 'bookstore', `${CANVAS}/courses/10`, soon]);
  assert.deepEqual((await post('/api/mark', { id: mine.id, done: true })).body.manualDone, [100, mine.id]);
  const removed = await post('/api/custom', { remove: mine.id });
  assert.deepEqual([removed.body.items.some((i) => i.custom), removed.body.manualDone], [false, [100]]);
  assert.equal((await post('/api/custom', { remove: mine.id })).status, 400);
});

test('api: without AI everything is answered and nothing is summarised', async () => {
  const { api, get, post } = await synced();
  await api.syllabi.save({ id: 10, code: 'BIO 101', name: 'Intro Biology' }, { bodyText: 'Homework is 40% of the grade and the final exam is 60%. '.repeat(10), pages: [], files: [] });
  assert.deepEqual((await get('/api/data')).body.courses[0].calculated, { state: 'none' });
  assert.deepEqual(plain(await post('/api/grades', { id: 10 })).body, { calculated: { state: 'none' }, unavailable: true });
  assert.deepEqual(plain(await post('/api/grades', { id: 999 })), { status: 404, body: { error: 'Class not found. Refresh the dashboard.' } });
  assert.deepEqual((await post('/api/summaries/announcements', { ids: [1] })).body, { summaries: {}, unavailable: true });
  assert.deepEqual((await post('/api/assignments/100/summary', {})).body, { unavailable: true });
  assert.deepEqual((await post('/api/assignments/100/summary', { cachedOnly: true })).body, { pending: true });
  // Nothing to summarise where Canvas holds no instructions.
  assert.deepEqual((await post('/api/assignments/101/summary', {})).body, { empty: true });
  assert.equal((await post('/api/assignments/424242/summary', {})).status, 404);
});

test('api: with Claude Code to ask, a scheme and a summary are written once and kept', async () => {
  const asked = [];
  let ready = true;
  const ai = { available: () => ready, ask: async (prompt, options) => {
    asked.push(options.kind);
    if (options.kind === 'grades') {
      assert.deepEqual([options.model, options.think], ['sonnet', true]);
      assert.ok(prompt.includes('Homework is 40%') && prompt.includes('- "Reading quiz": 10 points') && !prompt.includes('"score"'));
      return { found: true, basis: 'percent', categories: [{ name: 'Homework', weight: 40, groups: ['Homework'] }, { name: 'Final exam', weight: 60, groups: ['Final'] }], scale: [{ letter: 'A-', min: 90 }] };
    }
    assert.deepEqual([options.model, options.think], ['haiku', false]);
    if (options.kind === 'announcements') return { 1: 'The final exam is Friday at 9 am.' };
    return { summary: 'Write up the lab.', steps: ['Open the template', 'Upload the report', ''], headsUp: '' };
  } };
  const { api, storage, get, post } = await synced({ ai });
  assert.equal((await get('/api/data')).body.chatReady, true);
  const course = { id: 10, code: 'BIO 101', name: 'Intro Biology' };
  const syllabus = { bodyText: 'Homework is 40% of the grade and the final exam is 60%. '.repeat(10), pages: [], files: [] };
  await api.syllabi.save(course, syllabus);

  const { calculated } = (await post('/api/grades', { id: 10 })).body;
  // Only the reading quiz is graded (9 of 10); Canvas itself reports 91.5.
  assert.deepEqual([calculated.state, calculated.percent, calculated.letter, calculated.gradedWeight, calculated.totalWeight], ['ready', 90, 'A-', 40, 100]);
  const shown = (await get('/api/data')).body.courses[0];
  assert.deepEqual([shown.score, shown.calculated.percent], [91.5, 90]);
  await post('/api/grades', { id: 10 });
  // The syllabus is checked again and found the same: the scheme stays, and nothing is asked.
  await api.syllabi.save(course, syllabus);
  assert.equal((await get('/api/data')).body.courses[0].calculated.state, 'ready');
  assert.deepEqual(asked, ['grades'], 'answered from the scheme on file');

  assert.equal((await get('/api/data')).body.announcements[0].summary, null);
  const first = (await post('/api/summaries/announcements', { ids: [1, 999] })).body;
  assert.deepEqual(first, { summaries: { 1: 'The final exam is Friday at 9 am.' }, error: null });
  assert.deepEqual((await post('/api/summaries/announcements', { ids: [1] })).body, first);
  assert.equal((await get('/api/data')).body.announcements[0].summary, 'The final exam is Friday at 9 am.');
  const summary = (await post('/api/assignments/100/summary', {})).body;
  assert.deepEqual(plain(summary), { summary: 'Write up the lab.', steps: ['Open the template', 'Upload the report'], headsUp: '' });
  assert.deepEqual(plain((await post('/api/assignments/100/summary', { cachedOnly: true })).body), plain(summary));
  assert.deepEqual(asked, ['grades', 'announcements', 'assignment']);

  // What was written is kept in the browser, and shown by a later page even with Claude Code gone.
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual((await storage.kept.keys()).filter((k) => /grade|summar/.test(k)).sort(), ['grade-schemes', 'summaries']);
  ready = false;
  const later = new EaselApi(storage, { ai });
  const view = (await later.request('/api/data')).body;
  assert.deepEqual([view.chatReady, view.courses[0].calculated.percent, view.announcements[0].summary], [false, 90, 'The final exam is Friday at 9 am.']);
  assert.deepEqual(plain((await later.request('/api/assignments/100/summary', { method: 'POST', body: {} })).body), plain(summary));
  assert.equal(asked.length, 3);
  // A run that fails is said on the one item; the rest stays up.
  ready = true;
  const failing = new EaselApi(storage, { ai: { ask: async () => { throw new Error('The Claude CLI is not signed in.'); } } });
  await failing.syllabi.load();
  await failing.syllabi.save(course, { ...syllabus, bodyText: syllabus.bodyText + ' Updated.' });
  const stale = (await failing.request('/api/grades', { method: 'POST', body: { id: 10 } })).body;
  assert.deepEqual([stale.calculated.state, stale.calculated.percent, stale.error], ['stale', 90, 'The Claude CLI is not signed in.']);
});

test('api: what a score on one assignment would do to the grade, with no AI', async () => {
  const { post } = await synced();
  // Homework holds the graded quiz (9 of 10) and the lab report (50 points, not graded); the final has nothing yet.
  // Canvas reports 91.5 where its scores add up to 90, so its number is moved by the change: an estimate.
  const open = (await post('/api/assignments/100/what-if', {})).body.whatIf;
  assert.deepEqual(plain(open), { name: 'Lab report', points: 50, score: null, graded: false, counts: true,
    canvas: { now: 91.5, then: null, low: 16.5, high: 99.83, exact: false, shown: true }, calculated: null });
  assert.equal((await post('/api/assignments/100/what-if', { score: 40 })).body.whatIf.canvas.then, 83.17);
  // Work that is graded: the number takes the place of the real score.
  const redo = (await post('/api/assignments/101/what-if', { score: 5 })).body.whatIf;
  assert.deepEqual([redo.score, redo.graded, redo.canvas.then], [9, true, 51.5]);
  assert.equal((await post('/api/assignments/100/what-if', { score: 'full' })).body.whatIf.canvas.then, null);
  assert.deepEqual(plain(await post('/api/assignments/999/what-if', { score: 5 })), { status: 404, body: { error: 'Assignment not found. Refresh the dashboard.' } });
});

test('api: two schemes read at the same moment on a fresh start are both kept', async () => {
  // What the Classes tab does on a new install: it asks for two classes at once, and the background
  // script answers both with an api it has only just made.
  const two = collected();
  two.snapshot.push({
    c: { id: 20, name: 'World History', course_code: 'HIS 110', apply_assignment_group_weights: true, score: 80, grade: 'B-' },
    groups: [{ id: 3, name: 'Homework', group_weight: 40 }, { id: 4, name: 'Final', group_weight: 60 }],
    as: [{ id: 200, name: 'Essay', due_at: earlier, points_possible: 10, submission_types: ['online_upload'], assignment_group_id: 3, description: '',
      submission: { submitted_at: earlier, workflow_state: 'graded', score: 8 } }],
  });
  const storage = memoryStorage();
  const first = new EaselApi(storage);
  await first.request('/api/canvas', { method: 'POST', body: { canvas: 'canvas.example.edu' } });
  await first.state.accept(two);
  const syllabus = { bodyText: 'Homework is 40% of the grade and the final exam is 60%. '.repeat(10), pages: [], files: [] };
  await first.syllabi.save({ id: 10, code: 'BIO 101', name: 'Intro Biology' }, syllabus);
  await first.syllabi.save({ id: 20, code: 'HIS 110', name: 'World History' }, syllabus);

  const scheme = { found: true, basis: 'percent', categories: [{ name: 'Homework', weight: 40, groups: ['Homework'] }, { name: 'Final exam', weight: 60, groups: ['Final'] }], scale: [] };
  // Real storage answers when it answers: here the second reading of what is kept comes back a little
  // later than the first, and Claude takes longer than either.
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let readings = 0;
  const kept = Object.create(storage.kept);
  kept.get = async (name) => {
    const value = await storage.kept.get(name);
    if (name === 'grade-schemes' && readings++ > 0) await sleep(5);
    return value;
  };
  const background = new EaselApi({ ...storage, kept }, { ai: { ask: async () => { await sleep(20); return scheme; } } });
  const answers = await Promise.all([10, 20].map((id) => background.request('/api/grades', { method: 'POST', body: { id } })));
  assert.deepEqual(answers.map((a) => a.body.calculated.percent), [90, 80]);
  // The page, which reads what the background script wrote from storage, shows both.
  const page = new EaselApi(storage, { reloadKept: true });
  assert.deepEqual((await page.request('/api/data')).body.courses.map((c) => [c.code, c.calculated.state, c.calculated.percent]), [['BIO 101', 'ready', 90], ['HIS 110', 'ready', 80]]);
});

test('api: an assignment\'s prompt from the snapshot, then from what the background script collected, and the package', async () => {
  const { api, storage, get, post } = await synced();
  assert.equal((await get('/api/assignments/424242/prompt')).status, 404);
  assert.equal((await get('/api/assignments/..%2F..%2Fx/prompt')).status, 404);

  const snapshotOnly = (await get('/api/assignments/100/prompt')).body;
  assert.match(snapshotOnly.prompt, /# Lab report[\s\S]*Write up the enzyme lab\./);
  assert.ok(snapshotOnly.warnings.some((w) => w.includes('have not been collected yet')));
  assert.equal(snapshotOnly.files, undefined);

  const bytes = Buffer.from([0, 1, 2, 255, 254, 128]);
  const packet = { courseId: 10, assignmentId: 100, collectedAt: new Date().toISOString(),
    assignment: { id: 100, name: 'Lab report', description: 'Full instructions with the template.', rubric: [] },
    resources: [{ name: '../template.docx', url: `${CANVAS}/files/3`, status: 'included', data: bytes.toString('base64') }],
    pages: [{ title: 'Lab safety', url: `${CANVAS}/courses/10/pages/safety`, text: 'Wear goggles.', extra: 'dropped' }] };
  await assert.rejects(api.savePacket({ ...packet, courseId: 11 }), /Unknown assignment or class/);
  await assert.rejects(api.savePacket({ ...packet, assignmentId: 424242, assignment: { id: 424242 } }), /Unknown assignment or class/);
  await assert.rejects(api.savePacket({ ...packet, resources: [{ url: 'javascript:alert(1)' }] }), /Invalid resource/);
  await api.savePacket(packet);
  assert.deepEqual((await storage.cache.keys()).sort(), ['packet.10-100', 'raw']);

  const full = (await get('/api/assignments/100/prompt')).body;
  assert.match(full.prompt, /Full instructions with the template\.[\s\S]*Wear goggles\./);
  assert.deepEqual(plain(full.resources), [{ name: '../template.docx', url: `${CANVAS}/files/3`, status: 'included', error: '', size: 6, path: 'attachments/01---template.docx' }]);
  assert.ok(!full.prompt.includes('dropped'));

  const zipped = await get('/api/assignments/100/package');
  assert.deepEqual([zipped.status, zipped.filename], [200, 'Lab-report-ai-package.zip']);
  const entries = unzip(zipped.bytes);
  assert.deepEqual([...entries.keys()], ['PROMPT.md', 'assignment.md', 'course-context.md', 'MATERIALS.md', 'attachments/01---template.docx']);
  assert.deepEqual([...await entries.get('attachments/01---template.docx')()], [...bytes], 'the attachment is stored byte for byte');

  // A hand-added item has a prompt of its own and nothing to summarise; once its class is gone, neither.
  const added = (await post('/api/custom', { name: 'Poster', courseId: 10 })).body.items.find((i) => i.custom);
  assert.equal((await get(`/api/assignments/${added.id}/prompt`)).status, 200);
  assert.deepEqual((await post(`/api/assignments/${added.id}/summary`, {})).body, { empty: true });
  await api.state.accept({ ...collected(), snapshot: [{ c: { id: 20, name: 'Art History', course_code: 'ART 110' }, groups: [], as: [] }] });
  assert.equal((await get(`/api/assignments/${added.id}/prompt`)).status, 404);
});

test('api: the logged syllabus as a page of text', async () => {
  const { api, get } = await synced();
  assert.deepEqual(plain(await get('/syllabus/10')), { status: 404, body: { error: 'No syllabus saved for this class yet.' } });
  await api.syllabi.save({ id: 10, code: 'BIO 101', name: 'Intro Biology' }, { bodyText: 'The final exam is on December 14 at 9 am.', pages: [], files: [] });
  const { status, body } = await get('/syllabus/10');
  assert.equal(status, 200);
  assert.match(body.text, /^BIO 101 — Intro Biology\nSyllabus as logged [\s\S]*The final exam is on December 14 at 9 am\./);
  // The same in parts, for the page that shows it: the class, when it was saved, and the text under its own headings.
  assert.deepEqual([body.code, body.name, body.body], ['BIO 101', 'Intro Biology', '===== Canvas syllabus page =====\nThe final exam is on December 14 at 9 am.']);
  assert.ok(Date.now() - Date.parse(body.savedAt) < 5000, body.savedAt);
  assert.deepEqual((await get('/api/data')).body.courses[0].syllabus.highlights, ['The final exam is on December 14 at 9 am.']);
  assert.equal((await get('/syllabus/x')).status, 404);
});

test('api: an empty assignment gets what its class says about it elsewhere, with no AI', async () => {
  const { api, get, post } = await synced();
  const inAWeek = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  const said = inAWeek.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  const now = collected();
  now.snapshot[0].as.push({ id: 102, name: 'Arboretum (Extra credit)', points_possible: 15, submission_types: ['online_text_entry'], assignment_group_id: 1, description: '', submission: {} });
  now.announcements.push({ id: 2, context_code: 'course_10', title: 'Arboretum trip', posted_at: earlier, html_url: `${CANVAS}/courses/10/discussion_topics/2`,
    text: `The arboretum extra credit is due ${said} at 5pm. Sign up: https://forms.example.org/trees` });
  await api.state.accept(now);
  await api.syllabi.save({ id: 10, code: 'BIO 101', name: 'Intro Biology' }, { bodyText: 'Extra credit: walk the arboretum trail and write three sentences about one tree. Arboretum extra credit is worth 15 points.', pages: [], files: [] });

  // Canvas has no date on it; the announcement does, so it is listed on that day and says where the date is from.
  const item = (await get('/api/data')).body.items.find((i) => i.id === 102);
  const due = new Date(inAWeek.getFullYear(), inAWeek.getMonth(), inAWeek.getDate(), 17, 0).toISOString();
  assert.deepEqual([item.due, item.allDay, item.found.at], [due, false, due]);
  assert.match(item.found.where, /^the announcement “Arboretum trip”/);
  assert.equal((await get('/api/data')).body.items.find((i) => i.id === 100).found, undefined); // Canvas's own date stands

  const sheet = (await get('/api/assignments/102/prompt')).body;
  assert.deepEqual(sheet.connections.passages.map((p) => p.kind).sort(), ['announcement', 'syllabus']);
  assert.deepEqual(sheet.connections.links.map((l) => l.url), ['https://forms.example.org/trees']);
  assert.deepEqual([sheet.connections.used, sheet.connections.own], [true, false]);
  assert.match(sheet.prompt, /## What the rest of the class says about this assignment[\s\S]*walk the arboretum trail/);
  // There is something to summarise now; with AI off nothing is asked of anyone.
  assert.deepEqual((await post('/api/assignments/102/summary', {})).body, { unavailable: true });
  // The chat's export carries it too.
  const { files, overview } = api.chatExport();
  const file = [...files.keys()].find((f) => /^instructions\/.*arboretum/.test(f));
  assert.match(files.get(file), /## What the rest of the class says about this assignment[\s\S]*### From the announcement “Arboretum trip”/);
  assert.match(overview, /Arboretum \(Extra credit\).*Canvas has no date on it; the announcement “Arboretum trip”/);
});
