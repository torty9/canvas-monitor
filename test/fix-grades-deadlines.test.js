// Finding an assignment's deadline in the rest of its class (lib/connections.js): which name is
// meant, which number belongs to it, and what is a date at all. Each case in plain words.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { courseSources, connect, profileOf, matchPassage, datesIn, allAnnouncements, passagesOf } = require('../extension-only/lib/connections');
const { syllabusJoined, syllabusLogged } = require('../extension-only/lib/syllabus-text');

const CANVAS = 'https://canvas.example.edu';
const local = (y, m, d, h = 23, min = 59) => new Date(y, m - 1, d, h, min).toISOString();
const item = (id, name) => ({ id, courseId: 7, name, kind: 'graded', status: 'todo', due: null });
const now = Date.parse(local(2026, 12, 2, 12, 0));
const term = { from: Date.parse(local(2026, 8, 24)), to: Date.parse(local(2026, 12, 15)) };

// Is `sentence` about the assignment called `name`, in a class that also has `others`?
function about(name, sentence, others = []) {
  const items = [item(1, name), ...others.map((other, n) => item(n + 2, other))];
  return matchPassage(profileOf(items[0], items, [], null), sentence.toLowerCase(), sentence, '');
}
// The deadline a class with these assignments (the first is the one asked about) states in this syllabus.
// `language` is the reader's browser language; null (no language known) unless a test is about it.
function dueIn(names, syllabus, announcements = [], language = null) {
  const items = names.map((name, n) => item(n + 1, name));
  const sources = courseSources({ base: CANVAS, syllabus: { text: syllabus, url: `${CANVAS}/courses/7/assignments/syllabus` }, announcements });
  const found = connect(items[0], items, sources, { term, now, language });
  return found.due ? found.due.at : null;
}
// The dates read out of one sentence, as local dates.
const dates = (sentence, options = {}) => datesIn(sentence, { term, now, language: null, ...options }).map((d) => [d.at.toISOString(), Boolean(d.shaky)]);

test('a name is found only as a whole: "Homework 1" is not in "Homework 12"', () => {
  assert.equal(about('Homework 1', 'Homework 12 is due Friday, December 4.'), null);
  assert.equal(about('Homework 1', 'Homework 12 is due Friday, December 4.', ['Homework 12']), null);
  assert.equal(dueIn(['Homework 1', 'Homework 12'], 'Course info\n\nHomework 12 is due Friday, December 4.\n\nLate work is not accepted.'), null);
  assert.equal(dueIn(['Homework 1'], 'Course info\n\nHomework 12 is due Friday, December 4.\n\nLate work is not accepted.'), null);
  // Its own line still gives it its date, however the name is written there.
  assert.equal(dueIn(['Homework 1', 'Homework 12'], 'Course info\n\nHomework 1 is due Friday, December 4.\n\nHomework 12 is due December 11.'), local(2026, 12, 4));
  for (const said of ['Homework 1 is due Friday.', 'Finish Homework 1.', 'Homework #1: due Friday', 'See homework 1, 2 and 3.', '(Homework 1) is due Friday', 'HOMEWORK 1 due Friday']) {
    assert.equal(about('Homework 1', said), 'named', said);
  }
});

test('every edge of a name: a further digit, a letter, a decimal, a roman numeral, punctuation', () => {
  const not = [
    ['Homework 1', 'Homework 10 is due Friday.'], ['Homework 1', 'Homework 1b is due Friday.'], ['Homework 1', 'Homework 1.5 is due Friday.'],
    ['Homework 2', 'Homework 2.5 is due Friday.'],['Quiz 1', 'Quiz 1.5 is due Friday.'], ['Quiz 1', 'Quiz 11 is due Friday.'],
    ['Exam I', 'Exam II is on Friday.'], ['Exam I', 'Exam IV is on Friday.'], ['Exam II', 'Exam III is on Friday.'],
    ['Essay 2!', 'Essay 20 is due Friday.'], ['Final Project (Part 1)', 'Final project part 12 is due Friday.'],
    ['Reading Quiz 1', 'Reading Quiz 11 closes Friday.'], ['Problem Set 3', 'Problem set 13 is due Friday.'],
  ];
  for (const [name, said] of not) assert.equal(about(name, said), null, `${name} is not named by: ${said}`);
  const yes = [
    ['Exam I', 'Exam I is on Friday.'], ['Exam II', 'Exam II: Friday'], ['Essay 2!', 'Essay 2 is due Friday.'], ['Essay 2!', 'Turn in Essay 2.'],
    ['Final Project (Part 1)', 'Final project, part 1, is due Friday.'], ['Reading Quiz 1', 'Reading quiz 1 closes Friday.'], ['Quiz 1', 'Quiz 1: due Friday'],
    ['Homework 1', 'Homework 1-3 are due Friday.'], // a range that begins with it
  ];
  for (const [name, said] of yes) assert.equal(about(name, said), 'named', `${name} is named by: ${said}`);
  // A short name is told from the others of its kind by its number: "Lab 1" is not "Lab 10" or "Lab 1b".
  assert.equal(about('Lab 1', 'Lab 10 is due Friday.', ['Lab 10']), null);
  assert.equal(about('Lab 1', 'Lab 1b is due Friday.', ['Lab 2']), null);
  assert.equal(about('Lab 1', 'Lab 1.5 is due Friday.', ['Lab 2']), null);
  assert.equal(about('Lab 1', 'Lab 1 is due Friday.', ['Lab 2']), 'named');
});

test('only the number that belongs to the name tells which one it is', () => {
  // "Quiz 2 (Chapters 3-4)" is quiz 2. A line about Quiz 3 or Quiz 4 is not about it.
  const quizzes = ['Quiz 2 (Chapters 3-4)', 'Quiz 3', 'Quiz 4'];
  assert.equal(about(quizzes[0], 'Quiz 4 opens next week and is due December 11.', quizzes.slice(1)), null);
  assert.equal(about(quizzes[0], 'Quiz 3 is due Friday, December 4.', quizzes.slice(1)), null);
  assert.equal(about(quizzes[0], 'Quiz 2 is due Friday, December 4.', quizzes.slice(1)), 'named');
  assert.equal(dueIn(quizzes, 'Course info\n\nQuiz 3 is due Friday, December 4.\n\nQuiz 4 opens next week and is due December 11.'), null);
  assert.equal(dueIn(quizzes, 'Course info\n\nQuiz 2 is due Friday, December 4.\n\nQuiz 4 opens next week and is due December 11.'), local(2026, 12, 4));
  // "Lab 4: Chapter 7" is lab 4.
  assert.equal(about('Lab 4: Chapter 7', 'Lab 7 is due Friday, December 4.', ['Lab 7: Chapter 9']), null);
  assert.equal(about('Lab 4: Chapter 7', 'Lab 4 is due Friday, December 4.', ['Lab 7: Chapter 9']), 'named');
  assert.equal(dueIn(['Lab 4: Chapter 7', 'Lab 7: Chapter 9'], 'Course info\n\nLab 7 is due Friday, December 4.\n\nLate work is not accepted.'), null);
  // Numbers joined in the name are all its own: "Quiz 3 & 4" is both, "Lab 5-6" is both.
  assert.equal(about('Quiz 3 & 4', 'Quiz 4 is due Friday.', ['Quiz 5']), 'named');
  assert.equal(about('Lab 5-6', 'Lab 6 is due Friday.', ['Lab 7']), 'named');
  assert.equal(about('Lab 5-6', 'Lab 7 is due Friday.', ['Lab 7']), null);
  assert.equal(profileOf(item(1, 'Quiz 2 (Chapters 3-4)'), [item(1, 'Quiz 2 (Chapters 3-4)'), item(2, 'Quiz 3')]).family.pair.test('quiz 3'), false);
});

test('fractions, scores, page and chapter references and ratios are not dates', () => {
  const none = [
    'Submit by Friday, late work loses 1/3 of the points.', 'Score 8/10 or better.', 'Read pages 3/4 before class.', 'Chapters 3/4 are on the exam.',
    'A ratio of 2/3 is expected.', 'You got 9/10 on the quiz.', 'It is worth 1/4 of your grade.', 'You need at least 7/10 correct.',
    'Late papers are reduced by 1/2.', 'The help desk is open 24/7.', 'Grading: 1/3 homework, 2/3 exams', 'Do problems 5/6 in section 2/3.',
    'See https://example.edu/2026/9/17/post for more.', 'An average of 8/10 points is needed.', 'The quiz is 5/10 points.',
  ];
  for (const said of none) assert.deepEqual(dates(said), [], said);
  // "1/3 of the points" does not put the essay on January 3.
  assert.equal(dueIn(['Reflection Essay'], 'Course info\n\nThe Reflection Essay: submit by Friday, late work loses 1/3 of the points.\n\nOther.'), null);
  // Real dates in numbers are still read.
  assert.deepEqual(dates('Due 9/17.'), [[local(2026, 9, 17), false]]);
  assert.deepEqual(dates('It must be received by 9/17.'), [[local(2026, 9, 17), false]]);
  assert.deepEqual(dates('Problems 5/6 are due 9/17.'), [[local(2026, 9, 17), false]]);
  assert.deepEqual(dates('Due 10/15/2026 at 5pm.'), [[local(2026, 10, 15, 17, 0), false]]);
  assert.deepEqual(dates('Due Friday 12/4 at 5pm.'), [[local(2026, 12, 4, 17, 0), false]]); // a weekday with it: December 4 is the Friday
});

test('on a line with several dates, the one next to "due" is the deadline', () => {
  const schedule = 'Schedule\n\nHomework 5: posted Nov 30, due Dec 7\nHomework 6: posted Dec 7, due Dec 14';
  assert.equal(dueIn(['Homework 5', 'Homework 6'], schedule), local(2026, 12, 7));
  assert.equal(dueIn(['Homework 6', 'Homework 5'], schedule), local(2026, 12, 14));
  // The other way round, and with other words for the day it is handed out.
  assert.equal(dueIn(['Homework 5'], 'Schedule\n\nHomework 5: due Dec 7, posted Nov 30'), local(2026, 12, 7));
  assert.equal(dueIn(['Homework 5'], 'Schedule\n\nHomework 5: available Nov 30, closes Dec 7'), local(2026, 12, 7));
  assert.equal(dueIn(['Take-home Quiz'], 'Schedule\n\nThe take-home quiz opens December 4 and closes December 11.'), local(2026, 12, 11));
  // A line that only says when something is posted states no deadline.
  assert.equal(dueIn(['Homework 5'], 'Schedule\n\nHomework 5: posted Nov 30'), null);
  // A schedule line with one plain date is still that date, and a date before "due" still counts without one after it.
  assert.equal(dueIn(['Homework 5'], 'Schedule\n\nHomework 5: December 7'), local(2026, 12, 7));
  assert.equal(dueIn(['Homework 5'], 'Schedule\n\nDec 7: Homework 5 due'), local(2026, 12, 7));
  // The line's own date stays the deadline when something else on it is due earlier.
  assert.equal(dueIn(['Exam 3'], 'Schedule\n\nExam 3: December 3 (study guide due Dec 1)'), local(2026, 12, 3));
  // In a sentence, the day the prompt comes out is not the deadline either.
  const told = [{ id: 1, title: 'News', postedAt: local(2026, 11, 2, 9, 0), url: `${CANVAS}/a/1`, text: 'The term paper prompt is available November 10 and the paper is due December 4.' }];
  assert.equal(dueIn(['Term Paper'], 'Course info', told), local(2026, 12, 4));
});

test('a date that could be day/month or month/day: the text decides, then the day it was written', () => {
  const posted = Date.parse(local(2026, 11, 28, 10, 0));
  // Written November 28, "5/12" is December 5 (a week on), not May 12; "12/5" is the same day.
  assert.deepEqual(dates('Essay 2 is due 5/12 at 5pm.', { posted }), [[local(2026, 12, 5, 17, 0), false]]);
  assert.deepEqual(dates('Essay 2 is due 12/5 at 5pm.', { posted }), [[local(2026, 12, 5, 17, 0), false]]);
  // A day number over 12 leaves one reading only.
  assert.deepEqual(dates('Essay 2 is due 28/11.', { posted }), [[local(2026, 11, 28), false]]);
  // Nothing to go by, not even the reader's language: both readings come back, marked as uncertain.
  assert.deepEqual(dates('Essay 2 is due 11/12.'), [[local(2026, 11, 12), true], [local(2026, 12, 11), true]]);
  assert.deepEqual(datesIn('Essay 2 is due 11/12.', { term, now, language: null }).map((d) => d.either), [true, true]);
  // Written November 2, both November 12 and December 11 are near: the posting date does not settle it.
  assert.deepEqual(dates('Essay 2 is due 11/12.', { posted: Date.parse(local(2026, 11, 2, 9, 0)) }).map((d) => d[1]), [true, true]);
  // The reader's language then decides: a browser set to US English reads it as November 12.
  assert.deepEqual(dates('Essay 2 is due 11/12.', { posted: Date.parse(local(2026, 11, 2, 9, 0)), language: 'en-US' }), [[local(2026, 11, 12), false]]);
  // How the source writes its other dates settles it.
  assert.deepEqual(dates('Essay 2 is due 11/12.', { order: 'dm' }), [[local(2026, 12, 11), false]]);
  assert.deepEqual(dates('Essay 2 is due 11/12.', { order: 'md' }), [[local(2026, 11, 12), false]]);
});

test('a day/month class: one "13/11" anywhere in a source settles that source, and the class', () => {
  const essay = (announcements, syllabus = 'Course info\n\nAll essays are marked within two weeks.') => {
    const items = [item(1, 'Essay 2'), item(2, 'Essay 3')];
    const sources = courseSources({ base: CANVAS, syllabus: { text: syllabus, url: `${CANVAS}/courses/7/assignments/syllabus` }, announcements });
    return connect(items[0], items, sources, { term, now, language: null });
  };
  const said = (text, postedAt = local(2026, 11, 2, 9, 0)) => [{ id: 1, title: 'Essays', postedAt, url: `${CANVAS}/a/1`, text }];
  // The same announcement also says "13/11": this teacher writes the day first, so 11/12 is December 11.
  assert.equal(essay(said('Essay 2 is due 11/12.\n\nEssay 3 is due 13/11.')).due.at, local(2026, 12, 11));
  // The syllabus of the class writes "9/17": the month comes first here, so 11/12 is November 12.
  assert.equal(essay(said('Essay 2 is due 11/12.'), 'Course info\n\nThe first quiz is on 9/17.').due.at, local(2026, 11, 12));
  // Nothing in the class tells. A reader with US English gets November 12, one with British English December 11.
  const withLanguage = (language) => {
    const items = [item(1, 'Essay 2'), item(2, 'Essay 3')];
    const sources = courseSources({ base: CANVAS, syllabus: { text: 'Course info', url: `${CANVAS}/s` }, announcements: said('Essay 2 is due 11/12.') });
    return connect(items[0], items, sources, { term, now, language }).due.at;
  };
  assert.deepEqual([withLanguage('en-US'), withLanguage('en-GB')], [local(2026, 11, 12), local(2026, 12, 11)]);
  // With no language known either, no deadline is taken from it, and both readings are listed as uncertain.
  const open = essay(said('Essay 2 is due 11/12.'));
  assert.equal(open.due, null);
  assert.deepEqual(open.dates.map((d) => [d.at, d.shaky, d.either]), [[local(2026, 11, 12), true, true], [local(2026, 12, 11), true, true]]);
  // A firm date from another place is the deadline; the uncertain one does not stand against it.
  const firm = essay([...said('Essay 2 is due 11/12.'), { id: 2, title: 'Reminder', postedAt: local(2026, 11, 9, 9, 0), url: `${CANVAS}/a/2`, text: 'Essay 2 is due November 12.' }]);
  assert.deepEqual([firm.due.at, firm.due.others], [local(2026, 11, 12), []]);
});

test('a syllabus line "Term paper: 12/4" in a fall class is December 4: the term decides where nothing else does', () => {
  // The class runs from August 24 to December 15 and writes no other date in numbers. December 4 lies in it, April 12 does not.
  assert.equal(dueIn(['Term Paper'], 'Schedule\n\nTerm paper: 12/4'), local(2026, 12, 4));
  assert.deepEqual(dates('Term paper: 12/4'), [[local(2026, 12, 4), false]]);
  // The same line in a class that elsewhere writes "25/11" (the day first) is still 12 April.
  assert.equal(dueIn(['Term Paper'], 'Schedule\n\nTerm paper: 12/4\n\nReading week starts 25/11.'), local(2027, 4, 12));
  const elsewhere = [{ id: 1, title: 'Library tour', postedAt: local(2026, 9, 1, 9, 0), url: `${CANVAS}/a/1`, text: 'The library tour is on 25/11.' }];
  assert.equal(dueIn(['Term Paper'], 'Schedule\n\nTerm paper: 12/4', elsewhere), local(2027, 4, 12));
  // "due 5/12" in an announcement of November 28 is still December 5.
  const late = [{ id: 1, title: 'Term paper', postedAt: local(2026, 11, 28, 10, 0), url: `${CANVAS}/a/1`, text: 'The term paper is due 5/12 at 5pm.' }];
  assert.equal(dueIn(['Term Paper'], 'Course info', late), local(2026, 12, 5, 17, 0));
  // November 12 and December 11 both lie in the term, so the term does not settle "11/12": the
  // reader's language does (see the next test). With none known it stays open, and no deadline is taken from it.
  assert.equal(dueIn(['Term Paper'], 'Schedule\n\nTerm paper: 11/12'), null);
  assert.deepEqual(dates('Term paper: 11/12'), [[local(2026, 11, 12), true], [local(2026, 12, 11), true]]);
  // Neither March 4 nor April 3 lies in it: not settled by the term either.
  assert.deepEqual(dates('Term paper: 3/4').map((d) => d[1]), [true, true]);
  // Early in the term Canvas may know dates only up to September 20. "12/9" is then not settled as
  // September 12: December 9 is past the dates known so far, but well within a term of four months.
  const early = { from: Date.parse(local(2026, 8, 26)), to: Date.parse(local(2026, 9, 20)) };
  assert.deepEqual(dates('Final paper: 12/9', { term: early }).map((d) => d[1]), [true, true]);
  assert.deepEqual(dates('Final paper: 12/9', { term: early, language: 'en-US' }), [[local(2026, 12, 9), false]]);
  // With no term and no language known it stays open too.
  assert.deepEqual(datesIn('Term paper: 12/4', { now, language: null }).map((d) => d.shaky), [true, true]);
});

test('when nothing in the class settles "11/12", the browser\'s language does: month first for US English', () => {
  // Four lines that both fit the term, in a class that gives no other clue. A browser set to US English:
  const us = (name, line) => dueIn([name], `Schedule\n\n${line}`, [], 'en-US');
  assert.equal(us('Essay 2', 'Essay 2 is due 11/12.'), local(2026, 11, 12));
  assert.equal(us('Essay 2', 'Essay 2 is due 11/12/2026.'), local(2026, 11, 12));
  assert.equal(us('Term Paper', 'Term paper: 11/12'), local(2026, 11, 12));
  assert.equal(us('Essay 2', 'Essay 2 is due 12/1.'), local(2026, 12, 1));
  // The same four for a browser set to British English: the day comes first.
  const uk = (name, line) => dueIn([name], `Schedule\n\n${line}`, [], 'en-GB');
  assert.equal(uk('Essay 2', 'Essay 2 is due 11/12.'), local(2026, 12, 11));
  assert.equal(uk('Essay 2', 'Essay 2 is due 11/12/2026.'), local(2026, 12, 11));
  assert.equal(uk('Term Paper', 'Term paper: 11/12'), local(2026, 12, 11));
  assert.equal(uk('Essay 2', 'Essay 2 is due 12/1.'), local(2027, 1, 12));
  // Which languages read which way: the United States and plain English month first, every other place day first.
  const read = (language) => dates('Essay 2 is due 11/12.', { language });
  for (const language of ['en-US', 'en', 'en_US', 'es-US', 'en-Latn-US']) assert.deepEqual(read(language), [[local(2026, 11, 12), false]], language);
  for (const language of ['en-GB', 'en-AU', 'en-CA', 'de', 'de-DE', 'fr-FR', 'es-419', 'zh-Hans-CN']) assert.deepEqual(read(language), [[local(2026, 12, 11), false]], language);
  for (const language of [null, '', 'C', 42]) assert.deepEqual(read(language).map((d) => d[1]), [true, true], String(language));
  // It is the last thing asked: what the class shows, the posting date and the term all come before it.
  assert.deepEqual(dates('Essay 2 is due 11/12.', { order: 'dm', language: 'en-US' }), [[local(2026, 12, 11), false]]);
  assert.deepEqual(dates('Essay 2 is due 5/12 at 5pm.', { posted: Date.parse(local(2026, 11, 28, 10, 0)), language: 'en-US' }), [[local(2026, 12, 5, 17, 0), false]]);
  assert.deepEqual(dates('Term paper: 4/12', { language: 'en-US' }), [[local(2026, 12, 4), false]]); // April 12 is not in a fall term
  assert.equal(dueIn(['Term Paper'], 'Schedule\n\nTerm paper: 12/4\n\nReading week starts 25/11.', [], 'en-US'), local(2027, 4, 12));
  // Left out, the language is the browser's own.
  const browser = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-GB' }, configurable: true });
    assert.deepEqual(datesIn('Essay 2 is due 11/12.', { term, now }).map((d) => [d.at.toISOString(), d.shaky]), [[local(2026, 12, 11), false]]);
    Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-US' }, configurable: true });
    assert.deepEqual(datesIn('Essay 2 is due 11/12.', { term, now }).map((d) => [d.at.toISOString(), d.shaky]), [[local(2026, 11, 12), false]]);
    Object.defineProperty(globalThis, 'navigator', { value: undefined, configurable: true });
    assert.deepEqual(datesIn('Essay 2 is due 11/12.', { term, now }).map((d) => d.shaky), [true, true]);
  } finally {
    if (browser) Object.defineProperty(globalThis, 'navigator', browser); else delete globalThis.navigator;
  }
});

test('a very long line of dates takes no longer to read than its length', () => {
  // 400,000 characters of "9/9 " in one sentence took five seconds; a sentence is now read up to 2,000 characters.
  let started = Date.now();
  assert.equal(datesIn('9/9 '.repeat(100000), { term, now, language: 'en-US' }).length, 500);
  assert.equal(datesIn('due Friday 9/9 at 5pm '.repeat(20000), { term, now, posted: now, language: 'en-US' }).length > 0, true);
  assert.ok(Date.now() - started < 1000, `datesIn took ${Date.now() - started} ms`);
  // The same line as a page of the class: the deadline is still found, and quickly.
  started = Date.now();
  const quiz = item(1, 'Quiz 1');
  const sources = courseSources({ base: CANVAS, pages: [{ title: 'Dates', url: `${CANVAS}/courses/7/pages/dates`, text: 'Quiz 1 is due ' + '9/9 '.repeat(100000) }] });
  assert.equal(connect(quiz, [quiz], sources, { term, now, language: 'en-US' }).due.at, local(2026, 9, 9));
  assert.ok(Date.now() - started < 2000, `connect took ${Date.now() - started} ms`);
  // Past 2,000 characters a line is read a stretch at a time, so a date far along it is not lost.
  const far = courseSources({ base: CANVAS, pages: [{ title: 'Notes', url: `${CANVAS}/courses/7/pages/notes`, text: `${'and so on '.repeat(400)}and the Field Report is due December 4` }] });
  const report = item(2, 'Field Report');
  assert.equal(connect(report, [report], far, { term, now, language: 'en-US' }).due.at, local(2026, 12, 4));
});

test('every source address handed on leads to the connected Canvas, or is left out', () => {
  const sources = courseSources({
    base: `${CANVAS}/courses/7`,
    syllabus: { text: 'Course info\n\nThe Field Report is due December 4.', url: `${CANVAS}/courses/7/assignments/syllabus` },
    announcements: [
      { id: 1, title: 'Field Report', postedAt: local(2026, 11, 20, 9, 0), html_url: 'javascript:alert(document.domain)', text: 'The Field Report is due December 4.' },
      { id: 2, title: 'Field Report again', postedAt: local(2026, 11, 21, 9, 0), url: 'https://canvas.example.edu.evil.example/a/2', text: 'The Field Report is due December 4.' },
      { id: 3, title: 'Field Report once more', postedAt: local(2026, 11, 22, 9, 0), url: '/courses/7/discussion_topics/3', text: 'The Field Report is due December 4.' },
    ],
    pages: [{ title: 'Field Report guide', url: 'https://elsewhere.example/page', text: 'The Field Report is due December 4.' }],
    modules: [{ name: 'Week 14', items: [{ type: 'ExternalUrl', title: 'Field Report template', url: 'data:text/html,hello' }] }],
    events: [{ title: 'Field Report presentations', start: local(2026, 12, 4, 9, 0), url: '//evil.example/calendar' }],
  });
  assert.deepEqual(sources.map((s) => [s.kind, s.url]), [
    ['syllabus', `${CANVAS}/courses/7/assignments/syllabus`], ['announcement', null], ['announcement', null],
    ['announcement', `${CANVAS}/courses/7/discussion_topics/3`], ['page', null], ['module', null], ['event', null]]);
  const found = connect(item(1, 'Field Report'), [item(1, 'Field Report')], sources, { term, now });
  const handed = [...found.passages.map((p) => p.url), ...found.dates.map((d) => d.url), found.due.url, ...found.due.others.map((o) => o.url)];
  assert.ok(handed.length > 6);
  for (const url of handed) assert.ok(url === null || url.startsWith(`${CANVAS}/`), String(url));
  // Without a Canvas address to compare with, where the syllabus is tells which Canvas it is; with neither, no address is handed on.
  const fromSyllabus = courseSources({ syllabus: { text: 'x', url: `${CANVAS}/s` }, announcements: [{ id: 1, title: 'A', url: 'https://evil.example/a', text: 't' }, { id: 2, title: 'B', url: `${CANVAS}/a/2`, text: 't' }] });
  assert.deepEqual(fromSyllabus.map((s) => s.url), [`${CANVAS}/s`, null, `${CANVAS}/a/2`]);
  assert.deepEqual(courseSources({ announcements: [{ id: 1, title: 'A', url: `${CANVAS}/a/1`, text: 't' }] }).map((s) => s.url), [null]);
  // The joined list of announcements is cleaned the same way when it is told the Canvas.
  const all = allAnnouncements([{ id: 1, title: 'A', url: 'javascript:alert(1)', text: 't' }], [{ id: 2, title: 'B', html_url: `${CANVAS}/a/2`, text: 't' }, { id: 3, title: 'C', html_url: 'https://evil.example/a/3', text: 't' }], `${CANVAS}/courses/7`);
  assert.deepEqual(all.map((a) => a.url), [null, `${CANVAS}/a/2`, null]);
});

test('a passage quoted from the saved syllabus never carries Easel\'s own lines', () => {
  // The syllabus as the syllabus log keeps it: its heading, then each part under a separator line.
  const logged = syllabusLogged({ code: 'HIS 110', name: 'World History' }, '2026-12-01T10:00:00.000Z', syllabusJoined({
    bodyText: 'Essay 3 is due Friday, December 4. Write 1200 words on one of the topics below.',
    pages: [{ title: 'Essay topics', text: 'Topics for Essay 3: trade routes, or the printing press.' }],
    files: [{ name: 'Syllabus.pdf', text: 'Essay 3 counts for 20% of the grade.' }] }));
  assert.match(logged, /===== Canvas syllabus page =====/);
  const sources = courseSources({ base: CANVAS, syllabus: { text: logged, url: `${CANVAS}/courses/7/assignments/syllabus` } });
  const found = connect(item(1, 'Essay 3'), [item(1, 'Essay 3')], sources, { term, now });
  assert.deepEqual(found.passages.map((p) => p.quote), [
    'Essay 3 is due Friday, December 4. Write 1200 words on one of the topics below.',
    'Topics for Essay 3: trade routes, or the printing press.',
    'Essay 3 counts for 20% of the grade.']);
  assert.equal(found.due.at, local(2026, 12, 4));
  for (const source of sources) for (const p of source.passages) assert.doesNotMatch(p.text, /=====|Syllabus as logged|HIS 110 — World History/);
  // A separator parts two texts: what stands on either side is not run together.
  assert.deepEqual(passagesOf('first part\n===== File: Notes.pdf =====\nsecond part').map((p) => p.text), ['first part', 'second part']);
  // A class the log has no text for gives no syllabus source at all.
  assert.deepEqual(courseSources({ base: CANVAS, syllabus: { text: syllabusLogged({ code: 'HIS 110', name: 'World History' }, '2026-12-01T10:00:00.000Z', ''), url: `${CANVAS}/s` } }), []);
});
