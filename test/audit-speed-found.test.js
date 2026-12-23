// What a class says about its assignments (lib/connections.js) is remembered by lib/api.js for as
// long as the class says the same: quick when nothing is new, and never yesterday's answer.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EaselApi } = require('../extension-only/lib/api');
const { memoryStorage } = require('./support/memory');
const { SyllabusLog } = require('../extension-only/lib/syllabus-store');
const { MaterialsLog } = require('../extension-only/lib/materials-store');
const { courseSources, connect } = require('../extension-only/lib/connections');

const CANVAS = 'https://canvas.example.edu';
const DAY = 24 * 3600 * 1000;
const NOW = new Date(2026, 11, 1, 10).getTime();
const at = (month, day, hour = 23, min = 59) => new Date(2026, month - 1, day, hour, min).toISOString();
const plain = (value) => JSON.parse(JSON.stringify(value));

// Two classes. In the first everything has a say; the second has a syllabus and nothing dated, so
// what decides a date there is the day it is read on and the reader's language.
const world = () => ({
  now: NOW,
  fetched: 0,
  names: { 100: 'Field notebook', 101: 'Harbor reflection', 102: 'Museum visit form', 103: 'Tide chart poster', 104: 'Guest lecture notes', 105: 'Herbarium' },
  syllabus: 'Course policies\n\nThe Field notebook is due December 8 at 5pm.\n\nFinal showcase: December 13\n\nLate work loses a point.',
  announcement: 'Your Harbor reflection is due on December 9.',
  page: 'The Museum visit form is due December 10.',
  file: 'Schedule\n\nTide chart poster: December 11',
  event: at(12, 12, 9, 0),
  module: 'Herbarium examples',
  other: 'Garden sketch is due 12/4 in the studio.',
});
async function write(storage, w) {
  const now = () => w.now;
  const api = new EaselApi(storage, { now });
  await api.state.setCanvas(CANVAS);
  const as = (list, course) => list.map(([id, name]) => ({ id: Number(id), name, html_url: `${CANVAS}/courses/${course}/assignments/${id}`, due_at: null, points_possible: 10, submission_types: ['online_upload'], assignment_group_id: 1, description: '', submission: {} }));
  await api.state.accept({
    snapshot: [
      { c: { id: 10, name: 'Coastal studies', course_code: 'COAST 1' }, groups: [{ id: 1, name: 'Work' }],
        as: [...as(Object.entries(w.names), 10), { ...as([[109, 'Welcome survey']], 10)[0], due_at: at(9, 4), submission: { submitted_at: at(9, 3), workflow_state: 'graded', score: 10 } }] },
      { c: { id: 20, name: 'Drawing', course_code: 'ART 2' }, groups: [{ id: 1, name: 'Work' }], as: as([[200, 'Garden sketch']], 20) },
    ],
    announcements: [{ id: 1, context_code: 'course_10', title: 'This week', posted_at: at(11, 30, 9, 0), html_url: `${CANVAS}/courses/10/discussion_topics/1`, text: w.announcement }],
    events: [{ id: 5, context_code: 'course_10', title: 'Guest lecture notes', start_at: w.event }], warnings: [], failed: [],
  });
  const syllabi = await new SyllabusLog(storage.cache, { now }).load();
  await syllabi.save({ id: 10, code: 'COAST 1', name: 'Coastal studies' }, { bodyText: w.syllabus, pages: [], files: [] });
  await syllabi.save({ id: 20, code: 'ART 2', name: 'Drawing' }, { bodyText: w.other, pages: [], files: [] });
  const materials = await new MaterialsLog(storage.cache, { now, read: async (name, bytes) => ({ text: new TextDecoder().decode(bytes), error: null }) }).load();
  const course = { id: 10, code: 'COAST 1', name: 'Coastal studies' };
  const version = `2026-11-20T00:00:${String(w.file.length % 60).padStart(2, '0')}Z`;
  await materials.saveOutline(course, {
    modules: [{ name: 'Week 14', items: [{ type: 'ExternalUrl', title: w.module, url: 'https://example.org/herbarium' }] }],
    pages: [{ slug: 'visits', title: 'Visits', updatedAt: at(11, 20), url: `${CANVAS}/courses/10/pages/visits`, text: w.page }],
    files: [{ id: '7', name: 'plan.txt', size: 100, updatedAt: version, locked: false, from: 'module' }],
  });
  await materials.saveFile(course, { id: '7', updatedAt: version, bytes: new TextEncoder().encode(w.file) });
  return storage;
}
const answers = (api) => new Map(api.state.data.items.map((i) => [i.id, api.connectionsOf(i)]));
// The first date a class gives for an assignment. (One that only a file gives is quoted, and is no deadline.)
const dated = (found) => (found && found.dates.length ? found.dates[0].at : null);
const due = (api, id) => dated(answers(api).get(id));

test('a class’s memory changes how long the search takes and nothing it finds', () => {
  const names = ['Homework 1', 'Homework 2', 'Homework 3', 'Written Homework 3', 'Essay 1', 'Essay 1 Draft', 'Quiz 4', 'Final Exam', 'Midterm', 'LBJ Selfie', 'Harbor reflection', 'Lab 2: Tides', 'Lab 12: Tides', 'Reading Quiz 1', 'Extra credit: Museum visit'];
  const items = names.map((name, n) => ({ id: n + 1, name, kind: /Extra/.test(name) ? 'extra' : 'graded', group: 'Work', due: null }));
  const sources = () => courseSources({
    base: `${CANVAS}/courses/10`,
    syllabus: { url: `${CANVAS}/courses/10/assignments/syllabus`, text: ['Homework', 'All homework is due on Fridays at 5pm.', 'HW 1: September 11', 'HW 2: September 18', 'Written HW 3 is due September 25; Homework 3 is due September 24.',
      'Essay 1 is due October 2. The Essay 1 draft is due September 28.', 'The midterm is on October 14 at 9 am.', 'Final exam: December 10', 'Extra credit', 'Visit a museum and write a page, due 12/4.'].join('\n\n') },
    announcements: [
      { id: 1, title: 'Quiz 4 moved', postedAt: at(10, 5), url: 'u', text: 'Quiz four is now due next Tuesday, October 13. Homework 2 is graded.' },
      { id: 2, title: 'LBJ Selfie', postedAt: at(9, 5), url: 'u', text: 'Take a selfie with Lyndon Baines Johnson. It is due by this Thursday.\n\nSee https://forms.example.org/lbj' },
      { id: 3, title: 'Week 5: Essay 1, lab 2, and more', postedAt: at(9, 20), url: 'u', text: 'Lab 2 is due Thursday.\n\nEssay 1 is due Friday.' },
    ],
    pages: [{ slug: 'a', title: 'Labs', url: 'u', updatedAt: at(9, 1), text: 'Lab 2: Tides\n\nBring boots. Due September 30.\n\nLab 12: Tides\n\nBring a hat. Due December 2.' }],
    files: [{ id: 1, name: 'schedule.pdf', url: 'u', from: 'module', updatedAt: at(9, 1), text: 'Schedule\n\nReading Quiz 1 9/8\n\nHarbor reflection 11/12\n\nHomework 3 9/24' }],
    modules: [{ name: 'Week 2', items: [{ type: 'File', title: 'Homework 2 data', url: 'u' }, { type: 'Page', title: 'Essay 1', url: 'u' }] }],
    events: [{ id: 9, title: 'Midterm', start: at(10, 14, 9, 0), url: 'u' }],
  });
  const options = { term: { from: Date.parse(at(8, 25)), to: Date.parse(at(12, 12)) }, now: NOW, language: 'en-US', aliases: (i) => (i.name === 'Midterm' ? ['Midterm Examination'] : []) };
  const [alone, together] = [sources(), sources()];
  const memory = new WeakMap();
  const without = items.map((i) => connect(i, items, alone, options));
  const withIt = items.map((i) => connect(i, items, together, { ...options, memory }));
  assert.deepEqual(plain(withIt), plain(without));
  // Asked in another order, and asked again: still the same.
  assert.deepEqual(plain([...items].reverse().map((i) => connect(i, items, together, { ...options, memory })).reverse()), plain(without));
  assert.ok(without.filter((f) => f.due).length >= 8, 'the class says something about most of them');
});

test('nothing new in a class: what was found of it is used again, also after another sync', async () => {
  const w = world();
  const storage = await write(memoryStorage(), w);
  const api = await new EaselApi(storage, { now: () => w.now, reloadKept: true }).refresh();
  assert.deepEqual([100, 101, 102, 103, 104].map((id) => due(api, id)), [at(12, 8, 17, 0), at(12, 9), at(12, 10), at(12, 11), at(12, 12, 9, 0)]);
  const first = answers(api);
  w.now += 60e3;
  await write(storage, w); // read from Canvas again, a minute later: the same words
  await api.refresh();
  assert.notEqual(api.state.raw.fetchedAt, new Date(NOW).toISOString(), 'it was a new sync');
  const second = answers(api);
  assert.ok(second.size === 8 && first.get(100));
  for (const [id, found] of second) assert.equal(found, first.get(id), `${id} was not searched for again`);
  // And for whoever makes a new object for every question, as the background script does for Ask Easel.
  const said = new Map();
  const one = answers(await new EaselApi(storage, { now: () => w.now, said }).refresh());
  const two = answers(await new EaselApi(storage, { now: () => w.now, said }).refresh());
  for (const [id, found] of two) assert.equal(found, one.get(id));
  assert.deepEqual(plain([...two]), plain([...first]));
});

// What is changed, which assignment it is about, and the date that has to come of it.
const changes = [
  ['the syllabus', (w) => { w.syllabus = w.syllabus.replace('December 8', 'December 15'); }, 100, () => at(12, 15, 17, 0)],
  ['an announcement', (w) => { w.announcement = w.announcement.replace('December 9', 'December 16'); }, 101, () => at(12, 16)],
  ['a page', (w) => { w.page = w.page.replace('December 10', 'December 17'); }, 102, () => at(12, 17)],
  ['the text of a file', (w) => { w.file = 'New schedule\n\nTide chart poster: December 18'; }, 103, () => at(12, 18)],
  ['the class calendar', (w) => { w.event = at(12, 14, 9, 0); }, 104, () => at(12, 14, 9, 0)],
  ['the name of an assignment', (w) => { w.names[100] = 'Lab diary'; }, 100, () => null],
];
for (const [what, change, id, expected] of changes) {
  test(`${what} changed: the class is searched again, and the other class is not`, async () => {
    const w = world();
    const storage = await write(memoryStorage(), w);
    const api = await new EaselApi(storage, { now: () => w.now, reloadKept: true }).refresh();
    const before = answers(api);
    change(w);
    await write(storage, w);
    await api.refresh();
    assert.equal(due(api, id), expected());
    assert.notEqual(due(api, id), dated(before.get(id)));
    assert.equal(answers(api).get(200), before.get(200));
    // The same as for someone who remembers nothing.
    assert.deepEqual(plain([...answers(api)]), plain([...answers(await new EaselApi(storage, { now: () => w.now }).refresh())]));
  });
}

test('a module, or another name in the grading scheme: found again with it', async () => {
  const w = world();
  const storage = await write(memoryStorage(), w);
  const api = await new EaselApi(storage, { now: () => w.now, reloadKept: true }).refresh();
  assert.deepEqual(answers(api).get(105).passages.map((p) => p.title), ['Herbarium examples']);
  w.module = 'Something else';
  await write(storage, w);
  assert.deepEqual(answers(await api.refresh()).get(105).passages, []);
  // The syllabus's "Final showcase" is the herbarium, once the grading scheme read from it says so.
  await storage.kept.set('grade-schemes', { 10: { scheme: { found: true, basis: 'percent', categories: [{ name: 'Final showcase', weight: 100, groups: [], items: ['Herbarium'] }], scale: [] } } });
  assert.equal(due(await api.refresh(), 105), at(12, 13));
});

test('another day, or another language: a date in numbers is read afresh', async (t) => {
  const own = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  t.after(() => { if (own) Object.defineProperty(globalThis, 'navigator', own); else delete globalThis.navigator; });
  const reader = (language) => Object.defineProperty(globalThis, 'navigator', { value: { language }, configurable: true });
  const w = world();
  const storage = await write(memoryStorage(), w);
  const api = new EaselApi(storage, { now: () => w.now });
  reader('en-US');
  await api.refresh();
  assert.equal(due(api, 200), at(12, 4));
  reader('en-GB');
  await api.refresh();
  assert.equal(due(api, 200), new Date(2027, 3, 12, 23, 59).toISOString());
  reader('en-US');
  // Later the same day nothing is read again; on the next day it is.
  const today = answers(await api.refresh()).get(200);
  w.now = new Date(2026, 11, 1, 23, 50).getTime();
  assert.equal(answers(await api.refresh()).get(200), today);
  w.now = new Date(2026, 11, 2, 0, 5).getTime();
  assert.notEqual(answers(await api.refresh()).get(200), today);
  // Next August the same words are about the December ahead.
  w.now = new Date(2027, 7, 1, 10).getTime();
  assert.equal(due(await api.refresh(), 200), new Date(2027, 11, 4, 23, 59).toISOString());
});

test('a class that is no longer listed is not remembered', async () => {
  const w = world();
  const storage = await write(memoryStorage(), w);
  const said = new Map();
  answers(await new EaselApi(storage, { now: () => w.now, said }).refresh());
  assert.deepEqual([...said.keys()], [10, 20]);
  const raw = await storage.cache.get('raw');
  await storage.cache.set('raw', { ...raw, snapshot: raw.snapshot.filter(({ c }) => c.id !== 20) });
  await new EaselApi(storage, { now: () => w.now, said }).refresh();
  assert.deepEqual([...said.keys()], [10]);
});

test('a page is answered before the search is through, is told so, and can have the rest', async () => {
  const w = world();
  const storage = await write(memoryStorage(), w);
  const whole = (await new EaselApi(storage, { now: () => w.now }).request('/api/data')).body;
  assert.ok(!('searching' in whole));
  assert.equal(whole.items.filter((i) => i.found).length, 5);
  // As little time as there is: one assignment is searched for, and the rest is said to be missing.
  const page = new EaselApi(storage, { now: () => w.now, breath: 1e-9 });
  const { body } = await page.request('/api/data');
  assert.equal(body.searching, true);
  assert.equal(body.items.length, whole.items.length);
  assert.deepEqual(body.items.filter((i) => i.found).map((i) => i.id), [100]);
  // The rest leaves the page room to do something else in between.
  let turns = 0;
  const tick = setInterval(() => { turns++; }, 0);
  const rest = await page.request('/api/data/whole');
  clearInterval(tick);
  assert.deepEqual(plain(rest.body), plain(whole));
  assert.ok(turns >= 1, 'other work had its turn');
  // From here on it is all remembered, and the first answer is the whole one.
  assert.deepEqual(plain((await page.request('/api/data')).body), plain(whole));
});

test('the background script remembers between two questions, and an erase takes that away', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../extension-only/worker.js'), 'utf8');
  assert.match(source, /new EaselApi\(fencedStorage\(\), \{ said: classesSaid \}\)/);
  const erase = source.slice(source.indexOf('async function eraseEverything()'), source.indexOf('function eraseAll()'));
  assert.match(erase, /classesSaid = new Map\(\);/);
});
