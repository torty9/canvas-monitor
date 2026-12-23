// Canvas's own total in a group that drops scores (canvasTotal() in lib/grades.js). It has to be the number Canvas
// itself gives, so what is expected here is what Canvas's published calculator gives (grade_calculator.rb), also where
// that is not what one would expect: a column worth 0 points can push the only real score out, and the group then has no grade.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { gradebook, canvasTotal, whatIf, cleanScheme, calculate } = require('../extension-only/lib/grades');

// "9/10" is 9 of 10 points, "?/10" has no score yet. The ids follow the order given.
// `exam`: a second group with an exam at 80 of 100, half of the grade where the groups are weighted.
const book = (rules, scores, { exam = false, weighted = false, backwards = false } = {}) => {
  const as = scores.map((s, n) => { const [score, points] = s.split('/').map((v) => (v === '?' ? null : Number(v)));
    return { id: n + 1, name: `Quiz ${n + 1}`, assignment_group_id: 1, points_possible: points, submission: { score, workflow_state: score == null ? 'unsubmitted' : 'graded' } }; });
  if (exam) as.push({ id: 90, name: 'Exam', assignment_group_id: 2, points_possible: 100, submission: { score: 80, workflow_state: 'graded' } });
  return gradebook({ c: { apply_assignment_group_weights: weighted }, as: backwards ? as.reverse() : as,
    groups: [{ id: 1, name: 'Quizzes', group_weight: 50, rules }, ...(exam ? [{ id: 2, name: 'Exams', group_weight: 50, rules: {} }] : [])] });
};
const total = (rules, scores, options) => canvasTotal(book(rules, scores, options));
const lowest = (n) => ({ drop_lowest: n });

test('drop rules: a 0-point column can push the only real score out, as it does in Canvas', () => {
  // Kept alone, a "Syllabus check" worth nothing costs nothing, and 9 of 10 costs a point: the check stays, and there is no grade.
  assert.equal(total(lowest(1), ['0/0', '9/10']), null);
  assert.equal(total(lowest(1), ['9/10', '0/0']), null);
  assert.equal(total(lowest(2), ['0/0', '8/10', '9/10']), null);
  assert.equal(total(lowest(5), ['9/10', '0/0', '8/10']), null);
  // Next to a group with a grade, that one is all there is.
  assert.equal(total(lowest(1), ['0/0', '7/10'], { exam: true, weighted: true }), 80);
});

test('drop rules: where two scores come out even, the one that was made first in Canvas stays', () => {
  assert.equal(total(lowest(1), ['10/10', '0/0']), 100);
  assert.equal(total(lowest(1), ['0/0', '10/10']), null);
  // The order they are listed in says nothing.
  assert.equal(total(lowest(1), ['10/10', '0/0'], { backwards: true }), 100);
  assert.equal(total(lowest(1), ['0/0', '10/10'], { backwards: true }), null);
});

test('drop rules: of several perfect scores, Canvas keeps the ones worth more points', () => {
  // It comes close to 100% from below and never quite gets there: 10 of 10 is then a little ahead of 5 of 5. With the
  // exam that is 100 of 120. In percent the group is the same either way, in points the class is not.
  assert.equal(total(lowest(2), ['5/5', '9/10', '10/10', '10/10'], { exam: true }), 83.33);
  assert.equal(total({ drop_lowest: 1, drop_highest: 1 }, ['10/10', '3/5', '16/20'], { exam: true, weighted: true }), 80);
});

test('drop rules: among more scores than are dropped, the best ratio stays', () => {
  // Kept in pairs: nothing and 9 of 10 is 90%, the two quizzes together 15 of 20 is 75%.
  assert.equal(total(lowest(1), ['0/0', '9/10', '6/10']), 90);
  // Two bonus points with 9 of 10 are 11 of 10. With 8 of 10 they would be 10, and the quizzes alone 17 of 20.
  assert.equal(total(lowest(1), ['2/0', '8/10', '9/10']), 110);
  // The highest dropped instead: nothing and 5 of 10 is the worst that can be left.
  assert.equal(total({ drop_highest: 1 }, ['0/0', '9/10', '5/10']), 50);
  // A score that may never be dropped is counted along: 4 of 10 with 9 of 10, the 0-point column gone or not.
  assert.equal(total({ drop_lowest: 1, never_drop: [2] }, ['0/0', '4/10', '9/10']), 65);
  // Of 40 of 100 and 8 of 10, dropping the big one leaves 80%.
  assert.equal(total(lowest(1), ['40/100', '8/10']), 80);
  assert.equal(total(lowest(1), ['10/10', '5/10', '7/10']), 85);
  assert.equal(total({}, ['0/0', '9/10']), 90);
});

test('drop rules: with every score that has points dropped, the plain scores decide', () => {
  assert.equal(total(lowest(1), ['3/0', '1/0']), null);
  assert.equal(total({ drop_lowest: 1, drop_highest: 1 }, ['9/0', '10/0', '2/2']), null);
  // Of the 0-point columns left, "drop the highest" keeps the best ones: 5 points on top of 80 of 100, or 4 and 5.
  assert.equal(total({ drop_lowest: 1, drop_highest: 1 }, ['0/0', '5/0', '100/100'], { exam: true }), 85);
  assert.equal(total({ drop_lowest: 1, drop_highest: 1 }, ['3/0', '5/0', '4/0', '100/100'], { exam: true }), 89);
});

test('drop rules: "Try a score" gives the number Canvas will give', () => {
  const tried = (first, score) => whatIf(null, book(lowest(1), ['0/0', first, '?/10'], { exam: true, weighted: true }), 3, score, 80).canvas;
  // Exams 80, quizzes with the lowest dropped: the check goes only once there is a second quiz.
  assert.deepEqual(tried('7/10', 9), { now: 80, then: 85, low: 75, high: 90, exact: true, shown: true });
  assert.equal(tried('7/10', 6).then, 75);
  for (const score of [6, 9, 10]) assert.equal(tried('10/10', score).then, 90, `${score} of 10`);
  // Nothing is graded yet as far as Canvas goes, and a zero is dropped.
  assert.deepEqual(whatIf(null, book(lowest(1), ['0/0', '9/10', '?/10']), 3, 10, null).canvas, { now: null, then: 100, low: 90, high: 100, exact: true, shown: false });
});

test('drop rules: by the syllabus, the best that can be left still counts', () => {
  // The bonus is never dropped: 10 of 10 and 5 points are 150%, 3 of 5 and 5 points are 160%.
  const scores = book({}, ['10/10', '3/5', '5/10', '5/0']);
  const scheme = cleanScheme({ found: true, categories: [{ name: 'Quizzes', weight: 100, groups: ['Quizzes'], dropLowest: 2 }] }, scores);
  assert.equal(calculate(scheme, scores).percent, 160);
});
