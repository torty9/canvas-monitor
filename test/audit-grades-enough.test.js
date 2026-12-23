// The score the card asks for is enough for the grade it is asked for: that one, and any higher (needFor() in
// pages/dashboard.js, from the forecast of outlook() in lib/grades.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { gradebook, cleanScheme, calculate, outlook } = require('../extension-only/lib/grades');
const { opened, course } = require('./support/dashboard-page');

const NOW = Date.parse('2026-12-01T15:00:00Z');
// groups: { Homework: '8/10 ?/10 0/20', ... }: "?" has no score yet.
function book(groups) {
  let id = 0;
  return gradebook({ c: {}, groups: Object.keys(groups).map((name, n) => ({ id: n + 1, name })),
    as: Object.values(groups).flatMap((line, n) => line.split(' ').filter(Boolean).map((s) => { const [score, points] = s.split('/'); id += 1;
      return { id, name: `Work ${id}`, assignment_group_id: n + 1, points_possible: Number(points), submission_types: ['online_upload'], submission: score === '?' ? {} : { score: Number(score), workflow_state: 'graded' } }; })) });
}
const scheme = (b, categories) => cleanScheme({ found: true, categories: Object.entries(categories).map(([name, c]) => ({ name, groups: [name], ...(typeof c === 'number' ? { weight: c } : c) })) }, b);

let page = null;
async function needed() {
  page = page || await opened({ snapshot: [course(1, 'BIO 101', [])], announcements: [], events: [], warnings: [] }, { now: NOW });
  return (curve, target, tenths) => JSON.parse(JSON.stringify(page.run('needFor')(curve, target, tenths)));
}
const asked = (needFor, groups, categories, target) => {
  const b = book(groups);
  const s = scheme(b, categories);
  const { curve, tenths } = outlook(s, b, NOW);
  const r = needFor(curve, target, tenths);
  // What the card shows for each piece of work: rounded up to a hundredth of a point.
  const scored = (percent) => calculate(s, { ...b, items: b.items.map((i) => (i.graded ? i : { ...i, graded: true, score: Math.ceil(i.points * percent) / 100 })) }).percent;
  return { ...r, gives: r.need == null ? null : scored(r.need), below: r.need > 1 ? scored(r.need - 0.1) : null };
};

test('needed score: with a drop rule it is enough, also where another score starts to be dropped', async () => {
  const needFor = await needed();
  // 6 of 10 and 42 of 50, two of 20 open, the lowest dropped: the 6 up to 97.5% on the open ones, the 42 of 50 above that. There the
  // grade bends, in between two whole percentages, and 97.4% would give 89.96%.
  for (const target of [80, 84, 87, 90]) {
    const { need, gives, below } = asked(needFor, { Quizzes: '6/10 42/50 ?/20 ?/20' }, { Quizzes: { weight: 100, dropLowest: 1 } }, target);
    assert.ok(need > 0 && gives >= target && below < target, `${target}%: ${need}% gives ${gives}%, a tenth less ${below}%`);
  }
  // Nor is it more than enough: 86.2% on the rest gives 53.93 of 60 and 180.2 of 200, together 90.01%.
  assert.deepEqual(asked(needFor, { Homework: '13/15 13/15 15/15 ?/15 ?/15', Exams: '94/100 ?/100' }, { Homework: { weight: 40, dropLowest: 1 }, Exams: 60 }, 90).need, 86.2);
});

test('needed score: on a straight way it is the lowest tenth that reaches the grade', async () => {
  const needFor = await needed();
  // Nothing is dropped, so the grade grows evenly, and a tenth less is not enough.
  for (const target of [70, 75, 80, 83, 87]) {
    const { need, gives, below } = asked(needFor, { Homework: '18/25 98/100 ?/25 14/20', Exams: '36/50 ?/50' }, { Homework: 35, Exams: 65 }, target);
    assert.ok(need > 0 && gives >= target && below < target, `${target}%: ${need}% gives ${gives}%, a tenth less ${below}%`);
  }
});

test('needed score: with a limit on the points a higher score than asked for is enough as well', async () => {
  const needFor = await needed();
  const groups = { Quizzes: '91/100 ?/10 ?/25 7/10 ?/10' };
  const categories = { Quizzes: { weight: 100, dropLowest: 2, cap: 124 } };
  const b = book(groups);
  const { curve, tenths } = outlook(scheme(b, categories), b, NOW);
  const { need } = needFor(curve, 93, tenths);
  assert.ok(curve.every((v, n) => n < need || v >= 93), `asks for ${need}%`);
});

test('needed score: the grade counts as reached when it shows as reached', async () => {
  const needFor = await needed();
  const line = (from, to) => Array.from({ length: 101 }, (_, n) => from + ((to - from) * n) / 100);
  assert.deepEqual(needFor(line(89.996, 95), 90), { secured: true }); // shown as 90%
  assert.deepEqual(needFor(line(40, 89.996), 90), { need: 100 });
  assert.deepEqual(needFor(line(40, 89.99), 90), { out: true });
  assert.deepEqual(needFor(line(50, 100), 90), { need: 80 });
  assert.deepEqual(needFor(line(32, 92), 90), { need: 96.7 });
});
