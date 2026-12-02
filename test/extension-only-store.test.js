// Store preparation for the extension-only Easel (store/, see store/listing.md): the package
// that would be uploaded, the listing's texts, the privacy policy, and "Your data".
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const store = require('../store/package');
const { exportData, eraseData, dataInventory } = require('../extension-only/lib/your-data');
const { memoryStorage } = require('../extension-only/lib/storage');
const { unzip } = require('../extension-only/lib/unzip');
const { EaselState } = require('../extension-only/lib/state');

const ROOT = path.join(__dirname, '..');
const EXT = path.join(ROOT, 'extension-only');

test('the package: fit to upload, complete, and nothing in it that should not ship', (t) => {
  assert.deepEqual(store.problems(), []);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const made = store.build(dir);
  // A ZIP any tool opens, well under the store's limit.
  execFileSync('/usr/bin/unzip', ['-tq', made.zipFile]);
  assert.ok(made.bytes < 5 * 1024 * 1024, `${made.bytes} bytes`);
  const listed = execFileSync('/usr/bin/unzip', ['-Z1', made.zipFile]).toString().trim().split('\n').sort();
  assert.equal(listed.length, made.count);
  for (const name of ['manifest.json', 'background.js', 'worker.js', 'pages/dashboard.html', 'pages/privacy.html', 'pages/data.html', 'pages/ai.html', 'lib/api.js', 'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/LICENSE', 'icons/icon-128.png']) {
    assert.ok(listed.includes(name), name);
  }
  // Notes for people, and anything of the current Easel, stay out.
  assert.ok(!listed.some((name) => /README|\.test\.|^test\/|server\.js|^host\/|\.DS_Store/.test(name)), listed.join(' '));

  // The manifest as uploaded: the listing's name and summary, no key, and otherwise the folder's own.
  const uploaded = JSON.parse(execFileSync('/usr/bin/unzip', ['-p', made.zipFile, 'manifest.json']).toString());
  const folder = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
  assert.equal(uploaded.name, store.LISTING.name);
  assert.equal(uploaded.description, store.LISTING.summary);
  assert.equal(uploaded.key, undefined);
  const same = ({ name, description, action, ...rest }) => rest;
  assert.deepEqual(same(uploaded), same(folder));
  assert.equal(folder.name, 'Easel (extension-only)', 'the folder itself keeps the name that tells it apart from Easel Sync');
  // Every other file is the folder's, byte for byte.
  for (const name of ['worker.js', 'lib/classify.js', 'vendor/pdfjs/pdf.worker.min.mjs', 'icons/icon-128.png']) {
    assert.ok(execFileSync('/usr/bin/unzip', ['-p', made.zipFile, name], { maxBuffer: 16 * 1024 * 1024 }).equals(fs.readFileSync(path.join(EXT, name))), name);
  }
  // Built twice, it is the same file: nothing of the day or the computer goes into it.
  assert.ok(fs.readFileSync(made.zipFile).equals(store.zipOf(store.files())));
  // The policy to publish is the page that ships.
  assert.ok(fs.readFileSync(made.policyFile).equals(fs.readFileSync(path.join(EXT, 'pages', 'privacy.html'))));
});

test('the listing: within the store\'s limits, and saying what the extension does and does not do', () => {
  const { name, summary, description } = store.LISTING;
  assert.ok(name.length <= 75 && summary.length <= 132 && description.length <= 16000, `${name.length}/${summary.length}/${description.length}`);
  assert.match(name, /^Easel\b/);
  assert.match(description, /not affiliated with or endorsed by Instructure/);
  // What is promised is what is so: read-only, kept on the computer, AI off until turned on, no key.
  for (const claim of [/only reads/, /never sees your password/, /no account, no server, no analytics and no ads/, /off until you turn it on/, /holds no API key/]) assert.match(description, claim);
  // Plain text, as the store wants it.
  assert.doesNotMatch(description + summary, /<[a-z][^>]*>|\*\*|\]\(/);
  // The guide names every permission the manifest asks for, with its justification.
  const guide = fs.readFileSync(path.join(ROOT, 'store', 'listing.md'), 'utf8');
  const manifest = store.storeManifest();
  for (const permission of [...manifest.permissions, ...(manifest.optional_permissions || []), ...manifest.host_permissions, ...manifest.optional_host_permissions]) {
    assert.ok(guide.includes(`\`${permission}\``), `${permission} has no justification in store/listing.md`);
  }
  assert.ok(guide.includes(`${summary.length} characters`), 'the guide states the summary\'s real length');
  // The screenshots the guide names exist and are the size the store takes.
  for (const file of fs.readdirSync(path.join(ROOT, 'store', 'screenshots')).filter((f) => f.endsWith('.png'))) {
    const png = fs.readFileSync(path.join(ROOT, 'store', 'screenshots', file));
    const size = [png.readUInt32BE(16), png.readUInt32BE(20)];
    assert.deepEqual(size, file.startsWith('promo') ? [440, 280] : [1280, 800], file);
  }
  assert.ok(fs.readdirSync(path.join(ROOT, 'store', 'screenshots')).filter((f) => /^\d-.*\.png$/.test(f)).length >= 1, 'at least one screenshot');
});

test('the privacy policy: one page, with no script, that says what the code does', () => {
  const policy = fs.readFileSync(path.join(EXT, 'pages', 'privacy.html'), 'utf8');
  assert.doesNotMatch(policy, /<script|<link|<img|src=|@import|url\(/i, 'it stands alone, wherever it is published');
  const text = policy.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ');
  for (const said of ['never sees, asks for or stores your password', 'It only ever reads', 'when you open its dashboard and when you press Refresh', 'receive nothing',
    'off until you turn them on', 'holds no API key', 'not your scores', 'Erase everything', 'not affiliated with or endorsed by Instructure']) {
    assert.ok(text.includes(said), said);
  }
  // And the code agrees: no timer reads Canvas, nothing is written to Canvas, no address but Canvas's is fetched.
  assert.doesNotMatch(fs.readFileSync(path.join(EXT, 'worker.js'), 'utf8'), /alarms|setInterval/);
  for (const file of ['lib/canvas.js', 'assignment.js', 'materials.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(EXT, file), 'utf8'), /method:\s*['"](POST|PUT|PATCH|DELETE)/i, file);
  }
  // It is reachable from the dashboard, next to the page that lists and erases what is kept.
  const dashboard = fs.readFileSync(path.join(EXT, 'pages', 'dashboard.html'), 'utf8');
  for (const page of ['ai.html', 'data.html', 'privacy.html']) assert.ok(dashboard.includes(`<a href="${page}">`), page);
});

test('your data: everything kept is listed, exported as readable files, and erased', async () => {
  const storage = memoryStorage();
  assert.deepEqual(await dataInventory(storage), []);
  const empty = await exportData(storage, Date.parse('2026-12-01T12:00:00Z'));
  assert.deepEqual([empty.filename, empty.count], ['easel-data-2026-12-01.zip', 0]);

  const state = await new EaselState(storage).load();
  await state.setCanvas('https://canvas.example.edu');
  await state.accept({ snapshot: [{ c: { id: 10, name: 'Intro Biology', course_code: 'BIO 101' }, groups: [], as: [{ id: 100, name: 'Lab report', points_possible: 50, description: 'Write up the enzyme lab.' }] }] });
  await state.mark(100, true);
  await state.addCustom({ name: 'Buy lab coat', courseId: 10 });
  await storage.kept.set('ai', { on: true });
  await storage.cache.set('syllabus.10', { courseId: 10, bodyText: 'The final exam is on December 14.' });
  await storage.cache.set('packet.10-100', { courseId: 10, assignmentId: 100 });
  await storage.cache.set('../odd key', 'still exported under a safe name');

  const list = await dataInventory(storage);
  assert.deepEqual(list.map((x) => `${x.place}/${x.key}`).sort(), ['cache/../odd key', 'cache/packet.10-100', 'cache/raw', 'cache/syllabus.10', 'kept/ai', 'kept/canvas', 'kept/classes', 'kept/custom', 'kept/overrides', 'kept/status']);
  assert.ok(list.every((x) => x.bytes > 0 && x.what.length > 10));
  assert.equal(list.find((x) => x.key === 'syllabus.10').what, 'One class’s syllabus, as logged');
  assert.ok(list[0].bytes >= list.at(-1).bytes, 'largest first');

  const { bytes, count } = await exportData(storage);
  assert.equal(count, 10);
  const entries = unzip(bytes);
  const names = [...entries.keys()];
  assert.equal(names.length, 11);
  // Names are made from Easel's own keys and cannot leave the archive.
  assert.ok(names.every((name) => /^(README\.txt|(kept|cache)\/[A-Za-z0-9._-]+\.json)$/.test(name)), names.join(' '));
  const read = async (name) => new TextDecoder().decode(await entries.get(name)());
  assert.deepEqual(JSON.parse(await read('kept/overrides.json')).done[100] !== undefined, true);
  assert.equal(JSON.parse(await read('cache/raw.json')).snapshot[0].as[0].description, 'Write up the enzyme lab.');
  assert.match(await read('README.txt'), /kept\/custom\.json {2}\(\d+ bytes\) {2}Items you added by hand/);

  await eraseData(storage);
  assert.deepEqual([await storage.kept.keys(), await storage.cache.keys()], [[], []]);
  // Back to the first page.
  assert.equal((await new EaselState(storage).load()).payload().needsSetup, true);
  assert.equal((await new EaselState(storage).load()).payload().baseUrl, '');
});
