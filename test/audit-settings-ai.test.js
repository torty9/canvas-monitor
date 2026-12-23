// Settings, AI: AI that is on and cannot run, a setup that was begun and left, where the keyboard
// goes when the pressed button is gone, what a screen reader is told, and what another tab changes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { fakePage, statusOf, NO_CHATGPT, READY } = require('./support/settings-page');

const EXT = path.join(__dirname, '..', 'extension-only');
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');
const plain = (value) => JSON.parse(JSON.stringify(value));
const SIGNED_OUT = { installed: true, claude: true, signedIn: false };
const GPT = { ...NO_CHATGPT, signedIn: true, planUse: true, known: true, welcomed: true, email: 'student@example.edu' };

// The page with one answer to every message, which a test may change: page.now.
async function aiPage(now, options) {
  const page = fakePage(options);
  page.now = now;
  page.chrome.answer = () => page.now;
  page.run('ai-page.js');
  await page.settle();
  page.press = async (id) => { page.$(id).focus(); page.$(id).click(); await page.settle(); };
  page.lede = () => page.$('ai-app').kids[0].textContent.split(' It summarizes')[0];
  page.at = () => (page.doc.activeElement ? page.doc.activeElement.id : null);
  return page;
}

test('AI that is on and cannot run: the first line says until when, and "Not now" turns it off', async () => {
  const allowed = { installed: false, claude: false };
  for (const [status, line, heading] of [
    [{ claudeCode: SIGNED_OUT }, 'you sign in to Claude again', 'Claude'],
    [{ claudeCode: { installed: true, claude: false } }, 'you set up Claude again', 'Claude'],
    // The background script calls a helper that is gone a setup to be done (settingUp), but the student began none.
    [{ claudeCode: allowed, settingUp: true }, 'you set up Claude again', 'Claude'],
    [{ claudeCode: { ...allowed, allowed: false } }, 'you allow Easel to reach Claude Code again', 'Claude'],
    [{ claudeCode: { ...allowed, restart: true } }, 'Easel restarts', 'Claude'],
    [{ claudeCode: { ...allowed, restart: true, restarted: true } }, 'you quit Chrome and open it again', 'Claude'],
    [{ provider: 'chatgpt', chatgpt: { ...GPT, signedIn: false, planUse: false } }, 'you sign in to ChatGPT again', 'ChatGPT'],
    [{ provider: 'chatgpt', chatgpt: { ...GPT, planUse: false } }, 'you allow Easel to use your ChatGPT plan', 'ChatGPT'],
  ]) {
    const page = await aiPage(statusOf({ on: true, ...status }));
    assert.equal(page.lede(), `AI is on, but it can’t run until ${line}.`);
    assert.equal(page.$('provider-title').textContent, heading, line);
    assert.equal(page.$('switch'), null, line);
    // Turned off the way the switch does it, so the helper forgets its copy as well.
    page.now = statusOf({ ...status, settingUp: undefined });
    await page.press('not-now');
    assert.deepEqual(page.sent.at(-1), { type: 'ai-set', on: false }, line);
    assert.equal(page.lede(), 'AI is off until you turn it on.', line);
  }
  // A computer the setup command is not for has the same way out.
  const windows = await aiPage(statusOf({ on: true, settingUp: true }), { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/153', platform: 'Win32' });
  assert.ok(windows.$('not-now'));
  // AI that runs is simply on.
  assert.equal((await aiPage(statusOf({ on: true, connected: true, claudeCode: READY }))).lede(), 'AI is on.');
});

test('Claude that is signed out: "Not now" only for a setup that was begun, and it calls the setup off', async () => {
  const begun = await aiPage(statusOf({ settingUp: true, claudeCode: SIGNED_OUT }));
  assert.equal(begun.$('provider-title').textContent, 'Setting up Claude');
  begun.now = statusOf({ claudeCode: SIGNED_OUT });
  await begun.press('not-now');
  assert.deepEqual(begun.sent.at(-1), { type: 'ai-setup', start: false });
  // Called off: no longer being set up, and nothing left to call off.
  assert.deepEqual([begun.$('provider-title').textContent, begun.$('not-now'), begun.at()], ['Claude', null, 'sign-in']);
});

// The background script, with only what the AI part of it needs around it.
function background(kept = {}) {
  const area = () => {
    const held = new Map();
    const list = (keys) => (keys == null ? [...held.keys()] : [].concat(keys));
    return { held, get: async (keys) => Object.fromEntries(list(keys).filter((k) => held.has(k)).map((k) => [k, JSON.parse(held.get(k))])),
      set: async (values) => { for (const [k, v] of Object.entries(values)) held.set(k, JSON.stringify(v)); }, remove: async (keys) => { for (const k of list(keys)) held.delete(k); } };
  };
  const onMessage = [];
  const nothing = { addListener() {} };
  const local = area();
  for (const [k, v] of Object.entries(kept)) local.held.set(k, JSON.stringify(v));
  const chrome = { helper: null, storage: { local, session: area() }, action: { onClicked: nothing }, windows: {}, tabs: { query: async () => [], create: async () => ({}) },
    permissions: { contains: async () => true, getAll: async () => ({ permissions: [], origins: [] }), remove: async () => true },
    runtime: { id: 'easel', getURL: (p) => `chrome-extension://easel/${p}`, getManifest: () => JSON.parse(read('manifest.json')), onMessage: { addListener: (fn) => onMessage.push(fn) }, onConnect: nothing, onInstalled: nothing,
      connectNative() {}, sendNativeMessage: async (name, message) => { if (!chrome.helper) throw new Error('not found'); return message.cmd === 'status' ? { ok: true, helper: 99, ...chrome.helper } : { ok: true }; } } };
  const context = vm.createContext({ chrome, indexedDB: {}, fetch: async () => { throw new Error('nothing is to be fetched here'); }, URL, URLSearchParams, AbortController, AbortSignal, Response, Blob, TextEncoder, TextDecoder, crypto, atob, btoa, structuredClone, console, setTimeout, clearTimeout });
  for (const [, file] of read('background.js').matchAll(/^import '\.\/([^']+)';$/gm)) vm.runInContext(read(file), context, { filename: file });
  const send = (message) => new Promise((resolve) => { for (const fn of onMessage) fn(message, { id: 'easel', url: 'chrome-extension://easel/pages/settings.html' }, (answer) => resolve(plain(answer))); });
  return { chrome, local, send, kept: () => JSON.parse(local.held.get('easel.ai')) };
}

test('a setup that was begun and left turns nothing on when Settings is opened later; one being watched does', async () => {
  const left = background();
  await left.send({ type: 'ai-setup', start: true });
  assert.deepEqual(left.kept(), { on: false, settingUp: true });
  // Opened again with nothing done yet: the steps are still there.
  assert.equal((await left.send({ type: 'ai-status', opened: true })).settingUp, true);
  assert.deepEqual(left.kept(), { on: false, settingUp: true });
  // The student signed in to Claude Code elsewhere, and opens Settings another day: the switch is there, and off.
  left.chrome.helper = { claude: true, signedIn: true, plan: 'pro' };
  const status = await left.send({ type: 'ai-status', opened: true });
  assert.deepEqual([status.on, status.connected, status.settingUp, left.kept()], [false, true, undefined, { on: false }]);
  // It stays off for whoever asks next.
  assert.equal((await left.send({ type: 'ai-status' })).on, false);

  // The page that shows the setup asks without that word, and the press on "Set up Claude" counts.
  const watched = background();
  await watched.send({ type: 'ai-setup', start: true });
  watched.chrome.helper = { claude: true, signedIn: true, plan: 'pro' };
  assert.equal((await watched.send({ type: 'ai-status' })).on, true);

  // "Restart Easel" is a step of the setup: Settings opens again by itself, and what was begun goes on.
  const restarted = background({ 'easel.ai': { on: false, settingUp: true }, 'easel-resume': { at: Date.now() } });
  restarted.chrome.helper = { claude: true, signedIn: true, plan: 'pro' };
  assert.equal((await restarted.send({ type: 'ai-status', opened: true })).on, true);

  // AI that was on stays on however it is looked at.
  const on = background({ 'easel.ai': { on: true, settingUp: true } });
  on.chrome.helper = { claude: true, signedIn: true };
  assert.equal((await on.send({ type: 'ai-status', opened: true })).on, true);
});

test('Settings says that it was only opened, until it shows a setup under way', async () => {
  const page = await aiPage(statusOf({ settingUp: true }));
  assert.deepEqual(page.sent, [{ type: 'ai-status', opened: true }]);
  await page.pass(3000);
  assert.deepEqual(page.sent.at(-1), { type: 'ai-status' }, 'the watch over a setup is a part of it');
});

test('a ChatGPT sign-in that expired is called that; an account signed out by the student is not', async () => {
  const signedOut = { ...GPT, signedIn: false, planUse: false };
  const page = await aiPage(statusOf({ provider: 'chatgpt', on: true, connected: true, chatgpt: GPT }));
  page.now = statusOf({ provider: 'chatgpt', on: true, chatgpt: signedOut, tried: { ok: false, error: 'The ChatGPT sign-in expired.' } });
  await page.press('try');
  await page.pass(100);
  assert.equal(page.textOf('gpt-expired'), 'Your ChatGPT sign-in expired. Sign in again.');
  assert.equal(page.$('gpt-expired').className, 'why');
  assert.match(page.textOf('say'), /^Your ChatGPT sign-in expired\. Sign in again\./);
  assert.equal(page.at(), 'gpt-connect', 'the keyboard is on the button that signs in');
  assert.equal((await aiPage(statusOf({ provider: 'chatgpt', chatgpt: signedOut }))).$('gpt-expired'), null);
  assert.equal((await aiPage(statusOf({ provider: 'chatgpt' }))).$('gpt-expired'), null);
});

test('the keyboard goes on to what the new card is for when the pressed button is gone', async () => {
  const signingIn = statusOf({ claudeCode: SIGNED_OUT, signingIn: true });
  const page = await aiPage(statusOf({ claudeCode: SIGNED_OUT }));
  // A sign-in under way has nothing to press but Cancel: the heading, not a button that would undo the press.
  page.now = signingIn;
  await page.press('sign-in');
  assert.equal(page.at(), 'provider-title');
  assert.equal(page.$('provider-title').getAttribute('tabindex'), '-1');
  // Signed in while the page watched: the switch.
  page.now = statusOf({ on: true, connected: true, claudeCode: READY });
  await page.pass(1500);
  assert.equal(page.at(), 'provider-title', 'a heading that is still there keeps the keyboard');
  // Cancel, Allow, and a sign-out: each to the main control of the card that comes.
  for (const [first, button, then, to] of [
    [signingIn, 'stop-sign-in', statusOf({ claudeCode: SIGNED_OUT }), 'sign-in'],
    [statusOf({ on: true, claudeCode: { installed: false, claude: false, allowed: false } }), 'allow', statusOf({ on: true, connected: true, claudeCode: READY }), 'switch'],
    [statusOf({ settingUp: true }), 'not-now', statusOf(), 'connect'],
    [statusOf({ provider: 'chatgpt', on: true, connected: true, chatgpt: GPT }), 'gpt-sign-out', statusOf({ provider: 'chatgpt', chatgpt: { ...GPT, signedIn: false, planUse: false } }), 'gpt-connect'],
  ]) {
    const other = await aiPage(first);
    other.now = then;
    await other.press(button);
    assert.equal(other.at(), to, button);
  }
  // A student who has gone on to another part of Settings is left there, also by a card that changes by itself.
  const away = await aiPage(signingIn);
  away.$('stop-sign-in').focus();
  away.now = statusOf({ on: true, connected: true, claudeCode: READY });
  away.$('rate').focus();
  await away.pass(1500);
  assert.deepEqual([Boolean(away.$('switch')), away.at()], [true, 'rate']);
  // Nobody was on the section: nothing is focused by itself.
  const untouched = await aiPage(signingIn);
  untouched.now = away.now;
  await untouched.pass(1500);
  assert.equal(untouched.at(), null);
});

test('a card that becomes connected is said once, with whether AI is on', async () => {
  const page = await aiPage(statusOf({ claudeCode: SIGNED_OUT, signingIn: true }));
  page.now = statusOf({ on: true, connected: true, claudeCode: READY });
  await page.pass(1600);
  assert.equal(page.textOf('say'), 'Claude is connected. AI is on.');
  // Moving the switch is said by the switch.
  page.$('say').textContent = '';
  page.now = statusOf({ on: false, connected: true, claudeCode: READY });
  page.$('switch').fire('change');
  await page.settle();
  await page.pass(100);
  assert.equal(page.textOf('say'), '');
  // A page that opens connected says nothing.
  const open = await aiPage(statusOf({ on: true, connected: true, claudeCode: READY }));
  await open.pass(100);
  assert.equal(open.textOf('say'), '');
  // ChatGPT, whose welcome opens over the page first: said when that is closed, and the keyboard goes to the switch.
  const gpt = await aiPage(statusOf({ claudeCode: READY, connected: true }));
  gpt.now = statusOf({ provider: 'chatgpt', on: true, connected: true, chatgpt: { ...GPT, welcomed: false } });
  gpt.$('say').textContent = '';
  await gpt.press('pick-chatgpt');
  await gpt.pass(100);
  assert.deepEqual([gpt.textOf('say'), Boolean(gpt.$('gpt-welcome'))], ['', true]);
  gpt.$('gpt-welcome').close('');
  await gpt.pass(100);
  assert.equal(gpt.textOf('say'), 'ChatGPT is connected. AI is on.');
});

test('after "Erase everything" nothing is said about AI, which would talk over what the erase did', async () => {
  const page = await aiPage(statusOf({ provider: 'chatgpt', on: true, connected: true, chatgpt: GPT }));
  page.$('say').textContent = 'Everything is erased.';
  page.now = statusOf({ claudeCode: READY, connected: true });
  page.window.dispatchEvent({ type: 'easel-erased' });
  await page.settle();
  await page.pass(100);
  assert.deepEqual([page.lede(), page.textOf('say')], ['AI is off until you turn it on.', 'Everything is erased.']);
  // What changes afterwards is said again.
  page.now = statusOf({ provider: 'chatgpt', chatgpt: { ...GPT, signedIn: false, planUse: false } });
  await page.press('pick-chatgpt');
  await page.pass(100);
  assert.equal(page.textOf('say'), 'Not connected. Last connected as student@example.edu.');
});

test('that Claude Code is still missing after the setup command ran is said', async () => {
  const page = await aiPage(statusOf({ settingUp: true }));
  await page.pass(100);
  page.now = statusOf({ settingUp: true, claudeCode: { installed: true, claude: false } });
  await page.pass(3200);
  assert.equal(page.textOf('say'), 'Claude Code isn’t on this computer yet. Waiting for Terminal…');
});

test('"Copied" goes back to "Copy" after two seconds, without the command being drawn again', async () => {
  const page = await aiPage(statusOf({ settingUp: true }));
  await page.press('copy');
  assert.equal(page.textOf('copy'), 'Copied');
  const command = page.$('setup-command');
  await page.pass(1900);
  assert.equal(page.textOf('copy'), 'Copied');
  await page.pass(200);
  assert.equal(page.textOf('copy'), 'Copy');
  assert.equal(page.$('setup-command'), command, 'a command being selected stays selected');
  // Also when the card has changed since.
  page.now = statusOf({ settingUp: true, claudeCode: { installed: true, claude: false } });
  await page.press('copy');
  await page.pass(3100);
  assert.equal(page.textOf('copy'), 'Copy');
});

test('AI switched in another tab: the page follows, and asks the helper only when something is different', async () => {
  const ready = (on) => statusOf({ on, connected: true, claudeCode: READY });
  const page = await aiPage(ready(false));
  const told = async (names) => { page.window.dispatchEvent({ type: 'easel-changed', detail: names }); await page.settle(); };
  await page.storage.kept.set('ai', { on: true });
  page.now = ready(true);
  await told(['easel.ai']);
  assert.deepEqual([page.$('switch').checked, page.lede(), page.sent.length], [true, 'AI is on.', 2]);
  // Nothing about AI, or nothing this page does not show already: nobody is asked.
  await told(['easel.custom', 'cache']);
  await told(['easel.ai']);
  assert.equal(page.sent.length, 2);
  // Erased there: the choice is gone, and the page looks at how things are now.
  await page.storage.kept.remove('ai');
  page.now = statusOf();
  await told(['easel.ai', 'easel.canvas']);
  assert.deepEqual([Boolean(page.$('connect')), page.lede()], [true, 'AI is off until you turn it on.']);
  // A change that comes while this page waits for an answer is looked at after it.
  let release;
  page.chrome.answer = () => new Promise((resolve) => { release = () => resolve(statusOf()); });
  page.$('connect').click();
  await page.settle();
  await page.storage.kept.set('ai', { on: true });
  await told(['easel.ai']);
  page.chrome.answer = () => ready(true);
  release();
  await page.settle();
  assert.equal(page.$('switch').checked, true);
});

test('the stylesheet: a reason keeps its color inside a card, and the checklist its distance from the heading', () => {
  const css = read('pages/todo.css');
  // ".card p" is stronger than ".why" alone and would make a failure as gray as the explanations around it.
  assert.match(css, /^\.card p \{ color: var\(--text-2\);/m);
  assert.match(css, /^\.why, \.card p\.why \{ color: var\(--orange\); \}$/m);
  assert.match(css, /^\.card > ol\.steps, \.card > h3 \+ \.checks \{ margin-top: 12px; \}$/m);
});
