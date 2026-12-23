// Where the keyboard is after a control has done its work and is gone, and what Undo can still bring back. Run by the
// real page scripts (test/support/dashboard-page.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { opened, dashboardPage, course, iso, DAY, HOUR } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const hw = (id, days, extra = {}) => ({ id, name: 'Homework ' + id, due_at: iso(NOW + days * DAY), ...extra });
const only = (snapshot, extra = {}) => ({ snapshot, announcements: [], events: [], warnings: [], ...extra });
const rowOf = (page, title) => page.$('app').querySelectorAll('.row').find((r) => page.text(r.querySelector('.title')).startsWith(title));
const circle = (page, title) => rowOf(page, title).querySelector('.check');
const link = (page, title) => rowOf(page, title).querySelector('.link');
const bin = (page, title) => rowOf(page, title).querySelector('.side button');
const press = async (page, el) => { el.focus(); el.click(); await page.settle(); };
const add = async (page, name, due) => {
  await page.run(`easelFetch('/api/custom', { method: 'POST', body: ${JSON.stringify(JSON.stringify({ name, courseId: 1, kind: 'graded', due: due && iso(due) }))} })`);
  await page.changed(['easel.custom']);
};
const mine = async (page) => (await page.data()).items.filter((i) => i.custom).map((i) => i.name);
const toasts = (page) => page.doc.querySelectorAll('.toast').map((t) => page.text(t));
const undoKey = async (page) => {
  page.doc.dispatchEvent({ type: 'keydown', key: 'z', metaKey: true, target: page.doc.body, preventDefault() {} });
  await page.settle();
};
// As in a browser: a button that is switched off lets go of the keyboard.
const dropDisabled = (page) => { if (page.doc.activeElement && page.doc.activeElement.disabled) page.doc.activeElement = page.doc.body; };

test('marking an item done keeps the keyboard in the list, on the row that took its place, else the one before, else the next list', async () => {
  const page = await opened(only([course(1, 'BIO 110C', [hw(11, -3), hw(12, -2), hw(13, 2), hw(14, 3), hw(15, 4)])]), { now: NOW });
  page.run('showDone = false; render()');
  await press(page, circle(page, 'Homework 11'));
  assert.equal(page.doc.activeElement, circle(page, 'Homework 12'));
  // The last of Overdue: on to Upcoming, not to the far end of the page with it.
  await press(page, circle(page, 'Homework 12'));
  assert.equal(page.doc.activeElement, circle(page, 'Homework 13'));
  await press(page, circle(page, 'Homework 14'));
  assert.equal(page.doc.activeElement, circle(page, 'Homework 15'));
  await press(page, circle(page, 'Homework 15'));
  assert.equal(page.doc.activeElement, circle(page, 'Homework 13'));
  // Undo leads back to the row.
  page.doc.querySelector('.toast button').focus();
  page.doc.querySelector('.toast button').click();
  await page.settle();
  assert.equal(page.doc.activeElement, link(page, 'Homework 15'));
  // The last one left to do: the first thing the quiet page offers.
  await press(page, circle(page, 'Homework 13'));
  await press(page, circle(page, 'Homework 15'));
  assert.ok(page.doc.activeElement.closest('section, details'));
  assert.equal(page.text(page.doc.activeElement), 'Add item');
});

test('an item marked done that stays where it is keeps the keyboard, and one put back on the list leaves it among the done ones', async () => {
  const page = await opened(only([course(1, 'BIO 110C', [hw(11, -3), hw(12, -2), hw(13, 2)])]), { now: NOW });
  page.run('showDone = true; render()');
  await press(page, circle(page, 'Homework 13'));
  assert.equal(page.doc.activeElement, circle(page, 'Homework 13'));
  await press(page, circle(page, 'Homework 11'));
  await press(page, circle(page, 'Homework 12'));
  await press(page, circle(page, 'Homework 11'));
  assert.equal(page.doc.activeElement, circle(page, 'Homework 12'));
});

test('on the page with nothing left to do, an item put back from the Done list keeps the keyboard', async () => {
  const collected = only([course(1, 'BIO 110C', [hw(11, 1), hw(12, 2)])], { events: [{ id: 9, context_code: 'course_1', title: 'Final exam', start_at: iso(NOW + 9 * DAY), all_day: false }] });
  const page = await opened(collected, { now: NOW, before: (p) => p.localStorage.setItem('cm.doneOpen', 'true') });
  await press(page, circle(page, 'Homework 11'));
  await press(page, circle(page, 'Homework 12'));
  assert.match(page.text(page.$('app').querySelector('.empty')), /^Nothing due/);
  await press(page, circle(page, 'Homework 11'));
  assert.equal(page.$('app').querySelector('.empty'), null);
  assert.equal(page.doc.activeElement, circle(page, 'Homework 11'));
});

test('time passing takes the keyboard along with the row it is on', async () => {
  const page = await opened(only([course(1, 'BIO 110C', [{ ...hw(11, 0), due_at: iso(NOW + HOUR) }, hw(12, 2)])]), { now: NOW });
  link(page, 'Homework 11').focus();
  await page.advance(2 * HOUR);
  page.run('render()');
  assert.ok(rowOf(page, 'Homework 11').closest('section').querySelector('h2.danger'));
  assert.equal(page.doc.activeElement, link(page, 'Homework 11'));
});

test('removing an item leaves the keyboard on the next row, never on its bin, and Undo brings it to the row that is back', async () => {
  const page = await opened(only([course(1, 'BIO 110C', [hw(11, 2)])]), { now: NOW });
  await add(page, 'Alpha', NOW + 3 * DAY);
  await add(page, 'Beta', NOW + 4 * DAY);
  await add(page, 'Undated', null);
  await press(page, bin(page, 'Alpha'));
  assert.equal(page.doc.activeElement, link(page, 'Beta'));
  page.doc.querySelector('.toast button').focus();
  page.doc.querySelector('.toast button').click();
  await page.settle();
  assert.equal(page.doc.activeElement, link(page, 'Alpha'));
  // The only one of its list: the nearest row that is still to do, not the foot of the page.
  await press(page, bin(page, 'Undated'));
  assert.equal(page.doc.activeElement, link(page, 'Beta'));
  await undoKey(page);
  assert.equal(page.doc.activeElement, link(page, 'Undated'));
});

test('a removal can be undone for as long as its message says, whatever is done after it', async () => {
  const page = await opened(only([course(1, 'BIO 110C', [hw(11, 2), hw(12, 3)])]), { now: NOW });
  await add(page, 'Alpha', NOW + 3 * DAY);
  await add(page, 'Beta', NOW + 4 * DAY);
  await press(page, bin(page, 'Alpha'));
  await press(page, bin(page, 'Beta'));
  await press(page, circle(page, 'Homework 11'));
  assert.equal(toasts(page).length, 3);
  assert.deepEqual(toasts(page).slice(0, 2), ['Removed: AlphaUndo', 'Removed: BetaUndo']);
  assert.match(toasts(page)[2], /Homework 11.*Undo$/);
  // Command-Z goes back one step at a time.
  await undoKey(page);
  assert.deepEqual((await page.data()).manualDone, []);
  assert.deepEqual(await mine(page), []);
  await undoKey(page);
  assert.deepEqual(await mine(page), ['Beta']);
  await undoKey(page);
  assert.deepEqual((await mine(page)).sort(), ['Alpha', 'Beta']);
  await undoKey(page);
  assert.deepEqual((await mine(page)).sort(), ['Alpha', 'Beta']);
  // Each message has its own fifteen seconds.
  await press(page, bin(page, 'Alpha'));
  await page.advance(8000);
  await press(page, bin(page, 'Beta'));
  await page.advance(8000);
  assert.deepEqual(toasts(page), ['Removed: BetaUndo']);
  await page.advance(8000);
  assert.deepEqual(toasts(page), []);
});

test('an Undo that could not be kept is offered again', async () => {
  const page = await opened(only([course(1, 'BIO 110C', [hw(11, 2)])]), { now: NOW });
  await add(page, 'Alpha', NOW + 3 * DAY);
  await press(page, bin(page, 'Alpha'));
  page.run(`globalThis.realFetch = easelFetch; easelFetch = async () => { throw new Error('Storage is full.'); }`);
  page.doc.querySelector('.toast button').focus();
  page.doc.querySelector('.toast button').click();
  await page.settle();
  assert.match(page.text(page.$('banners')), /Couldn’t bring that item back/);
  assert.deepEqual(toasts(page), ['Removed: AlphaUndo']);
  assert.equal(page.doc.activeElement, page.doc.querySelector('.toast button'));
  page.run('easelFetch = realFetch');
  await undoKey(page);
  assert.deepEqual(await mine(page), ['Alpha']);
  // The same for a mark.
  await press(page, circle(page, 'Homework 11'));
  page.run(`easelFetch = async () => { throw new Error('Storage is full.'); }`);
  await undoKey(page);
  assert.equal(toasts(page).length, 1);
  assert.match(toasts(page)[0], /Undo$/);
  page.run('easelFetch = realFetch');
  await undoKey(page);
  assert.deepEqual((await page.data()).manualDone, []);
});

test('a second click on the bin while the item is being removed asks for nothing and says nothing', async () => {
  const page = await opened(only([course(1, 'BIO 110C', [hw(11, 2)])]), { now: NOW });
  await add(page, 'Alpha', NOW + 3 * DAY);
  await add(page, 'Beta', NOW + 4 * DAY);
  const button = bin(page, 'Alpha');
  button.click();
  button.click();
  await page.settle();
  assert.equal(page.text(page.$('banners')), '');
  assert.deepEqual(toasts(page), ['Removed: AlphaUndo']);
  // The second half of a double click that meets the row that moved up.
  bin(page, 'Beta').fire('click', { detail: 2 });
  await page.settle();
  assert.deepEqual(await mine(page), ['Beta']);
});

test('Refresh and Try again give the keyboard back when Canvas has been read', async () => {
  const collected = only([course(1, 'BIO 110C', [hw(11, 2)])], { warnings: ['BIO 110C: Canvas answered 500'] });
  const page = await opened(collected, { now: NOW });
  let after = () => {};
  page.worker = async (m) => { if (m.type !== 'sync') return { ok: false }; dropDisabled(page); await after(); return { ok: true, error: null }; };
  await press(page, page.$('refresh'));
  assert.equal(page.doc.activeElement, page.$('refresh'));
  // The banner is still there: its button has it again.
  const again = () => page.find(page.$('banners'), 'button', 'Try again');
  await press(page, again());
  assert.equal(page.doc.activeElement, again());
  // It has gone with what it said: Refresh, its neighbour.
  after = async () => { collected.warnings = []; await page.accept(collected); };
  await press(page, again());
  assert.equal(page.text(page.$('banners')), '');
  assert.equal(page.doc.activeElement, page.$('refresh'));
  // Someone who went on to something else meanwhile is not called back.
  after = async () => { page.$('settings').focus(); };
  await press(page, page.$('refresh'));
  assert.equal(page.doc.activeElement, page.$('settings'));
});

test('on the first screen, an address that can’t be used leaves the keyboard in the field', async () => {
  const page = dashboardPage({ now: NOW });
  page.context.fetch = async () => { dropDisabled(page); throw new TypeError('Failed to fetch'); };
  assert.deepEqual(page.start(), []);
  await page.settle();
  const input = page.$('app').querySelector('form input');
  input.value = 'nothing.instructure.com';
  const connect = page.$('app').querySelectorAll('button').find((b) => b.getAttribute('type') === 'submit');
  await press(page, connect);
  assert.ok(page.$('app').querySelector('.form-error'));
  assert.equal(page.doc.activeElement, page.$('app').querySelector('form input'));
});
