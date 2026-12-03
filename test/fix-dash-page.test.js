// The dashboard page around its tabs, on the real page scripts: Refresh and what it says when a
// read did not go through, the first page, the tour, and what the page file itself must hold.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dashboardPage, opened, term, course, iso, read, DAY } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const one = () => ({ snapshot: [course(1, 'BIO 110C', [{ id: 11, name: 'Homework 11', due_at: iso(NOW + 2 * DAY) }])], announcements: [], events: [], warnings: [] });
const syncs = (page) => page.sent.filter((m) => m.type === 'sync').length;
const others = (m) => (m.type === 'ai-status' ? { on: false } : { ok: false });

test('Refresh spins until its own read of Canvas has ended, whatever else the page looks up meanwhile', async () => {
  const page = await opened(one(), { now: NOW });
  const button = page.$('refresh');
  let finish;
  page.worker = (m) => (m.type === 'sync' ? new Promise((resolve) => { finish = () => resolve({ ok: true, error: null }); }) : Promise.resolve(others(m)));
  button.click();
  await page.settle();
  assert.deepEqual([button.disabled, page.text(button)], [true, 'Refreshing…']);
  // The page's look at storage every minute, and one after something changed there, while Canvas has not answered.
  await page.minute();
  await page.changed(['easel.activity']);
  assert.deepEqual([button.disabled, page.text(button)], [true, 'Refreshing…']);
  finish();
  await page.settle();
  assert.deepEqual([button.disabled, page.text(button)], [false, 'Refresh']);
});

test('a background script that was stopped mid-read is asked once more; only a replaced Easel says "updated"', async () => {
  const stopped = () => { throw new Error('A listener indicated an asynchronous response by returning true, but the message channel closed before a response was received'); };
  // Stopped once: the second ask goes through, and nothing is said.
  let page = await opened(one(), { now: NOW });
  let before = syncs(page);
  let fails = 1;
  page.worker = async (m) => (m.type !== 'sync' ? others(m) : fails-- > 0 ? stopped() : { ok: true, error: null });
  page.$('refresh').click();
  await page.settle();
  assert.equal(syncs(page) - before, 2);
  assert.equal(page.text(page.$('banners')), '');
  assert.equal(page.$('refresh').disabled, false);

  // Stopped both times: said as what it is, with what to do.
  page = await opened(one(), { now: NOW });
  before = syncs(page);
  page.worker = async (m) => (m.type === 'sync' ? stopped() : others(m));
  page.$('refresh').click();
  await page.settle();
  assert.equal(syncs(page) - before, 2);
  assert.equal(page.text(page.$('banners')), 'Couldn’t refresh: Easel was interrupted. Press Refresh again.');
  assert.equal(page.$('refresh').disabled, false);

  // The extension itself was replaced under the page: asking again cannot help, and a reload does.
  page = await opened(one(), { now: NOW });
  before = syncs(page);
  page.worker = async (m) => { if (m.type === 'sync') throw new Error('Extension context invalidated.'); return others(m); };
  page.$('refresh').click();
  await page.settle();
  assert.equal(syncs(page) - before, 1);
  assert.equal(page.text(page.$('banners')), 'Couldn’t refresh: Easel was updated. Reload this page.');
});

test('banners: how old what is shown is, a way to sign in, and nothing about a Canvas that is no longer connected', async () => {
  const fail = (page, message, signedOut) => page.run('(async (m, out) => { await new EaselState(easelStorage()).fail(m, out); })')(message, signedOut);
  let page = await opened(one(), { now: NOW, before: (p) => fail(p, 'Canvas answered 500', false) });
  page.worker = async (m) => (m.type === 'sync' ? { ok: false, error: 'Canvas answered 500' } : others(m));
  assert.equal(page.text(page.$('banners')), 'Canvas isn’t responding right now. Showing what was read just now.Details Error 500Try again');

  page = await opened(one(), { now: NOW, before: async (p) => {
    await fail(p, 'signed_out', true);
    p.worker = async (m) => (m.type === 'sync' ? { ok: false, error: 'signed_out' } : others(m));
  } });
  assert.match(page.text(page.$('banners')), /^You’re signed out of Canvas\. Showing what was read just now\.Sign in to Canvas$/);
  assert.equal(page.$('banners').querySelector('a').href, 'https://school.instructure.com/');

  // "Use a different Canvas link": back on the first page, where that Canvas is no longer the subject.
  const kept = page.storage;
  await page.run('(async () => { await new EaselState(easelStorage()).forgetCanvas(); })')();
  page = dashboardPage({ now: NOW });
  page.storage = kept;
  page.worker = async (m) => others(m);
  assert.deepEqual(page.start(), []);
  await page.settle();
  const data = await page.data();
  assert.deepEqual([data.needsSetup, data.baseUrl, data.signedOut], [true, '', false], 'the status went with the link it was about');
  assert.equal(page.text(page.$('banners')), '');
  assert.match(page.text(page.$('app')), /^Connect your Canvas/);
  for (const a of page.doc.querySelectorAll('.bar a, .wrap a')) assert.ok(a.href, `a link without an address: ${page.text(a)}`);
  // The bar holds only the name here, so it is spelled out at every width.
  assert.ok(page.doc.documentElement.classList.contains('unconnected'));

  // On that page, progress is a status and a mistake is an alert.
  const form = page.$('app').querySelector('form');
  const note = page.$('setup-note');
  form.fire('submit');
  await page.settle();
  assert.deepEqual([note.getAttribute('role'), note.className], ['alert', 'form-error']);
  assert.match(page.text(note), /^Paste the link to your Canvas/);
  page.run('looksLikeCanvas = () => new Promise(() => {})'); // a Canvas that takes its time to answer
  page.$('setup-canvas').value = 'school.instructure.com';
  form.fire('submit');
  await page.settle();
  assert.deepEqual([note.getAttribute('role'), note.className, page.text(note)], ['status', 'help', 'Checking school.instructure.com…']);
});

test('while Canvas is first being read, the pulsing dot sits with the words it belongs to', async () => {
  const page = dashboardPage({ now: NOW });
  await page.setCanvas('https://school.instructure.com');
  page.worker = (m) => (m.type === 'sync' ? new Promise(() => {}) : Promise.resolve(others(m)));
  assert.deepEqual(page.start(), []);
  await page.settle();
  const setup = page.$('app').querySelector('.setup');
  assert.match(page.text(setup), /^Reading your Canvas…school\.instructure\.com\. This takes a few seconds\.Use a different Canvas link$/);
  assert.ok(setup.querySelector('.lede .pulse'));
  assert.equal(setup.querySelector('.status .pulse'), null);
  assert.equal(page.doc.documentElement.classList.contains('unconnected'), true);
});

test('the tour keeps the keyboard, and the page behind it is out of reach until it ends', async () => {
  const page = await opened(term(NOW), { now: NOW, toured: false });
  const tour = page.doc.querySelector('.tour');
  assert.ok(tour);
  assert.deepEqual([page.doc.querySelector('.bar').inert, page.doc.querySelector('.wrap').inert], [true, true]);
  assert.equal(page.text(page.doc.activeElement), 'Next');
  // A click on the dimmed page: the keyboard goes back to the card.
  page.doc.activeElement = page.doc.body;
  tour.querySelector('.tour-hole').fire('click');
  assert.equal(page.text(page.doc.activeElement), 'Next');
  // With the keyboard nowhere, Tab still lands on the card, and the arrows and Escape still work.
  page.doc.activeElement = page.doc.body;
  const tab = page.doc.body.fire('keydown', { key: 'Tab' });
  assert.equal(tab.defaultPrevented, true);
  assert.ok(tour.contains(page.doc.activeElement));
  page.doc.activeElement = page.doc.body;
  page.doc.body.fire('keydown', { key: 'ArrowRight' });
  assert.match(page.text(tour), /2 of 3/);
  page.doc.activeElement = page.doc.body;
  page.doc.body.fire('keydown', { key: 'Escape' });
  await page.settle();
  assert.equal(page.doc.querySelector('.tour'), null);
  assert.deepEqual([page.doc.querySelector('.bar').inert, page.doc.querySelector('.wrap').inert], [false, false]);
  assert.equal(page.doc.activeElement, page.$('tab-todo'));
  // Once ended, its keys are nobody's.
  page.doc.body.fire('keydown', { key: 'ArrowRight' });
  assert.equal(page.doc.querySelector('.tour'), null);
});

test('the page file: no referrer, the To Do rules loaded once, nothing left that draws nothing', () => {
  const html = read('pages/dashboard.html');
  const script = read('pages/dashboard.js');
  // Like every other page of Easel: a link followed to Canvas does not carry where it came from.
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.equal(html.match(/<script src="\.\.\/lib\/todo\.js"><\/script>/g).length, 1);
  // Gone with what they belonged to.
  const styles = html + read('pages/dashboard.css');
  for (const dead of ['.welcome', '.set-row', '.long-text', '.card .top', '.card .grade']) assert.ok(!styles.includes(dead + ' ') && !styles.includes(dead + '{'), dead);
  for (const dead of [/function welcome\(/, /function openSheet\(/, /extensionHere/, /icon\('(chat|easel)'/, /^\s*(chat|easel): \[/m]) assert.doesNotMatch(script, dead);
  // The browser's own question box is not used: removing has an Undo instead.
  assert.doesNotMatch(script, /\bconfirm\(/);
  // One word for one thing.
  assert.doesNotMatch(script, /Show completed|Could not |Check the address|not change anything\./);
  // A tab that is too narrow for the gear has the footer on all three views.
  assert.equal(script.match(/pageFooter\(\)/g).length, 5, 'its definition, and once in each view (twice in Classes, which has an early way out)');
});

test('a Canvas that did not answer in time is called that, not "signed out"', async () => {
  const fail = (page, message) => page.run('(async (m) => { await new EaselState(easelStorage()).fail(m, false); })')(message);
  const page = await opened(one(), { now: NOW, before: async (p) => {
    await fail(p, 'Canvas did not answer in time.');
    p.worker = async (m) => (m.type === 'sync' ? { ok: false, error: 'Canvas did not answer in time.' } : others(m));
  } });
  assert.equal(page.text(page.$('banners')), 'Canvas didn’t answer in time. Showing what was read just now.Try again');
  assert.doesNotMatch(page.text(page.$('banners')), /signed out|reach Canvas/);
  // Try again reads Canvas again.
  const before = syncs(page);
  page.find(page.$('banners'), 'button', 'Try again').click();
  await page.settle();
  assert.equal(syncs(page) - before, 1);

  // The same on the card of a first read that ran out of time: no guess about signing in.
  const first = dashboardPage({ now: NOW });
  await first.setCanvas('https://school.instructure.com');
  await fail(first, 'Canvas did not answer in time.');
  first.worker = async (m) => (m.type === 'sync' ? { ok: false, error: 'Canvas did not answer in time.' } : others(m));
  assert.deepEqual(first.start(), []);
  await first.settle();
  assert.match(first.text(first.$('app')), /^Couldn’t read school\.instructure\.com yetCanvas didn’t answer in time\. Press Refresh to try again\./);
  assert.doesNotMatch(first.text(first.$('app')), /signed in/);
});

test('the first page gives Chrome\'s permission back for a site that turned out not to be Canvas, and only then', async () => {
  const page = dashboardPage({ now: NOW });
  page.worker = async (m) => others(m);
  assert.deepEqual(page.start(), []);
  await page.settle();
  page.run('somethingAt = async () => true');
  const note = page.$('setup-note');
  const connect = async (typed, answer) => {
    page.context.__answer = answer;
    page.run('looksLikeCanvas = async () => globalThis.__answer');
    page.$('setup-canvas').value = typed;
    page.$('app').querySelector('form').fire('submit');
    await page.settle();
    return page.text(note);
  };
  // A site of the school's own that is not Canvas: asked for, checked, and given back.
  assert.match(await connect('www.school.edu', false), /^www\.school\.edu isn’t Canvas\./);
  assert.deepEqual(page.removed, ['https://www.school.edu/*']);
  assert.equal(await page.context.chrome.permissions.contains({ origins: ['https://www.school.edu/*'] }), false);
  // Not responding, or not reachable: that says nothing about whether it is Canvas, so nothing is given back.
  assert.match(await connect('canvas.school.edu', 'down'), /isn’t responding right now/);
  assert.match(await connect('canvas.school.edu', null), /^Couldn’t reach canvas\.school\.edu\./);
  assert.deepEqual(page.removed, ['https://www.school.edu/*']);
  // A site the manifest grants to every install is never given back.
  assert.match(await connect('status.instructure.com', false), /^status\.instructure\.com isn’t Canvas\./);
  assert.deepEqual(page.removed, ['https://www.school.edu/*']);
});
