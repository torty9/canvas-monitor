// The Classes tab on the real page scripts: the grade Easel calculates and when it is read
// again, what a card says about a short or missing syllabus, the colour of a class, and the
// grade to aim for.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dashboardPage, opened, term, course, iso, plain, DAY } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const quiet = { announcements: [], events: [], warnings: [] };
const show = async (page, tab) => { page.$('tab-' + tab).click(); await page.settle(); };

// A dashboard with AI on: the background script is played by a second EaselApi on the same storage,
// whose AI hands back a grading scheme (or throws) and counts how often it was asked.
async function withAi(collected, { syllabus, view = 'classes', sync } = {}) {
  const page = dashboardPage({ now: NOW });
  await page.setCanvas('https://school.instructure.com');
  await page.accept(collected);
  for (const [id, code, text] of syllabus || []) await page.saveSyllabus(id, code, text);
  const ai = { asked: 0, fail: null };
  page.context.__ask = async () => {
    ai.asked += 1;
    if (ai.fail) throw new Error(ai.fail);
    return { found: true, basis: 'percent', categories: [{ name: 'Homework', weight: 100, groups: ['Homework'] }], scale: [{ letter: 'A', min: 90 }, { letter: 'B', min: 80 }] };
  };
  page.run('globalThis.__workerApi = new EaselApi(easelStorage(), { ai: { available: () => true, ask: (...a) => globalThis.__ask(...a) } })');
  await page.storage.kept.set('ai', { on: true });
  page.worker = async (m) => {
    if (m.type === 'sync') return (await sync, { ok: true, error: null }); // `sync`: Canvas is still being read until it resolves
    if (m.type === 'ai-status') return { on: true, connected: true, provider: 'claude' };
    if (m.type === 'api') return page.run('(p, b) => globalThis.__workerApi.request(p, { method: "POST", body: b })')(m.path, m.body);
    return { ok: false };
  };
  page.localStorage.setItem('cm.view', JSON.stringify(view));
  page.localStorage.setItem('cm.built.1', 'true');
  assert.deepEqual(page.start(), []);
  await page.settle(80);
  return { page, ai };
}
const graded = (id, name, score) => ({ id, name, due_at: iso(NOW - 5 * DAY), submission: { workflow_state: 'graded', score, submitted_at: iso(NOW - 6 * DAY) } });
const LONG = 'Grading. Homework is 100% of the grade. ' + 'Attendance is expected at every meeting of the class. '.repeat(12);
const bio = (extra = []) => ({ snapshot: [{ ...course(1, 'BIO 110C', [graded(11, 'Homework 1', 9), graded(12, 'Homework 2', 8), { id: 13, name: 'Homework 3', due_at: iso(NOW + 3 * DAY) }], { score: 85 }),
  ...(extra.length ? { groups: [{ id: 10, name: 'Homework', group_weight: 0 }, { id: 99, name: 'Projects', group_weight: 0 }] } : {}) }].map((c) => ({ ...c,
  as: [...c.as, ...extra.map((a) => ({ assignment_group_id: 99, points_possible: 50, submission_types: ['online_upload'], published: true, submission: {}, ...a }))] })), ...quiet });
const stateOnFile = async (page) => (await page.data()).courses[0].calculated.state;

test('a calculated grade that goes out of date is read again while the page stays open, and the card only says so when it is', async () => {
  const { page, ai } = await withAi(bio(), { syllabus: [[1, 'BIO 110C', LONG]] });
  const card = () => page.text(page.$('app').querySelector('.card'));
  assert.equal(ai.asked, 1);
  assert.match(card(), /Calculated by Easel85%B · from the syllabus/);
  assert.doesNotMatch(card(), /has changed since/);

  // The next sync brings a gradebook column the scheme does not cover. Nobody reloads the page.
  await page.accept(bio([{ id: 14, name: 'Project 1', due_at: iso(NOW + 9 * DAY) }]));
  await page.changed(['easel.status']);
  await page.settle(80);
  assert.equal(ai.asked, 2, 'asked again without a reload');
  assert.equal(await stateOnFile(page), 'ready');
  await page.minute();
  assert.doesNotMatch(card(), /has changed since/);
  assert.equal(ai.asked, 2);

  // It goes out of date once more and this time the AI cannot be asked: tried once, not every minute,
  // and the card does not claim a reading that is not happening.
  ai.fail = 'API Error: 529 Overloaded';
  await page.accept(bio([{ id: 14, name: 'Project 1', due_at: iso(NOW + 9 * DAY) }, { id: 15, name: 'Project 2', due_at: iso(NOW + 12 * DAY) }]));
  await page.changed(['easel.status']);
  await page.settle(80);
  for (let i = 0; i < 3; i++) await page.minute();
  assert.equal(ai.asked, 3);
  assert.equal(await stateOnFile(page), 'stale');
  assert.match(card(), /The syllabus or gradebook has changed since, so this may be out of date\./);
  assert.doesNotMatch(card(), /it is being read again/);
});

test('the grades are worked out as soon as the page has looked at Canvas, whichever tab is open', async () => {
  const three = { snapshot: [1, 2, 3].map((id) => course(id, `BIO 11${id}`, [graded(id * 10 + 1, 'Homework 1', 9), { id: id * 10 + 2, name: 'Homework 2', due_at: iso(NOW + 3 * DAY) }], { score: 85 })), ...quiet };
  let synced;
  const { page, ai } = await withAi(three, { syllabus: [1, 2, 3].map((id) => [id, `BIO 11${id}`, LONG]), view: 'todo', sync: new Promise((done) => { synced = done; }) });
  // Canvas is still being read: nothing is read against the gradebook on file from last time.
  assert.equal(ai.asked, 0);
  synced();
  await page.settle(80);
  // Nobody has opened Classes. All three are read, two at a time, the third when one of those is through.
  assert.equal(ai.asked, 3);
  assert.deepEqual((await page.data()).courses.map((c) => c.calculated.state), ['ready', 'ready', 'ready']);
  await show(page, 'classes');
  const cards = page.$('app').querySelectorAll('.card').map((card) => page.text(card));
  assert.equal(cards.length, 3);
  for (const card of cards) assert.match(card, /Calculated by Easel90%A · from the syllabus/);
  assert.equal(ai.asked, 3, 'the Classes tab had nothing left to ask for');
});

test('a class card says one thing about its syllabus, and it agrees with what the card offers', async () => {
  const short = 'Grading: essays are 50% of the grade, reading responses 25% and the final exam 25%. The final exam is on December 14 at 9am in Hall 2. Late work loses one letter grade per day.';
  const page = await opened(term(NOW), { now: NOW, before: async (p) => {
    await p.saveSyllabus(1101, 'BIO 110C', LONG);
    await p.saveSyllabus(1202, 'HIS 315K', short);
    await p.saveSyllabus(1404, 'ENG 150', '');
    p.localStorage.setItem('cm.view', '"classes"');
  } });
  const [bioCard, eng, his] = page.$('app').querySelectorAll('.card');
  const links = (card) => card.querySelectorAll('.links a').map((a) => `${page.text(a)} -> ${a.href}`);
  const missing = /Canvas has no syllabus text for this class/g;

  // A syllabus of ordinary length, AI off.
  assert.match(page.text(bioCard), /Easel can work out this grade from the syllabus when AI is on\. Turn on AI/);
  assert.deepEqual(links(bioCard)[1], 'Syllabus -> syllabus.html?id=1101');
  assert.doesNotMatch(page.text(bioCard), /syllabus text/);

  // A short one that holds the whole breakdown: the card must not say there is none, or almost none, while quoting
  // from it. What it says is true whether or not the short text tells how the grade is built.
  assert.match(page.text(his), /Dates and grading in the syllabus \(2\)Grading: essays are 50% of the grade/);
  assert.doesNotMatch(page.text(his), missing);
  assert.doesNotMatch(page.text(his), /almost no syllabus text/);
  assert.match(page.text(his), /The syllabus in Canvas is short\. If it does not say how the grade is built, the full one may be handed out somewhere else\./);
  // Once a grade has been worked out from a short syllabus, the card has nothing to add about its length.
  const notes = (calculated) => page.run('classNotes')({ id: 5, syllabus: { chars: 281, problems: [] }, calculated });
  assert.equal(notes({ state: 'ready', percent: 88 }), null);
  assert.match(page.text(notes({ state: 'none' })), /^The syllabus in Canvas is short\./);
  assert.match(page.text(notes({ state: 'no-breakdown' })), /^The syllabus in Canvas is short\./);
  assert.deepEqual(links(his)[1], 'Syllabus -> syllabus.html?id=1202');

  // None at all: said once, and the button leads to Canvas under that name, not to an empty saved copy.
  assert.equal(page.text(eng).match(missing).length, 1);
  assert.doesNotMatch(page.text(eng), /almost no syllabus text|Dates and grading/);
  assert.deepEqual(links(eng)[1], 'Syllabus in Canvas -> https://school.instructure.com/courses/1404/assignments/syllabus');
  // The same label for the same place on To Do.
  await show(page, 'todo');
  assert.equal(page.text(page.$('app').querySelector('.plain a')), 'Syllabus in Canvas');
});

test('a class keeps its colour whatever else happens, and a term of classes is told apart', async () => {
  const colourOf = (page, code) => /--c:(#[0-9a-f]{6})/.exec(page.find(page.$('app'), '.chip', code).style.cssText)[1];
  const page = await opened(term(NOW), { now: NOW });
  const first = Object.fromEntries(['BIO 110C', 'HIS 315K', 'ENG 150'].map((code) => [code, colourOf(page, code)]));
  assert.equal(new Set(Object.values(first)).size, 3);
  const chips = () => page.$('app').querySelectorAll('.chip').map((c) => page.text(c));
  assert.deepEqual(chips(), ['BIO 110C', 'ENG 150', 'HIS 315K']);

  // A sync in which one class could not be read: Canvas's list comes back in another order.
  const partial = term(NOW);
  await page.accept({ ...partial, snapshot: partial.snapshot.filter((s) => s.c.id !== 1101), failed: [1101], warnings: ['BIO 110C: Canvas answered 500'] });
  await page.changed(['easel.status']);
  assert.deepEqual(plain((await page.data()).courses.map((c) => c.code)), ['HIS 315K', 'M 408D', 'ENG 150', 'BIO 110C']);
  // The chips, the cards and the classes offered in Add item keep the order they had.
  assert.deepEqual(chips(), ['BIO 110C', 'ENG 150', 'HIS 315K']);
  page.$('tab-classes').click();
  await page.settle();
  assert.deepEqual(page.$('app').querySelectorAll('.card h2').map((c) => page.text(c)), ['BIO 110C', 'ENG 150', 'HIS 315K']);
  page.$('tab-todo').click();
  await page.settle();
  assert.deepEqual(plain(page.run('addCourses').map((c) => c.code)), ['BIO 110C', 'ENG 150', 'HIS 315K', 'M 408D']);
  for (const [code, colour] of Object.entries(first)) assert.equal(colourOf(page, code), colour, code);

  // A class with nothing to show for a while has no chip; the others stay as they were, and so does it when it is back.
  const idle = term(NOW);
  idle.snapshot[1] = course(1202, 'HIS 315K', []);
  await page.accept({ ...idle, events: [] });
  await page.changed(['easel.status']);
  assert.equal(page.find(page.$('app'), '.chip', 'HIS 315K'), null);
  assert.equal(colourOf(page, 'BIO 110C'), first['BIO 110C']);
  assert.equal(colourOf(page, 'ENG 150'), first['ENG 150']);
  await page.accept(term(NOW));
  await page.changed(['easel.status']);
  for (const [code, colour] of Object.entries(first)) assert.equal(colourOf(page, code), colour, code);
  // Hiding a class changes no colour either.
  page.find(page.$('app'), '.chip', 'BIO 110C').click();
  await page.settle();
  for (const [code, colour] of Object.entries(first)) assert.equal(colourOf(page, code), colour, code);

  // Eight classes with numbers as Canvas hands them out: eight colours. The answer depends on the numbers alone.
  const ids = [1101, 1202, 1303, 1404, 98001, 2371153, 7, 15512];
  const colours = plain([...page.run('classColors')(ids)]);
  assert.equal(new Set(colours.map(([, c]) => c)).size, 8);
  assert.deepEqual(plain([...page.run('classColors')([...ids].reverse())]).sort(), [...colours].sort());
  // More classes than colours: colours repeat, and nothing hangs.
  assert.equal(page.run('classColors')(Array.from({ length: 20 }, (_, n) => 500 + n)).size, 20);
});

test('the grade to aim for: what cannot be a target is said, Escape closes the list, and two tabs do not undo each other', async () => {
  const { page } = await withAi(bio(), { syllabus: [[1, 'BIO 110C', LONG]] });
  const app = page.$('app');
  const pick = () => app.querySelector('.pick');
  const field = () => app.querySelector('.need .other input');
  const said = () => { const el = app.querySelector('.need .form-error'); return el && !el.hidden ? page.text(el) : null; };
  const type = (text, key) => { const f = field(); f.focus(); f.value = text; f.fire('input'); if (key) f.fire('keydown', { key }); else f.fire('blur'); };

  // The list of grades opens from the button in the sentence, and names what it controls only while it is there.
  assert.equal(pick().getAttribute('aria-controls'), null);
  pick().click();
  await page.settle();
  assert.equal(pick().getAttribute('aria-expanded'), 'true');
  assert.equal(pick().getAttribute('aria-controls'), app.querySelector('ul.targets').id);

  for (const wrong of ['abc', 'A-', '150', '1,000', '0']) {
    type(wrong);
    await page.settle();
    assert.equal(said(), 'Type a percentage from 1 to 110, like 85.', wrong);
    assert.equal(field().getAttribute('aria-invalid'), 'true', wrong);
    assert.equal(field().value, wrong, 'what was typed stays, to be put right');
    assert.equal(page.localStorage.getItem('cm.targets'), null, wrong);
  }
  // It is still said after the page has drawn itself again.
  await page.minute();
  assert.equal(said(), 'Type a percentage from 1 to 110, like 85.');
  assert.equal(field().value, '0');
  // A comma for the decimal point is a number; Return takes it.
  type('85,5', 'Enter');
  await page.settle();
  assert.deepEqual(JSON.parse(page.localStorage.getItem('cm.targets')), { 1: 85.5 });
  assert.equal(page.text(pick()), '85.5%');
  assert.equal(said(), null);

  // Escape closes the list from the button that opened it.
  pick().click();
  await page.settle();
  pick().focus();
  pick().fire('keydown', { key: 'Escape' });
  await page.settle();
  assert.equal(pick().getAttribute('aria-expanded'), 'false');
  assert.equal(app.querySelector('ul.targets'), null);

  // Another tab of Easel sets a target for this class and for another: this tab follows, and when it
  // then changes its own, the other class's target is still there.
  await page.otherTab('cm.targets', { 1: 90, 7: 70 });
  assert.match(page.text(pick()), /90%/);
  pick().click();
  await page.settle();
  page.find(app, 'button.target', 'B').click();
  await page.settle();
  assert.deepEqual(JSON.parse(page.localStorage.getItem('cm.targets')), { 1: 80, 7: 70 });

  // The rows that show the working say which number is the weight and which the score.
  const li = app.querySelector('.inner .calc-rows li');
  assert.equal(page.text(li.querySelector('.w .sr')), 'weight');
  assert.equal(page.text(li.querySelector('.r .sr')), 'score');
  assert.equal(page.text(app.querySelector('.need-rows li .r .sr')), 'needed:');
  // A number too large to be one is not written as a sign.
  assert.deepEqual([page.run('pct(Infinity)'), page.run('amount(Infinity)'), page.run('amount("1e999")'), page.run('pct(88.46)'), page.run('amount(12.345)')], ['–', '–', '–', '88.5%', (12.35).toLocaleString()]);
});
