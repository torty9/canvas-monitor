// Grades as Easel shows them: up to two decimals everywhere, "Matches" only when the letters agree too, and the
// answer to a grade chosen to aim for said aloud.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { opened, term, course, iso, DAY } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 1, 10, 0).getTime();
const SCALE = [{ letter: 'A', min: 93 }, { letter: 'A-', min: 90 }, { letter: 'B+', min: 87 }, { letter: 'B', min: 83 }];
const oneClass = () => ({ ...term(NOW), snapshot: [course(1, 'BIO 101', [{ id: 11, name: 'Homework 1', due_at: iso(NOW + 2 * DAY) }], { score: 92.97, grade: 'A-' })], announcements: [], events: [] });
const card = (over) => ({ id: 1, code: 'BIO 101', score: 92.97, grade: 'A-', syllabus: { chars: 900, problems: [] },
  calculated: { state: 'ready', percent: 92.97, letter: 'A-', scale: SCALE, basis: 'percent', gradedWeight: 100, totalWeight: 100, categories: [] }, ...over });
const calc = (percent, letter) => ({ ...card().calculated, percent, letter });

test('a grade is shown with up to two decimals: just under a cutoff it does not read as the cutoff', async () => {
  const page = await opened(oneClass(), { now: NOW });
  const show = (n) => page.run(`pct(${n})`);
  assert.deepEqual([92.97, 93, 92.9, 92.854999, 100, 0, 1234.5].map(show), ['92.97%', '93%', '92.9%', '92.85%', '100%', '0%', '1,234.5%']);
  assert.deepEqual(['Infinity', 'NaN', 'undefined', 'null'].map(show), ['–', '–', '–', '–']);

  const tiles = page.run('(c) => gradeBlock(c).tiles')(card());
  assert.deepEqual(tiles.querySelectorAll('.n').map((n) => page.text(n)), ['92.97%', '92.97%']);
  // The sentence about the grade aimed for stands right below: the three numbers no longer contradict each other.
  const outlook = { curve: Array.from({ length: 101 }, (_, n) => 50 + n * 0.46), remaining: [{ id: 11, name: 'Homework 1', points: 10, category: 'Homework' }, { id: 12, name: 'Homework 2', points: 10, category: 'Homework' }], unposted: [] };
  const need = page.run('(c) => needBlock(c, {}).node')(card({ calculated: { ...calc(92.97, 'A-'), outlook } }));
  assert.match(page.text(need.querySelector('.answer')), /^For A \(93%\) you need to average /);
});

test('"Matches the grade in Canvas" only when the letters agree too', async () => {
  const page = await opened(oneClass(), { now: NOW });
  const say = (over) => { const v = page.run('(c) => gradeBlock(c).verdict')(card(over)); return [page.text(v), v.className]; };
  const same = ['Matches the grade in Canvas.', 'verdict same'];
  assert.deepEqual(say({}), same);
  assert.deepEqual(say({ score: 92.6 }), same);
  // 93.35 in Canvas and 92.97 from Easel: an A and an A-.
  assert.deepEqual(say({ score: 93.35, grade: 'A' }), ['Close to the grade in Canvas, but on the other side of a letter.', 'verdict differs']);
  // The same number, and a syllabus whose cutoffs are not Canvas's.
  assert.deepEqual(say({ score: 93.5, grade: 'A-', calculated: calc(93.5, 'A') }), ['Close to the grade in Canvas, but the syllabus gives it a different letter.', 'verdict differs']);
  // Nothing to compare: no letter on one side, or a grade that is none.
  assert.deepEqual(say({ score: 93.35, grade: null }), same);
  assert.deepEqual(say({ score: 93.35, grade: 'Pass' }), same);
  assert.deepEqual(say({ score: 93.35, grade: 'A', calculated: { ...calc(92.97, null), scale: [] } }), same);
  // The same letter, written with another minus sign.
  assert.deepEqual(say({ grade: 'A−' }), same);
  // Half a point and more is said as a number that agrees with the two above it.
  assert.equal(say({ score: 94.21, grade: 'A' })[0], 'Easel’s calculation is 1.24 percentage points lower than the grade in Canvas. Canvas may weight this class differently from the syllabus.');
  assert.equal(say({ score: 91.97 })[0], 'Easel’s calculation is 1 percentage point higher than the grade in Canvas. Canvas may weight this class differently from the syllabus.');
});

test('a grade chosen to aim for: the sentence that answers it is said aloud', async () => {
  const page = await opened(oneClass(), { now: NOW });
  page.run(`(scale) => { data.courses[0].calculated = { state: 'ready', percent: 92.97, letter: 'A-', scale, basis: 'percent', gradedWeight: 50, totalWeight: 100, categories: [],
    outlook: { curve: Array.from({ length: 101 }, (_, n) => 46 + n * 0.5), remaining: [{ id: 11, name: 'Homework 1', points: 10, category: 'Homework' }, { id: 12, name: 'Homework 2', points: 10, category: 'Homework' }], unposted: [] } }; view = 'classes'; render(); }`)(SCALE);
  page.$('app').querySelector('.pick').click();
  page.find(page.$('app'), 'button.target', 'B+').click();
  await page.advance(100);
  const answer = page.text(page.$('app').querySelector('.answer'));
  assert.match(answer, /^For B\+ \(87%\) you need to average 82% on everything left\.$/);
  assert.equal(page.text(page.$('say')), answer);
});
