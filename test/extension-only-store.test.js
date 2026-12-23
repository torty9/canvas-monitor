// Store preparation for the extension-only Easel (store/, see store/listing.md): the package
// that would be uploaded, the listing's texts, the privacy policy, and "Your data".
// (The pages themselves, Settings among them, are in extension-only-settings.test.js.)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const store = require('../store/package');
const { exportData, eraseData, dataInventory } = require('../extension-only/lib/your-data');
const { memoryStorage } = require('./support/memory');
const { unzip } = require('../extension-only/lib/unzip');
const { EaselState } = require('../extension-only/lib/state');

const ROOT = path.join(__dirname, '..');
const EXT = path.join(ROOT, 'extension-only');
// The package is made of what git knows: without a repository there is nothing to test it against.
const NEEDS_GIT = { skip: !store.inRepository() && store.NEEDS_REPOSITORY };
// The words of a page, without its markup: what a reader of the privacy policy reads.
const wordsOf = (html) => html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(style|head|header)\b[\s\S]*?<\/\1>/g, ' ').replace(/<\/?a\b[^>]*>/g, '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();

test('the package: fit to upload, complete, and nothing in it that should not ship', NEEDS_GIT, (t) => {
  assert.deepEqual(store.problems(), []);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-store-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const made = store.build(dir);
  // A ZIP any tool opens, well under the store's limit.
  execFileSync('/usr/bin/unzip', ['-tq', made.zipFile]);
  assert.ok(made.bytes < 5 * 1024 * 1024, `${made.bytes} bytes`);
  const listed = execFileSync('/usr/bin/unzip', ['-Z1', made.zipFile]).toString().trim().split('\n').sort();
  assert.equal(listed.length, made.count);
  for (const name of ['manifest.json', 'background.js', 'worker.js', 'pages/dashboard.html', 'pages/settings.html', 'pages/privacy.html', 'pages/syllabus.html', 'pages/data.html', 'pages/ai.html', 'pages/moved.js', 'pages/todo.css', 'lib/api.js', 'lib/pdf-needs.mjs', 'vendor/pdfjs/pdf.mjs', 'vendor/pdfjs/LICENSE', 'icons/icon-128.png']) {
    assert.ok(listed.includes(name), name);
  }
  // Notes for people, the tests and the helper stay out.
  assert.ok(!listed.some((name) => /README|\.test\.|^test\/|server\.js|^host\/|\.DS_Store/.test(name)), listed.join(' '));

  // The manifest as uploaded: the listing's name and summary, no key, and otherwise the folder's own.
  const uploaded = JSON.parse(execFileSync('/usr/bin/unzip', ['-p', made.zipFile, 'manifest.json']).toString());
  const folder = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
  assert.equal(uploaded.name, store.LISTING.name);
  assert.equal(uploaded.description, store.LISTING.summary);
  assert.equal(uploaded.key, undefined);
  const same = ({ name, description, action, ...rest }) => rest;
  assert.deepEqual(same(uploaded), same(folder));
  assert.equal(folder.name, 'Easel (extension-only)', 'the folder itself keeps the name that tells it apart from the Easel in the store');
  // Every other file is the folder's, byte for byte.
  for (const name of ['worker.js', 'lib/classify.js', 'vendor/pdfjs/pdf.worker.mjs', 'icons/icon-128.png']) {
    assert.ok(execFileSync('/usr/bin/unzip', ['-p', made.zipFile, name], { maxBuffer: 16 * 1024 * 1024 }).equals(fs.readFileSync(path.join(EXT, name))), name);
  }
  // Built twice, it is the same file: nothing of the day or the computer goes into it.
  assert.ok(fs.readFileSync(made.zipFile).equals(store.zipOf(store.files())));
  // The policy to publish has the words of the page that ships, to the letter, and stands alone
  // wherever it is put: the page in the extension loads Easel's stylesheet and header, which a
  // page on the web has no way to load.
  const published = fs.readFileSync(made.policyFile, 'utf8');
  assert.equal(published, store.policyPage());
  assert.equal(wordsOf(published), wordsOf(fs.readFileSync(path.join(EXT, 'pages', 'privacy.html'), 'utf8')));
  assert.doesNotMatch(published, /<script|<link|<img|<header|src=|@import|url\(|href="(?!https:\/\/)/i, 'it stands alone, wherever it is published');
  assert.match(published, /<title>Easel: privacy policy<\/title>/);
});

test('the package: every script in it is one a person can read, and what the store rejected would be caught', NEEDS_GIT, () => {
  const scripts = store.files().filter(([name]) => /\.m?js$/.test(name));
  assert.ok(scripts.some(([name]) => name === 'vendor/pdfjs/pdf.worker.mjs'), 'the files of pdf.js are looked at as well');
  assert.deepEqual(scripts.filter(([name, bytes]) => store.unreadable(name, bytes.toString('utf8'))).map(([name]) => name), []);
  // The three signs, each by itself: the name, joined lines, and the lines the store quoted from pdf.js.
  assert.match(store.unreadable('vendor/pdfjs/pdf.min.mjs', 'export {};\n'), /minified/);
  assert.match(store.unreadable('vendor/pdfjs/pdf.mjs', 'var a=1;'.repeat(5000)), /lines joined/);
  assert.match(store.unreadable('a.js', "var JS = 'java' + SCRIPT + ':';\n"), /from pieces/);
  assert.match(store.unreadable('a.js', 'scriptTag = function(t) { return "<" + d + ">" + t + "</" + d + ">" };\n'), /from pieces/);
  assert.equal(store.unreadable('a.js', "const page = '<p>' + text + '</p>';\n"), null);
});

test('the package, as a store user gets it: no page calls Easel by a developer\'s name for it', NEEDS_GIT, () => {
  const packaged = new Map(store.files().map(([name, bytes]) => [name, bytes.toString('utf8')]));
  // Tab titles: "Easel" and "<Page> · Easel", whatever the folder's own pages say.
  const title = (name) => /<title>([^<]*)<\/title>/.exec(packaged.get(name))[1];
  assert.deepEqual(['dashboard', 'settings', 'privacy', 'syllabus', 'ai', 'data'].map((page) => title(`pages/${page}.html`)),
    ['Easel', 'Settings · Easel', 'Privacy · Easel', 'Syllabus · Easel', 'Settings · Easel', 'Settings · Easel']);
  const developerWords = /extension-only|localhost|Easel Sync/i;
  for (const [name, text] of packaged) {
    // What a page shows: its title, its text, its tooltips and labels. And what its script can put there.
    if (/^pages\/.+\.html$/.test(name)) assert.doesNotMatch(store.shownOnPage(text), developerWords, name);
    if (/^(pages\/.+|worker)\.js$/.test(name)) assert.doesNotMatch(store.shownByScript(text), developerWords, name);
    // The pill that named the version in the header of the secondary pages, and its tooltip, are gone.
    if (/^pages\/.+\.html$/.test(name) && name !== 'pages/dashboard.html') assert.doesNotMatch(text, /class="pill"|\stitle="/, name);
  }
  // The check is one the packaging script makes itself, so a build with such a word is refused, not shipped.
  assert.match(store.shownOnPage('<title>Easel (extension-only)</title><p>x</p>'), /extension-only/);
  assert.match(store.shownOnPage('<span title="It does not use the dashboard on localhost.">x</span>'), /localhost/);
  assert.doesNotMatch(store.shownOnPage('<!-- separate from Easel Sync --><script>// localhost</script><p>Easel</p>'), developerWords);
  assert.doesNotMatch(store.shownByScript('// The dashboard of the extension-only Easel\nconst a = 1; // not Easel Sync\n/* localhost */'), developerWords);
  assert.match(store.shownByScript("say('Keep Chrome open with the Easel Sync extension turned on.');"), developerWords);
});

test('the listing: within the store\'s limits, and saying what the extension does and does not do', () => {
  const { name, summary, description } = store.LISTING;
  assert.ok(name.length <= 75 && summary.length <= 132 && description.length <= 16000, `${name.length}/${summary.length}/${description.length}`);
  assert.match(name, /^Easel\b/);
  assert.match(description, /not affiliated with or endorsed by Instructure/);
  // What is promised is what is so: read-only, kept on the computer, AI off until turned on.
  for (const claim of [/only reads/, /never sees your password/, /reads only while Easel is open, never when it's closed/, /stays in your browser, on your computer/, /No Easel account, no ads, no tracking/, /off until you turn it on/]) assert.match(description, claim);
  // The name and the summary are what the store's search reads first, so they carry the words a student types
  // there (2026-12-13: "coursework" was typed by no one): a to-do list, grades, a dashboard, assignments, due dates.
  // One plain phrase each, and what Easel works with named after "for", never as its own name.
  assert.equal(name, 'Easel: To-do list and grades dashboard for Canvas');
  assert.match(summary, /^For students: assignments, due dates, and grades from all your Canvas classes on one calm page\. Read-only, kept in your browser\.$/);
  // It opens on the student's trouble and on what Easel does about it; then the tagline, which the summary
  // no longer has room for; that it is free, how to start and who made it come right after.
  const [hook, what, tagline, free] = description.split('\n\n');
  assert.match(hook, /^Your due dates are in Canvas\. Somewhere\./);
  assert.match(what, /^Easel pulls it together: what's due, what's overdue.*Ask Easel, the AI chat/);
  assert.equal(tagline, 'Put your Canvas where you can see it.');
  assert.equal(free, 'Free, and set up in one step. Made by a student, for students in high school, college, and university.');
  // The words students search for, each where it is true of Easel and none more than the store's own line for
  // keyword spam allows (five). Not there, because Easel is not one: a planner, a tracker, a reminder, a GPA.
  for (const word of [/to-do list/g, /homework/g, /missing/g, /deadline/g, /what-if grade calculator/g, /Chrome extension/g, /Canvas LMS/g, /students/g, /dashboard/g]) {
    const said = (description.match(word) || []).length;
    assert.ok(said >= 1 && said <= 5, `${word} is said ${said} times`);
  }
  assert.doesNotMatch(name + summary + description, /planner|tracker|reminder|GPA/i);
  assert.match(description, /paste your school's Canvas link/);
  // What it says Easel reads is what the code reads: modules as pages and documents, not as recordings,
  // the announcements of the term on an assignment and 3 weeks of them under Updates.
  assert.match(description, /the pages and files in your modules/);
  assert.match(description, /pages and documents \(PDF, Word, PowerPoint\), not recordings/);
  assert.match(description, /this term's announcements/);
  assert.match(description, /Updates puts 3 weeks of announcements/);
  assert.match(fs.readFileSync(path.join(EXT, 'lib', 'api.js'), 'utf8'), /materials: this\.materials,/);
  assert.match(description, /Enter the score you expect on a graded assignment/);
  // The AI: named as Ask Easel, off until turned on, and plain about where the text goes and what each choice needs.
  const block = (heading) => description.split('\n\n').find((b) => b.startsWith(heading + '\n')) || '';
  assert.match(block('Ask Easel'), /Ask Easel answers from your assignments, rubrics, grades, syllabus, and announcements, and from the pages and documents in your modules/);
  const ai = block('If you turn on AI');
  for (const said of [/goes to Anthropic or OpenAI under your own account\. Easel sends it nowhere else/, /your scores and grades, your due dates, the items you added or marked done, and the text of your class pages and files/,
    /ChatGPT: nothing to install/, /your name, email address, and sign-in are kept in your browser/, /Claude: runs through Claude Code on your computer\. It needs a Mac or Linux computer and one setup command in Terminal/,
    /\.easel in your home folder\) that "Erase everything" in Settings deletes. If it can.t, you delete the folder yourself/]) assert.match(ai, said);
  assert.match(description, /not affiliated with or endorsed by Instructure \(the maker of Canvas\), OpenAI, or Anthropic\.$/);
  // No hype, nothing technical, and the store's own word for spam: one keyword more than a few times.
  assert.doesNotMatch(description, /API key|\.docx|\.rtf|helper program|optional AI|never miss|best |#1|guarantee/i);
  assert.ok((description.match(/Canvas/g) || []).length <= 7);
  // Plain text, as the store wants it.
  assert.doesNotMatch(description + summary, /<[a-z][^>]*>|\*\*|\]\(/);
  // The guide names every permission the manifest asks for, with its justification.
  const guide = fs.readFileSync(path.join(ROOT, 'store', 'listing.md'), 'utf8');
  const manifest = store.storeManifest();
  for (const permission of [...manifest.permissions, ...(manifest.optional_permissions || []), ...manifest.host_permissions, ...manifest.optional_host_permissions]) {
    assert.ok(guide.includes(`\`${permission}\``), `${permission} has no justification in store/listing.md`);
  }
  assert.ok(guide.includes(`${summary.length} characters`), 'the guide states the summary\'s real length');
  // What the reviewer is told is what is so: one install-time permission and one asked for later, a helper for Claude only, and no button that is not there.
  assert.match(guide, /`storage` as the install-time\s+permission and `nativeMessaging` as the one asked for later/);
  assert.match(guide.replace(/\n> /g, ' '), /with ChatGPT, after a sign-in on OpenAI's own page and with nothing installed; with Claude, through a separate helper program/);
  assert.doesNotMatch(guide, /Look for Claude Code|AI settings page|`storage` as the only/);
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
  // Inside the extension it has Easel's header and stylesheet and no script; the copy that is published stands alone (see the package's test).
  assert.doesNotMatch(policy, /<script|@import|url\(/i);
  assert.doesNotMatch(store.policyPage(), /<script|<link|<img|src=|@import|url\(/i, 'it stands alone, wherever it is published');
  const text = wordsOf(policy);
  for (const said of ['never sees, asks for, or stores your password', 'It only ever reads', 'when you open its dashboard, when you open an assignment in it, when you click Refresh', 'never after its pages are closed',
    'When you close the last one, a read that is under way stops', 'With AI off, Easel sends your data to no one',
    'files you have already submitted', 'the .easel folder in your home folder', 'receive none of it',
    'off until you turn them on', 'holds no API key', 'not your scores', 'Erase everything', 'not affiliated with or endorsed by Instructure']) {
    assert.ok(text.includes(said), said);
  }
  // And the code agrees: no timer reads Canvas, nothing is written to Canvas, no address but Canvas's is fetched.
  assert.doesNotMatch(fs.readFileSync(path.join(EXT, 'worker.js'), 'utf8'), /alarms|setInterval/);
  // Every request to Canvas first asks whether a page of Easel is still open (test/extension-only-background-erase.test.js
  // closes one in the middle of a read), and a trial run of the AI is refused while AI is off.
  for (const file of ['lib/canvas.js', 'assignment.js', 'materials.js']) {
    const source = fs.readFileSync(path.join(EXT, file), 'utf8');
    const requests = source.match(/\bfetch\([^\n]*/g) || [];
    assert.ok(requests.length > 0 && requests.every((line) => /signal: await (before|signal)\(/.test(line)), `${file}: ${requests.find((line) => !/signal: await (before|signal)\(/.test(line))}`);
  }
  assert.match(fs.readFileSync(path.join(EXT, 'worker.js'), 'utf8'), /if \(!on\) return \{ ok: false, error: 'AI is off\. Turn on AI to test it\.' \};/);
  for (const file of ['lib/canvas.js', 'assignment.js', 'materials.js']) {
    assert.doesNotMatch(fs.readFileSync(path.join(EXT, file), 'utf8'), /method:\s*['"](POST|PUT|PATCH|DELETE)/i, file);
  }
  // It is reachable from the dashboard and from Settings, and leads to where what is kept is listed and erased.
  // (The dashboard links to Settings, or to the old pages that now only lead there.)
  const dashboard = ['dashboard.html', 'dashboard.js'].map((file) => fs.readFileSync(path.join(EXT, 'pages', file), 'utf8')).join('\n');
  assert.match(dashboard, /privacy\.html/);
  assert.match(dashboard, /settings\.html|ai\.html/);
  assert.match(fs.readFileSync(path.join(EXT, 'pages', 'settings.html'), 'utf8'), /<a [^>]*href="privacy\.html"/);
  assert.match(policy, /<a href="settings\.html#data">Your data<\/a>/);
});

test('your data: everything kept is listed, exported as readable files, and erased', async () => {
  const storage = memoryStorage();
  assert.deepEqual(await dataInventory(storage), []);
  // The file's name carries the student's own date, not the UTC one.
  const when = Date.parse('2026-12-01T12:00:00Z'), day = new Date(when), two = (n) => String(n).padStart(2, '0');
  const empty = await exportData(storage, when);
  assert.deepEqual([empty.filename, empty.count], [`easel-data-${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}.zip`, 1]);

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
  assert.equal(list.find((x) => x.key === 'syllabus.10').what, 'One class’s syllabus, as saved: BIO 101');
  assert.ok(list[0].bytes >= list.at(-1).bytes, 'largest first');

  const { bytes, count } = await exportData(storage);
  assert.equal(count, 11, 'every file in the ZIP, README.txt included');
  const entries = unzip(bytes);
  const names = [...entries.keys()];
  assert.equal(names.length, 11);
  // Names are made from Easel's own keys and cannot leave the archive.
  assert.ok(names.every((name) => /^(README\.txt|(kept|cache)\/[A-Za-z0-9._-]+\.json)$/.test(name)), names.join(' '));
  const read = async (name) => new TextDecoder().decode(await entries.get(name)());
  assert.deepEqual(JSON.parse(await read('kept/overrides.json')).marks['https://canvas.example.edu'][100] !== undefined, true);
  assert.equal(JSON.parse(await read('cache/raw.json')).snapshot[0].as[0].description, 'Write up the enzyme lab.');
  assert.match(await read('README.txt'), /kept\/custom\.json {2}\(\d+ bytes\) {2}Items you added/);

  await eraseData(storage);
  assert.deepEqual([await storage.kept.keys(), await storage.cache.keys()], [[], []]);
  // Back to the first page.
  assert.equal((await new EaselState(storage).load()).payload().needsSetup, true);
  assert.equal((await new EaselState(storage).load()).payload().baseUrl, '');
});

test('your data: what the dashboard page keeps for itself is listed, exported and erased too', async () => {
  // The page's own storage (localStorage), as the dashboard leaves it.
  const held = new Map();
  const page = { get length() { return held.size; }, key: (i) => [...held.keys()][i] ?? null, getItem: (k) => (held.has(k) ? held.get(k) : null), setItem: (k, v) => held.set(k, String(v)), removeItem: (k) => held.delete(k) };
  const storage = memoryStorage();
  await storage.kept.set('canvas', 'https://canvas.example.edu');
  // Nothing of the page's yet: the list is the same with and without it.
  assert.deepEqual(await dataInventory(storage, page), await dataInventory(storage));

  const chat = { messages: [{ role: 'user', text: 'When is the final?' }, { role: 'assistant', text: 'December 14 at 9 am.' }], sessionId: 'abc' };
  page.setItem('cm.chat', JSON.stringify(chat));
  page.setItem('cm.targets', JSON.stringify({ 10: 93 }));
  page.setItem('cm.toured', 'true');
  page.setItem('cm.view', '"classes"');
  page.setItem('cm.hiddenCourses', '[20]');
  page.setItem('cm.calc.10', 'true');
  page.setItem('not Easel\'s', 'left alone');

  const list = await dataInventory(storage, page);
  const lines = Object.fromEntries(list.filter((x) => x.place === 'page').map((x) => [x.what, x.bytes]));
  assert.deepEqual(Object.keys(lines).sort(), ['How you left Easel: the tab you were on, classes you hid, and what was open', 'The grade you’re aiming for in each class', 'Your Ask Easel conversation']);
  assert.equal(lines['Your Ask Easel conversation'], Buffer.byteLength(JSON.stringify(chat)));
  assert.equal(lines['The grade you’re aiming for in each class'], Buffer.byteLength('{"10":93}'));
  assert.ok(list.every((x) => x.bytes > 0 && !('value' in x)), 'sizes, and never the content itself, in the list');

  // The export: each as a readable file of its own, under a name Easel made.
  const { bytes, count } = await exportData(storage, Date.parse('2026-12-02T12:00:00Z'), page);
  assert.equal(count, 5, 'every file in the ZIP, README.txt included');
  const entries = unzip(bytes);
  assert.deepEqual([...entries.keys()].sort(), ['README.txt', 'kept/canvas.json', 'page/ask-easel-conversation.json', 'page/dashboard-view.json', 'page/grade-targets.json']);
  const read = async (name) => new TextDecoder().decode(await entries.get(name)());
  assert.deepEqual(JSON.parse(await read('page/ask-easel-conversation.json')), chat);
  assert.match(await read('page/ask-easel-conversation.json'), /\n "messages": \[\n/, 'laid out to be read');
  assert.deepEqual(JSON.parse(await read('page/grade-targets.json')), { 10: 93 });
  assert.deepEqual(JSON.parse(await read('page/dashboard-view.json')), { 'cm.calc.10': true, 'cm.hiddenCourses': [20], 'cm.toured': true, 'cm.view': 'classes' });
  assert.match(await read('README.txt'), /page\/ask-easel-conversation\.json {2}\(\d+ bytes\) {2}Your Ask Easel conversation/);

  // An empty conversation and no targets are not things kept; they still go when everything is erased.
  page.setItem('cm.chat', JSON.stringify({ messages: [], sessionId: null }));
  page.setItem('cm.targets', '{}');
  assert.deepEqual((await dataInventory(storage, page)).filter((x) => x.place === 'page').map((x) => x.key), ['dashboard-view']);
  // Something that is not JSON is kept as the text it is, and does not stop the export.
  page.setItem('cm.odd', '{not json');
  assert.equal(JSON.parse(await new TextDecoder().decode(await unzip((await exportData(storage, Date.now(), page)).bytes).get('page/dashboard-view.json')()))['cm.odd'], '{not json');

  // Erase everything: the conversation, the targets, the tour-seen mark and the last tab go with the rest.
  page.setItem('cm.chat', JSON.stringify(chat));
  await eraseData(storage, page);
  assert.deepEqual([...held.keys()], ['not Easel\'s'], 'every name of Easel\'s is gone, and nothing else is touched');
  assert.deepEqual([await storage.kept.keys(), await storage.cache.keys(), await dataInventory(storage, page)], [[], [], []]);
  // Without the page's storage (the background script has none) the rest is erased as before.
  await storage.kept.set('canvas', 'https://canvas.example.edu');
  await eraseData(storage);
  assert.deepEqual(await storage.kept.keys(), []);
});
