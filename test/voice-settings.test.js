// The wording of the Settings pages and the ChatGPT library after the copy deck: the sentences that
// are composed in code (a reason as its own sentence, an export that names what it made, the
// Chrome refusal that differs by state) and the Erase dialog. The stand-in page is the one the
// Settings tests use, from test/support/settings-page.js, so the two stay one.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EaselState } = require('../extension-only/lib/state');
const { memoryArea } = require('../extension-only/lib/storage');
const { ChatGPT } = require('../extension-only/lib/chatgpt');
const { chatgptChat } = require('../extension-only/lib/chatgpt-chat');
const { fakeOpenAI, json } = require('./support/fake-openai');

const EXT = path.join(__dirname, '..', 'extension-only');
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');

// fakePage() and statusOf(), as the Settings tests use them.
const { fakePage, statusOf } = require('./support/settings-page');

async function dataPage() {
  const page = fakePage();
  await new EaselState(page.storage).setCanvas('https://school.instructure.com');
  page.chrome.answer = () => statusOf();
  return page;
}

test('Your data: the export says what it made, in that order, and the reason is a sentence of its own', async () => {
  const page = await dataPage();
  let made = { bytes: new Uint8Array([1]), filename: 'easel-data-2026-12-07.zip', count: 14 };
  page.context.exportData = async () => made;
  page.run('data-page.js');
  await page.settle();
  page.$('export').click();
  await page.settle();
  assert.equal(page.textOf('note'), 'Exported easel-data-2026-12-07.zip to your downloads.');
  made = { ...made, count: 1 };
  page.$('export').click();
  await page.settle();
  assert.equal(page.textOf('note'), 'Exported easel-data-2026-12-07.zip to your downloads.');
  assert.equal(page.textOf('export'), 'Export');
  page.$('export').focus();

  // No reason given: none shown. A reason: capital and a stop of its own, not a second one.
  for (const [error, said] of [
    [new Error(''), 'Couldn’t make the export. Try again.'],
    [{}, 'Couldn’t make the export. Try again.'],
    [new Error('the browser has no room left'), 'Couldn’t make the export. The browser has no room left. Try again.'],
    [new Error('The disk is full.'), 'Couldn’t make the export. The disk is full. Try again.'],
  ]) {
    page.context.exportData = async () => { throw error; };
    page.$('export').click();
    await page.settle();
    assert.equal(page.textOf('note'), said);
  }
  assert.equal(page.doc.activeElement.id, 'export');
});

test('Your data: what cannot be opened or erased says why in its own sentence, and what to do', async () => {
  const closed = await dataPage();
  closed.context.dataInventory = async () => { throw new Error('the database is locked'); };
  closed.run('data-page.js');
  await closed.settle();
  assert.equal(closed.doc.body.all().some((n) => n.textContent === 'Couldn’t open your Easel data. The database is locked. Reload this page.'), true);
  const bare = await dataPage();
  bare.context.dataInventory = async () => { throw new Error(''); };
  bare.run('data-page.js');
  await bare.settle();
  assert.equal(bare.doc.body.all().some((n) => n.textContent === 'Couldn’t open your Easel data. Reload this page.'), true);

  // Erasing fails with a reason, and without one; the background script does not answer.
  for (const [error, said] of [
    [new Error('The browser refused.'), 'Couldn’t erase everything. The browser refused. Try again.'],
    [new Error(''), 'Couldn’t erase everything. Try again.'],
  ]) {
    const page = await dataPage();
    page.window.localStorage.setItem('cm.view', '"classes"');
    page.context.eraseData = async () => { throw error; };
    page.run('data-page.js');
    await page.settle();
    page.$('erase').click();
    await page.settle();
    page.$('erase-yes').click();
    await page.settle();
    assert.equal(page.textOf('note'), said);
  }
});

test('Your data: the Erase dialog is two paragraphs, both described to a screen reader, and Erase is not the default action', async () => {
  const page = await dataPage();
  page.window.localStorage.setItem('cm.view', '"classes"');
  page.run('data-page.js');
  await page.settle();
  page.$('erase').click();
  await page.settle();
  const box = page.$('erase-ask');
  assert.equal(box.open, true);
  assert.equal(page.textOf('erase-ask-title'), 'Erase everything?');
  assert.equal(page.textOf('erase-ask-text'), 'This erases everything Easel keeps in this browser: your Canvas link, what you marked done, the items you added, your Ask Easel conversation, and what AI wrote. You’ll need to connect your Canvas again. This can’t be undone. Nothing in Canvas is erased.');
  assert.equal(page.textOf('erase-ask-more'), 'If ChatGPT is connected, Easel signs out of it. If you use Claude, Easel asks its helper to delete the copy of your class data kept for Claude Code, and tells you if it couldn’t. What was already sent to Claude or ChatGPT isn’t erased.');
  assert.deepEqual(box.getAttribute('aria-describedby').split(' '), ['erase-ask-text', 'erase-ask-more']);
  for (const id of box.getAttribute('aria-describedby').split(' ')) assert.ok(page.$(id), id);
  assert.equal(box.getAttribute('aria-labelledby'), 'erase-ask-title');
  // The two buttons, in the same order as before, and the keyboard on Cancel.
  const buttons = box.all().filter((n) => n.tagName === 'BUTTON');
  assert.deepEqual(buttons.map((b) => [b.id, b.textContent]), [['erase-no', 'Cancel'], ['erase-yes', 'Erase everything']]);
  assert.equal(page.doc.activeElement.id, 'erase-no');
  // Not the default style: no `primary`; the red text is a class of its own, which the stylesheet has.
  assert.deepEqual(buttons.map((b) => b.className.split(' ')), [['btn'], ['btn', 'danger']]);
  // Red words in a drawn edge, with no grey fill behind them (on the fill the red fell under 4.5:1 in dark).
  const danger = /^dialog \.actions \.btn\.danger \{\n([^}]*)\}$/m.exec(read('pages/todo.css'));
  assert.ok(danger, 'the rule is there');
  assert.match(danger[1], /^  color: var\(--red\);$/m);
  assert.match(danger[1], /--btn-bg: transparent;/);
  assert.match(danger[1], /--btn-shadow: inset 0 0 0 1px var\(--edge\);/);
  page.$('erase-no').click();
  await page.settle();
  assert.equal(page.$('erase-ask'), null);
  // The yes still erases, and the page says so as before.
  page.chrome.answer = (message) => (message.type === 'erase' ? { ok: true, chatgpt: null, claude: false, helper: 'forgotten' } : statusOf());
  page.$('erase').click();
  await page.settle();
  page.$('erase-yes').click();
  await page.settle();
  assert.equal(page.textOf('note'), 'Everything is erased. Easel starts from its first page again.');
});

test('Your data: what erasing could not finish is said in the new words', async () => {
  const page = await dataPage();
  page.window.localStorage.setItem('cm.view', '"classes"');
  page.chrome.answer = (message) => (message.type === 'erase' ? { ok: true, chatgpt: { revoked: false }, claude: true, helper: 'old' } : statusOf());
  page.run('data-page.js');
  await page.settle();
  page.$('erase').click();
  await page.settle();
  page.$('erase-yes').click();
  await page.settle();
  assert.equal(page.textOf('note'), 'Everything is erased. Easel starts from its first page again. Signed out of ChatGPT here. Easel couldn’t tell ChatGPT just now. To be sure, remove Easel in your ChatGPT settings. The copy of your class data kept for Claude Code is still in the .easel folder in your home folder, because the helper on this computer is an older one that can’t delete it. Delete that folder to remove it.');
  // No answer from the background script.
  const silent = await dataPage();
  silent.window.localStorage.setItem('cm.view', '"classes"');
  silent.chrome.answer = (message) => { if (message.type === 'erase') throw new Error('gone'); return statusOf(); };
  silent.run('data-page.js');
  await silent.settle();
  silent.$('erase').click();
  await silent.settle();
  silent.$('erase-yes').click();
  await silent.settle();
  assert.match(silent.textOf('note'), /^Everything Easel keeps in this browser is erased\. Easel couldn’t finish the rest\./);
});

test('Settings, AI: Chrome’s no to Claude is said by the button that was pressed', async () => {
  // The start: "Set up Claude".
  const start = fakePage();
  start.chrome.answer = () => statusOf();
  start.chrome.permissions.allow = false;
  start.run('ai-page.js');
  await start.settle();
  start.$('connect').click();
  await start.settle();
  assert.equal(start.textOf('cc-why'), 'Chrome didn’t allow Easel to reach Claude Code, so nothing was set up. Click “Set up Claude” again and choose Allow.');
  assert.equal(start.textOf('connect'), 'Set up Claude');

  // Claude was set up before, and Chrome asks again: "Allow".
  const again = fakePage();
  again.chrome.answer = () => statusOf({ on: true, claudeCode: { installed: false, claude: false, allowed: false } });
  again.chrome.permissions.allow = false;
  again.run('ai-page.js');
  await again.settle();
  assert.equal(again.textOf('cc-state'), 'Easel isn’t allowed to reach Claude Code on this computer, so AI can’t run on Claude. Click Allow, then choose Allow when Chrome asks.');
  again.$('allow').click();
  await again.settle();
  assert.equal(again.textOf('cc-why'), 'Easel still isn’t allowed to reach Claude Code. Click Allow, then choose Allow when Chrome asks.');
  assert.equal(again.textOf('allow'), 'Allow');
});

test('Settings: the privacy link reads the same on the AI and the data section, and the Settings page’s own words', async () => {
  const page = await dataPage();
  page.run('settings-page.js');
  page.run('ai-page.js');
  page.run('data-page.js');
  await page.settle();
  const links = page.doc.body.all().filter((n) => n.tagName === 'A' && n.getAttribute('href') === 'privacy.html');
  assert.ok(links.length >= 2);
  for (const link of links) {
    assert.equal(link.textContent, 'The privacy policy');
    assert.equal(link.parent.textContent.endsWith('The privacy policy says this in full.'), true, link.parent.textContent);
  }
  assert.match(read('pages/settings.html'), /What Easel reads, where it’s kept, and what can leave this computer\./);
  assert.match(read('pages/settings.html'), />Read the policy</);
});

// ----- the ChatGPT library -----

function signIn() {
  let t = new Date(2026, 11, 2, 9, 0).getTime();
  const ai = fakeOpenAI({ now: () => t });
  const gpt = new ChatGPT({ kept: memoryArea(), pending: memoryArea(), fetch: ai.fetch, now: () => t });
  return { ai, gpt, pass: (ms) => { t += ms; } };
}
async function signedIn() {
  const s = signIn();
  assert.deepEqual(await s.gpt.finish(s.ai.approve((await s.gpt.begin()).url)), { ok: true });
  return s;
}
const refused = async (promise) => { try { await promise; } catch (err) { return err; } return assert.fail('it should have been refused'); };

test('ChatGPT refusals: the reason is its own sentence, the stop is always written, and no colon is left', async () => {
  const { ai, gpt } = await signedIn();
  const said = async (reply) => { ai.reply(reply); return (await refused(gpt.ask('x', {}))).message; };
  assert.equal(await said(json({ error: { message: 'Workspace policy.' } }, 403)), 'ChatGPT doesn’t allow this for your account. Workspace policy.');
  assert.equal(await said(json({ error: { message: 'this model is not available on your plan' } }, 403)), 'ChatGPT doesn’t allow this for your account. This model is not available on your plan.');
  assert.equal(await said(json({ error: {} }, 403)), 'ChatGPT doesn’t allow this for your account.');
  assert.equal(await said(json({ error: { code: 'invalid_request', param: 'input', message: 'the input is too long for this model' } }, 400)), 'ChatGPT refused the request (invalid_request (input)). The input is too long for this model.');
  assert.equal(await said(json({ error: { code: 'server_error', message: 'Something broke.' } }, 400)), 'ChatGPT refused the request (server_error). Something broke.');
  assert.equal(await said(json({ error: {} }, 400)), 'ChatGPT refused the request.');
  assert.equal(await said(json({ error: { message: 'Nope' } }, 400)), 'ChatGPT refused the request. Nope.');
  assert.equal(await said(json({ error: { code: 'subscription_sharing_usage_limit_exceeded' } }, 429)).then((m) => m.startsWith('A ChatGPT usage limit has been reached: your plan’s, or the one set for Easel. See ')), true);
  assert.equal(await said(json({ error: { message: 'no' } }, 502)), 'ChatGPT isn’t responding right now. Try again in a minute.');
});

test('ChatGPT sign-in: every way it fails says which button starts it again', async () => {
  const off = signIn();
  const late = off.ai.approve((await off.gpt.begin()).url);
  off.pass(21 * 60e3);
  assert.deepEqual(await off.gpt.finish(late), { ok: false, error: 'That sign-in is no longer open. Click “Continue with ChatGPT” to start again.' });

  const bad = signIn();
  assert.equal((await bad.gpt.finish('nonsense')).error, 'That sign-in is no longer open. Click “Continue with ChatGPT” to start again.');
  const odd = signIn();
  await odd.gpt.begin();
  assert.equal((await odd.gpt.finish('nonsense')).error, 'The sign-in came back in a form Easel didn’t expect. Click “Continue with ChatGPT” to try again.');
  const other = signIn();
  assert.equal((await other.gpt.finish(other.ai.approve((await other.gpt.begin()).url).replace(/state=[^&]+/, 'state=made-up'))).error, 'That sign-in isn’t the one Easel started. Click “Continue with ChatGPT” to start again.');
  const none = signIn();
  assert.equal((await none.gpt.finish(none.ai.approve((await none.gpt.begin()).url).replace(/&code=[^&]+/, ''))).error, 'ChatGPT didn’t finish registering Easel. Click “Continue with ChatGPT” to try again.');
  const no = signIn();
  assert.equal((await no.gpt.finish(no.ai.approve((await no.gpt.begin()).url, { deny: true }))).error, 'Easel wasn’t allowed to use your ChatGPT plan, so nothing was connected.');

  // Another account than the one Easel was connected to.
  const s = await signedIn();
  await s.gpt.signOut();
  s.ai.person = { sub: 'user-other', email: 'roommate@example.edu' };
  const result = await s.gpt.finish(s.ai.approve((await s.gpt.begin()).url));
  assert.equal(result.error, 'That’s a different ChatGPT account from the one Easel was connected to. Click “Use a different ChatGPT account” to switch.');
});

test('Ask Easel on ChatGPT: an error with no words in it says what to do', async () => {
  const s = await signedIn();
  s.gpt.respond = async () => { throw new Error(''); };
  const events = [];
  await chatgptChat({ client: s.gpt, files: new Map([['overview.md', 'x']]), overview: 'x', message: 'When is the final?', now: new Date(2026, 11, 2, 9, 0) }, (e) => events.push(e));
  assert.deepEqual(events.at(-1), { type: 'error', message: 'Ask Easel couldn’t answer. Ask again.' });
});
