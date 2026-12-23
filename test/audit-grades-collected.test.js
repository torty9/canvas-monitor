// The files collected for one assignment (savePacket and tidyPackets in lib/api.js): what stays when Canvas does not hand a
// file over again, and when they are let go.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EaselApi } = require('../extension-only/lib/api');
const { collectAssignment } = require('../extension-only/assignment');
const { memoryStorage } = require('./support/memory');
const { unzip } = require('../extension-only/lib/unzip');

const CANVAS = 'https://canvas.example.edu';
const HOUR = 3600e3;
const DAY = 24 * HOUR;
const plain = (value) => JSON.parse(JSON.stringify(value));
const said = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const KEY = 'packet.10-100';

const DESCRIPTION = '<p>Fill in the <a href="/courses/10/files/7">report template</a>, read <a href="/courses/10/pages/rules">the rules</a>, and look at <a href="/files/8/download?wrap=1">the sample</a>.</p>';
const collected = (as) => ({ canvas: CANVAS, announcements: [], events: [], warnings: [], failed: [], snapshot: [{ c: { id: 10, name: 'Biology', course_code: 'BIO 101' }, groups: [], as }] });
const report = { id: 100, name: 'Lab report', due_at: null, points_possible: 10, submission_types: ['online_upload'], description: DESCRIPTION, submission: {} };

// A Canvas that answers as `state` says: state.files = { id: { name, text } | status | { locked } }, state.pages = { slug: { title, body } | status }.
async function school(t, state) {
  const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  t.mock.method(globalThis, 'fetch', async (address) => {
    const { pathname } = new URL(address);
    const file = /\/files\/(\d+)$/.exec(pathname);
    const load = /^\/load\/(\d+)$/.exec(pathname);
    const page = /\/pages\/(\w+)$/.exec(pathname);
    if (/\/assignments\/100$/.test(pathname)) return answer({ ...report, description: state.description || DESCRIPTION });
    const got = file ? state.files[file[1]] : load ? state.files[load[1]] : page ? state.pages[page[1]] : 404;
    if (got === undefined) return answer({}, 404);
    if (typeof got === 'number') return answer({ status: 'no' }, got);
    if (got.down) throw new TypeError('Failed to fetch');
    if (got.locked) return answer({ locked_for_user: true });
    if (page) return answer(got);
    if (load) return new Response(got.text, { headers: { 'Content-Type': 'application/octet-stream' } });
    return answer({ display_name: got.name, size: got.size || got.text.length, url: `${CANVAS}/load/${file[1]}` });
  });
  const storage = memoryStorage();
  const api = new EaselApi(storage);
  await api.request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await api.state.accept(collected([report]));
  // Collected `ago` ms before now.
  const collect = async (ago = 0) => api.savePacket({ ...await collectAssignment(CANVAS, 10, 100), collectedAt: new Date(Date.now() - ago).toISOString() });
  return { storage, api, collect, packet: () => storage.cache.get(KEY), prompt: async () => (await api.request('/api/assignments/100/prompt')).body,
    zip: async () => unzip((await api.request('/api/assignments/100/package')).bytes) };
}
const good = () => ({ files: { 7: { name: 'Report template.txt', text: 'Name: ____' }, 8: { name: 'Sample.txt', text: 'A sample.' }, 9: { name: 'Checklist.txt', text: 'Goggles on.' } },
  pages: { rules: { title: 'Lab rules', body: '<p>Wear goggles. See <a href="/courses/10/files/9">the checklist</a> and <a href="https://videos.example.org/lab">the video</a>.</p>' } } });
const brief = (packet) => packet.resources.map((r) => [r.name, r.status, r.keptFrom ? 'earlier' : 'new']);

test('collected files: one that does not come again stays as it was, and the sheet says which day it is from', async (t) => {
  const canvas = good();
  const { collect, packet, prompt, zip } = await school(t, canvas);
  await collect(25 * HOUR);
  const first = await packet();
  assert.deepEqual(brief(first), [['Report template.txt', 'included', 'new'], ['Lab rules', 'context', 'new'], ['Sample.txt', 'included', 'new'], ['Checklist.txt', 'included', 'new'], ['the video', 'missing', 'new']]);

  canvas.files[7] = 503;
  canvas.files[8] = { name: 'Sample.txt', text: 'A better sample.' };
  await collect();
  const second = await packet();
  assert.deepEqual(brief(second), [['Report template.txt', 'included', 'earlier'], ['Lab rules', 'context', 'new'], ['Sample.txt', 'included', 'new'], ['Checklist.txt', 'included', 'new'], ['the video', 'missing', 'new']]);
  assert.deepEqual([second.resources[0].data, second.resources[0].size, second.resources[0].keptFrom], [first.resources[0].data, 10, first.collectedAt]);
  assert.equal(atob(second.resources[2].data), 'A better sample.');
  const words = `“Report template.txt” couldn’t be collected this time. The copy here is from ${said(first.collectedAt)}.`;
  const body = await prompt();
  assert.ok(body.warnings.includes(words), body.warnings.join('\n'));
  assert.ok(body.prompt.includes(words));
  assert.equal(new TextDecoder().decode(await (await zip()).get('attachments/01-Report-template.txt')()), 'Name: ____');

  // It fails again: still the day it is really from. Then it comes, and nothing is said any more.
  await collect();
  assert.equal((await packet()).resources[0].keptFrom, first.collectedAt);
  canvas.files[7] = { name: 'Report template v2.txt', text: 'Your name: ____' };
  await collect();
  assert.deepEqual(brief(await packet())[0], ['Report template v2.txt', 'included', 'new']);
  assert.ok(!(await prompt()).warnings.some((w) => /this time/.test(w)));
});

test('collected files: an answer from Canvas about the file is not covered up with the earlier copy', async (t) => {
  const canvas = good();
  const { collect, packet } = await school(t, canvas);
  for (const now of [{ locked: true }, { name: 'Report template.txt', text: 'x', size: 16 * 1024 * 1024 }]) {
    canvas.files[7] = good().files[7];
    await collect(HOUR);
    canvas.files[7] = now;
    await collect();
    const [r] = (await packet()).resources;
    assert.deepEqual([r.status, r.data, r.keptFrom], ['missing', undefined, undefined], JSON.stringify(now));
  }
  // Nor does a file come back that the instructions no longer link to.
  Object.assign(canvas, good());
  await collect(HOUR);
  canvas.description = '<p>Fill in <a href="/courses/10/files/7">the template</a>.</p>';
  canvas.files[7] = { down: true };
  await collect();
  assert.deepEqual(brief(await packet()), [['Report template.txt', 'included', 'earlier']]);
});

test('collected files: a linked page that does not come keeps its text, and what only it links to', async (t) => {
  const canvas = good();
  const { collect, packet, prompt } = await school(t, canvas);
  await collect(26 * HOUR);
  const first = await packet();
  canvas.pages.rules = 500;
  canvas.files[7] = { down: true };
  await collect();
  const second = await packet();
  assert.deepEqual(brief(second), [['Report template.txt', 'included', 'earlier'], ['Lab rules', 'context', 'earlier'], ['Sample.txt', 'included', 'new'], ['Checklist.txt', 'included', 'earlier'], ['the video', 'missing', 'new']]);
  assert.deepEqual(second.pages, first.pages);
  assert.deepEqual(second.resources.map((r) => r.path || null), ['attachments/01-Report-template.txt', null, 'attachments/03-Sample.txt', 'attachments/04-Checklist.txt', null]);
  const body = await prompt();
  assert.ok(body.warnings.includes(`“Report template.txt”, “Lab rules”, and “Checklist.txt” couldn’t be collected this time. The copies here are from ${said(first.collectedAt)}.`), body.warnings.join('\n'));
  assert.match(body.prompt, /Wear goggles\./);
});

test('collected files: the earlier copies stay within what one assignment may take', async (t) => {
  const canvas = good();
  const { collect, packet, storage } = await school(t, canvas);
  await collect(HOUR);
  const old = await packet();
  // 14 MB each: three of them do not fit into 30.
  const big = 'A'.repeat(4 * Math.ceil((14 * 1024 * 1024) / 3));
  for (const r of old.resources) if (r.status === 'included') Object.assign(r, { data: big, size: (big.length / 4) * 3 });
  await storage.cache.set(KEY, old);
  for (const id of [7, 8, 9]) canvas.files[id] = 502;
  await collect();
  const now = await packet();
  assert.deepEqual(now.resources.filter((r) => r.status === 'included').length, 2);
  assert.ok(now.resources.reduce((n, r) => n + (r.size || 0), 0) <= 30 * 1024 * 1024);
});

test('collected files: a package kept by an older Easel, or none at all, is no obstacle', async (t) => {
  const canvas = good();
  const { collect, packet, storage } = await school(t, canvas);
  canvas.files[7] = 503;
  await collect();
  assert.deepEqual(brief(await packet())[0], ['report template', 'missing', 'new']);
  for (const odd of [{}, { courseId: 10, assignmentId: 100 }, { resources: [{ name: 'x', url: 'not an address', status: 'included', size: 1, data: 'QQ==', path: 'attachments/01-x' }] }]) {
    await storage.cache.set(KEY, odd);
    await collect();
    assert.equal((await packet()).resources[0].status, 'missing');
  }
});

// ----- How long they are kept -----

const { dataInventory, exportData } = require('../extension-only/lib/your-data');
const { todoView } = require('../extension-only/lib/todo');
const NOW = Date.parse('2026-12-01T15:00:00Z');
const at = (days) => new Date(NOW + days * DAY).toISOString();
const packetKept = (id, days, data = 'QUJD') => ({ courseId: 10, assignmentId: id, collectedAt: at(days), assignment: { id, name: `Work ${id}`, description: 'Größe: 3 “cm”' }, pages: [], warnings: [],
  resources: [{ name: 'a.txt', url: `${CANVAS}/files/${id}`, status: 'included', data, size: (data.length / 4) * 3, path: 'attachments/01-a.txt' }, { name: 'b', url: 'https://x.example.org/', status: 'missing', error: 'Outside Canvas.' }] });
const work = (id, due, more = {}) => ({ id, name: `Work ${id}`, due_at: due, points_possible: 10, submission_types: ['online_upload'], submission: {}, ...more });
const handedIn = { submission: { workflow_state: 'submitted', submitted_at: at(-61) } };
const closed = { lock_at: at(-1), locked_for_user: true };

async function holding(as, packets, { noted = false, look = {} } = {}) {
  const storage = memoryStorage();
  const api = new EaselApi(storage, { now: () => NOW });
  await api.request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await api.state.accept(collected(as));
  for (const p of packets) await storage.cache.set(`packet.${p.courseId}-${p.assignmentId}`, p);
  if (noted) await api.tidyPackets();
  await api.state.accept({ ...collected(as), ...look });
  await api.tidyPackets();
  return { api, storage, left: async () => (await storage.cache.keys()).filter((k) => /^packet\./.test(k)).map((k) => Number(k.split('-')[1])).sort((a, b) => a - b) };
}

test('collected files: let go when the assignment left Canvas, or is handed in or closed and was due more than six weeks ago', async () => {
  const as = [work(1, at(3)), work(2, at(-41), handedIn), work(3, at(-43), handedIn), work(4, null, handedIn), work(5, at(-43), closed),
    // The last date counts: a discussion's replies, or a placeholder's date that To Do uses.
    { ...work(6, null, { submission_types: ['discussion_topic'], ...closed }), checkpoints: [{ tag: 'reply_to_topic', due_at: at(-50) }, { tag: 'reply_to_entry', due_at: at(-40) }] },
    { ...work(7, null, { submission_types: ['discussion_topic'], ...closed }), checkpoints: [{ tag: 'reply_to_topic', due_at: at(-60) }, { tag: 'reply_to_entry', due_at: at(-50) }] }];
  const packets = [1, 2, 3, 4, 6, 7, 99].map((id) => packetKept(id, -20)).concat(packetKept(5, -2)); // 5 was opened again two days ago
  const { left, storage } = await holding(as, packets);
  assert.deepEqual(await left(), [1, 2, 4, 5, 6]);
  assert.deepEqual(Object.keys(await storage.cache.get('packets')).sort(), [1, 2, 4, 5, 6].map((id) => `packet.10-${id}`));
  // The days go by, and nothing new is collected.
  const later = new EaselApi(storage, { now: () => NOW + 6 * DAY });
  await later.state.load();
  await later.tidyPackets();
  assert.deepEqual(await left(), [1, 4]);
});

test('collected files: work that can still be done keeps them, however long ago it was due', async () => {
  const sentBack = { submission: { score: 4, workflow_state: 'graded', submitted_at: at(-61), redo_request: true } };
  const as = [work(1, at(-50)), work(2, at(-50), { lock_at: at(7) }), work(3, at(-50), sentBack), work(4, null), work(5, null, sentBack),
    // Done, or over: these go.
    work(6, at(-50), { submission: { score: 9, workflow_state: 'graded', submitted_at: at(-51) } }), work(7, at(-50), { submission: { excused: true } }), work(8, at(-50), closed), work(9, at(-50), { ...sentBack, ...closed }),
    // Its closing date has passed since Canvas was last read, and Canvas does not call it locked yet.
    work(10, at(-50), { lock_at: at(-0.1) })];
  const { api, left } = await holding(as, as.map((a) => packetKept(a.id, -48)));
  assert.deepEqual(await left(), [1, 2, 3, 4, 5]);
  // All that To Do lists, and nothing else.
  const lists = todoView(api.state.data, { now: NOW });
  assert.deepEqual(Object.values(lists).flat().map((i) => i && i.id).filter((id) => Number.isInteger(id)).sort((a, b) => a - b), [1, 2, 3, 4, 5]);
  // Marked done by the student, it can be taken back.
  await api.request('/api/mark', { method: 'POST', body: { id: 1, done: true } });
  await api.tidyPackets();
  assert.deepEqual(await left(), [1, 2, 3, 4, 5]);
});

test('collected files: nothing is let go on the word of a list that did not come whole', async () => {
  const gone = [packetKept(99, -20)];
  assert.deepEqual(await (await holding([work(1, at(3))], gone)).left(), []);
  assert.deepEqual(await (await holding([work(1, at(3))], gone, { look: { warnings: ['BIO 101: Canvas sent the rest of the assignments from another address, so only the first part of it could be read'] } })).left(), [99]);
  assert.deepEqual(await (await holding([work(1, at(3))], gone, { look: { snapshot: [], failed: [10], warnings: ['BIO 101: Canvas answered 403 for /x'] } })).left(), [99]);
  // A class that is not in the list is not looked at here at all, nor is anything after a look that failed.
  assert.deepEqual(await (await holding([work(1, at(3))], [{ ...packetKept(1, -20), courseId: 77 }])).left(), [1]);
  const { api, storage, left } = await holding([work(1, at(3))], []);
  await storage.cache.set('packet.10-99', packetKept(99, -20));
  await api.state.fail('Canvas is down.');
  await api.tidyPackets();
  assert.deepEqual(await left(), [99]);
});

test('collected files: those of a sheet that is open stay until it is closed', async () => {
  const { api, storage, left } = await holding([work(3, at(-60), handedIn)], []);
  await storage.cache.set('packet.10-3', packetKept(3, -20));
  api.sheetsOpen = async () => new Set(['packet.10-3']);
  await api.tidyPackets();
  assert.deepEqual(await left(), [3]);
  delete api.sheetsOpen;
  await api.tidyPackets();
  assert.deepEqual([await left(), await storage.cache.get('packets')], [[], null]);
});

test('collected files: their size is noted, and Settings does not read them to say it', async (t) => {
  const { collect, storage, packet } = await school(t, good());
  await collect();
  const listed = async () => (await dataInventory(storage)).find((x) => x.key === KEY);
  const exact = new TextEncoder().encode(JSON.stringify(await packet())).length;
  const read = [];
  const get = storage.cache.get;
  storage.cache.get = (key) => { read.push(key); return get(key); };
  assert.ok(Math.abs((await listed()).bytes - exact) < 200, `${(await listed()).bytes} for ${exact}`);
  assert.ok(!read.includes(KEY));
  storage.cache.get = get;
  // One kept by an older Easel, without the note: measured, and noted by the next sync.
  const old = packetKept(1, -3, 'QUJDRA==');
  const { storage: before } = await holding([work(1, at(3))], []);
  await before.cache.set('packet.10-1', old);
  const size = new TextEncoder().encode(JSON.stringify(old)).length;
  const line = async () => (await dataInventory(before)).find((x) => x.key === 'packet.10-1').bytes;
  assert.equal(await line(), size);
  const api = new EaselApi(before, { now: () => NOW });
  await api.state.load();
  await api.tidyPackets();
  assert.deepEqual(plain(await before.cache.get('packets')), { 'packet.10-1': { bytes: size, at: at(-3) } });
  assert.equal(await line(), size);
  // The export still holds the files themselves, and the note has words of its own.
  const files = unzip((await exportData(before, NOW)).bytes);
  assert.match(new TextDecoder().decode(await files.get('cache/packet.10-1.json')()), /QUJDRA==/);
  assert.match(new TextDecoder().decode(await files.get('README.txt')()), /cache\/packets\.json .* How large each assignment’s collected files are/);
});
