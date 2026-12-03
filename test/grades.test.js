const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Grades, gradebook, cleanScheme, calculate, outlook, schemePrompt, canvasTotal, whatIf } = require('../extension-only/lib/grades');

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
    { id: 7, name: 'Quiz 3', assignment_group_id: 2, points_possible: 10, submission: { score: 9, workflow_state: 'pending_review' } },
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

test('the gradebook keeps published work and counts a score once it is in, as Canvas does', () => {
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
  // Exam 2 is not graded, Quiz 3 is handed in and waits for review; the excused quiz and the 0-point reminder are not work to come.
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
  assert.equal(grades.view(1, entry, '').state, 'no-syllabus');
  assert.equal(grades.view(1, entry, 'A short one: exams 60%, quizzes 30%, paper 10%.').state, 'none'); // read like any other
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

// ----- What one score would do to the grade -----

// A class whose Canvas weights are set: homework 40% with the lowest dropped, exams 60%.
const weighted = (rules = { drop_lowest: 1 }) => ({
  c: { id: 2, course_code: 'HIS 101', apply_assignment_group_weights: true },
  groups: [{ id: 1, name: 'Homework', group_weight: 40, rules }, { id: 2, name: 'Exams', group_weight: 60 }],
  as: [
    { id: 1, name: 'HW 1', assignment_group_id: 1, points_possible: 10, submission: graded(10) },
    { id: 2, name: 'HW 2', assignment_group_id: 1, points_possible: 10, submission: graded(5) },
    { id: 3, name: 'HW 3', assignment_group_id: 1, points_possible: 10, submission: { score: null, workflow_state: 'unsubmitted' } },
    { id: 4, name: 'Exam 1', assignment_group_id: 2, points_possible: 100, submission: graded(80) },
    { id: 5, name: 'Exam 2', assignment_group_id: 2, points_possible: 100, submission: {} },
    { id: 6, name: 'Practice', assignment_group_id: 1, points_possible: 10, omit_from_final_grade: true, submission: {} },
  ],
});
const oneGroup = (as, rules) => gradebook({ c: { id: 3 }, groups: [{ id: 1, name: 'All', group_weight: 0, rules }],
  as: as.map(([score, points], n) => ({ id: n + 1, name: `Item ${n + 1}`, assignment_group_id: 1, points_possible: points, submission: score == null ? {} : graded(score) })) });

test('the grade the way Canvas totals it: its weights and drop rules, over what is graded', () => {
  // Homework: the 5 is dropped, leaving 10/10. Exams 80/100. 40 * 1 + 60 * 0.8 = 88.
  assert.equal(canvasTotal(gradebook(weighted())), 88);
  // A score that may never be dropped stays: 15/20, so 40 * 0.75 + 48 = 78.
  assert.equal(canvasTotal(gradebook(weighted({ drop_lowest: 1, never_drop: [2] }))), 78);
  // The highest dropped instead: 5/10, so 20 + 48 = 68.
  assert.equal(canvasTotal(gradebook(weighted({ drop_highest: 1 }))), 68);
  // A group with nothing graded is left out and the rest stands for the whole grade.
  const early = weighted();
  early.as[3].submission = {};
  assert.equal(canvasTotal(gradebook(early)), 100);
  // No weights: points earned over points possible, and a 0-point column with a score is a bonus.
  assert.equal(canvasTotal(oneGroup([[9, 10], [2, 0], [null, 50]])), 110);
  // Dropping is by what leaves the best total, not by the lowest percentage: the 50/100 goes, not the 0/1.
  assert.equal(canvasTotal(oneGroup([[0, 1], [50, 100], [100, 100]], { drop_lowest: 1 })), 99.01);
  assert.equal(canvasTotal(oneGroup([[null, 10]])), null);
  // Weights turned on and never filled in: Canvas has no grade to show.
  assert.equal(canvasTotal(gradebook({ ...weighted(), groups: weighted().groups.map((g) => ({ ...g, group_weight: 0 })) })), null);
});

test('what a score on one piece of work would do to the grade', () => {
  const book = gradebook(weighted());
  // HW 3 at 7: 10, 5 and 7 with the 5 dropped is 17/20, so 34 + 48 = 82. A zero would be the one dropped: 15/20, so 30 + 48 = 78.
  const open = whatIf(null, book, 3, 7, 88);
  assert.deepEqual(open, { name: 'HW 3', points: 10, score: null, graded: false, counts: true,
    canvas: { now: 88, then: 82, low: 78, high: 88, exact: true, shown: true }, calculated: null });
  // Graded work: the number takes the place of the real score.
  const redo = whatIf(null, book, 4, 90, 88);
  assert.deepEqual([redo.score, redo.graded, redo.canvas.then, redo.canvas.low, redo.canvas.high], [80, true, 94, 40, 100]);
  // No score given: only where the grade is and how far this can move it. Exams at 80/200 is 40 + 24, at 180/200 it is 40 + 54.
  assert.deepEqual(whatIf(null, book, 5, null, 88).canvas, { now: 88, then: null, low: 64, high: 94, exact: true, shown: true });
  // Canvas shows another number than its scores add up to: its number is moved by the change, as an estimate.
  assert.deepEqual(whatIf(null, book, 3, 7, 90).canvas, { now: 90, then: 84, low: 80, high: 90, exact: false, shown: true });
  // Canvas shows no grade: the scores are added up the way it would.
  assert.deepEqual(whatIf(null, book, 3, 7, null).canvas, { now: 88, then: 82, low: 78, high: 88, exact: true, shown: false });
  // Work Canvas leaves out of the grade moves nothing; work that is not a column is not answered.
  assert.equal(whatIf(null, book, 6, 3, 88).counts, false);
  assert.equal(whatIf(null, book, 999, 3, 88), null);

  // With the syllabus's scheme (no drop, half and half), Easel's own calculation is worked out next to it.
  const scheme = cleanScheme({ found: true, basis: 'percent', categories: [{ name: 'Homework', weight: 50, groups: ['Homework'] }, { name: 'Exams', weight: 50, groups: ['Exams'] }],
    scale: [{ letter: 'B', min: 80 }, { letter: 'C', min: 70 }] }, book);
  // Now: 15/20 and 80/100 -> 77.5. Exam 2 at 100: 180/200 -> 37.5 + 45 = 82.5. At 0: 80/200 -> 57.5.
  assert.deepEqual(whatIf(scheme, book, 5, 100, 88).calculated, { now: 77.5, then: 82.5, low: 57.5, high: 82.5, letterNow: 'C', letterThen: 'B' });
  // The practice column is in the homework group, so the syllabus's scheme leaves it out as Canvas does.
  assert.equal(whatIf(scheme, book, 6, 3, 88).counts, false);
});

test('a class answers "what if" from Canvas alone until its syllabus has been read', async () => {
  const entry2 = weighted();
  const grades = new Grades({ file: 'x', load: () => null, save: () => {}, model: 'sonnet',
    ask: async () => ({ found: true, basis: 'percent', categories: [{ name: 'Homework', weight: 50, groups: ['Homework'] }, { name: 'Exams', weight: 50, groups: ['Exams'] }] }) });
  const syllabus = 'Homework is half of the grade and the two exams are the other half. '.repeat(10);
  assert.deepEqual([grades.whatIf(2, entry2, syllabus, undefined, 5, 100, 88).canvas.then, grades.whatIf(2, entry2, syllabus, undefined, 5, 100, 88).calculated], [94, null]);
  await grades.read(2, 'HIS 101', entry2, syllabus);
  assert.equal(grades.whatIf(2, entry2, syllabus, undefined, 5, 100, 88).calculated.then, 82.5);
  assert.equal(grades.whatIf(2, null, syllabus, undefined, 5, 100, 88), null);
});
