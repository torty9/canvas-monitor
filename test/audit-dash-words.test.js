// What the dashboard says when something is missing: a class that was never read, the reason under a banner, a Canvas
// that is down at the first read, and the first tour while there are no classes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { opened, course, iso, DAY } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const hw = (id, days, extra = {}) => ({ id, name: 'Homework ' + id, due_at: iso(NOW + days * DAY), ...extra });
const only = (snapshot, extra = {}) => ({ snapshot, announcements: [], events: [], warnings: [], ...extra });

test('a class that was never read is missing, not out of date', async () => {
  const collected = only([course(1, 'BIO 110C', [hw(11, 2)])], { warnings: ['HIS 110: Canvas answered 403'] });
  let page = await opened(collected, { now: NOW });
  assert.equal(page.text(page.$('banners')), 'Couldn’t read HIS 110 this time, so its work isn’t shown yet.Details HIS 110: Error 403Try again');
  collected.warnings = ['HIS 110: Canvas answered 403', 'BIO 110C: Canvas answered 500', 'MATH 201: Canvas answered 403'];
  page = await opened(collected, { now: NOW });
  const said = page.$('banners').querySelectorAll('.banner').map((b) => page.text(b));
  assert.deepEqual(said, [
    'Couldn’t read HIS 110 and MATH 201 this time, so their work isn’t shown yet.Details HIS 110: Error 403 · MATH 201: Error 403Try again',
    'Couldn’t read BIO 110C this time. What’s shown for it may be out of date.Details BIO 110C: Error 500Try again']);
  // A code with a colon of its own is still its class.
  page = await opened(only([course(1, 'BIO: Lab', [hw(11, 2)])], { warnings: ['BIO: Lab: Canvas answered 500'] }), { now: NOW });
  assert.equal(page.text(page.$('banners')), 'Couldn’t read BIO: Lab this time. What’s shown for it may be out of date.Details BIO: Lab: Error 500Try again');
});

test('Details under a banner is the reason of the last read, and a new reason is not said aloud again', async () => {
  const collected = only([course(1, 'BIO 110C', [hw(11, 2)])], { warnings: ['BIO 110C: Canvas answered 403'] });
  const page = await opened(collected, { now: NOW });
  await page.advance(100);
  assert.match(page.text(page.$('banners')), /Error 403/);
  page.$('say').textContent = '';
  page.$('shout').textContent = '';
  collected.warnings = ['BIO 110C: Canvas answered 404'];
  await page.accept(collected);
  await page.changed(['easel.snapshot', 'easel.meta']);
  await page.run('load(false)');
  await page.settle();
  assert.match(page.text(page.$('banners')), /Error 404/);
  assert.doesNotMatch(page.text(page.$('banners')), /Error 403/);
  await page.advance(100);
  assert.equal(page.$('say').textContent + page.$('shout').textContent, '');
});

test('the page before the first read sends to the sign-in only when that can be the reason', async () => {
  const lede = async (answer) => {
    const page = await opened(null, { now: NOW, before: (p) => { p.worker = async (m) => (m.type === 'sync' ? answer : { ok: false }); } });
    await page.settle();
    page.run(`data = { ...data, error: ${JSON.stringify(answer.error)}, signedOut: ${Boolean(answer.signedOut)}, courses: [], fetchedAt: null }; render()`);
    return page.text(page.$('app').querySelector('.lede'));
  };
  assert.equal(await lede({ ok: false, error: 'Canvas answered 503' }), 'Try again in a few minutes.');
  assert.equal(await lede({ ok: false, error: 'Canvas did not answer in time.' }), 'Canvas took too long to respond. Click Refresh to try again.');
  assert.match(await lede({ ok: false, error: 'Canvas answered 401', signedOut: true }), /signed in to Canvas/);
  assert.match(await lede({ ok: false, error: 'Failed to fetch' }), /signed in to Canvas/);
});

test('the first tour waits until there are classes, and has the words of its step as its description', async () => {
  const page = await opened(only([]), { now: NOW, toured: false });
  assert.equal(page.doc.querySelector('.tour'), null);
  assert.equal(page.localStorage.getItem('cm.toured'), null);
  // Asked for over the empty page, it comes, and the first one is still to be had.
  page.run('startTour()');
  assert.ok(page.doc.querySelector('.tour'));
  page.run('endTour()');
  assert.equal(page.localStorage.getItem('cm.toured'), null);
  await page.accept(only([course(1, 'BIO 110C', [hw(11, 2)])]));
  await page.run('load(false)');
  await page.settle();
  const card = page.doc.querySelectorAll('[role=dialog]').find((d) => d.getAttribute('aria-labelledby') === 'tour-title');
  assert.ok(card);
  assert.ok(page.text(page.$(card.getAttribute('aria-describedby'))).length > 10);
  assert.equal(page.localStorage.getItem('cm.toured'), 'true');
});
