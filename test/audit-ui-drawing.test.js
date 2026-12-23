// The dashboard draws what was asked for even while text on it is selected, counts an announcement as seen only once
// it is on the page, stays as it is while nothing but the time since the last read changes, and reads an answer out
// one item after the other.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { opened, dashboardPage, term, course, iso, DAY, HOUR } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const MIN = 60e3;
const first = (page) => page.$('app').childNodes[0];
const select = (page) => { page.selection = { isCollapsed: false, containsNode: (node) => node === page.$('app'), selectAllChildren() {} }; };
const ann = (id, at, title) => ({ id, context_code: 'course_1', title, posted_at: iso(at), text: 'The exam is on December 9.', html_url: `https://school.instructure.com/courses/1/discussion_topics/${id}` });
const canvas = (work, announcements = []) => ({ snapshot: [course(1, 'BIO 101', work.map(([id, name, days]) => ({ id, name, due_at: iso(NOW + days * DAY) })), { score: 90 })], announcements, events: [], warnings: [] });

test('Refresh shows what it brought, also when text on the page is still selected', async () => {
  const page = await opened(canvas([[11, 'Homework 1', 2]]), { now: NOW });
  page.worker = async (m) => {
    if (m.type !== 'sync') return { on: false };
    await page.accept(canvas([[11, 'Homework 1', 2], [12, 'New quiz', 3]]));
    return { ok: true, error: null };
  };
  select(page);
  page.$('refresh').click();
  await page.settle();
  assert.ok(page.rows().some((name) => name.includes('New quiz')), 'the new quiz is there without letting go of the text');
});

test('an announcement that came with a drawing that was put off is still new', async () => {
  const page = await opened(canvas([[11, 'Homework 1', 2]], [ann(501, NOW - HOUR, 'Welcome')]), { now: NOW });
  page.$('tab-updates').click();
  await page.settle();
  const before = page.localStorage.getItem('cm.updatesSeen');
  select(page);
  await page.advance(10 * MIN);
  await page.accept(canvas([[11, 'Homework 1', 2]], [ann(502, NOW + 5 * MIN, 'Exam moved'), ann(501, NOW - HOUR, 'Welcome')]));
  await page.changed(['easel.raw']);
  assert.ok(!page.$('app').textContent.includes('Exam moved'), 'not drawn over the selection');
  assert.equal(page.localStorage.getItem('cm.updatesSeen'), before);
  page.$('tab-todo').click();
  await page.settle();
  assert.equal(page.$('tab-updates').getAttribute('aria-label'), 'Updates, 1 new');
  // Looked at with nothing selected, it is seen.
  page.selection = null;
  page.$('tab-updates').click();
  await page.settle();
  assert.ok(page.$('app').textContent.includes('Exam moved'));
  page.$('tab-todo').click();
  await page.settle();
  assert.equal(page.$('tab-updates').getAttribute('aria-label'), 'Updates');
});

test('the minutes since the last read of Canvas go on without the page being drawn again', async () => {
  const page = await opened(canvas([[11, 'Homework 1', 4]]), { now: NOW });
  const was = first(page);
  const foot = () => page.text(page.$('app').querySelector('footer .read'));
  assert.equal(foot(), 'Updated just now');
  for (let i = 1; i <= 5; i++) {
    await page.advance(MIN);
    await page.minute();
    assert.equal(foot(), `Updated ${i} min ago`);
  }
  assert.ok(first(page) === was, 'five minutes, and nothing else has changed');

  // The same in the card that says that nothing is due.
  const clear = await opened(canvas([]), { now: NOW });
  const card = first(clear);
  await clear.advance(5 * MIN);
  await clear.minute();
  assert.ok(first(clear) === card);
  assert.match(clear.text(clear.$('app').querySelector('.empty')), /Updated 5 minutes ago\. /);
});

test('the first screen of a Canvas that can’t be read keeps the keyboard where it is', async () => {
  const page = dashboardPage({ now: NOW });
  await page.setCanvas('https://school.instructure.com');
  let done;
  page.worker = async (m) => (m.type === 'sync' ? new Promise((resolve) => { done = resolve; }) : { on: false });
  assert.deepEqual(page.start(), []);
  await page.settle();
  const link = () => page.find(page.$('app'), 'button', 'Use a different Canvas link');
  const card = page.$('app').querySelector('.setup');
  link().focus();
  await page.minute();
  assert.ok(page.$('app').querySelector('.setup') === card, 'the same words are left alone');
  assert.ok(page.doc.activeElement === link());
  // Other words: the link is another one, and has the keyboard.
  page.run(`data = { ...data, error: 'Canvas answered 500.' }; render(true)`);
  assert.match(page.text(page.$('app').querySelector('h1')), /^Couldn’t read school\.instructure\.com yet$/);
  assert.ok(page.doc.activeElement === link());
  done({ ok: true, error: null });
});

test('Return pressed twice to connect does not give the connection up again', async () => {
  const page = dashboardPage({ now: NOW });
  page.worker = async (m) => (m.type === 'sync' ? new Promise(() => {}) : { on: false });
  assert.deepEqual(page.start(), []);
  await page.settle();
  page.$('setup-canvas').focus();
  // Connected: the card that says so takes the place of the form.
  await page.setCanvas('https://school.instructure.com');
  await page.run('load(false)');
  assert.match(page.text(page.$('app').querySelector('h1')), /^Reading school\.instructure\.com…$/);
  assert.notEqual(page.text(page.doc.activeElement), 'Use a different Canvas link');
});

test('the keyboard goes back to the bar without the page being scrolled to its top', async () => {
  const page = await opened(term(NOW), { now: NOW });
  const how = (id) => { const seen = []; const el = page.$(id); const focus = el.focus.bind(el); el.focus = (options) => { seen.push(options); focus(options); }; return seen; };
  const refresh = how('refresh');
  page.$('refresh').focus();
  refresh.length = 0;
  // Chrome takes the keyboard from a button that is switched off.
  page.worker = async (m) => { if (m.type === 'sync') page.doc.activeElement = page.doc.body; return m.type === 'sync' ? { ok: true, error: null } : { on: false }; };
  page.$('refresh').click();
  await page.settle();
  assert.deepEqual(refresh.map((o) => o && o.preventScroll), [true]);
  const ask = how('ask');
  page.run('setChatOpen(true); setChatOpen(false)');
  assert.deepEqual(ask.map((o) => o && o.preventScroll), [true]);
});

test('an answer is read out with a stop between its items and a space between its lines', async () => {
  const page = await opened(term(NOW), { now: NOW });
  const said = (text) => page.run(`((text) => { const el = h('div', {}); fillAnswer(el, { text }); return aloud(el); })`)(text);
  assert.equal(said('Two things are due:\n\n- **Problem set 5**\n- Essay 2, on Sunday.\n\nStart with the first.'), 'Two things are due: Problem set 5. Essay 2, on Sunday. Start with the first.');
  assert.equal(said('First line\nsecond line'), 'First line second line');
});
