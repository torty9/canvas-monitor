// Whether AI can be reached: asking starts Claude Code, so an open dashboard asks only when there is a
// reason to, and still shows a sign-in as soon as the student is back.
const test = require('node:test');
const assert = require('node:assert/strict');
const { opened, term } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 1, 10).getTime();
const MIN = 60e3;

const withAi = async (status, more = {}) => {
  const page = await opened(term(NOW), { now: NOW, ...more, before: async (p) => {
    await p.run(`easelStorage().kept.set('ai', { on: true, provider: 'claude' })`);
    p.worker = async (m) => (m.type === 'sync' ? { ok: true, error: null } : m.type === 'ai-status' ? (typeof status === 'function' ? status() : status) : { ok: false });
    if (more.before) await more.before(p);
  } });
  page.starts = () => page.sent.filter((m) => m.type === 'ai-status').length;
  return page;
};
const CONNECTED = { on: true, provider: 'claude', connected: true, claudeCode: { installed: true, claude: true, signedIn: true } };
const SIGNED_OUT = { on: true, provider: 'claude', connected: false, claudeCode: { installed: true, claude: true, signedIn: false } };

test('an open page asks about Claude every ten minutes at most, and not at all behind another tab', async () => {
  const page = await withAi(CONNECTED);
  assert.equal(page.starts(), 1);
  for (let i = 0; i < 60; i++) { await page.advance(MIN); await page.minute(); }
  assert.ok(page.starts() <= 7, `${page.starts()} in an hour`);
  assert.ok(page.starts() >= 5);

  const before = page.starts();
  page.doc.hidden = true;
  for (let i = 0; i < 60; i++) { await page.advance(MIN); await page.minute(); }
  // Something read in the background makes the page look at what is kept, but not at Claude.
  await page.changed(['easel.status']);
  assert.equal(page.starts(), before);
  page.doc.hidden = false;
  page.doc.dispatchEvent({ type: 'visibilitychange' });
  await page.settle();
  assert.equal(page.starts(), before + 1);
  // Back and forth between tabs starts nothing.
  for (let i = 0; i < 5; i++) {
    page.doc.hidden = true;
    page.doc.dispatchEvent({ type: 'visibilitychange' });
    page.doc.hidden = false;
    page.doc.dispatchEvent({ type: 'visibilitychange' });
    await page.settle();
  }
  assert.equal(page.starts(), before + 1);
});

test('a page opened behind another tab asks about Claude when it is first looked at', async () => {
  const page = await withAi(CONNECTED, { before: (p) => { p.doc.hidden = true; } });
  assert.equal(page.starts(), 0);
  page.doc.hidden = false;
  page.doc.dispatchEvent({ type: 'visibilitychange' });
  await page.settle();
  assert.equal(page.starts(), 1);
  assert.equal(page.run('EASEL_AI_ON'), true);
});

test('a sign-in in Settings, in Terminal or with ChatGPT shows as soon as the student is back, and so does a sign-out', async () => {
  let status = SIGNED_OUT;
  const page = await withAi(() => status);
  assert.equal(page.run('data.chatReady'), false);
  // Signed in elsewhere; the student comes back to this window.
  status = CONNECTED;
  for (const fn of page.winListeners.focus || []) fn({});
  await page.settle();
  assert.equal(page.run('data.chatReady'), true, 'drawn with it, without waiting for the next minute');
  // The switch in Settings.
  status = { on: false };
  await page.run(`easelStorage().kept.set('ai', { on: false, provider: 'claude' })`);
  await page.changed(['easel.ai']);
  assert.equal(page.run('data.chatReady'), false);
  // ChatGPT: signed in, and out again.
  await page.run(`easelStorage().kept.set('ai', { on: true, provider: 'chatgpt' })`);
  status = { on: true, provider: 'chatgpt', connected: true, chatgpt: { usagePage: 'https://example.com/usage' } };
  await page.changed(['easel.ai']);
  await page.settle();
  assert.equal(page.run('data.chatReady'), true);
  status = { on: true, provider: 'chatgpt', connected: false, chatgpt: {} };
  await page.changed(['easel-chatgpt.account']);
  await page.minute();
  assert.equal(page.run('data.chatReady'), false);
});
