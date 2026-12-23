// The messages at the foot of the page: the row that has the keyboard stays clear of them, and they stand in a part of the page that has a name.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { opened, course, iso, DAY } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const hw = (id, days) => ({ id, name: `Homework ${id}`, due_at: iso(NOW + days * DAY) });
const canvas = (more = []) => ({ snapshot: [course(1, 'BIO 101', [hw(11, 2), hw(12, 3), hw(13, 4)]), ...more], announcements: [], events: [], warnings: [] });

// A window 844px high: the messages are 60px high at its foot, and the row that has the keyboard is where the test puts it.
async function withRow(top, collected = canvas()) {
  const page = await opened(collected, { now: NOW, narrow: true });
  page.dom.Node.prototype.getBoundingClientRect = function () {
    return this.classList.contains('toasts') ? { left: 16, right: 374, top: 756, bottom: 816 } : { left: 20, right: 370, top, bottom: top + 66 };
  };
  return page;
}
const check = (page, name) => page.$('app').querySelectorAll('.row').find((r) => page.text(r).includes(name)).querySelector('.check');

test('a row marked done with the keyboard: the one that takes its place is scrolled clear of the message', async () => {
  for (const [top, by] of [[720, [42]], [600, []], [830, []]]) {
    const page = await withRow(top);
    page.doc.ring = true;
    check(page, 'Homework 11').focus();
    check(page, 'Homework 11').click();
    await page.settle();
    assert.equal(page.doc.querySelectorAll('.toast').length, 1);
    assert.deepEqual(page.scrolled, by, `a row at ${top}`);
  }
});

test('marked done with the mouse, the rows stay where they are under it', async () => {
  const page = await withRow(720);
  check(page, 'Homework 11').focus();
  check(page, 'Homework 11').click();
  await page.settle();
  assert.deepEqual(page.scrolled, []);
});

test('after Remove in a sheet the row that gets the keyboard is clear of the message', async () => {
  const eng = course(2, 'ENG 150', [{ id: 21, name: 'Draft', due_at: iso(NOW + 3 * DAY) }]);
  const page = await withRow(720, canvas([eng]));
  await page.run(`post('/api/custom', { name: 'Own exam', courseId: 2, kind: 'exam', due: '${iso(NOW + 3 * DAY)}' }, 'x')`);
  await page.accept(canvas());
  await page.changed(['easel.raw']);
  await page.settle();
  page.find(page.$('app'), '.row .link', 'Own exam').click();
  await page.settle();
  page.sheet().querySelectorAll('button').find((b) => page.text(b) === 'Remove').click();
  await page.settle();
  assert.equal(page.sheet(), null);
  assert.ok(page.$('app').contains(page.doc.activeElement));
  assert.deepEqual(page.scrolled, [42]);
});

test('the messages are a part of the page with a name, and it goes with the last of them', async () => {
  const page = await withRow(300);
  const place = () => page.doc.querySelector('.toasts');
  page.run(`toast('Saved')`);
  assert.deepEqual([place().getAttribute('role'), place().getAttribute('aria-label')], ['region', 'Messages']);
  await page.advance(7000);
  assert.equal(place(), null);
  page.run(`toast('Removed: Alpha', 'Undo', () => {}, { keep: true })`);
  page.run(`toast('Saved')`);
  assert.equal(place().children.length, 2);
  await page.advance(7000);
  assert.equal(place().children.length, 1);
  // In a sheet the message is part of the sheet.
  await page.advance(20000);
  page.find(page.$('app'), '.row .link', 'Homework 12').click();
  await page.settle();
  page.run(`toast('Saved')`);
  assert.ok(page.sheet().querySelector('.toast'));
  assert.equal(place(), null);
  await page.advance(7000);
  assert.ok(page.sheet(), 'the sheet stays');
});
