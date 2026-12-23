// The grade is worked out from points earned and points possible as they are; only what the card shows is rounded
// (calculate() and outlook() in lib/grades.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { gradebook, cleanScheme, calculate, outlook, whatIf } = require('../extension-only/lib/grades');

const NOW = Date.parse('2026-12-01T15:00:00Z');
// groups: { Homework: '8/10 ?/10 0/20', ... }: "?" has no score yet.
function book(groups) {
  let id = 0;
  return gradebook({ c: {}, groups: Object.keys(groups).map((name, n) => ({ id: n + 1, name })),
    as: Object.values(groups).flatMap((line, n) => line.split(' ').filter(Boolean).map((s) => { const [score, points] = s.split('/'); id += 1;
      return { id, name: `Work ${id}`, assignment_group_id: n + 1, points_possible: Number(points), submission_types: ['online_upload'], submission: score === '?' ? {} : { score: Number(score), workflow_state: 'graded' } }; })) });
}
const scheme = (b, categories) => cleanScheme({ found: true, categories: Object.entries(categories).map(([name, c]) => ({ name, groups: [name], ...(typeof c === 'number' ? { weight: c } : c) })),
  scale: [{ letter: 'A', min: 90 }, { letter: 'B', min: 80 }] }, b);

test('grades: thirds are not rounded before they are weighted', () => {
  // Homework 20 of 30 and papers 100 of 100, half each: 83.333…, not half of 66.67 and half of 100.
  const b = book({ Homework: '10/10 0/10 10/10', Papers: '100/100' });
  const g = calculate(scheme(b, { Homework: 50, Papers: 50 }), b);
  assert.deepEqual([g.percent, g.categories.map((c) => c.percent)], [83.33, [66.67, 100]]);
  // The same with the last homework and the paper still open: where it can end at best.
  const open = book({ Homework: '10/10 0/10 ?/10', Papers: '?/100' });
  assert.equal(outlook(scheme(open, { Homework: 50, Papers: 50 }), open, NOW).curve[100].toFixed(4), '83.3333');
  assert.equal(whatIf(scheme(open, { Homework: 50, Papers: 50 }), open, 3, 10, null).calculated.high, 66.67);
});

test('grades: a letter is not reached by rounding the parts', () => {
  // 89.9949… in all. With every part rounded first it came to 90, an A.
  const b = book({ a: '51/55', b: '77/85', c: '81/90', d: '78/90' });
  const g = calculate(scheme(b, { a: 35, b: 35, c: 10, d: 35 }), b);
  assert.deepEqual([g.percent, g.letter], [89.99, 'B']);
});

test('grades: extra credit is added as it is, and shown rounded', () => {
  // A third of 5%, twice: 1.666… and 1.666…, together 3.333…, not 3.34.
  const b = book({ Exams: '80/100', One: '1/3', Two: '1/3' });
  const g = calculate(scheme(b, { Exams: 100, One: { weight: 5, extra: true }, Two: { weight: 5, extra: true } }), b);
  assert.deepEqual([g.percent, g.categories.map((c) => c.adds)], [83.33, [null, 1.67, 1.67]]);
});
