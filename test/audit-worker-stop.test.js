// "When you turn AI off, Easel sends nothing more" (pages/privacy.html). The same goes for changing
// to the other service, signing out of ChatGPT, and erasing: what is under way ends, whatever it was
// waiting for, and no request with a class's text begins after that.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { background, wait, until } = require('./support/background');
const { fakeOpenAI, said, asked } = require('./support/fake-openai');

const CANVAS = 'https://school.instructure.com';
const NEWS = 'The review session moves to Room 12.';
// Two prompts' worth of announcements: eight go in one.
const announcements = Array.from({ length: 12 }, (_, n) => ({ id: n + 1, title: `News ${n + 1}`, posted_at: '2026-12-01T10:00:00Z', text: NEWS, context_code: 'course_10' }));
const IDS = announcements.map((a) => a.id);
const SUMMARIES = JSON.stringify(Object.fromEntries(Array.from({ length: 8 }, (_, n) => [n + 1, `Summary ${n + 1}`])));
const summarise = (ext) => ext.send({ type: 'api', path: '/api/summaries/announcements', body: { ids: IDS } }).then((r) => r.body);

// One class with nothing in it but its announcements, read the way Easel reads it.
const canvas = (url) => {
  if (url.startsWith(`${CANVAS}/api/v1/courses?`)) return [{ id: 10, name: 'Intro Biology', course_code: 'BIO 101', enrollments: [{ type: 'student' }] }];
  if (url.startsWith(`${CANVAS}/api/v1/`)) return [];
  return new Response('not found', { status: 404 });
};
async function withClasses(ext) {
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  assert.deepEqual(await ext.send({ type: 'sync' }), { ok: true, error: null });
  await ext.storage.cache.set('raw', { ...(await ext.storage.cache.get('raw')), announcements });
  return ext;
}
// Easel with ChatGPT connected and AI on.
async function onChatGPT() {
  const ai = fakeOpenAI();
  const ext = await withClasses(await background({ answer: (url, init) => (url.startsWith(CANVAS) ? canvas(url) : ai.fetch(url, init)) }));
  await ext.send({ type: 'ai-provider', provider: 'chatgpt' });
  await ext.send({ type: 'chatgpt-begin' });
  assert.equal((await ext.signedIn(ai)).on, true);
  ai.requests.length = 0;
  // The requests with a class's text in them, or a question with Easel's overview.
  const classText = () => ai.of('/responses').length;
  return { ai, ext, classText };
}
// The four ways it ends, and why the answer says it did.
const ENDS = [
  [{ type: 'ai-set', on: false }, 'AI was turned off, so nothing more was sent.'],
  [{ type: 'ai-provider', provider: 'claude' }, 'You switched to Claude, so nothing more was sent to ChatGPT.'],
  [{ type: 'chatgpt-sign-out' }, 'You signed out of ChatGPT, so nothing more was sent.'],
  [{ type: 'erase' }, 'Everything Easel kept was just erased, so nothing more was sent.'],
];
const kept = (ext) => ext.keys().filter((k) => /chatgpt/.test(k));

test('on ChatGPT: whatever a summary is waiting for, it ends there, and its text is not sent after that', async () => {
  for (const [end, why] of ENDS) {
    // A short rate limit is waited for before the same text would be sent again.
    {
      const { ai, ext, classText } = await onChatGPT();
      ai.reply(new Response('{}', { status: 429, headers: { 'retry-after': '0.3' } }), said(SUMMARIES), said(SUMMARIES));
      const answer = summarise(ext);
      await until(classText, 'nothing was sent');
      await wait(20);
      await ext.send(end);
      assert.deepEqual(await answer, { summaries: {}, error: why }, `${end.type}, during a rate limit`);
      await wait(400);
      assert.equal(classText(), 1, `${end.type}, during a rate limit`);
    }
    // The list of the account's models, or a new token, comes before the text.
    for (const [what, slow, before] of [
      ['the list of models', '/v1/models', (ext) => ext.local.remove('easel-chatgpt.models')],
      ['a renewed sign-in', '/oauth/token', async (ext) => {
        const account = (await ext.local.get('easel-chatgpt.account'))['easel-chatgpt.account'];
        await ext.local.set({ 'easel-chatgpt.account': { ...account, expires_at: Date.now() } });
      }]]) {
      const { ai, ext, classText } = await onChatGPT();
      await before(ext);
      ai.reply(said(SUMMARIES), said(SUMMARIES));
      const gate = ext.net.gate(slow);
      const answer = summarise(ext);
      await gate.reached();
      const ended = ext.send(end);
      assert.deepEqual(await answer, { summaries: {}, error: why }, `${end.type}, during ${what}: said at once`);
      gate.open();
      await ended;
      await wait(30);
      assert.equal(classText(), 0, `${end.type}, during ${what}`);
    }
    // The first prompt is being answered: that request is dropped, and the second is never made.
    {
      const { ai, ext, classText } = await onChatGPT();
      ai.reply(said(SUMMARIES), said(SUMMARIES));
      const gate = ext.net.gate('/v1/responses');
      const answer = summarise(ext);
      await gate.reached();
      await ext.send(end);
      assert.deepEqual([await answer, gate.stopped], [{ summaries: {}, error: why }, 1], `${end.type}, during the answer`);
      gate.open();
      await wait(30);
      assert.ok(classText() <= 1, `${end.type}: the rest of the announcements is not sent`);
      assert.deepEqual(await ext.storage.kept.get('summaries'), null, `${end.type}: nothing came of it`);
    }
  }
});

test('on ChatGPT: a test, and an answer in Ask Easel, end the same way', async () => {
  for (const [end, why] of ENDS) {
    const { ai, ext, classText } = await onChatGPT();
    ai.reply(said('{"1": "Late."}'));
    const gate = ext.net.gate('/v1/responses');
    const tried = ext.send({ type: 'ai-try' });
    await gate.reached();
    await ext.send(end);
    assert.deepEqual([(await tried).tried, gate.stopped], [{ ok: false, error: why }, 1], end.type);
    assert.ok(classText() <= 1);
  }
  // The model keeps asking to look things up. Telling OpenAI about the sign-out is slow, and no round goes out meanwhile.
  const { ai, ext, classText } = await onChatGPT();
  ai.reply(...Array.from({ length: 8 }, () => async () => { await wait(20); return asked(['read_file', { path: 'overview.md' }]); }));
  const slow = ext.net.gate('/oauth/revoke');
  const port = ext.chat();
  await until(() => classText() >= 2, 'Ask Easel asked nothing');
  const out = ext.send({ type: 'chatgpt-sign-out' });
  await slow.reached();
  const sofar = classText();
  await wait(120);
  assert.equal(classText(), sofar);
  assert.deepEqual([port.posted.at(-1), port.disconnected], [{ type: 'error', message: 'You signed out of ChatGPT, so this answer was stopped.' }, true]);
  slow.open();
  assert.deepEqual([(await out).chatgptSignedOut, (await out).on], [{ revoked: true }, false]);
});

test('signing out while the sign-in is being renewed gives up the renewed one, and nothing is left', async () => {
  const { ai, ext } = await onChatGPT();
  const account = (await ext.local.get('easel-chatgpt.account'))['easel-chatgpt.account'];
  await ext.local.set({ 'easel-chatgpt.account': { ...account, expires_at: Date.now() } });
  const gate = ext.net.gate('/oauth/token');
  const answer = summarise(ext);
  await gate.reached();
  const out = ext.send({ type: 'chatgpt-sign-out' });
  await answer;
  gate.open();
  assert.deepEqual((await out).chatgptSignedOut, { revoked: true });
  assert.deepEqual([ai.refresh, ai.access.size, (await out).chatgpt.signedIn], [null, 0, false]);
  assert.doesNotMatch([...ext.local.held.values()].join(), /access-\d|refresh-\d/);
});

test('turned on again, the same summaries are asked for afresh', async () => {
  const { ai, ext } = await onChatGPT();
  const gate = ext.net.gate('/v1/responses');
  const answer = summarise(ext);
  await gate.reached();
  await ext.send({ type: 'ai-set', on: false });
  assert.match((await answer).error, /turned off/);
  assert.deepEqual(await summarise(ext), { summaries: {}, unavailable: true });
  gate.open();
  await ext.send({ type: 'ai-set', on: true });
  ai.replies.length = 0;
  ai.reply(said(SUMMARIES), said(SUMMARIES));
  assert.equal(Object.keys((await summarise(ext)).summaries).length, 12);
});

test('on Claude: the helper is let go of, which stops Claude Code, and nothing more is asked of it', async () => {
  const NOT_NOW = [{ type: 'ai-setup', start: false }, 'AI was turned off, so nothing more was sent.'];
  const ends = [ENDS[0], [{ type: 'ai-provider', provider: 'chatgpt' }, 'You switched to ChatGPT, so nothing more was sent to Claude.'], ENDS[3], NOT_NOW];
  for (const [end, why] of ends) {
    const ext = await withClasses(await background({ answer: canvas, helper: (m) => (m.cmd === 'status' ? { ok: true, helper: 3, claude: true, signedIn: true } : m.cmd === 'forget' ? { ok: true, forgotten: true } : new Promise(() => {})) }));
    await ext.send({ type: 'ai-set', on: true });
    const answer = summarise(ext);
    const tried = ext.send({ type: 'ai-try' });
    await until(() => ext.helperPorts.length === 2, 'the helper was not asked');
    assert.ok(ext.helperPorts.every((p) => !p.disconnected));
    await ext.send(end);
    assert.deepEqual([await answer, (await tried).tried], [{ summaries: {}, error: why }, { ok: false, error: why }], end.type);
    assert.deepEqual([ext.helperPorts.map((p) => p.disconnected), ext.asked.filter((m) => m.cmd === 'ask').length], [[true, true], 2], end.type);
  }
});

test('a sign-in that is being finished connects nothing once it was signed out of, cancelled, or erased', async () => {
  for (const end of [{ type: 'erase' }, { type: 'chatgpt-sign-out' }, { type: 'chatgpt-cancel' }]) {
    const ai = fakeOpenAI();
    const ext = await background({ answer: (url, init) => ai.fetch(url, init) });
    await ext.send({ type: 'ai-provider', provider: 'chatgpt' });
    await ext.send({ type: 'chatgpt-begin' });
    const gate = ext.net.gate('/oauth/token');
    ext.arrive(ai.approve(ext.signInPage().url));
    await gate.reached();
    const ended = ext.send(end);
    await wait(20);
    gate.open();
    const answer = await ended;
    await wait(20);
    const status = await ext.send({ type: 'ai-status' });
    assert.deepEqual([status.on, status.chatgpt.signedIn, status.chatgpt.models], [false, false, null], end.type);
    assert.deepEqual([ai.revoked.length, ai.refresh], [1, null], `${end.type}: OpenAI is told that what it gave is not wanted`);
    assert.equal(ai.of('/v1/models').length, 0);
    if (end.type === 'erase') {
      assert.deepEqual([answer.ok, answer.chatgpt], [true, { revoked: true }]);
      assert.deepEqual(ext.keys(), [], 'nothing comes back after an erase');
    } else assert.deepEqual(kept(ext), ['easel-chatgpt.host']);
  }
});

test('an erase has the last word over what was pressed just before it', async () => {
  const ai = fakeOpenAI();
  const slowHelper = (m) => (m.cmd === 'status' ? wait(40).then(() => ({ ok: true, helper: 3, claude: true, signedIn: true })) : { ok: true, forgotten: true });
  for (const press of [{ type: 'ai-set', on: true }, { type: 'ai-setup', start: true }, { type: 'ai-provider', provider: 'chatgpt' }, { type: 'ai-status' }, { type: 'chatgpt-begin' }]) {
    const ext = await background({ answer: (url, init) => ai.fetch(url, init), helper: slowHelper });
    await ext.storage.kept.set('ai', { on: false, settingUp: true });
    const pressed = ext.send(press);
    const erased = ext.send({ type: 'erase' });
    await Promise.all([pressed, erased]);
    await wait(60);
    assert.deepEqual(ext.keys(), [], press.type);
  }
});
