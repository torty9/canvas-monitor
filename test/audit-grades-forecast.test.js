// What it still takes (outlook() in lib/grades.js) and the small print under it. Every gradebook here is worked by hand
// first: the sum is in the comment, and the test holds the code to it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Grades, gradebook, cleanScheme, calculate, outlook } = require('../extension-only/lib/grades');
const { opened, course, iso, DAY } = require('./support/dashboard-page');

const NOW = Date.parse('2026-12-01T15:00:00Z');
const at = (days) => new Date(NOW + days * 864e5).toISOString();
const group = (id, name) => ({ id, name, group_weight: 0, rules: {} });
// One gradebook column, handed in online. score null: nothing graded. `more` goes on the column, more.sub on the submission.
const column = (id, name, groupId, points, score, { sub, ...more } = {}) => ({ id, name, assignment_group_id: groupId, points_possible: points, submission_types: ['online_upload'],
  submission: score == null ? { workflow_state: 'unsubmitted', ...sub } : { score, workflow_state: 'graded', submitted_at: at(-30), ...sub }, ...more });
const shut = { due_at: at(-24), lock_at: at(-24) };
const book = (groups, as) => gradebook({ c: {}, groups, as });
const scheme = (of, categories, basis = 'percent') => cleanScheme({ found: true, basis, categories: categories.map((c) => ({ groups: [c.name], ...c })), scale: [{ letter: 'A', min: 90 }] }, of);
const names = (rows) => (rows || []).map((r) => r.name);
// The final grade with `percent` on everything left.
const ends = (o, percent) => Math.round(o.curve[percent] * 100) / 100; // as the card shows it
const HW = group(1, 'Homework');
const EXAMS = group(2, 'Exams');

// ----- Work that has closed -----

test('forecast: homework that closed without being handed in is a zero, and is named', () => {
  // Homework 40%: 10 of 10, Homework 7 (10 points) shut, Homework 8 (10 points) open. Exams 60%: 80 of 100, the final (100 points) open.
  // With x on the rest: 40 * (10 + 0 + 10x) / 30 + 60 * (80 + 100x) / 200 = 37.33 + 43.33x. Full marks end at 80.67.
  // Counted as still to come, Homework 7 would lift that to 94, and 80 would look like an average of 75.3.
  const b = book([HW, EXAMS], [column(1, 'Homework 1', 1, 10, 10), column(7, 'Homework 7', 1, 10, null, shut), column(8, 'Homework 8', 1, 10, null, { lock_at: at(4) }),
    column(20, 'Exam 1', 2, 100, 80), column(21, 'Final exam', 2, 100, null)]);
  const o = outlook(scheme(b, [{ name: 'Homework', weight: 40 }, { name: 'Exams', weight: 60 }]), b, NOW);
  assert.deepEqual(o.closed, [{ id: 7, name: 'Homework 7' }]);
  assert.deepEqual(names(o.remaining), ['Homework 8', 'Final exam']);
  assert.deepEqual([ends(o, 0), ends(o, 50), ends(o, 100)], [37.33, 59, 80.67]);
  assert.ok(ends(o, 98) < 80 && ends(o, 99) >= 80);
  // The grade so far is Canvas's way of counting: no zero until a teacher enters one. (100% and 80%: 40 + 48.)
  assert.equal(calculate(scheme(b, [{ name: 'Homework', weight: 40 }, { name: 'Exams', weight: 60 }]), b).percent, 88);
});

test('forecast: with the lowest homework dropped, a closed one costs nothing', () => {
  // One of three is dropped: 10 of 10, a zero, and x. The zero goes, and (10 + 10x) / 20 is left: 50 to 100.
  const b = book([HW], [column(1, 'Homework 1', 1, 10, 10), column(7, 'Homework 7', 1, 10, null, shut), column(8, 'Homework 8', 1, 10, null)]);
  const o = outlook(scheme(b, [{ name: 'Homework', weight: 100, dropLowest: 1 }]), b, NOW);
  assert.deepEqual([ends(o, 0), ends(o, 60), ends(o, 100)], [50, 80, 100]);
  assert.deepEqual(names(o.closed), ['Homework 7']);
});

test('forecast: in a class counted in points, a closed lab takes its points out of reach', () => {
  // Labs 40 points: 18 of 20, and Lab 2 (20 points) shut: 18 of 40, so 18 of the 40. The final is worth 60: 18 + 60x of 100.
  const b = book([group(1, 'Labs'), group(2, 'Final')], [column(1, 'Lab 1', 1, 20, 18), column(2, 'Lab 2', 1, 20, null, shut), column(3, 'Final exam', 2, 60, null)]);
  const o = outlook(scheme(b, [{ name: 'Labs', weight: 40 }, { name: 'Final', weight: 60 }], 'points'), b, NOW);
  assert.deepEqual([ends(o, 0), ends(o, 50), ends(o, 100)], [18, 48, 78]);
});

test('forecast: with nothing left but closed work there is no forecast, and nothing to need', () => {
  const b = book([HW], [column(1, 'Homework 1', 1, 10, 8), column(7, 'Homework 7', 1, 10, null, shut)]);
  assert.deepEqual(outlook(scheme(b, [{ name: 'Homework', weight: 100 }]), b, NOW), { remaining: [], unposted: [], closed: [{ id: 7, name: 'Homework 7' }], curve: [] });
});

test('forecast: only work Canvas knows was not handed in, and takes no more, is a zero', () => {
  const said = (more, points = 10) => {
    const b = book([HW], [column(1, 'Homework 1', 1, 10, 10), column(7, 'Homework 7', 1, points, null, more), column(8, 'Homework 8', 1, 10, null)]);
    const o = outlook(scheme(b, [{ name: 'Homework', weight: 100 }]), b, NOW);
    return [names(o.closed).includes('Homework 7') ? 'zero' : names(o.remaining).includes('Homework 7') ? 'open' : 'out', ends(o, 100)];
  };
  // 10 of 10, a zero and full marks on the last one: 20 of 30.
  assert.deepEqual(said(shut), ['zero', 66.67]);
  assert.deepEqual(said({ ...shut, submission_types: ['online_quiz'] }), ['zero', 66.67]);
  assert.deepEqual(said({ lock_at: new Date(NOW).toISOString() }), ['zero', 66.67], 'closed this moment');
  // Handed in before it closed: that is why it is shut, and its score is still to come.
  assert.deepEqual(said({ ...shut, locked_for_user: true, sub: { workflow_state: 'submitted', submitted_at: at(-25) } }), ['open', 100]);
  assert.deepEqual(said({ ...shut, sub: { workflow_state: 'pending_review' } }), ['open', 100]);
  // The first post of a discussion is in, and the replies are shut: some of its points are still to come.
  assert.deepEqual(said({ ...shut, submission_types: ['discussion_topic'], sub: { subs: [{ tag: 'reply_to_topic', submitted_at: at(-25) }, { tag: 'reply_to_entry', submitted_at: null }] } }), ['open', 100]);
  // Still taken: late, with a later closing time, or with none.
  assert.deepEqual(said({ due_at: at(-3), lock_at: at(2) }), ['open', 100]);
  assert.deepEqual(said({ due_at: at(-3), sub: { missing: true } }), ['open', 100]);
  // Locked, but not because it is over: it opens later, or a module has to be finished first.
  assert.deepEqual(said({ unlock_at: at(5), lock_at: at(9), locked_for_user: true }), ['open', 100]);
  assert.deepEqual(said({ locked_for_user: true }), ['open', 100]);
  // Excused: it counts for nothing, closed or not.
  assert.deepEqual(said({ ...shut, sub: { excused: true } }), ['out', 100]);
  // On paper, in class or in an outside tool: Canvas has no way to know whether it was handed in.
  for (const types of [['on_paper'], ['none'], ['external_tool'], ['online_upload', 'on_paper'], [], undefined]) assert.deepEqual(said({ ...shut, submission_types: types }), ['open', 100], String(types));
  // Unless the teacher marked it missing.
  assert.deepEqual(said({ ...shut, submission_types: ['on_paper'], sub: { missing: true } }), ['zero', 66.67]);
  // Worth nothing: nothing to lose.
  assert.deepEqual(said(shut, 0), ['out', 100]);
});

test('forecast: the clock is the one the class is looked at with', () => {
  const syllabus = 'Homework is all of the grade.';
  const entry = { c: {}, groups: [HW], as: [column(1, 'Homework 1', 1, 10, 10), column(7, 'Homework 7', 1, 10, null, { lock_at: at(0) }), column(8, 'Homework 8', 1, 10, null)] };
  let now = NOW - 60e3;
  const grades = new Grades({ file: 'f', load: () => null, save: () => {}, now: () => now,
    ask: async () => ({ found: true, basis: 'percent', categories: [{ name: 'Homework', weight: 100, groups: ['Homework'] }] }) });
  return grades.read(5, 'BIO 101', entry, syllabus).then((before) => {
    assert.deepEqual([before.state, before.outlook.closed, ends(before.outlook, 100)], ['ready', undefined, 100]);
    now = NOW;
    const after = grades.view(5, entry, syllabus);
    assert.deepEqual([names(after.outlook.closed), ends(after.outlook, 100)], [['Homework 7'], 66.67]);
  });
});

// ----- Categories the forecast has to assume -----

test('forecast: a category with only a 0-point column is listed with the ones that have nothing yet', () => {
  // Problem sets 30%: 21 of 25 is 84%. Midterms 30%: 155 of 200 is 77.5%. Final exam 20%, open. Participation 20%, a running
  // column worth 0 points with 9 on it. 25.2 + 23.25 + 20x + 20x = 48.45 + 40x: for 83 that is 86.4 on both.
  // With 86.4 on the final alone, and nothing on participation: 25.2 + 23.25 + 17.28 = 65.73.
  const b = book([group(1, 'Problem sets'), group(2, 'Midterms'), group(3, 'Final exam'), group(4, 'Participation')], [column(1, 'Problem set 1', 1, 25, 21), column(2, 'Midterm 1', 2, 100, 80),
    column(3, 'Midterm 2', 2, 100, 75), column(4, 'Final exam', 3, 100, null, { submission_types: ['on_paper'] }), column(5, 'Participation so far', 4, 0, 9, { submission_types: ['none'] })]);
  const o = outlook(scheme(b, [{ name: 'Problem sets', weight: 30 }, { name: 'Midterms', weight: 30 }, { name: 'Final exam', weight: 20 }, { name: 'Participation', weight: 20 }]), b, NOW);
  assert.deepEqual(o.unposted, [{ name: 'Participation', weight: 20 }]);
  assert.deepEqual(names(o.remaining), ['Final exam']);
  assert.deepEqual([ends(o, 0), ends(o, 86), ends(o, 87), ends(o, 100)], [48.45, 82.85, 83.25, 88.45]);
});

test('forecast: only what is really assumed is listed', () => {
  const o = (as, groups = [HW, EXAMS]) => { const b = book(groups, as); return outlook(scheme(b, [{ name: 'Homework', weight: 50 }, { name: 'Exams', weight: 50 }]), b, NOW); };
  const one = column(1, 'Homework 1', 1, 10, 8);
  // No column at all, and a 0-point placeholder nobody has scored: nothing posted either way.
  assert.deepEqual(names(o([one]).unposted), ['Exams']);
  assert.deepEqual(names(o([one, column(2, 'Exam total', 2, 0, null)]).unposted), ['Exams']);
  // A 0-point column beside a real one is a bonus inside the category (80 + 5 of 100), which has a score of its own.
  assert.deepEqual(names(o([one, column(2, 'Exam 1', 2, 100, 80), column(3, 'Exam bonus', 2, 0, 5), column(4, 'Homework 2', 1, 10, null)]).unposted), []);
  // An exam that is posted and not graded is among the work that is left, not here.
  const open = o([one, column(2, 'Exam 1', 2, 100, null)]);
  assert.deepEqual([names(open.unposted), names(open.remaining)], [[], ['Exam 1']]);
  // Everything in it excused: no score will come, and the homework is the whole grade. (8 + 10x) / 20.
  const excused = o([one, column(2, 'Exam 1', 2, 100, null, { sub: { excused: true } }), column(4, 'Homework 2', 1, 10, null)]);
  assert.deepEqual([names(excused.unposted), ends(excused, 100)], [[], 90]);
});

// ----- Extra credit among ordinary work -----

test('forecast: an extra-credit item inside an ordinary category is not needed for any grade', () => {
  // Problem sets: 8 of 10, one more of 10, and a worksheet worth 5 as extra credit. (8 + 10x) / 20: 90 at full marks.
  // As one more thing to do it would be (8 + 15x) / 25, and full marks would end at 92.
  const b = book([group(1, 'Problem sets')], [column(1, 'Problem set 1', 1, 10, 8), column(2, 'Problem set 2', 1, 10, null), column(3, 'Extra credit: integration worksheet', 1, 5, null)]);
  const o = outlook(scheme(b, [{ name: 'Problem sets', weight: 100 }]), b, NOW);
  assert.deepEqual(names(o.remaining), ['Problem set 2']);
  assert.deepEqual([ends(o, 0), ends(o, 100)], [40, 90]);
  // Closed, it is no zero either.
  const late = book([group(1, 'Problem sets')], [column(1, 'Problem set 1', 1, 10, 8), column(2, 'Problem set 2', 1, 10, null), column(3, 'Bonus worksheet', 1, 5, null, shut)]);
  const l = outlook(scheme(late, [{ name: 'Problem sets', weight: 100 }]), late, NOW);
  assert.deepEqual([l.closed, ends(l, 100)], [undefined, 90]);
});

test('forecast: the name decides as it does on To Do, and scores that are in still count', () => {
  const left = (name, category = 'Exams') => { const b = book([group(1, category)], [column(1, 'Exam 1', 1, 10, 8), column(2, name, 1, 10, null)]); return names(outlook(scheme(b, [{ name: category, weight: 100 }]), b, NOW).remaining); };
  assert.deepEqual(left('Final exam (no bonus questions)'), ['Final exam (no bonus questions)']);
  assert.deepEqual(left('Bonus quiz'), []);
  // A part of the grade that is itself called a bonus, and that the syllabus counts like the others: its work is what is left of it.
  assert.deepEqual(left('Bonus quiz', 'Bonus work'), ['Bonus quiz']);
  // Scored extra credit stays in its category as before: 8 + 5 of 10 + 5, and 10x of 10 more. (13 + 10x) / 25.
  const b = book([HW], [column(1, 'Homework 1', 1, 10, 8), column(2, 'Bonus worksheet', 1, 5, 5), column(3, 'Homework 2', 1, 10, null)]);
  const o = outlook(scheme(b, [{ name: 'Homework', weight: 100 }]), b, NOW);
  assert.deepEqual([ends(o, 0), ends(o, 100)], [52, 92]);
});

// ----- The words -----

const curve = Array.from({ length: 101 }, (_, n) => 50 + n * 0.4);
async function needs(outlook, categories = []) {
  const page = await opened({ snapshot: [course(1, 'BIO 101', [{ id: 1, name: 'Homework 1', due_at: iso(NOW + 2 * DAY) }], { score: 80 })], announcements: [], events: [], warnings: [] }, { now: NOW });
  const c = { id: 81, code: 'BIO 101', calculated: { state: 'ready', percent: 80, basis: 'percent', scale: [], categories, outlook: { curve, remaining: [{ id: 'a', name: 'Homework 9', points: 10, category: 'Homework' }], unposted: [], ...outlook } } };
  const node = page.run('(c) => needBlock(c, {}).node')(c);
  return { fine: node.querySelectorAll('.fine').map((p) => page.text(p)), rows: node.querySelectorAll('li .d').map((d) => page.text(d)) };
}
const closed = (...list) => list.map((name, id) => ({ id, name }));

test('needed score: one line says what the number stands on', async () => {
  assert.deepEqual((await needs({})).fine, ['Counts only what Canvas lists so far.']);
  // What is assumed although Canvas has nothing for it.
  assert.deepEqual((await needs({ unposted: [{ name: 'Final exam', weight: 20 }] })).fine, ['Counts only what Canvas lists so far, plus Final exam.']);
  assert.deepEqual((await needs({ unposted: ['Final exam', 'Project', 'Participation'].map((name) => ({ name, weight: 20 })) })).fine, ['Counts only what Canvas lists so far, plus Final exam, Project, and Participation.']);
  assert.deepEqual((await needs({ unposted: ['Final exam', 'Project', 'Participation', 'Labs'].map((name) => ({ name, weight: 20 })) })).fine, ['Counts only what Canvas lists so far, plus Final exam, Project, and 2 more.']);
});

test('needed score: closed work is named, one, two or many', async () => {
  const said = async (...list) => (await needs({ closed: closed(...list) })).fine.join('|');
  assert.equal(await said('Homework 7'), 'Counts Homework 7 as zero: it has closed. Counts only what Canvas lists so far.');
  assert.equal(await said('Homework 7', 'Lab 4'), 'Counts Homework 7 and Lab 4 as zero: they have closed. Counts only what Canvas lists so far.');
  assert.equal(await said('Homework 7', 'Lab 4', 'Lab 5', 'Lab 6', 'Quiz 2'), 'Counts Homework 7, Lab 4, and 3 more as zero: they have closed. Counts only what Canvas lists so far.');
});

test('needed score: a category with a column that cannot be scored yet is not called unposted', async () => {
  const both = await needs({ unposted: [{ name: 'Participation', weight: 20 }, { name: 'Final exam', weight: 30 }] }, [{ name: 'Participation', count: 1, state: 'waiting' }, { name: 'Final exam', count: 0, state: 'missing' }]);
  assert.deepEqual(both.rows.slice(1), ['20% of the grade · not graded yet', '30% of the grade · nothing posted yet']);
});
