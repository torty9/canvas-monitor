// Reads of Canvas end when what they were for is over: when the Canvas link is changed or taken
// away, and when everything is erased. What asked for the classes is answered by the Canvas that is
// connected now, and nothing of the other one is kept.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { background, wait, until } = require('./support/background');

const WRONG = 'https://typo.instructure.com';
const RIGHT = 'https://school.instructure.com';
const MOVED = 'The Canvas link changed while Easel was reading. Click Refresh to read the new one.';

// Two Canvases, each with one class of its own: an assignment, a syllabus, and a module.
const canvas = (url) => {
  const { origin, pathname } = new URL(url);
  const [id, code] = origin === WRONG ? [77, 'ART 1'] : [10, 'BIO 101'];
  if (![WRONG, RIGHT].includes(origin)) return new Response('not found', { status: 404 });
  if (pathname === '/api/v1/courses') return [{ id, name: code, course_code: code, enrollments: [{ type: 'student' }] }];
  if (pathname === `/api/v1/courses/${id}`) return { id, syllabus_body: '<p>The final exam is on December 14.</p>' };
  if (pathname.endsWith('/assignments')) return [{ id: 100, name: 'Lab report', points_possible: 10, submission_types: ['online_upload'] }];
  if (pathname.endsWith('/assignments/100')) return { id: 100, name: 'Lab report', points_possible: 10, submission_types: ['online_upload'], description: '<p>Write it up.</p>' };
  if (pathname.endsWith('/modules')) return [{ id: 1, name: 'Week 1', items: [] }];
  return [];
};
const start = () => background({ answer: canvas });
const connect = (ext, link) => ext.api().request('/api/canvas', { method: 'POST', body: { canvas: link } });
const shown = async (ext) => (await ext.api().request('/api/data')).body;
const about = (ext, origin) => ext.net.sent.filter((url) => url.startsWith(origin + '/'));
// Resolves with the answer, or fails when there is none within two seconds.
const soon = (answer, what) => Promise.race([answer, wait(2000).then(() => assert.fail(`${what}: no answer`))]);

test('a wrong Canvas link corrected while its Canvas is being read: that read ends, and the right one is read at once', async () => {
  const ext = await start();
  await connect(ext, WRONG);
  const slow = ext.net.gate(`${WRONG}/api/v1/courses`); // it never answers
  const first = ext.send({ type: 'sync' });
  await slow.reached();
  await connect(ext, RIGHT);
  assert.deepEqual(await soon(ext.send({ type: 'sync' }), 'the new link'), { ok: true, error: null });
  assert.equal(slow.stopped, 1, 'the request to the old address was dropped');
  assert.deepEqual(await soon(first, 'the first'), { ok: true, error: null }, 'what asked first is answered by the new one too');
  const page = await shown(ext);
  assert.deepEqual([page.baseUrl, page.error, page.courses.map((c) => c.code)], [RIGHT, null, ['BIO 101']]);
  const asked = about(ext, WRONG).length;
  slow.open();
  await wait(30);
  assert.deepEqual([about(ext, WRONG).length, (await ext.storage.cache.get('raw')).canvas], [asked, RIGHT]);
  assert.equal(ext.changed.heard.size, 0, 'the link is watched only while Canvas is read');
});

test('the same, when the background script has not been told of the change yet', async () => {
  // Chrome tells of it a moment later than it is so.
  const ext = await start();
  await connect(ext, WRONG);
  const slow = ext.net.gate(`${WRONG}/api/v1/courses/77/assignments`);
  const first = ext.send({ type: 'sync' });
  await slow.reached();
  ext.changed.heard.clear();
  await connect(ext, RIGHT);
  slow.open(); // the old Canvas answers in full, and its read goes to be kept
  assert.deepEqual(await soon(first, 'the first'), { ok: true, error: null });
  const page = await shown(ext);
  assert.deepEqual([page.error, page.courses.map((c) => c.code)], [null, ['BIO 101']]);
});

test('the link taken away while Canvas is read: the read ends, and no failure is said', async () => {
  const ext = await start();
  await connect(ext, WRONG);
  const slow = ext.net.gate(`${WRONG}/api/v1/courses`);
  const first = ext.send({ type: 'sync' });
  await slow.reached();
  await ext.storage.kept.remove('canvas');
  assert.deepEqual(await soon(first, 'the read'), { ok: false, error: null });
  assert.deepEqual([slow.stopped, await ext.storage.kept.get('status'), (await shown(ext)).error], [1, null, null]);
});

// What a page asks for after the classes, and where it waits.
const LATER = [
  [{ type: 'read-syllabi' }, '/api/v1/courses/77?include[]=syllabus_body', 'syllabus.77'],
  [{ type: 'read-materials' }, '/api/v1/courses/77/modules', 'materials.77'],
  [{ type: 'assignment-materials', courseId: 77, assignmentId: 100 }, '/assignments/100', 'packet.77-100'],
];

test('syllabi, class files and an assignment being read from the old Canvas end too, and nothing of them is kept', async () => {
  for (const [message, where, key] of LATER) {
    const ext = await start();
    await connect(ext, WRONG);
    assert.equal((await ext.send({ type: 'sync' })).ok, true);
    const slow = ext.net.gate(where);
    const answer = ext.send(message);
    await slow.reached();
    const asked = about(ext, WRONG).length;
    await connect(ext, RIGHT);
    const out = await soon(answer, message.type);
    if (message.type === 'assignment-materials') assert.deepEqual([out.ok, out.error], [false, MOVED]);
    assert.deepEqual([slow.stopped > 0, about(ext, WRONG).length, await ext.storage.cache.get(key)], [true, asked, null], message.type);
    assert.equal((await soon(ext.send({ type: 'sync' }), 'the next read')).ok, true);
  }
});

test('erasing ends every read under way, keeps nothing of it, and starts none', async () => {
  for (const [message, where] of [[{ type: 'sync' }, '/api/v1/courses/77/assignments'], ...LATER]) {
    const ext = await start();
    await connect(ext, WRONG);
    if (message.type !== 'sync') assert.equal((await ext.send({ type: 'sync' })).ok, true);
    const slow = ext.net.gate(where);
    const answer = ext.send(message);
    await slow.reached();
    const asked = about(ext, WRONG).length;
    // Asked for in the same moment: it waits for the erase, and then there is no Canvas to read.
    const [erased, late] = await soon(Promise.all([ext.send({ type: 'erase' }), ext.send({ type: 'sync' })]), `erase during ${message.type}`);
    assert.deepEqual([erased.ok, late.ok, slow.stopped > 0], [true, false, true], message.type);
    await soon(answer, message.type);
    slow.open();
    await wait(30);
    assert.deepEqual([about(ext, WRONG).length, await ext.storage.cache.keys(), ext.keys()], [asked, [], []], `${message.type}: something was read or kept after the erase`);
  }
  // Pressed a moment before the erase: the read has not begun, and does not begin.
  const ext = await start();
  await connect(ext, WRONG);
  const early = ext.send({ type: 'sync' });
  await ext.send({ type: 'erase' });
  assert.equal((await soon(early, 'the read')).ok, false);
  await wait(30);
  assert.deepEqual([await ext.storage.cache.keys(), ext.keys()], [[], []]);
});
