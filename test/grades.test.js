const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Grades, gradebook, cleanScheme, calculate, outlook, schemePrompt } = require('../lib/grades');

const graded = (score) => ({ score, workflow_state: 'graded' });
// A class whose Canvas weights were never set: everything sits at 0%.
const entry = {
  c: { id: 1, course_code: 'ECO 101', apply_assignment_group_weights: true },
  groups: [{ id: 1, name: 'Assignments', group_weight: 0 }, { id: 2, name: 'Quizzes', group_weight: 0, rules: { drop_lowest: 1 } }, { id: 3, name: 'Bonus', group_weight: 0 }],
  as: [
    { id: 1, name: 'Exam 1', assignment_group_id: 1, points_possible: 200, submission: graded(180) },
    { id: 2, name: 'Exam 2', assignment_group_id: 1, points_possible: 200, submission: { score: null, workflow_state: 'unsubmitted' } },
    { id: 3, name: 'Quiz points', assignment_group_id: 1, points_possible: 100, submission: graded(110) },
    { id: 4, name: 'Course total', assignment_group_id: 1, points_possible: 600, submission: {} },
    { id: 5, name: 'Quiz 1', assignment_group_id: 2, points_possible: 10, submission: graded(10) },
    { id: 6, name: 'Quiz 2', assignment_group_id: 2, points_possible: 10, submission: graded(4) },
    { id: 7, name: 'Quiz 3', assignment_group_id: 2, points_possible: 10, submission: { score: 9, workflow_state: 'submitted' } },
    { id: 8, name: 'Quiz 4', assignment_group_id: 2, points_possible: 10, submission: { score: 0, workflow_state: 'graded', excused: true } },
    { id: 9, name: 'Quiz due', assignment_group_id: 2, points_possible: 0, submission: {} },
    { id: 10, name: 'Survey', assignment_group_id: 3, points_possible: 0, submission: graded(2) },
    { id: 11, name: 'Hidden', assignment_group_id: 2, points_possible: 10, published: false, submission: graded(0) },
    null,
  ],
};
const book = gradebook(entry);
const answer = {
  found: true, basis: 'percent',
  categories: [
    { name: 'Exams', weight: 60, items: ['exam 1', 'Exam 2', 'Not a column'] },
    { name: 'Quizzes', weight: 30, groups: ['Quizzes'], dropLowest: 1 },
    { name: 'Paper', weight: 10 },
    { name: 'Survey bonus', weight: 1, extra: true, groups: ['Bonus', 'Nowhere'] },
    { name: '', weight: 5 }, { name: 'Worth nothing', weight: 0 },
  ],
  scale: [{ letter: 'B', min: 80 }, { letter: 'A', min: 90 }, { letter: 'Z', min: 400 }],
  notes: ['The final can replace the lowest exam.', '', 3],
};

test('the gradebook keeps published work and counts a score only once it is graded', () => {
  assert.deepEqual([book.items.length, book.items.filter((i) => i.graded).map((i) => i.name)], [10, ['Exam 1', 'Quiz points', 'Quiz 1', 'Quiz 2', 'Survey']]);
  const prompt = schemePrompt('ECO 101', 'Exams are 60%.', book);
  assert.match(prompt, /Group "Quizzes" \(Canvas weight 0%, Canvas drops the lowest 1\):\n- "Quiz 1": 10 points/);
  assert.ok(!prompt.includes('180'), 'scores are not sent: the scheme does not depend on them');
});

test('a scheme is bounded and only keeps names that exist in the gradebook', () => {
  const scheme = cleanScheme(answer, book);
  assert.deepEqual(scheme.categories.map((c) => [c.name, c.weight, c.items, c.groups]),
    [['Exams', 60, ['Exam 1', 'Exam 2'], []], ['Quizzes', 30, [], ['Quizzes']], ['Paper', 10, [], []], ['Survey bonus', 1, [], ['Bonus']]]);
  assert.deepEqual([scheme.scale, scheme.notes], [[{ letter: 'A', min: 90 }, { letter: 'B', min: 80 }], ['The final can replace the lowest exam.', '3']]);
  for (const nothing of [null, { found: false }, { found: true, categories: [] }, { found: true, categories: [{ name: 'Bonus', extra: true }] }]) assert.deepEqual(cleanScheme(nothing, book), { found: false });
});

test('the grade so far: weighted by the syllabus, over what has been graded, with every step shown', () => {
  const result = calculate(cleanScheme(answer, book), book);
  // Exams 180/200 = 90%. Quizzes: the 4/10 is dropped, leaving 10/10. The paper is not in Canvas. (60*0.9 + 30*1) / 90 = 93.33.
  assert.deepEqual([result.percent, result.letter, result.gradedWeight, result.totalWeight], [93.33, 'A', 90, 100]);
  assert.deepEqual(result.categories.map((c) => [c.name, c.state, c.graded, c.dropped, c.earned, c.possible, c.percent]), [
    ['Exams', 'graded', 1, 0, 180, 200, 90], ['Quizzes', 'graded', 2, 1, 10, 10, 100], ['Paper', 'missing', 0, 0, 0, 0, null],
    // Two bonus points on a 0-point column: with a grade built from percentages there is no telling what they are worth.
    ['Survey bonus', 'unclear', 1, 0, 2, 0, null]]);
});

test('a points scheme: scores over the cap do not count, and bonus points add to the course total', () => {
  const scheme = cleanScheme({ found: true, basis: 'points', categories: [
    { name: 'Exam 1', weight: 200, items: ['Exam 1'] }, { name: 'Exam 2', weight: 200, items: ['Exam 2'] },
    { name: 'Quizzes', weight: 100, items: ['Quiz points'], groups: ['Assignments'], cap: 105 }, { name: 'Bonus', weight: 0, extra: true, groups: ['Bonus'] }] }, book);
  const result = calculate(scheme, book);
  // 180 + 105 of 300 graded so far = 95%, plus 2 bonus points of the course's 500 = 0.4. The exams stay with the categories that name them, although Quizzes claims their whole group.
  assert.deepEqual([result.percent, result.letter, result.gradedWeight, result.totalWeight], [95.4, null, 300, 500]);
  assert.deepEqual(result.categories.map((c) => [c.state, c.earned, c.possible, c.adds]), [['graded', 180, 200, null], ['waiting', 0, 0, null], ['graded', 105, 100, null], ['graded', 2, 0, 0.4]]);
  assert.equal(calculate({ found: false }, book), null);
});

test('what is left, and where the grade ends for each score on it', () => {
  const scheme = cleanScheme(answer, book);
  const ahead = outlook(scheme, book);
  // Exam 2 is not graded, Quiz 3 is handed in but not graded; the excused quiz and the 0-point reminder are not work to come.
  assert.deepEqual(ahead.remaining, [{ id: 2, name: 'Exam 2', category: 'Exams', points: 200 }, { id: 7, name: 'Quiz 3', category: 'Quizzes', points: 10 }]);
  assert.deepEqual(ahead.unposted, [{ name: 'Paper', weight: 10 }]);
  assert.equal(ahead.curve.length, 101);
  // Zeros on all of it: exams 180/400 = 45%, quizzes drop the 0 and keep 10 + 4 of 20 = 70%, the paper 0. 60*.45 + 30*.7 = 48.
  // Full marks: exams 380/400 = 95%, quizzes drop the 4 and keep 20/20, the paper 100%. 57 + 30 + 10 = 97.
  assert.deepEqual([ahead.curve[0], ahead.curve[100]], [48, 97]);
  assert.ok(ahead.curve.every((v, n) => n === 0 || v >= ahead.curve[n - 1]), 'a better score never lowers the grade');
  // With nothing left the question does not arise.
  const done = structuredClone(entry);
  done.as[1].submission = graded(190);
  done.as[6].submission = graded(9);
  assert.deepEqual(outlook(cleanScheme({ ...answer, categories: answer.categories.slice(0, 2) }, gradebook(done)), gradebook(done)), { remaining: [], unposted: [], curve: [] });
  assert.equal(outlook({ found: false }, book), null);
});

test('a syllabus is read once, and again only when it or the gradebook has changed', async () => {
  const saved = [];
  let asked = 0;
  const grades = new Grades({ file: 'x', load: () => null, save: (file, value) => saved.push(JSON.parse(JSON.stringify(value))), model: 'sonnet',
    ask: async (prompt, options) => { asked++; assert.deepEqual([options.model, options.think, /read course syllabi/.test(options.system)], ['sonnet', true, true]); return answer; } });
  const syllabus = 'Exams are 60% of the grade, quizzes 30% and the paper 10%. '.repeat(10);
  assert.equal(grades.view(1, entry, 'too short').state, 'no-syllabus');
  assert.equal(grades.view(1, entry, syllabus).state, 'none');
  const [first, second] = await Promise.all([grades.read(1, 'ECO 101', entry, syllabus), grades.read(1, 'ECO 101', entry, syllabus)]);
  assert.deepEqual([first.state, first.percent, second.percent, asked, saved.length], ['ready', 93.33, 93.33, 1, 1]);
  await grades.read(1, 'ECO 101', entry, syllabus);
  assert.equal(asked, 1);

  // A new score, or a new quiz in a group a category takes whole, needs no second reading.
  const later = structuredClone(entry);
  later.as[1].submission = graded(200);
  later.as.push({ id: 12, name: 'Quiz 5', assignment_group_id: 2, points_possible: 10, submission: graded(10) });
  assert.deepEqual([grades.view(1, later, syllabus).state, grades.view(1, later, syllabus).percent], ['ready', 96.67]);
  // A new column nobody takes does, and so does a changed syllabus. The old calculation stays up meanwhile.
  later.as.push({ id: 13, name: 'Paper draft', assignment_group_id: 1, points_possible: 50, submission: {} });
  assert.deepEqual([grades.view(1, later, syllabus).state, grades.view(1, later, syllabus).percent], ['stale', 96.67]);
  assert.equal(grades.view(1, entry, syllabus + ' Updated.').state, 'stale');
  assert.equal((await grades.read(1, 'ECO 101', later, syllabus)).state, 'ready');
  assert.equal(asked, 2);
});

test('a syllabus logged again on another day is still the same syllabus', async () => {
  let asked = 0;
  const saved = [];
  const kept = {};
  const options = { file: 'x', load: () => structuredClone(kept.value || null), save: (file, value) => { kept.value = structuredClone(value); saved.push(value); }, model: 'sonnet',
    ask: async () => { asked++; return answer; } };
  const grades = new Grades(options);
  // The log is re-checked daily and its text starts with the day of the check; the content is the same.
  const logged = (day) => `ECO 101 — Economics\nSyllabus as logged 2026-12-0${day}T09:00:00.000Z\n\n${'Exams are 60% of the grade, quizzes 30% and the paper 10%. '.repeat(10)}\n`;
  const first = await grades.read(1, 'ECO 101', entry, logged(1), 'content-hash-1');
  assert.deepEqual([first.state, asked], ['ready', 1]);
  assert.equal(grades.view(1, entry, logged(2), 'content-hash-1').state, 'ready');
  await grades.read(1, 'ECO 101', entry, logged(3), 'content-hash-1');
  assert.equal(asked, 1, 'not read again because a day has passed');
  // A syllabus whose content changed is read again, as before.
  assert.equal(grades.view(1, entry, logged(3), 'content-hash-2').state, 'stale');
  await grades.read(1, 'ECO 101', entry, logged(3), 'content-hash-2');
  assert.equal(asked, 2);

  // A scheme read before versions were used (it hashed the dated text) is kept as long as that text
  // is the one on file, and is from then on tied to the content, so the next day does not undo it.
  const old = new Grades(options);
  await old.read(2, 'ECO 102', entry, logged(1));
  assert.equal(asked, 3);
  const writes = saved.length;
  const next = new Grades(options);
  assert.equal(next.view(2, entry, logged(1), 'content-hash-9').state, 'ready');
  assert.equal(saved.length, writes + 1, 'kept under the syllabus version from here on');
  assert.equal(next.view(2, entry, logged(2), 'content-hash-9').state, 'ready');
  assert.equal(new Grades(options).view(2, entry, logged(5), 'content-hash-9').state, 'ready');
  // Without a version the text itself decides, as it always did.
  assert.equal(new Grades(options).view(2, entry, logged(5)).state, 'stale');
});
