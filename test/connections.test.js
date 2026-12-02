// What the rest of a class says about an assignment, brought together (lib/connections.js):
// the passages that name it, the deadline they state, the links they point to. Then the same
// through the real server: the To Do list's date, the assignment's sheet, the summary, the chat.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { courseSources, connect, passagesOf, datesIn, termOf, schemeAliases, allAnnouncements, withFoundDate, tells } = require('../lib/connections');
const { buildAssignmentPrompt } = require('../lib/assignment-prompt');
const { extensionId, extensionVersion } = require('../lib/extension');

const ROOT = path.join(__dirname, '..');
const CANVAS = 'https://canvas.example.edu';
const local = (y, m, d, h = 23, min = 59) => new Date(y, m - 1, d, h, min).toISOString();

// One class as Canvas spreads it: the museum visit is an empty gradebook column; the syllabus says
// what to do, and three announcements from September give the deadline and the form.
const SYLLABUS = [
  'ECO 301 Principles of Economics',
  '',
  'Grading',
  '1. Exam 1 200 points (in-class)',
  '2. Exam 2 200 points (in-class)',
  '3. Exam 3 200 points (in-class)',
  '4. Lyric Animation project 200 points (you can work alone or in a group).',
  '',
  'Important dates',
  'Exam 2: October 22',
  'Exam 3: December 3',
  'Lyric animation project: November 19',
  '',
  'Extra credit',
  'You can earn a 1% boost by visiting the Harmon Museum. Take a selfie next to an item in the collection and',
  'complete the Google form by 8pm on Thursday, September 17. This is the Harmon Museum extra credit.',
  '',
  'InQuizitive homework is due on Tuesdays at 08:00 pm.',
  '',
  'Late work is not accepted.',
].join('\n');
const ANNOUNCEMENTS = [
  { id: 1, title: 'Welcome', postedAt: local(2026, 8, 26, 9, 0), url: `${CANVAS}/a/1`, text: 'See you in class. Bring the textbook.' },
  { id: 2, title: 'Harmon Selfie', postedAt: local(2026, 9, 10, 9, 0), url: `${CANVAS}/a/2`,
    text: 'Hi all.\n\nFor the extra credit, visit the Harmon Museum and take your picture next to something you like.\n\nUpload it here: https://forms.example.org/harmon\n\nThe deadline is September 17th at 5pm.' },
  { id: 3, title: 'Harmon Extra Credit Info', postedAt: local(2026, 9, 14, 9, 0), url: `${CANVAS}/a/3`,
    text: 'The Harmon extra credit is due this Thursday at 5pm. A shuttle runs from the union.' },
  { id: 4, title: 'Week 13: Office hours, Review Sheet for Exam 3 posted, more', postedAt: local(2026, 11, 16, 9, 0), url: `${CANVAS}/a/4`,
    text: '(1) IQ for CH 14 is due Tuesday by 8pm.\n\n(2) I will post the review sheet for Exam 3 later this week.\n\n(3) Office hours move to Friday.' },
  { id: 5, title: 'LAST REMINDER: Lyric Animation Project Due Thursday at 8pm', postedAt: local(2026, 11, 16, 12, 0), url: `${CANVAS}/a/5`,
    text: 'Submit the link to your animation with the form: https://forms.example.org/lyric' },
];
const ITEMS = [
  { id: 1, courseId: 7, name: 'Exam #1 (in-class)', kind: 'graded', status: 'graded', due: local(2026, 9, 24) },
  { id: 2, courseId: 7, name: 'Exam #2 (in-class)', kind: 'graded', status: 'graded', due: local(2026, 10, 22) },
  { id: 3, courseId: 7, name: 'Exam #3 (in-class)', kind: 'graded', status: 'todo', due: local(2026, 12, 3) },
  { id: 4, courseId: 7, name: 'Harmon (Extra credit)', kind: 'extra', status: 'todo', due: null },
  { id: 5, courseId: 7, name: 'Economic Lyric Annimtion Project', kind: 'graded', status: 'todo', due: null },
  { id: 6, courseId: 7, name: 'InQuizitive: Chapter 13: Unemployment', kind: 'graded', status: 'submitted', due: local(2026, 11, 10) },
  { id: 7, courseId: 7, name: 'InQuizitive: Chapter 14: Economic Growth', kind: 'graded', status: 'todo', due: local(2026, 11, 17) },
  { id: 8, courseId: 7, name: 'Major Assignment: Parallel Plans for your Future', kind: 'graded', status: 'todo', due: local(2026, 12, 8) },
];
const sources = courseSources({ syllabus: { text: SYLLABUS, url: `${CANVAS}/syllabus` }, announcements: ANNOUNCEMENTS });
const options = { term: termOf(ITEMS, ANNOUNCEMENTS), now: Date.parse(local(2026, 12, 2, 12, 0)) };
const find = (name) => connect(ITEMS.find((i) => i.name.startsWith(name)), ITEMS, sources, options);

test('an empty assignment is found in the syllabus and in announcements from months ago', () => {
  const found = find('Harmon');
  const where = found.passages.map((p) => p.where);
  assert.ok(where.includes('the syllabus'));
  assert.ok(where.some((w) => w.startsWith('the announcement “Harmon Selfie”')));
  assert.ok(where.some((w) => w.startsWith('the announcement “Harmon Extra Credit Info”')));
  assert.ok(!where.some((w) => /Welcome|Week 13/.test(w)), 'nothing that does not name it');
  assert.match(found.passages.find((p) => p.kind === 'syllabus').quote, /selfie next to an item/);
  // What to fill in is a link inside one of those announcements.
  assert.deepEqual(found.links, [{ url: 'https://forms.example.org/harmon', where: found.passages.find((p) => p.title === 'Harmon Selfie').where }]);
  assert.ok(tells(found));
});

test('the deadline: the newest word wins, and what disagrees is kept next to it', () => {
  const { due } = find('Harmon');
  assert.equal(due.at, local(2026, 9, 17, 17, 0)); // "this Thursday at 5pm", written on Monday the 14th
  assert.equal(due.timed, true);
  assert.match(due.where, /^the announcement “Harmon Extra Credit Info” \(Sep 14\)$/);
  assert.match(due.quote, /due this Thursday at 5pm/);
  assert.equal(due.agree, 2); // the announcement of the 10th says the same
  assert.deepEqual(due.others.map((o) => [o.at, o.where]), [[local(2026, 9, 17, 20, 0), 'the syllabus']]);
});

test('a date belongs to the assignment its sentence names, not to everything in a weekly digest', () => {
  // "IQ for CH 14 is due Tuesday by 8pm" is the quiz's date, in an announcement titled after Exam 3.
  assert.equal(find('InQuizitive: Chapter 14').due.at, local(2026, 11, 17, 20, 0));
  const exam = find('Exam #3');
  assert.equal(exam.due.at, local(2026, 12, 3)); // the syllabus's schedule line; no hour given
  assert.equal(exam.due.timed, false);
  assert.ok(!exam.dates.some((d) => d.at === local(2026, 11, 17, 20, 0)));
  // The line of the digest that names it is quoted; the lines about other things are not.
  const digest = exam.passages.filter((p) => p.title.startsWith('Week 13'));
  assert.deepEqual(digest.map((p) => p.quote), ['(2) I will post the review sheet for Exam 3 later this week.']);
});

test('one of a numbered kind needs its own number', () => {
  const exam = find('Exam #3');
  assert.ok(exam.passages.some((p) => p.quote === 'Exam 3: December 3'));
  assert.ok(!exam.passages.some((p) => /Exam 2: October 22|Exam 1 200/.test(p.quote)));
  const chapter13 = find('InQuizitive: Chapter 13');
  assert.ok(!chapter13.passages.some((p) => /CH 14/.test(p.quote)));
  assert.equal(chapter13.due, null);
  // What is said of the whole kind comes along from the syllabus, marked as such.
  assert.deepEqual(chapter13.passages.map((p) => [p.level, p.quote]), [['family', 'InQuizitive homework is due on Tuesdays at 08:00 pm.']]);
  assert.ok(!tells(chapter13));
});

test('a misspelt name still finds its passages; common words alone do not', () => {
  const project = find('Economic Lyric');
  assert.ok(project.passages.some((p) => p.quote === 'Lyric animation project: November 19'));
  assert.equal(project.due.at, local(2026, 11, 19, 20, 0)); // "Due Thursday at 8pm", from the title of the last reminder
  assert.deepEqual(project.links.map((l) => l.url), ['https://forms.example.org/lyric']);

  const more = courseSources({ syllabus: { text: `${SYLLABUS}\nStudents will identify goals and create plans for pursuing their intended future career paths.` } });
  assert.deepEqual(connect(ITEMS[7], ITEMS, more, options).passages, []);
});

test('another name the syllabus uses for a column counts as its name', () => {
  const aliases = schemeAliases({ categories: [{ name: 'Museum visit bonus', items: ['Harmon (Extra credit)'] }, { name: 'Exams', items: ['Exam #1 (in-class)', 'Exam #2 (in-class)'] }] });
  assert.deepEqual(aliases(ITEMS[3]), ['Museum visit bonus']);
  assert.deepEqual(aliases(ITEMS[0]), []); // a category of several columns is not a name for one of them
  const told = courseSources({ announcements: [{ id: 9, title: 'Reminder', postedAt: local(2026, 9, 1, 9, 0), text: 'The museum visit bonus closes soon.' }] });
  assert.equal(connect(ITEMS[3], ITEMS, told, { ...options, aliases }).passages.length, 1);
  assert.equal(connect(ITEMS[3], ITEMS, told, options).passages.length, 0);
});

test('passages: lines of a PDF are joined, a heading and a bullet start something new', () => {
  const got = passagesOf('Extra credit\nVisit the museum and take a\nselfie next to an item.\n\n• Bring your ID.\n• Fill in the form.\n12\nLate work');
  assert.deepEqual(got.map((p) => [p.text, p.heading]), [['Extra credit', true], ['Visit the museum and take a selfie next to an item.', false],
    ['• Bring your ID.', false], ['• Fill in the form.', false], ['Late work', true]]);
});

test('dates: written out, as numbers, and as a weekday counted from when it was written', () => {
  const posted = Date.parse(local(2026, 9, 14, 9, 0)); // a Monday
  const at = (s, o = {}) => datesIn(s, { posted, ...o }).map((d) => [d.at.toISOString(), d.timed]);
  assert.deepEqual(at('Due September 17th at 5pm.'), [[local(2026, 9, 17, 17, 0), true]]);
  assert.deepEqual(at('Due 9/17.'), [[local(2026, 9, 17), false]]);
  assert.deepEqual(at('Due this Thursday at noon.'), [[local(2026, 9, 17, 12, 0), true]]);
  assert.deepEqual(at('Due tomorrow.'), [[local(2026, 9, 15), false]]);
  assert.deepEqual(at('See you next Thursday.'), []); // which Thursday is a guess
  assert.deepEqual(at('You may submit it late.'), []); // "may" is not a month here
  // Without a year, the one inside the class's term; a weekday that does not fit the date is marked.
  assert.deepEqual(datesIn('Exam 3: December 3', { term: { from: posted, to: Date.parse(local(2026, 12, 10)) } }).map((d) => d.at.toISOString()), [local(2026, 12, 3)]);
  assert.equal(datesIn('Friday, September 17', { posted })[0].shaky, true);
});

test('a found date is used only where Canvas has none: ahead it is the due date, behind it is a note', () => {
  const found = find('Harmon');
  const item = ITEMS[3];
  const before = withFoundDate(item, found, Date.parse(local(2026, 9, 15, 12, 0)));
  assert.deepEqual([before.due, before.allDay, before.found.where], [local(2026, 9, 17, 17, 0), false, found.due.where]);
  const after = withFoundDate(item, found, options.now);
  assert.deepEqual([after.due, after.found.at], [null, local(2026, 9, 17, 17, 0)]);
  // Canvas's own date, a finished item and a hand-added one are left as they are.
  for (const other of [{ ...item, due: local(2026, 9, 20) }, { ...item, status: 'graded' }, { ...item, custom: true }]) assert.equal(withFoundDate(other, found, 0), other);
  assert.equal(withFoundDate(item, null, 0), item);
});

test('the term\'s announcements and the last sync\'s are one list', () => {
  const all = allAnnouncements([{ id: '5', title: 'Old', postedAt: 'a', url: 'u', text: 't' }],
    [{ id: 5, title: 'Edited', posted_at: 'b', html_url: 'h', text: 'new' }, { id: 6, title: 'Fresh', posted_at: 'c', text: 'x' }, null]);
  assert.deepEqual(all, [{ id: '5', title: 'Edited', postedAt: 'b', url: 'h', text: 'new' }, { id: '6', title: 'Fresh', postedAt: 'c', url: null, text: 'x' }]);
  // Of two copies of the same announcement the fuller one is kept: the sync's copy comes without its links.
  assert.equal(allAnnouncements([{ id: 1, text: 'The sheet (https://canvas.example.edu/files/1) is up.' }], [{ id: 1, text: 'The sheet is up.', html_url: 'u' }])[0].text, 'The sheet (https://canvas.example.edu/files/1) is up.');
});

test('the prompt and the summary are written from what was found, and say where it is from', () => {
  const course = { code: 'ECO 301', name: 'Principles of Economics' };
  const item = { ...ITEMS[3], url: `${CANVAS}/courses/7/assignments/4`, points: 15 };
  const input = { item, course, raw: { name: item.name, description: '', submission_types: ['online_text_entry'] }, syllabus: SYLLABUS, fetchedAt: new Date().toISOString() };
  const without = buildAssignmentPrompt(input, { attachments: false });
  assert.equal(without.hasInstructions, false);
  assert.equal(without.connections, null);

  const built = buildAssignmentPrompt({ ...input, found: find('Harmon') }, { attachments: false });
  assert.equal(built.hasInstructions, true); // empty in Canvas, yet there is something to summarise
  assert.match(built.source, /Due: No date on the assignment in Canvas\nDeadline stated elsewhere in the class: 9\/17\/2026, 5:00:00 PM [A-Z]+, in the announcement “Harmon Extra Credit Info” \(Sep 14\)/);
  assert.match(built.source, /A different deadline is stated in the syllabus: 9\/17\/2026, 8:00:00 PM/);
  assert.match(built.source, /## Found elsewhere in the class\n[\s\S]*\n### From the syllabus\nhttps:\/\/canvas\.example\.edu\/syllabus\n\n[^\n]*selfie next to an item/);
  assert.match(built.source, /- https:\/\/forms\.example\.org\/harmon \(in the announcement “Harmon Selfie” \(Sep 10\)\)/);
  assert.match(built.prompt, /## What the rest of the class says about this assignment[\s\S]*### From the announcement “Harmon Selfie” \(Sep 10\)/);
  assert.match(built.prompt, /## Course rules from the syllabus[\s\S]*- Late work is not accepted\./);
  assert.deepEqual([built.connections.used, built.connections.own, built.connections.due.at], [true, false, local(2026, 9, 17, 17, 0)]);
  assert.equal(built.connections.passages.length, 3);
  // An assignment with its own date keeps it: what is found elsewhere never replaces Canvas.
  const dated = buildAssignmentPrompt({ ...input, raw: { ...input.raw, due_at: local(2026, 9, 20) }, found: find('Harmon') }, { attachments: false });
  assert.equal(dated.connections.due, null);
  assert.doesNotMatch(dated.source, /Deadline stated elsewhere/);
});

test('both versions of Easel carry the same file', () => {
  assert.equal(fs.readFileSync(path.join(ROOT, 'lib/connections.js'), 'utf8'), fs.readFileSync(path.join(ROOT, 'extension-only/lib/connections.js'), 'utf8'));
});

// ----- through the real server, on a spare port with a data folder of its own -----

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-connections-'));
let child = null;
after(async () => {
  if (child && child.exitCode == null) await new Promise((resolve) => { child.on('exit', resolve); child.kill(); });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the server: the To Do list, the sheet, the summary and the chat all get what was found', async () => {
  const port = await new Promise((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => { const free = probe.address().port; probe.close(() => resolve(free)); });
  });
  // Stands in for the Claude CLI: answers a summary with what it was shown.
  const cli = path.join(dir, 'claude');
  fs.writeFileSync(cli, `#!/usr/bin/env node
let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  const answer = { summary: input.includes('### From the announcement “Museum trip”') && input.includes('Deadline stated elsewhere') ? 'Saw what the class says elsewhere.' : 'Saw only the assignment.', steps: ['Go'], headsUp: '' };
  console.log(JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: JSON.stringify(answer) } } }));
  console.log(JSON.stringify({ type: 'result', is_error: false, result: 'unused', total_cost_usd: 0, duration_ms: 1, num_turns: 1, usage: {}, modelUsage: {} }));
});
`, { mode: 0o755 });
  await new Promise((resolve, reject) => {
    child = spawn(process.execPath, ['server.js'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PORT: String(port), DATA_DIR: path.join(dir, 'data'), CANVAS_BASE_URL: CANVAS, CLAUDE_BIN: cli } });
    let out = '';
    const seen = (chunk) => { out += chunk; if (out.includes('running at')) resolve(); };
    child.stdout.on('data', seen);
    child.stderr.on('data', seen);
    child.on('exit', (code) => reject(new Error(`server exited with ${code}: ${out}`)));
  });
  const page = `http://localhost:${port}`;
  const call = async (pathname, body, origin = page) => {
    const res = await fetch(page + pathname, body === undefined ? { headers: { Origin: origin } }
      : { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return res.json();
  };
  const extension = `chrome-extension://${extensionId()}`;
  const day = 24 * 3600 * 1000;
  const inAWeek = new Date(Date.now() + 7 * day);
  const said = inAWeek.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  await call('/api/ingest', {
    extensionVersion: extensionVersion(),
    snapshot: [{
      c: { id: 10, name: 'Intro Biology', course_code: 'BIO 101' }, groups: [{ id: 1, name: 'Extra', group_weight: 0 }],
      as: [
        { id: 100, name: 'Arboretum (Extra credit)', points_possible: 15, submission_types: ['online_text_entry'], assignment_group_id: 1, description: '', submission: {} },
        { id: 101, name: 'Herbarium (Extra credit)', points_possible: 15, submission_types: ['online_text_entry'], assignment_group_id: 1, description: '', submission: {} },
        { id: 102, name: 'Lab report', due_at: inAWeek.toISOString(), points_possible: 50, submission_types: ['online_upload'], assignment_group_id: 1, description: 'Write up the enzyme lab.', submission: {} },
      ],
    }],
    announcements: [], events: [],
  }, extension);
  await call('/api/syllabus', { courseId: 10, bodyText: 'Extra credit: walk the arboretum trail and write three sentences about one tree. Arboretum extra credit is worth 15 points.', pages: [], files: [] }, extension);
  // Announcements from long before the three weeks a sync brings: they arrive with the class's materials.
  await call('/api/materials', { courseId: 10, modules: [], pages: [], files: [], announcements: [
    { id: 3, title: 'Museum trip', postedAt: new Date(Date.now() - 60 * day).toISOString(), url: `${CANVAS}/courses/10/discussion_topics/3`, text: `The arboretum extra credit is due ${said} at 5pm. Sign up: https://forms.example.org/trees` },
    { id: 4, title: 'Herbarium bonus', postedAt: new Date(Date.now() - 90 * day).toISOString(), text: 'The herbarium extra credit was due September 1 at noon.' },
  ] }, extension);

  const { items } = await call('/api/data');
  const [arboretum, herbarium, lab] = [100, 101, 102].map((id) => items.find((i) => i.id === id));
  // Still ahead: the item takes the date and says where it is from.
  const due = new Date(inAWeek.getFullYear(), inAWeek.getMonth(), inAWeek.getDate(), 17, 0).toISOString();
  assert.deepEqual([arboretum.due, arboretum.allDay, arboretum.found.at], [due, false, due]);
  assert.match(arboretum.found.where, /^the announcement “Museum trip”/);
  // Already passed: no date is made up for the list; what was found rides along.
  assert.equal(herbarium.due, null);
  assert.match(herbarium.found.quote, /was due September 1 at noon/);
  assert.equal(lab.found, undefined);

  const sheet = await call('/api/assignments/100/prompt');
  assert.deepEqual(sheet.connections.passages.map((p) => p.kind).sort(), ['announcement', 'syllabus']);
  assert.deepEqual(sheet.connections.links.map((l) => l.url), ['https://forms.example.org/trees']);
  assert.deepEqual([sheet.connections.used, sheet.connections.own, sheet.connections.due.at], [true, false, due]);
  assert.match(sheet.prompt, /walk the arboretum trail/);
  // Empty in Canvas, and still summarised: from what the class says elsewhere.
  assert.equal((await call('/api/assignments/100/summary', {})).summary, 'Saw what the class says elsewhere.');
  assert.equal((await call('/api/assignments/102/summary', {})).summary, 'Saw only the assignment.');

  // The chat's export: a file for the empty assignment, and the found date on its line.
  await fetch(page + '/api/chat', { method: 'POST', headers: { Origin: page, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: 'What is due?' }) }).then((r) => r.text());
  const exported = path.join(dir, 'data', 'chat');
  const file = fs.readdirSync(path.join(exported, 'instructions', 'BIO-101')).find((f) => f.startsWith('arboretum'));
  const text = fs.readFileSync(path.join(exported, 'instructions', 'BIO-101', file), 'utf8');
  assert.match(text, /\(Canvas has no instruction text for this assignment\.\)[\s\S]*## What the rest of the class says about this assignment[\s\S]*### From the announcement “Museum trip”/);
  assert.match(fs.readFileSync(path.join(exported, 'overview.md'), 'utf8'), /Arboretum \(Extra credit\).*Canvas has no date on it; the announcement “Museum trip” \([A-Z][a-z]+ \d+\) states/);
});
