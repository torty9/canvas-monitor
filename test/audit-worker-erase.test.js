// "Erase everything": nothing of ChatGPT is left, also after signing out of it, and one place that
// cannot be cleared does not keep the others from being cleared.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { background } = require('./support/background');
const { fakeOpenAI } = require('./support/fake-openai');
const { fakePage } = require('./support/settings-page');
const { eraseData } = require('../extension-only/lib/your-data');

const CANVAS = 'https://school.instructure.com';
const DAMAGED = 'Internal error opening backing store for indexedDB.open.';

async function connected() {
  const ai = fakeOpenAI();
  const ext = await background({ answer: ai.fetch });
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'ai-provider', provider: 'chatgpt' });
  await ext.send({ type: 'chatgpt-begin' });
  assert.equal((await ext.signedIn(ai)).connected, true);
  return { ai, ext };
}
const everything = (ext) => JSON.stringify([...ext.local.held, ...ext.session.held]);

test('after signing in and out of ChatGPT, erasing leaves no name, email, or anything else of it', async () => {
  const { ext } = await connected();
  await ext.send({ type: 'chatgpt-sign-out' });
  // Signed out, Easel still knows whose account it was, to offer it again.
  assert.match(everything(ext), /student@example\.edu/);
  assert.deepEqual(await ext.send({ type: 'erase' }), { ok: true, chatgpt: null, claude: false, helper: 'not-reached' });
  assert.deepEqual([ext.keys(), everything(ext)], [[], '[]']);

  // The same while still signed in, and with a sign-in page open.
  const second = await connected();
  await second.ext.send({ type: 'chatgpt-begin', fresh: true });
  assert.deepEqual((await second.ext.send({ type: 'erase' })).chatgpt, { revoked: true });
  assert.deepEqual([second.ext.keys(), second.ai.of('/oauth/revoke').length], [[], 1]);
});

test('with a database Chrome cannot open, the rest is erased all the same, and the failure is said', async () => {
  const { ext, ai } = await connected();
  await ext.storage.kept.set('overrides', { marks: { [CANVAS]: { 5: '2026-12-01T10:00:00Z' } } });
  assert.match(everything(ext), /overrides/);
  ext.indexedDB.broken = true;
  const answer = await ext.send({ type: 'erase' });
  assert.equal(answer.ok, false);
  assert.match(answer.error, /backing store/);
  assert.deepEqual([ext.keys(), ai.of('/oauth/revoke').length], [[], 1], 'the link, the marks, and the ChatGPT sign-in are gone, and OpenAI was told');
  // Once Chrome can open it again, trying again finishes it.
  ext.indexedDB.broken = false;
  await ext.storage.cache.set('raw', { canvas: CANVAS });
  assert.equal((await ext.send({ type: 'erase' })).ok, true);
  assert.deepEqual(await ext.storage.cache.keys(), []);
});

test('erasing goes through every place, whichever fails, and reports the first failure', async () => {
  const cleared = [];
  const area = (name, fails) => ({ clear: async () => { if (fails) throw new Error(`${name} failed`); cleared.push(name); } });
  const page = { held: ['cm.chat', 'other'], get length() { return this.held.length; }, key(i) { return this.held[i]; }, getItem: () => '1', removeItem(key) { this.held = this.held.filter((k) => k !== key); } };
  await assert.rejects(eraseData({ cache: area('cache', true), kept: area('kept') }, page), /^Error: cache failed$/);
  assert.deepEqual([cleared, page.held], [['kept'], ['other']]);
  await assert.rejects(eraseData({ cache: area('cache', true), kept: area('kept', true) }), /^Error: cache failed$/);
  await eraseData({ cache: area('cache'), kept: area('kept') });
  assert.deepEqual(cleared, ['kept', 'cache', 'kept']);
});

test('Settings offers to erase everything also when what is kept cannot be listed', async () => {
  const page = fakePage({ hash: '#data' });
  await page.storage.kept.set('canvas', CANVAS);
  const { keys, clear } = page.storage.cache;
  const damaged = async () => { throw new Error(DAMAGED); };
  Object.assign(page.storage.cache, { keys: damaged, clear: damaged });
  page.chrome.answer = () => ({ ok: false, error: DAMAGED });
  page.run('data-page.js');
  await page.settle();
  const card = () => page.$('data-app').textContent;
  assert.match(card(), /^Couldn’t open your Easel data\..*Reload this page\./);
  assert.match(card(), /You can still erase what Easel keeps\./);
  const erase = async () => {
    page.$('erase').focus();
    page.$('erase').click();
    await page.settle();
    page.$('erase-yes').click();
    await page.settle();
  };
  await erase();
  assert.match(page.textOf('note'), /^Couldn’t erase everything\..*Try again\.$/);
  assert.deepEqual([await page.storage.kept.keys(), page.$('erase').disabled, page.doc.activeElement.id], [[], false, 'erase'], 'the link is gone, and it can be tried again');
  // The database opens again.
  Object.assign(page.storage.cache, { keys, clear });
  page.chrome.answer = () => ({ ok: true, chatgpt: null, claude: false, helper: 'not-reached' });
  await erase();
  assert.match(page.textOf('note'), /^Everything is erased\./);
  assert.equal(page.textOf('state'), 'Nothing is kept in this browser yet');
});

test('with no answer from the background script and a damaged database, the page still removes the ChatGPT sign-in', async () => {
  const page = fakePage({ hash: '#data' });
  await page.storage.kept.set('canvas', CANVAS);
  page.chrome.storage.local.held.set('easel-chatgpt.account', { email: 'student@example.edu' });
  Object.assign(page.storage.cache, { clear: async () => { throw new Error(DAMAGED); } });
  page.chrome.answer = () => null;
  page.run('data-page.js');
  await page.settle();
  page.$('erase').click();
  await page.settle();
  page.$('erase-yes').click();
  await page.settle();
  assert.match(page.textOf('note'), /^Couldn’t erase everything\./);
  assert.deepEqual([[...page.chrome.storage.local.held.keys()], await page.storage.kept.keys()], [[], []]);
});
