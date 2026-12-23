// Settings, Canvas and Your data: what is a mistake and what is not, where the keyboard and the
// caret go, and a page that follows a change made in another tab. The AI section is in
// audit-settings-ai.test.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EaselState } = require('../extension-only/lib/state');
const { fakePage, statusOf } = require('./support/settings-page');

const CANVAS = 'https://canvas.myschool.edu';

async function settingsPage({ canvas = CANVAS, files = ['settings-page.js'] } = {}) {
  const page = fakePage();
  if (canvas) await new EaselState(page.storage).setCanvas(canvas);
  page.chrome.answer = () => statusOf();
  for (const file of files) page.run(file);
  await page.settle();
  page.type = async (text) => {
    page.$('canvas-link').focus();
    page.$('canvas-link').value = text;
    page.$('canvas-link').fire('input');
    page.$('canvas-connect').click();
    await page.settle();
  };
  page.at = () => (page.doc.activeElement ? page.doc.activeElement.id : null);
  return page;
}

test('Canvas: a link that is wrong marks the box, the caret goes to its end, and the link already read is no mistake', async () => {
  const page = await settingsPage({ canvas: null });
  const box = () => page.$('canvas-link');
  assert.deepEqual([box().getAttribute('aria-invalid'), box().getAttribute('aria-describedby')], [null, 'canvas-help canvas-note']);
  for (const text of ['', 'https://school instructure.com', 'student@example.edu']) {
    await page.type(text);
    assert.deepEqual([box().getAttribute('aria-invalid'), page.$('canvas-note').className, page.at(), box().selection], ['true', 'form-error', 'canvas-link', [text.length, text.length]], text);
  }
  // While Easel checks a link, nothing is wrong with it.
  let release;
  page.context.isThere = () => new Promise((resolve) => { release = resolve; });
  await page.type('canvas.other.edu');
  assert.deepEqual([box().getAttribute('aria-invalid'), page.$('canvas-note').className], [null, 'status-line']);
  // Gone on to another part of Settings meanwhile: the student is left there.
  page.$('rate').focus();
  release(false);
  await page.settle();
  assert.deepEqual([box().getAttribute('aria-invalid'), page.at()], ['true', 'rate']);

  const same = await settingsPage();
  same.chrome.permissions.granted.add(`${CANVAS}/*`);
  same.$('canvas-change').click();
  await same.type(CANVAS);
  assert.equal(same.textOf('canvas-note'), 'Easel already reads canvas.myschool.edu.');
  assert.deepEqual([same.$('canvas-link').getAttribute('aria-invalid'), same.$('canvas-note').className, same.$('canvas-link').selection], [null, 'fine', [CANVAS.length, CANVAS.length]]);
});

test('Settings follows another tab: once for several changes, and not under a student who is typing, has a question open or is elsewhere', async () => {
  const page = await settingsPage({ files: ['settings-page.js', 'data-page.js'] });
  const told = () => page.windowEvents.filter((type) => type === 'easel-changed').length;
  const kept = () => page.textOf('inventory') || '';
  // An item added in the dashboard.
  await page.storage.kept.set('custom', { items: [{ id: 'c1', name: 'Poster', courseId: 10, canvas: CANVAS }] });
  page.chrome.changed({ 'easel.custom': {} });
  page.chrome.changed({ 'easel.status': {} });
  page.chrome.changed({ something: {} }, 'session');
  assert.doesNotMatch(kept(), /Items you added/);
  await page.pass(500);
  assert.match(kept(), /Items you added/);
  assert.equal(told(), 1);
  // Nothing new to show: nothing is drawn again.
  const drawn = page.$('inventory');
  page.chrome.changed({ 'easel.status': {} });
  await page.pass(500);
  assert.equal(page.$('inventory'), drawn);

  // Everything erased in another tab, while the student types a link here: shown when the box is left.
  page.$('canvas-change').click();
  page.$('canvas-link').focus();
  await page.storage.kept.clear();
  page.chrome.changed({ 'easel.canvas': {}, 'easel.custom': {} });
  await page.pass(5000);
  assert.deepEqual([page.textOf('canvas-host'), page.at()], ['canvas.myschool.edu', 'canvas-link']);
  page.$('rate').focus();
  page.doc.fire('focusout');
  await page.pass(500);
  assert.deepEqual([page.textOf('canvas-host'), page.textOf('state'), page.at()], ['Not connected', 'Nothing is kept in this browser yet', 'rate']);

  // The other way around, with this tab behind another one, and then with a dialog open.
  await new EaselState(page.storage).setCanvas(CANVAS);
  page.doc.hidden = true;
  page.chrome.changed({ 'easel.canvas': {} });
  await page.pass(5000);
  assert.equal(page.textOf('canvas-host'), 'Not connected');
  const dialog = page.doc.createElement('dialog');
  page.doc.body.append(dialog);
  dialog.showModal();
  page.doc.hidden = false;
  page.doc.fire('visibilitychange');
  await page.pass(5000);
  assert.equal(page.textOf('canvas-host'), 'Not connected');
  dialog.open = false;
  page.doc.fire('close');
  await page.pass(500);
  assert.equal(page.textOf('canvas-host'), 'canvas.myschool.edu');

  // What the dashboard keeps for itself is told by the window, and what tells nobody is looked at on coming back.
  page.window.localStorage.setItem('cm.hiddenCourses', '[10]');
  page.window.dispatchEvent({ type: 'storage', key: 'cm.hiddenCourses' });
  await page.pass(500);
  const before = page.$('inventory').kids.length;
  await page.storage.cache.set('syllabus.10', { text: 'x' });
  page.doc.fire('visibilitychange');
  await page.pass(500);
  assert.equal(page.$('inventory').kids.length, before + 1);
});

test('Your data: with nothing kept there is nothing to export, and after an erase the keyboard is on the line that says so', async () => {
  const empty = await settingsPage({ canvas: null, files: ['data-page.js'] });
  assert.deepEqual([empty.$('export').disabled, empty.$('erase').disabled], [true, true]);

  const page = await settingsPage({ files: ['data-page.js'] });
  assert.equal(page.$('export').disabled, false);
  page.chrome.answer = async (message) => {
    if (message.type === 'erase') { await page.storage.kept.clear(); return { ok: true, claude: false, helper: 'forgot', chatgpt: null }; }
    return statusOf();
  };
  page.$('erase').focus();
  page.$('erase').click();
  await page.settle();
  page.$('erase-yes').click();
  await page.settle();
  assert.equal(page.textOf('note'), 'Everything is erased. Easel starts from its first page again.');
  assert.deepEqual([page.$('export').disabled, page.at(), page.$('state').getAttribute('tabindex')], [true, 'state', '-1']);
  // Nothing was left behind, so nothing is marked as such.
  assert.equal(page.$('note').all().some((n) => n.className === 'why'), false);
});

test('Your data: the keyboard stays on the link to the policy when another tab changes something', async () => {
  const page = await settingsPage({ files: ['data-page.js'] });
  page.$('policy').focus();
  await page.storage.kept.set('manualDone', [1]);
  page.chrome.changed({ 'easel.manualDone': { newValue: '[1]' } });
  await page.pass(2000);
  page.window.dispatchEvent({ type: 'easel-changed', detail: ['manualDone'] });
  await page.settle();
  assert.equal(page.at(), 'policy');
});

test('Your data: what could not be erased, and an export that failed, stand out from the rest', async () => {
  const marked = (page) => page.$('note').all().filter((n) => n.className === 'why').map((n) => n.textContent);
  const page = await settingsPage({ files: ['data-page.js'] });
  page.context.exportData = async () => { throw new Error('The disk is full.'); };
  page.$('export').click();
  await page.settle();
  assert.deepEqual(marked(page), ['Couldn’t make the export. The disk is full. Try again.']);
  page.chrome.answer = async (message) => (message.type === 'erase' ? { ok: true, claude: true, helper: 'not-reached', chatgpt: null } : statusOf());
  page.$('erase').click();
  await page.settle();
  page.$('erase-yes').click();
  await page.settle();
  const copy = 'The copy of your class data kept for Claude Code is still in the .easel folder in your home folder, because Easel couldn’t reach its helper. Delete that folder to remove it.';
  assert.deepEqual([page.textOf('note'), marked(page)], [`Everything is erased. Easel starts from its first page again. ${copy}`, [copy]]);
});
