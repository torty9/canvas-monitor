// "Continue with ChatGPT" once OpenAI's page is open: the background script sees the sign-in tab
// come back and finishes, whatever became of the Settings page it was started from, and also when
// Chrome stopped the script in between.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { background, plain, wait, until } = require('./support/background');
const { fakeOpenAI } = require('./support/fake-openai');
const { fakePage, statusOf } = require('./support/settings-page');

const SETTINGS = 'chrome-extension://easel/pages/settings.html';
const CLOSED = 'The sign-in tab was closed, so nothing was connected.';
const from = (id) => ({ id: 'easel', url: `${SETTINGS}#ai`, tab: { id, windowId: 3 } });
const page = (tabId, documentUrl = `${SETTINGS}#ai`) => ({ contextType: 'TAB', tabId, windowId: 3, documentUrl });
const session = (ext) => [...ext.session.held.keys()].sort();
const listening = (ext) => [ext.events.updated.heard.size, ext.events.removed.heard.size];
const status = (ext) => ext.send({ type: 'ai-status' });

async function started({ sender = from(90), pages = [] } = {}) {
  const ai = fakeOpenAI();
  const ext = await background({ answer: ai.fetch });
  await ext.send({ type: 'ai-provider', provider: 'chatgpt' });
  ext.pages = pages;
  assert.deepEqual(await ext.send({ type: 'chatgpt-begin' }, sender), { ok: true });
  return { ai, ext };
}

test('the sign-in is finished without the Settings page it was started from, and Settings opens to show it', async () => {
  const { ai, ext } = await started();
  assert.deepEqual([(await status(ext)).chatgptTab, listening(ext)], ['open', [1, 1]]);
  const tab = ext.signInPage();
  const now = await ext.signedIn(ai);
  assert.deepEqual([now.on, now.connected, now.chatgpt.email, now.chatgptSignIn], [true, true, 'student@example.edu', undefined]);
  await until(() => !ext.tabs.open.has(tab.id), 'the sign-in tab stayed open');
  assert.deepEqual([...ext.tabs.open.values()].map((t) => t.url), [`${SETTINGS}#ai`]);
  assert.deepEqual([session(ext), listening(ext)], [[], [0, 0]], 'nothing of it is left, and tabs are left alone again');
});

test('the student comes back to the Settings page they started from, or to another that is open', async () => {
  for (const [pages, back] of [[[page(40), page(90)], 90], [[page(40), page(41, 'chrome-extension://easel/pages/dashboard.html')], 40]]) {
    const { ai, ext } = await started({ pages });
    for (const { tabId } of pages) ext.tabs.open.set(tabId, { id: tabId, windowId: 3, url: SETTINGS });
    const tab = ext.signInPage();
    ext.tabs.log.length = 0;
    await ext.signedIn(ai);
    await until(() => !ext.tabs.open.has(tab.id), 'the sign-in tab stayed open');
    assert.deepEqual(plain(ext.tabs.log), [['update', back, { active: true }], ['window', 3, { focused: true }], ['remove', tab.id]]);
  }
});

test('Chrome stopped the background script while OpenAI’s page was open: the tab that comes back starts it, and it finishes', async () => {
  const { ai, ext } = await started();
  const back = ai.approve(ext.signInPage().url);
  const again = await background({ answer: ai.fetch, local: ext.local.held, session: ext.session.held });
  assert.deepEqual([(await status(again)).chatgptTab, listening(again)], ['open', [1, 1]]);
  const tab = { id: ext.signInPage().id, windowId: 3, url: back };
  again.tabs.open.set(tab.id, tab);
  again.arrive(back, tab);
  await until(() => !again.session.held.has('easel-chatgpt-open.tab'), 'the sign-in was not finished');
  const now = await status(again);
  assert.deepEqual([now.on, now.connected, again.tabs.open.has(tab.id)], [true, true, false]);

  // With no sign-in open, a script that starts listens to no tab.
  assert.deepEqual(listening(await background()), [0, 0]);

  // Stopped while it was finishing: the code from OpenAI works once, so the student is asked to start again.
  const half = await started();
  half.ext.session.held.set('easel-chatgpt-open.tab', JSON.stringify({ id: 1, redirect: 'http://127.0.0.1:50000/auth/callback', finishing: true }));
  const late = await background({ answer: half.ai.fetch, local: half.ext.local.held, session: half.ext.session.held });
  const then = await status(late);
  assert.deepEqual([then.chatgptTab, then.chatgptSignIn, then.chatgpt.signingIn, session(late), listening(late)],
    [undefined, { ok: false, error: 'The sign-in wasn’t finished. Click “Continue with ChatGPT” to try again.' }, false, [], [0, 0]]);
});

test('only the sign-in tab counts, and only at the address OpenAI sends it back to', async () => {
  const { ai, ext } = await started();
  const tab = ext.signInPage();
  const back = ai.approve(tab.url);
  for (const [id, url] of [[tab.id + 1, back], [tab.id, 'https://auth.openai.com/log-in'], [tab.id, back.replace('/auth/callback?', '/auth/callback-more?')], [tab.id, back.replace('127.0.0.1', 'example.com')]]) {
    ext.events.updated.fire(id, { url }, {});
  }
  ext.events.updated.fire(tab.id, { status: 'complete' }, {});
  ext.events.removed.fire(tab.id + 1, {});
  await wait(20);
  assert.deepEqual([(await status(ext)).chatgptTab, ai.of('/oauth/token').length], ['open', 0]);
  // Told twice of the same address, as Chrome may do: the code is used once.
  ext.arrive(back, tab);
  ext.arrive(back, tab);
  await until(() => !ext.session.held.has('easel-chatgpt-open.tab'), 'the sign-in was not finished');
  assert.deepEqual([(await status(ext)).connected, ai.of('/oauth/token').length], [true, 1]);
});

test('the tab closed, "Cancel", another try, and a tab that would not open', async () => {
  const { ai, ext } = await started();
  await ext.tabs.open.delete(ext.signInPage().id);
  ext.events.removed.fire(1, { isWindowClosing: false });
  await until(() => !session(ext).length, 'the sign-in stayed open');
  let now = await status(ext);
  assert.deepEqual([now.chatgptTab, now.chatgptSignIn, now.on, listening(ext)], [undefined, { ok: false, error: CLOSED }, false, [0, 0]]);

  // The next try forgets why the last one failed, and a second one closes the tab of the first.
  await ext.send({ type: 'chatgpt-begin' }, from(90));
  const first = ext.signInPage();
  const old = ai.approve(first.url);
  assert.equal((await status(ext)).chatgptSignIn, undefined);
  await ext.send({ type: 'chatgpt-begin' }, from(90));
  const second = ext.signInPage();
  assert.deepEqual([ext.tabs.open.has(first.id), second.id !== first.id], [false, true]);
  ext.events.updated.fire(first.id, { url: old }, {});
  await wait(20);
  assert.equal((await status(ext)).chatgptTab, 'open', 'the first tab no longer counts');

  now = await ext.send({ type: 'chatgpt-cancel' });
  assert.deepEqual([now.chatgptTab, now.chatgptSignIn, ext.tabs.open.size, session(ext), listening(ext)], [undefined, undefined, 0, [], [0, 0]]);
  await wait(20);
  assert.equal((await status(ext)).chatgptSignIn, undefined, 'the tab Easel closed itself is no mistake');

  const refused = await background({ answer: ai.fetch });
  refused.tabs.open = { set() { throw new Error('No window'); } };
  assert.deepEqual(await refused.send({ type: 'chatgpt-begin' }), { ok: false, error: 'Couldn’t open the sign-in page. Click “Continue with ChatGPT” to try again.' });
  assert.deepEqual([session(refused), listening(refused)], [[], [0, 0]]);
});

test('changing to Claude, signing out, or erasing closes a sign-in page that is open', async () => {
  for (const end of [{ type: 'ai-provider', provider: 'claude' }, { type: 'chatgpt-sign-out' }, { type: 'erase' }]) {
    const { ai, ext } = await started();
    const tab = ext.signInPage();
    await ext.send(end);
    ext.events.updated.fire(tab.id, { url: ai.approve(tab.url) }, {});
    await wait(20);
    const now = await status(ext);
    assert.deepEqual([now.chatgptTab, now.chatgptSignIn, now.on, now.chatgpt.signedIn, ext.tabs.open.has(tab.id), session(ext), ai.of('/oauth/token').length], [undefined, undefined, false, false, false, [], 0], end.type);
  }
});

test('Settings shows a sign-in that is under way, also when it was opened meanwhile, and how it ended', async () => {
  const settings = fakePage();
  let now = statusOf({ provider: 'chatgpt', chatgptTab: 'open' });
  settings.chrome.answer = () => now;
  settings.run('ai-page.js');
  await settings.settle();
  const moved = async (next) => {
    now = next;
    settings.chrome.changed({ 'easel-chatgpt-open.tab': {} }, 'session');
    await settings.settle();
  };
  assert.match(settings.textOf('gpt-state'), /^The ChatGPT sign-in page is open in another tab\./);
  assert.ok(settings.$('gpt-cancel'));
  await moved(statusOf({ provider: 'chatgpt', chatgptTab: 'finishing' }));
  assert.deepEqual([settings.textOf('gpt-state'), settings.$('gpt-cancel')], ['Finishing the sign-in…', null]);
  await moved(statusOf({ provider: 'chatgpt', chatgptSignIn: { ok: false, error: CLOSED } }));
  assert.deepEqual([settings.textOf('gpt-why'), Boolean(settings.$('gpt-connect'))], [CLOSED, true]);
  // "Cancel" is the background script's, which has the tab.
  await moved(statusOf({ provider: 'chatgpt', chatgptTab: 'open' }));
  now = statusOf({ provider: 'chatgpt' });
  settings.$('gpt-cancel').click();
  await settings.settle();
  assert.deepEqual([plain(settings.sent.at(-1)), settings.$('gpt-why'), Boolean(settings.$('gpt-connect'))], [{ type: 'chatgpt-cancel' }, null, true]);
});
