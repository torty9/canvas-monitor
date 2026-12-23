// How many times Canvas is asked for a class's pages and files: its own lists first, one by one only
// for what they leave out, and a file's address used while it is fresh
// (extension-only/materials.js, lib/materials-store.js). And the limit on what is downloaded.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { assignmentText, assignmentLinks } = require('../extension-only/assignment');
Object.assign(global, { assignmentText, assignmentLinks }); // materials.js finds these as globals, as in the background script
const { collectMaterials, fetchCourseFile } = require('../extension-only/materials');
const { MaterialsLog, readMaterials } = require('../extension-only/lib/materials-store');
const { memoryStorage } = require('./support/memory');
const { BASE, fakeCanvas } = require('./support/fake-canvas');

const course = { id: 10, code: 'BIO 101', name: 'Bio' };
const HOUR = 3600e3;
const V1 = '2026-11-01T00:00:00Z';
const V2 = '2026-11-20T00:00:00Z';
const NOT_ALLOWED = { status: 401, body: { status: 'unauthorized', errors: [{ message: 'user not authorized to perform that action' }] } };

// A class with ten pages (the first is the front page) and twelve files in its modules, and one more file that only page 3 links to.
// school.lists: true, or what Canvas answers when it hides them. school.unlisted: files a list leaves out.
function classOf({ lists = true, more = 0 } = {}) {
  const school = { lists, unlisted: new Set(), locked: new Set(), lockedModule: false, expired: new Set(), front: 'p0', pages: new Map(), files: new Map(), linked: new Map(), addresses: 0 };
  for (let n = 0; n < 10; n++) school.pages.set(`p${n}`, { title: `Page ${n}`, updated_at: V1, body: `<p>Text of page ${n}.</p>${n === 3 ? '<a href="/courses/10/files/200">Handout</a>' : ''}` });
  for (let n = 0; n < 12; n++) school.files.set(100 + n, { display_name: `Lecture ${n}.txt`, updated_at: V1 });
  school.files.set(200, { display_name: 'Handout.txt', updated_at: V1 });
  for (let n = 0; n < more; n++) school.files.set(1000 + n, { display_name: `Other ${n}.txt`, updated_at: V1 });
  const pageAbout = (slug) => {
    const { body, ...about } = school.pages.get(slug);
    return { ...about, url: slug, html_url: `${BASE}/courses/10/pages/${slug}`, front_page: slug === school.front, ...(school.locked.has(slug) ? { locked_for_user: true } : { locked_for_user: false }) };
  };
  // A new address with every answer; an old one can be made to run out.
  const fileAbout = (id) => ({ id, size: 20, 'content-type': 'text/plain', ...school.files.get(id), ...(school.locked.has(id) ? { locked_for_user: true } : { url: `${BASE}/files/${id}/download?verifier=v${++school.addresses}` }) });
  const paged = (url, all) => {
    const per = Number(url.searchParams.get('per_page')), page = Number(url.searchParams.get('page') || 1);
    const next = new URL(url);
    next.searchParams.set('page', page + 1);
    return { body: all.slice((page - 1) * per, page * per), headers: page * per < all.length ? { Link: `<${next.href}>; rel="next"` } : {} };
  };
  const list = (url, all) => (school.lists === true ? paged(url, all()) : school.lists);
  const canvas = fakeCanvas([
    [/\/courses\/10\/modules\?/, () => ({ body: [{ id: 1, name: 'Week 1', state: school.lockedModule ? 'locked' : 'unlocked', items: [
      ...[...school.pages.keys()].map((slug) => ({ type: 'Page', title: slug, page_url: slug })),
      ...[...school.files.keys()].filter((id) => id < 200).map((id) => ({ type: 'File', title: `File ${id}`, content_id: id }))] }] })],
    [/\/courses\/10\/pages\?/, (url) => list(url, () => [...school.pages.keys()].map(pageAbout))],
    [/\/courses\/10\/files\?/, (url) => list(url, () => [...school.files.keys()].filter((id) => !school.unlisted.has(id)).sort((a, b) => b - a).map(fileAbout))],
    [/\/courses\/10\/front_page$/, () => (school.front ? { body: { ...pageAbout(school.front), body: school.pages.get(school.front).body } } : { status: 404 })],
    [/\/courses\/10\/pages\/(\w+)$/, (url) => { const slug = url.pathname.split('/').pop(); return { body: { ...pageAbout(slug), ...(school.locked.has(slug) ? {} : { body: school.pages.get(slug).body }) } }; }],
    [/\/courses\/10\/files\/(\d+)$/, (url) => ({ body: fileAbout(Number(url.pathname.split('/').pop())) })],
    [/^\/files\/(\d+)\/download/, (url) => (school.expired.has(url.searchParams.get('verifier')) ? { status: 403, body: { message: 'expired' } }
      : new Response(`Text of ${url.pathname.split('/')[2]}, version ${school.files.get(Number(url.pathname.split('/')[2])).updated_at}.`, { headers: { 'Content-Type': 'text/plain' } }))],
    [/\/announcements\?/, () => ({ body: [{ id: 3, title: 'Hi', message: '<p>Welcome.</p>' }] })],
  ]);
  return { school, canvas };
}

// What was asked, without the school's name: [ 'pages/p3', 'files/100', 'files?', '/files/100/download' ].
const asked = (canvas) => canvas.calls.splice(0).map((url) => url.replace(`${BASE}/api/v1/courses/10/`, '').replace(BASE, '').replace(/\?.*/, (q) => (/verifier/.test(q) ? '' : '?')));
const kinds = (list) => list.reduce((o, a) => { const k = a.replace(/\d+/g, '#'); o[k] = (o[k] || 0) + 1; return o; }, {});

async function reader() {
  const storage = memoryStorage();
  const clock = { now: Date.parse('2026-12-01T10:00:00Z') };
  const log = await new MaterialsLog(storage.cache, { now: () => clock.now }).load();
  const deps = { collect: collectMaterials, file: fetchCourseFile, now: () => clock.now };
  const read = () => readMaterials(BASE, [course], log, deps);
  const again = () => { clock.now += 13 * HOUR; return read(); };
  return { storage, clock, log, deps, read, again };
}
const pageText = (rec, slug) => (rec.pages.find((p) => p.slug === slug) || {}).text;

test('the first read asks about its files once, all together, and downloads each from the address it was just given', async () => {
  const { canvas } = classOf();
  try {
    const { log, read, storage } = await reader();
    assert.deepEqual(await read(), { outlines: 1, files: 13, pending: 0 });
    const calls = asked(canvas);
    assert.deepEqual(kinds(calls), { 'modules?': 1, front_page: 1, 'pages/p#': 9, '/api/v#/announcements?': 1, 'files?': 1, '/files/#/download': 13 });
    assert.equal(log.record(10).files.every((f) => f.chars > 0), true);
    // The addresses are for the next few minutes, and are not kept.
    for (const key of await storage.cache.keys()) assert.doesNotMatch(JSON.stringify(await storage.cache.get(key)), /verifier/, key);
  } finally {
    canvas.restore();
  }
});

test('a file\'s address that has run out: Canvas is asked for a new one, once; one from an earlier run is not used at all', async () => {
  const { school, canvas } = classOf();
  try {
    const { log, clock, deps } = await reader();
    // Two files are read; the address of the third has run out when its turn comes.
    const file = (base, courseId, id, options) => { if (id === '110') school.expired.add(new URL(options.known.url).searchParams.get('verifier')); clock.now += 1000; return fetchCourseFile(base, courseId, id, options); };
    const run = await readMaterials(BASE, [course], log, { ...deps, file, until: clock.now + 2500 });
    assert.deepEqual(run, { outlines: 1, files: 3, pending: 10 });
    assert.deepEqual(asked(canvas).slice(-4), ['/files/111/download', '/files/110/download', 'files/110', '/files/110/download']);
    assert.deepEqual(log.record(10).files.filter((f) => f.chars > 0).map((f) => [f.id, f.attempts]).sort(), [['110', 1], ['111', 1], ['200', 1]]);
    // The rest, in a run of its own: each is asked about, because the addresses are not kept.
    await readMaterials(BASE, [course], log, deps);
    assert.deepEqual(kinds(asked(canvas)), { 'files/#': 10, '/files/#/download': 10 });
  } finally {
    canvas.restore();
  }
});

test('a file that says no at a fresh address too is asked for no more than twice, and one that took too long only once', async () => {
  const known = { id: '7', name: 'a.txt', size: 5, updatedAt: V1, type: 'text/plain', locked: false, url: `${BASE}/files/7/download?verifier=old` };
  const about = { id: 7, display_name: 'a.txt', size: 5, updated_at: V1, url: `${BASE}/files/7/download?verifier=new` };
  let answer = { status: 403, body: {} };
  const canvas = fakeCanvas([[/\/courses\/10\/files\/7$/, () => ({ body: about })], [/^\/files\/7\/download/, () => answer]]);
  try {
    let out = await fetchCourseFile(BASE, 10, '7', { known });
    assert.deepEqual([out.error, out.unreachable, asked(canvas)], ['Canvas sent an error or a sign-in page instead of the file.', undefined, ['/files/7/download', 'files/7', '/files/7/download']]);
    answer = { hang: true };
    out = await fetchCourseFile(BASE, 10, '7', { known, before: async () => AbortSignal.timeout(20) });
    assert.deepEqual([out.unreachable, asked(canvas)], [true, ['/files/7/download']]);
    // Easel was closed: nothing more is asked.
    out = await fetchCourseFile(BASE, 10, '7', { known, before: async () => { throw Object.assign(new Error('closed'), { code: 'closed' }); } });
    assert.deepEqual([out.unreachable, asked(canvas)], [true, []]);
  } finally {
    canvas.restore();
  }
});

test('half a day later with nothing changed: four requests for the class, and everything read before is still there', async () => {
  const { canvas } = classOf();
  try {
    const { log, read, again, clock } = await reader();
    await read();
    const before = structuredClone(log.record(10));
    asked(canvas);
    assert.deepEqual(await again(), { outlines: 1, files: 0, pending: 0 });
    assert.deepEqual(asked(canvas), ['modules?', 'pages?', '/api/v1/announcements?', 'files?']);
    const rec = log.record(10);
    assert.deepEqual(rec, { ...before, checkedAt: new Date(clock.now).toISOString() });
    // The file only page 3 links to is still known, though the page was not opened.
    assert.deepEqual(rec.files.find((f) => f.id === '200').from, 'page “Page 3”');
  } finally {
    canvas.restore();
  }
});

test('half a day later with one page and one file changed: only those two are fetched', async () => {
  const { school, canvas } = classOf();
  try {
    const { log, read, again } = await reader();
    await read();
    asked(canvas);
    school.pages.set('p3', { title: 'Page 3', updated_at: V2, body: '<p>The handout is gone. Exam 2 is on December 4.</p>' });
    school.files.get(105).updated_at = V2;
    await again();
    assert.deepEqual(asked(canvas), ['modules?', 'pages?', 'pages/p3', '/api/v1/announcements?', 'files?', '/files/105/download']);
    const rec = log.record(10);
    assert.equal(pageText(rec, 'p3'), 'The handout is gone. Exam 2 is on December 4.');
    assert.equal(pageText(rec, 'p4'), 'Text of page 4.');
    assert.equal(log.text(10, '105'), `Text of 105, version ${V2}.`);
    assert.equal(rec.files.some((f) => f.id === '200'), false); // no page links to it any more
  } finally {
    canvas.restore();
  }
});

test('a school that hides these lists from students: every page and file is asked for by itself, as before', async () => {
  for (const no of [NOT_ALLOWED, { status: 403, body: {} }, { status: 404, body: { message: 'That page has been disabled for this course' } }, { status: 500 }]) {
    const { school, canvas } = classOf({ lists: no });
    try {
      const { log, read, again } = await reader();
      await read();
      asked(canvas);
      school.pages.get('p4').body = '<p>New text.</p>';
      school.pages.get('p4').updated_at = V2;
      await again();
      assert.deepEqual(kinds(asked(canvas)), { 'modules?': 1, 'pages?': 1, front_page: 1, 'pages/p#': 9, '/api/v#/announcements?': 1, 'files?': 1, 'files/#': 13 }, String(no.status));
      const rec = log.record(10);
      assert.deepEqual([pageText(rec, 'p4'), rec.files.length, rec.failed, rec.warnings], ['New text.', 13, [], []]);
    } finally {
      canvas.restore();
    }
  }
});

test('a file the list leaves out, and one or two files, are asked for by themselves', async () => {
  const { school, canvas } = classOf();
  try {
    const { log, read, again } = await reader();
    school.unlisted.add(103); // open to students who have the link
    await read();
    assert.deepEqual(asked(canvas).filter((a) => /^files/.test(a)), ['files?', 'files/103']);
    assert.equal(log.text(10, '103'), `Text of 103, version ${V1}.`);
    school.files = new Map([[100, school.files.get(100)], [101, school.files.get(101)]]);
    school.pages.get('p3').body = '<p>No link.</p>';
    school.pages.get('p3').updated_at = V2;
    await again();
    assert.deepEqual(asked(canvas).filter((a) => /^files/.test(a)), ['files/100', 'files/101']);
    assert.deepEqual(log.record(10).files.map((f) => [f.id, f.chars > 0]), [['100', true], ['101', true]]);
  } finally {
    canvas.restore();
  }
});

test('a class with far more files than are linked: its list is not read to the end for a few', async () => {
  const { canvas } = classOf({ more: 1500 });
  try {
    const out = await collectMaterials(BASE, { courseId: 10 });
    // Newest first, so none of the 13 is on the first pages: two are read (13, then 13 again are missing), and then each is asked for.
    assert.deepEqual(kinds(asked(canvas).filter((a) => /^files/.test(a))), { 'files?': 2, 'files/#': 13 });
    assert.equal(out.files.length, 13);
  } finally {
    canvas.restore();
  }
});

test('a page that is now locked is let go when the modules say so too; one only the list calls locked is asked for', async () => {
  const { school, canvas } = classOf();
  try {
    const { log, read, again } = await reader();
    await read();
    asked(canvas);
    school.locked.add('p5');
    await again();
    assert.deepEqual(asked(canvas).filter((a) => /^pages\//.test(a)), ['pages/p5']);
    assert.equal(pageText(log.record(10), 'p5'), undefined);
    for (const slug of school.pages.keys()) school.locked.add(slug);
    for (const id of school.files.keys()) school.locked.add(id);
    school.lockedModule = true;
    await again();
    assert.deepEqual(asked(canvas), ['modules?', 'pages?', '/api/v1/announcements?', 'files?']);
    assert.deepEqual([log.record(10).pages, log.record(10).files.map((f) => f.locked).includes(false)], [[], false]);
  } finally {
    canvas.restore();
  }
});

test('the front page is looked up in the list, and asked for when another page has become it', async () => {
  const { school, canvas } = classOf();
  try {
    const { log, read, again } = await reader();
    await read();
    school.front = 'p6';
    asked(canvas);
    await again();
    assert.deepEqual(asked(canvas).slice(0, 3), ['modules?', 'pages?', 'front_page']);
    assert.deepEqual(log.record(10).pages.filter((p) => p.front).map((p) => p.slug), ['p6']);
    assert.equal(log.record(10).pages.length, 10);
    await again();
    assert.equal(asked(canvas).includes('front_page'), false);
  } finally {
    canvas.restore();
  }
});

test('a page kept by an older Easel, without the files it links to, is read once more and then left alone', async () => {
  const { canvas } = classOf();
  try {
    const { log, read, again } = await reader();
    await read();
    for (const p of log.record(10).pages) delete p.files;
    asked(canvas);
    await again();
    assert.deepEqual(kinds(asked(canvas)), { 'modules?': 1, front_page: 1, 'pages/p#': 9, '/api/v#/announcements?': 1, 'files?': 1 });
    await again();
    assert.deepEqual(kinds(asked(canvas)), { 'modules?': 1, 'pages?': 1, '/api/v#/announcements?': 1, 'files?': 1 });
    assert.equal(log.record(10).files.length, 13);
  } finally {
    canvas.restore();
  }
});

// ----- 25 MB, and no more -----

const MB = 1024 * 1024;
// A download that arrives a megabyte at a time and says nothing of its size, as Canvas may send one.
function arriving(megabytes) {
  const sent = { parts: 0, stopped: false };
  const part = new Uint8Array(MB);
  const body = new ReadableStream({
    pull(controller) {
      if (sent.parts === megabytes) return controller.close();
      sent.parts++;
      controller.enqueue(part);
    },
    cancel() { sent.stopped = true; },
  });
  return { sent, response: new Response(body, { headers: { 'Content-Type': 'application/pdf' } }) };
}
const pdfAt = (size, download) => fakeCanvas([
  [/\/courses\/10\/files\/7$/, () => ({ body: { id: 7, display_name: 'book.pdf', size, updated_at: V1, url: 'https://files.inscloudgate.net/7' } })],
  [/^https:\/\/files\.inscloudgate\.net\/7$/, download],
]);

test('a file Canvas says is larger than 25 MB is not downloaded; one of exactly 25 MB is', async () => {
  let canvas = pdfAt(25 * MB + 1, () => arriving(1).response);
  try {
    const out = await fetchCourseFile(BASE, 10, '7');
    assert.deepEqual([out.error, out.bytes, out.unreachable, canvas.calls.length], ['The file is larger than 25 MB.', undefined, undefined, 1]);
    // The same when the class's own list said it.
    const known = { name: 'book.pdf', size: 25 * MB + 1, updatedAt: V1, type: 'application/pdf', locked: false, url: 'https://files.inscloudgate.net/7' };
    assert.equal((await fetchCourseFile(BASE, 10, '7', { known })).error, 'The file is larger than 25 MB.');
    assert.equal(canvas.calls.length, 1);
  } finally {
    canvas.restore();
  }
  canvas = pdfAt(25 * MB, () => arriving(25).response);
  try {
    const out = await fetchCourseFile(BASE, 10, '7');
    assert.deepEqual([out.error, out.bytes.length], [undefined, 25 * MB]);
  } finally {
    canvas.restore();
  }
});

test('a file that turns out larger than Canvas said is given up on at 25 MB, not taken in whole', async () => {
  const large = arriving(200);
  let canvas = pdfAt(1000, () => large.response);
  try {
    const out = await fetchCourseFile(BASE, 10, '7');
    assert.deepEqual([out.error, out.bytes, out.unreachable], ['The file is larger than 25 MB.', undefined, undefined]);
    assert.ok(large.sent.parts <= 28, `${large.sent.parts} MB were taken in`);
    assert.equal(large.sent.stopped, true);
  } finally {
    canvas.restore();
  }
  // Where the answer cannot be read part by part, it is measured when it is there.
  canvas = pdfAt(1000, () => { const res = new Response(new Uint8Array(25 * MB + 1)); Object.defineProperty(res, 'body', { value: null }); return res; });
  try {
    assert.equal((await fetchCourseFile(BASE, 10, '7')).error, 'The file is larger than 25 MB.');
  } finally {
    canvas.restore();
  }
});
