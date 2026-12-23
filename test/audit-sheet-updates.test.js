// Updates: an announcement counts as new until it has been on a page somebody was looking at, class by class,
// and a summary written by AI says so to a screen reader.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { opened, course, iso, plain, DAY, HOUR } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const SEEN = 'cm.updatesSeen';
const ann = (id, classId, at, title = 'Quiz moved') => ({ id, context_code: `course_${classId}`, title, posted_at: iso(at), text: 'The quiz is due Friday at 5pm now.', html_url: `https://school.instructure.com/courses/${classId}/discussion_topics/${id}` });
const canvas = (announcements) => ({ snapshot: [course(1, 'BIO 101', [{ id: 11, name: 'Homework 1', due_at: iso(NOW + 2 * DAY) }]), course(2, 'ENG 150', [{ id: 21, name: 'Draft', due_at: iso(NOW + 3 * DAY) }])], announcements, events: [], warnings: [] });
const show = async (page, view) => { page.$('tab-' + view).click(); await page.settle(); };
const badge = (page) => page.text(page.$('count-updates'));
const seen = (page) => JSON.parse(page.localStorage.getItem(SEEN));
const readAt = async (page) => new Date((await page.data()).fetchedAt).toISOString();
const chip = async (page, code) => { page.find(page.$('app'), '.chip', code).click(); await page.settle(); };

test('what is posted after the last read of Canvas is still new, however long Updates was open', async () => {
  const page = await opened(canvas([ann(501, 1, NOW - 5 * HOUR)]), { now: NOW });
  assert.equal(badge(page), '1');
  await show(page, 'updates');
  const read = await readAt(page);
  assert.deepEqual(seen(page), { 1: read, 2: read });
  // Five hours on, Canvas not read since. One was posted in between, and comes with the next read.
  await page.advance(5 * HOUR);
  await page.minute();
  assert.deepEqual(seen(page), { 1: read, 2: read }, 'the clock alone moves nothing');
  await show(page, 'todo');
  await page.accept(canvas([ann(501, 1, NOW - 5 * HOUR), ann(502, 1, NOW + 3 * HOUR, 'Class is cancelled')]));
  await page.changed(['easel.raw']);
  assert.equal(badge(page), '1');
  assert.equal(page.$('tab-updates').getAttribute('aria-label'), 'Updates, 1 new');
});

test('a tab in the background, open on Updates, marks nothing as seen, and shows the number until it is looked at', async () => {
  const page = await opened(canvas([]), { now: NOW });
  await show(page, 'updates');
  const before = seen(page);
  page.doc.hidden = true;
  await page.advance(HOUR);
  await page.accept(canvas([ann(501, 1, NOW + HOUR / 2)]));
  await page.changed(['easel.raw']);
  await page.minute();
  assert.deepEqual(seen(page), before);
  assert.equal(badge(page), '1');
  page.doc.hidden = false;
  await page.changed(['easel.raw']);
  assert.equal(badge(page), '');
  assert.equal(seen(page)[1], await readAt(page));
});

test('a class switched off is not seen by opening Updates', async () => {
  const page = await opened(canvas([ann(501, 1, NOW - 5 * HOUR), ann(502, 2, NOW - 4 * HOUR)]), { now: NOW });
  assert.equal(badge(page), '2');
  await chip(page, 'BIO 101');
  assert.equal(badge(page), '1');
  await show(page, 'updates');
  await show(page, 'todo');
  assert.equal(badge(page), '');
  await chip(page, 'BIO 101');
  assert.equal(badge(page), '1');
  await show(page, 'updates');
  await show(page, 'todo');
  assert.equal(badge(page), '');
});

test('the one time kept up to 1.2.0 goes on counting for every class until its own is set', async () => {
  const old = iso(NOW - 3 * HOUR);
  const start = (value) => opened(canvas([ann(501, 1, NOW - 5 * HOUR), ann(502, 2, NOW - 2 * HOUR)]), { now: NOW, before: (p) => p.localStorage.setItem(SEEN, value) });
  const page = await start(JSON.stringify(old));
  assert.equal(badge(page), '1', 'only what came after it');
  assert.equal(seen(page), old, 'and it is not touched before Updates is opened');
  await chip(page, 'ENG 150');
  await show(page, 'updates');
  assert.deepEqual(seen(page), { all: old, 1: await readAt(page) });
  await chip(page, 'ENG 150');
  assert.deepEqual(Object.keys(seen(page)).sort(), ['1', '2', 'all']);
  // Something that is neither: as if nothing had been kept.
  for (const odd of ['5', 'null', '{broken']) assert.equal(badge(await start(odd)), '2', odd);
});

test('a summary written by AI says so before its first word; the professor’s own words do not', async () => {
  const page = await opened(canvas([ann(501, 1, NOW - 5 * HOUR), ann(502, 2, NOW - 4 * HOUR, 'Room change')]), { now: NOW });
  page.run("annSummaries.set('501', 'The quiz is on Friday.')");
  await show(page, 'updates');
  const notes = page.$('app').querySelectorAll('.row .note');
  assert.deepEqual(plain(notes.map((n) => page.text(n))).sort(), ['AI summary: The quiz is on Friday.', '“The quiz is due Friday at 5pm now.”'].sort());
  assert.equal(page.$('app').querySelector('.note.ai .sr').textContent, 'AI summary: ');
});
