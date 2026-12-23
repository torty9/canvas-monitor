// Add item, run by the real page scripts (test/support/dashboard-page.js): what the form refuses and says, what it
// keeps from one opening to the next, and how the student learns that the item is there.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { opened, term, course } = require('./support/dashboard-page');

// A Thursday morning, by the clock of whoever runs this.
const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const field = (page, id) => page.$('add-' + id);
const button = (page) => page.sheet().querySelectorAll('button').find((b) => b.getAttribute('type') === 'submit');
const type = (page, id, value) => { field(page, id).value = value; field(page, id).fire('input'); };
const submit = async (page) => { button(page).click(); await page.settle(); };
const mine = async (page) => (await page.data()).items.filter((i) => i.custom);
const toast = (page) => page.text(page.doc.querySelector('.toast'));
const open = async (page) => { page.$('add').focus(); page.$('add').click(); await page.settle(); };
// The line under the form, only when it can be seen.
const said = (page) => { const line = page.sheet().querySelector('.form-error'); return line.hidden ? null : page.text(line); };
const rowOf = (page, title) => page.$('app').querySelectorAll('.row').find((r) => page.text(r.querySelector('.title')).startsWith(title));

test('Add item with no name says so where it can be seen, points the field at it, and is quiet again once something is typed', async () => {
  const page = await opened(term(NOW), { now: NOW });
  await open(page);
  type(page, 'name', '   ');
  await submit(page);
  assert.equal(said(page), 'Enter a name for the item.');
  assert.equal(field(page, 'name').getAttribute('aria-invalid'), 'true');
  assert.equal(field(page, 'name').getAttribute('aria-describedby'), page.sheet().querySelector('.form-error').id);
  assert.equal(page.doc.activeElement, field(page, 'name'));
  type(page, 'name', 'F');
  assert.equal(said(page), null);
  assert.equal(field(page, 'name').getAttribute('aria-invalid'), null);
  assert.equal(field(page, 'name').getAttribute('aria-describedby'), null);
  // Nor is an old message still there the next time.
  type(page, 'name', '');
  await submit(page);
  page.sheet().close();
  await open(page);
  assert.equal(said(page), null);
  assert.equal(field(page, 'name').getAttribute('aria-invalid'), null);
  assert.deepEqual(await mine(page), []);
});

test('a date without a time is not thrown away: Add item asks for the time and keeps nothing until then', async () => {
  const page = await opened(term(NOW), { now: NOW });
  await open(page);
  type(page, 'name', 'Final exam');
  // What Chrome says of a field that is half filled in: no value, and that it can't read what is there.
  field(page, 'when').validity = { badInput: true };
  await submit(page);
  assert.equal(said(page), 'Enter a date and a time, or clear the field.');
  assert.equal(field(page, 'when').getAttribute('aria-invalid'), 'true');
  assert.match(field(page, 'when').getAttribute('aria-describedby'), /add-error/);
  assert.equal(page.doc.activeElement, field(page, 'when'));
  assert.deepEqual(await mine(page), []);
  // Completed, it is kept as typed; the field has its own help back.
  field(page, 'when').validity = { badInput: false };
  type(page, 'when', '2026-12-10T09:30');
  assert.equal(field(page, 'when').getAttribute('aria-describedby'), 'add-when-help');
  await submit(page);
  assert.equal((await mine(page))[0].due, new Date(2026, 11, 10, 9, 30).toISOString());
  // Left empty, an item without a date is fine.
  await open(page);
  type(page, 'name', 'Oral exam');
  await submit(page);
  assert.equal((await mine(page)).find((i) => i.name === 'Oral exam').due, null);
});

test('a year of two digits is this century’s, one that makes no sense is refused, and the button always comes back', async () => {
  const page = await opened(term(NOW), { now: NOW });
  await open(page);
  type(page, 'name', 'Final exam');
  for (const wrong of ['202609-12-10T03:00', '2062-12-10T09:30', '0126-12-10T09:30', '2024-12-31T09:30']) {
    type(page, 'when', wrong);
    await submit(page);
    assert.equal(said(page), 'Enter a year from 2025 to 2031.', wrong);
    assert.equal(button(page).disabled, false, wrong);
    assert.equal(page.text(button(page)), 'Add', wrong);
  }
  assert.deepEqual(await mine(page), []);
  type(page, 'when', '0026-12-10T09:30');
  await submit(page);
  assert.equal(page.sheet(), null);
  assert.equal((await mine(page))[0].due, new Date(2026, 11, 10, 9, 30).toISOString());
  // The edges are in.
  for (const year of [2025, 2031]) {
    await open(page);
    type(page, 'name', 'Year ' + year);
    type(page, 'when', year + '-06-10T09:30');
    await submit(page);
    assert.equal(page.sheet(), null);
  }
  assert.equal((await mine(page)).length, 3);
});

test('the button of Add item comes back after an item that could not be kept, with what was typed', async () => {
  const page = await opened(term(NOW), { now: NOW });
  await open(page);
  type(page, 'name', 'Final exam');
  page.run(`globalThis.realFetch = easelFetch; easelFetch = async () => { document.activeElement = document.body; throw new Error('Storage is full.'); }`);
  await submit(page);
  assert.equal(said(page), 'Couldn’t add that. Storage is full.');
  assert.equal(button(page).disabled, false);
  assert.equal(page.doc.activeElement, button(page));
  assert.equal(field(page, 'name').value, 'Final exam');
  page.run('easelFetch = realFetch');
  await submit(page);
  assert.equal((await mine(page)).length, 1);
});

test('an item that was added is confirmed by name, and Show leads to it from another tab, a hidden class, or a filter', async () => {
  const page = await opened(term(NOW), { now: NOW });
  page.$('tab-classes').click();
  await page.settle();
  await open(page);
  type(page, 'name', 'Oral exam');
  await submit(page);
  assert.equal(toast(page), 'Added: Oral examShow');
  page.doc.querySelector('.toast button').click();
  await page.settle();
  assert.equal(page.$('tab-todo').getAttribute('aria-selected'), 'true');
  assert.equal(page.doc.activeElement, rowOf(page, 'Oral exam').querySelector('.link'));

  // The class is switched off, and one of the numbers filters the page.
  page.find(page.$('app'), '.chip', 'HIS 315K').click();
  await page.settle();
  page.$('app').querySelectorAll('.stat').find((s) => /Overdue/.test(page.text(s))).click();
  await page.settle();
  await open(page);
  type(page, 'name', 'Museum report');
  field(page, 'course').value = '1202';
  type(page, 'when', '2026-12-10T09:30');
  await submit(page);
  assert.equal(toast(page), 'Added: Museum report. HIS 315K is hidden on To Do.Show');
  assert.equal(rowOf(page, 'Museum report'), undefined);
  page.doc.querySelector('.toast button').click();
  await page.settle();
  assert.equal(page.doc.activeElement, rowOf(page, 'Museum report').querySelector('.link'));
  assert.equal(page.localStorage.getItem('cm.hiddenCourses'), '[]');

  // "Show" is not an Undo: Ctrl+Z leaves the item alone.
  await open(page);
  type(page, 'name', 'Kept');
  await submit(page);
  page.doc.dispatchEvent({ type: 'keydown', key: 'z', ctrlKey: true, target: page.doc.body, preventDefault() {} });
  await page.settle();
  assert.ok(rowOf(page, 'Kept'));
  assert.equal(toast(page), 'Added: KeptShow');
});

test('Add item starts over for another item, and keeps what was typed for the same one', async () => {
  const collected = term(NOW);
  collected.events = [];
  const page = await opened(collected, { now: NOW });
  // Extra credit is not carried into the next item.
  await open(page);
  type(page, 'name', 'Bonus reading');
  field(page, 'kind').value = 'extra';
  type(page, 'when', '2026-12-09T09:00');
  await submit(page);
  await open(page);
  assert.deepEqual([field(page, 'name').value, field(page, 'kind').value, field(page, 'when').value], ['', 'graded', '']);
  // Half typed, then cancelled: still there under the same button.
  type(page, 'name', 'Quiz makeup');
  field(page, 'kind').value = 'extra';
  type(page, 'when', '2026-12-04T09:00');
  page.sheet().close();
  await open(page);
  assert.deepEqual([field(page, 'name').value, field(page, 'kind').value, field(page, 'when').value], ['Quiz makeup', 'extra', '2026-12-04T09:00']);
  page.sheet().close();
  // Opened for a part of the grade that has nothing posted: none of that is this item's.
  const gap = () => page.$('app').querySelectorAll('.plain button').find((b) => /Exams/.test(b.getAttribute('aria-label')));
  gap().click();
  assert.deepEqual([field(page, 'name').value, field(page, 'course').value, field(page, 'kind').value, field(page, 'when').value], ['Exams', '1101', 'graded', '']);
  // Cancelled with a date and opened again for the same part: the date is its own.
  type(page, 'when', '2026-12-14T09:00');
  page.sheet().close();
  gap().click();
  assert.equal(field(page, 'when').value, '2026-12-14T09:00');
  page.sheet().close();
  // The ordinary button: the suggested name is not the student's.
  await open(page);
  assert.deepEqual([field(page, 'name').value, field(page, 'when').value], ['', '']);
  page.sheet().close();
  // A name the student changed is.
  gap().click();
  type(page, 'name', 'Exam 3, room 2.224');
  page.sheet().close();
  await open(page);
  assert.equal(field(page, 'name').value, 'Exam 3, room 2.224');
});

test('closing Add item gives the keyboard back to the button it was opened with, also when the page was drawn again behind it', async () => {
  const collected = term(NOW);
  collected.events = [];
  const page = await opened(collected, { now: NOW });
  const gap = () => page.$('app').querySelectorAll('.plain button').find((b) => /Exams/.test(b.getAttribute('aria-label')));
  const first = gap();
  first.focus();
  first.click();
  page.run('render()');
  // Chrome gives it to the button that opened the sheet, which is no longer in the page.
  page.doc.activeElement = page.doc.body;
  page.sheet().close();
  assert.notEqual(gap(), first);
  assert.equal(page.doc.activeElement, gap());
  // Chrome may still name the field of the sheet that is closed, which is not on the screen any more.
  gap().click();
  field(page, 'name').getClientRects = () => [];
  page.sheet().close();
  assert.equal(page.doc.activeElement, gap());
  delete field(page, 'name').getClientRects;
  // Once the item is there, so is the date, and the part is not listed any more: the button in the bar.
  gap().click();
  type(page, 'when', '2026-12-14T09:00');
  page.doc.activeElement = page.doc.body;
  await submit(page);
  assert.equal(gap(), undefined);
  assert.equal(page.doc.activeElement, page.$('add'));
});

test('of two classes whose long numbers differ only at the end, the item goes to the one that was chosen', async () => {
  // As a partner school's classes are numbered: too large for a number, so Easel keeps them as text.
  const t = term(NOW);
  t.snapshot.push(course('102300000000012345', 'PHY 9'), course('102300000000012346', 'PHY 9L'));
  const page = await opened(t, { now: NOW });
  await open(page);
  type(page, 'name', 'Lab quiz');
  field(page, 'course').value = '102300000000012346';
  await submit(page);
  assert.deepEqual((await mine(page)).map((i) => [i.name || i.title, i.courseId]), [['Lab quiz', '102300000000012346']]);
});
