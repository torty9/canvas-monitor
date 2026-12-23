// What the lists make of names, days and words: which work is extra credit and which only has some in
// it, work whose closing time passes while the page is open, exam days in the class calendar, a "Homework 1
// due" reminder and the work it is about, the announcements under "With dates", and the boxes of To Do.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildItems } = require('../extension-only/lib/classify');
const { todoView } = require('../extension-only/lib/todo');
const { opened, course, iso, DAY, HOUR } = require('./support/dashboard-page');

const base = 'https://school.instructure.com';
const NOW = new Date(2026, 11, 1, 10).getTime(); // a Tuesday morning, by the clock of whoever runs this
const at = (ms) => new Date(NOW + ms).toISOString();
const build = (as, { group = 'Homework', extras } = {}) => buildItems([{ c: { id: 1, name: 'BIO 101', course_code: 'BIO 101', apply_assignment_group_weights: true },
  groups: [{ id: 1, name: group, group_weight: 30 }],
  as: as.map((a, i) => ({ id: i + 1, assignment_group_id: 1, points_possible: 20, submission_types: ['online_upload'], submission: {}, ...a })) }], base, extras);
const kind = (name, group, points = 20) => build([{ name, points_possible: points }], { group }).items[0].kind;

// ----- extra credit -----

test('extra credit is work that is there for that alone, not homework that has some in it', () => {
  const wrong = [];
  for (const [want, names] of Object.entries({
    graded: ['Homework 5 (includes extra credit)', 'Homework 4 (includes bonus problem)', 'Homework 4 (includes a bonus problem)', 'Lab 3 + bonus question', 'Essay 2 (with optional extra credit section)',
      'Quiz 4 - 2 bonus points available', 'Homework 5, up to 5 bonus points available', 'Quiz 4 (+2 bonus)', 'Exam 2 w/ bonus', 'Exam 1 plus extra credit', 'Homework 5 and Extra Credit',
      'Homework 5 (problem 6 is extra credit)', 'Lab 3 (questions 5 and 6 are extra credit)', 'Homework 5 (extra credit included)', 'Bonus Army reading response', 'The Bonus March (1932): discussion',
      'Homework 6 (no bonus)', 'Homework 7 - not extra credit', 'Homework 8, no extra credit accepted', 'Final Exam (no bonus questions)',
      'Problem Set 3 (problem 5 is extra credit)', 'Quiz 4 (question 10 bonus)', 'Homework 9 – last question is bonus', 'Homework 9: problem 5 is extra credit'],
    extra: ['LBJ Library Selfie (Extra credit)', 'Extra credit: museum visit', 'Extra Credit - Movie with bonus question', 'Bonus quiz', 'Bonus Quiz 3', 'BONUS', 'Museum visit extra credit', 'Museum visit - Extra-credit',
      'Museum visit (extra credit, 5 points)', 'Museum visit (5 extra credit points)', 'Museum visit for extra credit', 'Exam 2 Bonus Question', 'Homework 5 Extra Credit', 'Optional extra credit: talk',
      'Extra credit and reflection', 'Attend a talk and earn extra credit', 'Final presentation and movie extra credit', 'Bonus points for course evaluation', 'Meet with a librarian for extra credit',
      'Course evaluation + feedback (bonus)', 'Extra Credit / Bonus',
      'Practice Problems for Extra Credit', 'Practice Problems - Extra Credit', 'Chapter 5 Problem Set Bonus', 'Quiz 3 Part 2 Bonus'],
  })) for (const name of names) if (kind(name) !== want) wrong.push(`${name}: wanted ${want}`);
  assert.deepEqual(wrong, []);
});

test('a category that holds more than extra credit does not make its homework extra credit', () => {
  const wrong = [];
  for (const [want, groups] of Object.entries({
    graded: ['Homework and Extra Credit', 'Participation / Bonus', 'Homework, Quizzes, Extra Credit', 'Extra Credit and Participation', 'Quizzes + Bonus', 'Homework (includes extra credit)', 'Homework (no extra credit)'],
    extra: ['Extra Credit', 'Bonus', 'Bonus work', 'Extra Credit/Bonus', 'Optional Extra Credit', 'Extra Credit Assignments', 'Extra Credit (surveys, events, and talks)', 'Extra Credit: events and talks', 'Talks and events (extra credit)'],
  })) for (const group of groups) if (kind('Homework 5', group) !== want) wrong.push(`${group}: wanted ${want}`);
  assert.deepEqual(wrong, []);
  // Worth nothing, in a category that mentions extra credit: that is the extra credit in it, not work that counts for nothing.
  assert.equal(kind('Museum visit', 'Homework and Extra Credit', 0), 'extra');
  assert.equal(kind('Museum visit (extra credit)', 'Homework and Extra Credit'), 'extra');
  assert.equal(kind('Homework 5', 'Homework (no extra credit)', 0), 'ungraded');
});

test('late homework with a bonus problem in it is overdue like any other', () => {
  const view = todoView(build([{ name: 'Homework 3', due_at: at(-DAY) }, { name: 'Homework 4 (includes bonus problem)', due_at: at(-DAY) }, { name: 'Bonus quiz', due_at: at(-DAY) }]), { now: NOW });
  assert.deepEqual(view.overdue.map((i) => i.name), ['Homework 3', 'Homework 4 (includes bonus problem)']);
  assert.deepEqual(view.hidden.map((x) => [x.item.name, x.reason]), [['Bonus quiz', 'Extra credit, and its date has passed']]);
});

// ----- closed while the page is open -----

test('work whose closing time has passed is gone, whatever Canvas said when it was last read', () => {
  const work = build([
    { name: 'Closes when due', due_at: at(12 * HOUR), lock_at: at(12 * HOUR), locked_for_user: false },
    { name: 'Closes a week later', due_at: at(12 * HOUR), lock_at: at(7 * DAY), locked_for_user: false },
    { name: 'Never closes', due_at: at(12 * HOUR), locked_for_user: false },
    // Locked by a module, or not open yet: nothing has closed.
    { name: 'Behind a module', due_at: at(12 * HOUR), locked_for_user: true },
    { name: 'No date, closes tonight', lock_at: at(12 * HOUR), locked_for_user: false },
  ]);
  const names = (list) => list.map((i) => i.name);
  const before = todoView(work, { now: NOW });
  assert.deepEqual([names(before.overdue), names(before.upcoming).length, names(before.nodate)], [[], 4, ['No date, closes tonight']]);
  const after = todoView(work, { now: NOW + 13 * HOUR }); // the same data: Canvas was not read again
  assert.deepEqual([names(after.overdue), names(after.upcoming), names(after.nodate)], [['Behind a module', 'Closes a week later', 'Never closes'], [], []]);
});

// ----- the class calendar -----

test('exam days in the calendar are on the timeline in the plural too, and a reason is no deadline', () => {
  const titles = { true: ['Exam 3', 'Midterms', 'Mid-term', 'Exams begin', 'Final examination', 'Group presentations', 'Quizzes 3 and 4', 'Finals week', 'Exam2', 'Final', 'Tests returned', 'Essay deadlines', 'Essay due', 'Lab report due to Canvas'],
    false: ['No class: due to weather', 'Guest lecture', 'Contest', 'Testimony workshop', 'Finalists announced', 'Residue analysis'] };
  const all = Object.values(titles).flat();
  const { events } = build([], { extras: { events: all.map((title, id) => ({ id, context_code: 'course_1', title, start_at: at((24 + id) * HOUR) })) } });
  assert.deepEqual(events.filter((e) => e.key).map((e) => e.title), titles.true);
  assert.deepEqual(events.filter((e) => !e.key).map((e) => e.title), titles.false);
});

// ----- reminders -----

test('a "Homework 1 due" reminder gives its date to Homework 1, not to 1.5 or a retake', () => {
  const pair = (reminder, ...names) => build([{ name: reminder, points_possible: 0, due_at: at(DAY) }, ...names.map((name) => ({ name }))]).items
    .filter((i) => i.dueFrom).map((i) => i.name);
  assert.deepEqual(pair('Homework 1 due', 'Homework 1.5'), []);
  assert.deepEqual(pair('Homework 5 due', 'Homework 1.5'), []);
  assert.deepEqual(pair('Homework 1 due', 'Homework 1.5', 'Homework 1'), ['Homework 1']);
  assert.deepEqual(pair('Homework 1 due', 'Homework 1. Cells'), ['Homework 1. Cells']);
  for (const name of ['Quiz 2 retake', 'Quiz 2 (makeup)', 'Quiz 2 make-up', 'Quiz 2 redo', 'Quiz 2 corrections', 'Quiz 2 study guide', 'Quiz 2 extra credit']) assert.deepEqual(pair('Quiz 2 due', name), [], name);
  assert.deepEqual(pair('Quiz 2 due', 'Quiz 2 retake', 'Quiz 2'), ['Quiz 2']);
  assert.deepEqual(pair('Retake Quiz 2 due', 'Retake Quiz 2'), ['Retake Quiz 2']);
  assert.deepEqual(pair('Problem Set 11 due', 'Problem Set 11: Genetic makeup'), ['Problem Set 11: Genetic makeup']);
});

// ----- announcements with dates -----

const mentions = (text) => build([], { extras: { announcements: [{ id: 1, context_code: 'course_1', title: 'News', posted_at: at(-HOUR), text }] } }).announcements[0].mentions;

test('announcements that name a deadline in other words count as having one', () => {
  for (const line of ['Reminder: Test 3 is on Thursday, December 3 at 9:00 am.', 'Please turn in your lab notebooks by Friday, December 4 at 5 pm.', 'You can turn your draft in on Friday.', 'Hand it in on Monday.',
    'Class is cancelled on Wednesday, December 2.', 'Class is canceled on Wednesday.', 'Our presentation day has moved to December 9.', 'The deadline was extended to Monday.', 'The midterms are on 9 December.',
    'Send me your topic by Friday.', 'Finish the survey before December 4.', 'Lab 4 is postponed to next Tuesday.', 'Your essay is due 2026-12-04.', 'Quizzes 3 and 4 are on Thursday.']) assert.deepEqual(mentions(line), [line], line);
  for (const line of ['I posted the slides on Friday.', 'Office hours are Monday until 5 pm.', 'Please turn to page 12 in the book today.', 'Read the 3 novels on the list and submit nothing.', 'The contest was fun on Friday.', 'We moved to room 12.']) assert.deepEqual(mentions(line), [], line);
});

test('Updates: with nothing under "With dates" the page says what it looked for and leads to All', async () => {
  const ann = (id, text) => ({ id, context_code: 'course_1', title: `Note ${id}`, posted_at: iso(NOW - 20 * HOUR), text, html_url: `${base}/courses/1/discussion_topics/${id}` });
  const collected = (...texts) => ({ snapshot: [course(1, 'BIO 101', [{ id: 1, name: 'Homework 1', due_at: iso(NOW + 2 * DAY) }])], events: [], warnings: [], announcements: texts.map((t, i) => ann(6001 + i, t)) });
  const updates = (c) => opened(c, { now: NOW, before: (p) => p.localStorage.setItem('cm.view', '"updates"') });
  const page = await updates(collected('The slides are up.', 'Bring a calculator.'));
  const empty = page.$('app').querySelector('.empty');
  assert.equal(page.text(empty), 'No deadlines found in the last 10 daysEasel looks for a date beside words such as “due” and “exam”.Show all 2');
  empty.querySelector('button').click();
  await page.settle();
  assert.equal(page.$('app').querySelector('.empty'), null);
  assert.deepEqual(page.$('app').querySelectorAll('.row .title').map((t) => page.text(t)).sort(), ['Note 6001', 'Note 6002']);
  assert.equal(page.localStorage.getItem('cm.allAnnouncements'), 'true');
  // One that names a day in words the list did not know before.
  const found = await updates(collected('The slides are up.', 'Please turn in your lab notebooks by Friday.'));
  assert.deepEqual(found.$('app').querySelectorAll('.row .title').map((t) => found.text(t)), ['Note 6002']);
});

// ----- the boxes on To Do -----

test('"Next 7 days" ends seven days from now to the minute, and the box shows what lib/todo.js counted', async () => {
  const MIN = 60e3;
  const work = [['Now', MIN], ['Last minute', 7 * DAY - MIN], ['Seven days', 7 * DAY], ['Eighth day', 7 * DAY + HOUR]].map(([name, ms], i) => ({ id: i + 1, name, due_at: iso(NOW + ms) }));
  const { counts, left } = todoView(build(work), { now: NOW });
  assert.deepEqual([counts.todo, counts.dueToday, counts.dueWeek, counts.extraCredit], [4, 1, 2, 0]);
  assert.deepEqual(left.week.map((i) => i.name), ['Now', 'Last minute']);

  const page = await opened({ snapshot: [course(1, 'BIO 101', work), course(2, 'HIS 315K', [{ id: 9, name: 'Bonus quiz', due_at: iso(NOW + DAY) }])], announcements: [], events: [], warnings: [] }, { now: NOW });
  const stats = () => page.text(page.$('app').querySelector('.stats'));
  assert.equal(stats(), '0Overdue1Due today3Next 7 days1Extra credit');
  // A class switched off leaves the boxes too.
  page.$('app').querySelectorAll('.chip').find((c) => page.text(c) === 'HIS 315K').click();
  assert.equal(stats(), '0Overdue1Due today2Next 7 days0Extra credit');
  page.$('app').querySelectorAll('.stat')[2].click();
  assert.deepEqual(page.$('app').querySelectorAll('.row .title').map((t) => page.text(t)), ['Now', 'Last minute']);
});
