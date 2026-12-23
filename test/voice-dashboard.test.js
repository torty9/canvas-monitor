// The dashboard's new wording that is put together by the page itself, state by state, on the real
// page scripts (test/support/dashboard-page.js): the line under the greeting, the all-clear with
// how many classes it counted, the banners' "This page shows Canvas as of…", a reason as a sentence
// of its own, a file that could not be read, the first screen, Ask Easel's suggestions and the
// toast for the last thing due today.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dashboardPage, opened, course, iso, plain, DAY, HOUR } = require('./support/dashboard-page');

// A Thursday morning, by the clock of whoever runs this.
const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const MIN = 60e3;
const quiet = { announcements: [], events: [], warnings: [] };
const at = (id, name, ms, extra = {}) => ({ id, name, due_at: iso(NOW + ms), ...extra });
const term = (snapshot, extra = {}) => ({ snapshot, ...quiet, ...extra });
const hero = (page) => page.text(page.$('app').querySelector('.hero-sub'));
const bold = (page) => page.$('app').querySelectorAll('.hero-sub b').map((b) => b.textContent);
const rowOf = (page, title) => page.$('app').querySelectorAll('.row').find((r) => page.text(r.querySelector('.title')).startsWith(title));
const LONG = 'Grading. Homework is 100% of the grade. ' + 'Attendance is expected at every meeting of the class. '.repeat(12);
// Swaps the page's answer for one address, and leaves every other request to the page's own.
const answerFor = (page, path, answer) => page.run(`(path, answer) => { const real = easelFetch; easelFetch = (p, o) => (p === path ? answer() : real(p, o)); }`)(path, answer);
const refused = (error) => async () => ({ ok: false, json: async () => (error == null ? {} : { error }) });

// ----- The line under the greeting -----

test('greeting line, row 3: what is due today is counted, then the next one in hours or minutes', async () => {
  let page = await opened(term([course(1, 'BIO 101', [at(1, 'Problem set 12', 10 * HOUR), at(2, 'Quiz 5', 11 * HOUR), at(3, 'Lab 8', 12 * HOUR)])]), { now: NOW });
  assert.equal(hero(page), '3 due today. Next up: Problem set 12, due in 10 hours.');
  assert.deepEqual(bold(page), ['3 due today. ', 'Problem set 12']);
  // The same number as the Due today box.
  assert.equal(page.text(page.$('app').querySelector('.stats')), '0Overdue3Due today3Next 7 days0Extra credit');

  page = await opened(term([course(1, 'BIO 101', [at(1, 'Quiz 4', 45 * MIN), at(2, 'Essay 2', 2 * DAY)])]), { now: NOW });
  assert.equal(hero(page), '1 due today. Next up: Quiz 4, due in 45 min.');
});

test('greeting line, row 4: nothing due today, and the next one by its day', async () => {
  const line = async (ms, name) => hero(await opened(term([course(1, 'BIO 101', [at(1, name, ms)])]), { now: NOW }));
  assert.equal(await line(DAY, 'Reading response 12'), 'Nothing due today. Next up: Reading response 12, due tomorrow.');
  // Thursday and six days: a Wednesday, named.
  assert.equal(await line(6 * DAY, 'Lab 9 report'), 'Nothing due today. Next up: Lab 9 report, due Wednesday.');
  assert.equal(await line(2 * DAY, 'Lab 9 report'), 'Nothing due today. Next up: Lab 9 report, due Saturday.');
  // A week or more ahead: the date.
  assert.equal(await line(13 * DAY, 'Final project'), 'Nothing due today. Next up: Final project, due Dec 16.');
  const page = await opened(term([course(1, 'BIO 101', [at(1, 'Lab 9 report', 6 * DAY)])]), { now: NOW });
  assert.deepEqual(bold(page), ['Lab 9 report']);
});

test('greeting line, row 5: with a class switched off, "Nothing due today" is not said', async () => {
  // HIS 202 has something due today, but its chip is off: the page is not counting it.
  const page = await opened(term([course(1, 'BIO 101', [at(1, 'Lab 9 report', 2 * DAY)]), course(2, 'HIS 202', [at(2, 'Quiz 9', 3 * HOUR)])]),
    { now: NOW, before: (p) => p.localStorage.setItem('cm.hiddenCourses', '[2]') });
  assert.equal(hero(page), 'Next up: Lab 9 report, due in 2 days.');
  assert.deepEqual(bold(page), ['Lab 9 report']);
});

test('greeting line, rows 1, 2 and 6 to 8 are as they were', async () => {
  let page = await opened(term([course(1, 'BIO 101', [at(1, 'Problem set 4', -2 * DAY), at(2, 'Problem set 5', DAY)])]), { now: NOW });
  assert.equal(hero(page), '1 overdue. Next up: Problem set 5, due in 24 hours.');
  // Overdue and something due today: the overdue count leads, as before.
  page = await opened(term([course(1, 'BIO 101', [at(1, 'Problem set 4', -2 * DAY), at(2, 'Problem set 5', 3 * HOUR)])]), { now: NOW });
  assert.equal(hero(page), '1 overdue. Next up: Problem set 5, due in 3 hours.');
  page = await opened(term([course(1, 'BIO 101', [at(1, 'Problem set 4', -2 * DAY)])]), { now: NOW });
  assert.equal(hero(page), '1 overdue. Nothing else with a date is left to do.');
  page = await opened(term([]), { now: NOW });
  assert.equal(hero(page), 'Canvas lists no classes for you right now.');
  page = await opened(term([course(1, 'BIO 101', [], { score: 90 })]), { now: NOW });
  assert.equal(hero(page), 'You’re all caught up.');
  page = await opened(term([course(1, 'BIO 101', [{ id: 1, name: 'Reading journal', due_at: null }])]), { now: NOW });
  assert.equal(hero(page), 'Nothing with a date is left to do.');
});

test('relative times: "min" is never made plural', async () => {
  const page = await opened(term([course(1, 'BIO 101', [], { score: 90 })]), { now: NOW });
  const relative = page.run('relative');
  assert.equal(relative(new Date(NOW + 45 * MIN), NOW), 'in 45 min');
  assert.equal(relative(new Date(NOW - MIN), NOW), '1 min ago');
  assert.equal(relative(new Date(NOW + 3 * HOUR), NOW), 'in 3 hours');
  assert.equal(relative(new Date(NOW + HOUR), NOW), 'in 1 hour');
});

// ----- The all-clear -----

test('the all-clear says how many classes it counted, only when every class was read and none is switched off', async () => {
  const four = [1, 2, 3, 4].map((id) => course(id, `BIO 10${id}`, [], { score: 90 }));
  const card = (page) => page.text(page.$('app').querySelector('.empty'));
  let page = await opened(term(four), { now: NOW });
  assert.equal(hero(page), 'You’re all caught up.');
  assert.equal(card(page), 'Nothing dueIn all 4 classes. Updated just now. New work appears when you open Easel or click Refresh.Add itemRate Easel');
  await page.advance(5 * MIN);
  await page.minute();
  assert.equal(card(page), 'Nothing dueIn all 4 classes. Updated 5 minutes ago. New work appears when you open Easel or click Refresh.Add itemRate Easel');

  // One class: nothing to count.
  page = await opened(term([course(1, 'BIO 101', [], { score: 90 })]), { now: NOW });
  assert.equal(card(page), 'Nothing dueUpdated just now. New work appears when you open Easel or click Refresh.Add itemRate Easel');
  // Part of Canvas could not be read this time.
  page = await opened(term(four, { warnings: ['Calendar: Canvas answered 500'] }), { now: NOW });
  assert.equal(card(page), 'Nothing dueUpdated just now. New work appears when you open Easel or click Refresh.Add itemRate Easel');
  // A class switched off: no all-clear, and nothing to rate.
  page = await opened(term(four), { now: NOW, before: (p) => p.localStorage.setItem('cm.hiddenCourses', '[2]') });
  assert.equal(card(page), 'BIO 102 is hiddenWhat’s due there isn’t on this page.Show all classes');
  // Never updated: the note alone.
  page = await opened(term(four), { now: NOW });
  page.run('data.fetchedAt = null; render()');
  assert.equal(card(page), 'Nothing dueNew work appears when you open Easel or click Refresh.Add itemRate Easel');
});

// ----- Banners -----

test('banners: "This page shows Canvas as of…" once the last read is a minute old, drawn in without being said again', async () => {
  const fail = (page, message, out) => page.run('(async (m, out) => { await new EaselState(easelStorage()).fail(m, out); })')(message, out);
  const others = (m) => (m.type === 'ai-status' ? { on: false } : { ok: false });
  let page = await opened(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)])]), { now: NOW, before: async (p) => {
    await fail(p, 'Canvas answered 503', false);
    p.worker = async (m) => (m.type === 'sync' ? { ok: false, error: 'Canvas answered 503' } : others(m));
  } });
  assert.equal(page.text(page.$('banners')), 'Canvas isn’t responding right now.Details Error 503Try again');
  await page.advance(100);
  page.$('shout').textContent = '';
  await page.advance(MIN);
  await page.minute();
  await page.advance(100);
  assert.equal(page.text(page.$('banners')), 'Canvas isn’t responding right now. This page shows Canvas as of 1 minute ago.Details Error 503Try again');
  assert.equal(page.text(page.$('shout')), '', 'the same banner is not said twice');
  await page.advance(4 * MIN);
  await page.minute();
  assert.equal(page.text(page.$('banners')), 'Canvas isn’t responding right now. This page shows Canvas as of 5 minutes ago.Details Error 503Try again');

  page = await opened(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)])]), { now: NOW, before: async (p) => {
    await fail(p, 'signed_out', true);
    p.worker = async (m) => (m.type === 'sync' ? { ok: false, error: 'signed_out' } : others(m));
  } });
  await page.advance(5 * MIN);
  await page.minute();
  assert.equal(page.text(page.$('banners')), 'You’re signed out of Canvas. This page shows Canvas as of 5 minutes ago.Sign in to Canvas');
});

test('banners: the list of classes that could not be read has a banner of its own, not one for a class called "Classes"', async () => {
  let page = await opened(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)])], { warnings: ['Classes: Canvas answered 503'] }), { now: NOW });
  assert.equal(page.text(page.$('banners')), 'Couldn’t read the full list of classes this time.Details Error 503Try again');
  page = await opened(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)])], { warnings: ['Classes: Canvas took too long', 'HIS 202: Canvas answered 500'] }), { now: NOW });
  assert.equal(page.text(page.$('banners')), 'Couldn’t read the full list of classes this time.Details Canvas took too longTry again'
    + 'Couldn’t read HIS 202 this time, so its work isn’t shown yet.Details HIS 202: Error 500Try again');
});

// ----- A reason is a sentence of its own -----

test('a reason after "Couldn’t…" is its own sentence, and without one the opening stands alone', async () => {
  const page = await opened(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)])]), { now: NOW });
  const withReason = page.run('withReason');
  assert.equal(withReason('Couldn’t save that', 'the browser refused the request'), 'Couldn’t save that. The browser refused the request.');
  assert.equal(withReason('Couldn’t refresh', 'Easel was updated. Reload this page.'), 'Couldn’t refresh. Easel was updated. Reload this page.');
  assert.equal(withReason('Couldn’t save that', ''), 'Couldn’t save that.');
  assert.equal(withReason('Couldn’t save that', null), 'Couldn’t save that.');
  assert.equal(withReason('Couldn’t save that', '  '), 'Couldn’t save that.');

  // A mark: the banner and the word to the assignment sheet say the same.
  const marks = [];
  page.doc.addEventListener('easel-marks', (e) => marks.push(plain(e.detail)));
  await page.run('setMark(999, true)');
  await page.settle();
  assert.deepEqual(marks[0], { id: 999, error: 'Couldn’t mark that done. Unknown assignment.' });
  assert.equal(page.text(page.$('banners')), 'Couldn’t mark that done. Unknown assignment.');
  // With no reason at all: still a banner, with nothing made up.
  answerFor(page, '/api/mark', refused());
  await page.run('setMark(1, true)');
  await page.settle();
  assert.deepEqual(marks[1], { id: 1, error: 'Couldn’t mark that done.' });
  assert.equal(page.text(page.$('banners')), 'Couldn’t mark that done.');
  // Gone with the next look at storage that works, as before.
  await page.minute();
  assert.equal(page.text(page.$('banners')), '');
});

// A Refresh that fails says its reason the same way; test/fix-dash-page.test.js checks that one.
test('Add item that fails says the reason as a sentence', async () => {
  const page = await opened(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)])]), { now: NOW });
  const add = async () => {
    page.$('add').click();
    await page.settle();
    page.$('add-name').value = 'Final exam';
    page.sheet().querySelector('form').fire('submit');
    await page.settle();
    return page.text(page.sheet().querySelector('.form-error'));
  };
  answerFor(page, '/api/custom', refused('that class is not in Canvas any more'));
  assert.equal(await add(), 'Couldn’t add that. That class is not in Canvas any more.');
  answerFor(page, '/api/custom', refused());
  assert.equal(await add(), 'Couldn’t add that.');
  assert.equal(page.text(page.$('banners')), '', 'said beside the form, not behind the sheet');
});

test('the grade card: a reason as a sentence, the service by name, and the difference in percentage points', async () => {
  const page = await opened(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)], { score: 80 })]), { now: NOW });
  const verdict = (c, setup = '') => page.text(page.run(`(c) => { ${setup}; return gradeBlock(c).verdict; }`)(c));
  const card = (id, calculated) => ({ id, code: 'BIO 101', score: 80, syllabus: { chars: 900, problems: [] }, calculated });
  const failedWith = (id, why) => `data.chatReady = true; calcTried.add(${id}); calcErrors.set(${id}, ${JSON.stringify(why)})`;

  assert.equal(verdict(card(71, { state: 'none' }), failedWith(71, 'ChatGPT isn’t answering right now. Try again in a minute.')),
    'Couldn’t calculate a grade. ChatGPT isn’t answering right now. Try again in a minute. Try again');
  assert.equal(verdict(card(72, { state: 'none' }), failedWith(72, '')), 'Couldn’t calculate a grade. Try again');
  assert.equal(verdict(card(73, { state: 'none' }), failedWith(73, 'Easel didn’t answer.')), 'Couldn’t calculate a grade. Easel didn’t answer. Try again');

  // A request that comes back refused with no reason: the card says only that.
  answerFor(page, '/api/grades', refused());
  await page.run('(async () => { data.chatReady = true; data.courses[0].calculated = { state: "none" }; await wantCalculated([data.courses[0]]); })')();
  await page.settle();
  assert.equal(page.run('calcErrors.get(1)'), '');
  assert.equal(page.text(page.run('gradeBlock(data.courses[0]).verdict')), 'Couldn’t calculate a grade. Try again');

  // AI on, but what it runs on does not answer: named.
  for (const name of ['Claude', 'ChatGPT']) {
    assert.equal(verdict(card(74, { state: 'none' }), `data.chatReady = false; aiSwitchedOn = true; aiName = '${name}'`),
      `Easel can’t reach ${name} right now, so this grade isn’t calculated. Check AI in Settings`);
  }
  assert.equal(verdict(card(75, { state: 'none' }), 'data.chatReady = false; aiSwitchedOn = false'), 'Easel can calculate this grade from the syllabus when AI is on. Turn on AI');

  // Easel's number beside Canvas's.
  assert.equal(verdict(card(76, { state: 'ready', percent: 80.3 })), 'Matches the grade in Canvas.');
  assert.equal(verdict(card(77, { state: 'ready', percent: 81 })),
    'Easel’s calculation is 1 percentage point higher than the grade in Canvas. Canvas may weight this class differently from the syllabus.');
  assert.equal(verdict(card(78, { state: 'ready', percent: 77.5 })),
    'Easel’s calculation is 2.5 percentage points lower than the grade in Canvas. Canvas may weight this class differently from the syllabus.');
});

test('the need sentence counts nothing: "on everything left"; the list under it says "submitted" and "has passed"', async () => {
  const page = await opened(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)], { score: 80 })]), { now: NOW });
  const curve = Array.from({ length: 101 }, (_, n) => 50 + n * 0.4);
  const c = { id: 81, code: 'BIO 101', calculated: { state: 'ready', percent: 80, basis: 'percent', scale: [],
    outlook: { curve, remaining: [{ id: 'a', name: 'Homework 2', points: 10, category: 'Homework' }, { id: 'b', name: 'Homework 3', points: 10, category: 'Homework' }], unposted: [{ name: 'Final exam', weight: 20 }] } } };
  const items = [{ id: 'a', name: 'Homework 2', status: 'submitted', due: iso(NOW - DAY) }, { id: 'b', name: 'Homework 3', status: 'todo', due: iso(NOW - DAY) }];
  const need = page.run('(c, items) => { data.items.push(...items); return needBlock(c, {}).node; }')(c, items);
  assert.match(page.text(need.querySelector('.answer')), /^For 90% you need to average [\d.]+% on everything left\.$/);
  assert.equal(page.text(need.querySelector('summary')), 'Score needed on each');
  const rows = need.querySelectorAll('li').map((li) => page.text(li.querySelector('.d')));
  assert.deepEqual(rows, ['Homework · submitted, not graded yet', 'Homework · due Dec 2, 10:20 AM · has passed', '20% of the grade · nothing posted yet']);
});

// ----- A file that could not be read -----

test('a file that could not be read: the name in quotation marks, the reason a sentence after it', async () => {
  const page = await opened(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)])]), { now: NOW });
  const m = { courseById: new Map([[1, { code: 'BIO 101' }]]) };
  const said = (message, courseId = 1) => plain(page.run('whatChanged')({ type: 'syllabus-problem', courseId, message }, m));
  assert.deepEqual(said('BIO 101: couldn’t read “Syllabus.pdf: The file is larger than 15 MB.”'), ['Couldn’t read “Syllabus.pdf” in BIO 101. The file is larger than 15 MB.']);
  assert.deepEqual(said('BIO 101: couldn’t read “Course outline.doc: An old Word file (.doc), which Easel can’t read. Open it in Canvas.”', null),
    ['Couldn’t read “Course outline.doc”. An old Word file (.doc), which Easel can’t read. Open it in Canvas.']);
  // No reason logged: the name alone.
  assert.deepEqual(said('BIO 101: couldn’t read “Syllabus.pdf”'), ['Couldn’t read “Syllabus.pdf” in BIO 101.']);

  // The same on the class card.
  const notes = page.run('classNotes')({ id: 5, syllabus: { chars: 900, problems: ['Syllabus.pdf: The file is larger than 15 MB.', 'BIO 101 Course Information Fall.docx: Couldn’t download the file. It took too long.', 'Reading list.pdf'] }, calculated: { state: 'ready', percent: 88 } });
  assert.deepEqual(notes.querySelectorAll('.warn').map((n) => page.text(n)), [
    'Couldn’t read “Syllabus.pdf”. The file is larger than 15 MB.',
    'Couldn’t read “BIO 101 Course Information Fall.docx”. Couldn’t download the file. It took too long.',
    'Couldn’t read “Reading list.pdf”.',
  ]);
});

// ----- Updates -----

test('Updates: "No deadlines found" when there are announcements, "No announcements" when there are none', async () => {
  const ann = { id: 6001, context_code: 'course_1', title: 'Office hours moved', posted_at: iso(NOW - 20 * HOUR), text: 'I will be in room 2.224 from now on.', html_url: 'https://school.instructure.com/courses/1/discussion_topics/6001' };
  const empty = async (collected) => {
    const page = await opened(collected, { now: NOW, before: (p) => p.localStorage.setItem('cm.view', '"updates"') });
    return page.text(page.$('app').querySelector('.empty'));
  };
  assert.equal(await empty(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)])], { announcements: [ann] })), 'No deadlines found in the last 10 daysEasel looks for a date beside words such as “due” and “exam”.Show the announcement');
  assert.equal(await empty(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)])])), 'No announcementsNone from the classes shown in the last 3 weeks.');
});

// ----- Pages that could not be drawn -----

test('a tab that cannot be drawn, and storage that cannot be opened: Details only when there is a reason', async () => {
  let page = await opened(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)])]), { now: NOW });
  page.run('viewTodo = () => { throw new Error(); }; render()');
  assert.equal(page.text(page.$('app')), 'This tab can’t be shown right nowThe other tabs still work. Click Refresh, or reload the page if that doesn’t help.');
  assert.equal(page.$('app').querySelector('details'), null);

  page = await opened(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)])]), { now: NOW });
  await page.run('(async () => { data = null; easelFetch = async () => { throw new Error("The disk is full."); }; await load(false); })')();
  assert.equal(page.text(page.$('app')), 'Couldn’t open your Easel dataReload this page. If that doesn’t help, quit Chrome and open it again.Details The disk is full.');
  assert.equal(page.text(page.$('syncText')), 'Couldn’t open your Easel data');
  await page.run('(async () => { data = null; easelFetch = async () => { throw new Error(""); }; await load(false); })')();
  assert.equal(page.text(page.$('app')), 'Couldn’t open your Easel dataReload this page. If that doesn’t help, quit Chrome and open it again.');
});

// ----- The first screen -----

test('the first screen: "Welcome to Easel", the promise, three cards and the line at its foot', async () => {
  const page = dashboardPage({ now: NOW });
  page.worker = async (m) => (m.type === 'ai-status' ? { on: false } : { ok: false });
  assert.deepEqual(page.start(), []);
  await page.settle();
  const app = page.$('app');
  assert.match(page.text(app), /^Welcome to EaselConnect your Canvas/);
  const eyebrow = app.querySelector('#setup p.eyebrow');
  assert.equal(page.text(eyebrow), 'Welcome to Easel');
  assert.equal(eyebrow.parentNode.children[1].tagName, 'H1', 'before the title');
  assert.equal(page.text(app.querySelector('.promise')), 'Read-only · Kept in this browser · No password · Privacy');
  assert.equal(page.text(app.querySelector('details summary')), 'Where to find the link');
  assert.deepEqual(app.querySelectorAll('.point').map((p) => page.text(p)), [
    'What’s dueGraded work from every class, by day.', 'Where you standEach grade, and what it’s made of.', 'Only readsNever submits or posts.']);
  // The second card's icon is a chart, not the calendar.
  const icons = app.querySelectorAll('.point svg').map((svg) => svg.childNodes.map((p) => p.getAttribute('d')).join(' '));
  assert.equal(icons[1], page.run('ICONS.chart').join(' '));
  const foot = app.children[app.children.length - 1];
  assert.equal(foot.tagName, 'FOOTER');
  assert.equal(page.text(foot), 'Easel. Put your Canvas where you can see it.');
  assert.equal(foot.querySelectorAll('a, button').length, 0);

  // While Canvas is being read: no welcome.
  await page.setCanvas('https://school.instructure.com');
  await page.changed(['easel.canvas']);
  assert.match(page.text(app), /^Reading school\.instructure\.com…/);
  assert.doesNotMatch(page.text(app), /Welcome to Easel/);
});

// ----- Ask Easel's suggestions -----

test('Ask Easel suggests questions about the student’s own classes, by the day of the week', async () => {
  const page = await opened(term([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)])]), { now: NOW });
  const offer = (courses) => plain(page.run('(courses) => { data.courses = courses; return chatSuggestions(); }')(courses));
  const work = (percent = 88) => ({ state: 'ready', percent, outlook: { remaining: [{ id: 1 }], unposted: [] } });
  // Thursday, two classes ready (and one whose code is too long to ask about, before them by code).
  assert.deepEqual(offer([
    { id: 1, code: 'MATH 201', syllabus: { chars: 120 }, calculated: work() },
    { id: 2, code: 'BIO 101', syllabus: { chars: 5000 }, calculated: { state: 'none' } },
    { id: 3, code: 'A VERY LONG CODE 12345', syllabus: { chars: 9000 }, calculated: work() },
  ]), ['What’s due before Friday?', 'What does the BIO 101 syllabus say about late work?', 'What scores do I still need in MATH 201?', 'Is there any extra credit I can still do?']);
  // Slot 3 goes to another class than slot 2 when there is one; with one class, both may name it.
  assert.deepEqual(offer([{ id: 2, code: 'BIO 101', syllabus: { chars: 800 }, calculated: work() }, { id: 1, code: 'MATH 201', calculated: work() }]).slice(1, 3),
    ['What does the BIO 101 syllabus say about late work?', 'What scores do I still need in MATH 201?']);
  assert.deepEqual(offer([{ id: 2, code: 'BIO 101', syllabus: { chars: 800 }, calculated: { state: 'ready', percent: 90, outlook: { remaining: [], unposted: [{ name: 'Final' }] } } }]).slice(1, 3),
    ['What does the BIO 101 syllabus say about late work?', 'What scores do I still need in BIO 101?']);
  // Nothing left to do in a class, or no grade calculated: the general question.
  assert.deepEqual(offer([{ id: 2, code: 'BIO 101', syllabus: { chars: 399 }, calculated: { state: 'ready', percent: 90, outlook: { remaining: [], unposted: [] } } }]).slice(1, 3),
    ['What should I work on first?', 'How are my grades, and what could still change them?']);
  // A class whose chip is off is not asked about.
  page.run('hiddenCourses.add(2)');
  assert.deepEqual(offer([{ id: 2, code: 'BIO 101', syllabus: { chars: 800 }, calculated: work() }, { id: 1, code: 'MATH 201', calculated: work() }]).slice(1, 3),
    ['What should I work on first?', 'What scores do I still need in MATH 201?']);
  page.run('hiddenCourses.delete(2)');
  // No classes: no suggestions.
  assert.deepEqual(offer([]), []);

  // Friday to Sunday it asks about next week; Monday to Thursday, before Friday.
  const dayOf = async (date) => {
    const p = await opened(term([course(1, 'BIO 101', [at(1, 'Homework 1', 9 * DAY)])]), { now: date });
    return plain(p.run('(c) => { data.courses = c; return chatSuggestions(); }')([{ id: 1, code: 'BIO 101' }]));
  };
  const saturday = ['What’s due next week?', 'What should I work on first?', 'How are my grades, and what could still change them?', 'Is there any extra credit I can still do?'];
  assert.deepEqual(await dayOf(new Date(2026, 11, 5, 10).getTime()), saturday);
  assert.equal((await dayOf(new Date(2026, 11, 4, 10).getTime()))[0], 'What’s due next week?');
  assert.equal((await dayOf(new Date(2026, 11, 6, 10).getTime()))[0], 'What’s due next week?');
  assert.equal((await dayOf(new Date(2026, 11, 7, 10).getTime()))[0], 'What’s due before Friday?');
});

test('Ask Easel: the suggestions are buttons in the panel, follow what is read later, and are left out with no classes', async () => {
  const withChat = async (snapshot) => {
    const page = dashboardPage({ now: NOW });
    await page.setCanvas('https://school.instructure.com');
    await page.accept(term(snapshot));
    await page.storage.kept.set('ai', { on: true });
    page.worker = async (m) => (m.type === 'sync' ? { ok: true, error: null } : m.type === 'ai-status' ? { on: true, connected: true, provider: 'claude' } : { ok: false });
    assert.deepEqual(page.start(), []);
    await page.settle();
    page.$('ask').click();
    await page.settle();
    return page;
  };
  const page = await withChat([course(1, 'BIO 101', [at(1, 'Homework 1', 2 * DAY)])]);
  const panel = page.doc.querySelector('.chat');
  const buttons = () => panel.querySelectorAll('.chat-suggest button').map((b) => page.text(b));
  assert.equal(page.text(panel.querySelector('.chat-empty > div')), 'Ask anything about your classes.Answers come from what Easel has read in Canvas: assignments, grades, announcements, each syllabus, and the files in your modules. Ask Easel only reads. It can’t change anything in Canvas.');
  assert.deepEqual(buttons(), ['What’s due before Friday?', 'What should I work on first?', 'How are my grades, and what could still change them?', 'Is there any extra credit I can still do?']);
  assert.equal(panel.querySelector('textarea').getAttribute('placeholder'), 'Ask a question');
  assert.equal(page.text(panel.querySelector('.chat-head .s')), 'Answers from your own classes');
  // Nothing has been sent: a suggestion is only asked when pressed.
  assert.equal(page.ports.length, 0);
  // The syllabus is read after the panel was drawn: the suggestion follows.
  await page.saveSyllabus(1, 'BIO 101', LONG);
  await page.changed(['easel.syllabi']);
  assert.equal(buttons()[1], 'What does the BIO 101 syllabus say about late work?');
  panel.querySelectorAll('.chat-suggest button')[1].click();
  await page.settle();
  assert.equal(page.ports.length, 1);
  assert.equal(page.ports[0].asked.message, 'What does the BIO 101 syllabus say about late work?');

  const none = await withChat([]);
  const empty = none.doc.querySelector('.chat .chat-empty');
  assert.equal(empty.querySelector('.chat-suggest'), null);
  assert.match(none.text(empty), /^Ask anything about your classes\./);
});

// ----- The last one for today -----

test('marking the last thing due today says so; anything else left today or overdue, in any class, and it does not', async () => {
  const toast = (page) => page.text(page.doc.querySelector('.toast'));
  const mark = async (page, name) => { rowOf(page, name).querySelector('button.check').click(); await page.settle(); await page.advance(100); };

  let page = await opened(term([course(1, 'BIO 101', [at(1, 'Problem set 12', 5 * HOUR)]), course(2, 'HIS 202', [at(2, 'Essay 3', 2 * DAY)])]), { now: NOW });
  await mark(page, 'Problem set 12');
  assert.equal(toast(page), 'Marked done: Problem set 12. Nothing else is due today.Undo');
  assert.equal(page.text(page.$('say')), 'Marked done: Problem set 12. Nothing else is due today. To undo, press Ctrl+Z.');
  // Undo puts it back, in the words of before.
  page.doc.querySelector('.toast button').click();
  await page.settle();
  await page.advance(100);
  assert.equal(toast(page), 'Back on your list: Problem set 12');
  assert.equal(page.text(page.$('say')), 'Back on your list: Problem set 12');
  // Something due another day: as before.
  await mark(page, 'Essay 3');
  assert.equal(toast(page), 'Marked done: Essay 3Undo');
  assert.equal(page.text(page.$('say')), 'Marked done: Essay 3. To undo, press Ctrl+Z.');

  // Another class has something today, and its chip is off: counted all the same.
  page = await opened(term([course(1, 'BIO 101', [at(1, 'Problem set 12', 5 * HOUR)]), course(2, 'HIS 202', [at(2, 'Quiz 9', 6 * HOUR)])]),
    { now: NOW, before: (p) => p.localStorage.setItem('cm.hiddenCourses', '[2]') });
  await mark(page, 'Problem set 12');
  assert.equal(toast(page), 'Marked done: Problem set 12Undo');

  // Something overdue.
  page = await opened(term([course(1, 'BIO 101', [at(1, 'Problem set 12', 5 * HOUR), at(2, 'Problem set 11', -2 * DAY)])]), { now: NOW });
  await mark(page, 'Problem set 12');
  assert.equal(toast(page), 'Marked done: Problem set 12Undo');

  // Two due today: the first of them is not the last.
  page = await opened(term([course(1, 'BIO 101', [at(1, 'Problem set 12', 5 * HOUR), at(2, 'Quiz 4', 7 * HOUR)])]), { now: NOW });
  await mark(page, 'Problem set 12');
  assert.equal(toast(page), 'Marked done: Problem set 12Undo');
  await mark(page, 'Quiz 4');
  assert.equal(toast(page), 'Marked done: Quiz 4. Nothing else is due today.Undo');
  // And with it, the line under the greeting agrees.
  assert.equal(hero(page), 'You’re all caught up.');
});

// ----- Short swaps the page composes -----

test('the To Do tab is read out as what is left, and the overdue heading says Canvas still accepts the work', async () => {
  const page = await opened(term([course(1, 'BIO 101', [at(1, 'Problem set 4', -2 * DAY), at(2, 'Problem set 5', DAY)])]), { now: NOW });
  assert.equal(page.$('tab-todo').getAttribute('aria-label'), 'To Do, 2 left');
  const overdue = page.$('app').querySelectorAll('h2.danger')[0];
  assert.equal(page.text(overdue), 'Overduestill accepted in Canvas');
});
