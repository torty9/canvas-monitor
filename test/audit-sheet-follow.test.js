// An open assignment follows what Easel reads meanwhile, on the real page scripts: the deadline, the submission, a mark
// from another tab, an assignment or a class that leaves Canvas. What the student is doing in the sheet stays.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dashboardPage, course, iso, DAY, HOUR } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const lab = (over = {}) => ({ id: 11, name: 'Lab 9 report', due_at: iso(NOW + 2 * DAY), points_possible: 50, description: 'Write up the lab.', ...over });
const essay = { id: 12, name: 'Essay 2', due_at: iso(NOW + 5 * DAY), description: 'Two pages.' };
const canvas = (as, { score = 85, more = [] } = {}) => ({ snapshot: [course(1, 'BIO 101', as, { score }), ...more], announcements: [], events: [], warnings: [] });

async function sheetPage(collected, { ai = null, status = null, syllabus } = {}) {
  const page = dashboardPage({ now: NOW });
  await page.setCanvas('https://school.instructure.com');
  await page.accept(collected);
  if (ai) await page.storage.kept.set('ai', ai);
  page.worker = async (m) => (m.type === 'ai-status' && status ? status : { ok: true, error: null });
  assert.deepEqual(page.start(), []);
  await page.settle();
  // What a refresh does: the background script keeps what Canvas said, and the page hears of it.
  page.refresh = async (next) => { await page.accept(next); await page.changed(['easel.raw']); await page.settle(); };
  page.open = async (name) => { page.find(page.$('app'), '.row .link', name).click(); await page.settle(); };
  page.fact = (label) => { const f = page.sheet().querySelectorAll('.fact').find((x) => page.text(x.querySelector('.k')) === label); return f ? page.text(f.querySelector('.v')) : null; };
  page.button = (label) => page.sheet().querySelectorAll('button').find((b) => page.text(b) === label && !b.hidden) || null;
  page.todo = () => page.text(page.sheet().querySelector('.todo'));
  page.shown = (sel) => { const el = page.sheet().querySelector(sel); return Boolean(el) && !el.hidden; };
  return page;
}

test('an open assignment follows a refresh: the new deadline, the submission, and no "Mark done" for work Canvas has', async () => {
  const page = await sheetPage(canvas([lab(), essay]));
  await page.open('Lab 9 report');
  const old = page.fact('Due');
  assert.equal(page.fact('Status'), 'Not submitted');
  page.button('Mark done').focus();
  await page.refresh(canvas([lab({ name: 'Lab 9 report (revised)', due_at: iso(NOW + DAY), points_possible: 40, submission: { workflow_state: 'submitted', submitted_at: iso(NOW - HOUR) } }), essay]));
  assert.notEqual(page.fact('Due'), old);
  assert.equal(page.fact('Status'), 'Submitted');
  assert.equal(page.fact('Points'), '40');
  assert.equal(page.text(page.sheet().querySelector('h2')), 'Lab 9 report (revised)');
  assert.equal(page.button('Mark done'), null);
  assert.equal(page.shown('.sheet-foot'), false);
  assert.equal(page.doc.activeElement, page.sheet().querySelector('h2'), 'the button that held the keyboard is gone');
  // Taken back in Canvas: the mark is on offer again.
  await page.refresh(canvas([lab(), essay]));
  assert.ok(page.button('Mark done'));
  assert.equal(page.shown('.sheet-foot'), true);
});

test('a mark made in another tab shows in an open sheet', async () => {
  const page = await sheetPage(canvas([lab(), essay]));
  await page.open('Lab 9 report');
  await page.run('(async () => { await new EaselState(easelStorage()).mark(11, true); })')();
  await page.changed(['easel.overrides']);
  assert.equal(page.fact('Status'), 'Marked done');
  assert.ok(page.button('Mark not done'));
  // The button does what it says: the mark goes.
  page.button('Mark not done').click();
  await page.settle();
  assert.equal(page.fact('Status'), 'Not submitted');
});

test('what the student is doing in the sheet survives a refresh, whether it brings something new or not', async () => {
  const page = await sheetPage(canvas([lab(), essay, { id: 13, name: 'Homework 1', submission: { workflow_state: 'graded', score: 8 } }]));
  await page.open('Lab 9 report');
  const field = () => page.sheet().querySelector('.wi-in input');
  field().focus();
  field().value = '42';
  field().fire('input');
  await page.advance(300);
  const out = () => page.text(page.sheet().querySelector('.wi-out'));
  assert.match(out(), /42 of 50 points is 84%/);
  const nodes = () => ['.facts', '.todo', '.wi-in input', '.files', '.found-list', '.prompt'].map((s) => page.sheet().querySelector(s)).map((n) => n && (n.children[0] || n));
  // Nothing new: not one node is replaced, so nothing selected or read out is taken away.
  const before = nodes();
  await page.refresh(canvas([lab(), essay, { id: 13, name: 'Homework 1', submission: { workflow_state: 'graded', score: 8 } }]));
  assert.ok(nodes().every((n, i) => n === before[i]));
  assert.equal(page.doc.activeElement, field());
  // The grade of the class moved: the numbers do, the score being tried and the keyboard stay.
  const was = out();
  await page.refresh(canvas([lab(), essay, { id: 13, name: 'Homework 1', submission: { workflow_state: 'graded', score: 6 } }], { score: 60 }));
  assert.equal(field().value, '42');
  assert.equal(page.doc.activeElement, field());
  assert.match(out(), /42 of 50 points is 84%/);
  assert.notEqual(out(), was);
  // The instructions did not change, so what stands under "What you need to do" was left alone.
  assert.equal(nodes()[1], before[1]);
});

test('files being collected go on being collected through a refresh, and the keyboard stays on the button', async () => {
  const page = await sheetPage(canvas([lab(), essay]));
  let finish = null;
  page.worker = async (m) => (m.type === 'assignment-materials' ? new Promise((resolve) => { finish = () => resolve({ ok: true }); }) : { ok: true, error: null });
  await page.open('Lab 9 report');
  const btn = page.sheet().querySelectorAll('button').find((b) => /Refresh files/.test(b.textContent));
  btn.focus();
  assert.equal(btn.getAttribute('aria-disabled'), 'true', 'nothing was on file, so it collects at once');
  btn.click();
  assert.equal(page.sent.filter((m) => m.type === 'assignment-materials').length, 1);
  await page.refresh(canvas([lab({ due_at: iso(NOW + DAY) }), essay]));
  assert.equal(page.sent.filter((m) => m.type === 'assignment-materials').length, 1);
  assert.match(page.text(page.sheet().querySelector('.sheet-status')), /^Collecting/);
  finish();
  await page.settle();
  assert.equal(btn.getAttribute('aria-disabled'), null);
  assert.equal(page.doc.activeElement, btn);
});

test('an assignment that leaves Canvas while it is open: said in the sheet, nothing offered that cannot work, and back when it is back', async () => {
  const page = await sheetPage(canvas([lab(), essay]));
  await page.open('Lab 9 report');
  assert.equal(page.shown('.sheet-body > .callout') || page.shown('.callout'), false);
  await page.refresh(canvas([essay]));
  const note = () => page.sheet().querySelectorAll('.callout').find((c) => c.getAttribute('role') === 'status');
  assert.equal(note().hidden, false);
  assert.equal(page.text(note()), 'This assignment is no longer in Canvas. The details here are from the last time Easel read it.');
  assert.equal(page.fact('Status'), 'Not submitted', 'what was known stays');
  assert.deepEqual(['Mark done', 'Refresh files', 'Remove'].map((b) => page.button(b)), [null, null, null]);
  assert.equal(page.shown('a.open'), false);
  await page.refresh(canvas([lab(), essay]));
  assert.equal(note().hidden, true);
  assert.ok(page.button('Mark done') && page.button('Refresh files'));
  assert.equal(page.shown('a.open'), true);
  // Closed, it no longer listens.
  page.sheet().close();
  assert.equal((page.doc.listeners['easel-drawn'] || []).length, 0);
});

test('an added item whose class has left Canvas: no word of refreshing, and a way to remove it', async () => {
  const both = canvas([lab(), essay], { more: [course(2, 'ENG 150', [{ id: 21, name: 'Draft', due_at: iso(NOW + 3 * DAY) }])] });
  const page = await sheetPage(both);
  await page.run(`post('/api/custom', { name: 'Own exam', courseId: 2, kind: 'exam', due: '${iso(NOW + 4 * DAY)}', note: 'Room 2' }, 'x')`);
  await page.settle();
  // Open while the class leaves.
  await page.open('Own exam');
  assert.equal(page.todo(), 'You added this item, so there are no instructions for it.');
  assert.equal(page.button('Remove'), null, 'the row has one, and it can be brought back from there');
  await page.refresh(canvas([lab(), essay]));
  const check = () => {
    assert.equal(page.todo(), 'You added this item. Its class is no longer in Canvas.');
    assert.doesNotMatch(page.text(page.sheet()), /Click Refresh|can’t find/);
    assert.equal(page.fact('Status'), 'Not done yet');
    assert.match(page.text(page.sheet()), /Room 2/);
    assert.equal(page.shown('a.open'), false);
    assert.ok(page.button('Remove') && page.button('Mark done'));
  };
  check();
  page.sheet().close();
  // And opened afterwards.
  await page.open('Own exam');
  check();
  page.button('Remove').click();
  await page.settle();
  assert.equal(page.sheet(), null);
  assert.equal((await page.data()).items.some((i) => i.custom), false);
});

test('AI is on but cannot be reached: the sheet says that, not "Turn on AI"', async () => {
  const away = await sheetPage(canvas([lab(), essay]), { ai: { on: true }, status: { on: true, connected: false, provider: 'claude' } });
  await away.open('Lab 9 report');
  assert.equal(away.todo(), 'Write up the lab.Easel can’t reach Claude right now, so there’s no summary. Check AI in Settings');
  assert.equal(away.sheet().querySelector('.ai-note a').getAttribute('href'), 'settings.html#ai');
  const off = await sheetPage(canvas([lab(), essay]), { ai: { on: false }, status: { on: false } });
  await off.open('Lab 9 report');
  assert.equal(off.todo(), 'Write up the lab.Turn on AI for a short summary');
});

test('"Try again" under a summary that failed keeps the keyboard in place', async () => {
  const page = await sheetPage(canvas([lab(), essay]), { ai: { on: true }, status: { on: true, connected: true, provider: 'claude' } });
  let fail = true;
  const other = page.worker;
  page.worker = async (m) => (m.type !== 'api' || !/summary$/.test(m.path) ? other(m) : fail ? { status: 200, body: { error: 'Claude is busy.' } }
    : { status: 200, body: { summary: 'A lab report.', steps: ['Write it'] } });
  await page.open('Lab 9 report');
  assert.match(page.todo(), /Couldn’t write a summary\. Claude is busy\. Try again$/);
  const again = () => page.find(page.sheet().querySelector('.todo'), 'button', 'Try again');
  again().focus();
  again().click();
  await page.settle();
  assert.equal(page.doc.activeElement, again(), 'failed again: on the new button');
  fail = false;
  again().click();
  await page.settle();
  assert.equal(page.doc.activeElement, page.sheet().querySelector('.todo'));
  assert.match(page.todo(), /^A lab report\./);
});

test('an assignment that could not be opened is not said to have no instructions', async () => {
  const page = await sheetPage(canvas([lab(), essay]));
  const real = page.run('easelFetch');
  page.run('(f) => { easelFetch = f; }')(async (path, options) => (/\/prompt$/.test(path)
    ? { ok: false, status: 400, json: async () => ({ error: 'Couldn’t open this assignment.' }) } : real(path, options)));
  await page.open('Lab 9 report');
  assert.equal(page.todo(), 'Couldn’t open this assignment.');
});

test('an item the student added is past once its time is over, not overdue, and nothing is said of Canvas', async () => {
  const page = await sheetPage(canvas([lab(), { ...essay, due_at: iso(NOW - HOUR) }]));
  await page.run(`post('/api/custom', { name: 'Own exam', courseId: 1, kind: 'exam', due: '${iso(NOW + HOUR / 2)}', note: 'Room 2' }, 'x')`);
  await page.settle();
  const late = () => page.sheet().querySelectorAll('.fact .late').length;
  await page.open('Own exam');
  assert.equal(page.fact('Status'), 'Not done yet');
  // Its time passes while the sheet is open.
  await page.advance(HOUR);
  await page.minute();
  assert.equal(page.fact('Status'), 'Past');
  assert.equal(late(), 0);
  const words = [page.sheet().querySelector('.facts'), page.sheet().querySelector('.todo'), page.sheet().querySelector('.sheet-status')].map((el) => page.text(el)).join(' ');
  assert.doesNotMatch(words, /Canvas|[Oo]verdue/);
  assert.match(words, /You added this item, so there are no instructions for it\./);
  page.button('Mark done').click();
  await page.settle();
  assert.equal(page.fact('Status'), 'Marked done');
  page.sheet().close();
  await page.settle();
  // Work from Canvas stays what it was.
  await page.open('Essay 2');
  assert.equal(page.fact('Status'), 'Overdue');
  assert.equal(late(), 1);
});
