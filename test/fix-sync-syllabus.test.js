// The syllabus reader and log (extension-only/lib/canvas.js collectSyllabus, syllabus-store.js)
// when Canvas misbehaves: a file that will not come, a sign-in page in place of a PDF, more links
// than are tried, a long module list, a size that is not true, and a second reader meanwhile.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BASE, fakeCanvas } = require('./support/fake-canvas');
const { collectSyllabus } = require('../extension-only/lib/canvas');
const { SyllabusLog, readSyllabi } = require('../extension-only/lib/syllabus-store');
const { memoryStorage } = require('../extension-only/lib/storage');

const DAY = 24 * 3600 * 1000;
const course = { id: 10, code: 'BIO 101', name: 'Intro Biology' };
const clock = (start = Date.parse('2026-12-01T15:00:00Z')) => {
  const c = { at: start, now: () => c.at, forward: (ms) => { c.at += ms; } };
  return c;
};
// Plain text files are read as they are; no PDF reader is needed for these tests.
const read = async (name, bytes) => ({ text: new TextDecoder().decode(bytes), error: null });

async function collect(routes, want = { courseId: 10 }) {
  const canvas = fakeCanvas(routes);
  try {
    return { r: await collectSyllabus(BASE, want, { bytes: true }), calls: canvas.calls };
  } finally {
    canvas.restore();
  }
}

test('syllabus: a file Canvas will not hand over one day keeps its text, and nothing is logged as changed', async () => {
  let down = false;
  const routes = () => [
    [/^\/api\/v1\/courses\/10\?include/, () => ({ body: { syllabus_body: '<p>See <a href="/courses/10/files/7">Syllabus.txt</a></p>' } })],
    [/^\/api\/v1\/courses\/10\/files\/7$/, () => (down ? { status: 503, body: {} } : { body: { display_name: 'Syllabus.txt', size: 40, updated_at: 'v1', url: `${BASE}/files/7/download` } })],
    [/^\/files\/7\/download/, () => new Response('The final exam is on December 14 at 9 am.')],
    [/./, () => ({ body: [] })],
  ];
  const time = clock();
  const storage = memoryStorage();
  const log = new SyllabusLog(storage.cache, { now: time.now, read });
  const notes = [];
  const deps = { collect: (base, want, options) => collect(routes(), want).then((x) => x.r), note: (events) => notes.push(...events) };
  await readSyllabi(BASE, [course], log, deps);
  const version = log.version(10);
  assert.match(log.text(10), /December 14/);

  // The next day the file's lookup fails once.
  down = true;
  time.forward(DAY);
  assert.deepEqual(await readSyllabi(BASE, [course], log, deps), []);
  assert.equal(log.version(10), version, 'same content, same fingerprint');
  assert.match(log.text(10), /December 14/);
  assert.deepEqual(log.summary(10).problems, ['Syllabus.txt: Couldn’t open this file in Canvas.']);
  // And the day after it is back: still the same, and the problem is gone.
  down = false;
  time.forward(DAY);
  assert.deepEqual(await readSyllabi(BASE, [course], log, deps), []);
  assert.deepEqual([log.version(10), log.summary(10).problems], [version, []]);
  assert.deepEqual(notes.map((e) => e.type), ['syllabus-read']);
});

test('syllabus: a file that changed but would not download keeps the text held, and is tried again', async () => {
  const time = clock();
  const log = new SyllabusLog(memoryStorage().cache, { now: time.now, read });
  const body = (files) => ({ bodyText: 'Intro', pages: [], files });
  await log.save(course, body([{ id: '7', name: 'Syllabus.txt', updatedAt: 'v1', bytes: new TextEncoder().encode('Exam on Friday.') }]));
  const version = log.version(10);
  time.forward(DAY);
  assert.equal(await log.save(course, body([{ id: '7', name: 'Syllabus.txt', updatedAt: 'v2', error: 'Couldn’t download the file.' }])), 'same');
  assert.equal(log.version(10), version);
  // The version held is the old one, so tomorrow the new one is downloaded.
  time.forward(DAY);
  assert.deepEqual(log.wanted([10]), [{ courseId: 10, have: { 7: 'v1' } }]);
});

test('syllabus: a sign-in page sent in place of a PDF is not taken for the file', async () => {
  const { r } = await collect([
    [/^\/api\/v1\/courses\/10\?include/, () => ({ body: { syllabus_body: '<a href="/courses/10/files/7">Syllabus</a>' } })],
    [/^\/api\/v1\/courses\/10\/files\/7$/, () => ({ body: { display_name: 'Syllabus.pdf', size: 900, updated_at: 'v1', url: `${BASE}/files/7/download` } })],
    [/^\/files\/7\/download/, () => new Response('<!DOCTYPE html><title>Sign in</title>', { headers: { 'Content-Type': 'text/html' } })],
    [/./, () => ({ body: [] })],
  ]);
  assert.deepEqual([r.files[0].error, r.files[0].bytes], ['Couldn’t download the file. Canvas sent a web page in its place.', undefined]);
  // So the log does not mark it as read, and it is downloaded again next time.
  const time = clock();
  const log = new SyllabusLog(memoryStorage().cache, { now: time.now, read });
  await log.save(course, r);
  time.forward(DAY);
  assert.deepEqual(log.wanted([10])[0].have, {});
});

test('syllabus: the size Canvas states is not trusted; the download is counted as it comes', async () => {
  const big = new Uint8Array(15 * 1024 * 1024 + 10).fill(65);
  const { r } = await collect([
    [/^\/api\/v1\/courses\/10\?include/, () => ({ body: { syllabus_body: '<a href="/courses/10/files/7">Syllabus</a>' } })],
    [/^\/api\/v1\/courses\/10\/files\/7$/, () => ({ body: { display_name: 'Syllabus.txt', size: 12, updated_at: 'v1', url: `${BASE}/files/7/download` } })],
    [/^\/files\/7\/download/, () => new Response(big)],
    [/./, () => ({ body: [] })],
  ]);
  assert.deepEqual([r.files[0].error, r.files[0].bytes], ['The file is larger than 15 MB.', undefined]);
});

test('syllabus: links keep their address, a syllabus file is not crowded out, and the modules are paged', async () => {
  const links = Array.from({ length: 6 }, (_, n) => `<a href="/courses/10/files/${n + 1}">Reading ${n + 1}</a>`).join(' ');
  const { r, calls } = await collect([
    [/^\/api\/v1\/courses\/10\?include/, () => ({ body: { syllabus_body: `<p>The syllabus is here: <a href="https://docs.example.com/fall">Fall 2026 syllabus</a>. Pages 10&#8211;24.</p>${links}` } })],
    [/modules\?.*page=2/, () => ({ body: [{ id: 99, items: [{ type: 'File', title: 'Course syllabus', content_id: 50 }] }] })],
    [/modules\?/, () => ({ body: [{ id: 1, items: [] }], headers: { Link: `<${BASE}/api/v1/courses/10/modules?include[]=items&per_page=50&page=2>; rel="next"` } })],
    [/^\/api\/v1\/courses\/10\/files\/(\d+)$/, (u) => ({ body: { display_name: `f${u.pathname.split('/').pop()}.txt`, size: 5, updated_at: 'v1', url: `${BASE}/dl/${u.pathname.split('/').pop()}` } })],
    [/^\/dl\//, () => new Response('text')],
    [/./, () => ({ body: [] })],
  ]);
  assert.match(r.bodyText, /^The syllabus is here: Fall 2026 syllabus \(https:\/\/docs\.example\.com\/fall\)\. Pages 10–24\./);
  assert.ok(calls.some((url) => url.includes('page=2')), 'the second page of modules was read');
  assert.equal(r.files.length, 5);
  assert.ok(r.files.some((f) => f.id === '50'), r.files.map((f) => f.id).join(','));
});

test('syllabus: a second reader of the log meanwhile still finds every syllabus', async () => {
  const storage = memoryStorage();
  const log = new SyllabusLog(storage.cache, { read });
  await log.save(course, { bodyText: 'The final is on Friday.', pages: [], files: [] });
  const loading = log.load();
  assert.match(log.text(10), /The final is on Friday/, 'while load() is under way');
  await loading;
  assert.match(log.text(10), /The final is on Friday/);
});

// A syllabus that is a PDF: what the course's syllabus page links to, and the file as Canvas describes it.
const pdfRoutes = (meta, more) => [
  [/^\/api\/v1\/courses\/10\?include/, () => ({ body: { syllabus_body: '<a href="/courses/10/files/7">Ant304- FALL 2026 - Syllabus.pdf</a>' } })],
  [/^\/api\/v1\/courses\/10\/files\/7$/, () => ({ body: { display_name: 'Ant304- FALL 2026 - Syllabus.pdf', size: 900, updated_at: 'v1', ...meta } })],
  ...more,
  [/./, () => ({ status: 404, body: {} })],
];
const PDF = '%PDF-1.7 the syllabus';

test('syllabus: a file whose first address fails is fetched the way Canvas\'s own Download button does', async () => {
  const { r, calls } = await collect(pdfRoutes({ url: `${BASE}/files/7/download?verifier=abc` }, [
    [/^\/files\/7\/download/, () => ({ status: 403, body: {} })],
    [/^\/courses\/10\/files\/7\/download\?download_frd=1$/, () => new Response(PDF, { headers: { 'Content-Type': 'application/pdf' } })],
  ]));
  assert.deepEqual([r.files[0].error, new TextDecoder().decode(r.files[0].bytes)], [undefined, PDF]);
  assert.ok(!calls.some((u) => u.includes('public_url')), 'the third way is not needed');
});

test('syllabus: with no address from Canvas at all, the preview address still gets the file', async () => {
  const { r } = await collect(pdfRoutes({ url: '' }, [
    [/^\/api\/v1\/files\/7\/public_url$/, () => ({ body: { public_url: 'https://cdn.inst-fs-iad-prod.inscloudgate.net/abc/Syllabus.pdf?token=t' } })],
    [/^https:\/\/cdn\.inst-fs-iad-prod\.inscloudgate\.net\/abc\//, () => new Response(PDF, { headers: { 'Content-Type': 'application/pdf' } })],
  ]));
  assert.deepEqual([r.files[0].error, new TextDecoder().decode(r.files[0].bytes)], [undefined, PDF]);
  // An address anywhere else is not followed.
  const { r: away, calls } = await collect(pdfRoutes({ url: '' }, [[/^\/api\/v1\/files\/7\/public_url$/, () => ({ body: { public_url: 'https://files.example.com/Syllabus.pdf' } })]]));
  assert.equal(away.files[0].error, 'Couldn’t download the file. Canvas answered 404.');
  assert.ok(!calls.some((u) => u.includes('example.com')));
});

test('syllabus: a file that will not download says why, and is tried again within minutes, a few times', async () => {
  const failing = pdfRoutes({ url: `${BASE}/files/7/download` }, [[/^\/files\/7\/download/, () => ({ status: 403, body: {} })]]);
  const { r } = await collect(failing);
  assert.deepEqual([r.files[0].error, r.files[0].retry], ['Couldn’t download the file. Canvas answered 403.', true]);
  // A file Canvas has locked for the student is said to be that, and waits for the daily check.
  const { r: locked } = await collect(pdfRoutes({ url: '', locked_for_user: true }, []));
  assert.deepEqual([locked.files[0].error, locked.files[0].retry], ['The file is locked in Canvas.', undefined]);

  const time = clock();
  const log = new SyllabusLog(memoryStorage().cache, { now: time.now, read });
  let routes = failing;
  const deps = { collect: (base, want) => collect(routes, want).then((x) => x.r), note: () => {} };
  await readSyllabi(BASE, [course], log, deps);
  assert.deepEqual(log.summary(10).problems, ['Ant304- FALL 2026 - Syllabus.pdf: Couldn’t download the file. Canvas answered 403.']);
  // Not at once, but ten minutes later: five more times, and then with the daily check.
  time.forward(9 * 60 * 1000);
  assert.deepEqual(log.wanted([10]), []);
  for (let n = 1; n <= 5; n++) {
    time.forward(10 * 60 * 1000);
    assert.equal(log.wanted([10]).length, 1, `try ${n + 1}`);
    await readSyllabi(BASE, [course], log, deps);
  }
  time.forward(10 * 60 * 1000);
  assert.deepEqual(log.wanted([10]), [], 'after five more tries it waits for the daily check');
  time.forward(DAY);
  // The day Canvas hands it over, it is read and the problem is gone.
  routes = pdfRoutes({ url: `${BASE}/files/7/download` }, [[/^\/files\/7\/download/, () => new Response(PDF, { headers: { 'Content-Type': 'application/pdf' } })]]);
  await readSyllabi(BASE, [course], log, deps);
  assert.deepEqual([log.summary(10).problems, log.summary(10).sources], [[], ['the Canvas syllabus page', 'the file “Ant304- FALL 2026 - Syllabus.pdf”']]);
  time.forward(11 * 60 * 1000);
  assert.deepEqual(log.wanted([10]), [], 'and it is not asked for again until tomorrow');
});
