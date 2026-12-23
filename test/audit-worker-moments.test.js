// What happens at the same moment as something else: a Canvas link changed among many classes, a
// button pressed while everything is being erased, and a ChatGPT sign-in that ends, is left, or loses
// its background script in the second it is being finished.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { background, wait, until } = require('./support/background');
const { fakeOpenAI, said } = require('./support/fake-openai');
const { memoryStorage } = require('./support/memory');
const { ChatGPT } = require('../extension-only/lib/chatgpt');

const WRONG = 'https://typo.instructure.com';
const RIGHT = 'https://school.instructure.com';

test('a link corrected while twelve classes are being read: the right Canvas is answered from at once', async () => {
  for (const part of ['/api/v1/courses?', '/assignments?', '/announcements?']) {
    const ext = await background({ answer: (url) => {
      const { origin, pathname } = new URL(url);
      if (pathname !== '/api/v1/courses') return [];
      return Array.from({ length: origin === WRONG ? 12 : 1 }, (_, n) => ({ id: (origin === WRONG ? 700 : 10) + n, name: `Class ${n}`, course_code: `C ${n}`, enrollments: [{ type: 'student' }] }));
    } });
    const connect = (canvas) => ext.api().request('/api/canvas', { method: 'POST', body: { canvas } });
    await connect(WRONG);
    const gate = ext.net.gate(part);
    const first = ext.send({ type: 'sync' });
    await gate.reached();
    ext.net.gates.length = 0; // what is asked from here on is answered
    const at = Date.now(), before = ext.net.sent.length;
    await connect(RIGHT);
    assert.deepEqual(await ext.send({ type: 'sync' }), { ok: true, error: null });
    assert.ok(Date.now() - at < 500, `${part}: answered after ${Date.now() - at} ms`);
    assert.deepEqual([(await first).ok, ext.net.sent.slice(before).filter((url) => url.startsWith(WRONG))], [true, []], part);
    assert.deepEqual((await ext.storage.cache.get('raw')).snapshot.map((x) => x.c.id), [10]);
  }
});

const SETTINGS = { type: 'ai-provider', provider: 'chatgpt' };
async function onChatGPT() {
  const ai = fakeOpenAI();
  const ext = await background({ answer: (url, init) => ai.fetch(url, init) });
  await ext.send(SETTINGS);
  await ext.send({ type: 'chatgpt-begin' });
  assert.equal((await ext.signedIn(ai)).on, true);
  return { ai, ext };
}
const runningOut = async (ext) => {
  const account = (await ext.local.get('easel-chatgpt.account'))['easel-chatgpt.account'];
  await ext.local.set({ 'easel-chatgpt.account': { ...account, expires_at: Date.now() } });
};

test('what is asked of AI while everything is being erased waits for the end of it: nothing is sent, and nothing comes back', async () => {
  for (const press of [{ type: 'ai-try' }, { type: 'ai-status' }, { type: 'api', path: '/api/summaries/announcements', body: { ids: [1] } }]) {
    const { ai, ext } = await onChatGPT();
    await runningOut(ext);
    ai.reply(said('{"1": "Late."}'));
    const gate = ext.net.gate('/oauth/revoke');
    const erased = ext.send({ type: 'erase' });
    await gate.reached();
    const before = ext.net.sent.length;
    let answered = false;
    const pressed = ext.send(press).then((answer) => { answered = true; return answer; });
    await wait(40);
    assert.deepEqual([ext.net.sent.length - before, answered], [0, false], press.type);
    gate.open();
    assert.equal((await erased).ok, true);
    const answer = await pressed;
    if (press.type === 'ai-try') assert.deepEqual(answer.tried, { ok: false, error: 'AI is off. Turn on AI to test it.' });
    if (press.type !== 'api') assert.deepEqual([answer.on, answer.chatgpt.known], [false, false]);
    await wait(20);
    assert.deepEqual([ext.keys(), ai.refresh, ai.of('/responses').length], [[], null, 0], press.type);
  }
});

// The library by itself: a token set that is given up is not renewed, and a renewal under way keeps nothing.
test('a sign-in that was given up is not written back by a renewal', async () => {
  const setUp = async () => {
    const ai = fakeOpenAI();
    const storage = memoryStorage();
    const held = {};
    const gpt = new ChatGPT({ kept: storage.kept, pending: storage.cache, fetch: async (url, init) => {
      const gate = Object.keys(held).find((part) => url.includes(part));
      if (gate) await held[gate];
      return ai.fetch(url, init);
    } });
    assert.deepEqual(await gpt.finish(ai.approve((await gpt.begin()).url)), { ok: true });
    const hold = (part) => { let open; held[part] = new Promise((resolve) => { open = () => { delete held[part]; resolve(); }; }); return open; };
    return { ai, gpt, kept: storage.kept, hold };
  };
  // Asked for while OpenAI is being told of the sign-out.
  {
    const { ai, gpt, kept, hold } = await setUp();
    const open = hold('/oauth/revoke');
    const out = gpt.signOut({ everything: true });
    await wait(10);
    const renewals = ai.of('/oauth/token').length;
    const refused = assert.rejects(gpt.token(true), /isn’t connected/);
    await wait(10);
    open();
    await refused;
    assert.deepEqual(await out, { revoked: true });
    await wait(10);
    assert.deepEqual([await kept.keys(), ai.of('/oauth/token').length - renewals], [[], 0]);
  }
  // Under way already: what it brings is given back, and the one who asked for it gets no token.
  for (const everything of [true, false]) {
    const { ai, gpt, kept, hold } = await setUp();
    const open = hold('/oauth/token');
    const refused = assert.rejects(gpt.token(true), /isn’t connected/);
    await wait(10);
    const writes = [];
    const set = kept.set;
    kept.set = (key, value) => { writes.push([key, Boolean(value && value.refresh_token)]); return set(key, value); };
    const out = gpt.signOut({ everything });
    open();
    assert.deepEqual(await out, { revoked: true });
    await refused;
    assert.deepEqual([writes, ai.refresh, ai.revoked.length], [everything ? [] : [['account', false]], null, 1]);
  }
  // Another account was signed in to meanwhile: the renewal of the first does not take its place.
  {
    const { ai, gpt, kept, hold } = await setUp();
    const next = ai.approve((await gpt.begin({ fresh: true })).url);
    const open = hold('refresh_token');
    const real = gpt.fetch;
    gpt.fetch = (url, init) => real(String(init && init.body).includes('grant_type=refresh_token') ? `${url}?refresh_token` : url, init);
    ai.fetch = ((fetch) => (url, init) => fetch(url.replace('?refresh_token', ''), init))(ai.fetch);
    const token = gpt.token(true);
    await wait(10);
    ai.person = { sub: 'user-other', email: 'other@example.edu' };
    assert.deepEqual(await gpt.finish(next), { ok: true });
    const { access_token: good } = await kept.get('account');
    open();
    assert.equal(await token, good);
    assert.deepEqual([(await kept.get('account')).email, (await kept.get('account')).access_token], ['other@example.edu', good]);
  }
});

// Storage and OpenAI answer some moments late here, as they do in Chrome, so that something else can happen at every one of them.
const ticks = async (n) => { for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve)); };
function slow(area) {
  let line = Promise.resolve();
  for (const op of ['get', 'set', 'remove']) {
    const real = area[op];
    area[op] = (...args) => {
      const done = line.then(async () => { await ticks(1); return real(...args); });
      line = done.catch(() => {});
      return done.then(async (value) => { await ticks(1); return value; });
    };
  }
}
const FINISHED = (ext) => until(() => !ext.session.held.has('easel-chatgpt-open.tab'), 'the sign-in stayed open');
async function finishing(moment) {
  const ai = fakeOpenAI();
  const answer = async (url, init) => { await ticks(3); return ai.fetch(url, init); };
  const ext = await background({ answer });
  await ext.send(SETTINGS);
  slow(ext.local);
  slow(ext.session);
  await ext.send({ type: 'chatgpt-begin' });
  ext.origins = ['http://127.0.0.1/*'];
  ext.arrive(ai.approve(ext.signInPage().url));
  await ticks(moment);
  return { ai, ext, answer };
}
const MOMENTS = Array.from({ length: 50 }, (_, n) => n); // all of it, and a little after
const atEvery = (check) => Promise.all(MOMENTS.map(check));

test('a sign-in that ends while it is being finished is over, at whatever moment: AI is not on, and its token is given back', async () => {
  for (const end of [{ type: 'ai-provider', provider: 'claude' }, { type: 'chatgpt-sign-out' }, { type: 'chatgpt-cancel' }]) {
    await atEvery(async (moment) => {
      const { ai, ext } = await finishing(moment);
      await ext.send(end);
      await ticks(120);
      const now = await ext.send({ type: 'ai-status' });
      const what = `${end.type} at ${moment}`;
      // "Cancel" after the last step has nothing left to cancel: then it is all there.
      if (end.type === 'chatgpt-cancel' && now.on) {
        assert.ok(moment > 30 && now.connected && ai.refresh, what);
        return;
      }
      assert.deepEqual([now.on, now.chatgptTab, now.chatgptSignIn, ext.origins], [false, undefined, undefined, []], what);
      assert.equal(now.provider, end.provider || 'chatgpt', what);
      // Changing to Claude is no sign-out: one that had come through stays connected.
      if (end.provider) assert.equal(now.chatgpt.signedIn, Boolean(ai.refresh), what);
      else assert.deepEqual([now.chatgpt.signedIn, ai.refresh], [false, null], what);
    });
  }
});

test('Chrome stops the background script while a sign-in is being finished: Settings says what is so', async () => {
  const seen = new Set();
  await atEvery(async (moment) => {
    const { ai, ext, answer } = await finishing(moment);
    if (!ext.session.held.has('easel-chatgpt-open.tab') || !JSON.parse(ext.session.held.get('easel-chatgpt-open.tab')).finishing) return;
    const again = await background({ answer, local: new Map(ext.local.held), session: new Map(ext.session.held) });
    const now = await again.send({ type: 'ai-status' });
    // Connected with AI on, or not connected and told to try again. Never one with the words of the other.
    const through = now.chatgpt.signedIn;
    seen.add(through);
    assert.deepEqual([now.on, now.connected, now.chatgptTab, now.chatgptSignIn], [through, through, undefined,
      through ? undefined : { ok: false, error: 'The sign-in wasn’t finished. Click “Continue with ChatGPT” to try again.' }], `stopped at ${moment}`);
    assert.deepEqual([...again.session.held.keys()], []);
    assert.ok(ai);
  });
  assert.deepEqual([...seen].sort(), [false, true], 'both were seen');
});

test('stopped after it came through, without the plan: connected, AI off, and no word of a failure', async () => {
  const ai = fakeOpenAI();
  ai.scope = 'openid profile email offline_access';
  const ext = await background({ answer: ai.fetch });
  await ext.send(SETTINGS);
  await ext.send({ type: 'chatgpt-begin' });
  const open = JSON.parse(ext.session.held.get('easel-chatgpt-open.tab'));
  await ext.signedIn(ai);
  ext.session.held.set('easel-chatgpt-open.tab', JSON.stringify({ ...open, finishing: true }));
  const again = await background({ answer: ai.fetch, local: ext.local.held, session: ext.session.held });
  const now = await again.send({ type: 'ai-status' });
  assert.deepEqual([now.on, now.connected, now.chatgpt.signedIn, now.chatgptSignIn], [false, false, true, undefined]);
  // One that had been connected before is not taken for the one that did not come through.
  ext.session.held.set('easel-chatgpt-open.tab', JSON.stringify({ ...open, was: JSON.parse(ext.local.held.get('easel-chatgpt.account')).saved_at, finishing: true }));
  const third = await background({ answer: ai.fetch, local: ext.local.held, session: ext.session.held });
  assert.match((await third.send({ type: 'ai-status' })).chatgptSignIn.error, /wasn’t finished/);
});

test('a second sign-in comes back while the first is still being given back: the second counts', async () => {
  const ai = fakeOpenAI();
  const ext = await background({ answer: ai.fetch });
  await ext.send(SETTINGS);
  await ext.send({ type: 'chatgpt-begin' });
  const gate = ext.net.gate('/oauth/token');
  ext.arrive(ai.approve(ext.signInPage().url));
  await gate.reached();
  ext.net.gates.length = 0;
  ext.origins = ['http://127.0.0.1/*'];
  assert.deepEqual(await ext.send({ type: 'chatgpt-begin' }), { ok: true });
  const second = [...ext.tabs.open.values()].findLast((tab) => tab.url.startsWith('https://auth.openai.com/'));
  ext.arrive(ai.approve(second.url), second);
  await FINISHED(ext);
  const now = await ext.send({ type: 'ai-status' });
  assert.deepEqual([now.on, now.connected, now.chatgptSignIn], [true, true, undefined]);
  gate.open();
  await wait(20);
  assert.deepEqual([(await ext.send({ type: 'ai-status' })).connected, ai.revoked.length], [true, 1], 'what the first one brings is given back');
});
