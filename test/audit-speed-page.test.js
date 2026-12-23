// The dashboard while it is open: it is drawn again only when something it shows has changed, and
// never takes away what the student is doing.
const test = require('node:test');
const assert = require('node:assert/strict');
const { opened, dashboardPage, term, course, iso, DAY } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 1, 10).getTime();
const MIN = 60e3;
const first = (page) => page.$('app').childNodes[0];
const hero = (page) => page.text(page.$('app').querySelector('.hero-sub'));
// How often the page has looked at what is kept, from here on.
const counted = (page) => page.run(`(() => { const real = easelFetch; globalThis.__asked = []; easelFetch = (path, ...rest) => { __asked.push(path); return real(path, ...rest); }; return __asked; })()`);
const looks = (list) => list.filter((path) => path === '/api/data').length;
// What chrome.storage tells every page of Easel, the one that wrote included.
const told = (page, changes) => { for (const fn of page.storageListeners) fn(Object.fromEntries(Object.entries(changes).map(([key, newValue]) => [key, { newValue: JSON.parse(JSON.stringify(newValue)) }])), 'local'); };
const event = (page, type, more = {}) => { for (const fn of page.doc.listeners[type] || []) fn({ type, target: page.$('app').querySelector('.row'), clientX: 5, clientY: 5, buttons: 0, ...more }); };
// Another tab marks something: kept, and then told.
const markElsewhere = async (page, id) => {
  await page.run(`(async (id) => { await (await new EaselState(easelStorage()).load()).mark(id, true); })`)(id);
  told(page, { 'easel.overrides': await page.storage.kept.get('overrides') });
};

test('a minute in which nothing changed leaves the page as it is, and one that changes a time draws it', async () => {
  const page = await opened(term(NOW), { now: NOW });
  const was = first(page);
  await page.minute();
  assert.ok(first(page) === was, 'nothing changed: not drawn again');
  assert.equal(page.$('syncText').textContent, 'Updated just now');
  // Five minutes on, the bar says so, whatever happens to the lists.
  await page.advance(5 * MIN);
  await page.minute();
  assert.equal(page.$('syncText').textContent, 'Updated 5 min ago');
  // The next day the times in the lists are others.
  await page.advance(DAY);
  await page.minute();
  assert.ok(first(page) !== was);
});

test('while text on the page is selected, nothing is drawn over it, and what changed shows once it is not', async () => {
  const page = await opened(term(NOW), { now: NOW });
  const was = first(page);
  page.selection = { isCollapsed: false, containsNode: (node) => node === page.$('app'), selectAllChildren() {} };
  await markElsewhere(page, 1);
  await page.advance(200);
  await page.advance(2 * MIN);
  await page.minute();
  assert.ok(first(page) === was, 'the selection is still there');
  page.selection = null;
  await page.advance(400);
  assert.ok(first(page) !== was, 'caught up without waiting for the next minute');
  assert.ok(page.run('manualDone.has(1)'));

  // Text selected in a sheet or in the bar is none of the lists' business.
  const then = first(page);
  page.selection = { isCollapsed: false, containsNode: () => false, selectAllChildren() {} };
  await markElsewhere(page, 21);
  await page.advance(200);
  assert.ok(first(page) !== then);

  // A selection left behind does not keep the page from changing for good.
  const later = first(page);
  page.selection = { isCollapsed: false, containsNode: () => true, selectAllChildren() {} };
  await markElsewhere(page, 41);
  await page.advance(200);
  assert.ok(first(page) === later);
  for (let i = 0; i < 6; i++) await page.advance(MIN);
  assert.ok(first(page) !== later);
});

test('a click that has begun is not lost to a drawing, and neither is the row the pointer is on its way to', async () => {
  const page = await opened(term(NOW), { now: NOW });
  let was = first(page);
  event(page, 'pointerdown');
  await markElsewhere(page, 1);
  await page.advance(1000);
  assert.ok(first(page) === was, 'the button is held down');
  event(page, 'pointerup');
  await page.advance(400);
  assert.ok(first(page) !== was);

  // Moving over the lists.
  was = first(page);
  event(page, 'pointermove');
  await markElsewhere(page, 21);
  await page.advance(200);
  assert.ok(first(page) === was);
  page.run('document.elementFromPoint = () => null'); // nothing under it that has to stay in place
  await page.advance(1000);
  assert.ok(first(page) !== was, 'the pointer has come to rest');

  // Released where the page does not hear of it: the next move without a button says so.
  was = first(page);
  event(page, 'pointerdown');
  event(page, 'pointermove');
  await markElsewhere(page, 41);
  await page.advance(1500);
  assert.ok(first(page) !== was);
});

test('a click on the page is drawn at once and not looked up again; a change of another tab is', async () => {
  const page = await opened(term(NOW), { now: NOW });
  const asked = counted(page);
  const was = first(page);
  assert.equal(await page.run('setMark(1, true)'), true);
  assert.ok(first(page) !== was, 'drawn right away');
  told(page, { 'easel.overrides': await page.storage.kept.get('overrides') });
  await page.advance(200);
  assert.equal(looks(asked), 0, 'the page has just drawn that');

  // Added by hand here, then marked in another tab in the same moment.
  assert.equal(await page.run(`post('/api/custom', { courseId: 1303, name: 'Practice exam', due: '${iso(NOW + 2 * DAY)}' })`), true);
  told(page, { 'easel.custom': await page.storage.kept.get('custom') });
  await page.advance(200);
  assert.equal(looks(asked), 0);
  await markElsewhere(page, 21);
  await page.advance(200);
  assert.equal(looks(asked), 1);
  assert.ok(page.run('manualDone.has(21)'));

  // Unmarked elsewhere, added elsewhere, or anything else kept: looked at.
  await page.run(`(async () => { await (await new EaselState(easelStorage()).load()).mark(1, false); })()`);
  told(page, { 'easel.overrides': await page.storage.kept.get('overrides') });
  await page.advance(200);
  assert.equal(looks(asked), 2);
  assert.ok(!page.run('manualDone.has(1)'));
  await page.run(`(async () => { await (await new EaselState(easelStorage()).load()).addCustom({ courseId: 1303, name: 'Written elsewhere', due: '${iso(NOW + DAY)}' }); })()`);
  told(page, { 'easel.custom': await page.storage.kept.get('custom') });
  await page.advance(200);
  assert.equal(looks(asked), 3);
  assert.ok(page.rows().some((name) => name.includes('Written elsewhere')));
  told(page, { 'easel.status': await page.storage.kept.get('status') });
  await page.advance(200);
  assert.equal(looks(asked), 4);
});

test('what a Refresh writes while this page waits for it is looked at once, when it is through', async () => {
  const page = await opened(term(NOW), { now: NOW });
  let done;
  page.worker = async (m) => (m.type === 'sync' ? new Promise((resolve) => { done = resolve; }) : m.type === 'ai-status' ? { on: false } : new Promise(() => {}));
  const asked = counted(page);
  const reading = page.run('load(true)');
  await page.settle();
  told(page, { 'easel.classes': {}, 'easel.activity': [], 'easel.status': { checkedAt: iso(NOW) } });
  await page.advance(300);
  assert.equal(looks(asked), 0, 'half of it would be shown');
  // A mark set in another tab meanwhile does not wait.
  await markElsewhere(page, 21);
  await page.advance(200);
  assert.equal(looks(asked), 1);
  done({ ok: true, error: null });
  await reading;
  assert.equal(looks(asked), 2);
});

test('a tab behind another one rests, and is current as soon as it is looked at', async () => {
  const page = await opened(term(NOW), { now: NOW });
  const asked = counted(page);
  page.doc.hidden = true;
  await page.advance(30 * MIN);
  await page.minute();
  assert.equal(looks(asked), 0);
  page.doc.hidden = false;
  page.doc.dispatchEvent({ type: 'visibilitychange' });
  await page.settle();
  assert.equal(looks(asked), 1);
  assert.equal(page.$('syncText').textContent, 'Updated 30 min ago');
});

// Many assignments without a date, one of which the syllabus gives a date for.
const undated = () => ({
  snapshot: [
    course(1101, 'BIO 110C', [
      ...[1, 2, 3, 4].map((id) => ({ id, name: `Worksheet ${id}`, due_at: null })),
      { id: 5, name: 'Osmosis poster', due_at: null },
    ]),
  ], announcements: [], events: [], warnings: [],
});
test('the lists show before the search for dates is through, and never call it a day before then', async () => {
  const page = dashboardPage({ now: NOW });
  await page.setCanvas('https://school.instructure.com');
  await page.accept(undated());
  await page.saveSyllabus(1101, 'BIO 110C', 'Schedule\nThe Osmosis poster is due December 9 at 5 pm.\n');
  let sync;
  page.worker = async (m) => (m.type === 'sync' ? new Promise((resolve) => { sync = resolve; }) : m.type === 'ai-status' ? { on: false } : { ok: false });
  assert.deepEqual(page.start(), []);
  page.run('EASEL_API.options.breath = -1'); // the time is always up: one search at a time
  page.run(`globalThis.__seen = []; { const real = render; render = (calm) => { real(calm); const sub = document.querySelector('.hero-sub'); __seen.push([Boolean(data && data.searching), sub ? sub.textContent : null, document.getElementById('app').textContent]); }; }`);
  await page.settle(60);
  const seen = JSON.parse(page.run('JSON.stringify(__seen)'));
  assert.equal(seen[0][0], true, 'drawn before the search was through');
  assert.equal(seen[0][1], 'Checking your classes for due dates…');
  assert.match(seen[0][2], /Worksheet 1/);
  assert.doesNotMatch(seen[0][2], /all caught up|Nothing coming up|Nothing due|Nothing with a date/);
  assert.match(hero(page), /^Nothing due today\. Next up: Osmosis poster/);
  assert.equal(page.run('data.searching'), undefined);
  assert.equal(page.run(`data.items.filter((i) => i.found).map((i) => i.id).join()`), '5');

  // From then on the page keeps what it shows until a search is through.
  page.run('__seen.length = 0');
  sync({ ok: true, error: null });
  await page.settle(60);
  assert.ok(JSON.parse(page.run('JSON.stringify(__seen)')).every(([searching]) => !searching));
  assert.match(hero(page), /Osmosis poster/);
});
