// What Ask Easel is told when a part of Canvas could not be read (lib/chat-context.js): without a word, an old deadline
// reads like a current one.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EaselApi } = require('../extension-only/lib/api');
const { memoryStorage } = require('./support/memory');
const { collectSnapshot } = require('../extension-only/lib/canvas');

const CANVAS = 'https://canvas.example.edu';
const NOW = Date.parse('2026-12-01T15:00:00Z');
const day = (n) => new Date(NOW + n * 864e5).toISOString();
const course = (id, code, name) => ({ c: { id, name, course_code: code }, groups: [], as: [{ id: id * 10, name: `Essay for ${code}`, due_at: day(3), points_possible: 10, submission_types: ['online_upload'], submission: {} }] });
const both = [course(10, 'BIO 101', 'Biology'), course(20, 'HIS 110', 'World History')];
const collected = (more = {}) => ({ canvas: CANVAS, snapshot: both, announcements: [], events: [], warnings: [], failed: [], ...more });

async function exported(...looks) {
  const api = new EaselApi(memoryStorage(), { now: () => NOW });
  await api.request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  for (const look of looks) await (typeof look === 'function' ? look(api) : api.state.accept(look));
  await api.refresh();
  const { files, overview } = api.chatExport();
  const warned = (text) => text.split('\n').filter((l) => l.startsWith('WARNING'));
  return { overview, files, top: warned(overview), of: (name) => warned(files.get(`courses/${name}.md`)) };
}

test('ask easel: a class that could not be read is named, at the top and in its own file', async () => {
  const line = 'WARNING: HIS 110 could not be read this time (Canvas answered 403 for /api/v1/courses/20/assignments). Its assignments, dates and scores here are from an earlier look and may be out of date. Say so when an answer depends on them.';
  const got = await exported(collected(), collected({ snapshot: [both[0]], failed: [20], warnings: ['HIS 110: Canvas answered 403 for /api/v1/courses/20/assignments'] }));
  assert.deepEqual([got.top, got.of('HIS-110'), got.of('BIO-101')], [[line], [line], []]);
  assert.match(got.overview, /Essay for HIS 110/); // what was read before is still there
  assert.ok(got.overview.indexOf(line) < got.overview.indexOf('## Classes'));
});

test('ask easel: one line for every part that failed, and none when everything was read', async () => {
  const { top } = await exported(collected({ warnings: ['Announcements: Canvas answered 500 for /api/v1/announcements', 'Announcements: Canvas answered 502 for /api/v1/announcements', 'Calendar: Canvas took too long to answer.', 'Classes: Canvas sent the rest of the classes from another address, so only the first part of it could be read',
    'BIO 101: Canvas sent the rest of the assignments from another address, so only the first part of it could be read', 'ART 5: Canvas answered 403 for /x', 'Something new'] }));
  assert.deepEqual(top.map((l) => l.replace(/ \(.*\)/, ' (…)')), [
    'WARNING: the announcements could not all be read this time (…), so new ones may be missing here.',
    'WARNING: the calendar could not be read in full this time (…), so its events may be missing here or out of date.',
    'WARNING: the list of classes could not be read in full this time (…), so a class may be missing here.',
    'WARNING: BIO 101 could not be read in full this time (…), so some of its work may be missing here.',
    'WARNING: ART 5 could not be read this time (…), and nothing about it is here.',
    'WARNING: A class could not be read this time (…), and nothing about it is here.',
  ]);
  assert.ok(top.every((l) => !/\.\)|undefined|null/.test(l)));
  assert.deepEqual((await exported(collected())).top, []);
  // Read again without trouble: the word is taken back.
  assert.deepEqual((await exported(collected({ warnings: ['Calendar: no'] }), collected())).top, []);
});

test('ask easel: a class code with a colon, or the start of another code, points at the right class', async () => {
  const snapshot = [course(1, 'BIO 101', 'Biology'), course(2, 'BIO 101: Lab', 'Biology lab'), course(3, 'BIO 1010', 'More biology')];
  const got = await exported(collected({ snapshot, warnings: ['BIO 1010: Canvas answered 500 for /x'] }));
  assert.deepEqual([got.of('BIO-101').length, got.of('BIO-101-Lab').length, got.of('BIO-1010').length], [0, 0, 1]);
  const lab = await exported(collected({ snapshot, warnings: ['BIO 101: Lab: Canvas answered 500 for /x'] }));
  assert.deepEqual([lab.of('BIO-101').length, lab.of('BIO-101-Lab').length], [0, 1]);
  assert.match(lab.top[0], /^WARNING: BIO 101: Lab could not be read this time \(Canvas answered 500/);
});

test('ask easel: the words the reader really writes are understood', async (t) => {
  const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  t.mock.method(globalThis, 'fetch', async (address) => {
    const { pathname } = new URL(address);
    if (pathname === '/api/v1/courses') return answer([{ id: 10, name: 'Biology', course_code: 'BIO 101', enrollments: [{ type: 'student' }] }, { id: 20, name: 'World History', course_code: 'HIS 110', enrollments: [{ type: 'student' }] }]);
    if (/courses\/20\//.test(pathname) || /announcements|calendar_events/.test(pathname)) return answer({ status: 'no' }, 403);
    return answer([]);
  });
  const { top, of } = await exported(collected(), async (api) => api.state.accept(await collectSnapshot(CANVAS)));
  assert.equal(of('HIS-110').length, 1);
  assert.ok(top.some((l) => /^WARNING: HIS 110 could not be read this time \(/.test(l)), top.join('\n'));
  assert.ok(top.some((l) => /^WARNING: the announcements could not/.test(l)), top.join('\n'));
  assert.ok(top.some((l) => /^WARNING: the calendar could not/.test(l)), top.join('\n'));
});
