const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildItems } = require('../extension-only/lib/classify');

const base = 'https://canvas.example.edu';
const course = (extra = {}) => ({ id: 10, name: 'Intro Biology', course_code: 'BIO 101', ...extra });
const build = (as, { groups = [], c = course(), extras } = {}) => buildItems([{ c, groups, as }], base, extras);
const byName = (data) => Object.fromEntries(data.items.map((i) => [i.name, i]));

test('decides what counts toward the grade, and says why when it does not', () => {
  const groups = [{ id: 1, name: 'Homework', group_weight: 40 }, { id: 2, name: 'Practice', group_weight: 0 }, { id: 3, name: 'Bonus work', group_weight: 60 }];
  const items = byName(build([
    { id: 1, name: 'Essay', points_possible: 20, assignment_group_id: 1 },
    { id: 2, name: 'Extra credit: museum visit', points_possible: 0, assignment_group_id: 1 },
    { id: 3, name: 'Anything in the bonus group', points_possible: 5, assignment_group_id: 3 },
    { id: 4, name: 'Survey', points_possible: 5, grading_type: 'not_graded', assignment_group_id: 1 },
    { id: 5, name: 'Dropped column', points_possible: 5, omit_from_final_grade: true, assignment_group_id: 1 },
    { id: 6, name: 'Zero points', points_possible: 0, assignment_group_id: 1 },
    { id: 7, name: 'Practice set', points_possible: 5, assignment_group_id: 2 },
    { id: 8, name: 'Draft, not published', points_possible: 5, published: false, assignment_group_id: 1 },
  ], { groups, c: course({ apply_assignment_group_weights: true }) }));

  assert.equal(items.Essay.kind, 'graded');
  assert.equal(items.Essay.groupWeight, 40);
  assert.equal(items['Extra credit: museum visit'].kind, 'extra');
  assert.equal(items['Anything in the bonus group'].kind, 'extra');
  assert.match(items.Survey.why, /not graded/);
  assert.match(items['Dropped column'].why, /final grade/);
  assert.match(items['Zero points'].why, /0 points/);
  assert.match(items['Practice set'].why, /0% of the grade/);
  assert.equal(items['Draft, not published'], undefined);
});

test('a 0% group only hides work when the class actually uses weights', () => {
  const groups = [{ id: 2, name: 'Practice', group_weight: 0 }];
  const data = build([{ id: 7, name: 'Practice set', points_possible: 5, assignment_group_id: 2 }], { groups });
  assert.equal(data.items[0].kind, 'graded');
  assert.equal(data.items[0].groupWeight, null);
  assert.equal(data.courses[0].weighted, false);
});

test('reads the submission status the way Canvas reports it', () => {
  const a = (name, submission) => ({ id: name.length, name, points_possible: 10, submission });
  const items = byName(build([
    a('excused', { excused: true }),
    a('handed in', { submitted_at: '2026-01-01T00:00:00Z' }),
    a('awaiting review', { workflow_state: 'pending_review' }),
    a('graded on paper', { workflow_state: 'graded', score: 8 }),
    a('graded as missing', { workflow_state: 'graded', score: 0, missing: true }),
    a('nothing yet', {}),
  ]));
  assert.equal(items.excused.status, 'excused');
  assert.equal(items['handed in'].status, 'submitted');
  assert.equal(items['awaiting review'].status, 'submitted');
  assert.equal(items['graded on paper'].status, 'graded');
  assert.equal(items['graded on paper'].score, 8);
  assert.equal(items['graded as missing'].status, 'todo');
  assert.equal(items['nothing yet'].status, 'todo');
});

test('a dated 0-point placeholder lends its date to the one assignment it names', () => {
  const items = byName(build([
    { id: 1, name: 'Problem Set 11: Genetics', points_possible: 20 },
    { id: 2, name: 'Problem Set 11 due', points_possible: 0, due_at: '2026-12-10T05:59:00Z' },
    { id: 3, name: 'Problem Set 1: Cells', points_possible: 20 },
    // Two candidates: do not guess.
    { id: 4, name: 'Lab 3 part A', points_possible: 5 },
    { id: 5, name: 'Lab 3 part B', points_possible: 5 },
    { id: 6, name: 'Lab 3 due', points_possible: 0, due_at: '2026-12-11T05:59:00Z' },
  ]));
  assert.equal(items['Problem Set 11: Genetics'].due, '2026-12-10T05:59:00Z');
  assert.equal(items['Problem Set 11: Genetics'].dueFrom, 'Problem Set 11 due');
  assert.equal(items['Problem Set 11 due'].reminderFor, 'Problem Set 11: Genetics');
  assert.equal(items['Problem Set 1: Cells'].due, null);
  assert.equal(items['Lab 3 part A'].due, null);
  assert.equal(items['Lab 3 due'].reminderFor, null);
});

test('a discussion with checkpoints is due at its next unfinished step', () => {
  const checkpoints = [
    { tag: 'reply_to_entry', due_at: '2026-12-12T05:59:00Z', points_possible: 5 },
    { tag: 'reply_to_topic', due_at: '2026-12-09T05:59:00Z', points_possible: 10 },
  ];
  const open = build([{ id: 1, name: 'Discussion', points_possible: 15, checkpoints,
    submission: { subs: [{ tag: 'reply_to_topic', submitted_at: '2026-12-08T00:00:00Z' }] } }]).items[0];
  assert.deepEqual(open.steps.map((s) => [s.label, s.done]), [['First post', true], ['Replies', false]]);
  assert.equal(open.due, '2026-12-12T05:59:00Z');
  assert.equal(open.status, 'todo');

  const finished = build([{ id: 1, name: 'Discussion', points_possible: 15, checkpoints,
    submission: { subs: [{ tag: 'reply_to_topic', submitted_at: 'x' }, { tag: 'reply_to_entry', workflow_state: 'graded', score: 5 }] } }]).items[0];
  assert.equal(finished.status, 'submitted');

  // The first post is graded and the replies are still due: still to do, though Canvas calls the whole thing graded.
  const halfGraded = build([{ id: 1, name: 'Discussion', points_possible: 15, checkpoints,
    submission: { workflow_state: 'graded', score: 9, subs: [{ tag: 'reply_to_topic', submitted_at: '2026-12-08T00:00:00Z', workflow_state: 'graded', score: 9 }] } }]).items[0];
  assert.equal(halfGraded.status, 'todo');
  assert.equal(halfGraded.due, '2026-12-12T05:59:00Z');
});

test('links only ever point at the Canvas host', () => {
  const items = byName(build([
    { id: 1, name: 'on host', points_possible: 1, html_url: `${base}/courses/10/assignments/1?x=1` },
    { id: 2, name: 'relative', points_possible: 1, html_url: '/courses/10/assignments/2' },
    { id: 3, name: 'elsewhere', points_possible: 1, html_url: 'https://evil.example/phish' },
    { id: 4, name: 'lookalike', points_possible: 1, html_url: `${base}.evil.example/x` },
    { id: 5, name: 'protocol-relative', points_possible: 1, html_url: '//evil.example/x' },
    { id: 6, name: 'script', points_possible: 1, html_url: 'javascript:alert(1)' },
  ]));
  assert.equal(items['on host'].url, `${base}/courses/10/assignments/1?x=1`);
  assert.equal(items.relative.url, `${base}/courses/10/assignments/2`);
  for (const [name, id] of [['elsewhere', 3], ['lookalike', 4], ['protocol-relative', 5], ['script', 6]]) {
    assert.equal(items[name].url, `${base}/courses/10/assignments/${id}`, name);
  }
});

test('says whether there is anything to hand in online', () => {
  const items = byName(build([
    { id: 1, name: 'paper exam', points_possible: 100, submission_types: ['on_paper'] },
    { id: 2, name: 'quiz', points_possible: 10, submission_types: ['online_quiz'] },
    { id: 3, name: 'no types', points_possible: 10 },
  ]));
  assert.equal(items['paper exam'].inPerson, true);
  assert.equal(items.quiz.inPerson, false);
  assert.equal(items.quiz.isQuiz, true);
  assert.equal(items['no types'].inPerson, true);
});

test('shows how the grade is built, including categories with nothing posted', () => {
  const groups = [
    { id: 1, name: 'Homework', group_weight: 40, rules: { drop_lowest: 2 } },
    { id: 2, name: 'Final', group_weight: 60 },
    { id: 3, name: 'Unused', group_weight: 0 },
  ];
  const c = build([{ id: 1, name: 'HW 1', points_possible: 10, assignment_group_id: 1 }],
    { groups, c: course({ apply_assignment_group_weights: true, score: 88.2, grade: 'B+', term: { name: 'Fall 2026' } }) }).courses[0];
  assert.deepEqual(c.groups, [
    { name: 'Homework', weight: 40, count: 1, dropLowest: 2, dropHighest: 0 },
    { name: 'Final', weight: 60, count: 0, dropLowest: 0, dropHighest: 0 },
  ]);
  assert.deepEqual([c.code, c.score, c.grade, c.term, c.url], ['BIO 101', 88.2, 'B+', 'Fall 2026', `${base}/courses/10`]);
});

test('announcements keep the lines that mention a deadline, newest first, known classes only', () => {
  const { announcements } = build([], { extras: { announcements: [
    { id: 1, context_code: 'course_10', title: 'Welcome', posted_at: '2026-11-01T00:00:00Z', text: 'Glad you are here. Office hours are in room 4.' },
    { id: 2, context_code: 'course_10', title: 'Exam moved', posted_at: '2026-11-20T00:00:00Z', text: 'Heads up.\nThe midterm is now due Friday at 5 pm.' },
    { id: 3, context_code: 'course_999', title: 'Other class', posted_at: '2026-11-25T00:00:00Z', text: 'Quiz due Monday.' },
  ] } });
  assert.deepEqual(announcements.map((a) => a.id), [2, 1]);
  assert.deepEqual(announcements[0].mentions, ['The midterm is now due Friday at 5 pm.']);
  assert.deepEqual(announcements[1].mentions, []);
  assert.equal(announcements[1].url, `${base}/courses/10/announcements`);
});

test('calendar events are listed once and exam-like ones are flagged', () => {
  const { events } = build([], { extras: { events: [
    { id: 1, context_code: 'course_10', title: 'Midterm exam', start_at: '2026-12-05T15:00:00Z' },
    { id: 2, context_code: 'course_10', title: 'Midterm exam', start_at: '2026-12-05T15:00:00Z' }, // same event, another section
    { id: 3, context_code: 'course_10', title: 'Guest lecture', start_at: '2026-12-06T15:00:00Z', all_day: true },
    { id: 4, context_code: 'course_10', title: 'No start time' },
    { id: 5, context_code: 'user_7', title: 'Personal', start_at: '2026-12-06T15:00:00Z' },
  ] } });
  assert.deepEqual(events.map((e) => [e.id, e.key, e.allDay]), [[1, true, false], [3, false, true]]);
});
