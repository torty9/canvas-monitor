// What To Do says of the lists it shows: the student's own items once they are over, a class that is switched off, and
// the numbers that filter the page.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { opened, term, course, iso, DAY, HOUR } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const hw = (id, days, extra = {}) => ({ id, name: 'Homework ' + id, due_at: iso(NOW + days * DAY), ...extra });
const only = (snapshot, extra = {}) => ({ snapshot, announcements: [], events: [], warnings: [], ...extra });
const section = (page, heading) => page.$('app').querySelectorAll('section').find((s) => (page.text(s.querySelector('h2')) || '').startsWith(heading)) || null;
const titles = (page, heading) => { const s = section(page, heading); return s && s.querySelectorAll('.row').map((r) => page.text(r.querySelector('.title'))); };
const hint = (page, heading) => page.text(section(page, heading).querySelector('.hint'));
const count = (page, heading) => page.text(section(page, heading).querySelector('.count'));
const hero = (page) => page.text(page.$('app').querySelector('.hero-sub'));
const rowOf = (page, title) => page.$('app').querySelectorAll('.row').find((r) => page.text(r.querySelector('.title')).startsWith(title));
const add = async (page, name, courseId, due, kind = 'graded') => {
  await page.run(`easelFetch('/api/custom', { method: 'POST', body: ${JSON.stringify(JSON.stringify({ name, courseId, kind, due: due && iso(due) }))} })`);
  await page.changed(['easel.custom']);
};
const announced = async (page) => { await page.advance(100); return page.$('say').textContent; };

test('an exam the student added is not overdue once it is over: it is under Past, until it is marked done or removed', async () => {
  const page = await opened(only([course(1, 'BIO 110C', [hw(11, -2), hw(12, 2)])]), { now: NOW });
  await add(page, 'Exam 3', 1, NOW - HOUR);
  await add(page, 'Bonus talk', 1, NOW - 2 * DAY, 'extra');
  assert.equal(hero(page), '1 overdue. Next up: Homework 12, due in 2 days.');
  assert.deepEqual(titles(page, 'Overdue'), ['Homework 11']);
  assert.deepEqual(titles(page, 'Past'), ['Bonus talkExtra credit', 'Exam 3']);
  assert.doesNotMatch(page.text(section(page, 'Past')), /Canvas/);
  assert.equal(section(page, 'Past').querySelectorAll('.late, .soon').length, 0);
  assert.equal(page.text(page.$('count-todo')).replace(/\D/g, ''), '2');
  // Marked done, it waits with the others that are; back on the list, it is under Past again.
  rowOf(page, 'Exam 3').querySelector('.check').click();
  await page.settle();
  assert.deepEqual(titles(page, 'Marked done'), ['Exam 3Marked done']);
  assert.equal(hint(page, 'Marked done'), 'You marked these done.');
  rowOf(page, 'Homework 11').querySelector('.check').click();
  await page.settle();
  assert.equal(hint(page, 'Marked done'), 'You marked these done. Canvas doesn’t show them as submitted yet.');
  page.doc.querySelector('.toast button').click();
  await page.settle();
  rowOf(page, 'Exam 3').querySelector('.check').click();
  await page.settle();
  assert.deepEqual(titles(page, 'Past'), ['Bonus talkExtra credit', 'Exam 3']);
  rowOf(page, 'Exam 3').querySelector('.side button').click();
  await page.settle();
  assert.deepEqual(titles(page, 'Past'), ['Bonus talkExtra credit']);
  // A number that filters the page leaves it out.
  page.$('app').querySelectorAll('.stat').find((s) => /Overdue/.test(page.text(s))).click();
  await page.settle();
  assert.equal(section(page, 'Past'), null);
});

test('something of the student’s that is over does not keep To Do from being all caught up', async () => {
  const page = await opened(only([course(1, 'BIO 110C', [], { score: 90 })]), { now: NOW });
  await add(page, 'Exam 3', 1, NOW - HOUR);
  assert.equal(hero(page), 'You’re all caught up.');
  assert.deepEqual(titles(page, 'Past'), ['Exam 3']);
});

test('under No due date, Canvas is only spoken of when something of Canvas is listed', async () => {
  const page = await opened(only([course(1, 'BIO 110C', [hw(11, 2)]), course(2, 'HIS 315K', [{ id: 22, name: 'Reading journal', due_at: null }])]), { now: NOW });
  await add(page, 'Oral exam', 1, null);
  assert.deepEqual(titles(page, 'No due date'), ['Oral exam', 'Reading journal']);
  assert.equal(count(page, 'No due date'), '2 to do');
  assert.equal(hint(page, 'No due date'), 'Canvas has no date for these. Check the syllabus.');
  page.find(page.$('app'), '.chip', 'HIS 315K').click();
  await page.settle();
  assert.deepEqual(titles(page, 'No due date'), ['Oral exam']);
  assert.equal(section(page, 'No due date').querySelector('.hint'), null);
  assert.equal(count(page, 'No due date'), '1 to do');
  page.find(page.$('app'), '.chip', 'HIS 315K').click();
  page.find(page.$('app'), '.chip', 'BIO 110C').click();
  await page.settle();
  assert.equal(count(page, 'No due date'), '1 not submitted');
});

test('with a class switched off To Do is never the all-clear: it names the class and offers to show it', async () => {
  const three = () => only([course(1, 'BIO 110C', [hw(11, -2), hw(12, 1)]), course(2, 'HIS 315K', [], { score: 90 }), course(3, 'M 408D', [], { score: 90 })]);
  const hide = (ids) => (p) => p.localStorage.setItem('cm.hiddenCourses', JSON.stringify(ids));
  let page = await opened(three(), { now: NOW, before: hide([1, 77]) });
  const card = () => page.$('app').querySelector('.empty');
  assert.equal(hero(page), 'Nothing due in the classes shown.');
  assert.equal(page.text(card()), 'BIO 110C is hiddenWhat’s due there isn’t on this page.Show all classes');
  assert.ok(card().querySelector('.orb').classList.contains('neutral'));
  assert.doesNotMatch(page.text(page.$('app').querySelector('section')), /Rate Easel|caught up/);
  page.find(card(), 'button', 'Show all classes').focus();
  page.find(card(), 'button', 'Show all classes').click();
  await page.settle();
  assert.match(hero(page), /^1 overdue\./);
  // Kept for the next visit, without touching a class of another Canvas; the keyboard is on the first thing now listed.
  assert.equal(page.localStorage.getItem('cm.hiddenCourses'), '[77]');
  assert.equal(page.doc.activeElement, rowOf(page, 'Homework 11').querySelector('.check'));
  assert.equal(await announced(page), 'Showing all classes.');

  page = await opened(three(), { now: NOW, before: hide([1, 2, 3]) });
  assert.equal(hero(page), 'All your classes are hidden.');
  assert.match(page.text(card()), /^All classes are hidden/);
  page = await opened(three(), { now: NOW, before: hide([1, 2]) });
  assert.match(page.text(card()), /^BIO 110C and HIS 315K are hidden/);
  // Something left without a date: the sentence is about the classes shown there too.
  page = await opened(only([course(1, 'BIO 110C', [hw(11, -2)]), course(2, 'HIS 315K', [{ id: 22, name: 'Reading journal', due_at: null }])]), { now: NOW, before: hide([1]) });
  assert.equal(hero(page), 'Nothing with a date is left to do in the classes shown.');
  assert.match(page.text(card()), /Canvas lists no upcoming graded work in the classes shown\./);
  // The real all-clear is as it was.
  page = await opened(only([course(2, 'HIS 315K', [], { score: 90 })]), { now: NOW });
  assert.equal(hero(page), 'You’re all caught up.');
  assert.match(page.text(card()), /^Nothing due.*Rate Easel$/);
  assert.equal(card().querySelector('.orb').classList.contains('neutral'), false);
});

test('a number that filters To Do says aloud what is shown now, and so does the way back', async () => {
  const page = await opened(term(NOW), { now: NOW });
  const stat = (label) => page.$('app').querySelectorAll('.stat').find((s) => page.text(s).includes(label));
  const press = async (el) => { el.focus(); el.click(); return announced(page); };
  assert.equal(await press(stat('Overdue')), 'Showing 1 overdue.');
  assert.equal(await press(stat('Next 7 days')), 'Showing 3 due in the next 7 days.');
  assert.equal(await press(stat('Next 7 days')), 'Showing everything.');
  assert.equal(await press(stat('Overdue')), 'Showing 1 overdue.');
  // "Show everything" goes away with the filter: the keyboard is on the number that had set it.
  assert.equal(await press(page.find(page.$('app'), '.only button', 'Show everything')), 'Showing everything.');
  assert.equal(page.doc.activeElement, stat('Overdue'));
});
