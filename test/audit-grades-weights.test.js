// What the AI's answer about a syllabus is taken to say (cleanScheme() in lib/grades.js): every way of writing a weight is
// either read as what it means or refused, and no category leaves the grade without a word.
// The gradebook: homework 10 of 10, exams 60 of 100, labs 10 of 10. At 20, 50 and 30 percent: 20 + 30 + 30 = 80.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Grades, gradebook, cleanScheme, calculate, schemePrompt } = require('../extension-only/lib/grades');
const { opened, course } = require('./support/dashboard-page');

const column = (id, name, groupId, points, score) => ({ id, name, assignment_group_id: groupId, points_possible: points, submission: { score, workflow_state: 'graded' } });
const entry = { c: {}, groups: ['Homework', 'Exams', 'Labs'].map((name, n) => ({ id: n + 1, name, group_weight: 0 })), as: [column(1, 'Homework 1', 1, 10, 10), column(2, 'Exam 1', 2, 100, 60), column(3, 'Lab 1', 3, 10, 10)] };
const book = gradebook(entry);
const answer = (homework, exams, labs, more = {}) => ({ found: true, basis: 'percent', categories: [{ name: 'Homework', weight: homework, groups: ['Homework'] },
  { name: 'Exams', weight: exams, groups: ['Exams'] }, { name: 'Labs', weight: labs, groups: ['Labs'] }], ...more });
const grade = (json) => calculate(cleanScheme(json, book), book);
const REFUSED = { message: 'AI responded in a form Easel couldn’t read.' };

test('weights: the ways a percentage may be written all mean the same', () => {
  for (const [name, json] of Object.entries({
    numbers: answer(20, 50, 30),
    'numbers as text': answer('20', '50', '30'),
    'percent signs': answer('20%', '50%', '30%'),
    'a space before the sign': answer('20 %', '50 %', '30 %'),
    'one of them with a sign': answer(20, '50%', 30),
    'in words': answer('20 percent', '50 per cent', ' 30 Percent '),
    'as a phrase': answer('20% of the grade', '50% of the final grade', '30% of your course grade'),
    'shares of 1': answer(0.2, 0.5, 0.3),
    'shares of 1 as text': answer('0.2', '.5', '0,3'),
  })) {
    const g = grade(json);
    assert.deepEqual([g.percent, g.basis, g.categories.map((c) => c.weight), g.totalWeight, g.notes], [80, 'percent', [20, 50, 30], 100, []], name);
  }
  // 12.5 and 57.5: 12.5 + 34.5 + 30.
  assert.equal(grade(answer('12,5 %', '57.5%', 30)).percent, 77);
});

test('weights: points stay points, whatever the answer calls them', () => {
  // 200, 500 and 300 of 1,000: the same shares, so 80 again.
  for (const json of [answer(200, 500, 300, { basis: 'points' }), answer('200 points', '500 pts', '300', { basis: 'points' }), answer('200 points', '500 points', '300 points')]) {
    const g = grade(json);
    assert.deepEqual([g.percent, g.basis, g.totalWeight, g.notes], [80, 'points', 1000, []]);
  }
  assert.deepEqual(cleanScheme(answer('1,000 points', '2,500 points', '1,500 points'), book).categories.map((c) => c.weight), [1000, 2500, 1500]);
});

test('weights: one that cannot be used makes the answer a failed one, and its category is never just gone', () => {
  // Without the exams the 80 would read 100.
  for (const weight of ['a lot', '10-15%', '50% or 60%', 'about 50', '', null, undefined, [], [50], {}, true, NaN, Infinity, -50, '-50%', '50% each']) {
    assert.throws(() => cleanScheme(answer(20, weight, 30), book), REFUSED, JSON.stringify(weight));
  }
  // Percentages and points side by side, and a share of 1 beside whole percentages: what they are out of is anyone's guess.
  for (const json of [answer('20%', '500 points', 30), answer('50%', 0.2, 0.3), answer(50, 0.2, 0.3), answer(0.5, 0.5, 0.5)]) assert.throws(() => cleanScheme(json, book), REFUSED);
  // An answer that says it found the breakdown and gives none that can be read.
  for (const json of [{ found: true }, { found: true, categories: {} }, { found: true, categories: ['Homework 20%'] }]) assert.throws(() => cleanScheme(json, book), REFUSED);
  // Half a percent is half a percent where the whole thing makes 100: 0.5 + 41.7 + 30.
  assert.equal(grade(answer(0.5, 69.5, 30)).percent, 72.2);
  assert.deepEqual(cleanScheme({ found: 'false' }, book), { found: false });
});

test('weights: a category worth nothing is said in the notes, and percentages that do not make 100 on their own', () => {
  // The syllabus names labs and says nothing of their weight: 40 and 60 percent, 40 + 36 = 76.
  const none = grade(answer(40, 60, 0, { notes: ['Late work loses 10%.'] }));
  assert.deepEqual([none.percent, none.categories.length, none.notes], [76, 2, ['Late work loses 10%.', 'Labs has no weight in the syllabus.']]);
  // 20, 80 and 30 make 130: 20 + 48 + 30 = 98 of 130.
  const over = grade(answer(20, 80, 30));
  assert.deepEqual([over.percent, over.notes, over.addsUpTo], [75.38, [], 130]);
  assert.equal(grade(answer(20, 40, 30)).addsUpTo, 90);
  // Thirds are rounded in a syllabus, and points have no 100 to make.
  for (const g of [grade(answer(20, 50, 30)), grade(answer(33, 33, 33)), grade(answer(20, 80, 30, { basis: 'points' }))]) assert.ok(!('addsUpTo' in g));
  // Without a name it goes by the group it takes. With neither it cannot be shown, and that is said.
  const nameless = answer(20, 50, 25);
  nameless.categories[1].name = '';
  nameless.categories.push({ name: '', weight: 5 });
  const g = grade(nameless);
  assert.deepEqual([g.categories.map((c) => c.name), g.notes, g.addsUpTo], [['Homework', 'Exams', 'Labs'], ['One category without a name, worth 5%.'], 95]);
});

test('weights: on the card, the sum stands above what is not part of the number', async () => {
  const page = await opened({ snapshot: [course(1, 'BIO 101', [])], announcements: [], events: [], warnings: [] }, { now: Date.parse('2026-12-01T15:00:00Z') });
  const lines = (json) => [...page.run('(c) => gradeBlock(c).working.filter(Boolean)')({ id: 1, code: 'BIO 101', score: 80, grade: null, calculated: { state: 'ready', ...grade(json) } })].map((node) => page.text(node));
  const sum = 'The categories add up to 130%, not 100%.', also = 'Also in the syllabus, and not part of this number:';
  const both = lines(answer(20, 80, 30, { notes: ['Late work loses 10%.'] }));
  assert.deepEqual(both.slice(3, 6), [sum, also, 'Late work loses 10%.']);
  // Nothing else to say: no heading either.
  const alone = lines(answer(20, 80, 30));
  assert.ok(alone.includes(sum) && !alone.includes(also));
  assert.ok(!lines(answer(20, 50, 30)).some((l) => /add up/.test(l)));
});

test('weights: extra credit may come without one, and is a share where the others are', () => {
  const extra = (weight, ...others) => { const json = answer(...others); json.categories.push({ name: 'Bonus', extra: true, weight }); return cleanScheme(json, book).categories[3].weight; };
  assert.deepEqual([extra(undefined, 20, 50, 30), extra(null, 20, 50, 30), extra(2, 20, 50, 30), extra('2%', 20, 50, 30)], [0, 0, 2, 2]);
  assert.deepEqual([extra(0.05, 0.2, 0.5, 0.3), extra(2, 0.2, 0.5, 0.3)], [5, 2]);
  // "false" in quotation marks is not extra credit.
  const json = answer(20, 50, 30);
  json.categories[1].extra = 'false';
  assert.equal(grade(json).percent, 80);
});

test('weights: what extra credit is worth never costs the whole grade', () => {
  // What it can add is not known, so it adds nothing, and the notes name it.
  const withBonus = (json, ...weights) => { weights.forEach((weight, n) => json.categories.push({ name: n ? `Bonus ${n + 1}` : 'Bonus', extra: true, weight })); return grade(json); };
  const unread = 'Easel couldn’t read how much Bonus can add to the grade.';
  for (const weight of ['up to 5%', '5% max', 'some', '1-3%', -5, [5], true, NaN, '10 points']) {
    const g = withBonus(answer('20%', '50%', '30%'), weight);
    assert.deepEqual([g.percent, g.categories[3].weight, g.categories[3].state, g.notes], [80, 0, 'missing', [unread]], JSON.stringify(weight));
  }
  // Beside shares of 1, 0.5 would be half a grade of extra credit or half a percent of it.
  const half = withBonus(answer(0.2, 0.5, 0.3), 0.5);
  assert.deepEqual([half.percent, half.totalWeight, half.notes], [80, 100, [unread]]);
  // Only the one that cannot be read is named, and one without a weight is as it was: listed, and not counted.
  assert.deepEqual(withBonus(answer(20, 50, 30), 2, 'up to 5%').notes, ['Easel couldn’t read how much Bonus 2 can add to the grade.']);
  assert.deepEqual(withBonus(answer(20, 50, 30), null).notes, []);
  // Its unit does not decide what the others are in, and theirs decides for it.
  assert.equal(withBonus(answer(0.2, 0.5, 0.3), '5%').totalWeight, 100);
  // In a class of points, 5% of extra credit is 5% of them, also when only the extra credit carries a sign.
  for (const json of [answer('200 points', '500 points', '300 points'), answer(200, 500, 300, { basis: 'points' })]) {
    const points = withBonus(json, '5%');
    assert.deepEqual([points.basis, points.totalWeight, points.categories[3].weight, points.addsUpTo, points.notes], ['points', 1000, 50, undefined, []]);
  }
  // Homework 200 of 200, exams 180 of 300, and 2% of extra credit, all of it earned: 390 of 500.
  const two = gradebook({ ...entry, groups: [...entry.groups, { id: 4, name: 'Bonus', group_weight: 0 }], as: [...entry.as.slice(0, 2), column(4, 'Puzzle', 4, 5, 5)] });
  assert.equal(calculate(cleanScheme({ found: true, basis: 'points', categories: [{ name: 'Homework', weight: 200, groups: ['Homework'] }, { name: 'Exams', weight: 300, groups: ['Exams'] },
    { name: 'Bonus', extra: true, weight: '2%', groups: ['Bonus'] }] }, two), two).percent, 78);
  // The other categories are as strict as ever.
  assert.throws(() => withBonus(answer(20, 'up to 50%', 30), 5), REFUSED);
});

test('weights: letters, limits and drop rules are read the same way', () => {
  const scale = (list) => cleanScheme(answer(20, 50, 30, { scale: list }), book).scale;
  const usual = [{ letter: 'A', min: 93 }, { letter: 'B', min: 83 }];
  assert.deepEqual(scale([{ letter: 'A', min: '93%' }, { letter: 'B', min: '83 %' }]), usual);
  assert.deepEqual(scale([{ letter: 'A', min: 0.93 }, { letter: 'B', min: 0.83 }]), usual);
  // The lowest letter needs no cutoff of its own. One missing in the middle would hand its scores to the letter below.
  assert.deepEqual(scale([...usual, { letter: 'F', min: 'below 83' }]), usual);
  assert.deepEqual(scale([{ letter: 'A', min: 93 }, { letter: 'B', min: 'see above' }, { letter: 'C', min: 73 }]), []);
  const json = answer(20, 50, 30);
  Object.assign(json.categories[1], { cap: '50 points', dropLowest: '1' });
  Object.assign(json.categories[2], { cap: '50%', dropLowest: 'none' });
  assert.deepEqual(cleanScheme(json, book).categories.map((c) => [c.cap, c.dropLowest]), [[null, 0], [50, 1], [null, 0]]);
});

test('weights: a scheme kept from an earlier version is shown as it was, with a remark where it does not make 100', () => {
  const kept = (...weights) => ({ found: true, basis: 'percent', scale: [], notes: [], categories: ['Homework', 'Exams', 'Labs'].map((name, n) => ({ name, weight: weights[n], extra: false, groups: [name], items: [], dropLowest: 0, cap: null, note: '' })) });
  assert.deepEqual([calculate(kept(20, 50, 30), book).percent, calculate(kept(20, 50, 30), book).notes], [80, []]);
  assert.deepEqual([calculate(kept(0.2, 0.5, 0.3), book).percent, calculate(kept(0.2, 0.5, 0.3), book).notes], [80, []]);
  assert.ok(!('addsUpTo' in calculate(kept(0.2, 0.5, 0.3), book)));
  assert.deepEqual([calculate(kept(20, 80, 30), book).notes, calculate(kept(20, 80, 30), book).addsUpTo], [[], 130]);
});

test('weights: nothing is kept of an answer that cannot be used, and asking again works', async () => {
  const saved = [];
  let json = answer(20, 'most of it', 30);
  let asked = 0;
  const grades = new Grades({ file: 'f', load: () => null, save: (_, value) => saved.push(JSON.stringify(value)), ask: async () => { asked += 1; return json; } });
  const syllabus = 'Homework 20%, exams most of it, labs 30%.';
  await assert.rejects(grades.read(5, 'BIO 101', entry, syllabus), REFUSED);
  assert.deepEqual([grades.view(5, entry, syllabus).state, saved.length], ['none', 0]);
  json = answer('20%', '50%', '30%');
  assert.deepEqual([(await grades.read(5, 'BIO 101', entry, syllabus)).percent, asked, saved.length], [80, 2, 1]);
});

test('weights: the AI is told to write plain numbers', () => {
  assert.match(schemePrompt('BIO 101', 'Homework 20%.', book), /"weight" is what the part is worth, as a plain number with no unit: its percentage \(20 for 20%\), or its points\./);
});

test('a reading kept by an earlier version that may have lost a category is read again, once; a whole one is not', async () => {
  const syllabus = 'Homework 20%, exams 50%, labs 30%.';
  const readBy = async (kept, says) => {
    let asked = 0;
    const file = {};
    const grades = new Grades({ file: 'g', load: () => file, save: () => {}, ask: async () => { asked++; return says; } });
    await grades.read(7, 'BIO', entry, syllabus, 'v1'); // only to learn how a reading of this syllabus is filed
    const { hash, known } = grades.schemes[7];
    grades.schemes[7] = { hash, known, at: '2026-12-01T10:00:00.000Z', scheme: kept }; // as 1.2.0 kept it: no number of its own
    asked = 0;
    const before = grades.view(7, entry, syllabus, 'v1');
    const after = await grades.read(7, 'BIO', entry, syllabus, 'v1');
    await grades.read(7, 'BIO', entry, syllabus, 'v1');
    return { before: before.state, after: [after.state, after.percent], asked };
  };
  const part = (name, weight) => ({ name, weight, extra: false, groups: [name], items: [], dropLowest: 0, cap: null, note: '' });
  const kept = (...categories) => ({ found: true, basis: 'percent', categories, scale: [], notes: [] });
  // "50%" was dropped, the other two stayed: 100% was shown where 80% is right.
  assert.deepEqual(await readBy(kept(part('Homework', 20), part('Labs', 30)), answer(20, '50%', 30)), { before: 'stale', after: ['ready', 80], asked: 1 });
  // All three were dropped: "the syllabus gives no breakdown".
  assert.deepEqual(await readBy({ found: false }, answer('20%', '50%', '30%')), { before: 'stale', after: ['ready', 80], asked: 1 });
  // It really gives none: asked once more, and then never again.
  assert.deepEqual(await readBy({ found: false }, { found: false }), { before: 'stale', after: ['no-breakdown', undefined], asked: 1 });
  // Percentages that really make 90 in the syllabus are asked about once, too.
  assert.deepEqual(await readBy(kept(part('Homework', 20), part('Exams', 40), part('Labs', 30)), answer(20, 40, 30)), { before: 'stale', after: ['ready', 82.22], asked: 1 });
  // A whole one stays as it is.
  assert.deepEqual(await readBy(kept(part('Homework', 20), part('Exams', 50), part('Labs', 30)), answer(1, 1, 1)), { before: 'ready', after: ['ready', 80], asked: 0 });
  assert.deepEqual(await readBy(kept(part('Homework', 0.2), part('Exams', 0.5), part('Labs', 0.3)), answer(1, 1, 1)), { before: 'ready', after: ['ready', 80], asked: 0 });
});
