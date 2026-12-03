// A whole term of one class, as Easel reads it since 1.0.3 (syllabus, announcements, module pages,
// file text), with sentences that come close to an assignment without being about it. Every
// assignment gets the deadline the class really states for it, and nothing else gets one.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { courseSources, connect, termOf, withFoundDate } = require('../extension-only/lib/connections');
const { syllabusJoined, syllabusLogged } = require('../extension-only/lib/syllabus-text');

const CANVAS = 'https://canvas.example.edu';
const local = (y, m, d, h = 23, min = 59) => new Date(y, m - 1, d, h, min).toISOString();

// The class of test/connections.test.js, with the lines that come close added and marked.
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
  'Homework 5: posted Nov 30, due Dec 7', // the day it is posted is not the deadline
  'Homework 12: December 14', // not Homework 1
  'Lab 10: December 9', // not Lab 1
  'Lab 1b (the make-up): December 10', // not Lab 1
  'Reading Quiz 11: December 11', // not Reading Quiz 1
  'Quiz 1.5 (practice): December 2', // not Quiz 1
  '',
  'Extra credit',
  'You can earn a 1% boost by visiting the Harmon Museum. Take a selfie next to an item in the collection and',
  'complete the Google form by 8pm on Thursday, September 17. This is the Harmon Museum extra credit.',
  '',
  'InQuizitive homework is due on Tuesdays at 08:00 pm.',
  '',
  'The Reflection Essay: submit by the last class, late work loses 1/3 of the points.', // a fraction, not January 3
  '',
  'Homework 1: you need a score of 8/10 or better to pass.', // a score, not August 10
  '',
  'Lab 1: read pages 3/4 of the manual first.', // a page reference, not March 4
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
  // Come close:
  { id: 6, title: 'Quizzes this month', postedAt: local(2026, 11, 30, 9, 0), url: `${CANVAS}/a/6`,
    text: 'Quiz 3 is due Friday, December 4.\n\nQuiz 4 opens next week and is due December 11.' }, // neither is Quiz 2 (Chapters 3-4)
  { id: 7, title: 'Labs', postedAt: local(2026, 11, 30, 10, 0), url: `${CANVAS}/a/7`,
    text: 'Lab 7 is due Friday, December 4.\n\nLab 12 is due the week after.' }, // not Lab 4: Chapter 7
  { id: 8, title: 'Essay 2', postedAt: local(2026, 11, 2, 9, 0), url: `${CANVAS}/a/8`,
    text: 'Essay 2 is due 11/12 at 5pm.' }, // November 12 or December 11: nothing in this class says which, so the reader's language does
];
const PAGES = [
  { title: 'Module 6 overview', url: `${CANVAS}/courses/7/pages/module-6`, updatedAt: local(2026, 11, 20, 9, 0),
    text: 'This module covers growth.\n\nHomework 10 and Homework 11 are due December 14.\n\nChapters 3/4 are on Quiz 4, due December 11.' },
];
const FILES = [
  { id: 31, name: 'Schedule from last year.pdf', from: 'Module 1', url: `${CANVAS}/courses/7/files/31`,
    text: 'Homework 1: September 3\nLab 1: September 8\nReflection Essay: December 1' }, // a file never sets a deadline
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
  // No date in Canvas on any of these.
  { id: 11, courseId: 7, name: 'Homework 1', kind: 'graded', status: 'todo', due: null },
  { id: 12, courseId: 7, name: 'Homework 5', kind: 'graded', status: 'todo', due: null },
  { id: 13, courseId: 7, name: 'Lab 1', kind: 'graded', status: 'todo', due: null },
  { id: 14, courseId: 7, name: 'Lab 4: Chapter 7', kind: 'graded', status: 'todo', due: null },
  { id: 15, courseId: 7, name: 'Quiz 1', kind: 'graded', status: 'todo', due: null },
  { id: 16, courseId: 7, name: 'Quiz 2 (Chapters 3-4)', kind: 'graded', status: 'todo', due: null },
  { id: 17, courseId: 7, name: 'Reading Quiz 1', kind: 'graded', status: 'todo', due: null },
  { id: 18, courseId: 7, name: 'Reflection Essay', kind: 'graded', status: 'todo', due: null },
  { id: 19, courseId: 7, name: 'Essay 2', kind: 'graded', status: 'todo', due: null },
];
// The syllabus as the syllabus log hands it over: under its own heading, each part under a line of its own.
const logged = syllabusLogged({ code: 'ECO 301', name: 'Principles of Economics' }, '2026-12-01T10:00:00.000Z',
  syllabusJoined({ bodyText: SYLLABUS, pages: [], files: [{ name: 'Policies.pdf', text: 'Late work is not accepted. The Reflection Essay is written in class.' }] }));
const sources = courseSources({ base: CANVAS, syllabus: { text: logged, url: `${CANVAS}/courses/7/assignments/syllabus` }, announcements: ANNOUNCEMENTS, pages: PAGES, files: FILES });
const now = Date.parse(local(2026, 12, 2, 12, 0));
// The reader's browser is set to US English, as most of Easel's are.
const options = { term: termOf(ITEMS, ANNOUNCEMENTS), now, language: 'en-US' };
const found = new Map(ITEMS.map((item) => [item.name, connect(item, ITEMS, sources, options)]));

test('a term of one class: every deadline the class states is found, and nothing gets one it should not', () => {
  const due = Object.fromEntries(ITEMS.filter((item) => !item.due).map((item) => [item.name, found.get(item.name).due ? found.get(item.name).due.at : null]));
  assert.deepEqual(due, {
    'Harmon (Extra credit)': local(2026, 9, 17, 17, 0), // "due this Thursday at 5pm", the newest word
    'Economic Lyric Annimtion Project': local(2026, 11, 19, 20, 0), // "Due Thursday at 8pm", from the last reminder
    'Homework 1': null, // "Homework 12", "8/10 or better" and last year's file are not its date
    'Homework 5': local(2026, 12, 7), // "posted Nov 30, due Dec 7"
    'Lab 1': null, // "Lab 10", "Lab 1b" and "pages 3/4"
    'Lab 4: Chapter 7': null, // "Lab 7"
    'Quiz 1': null, // "Quiz 1.5"
    'Quiz 2 (Chapters 3-4)': null, // "Quiz 3", "Quiz 4" and "Chapters 3/4"
    'Reading Quiz 1': null, // "Reading Quiz 11"
    'Reflection Essay': null, // "1/3 of the points"
    'Essay 2': local(2026, 11, 12, 17, 0), // "11/12" fits the term both ways; in US English it is November 12
  });
  // The ones Canvas dates itself are still found where the class talks about them.
  assert.equal(found.get('InQuizitive: Chapter 14: Economic Growth').due.at, local(2026, 11, 17, 20, 0));
  assert.equal(found.get('Exam #3 (in-class)').due.at, local(2026, 12, 3));
  assert.equal(found.get('InQuizitive: Chapter 13: Unemployment').due, null);
});

test('a term of one class: no date at all is read out of a fraction, a score or a page reference', () => {
  for (const name of ['Homework 1', 'Lab 1', 'Reflection Essay', 'Quiz 2 (Chapters 3-4)']) {
    const dates = found.get(name).dates.filter((d) => d.kind !== 'file');
    assert.deepEqual(dates, [], `${name} has no date in the class`);
  }
  // Last year's schedule is listed as a place that mentions it, and never becomes the deadline.
  assert.deepEqual(found.get('Homework 1').dates.map((d) => [d.kind, d.at]), [['file', local(2026, 9, 3)]]);
});

test('a term of one class: a date that reads two ways is read the way the reader\'s language writes dates', () => {
  const item = ITEMS.find((i) => i.name === 'Essay 2');
  assert.deepEqual(found.get('Essay 2').dates.map((d) => [d.at, d.shaky, d.either]), [[local(2026, 11, 12, 17, 0), false, false]]);
  // The same class read in a browser set to British English: December 11, still ahead, so the item is listed on that day.
  const british = connect(item, ITEMS, sources, { ...options, language: 'en-GB' });
  assert.equal(british.due.at, local(2026, 12, 11, 17, 0));
  assert.equal(withFoundDate(item, british, now).due, local(2026, 12, 11, 17, 0));
  // With no language known it is kept as uncertain, and the item stays without a date.
  const unknown = connect(item, ITEMS, sources, { ...options, language: null });
  assert.deepEqual(unknown.dates.map((d) => [d.at, d.shaky, d.either]), [[local(2026, 11, 12, 17, 0), true, true], [local(2026, 12, 11, 17, 0), true, true]]);
  assert.equal(withFoundDate(item, unknown, now), item);
});

test('a term of one class: what is quoted is the class\'s words, with links that lead to Canvas', () => {
  for (const [name, f] of found) {
    for (const p of f.passages) {
      assert.doesNotMatch(p.quote, /=====|Syllabus as logged/, `${name}: a line of Easel's own in a quote`);
      assert.ok(p.url === null || p.url.startsWith(`${CANVAS}/`), `${name}: ${p.url}`);
    }
  }
  // The part of the syllabus that came from a file is still read, as text of its own.
  assert.ok(found.get('Reflection Essay').passages.some((p) => p.kind === 'syllabus' && p.quote === 'Late work is not accepted. The Reflection Essay is written in class.'));
});
