// pages/bridge.js: how AI is doing is asked every ten minutes, and after an answer that failed with the next look at the data.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { memoryStorage } = require('./support/memory');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'extension-only', 'pages', 'bridge.js'), 'utf8');

async function bridge() {
  const storage = memoryStorage();
  await storage.kept.set('ai', { on: true });
  const page = { asked: 0, connected: true, answer: { status: 200, body: {} }, ports: [] };
  class EaselApi { async request() { return { status: 200, body: {} }; } }
  const context = vm.createContext({
    easelStorage: () => storage, EaselApi, Date, Promise, Blob, JSON, console,
    chrome: {
      runtime: {
        sendMessage: async (m) => { if (m.type !== 'ai-status') return page.answer; page.asked += 1; return { on: true, connected: page.connected, provider: 'claude' }; },
        connect: () => { const port = { heard: [], onMessage: { addListener: (fn) => port.heard.push(fn) }, onDisconnect: { addListener() {} }, postMessage() {}, disconnect() {} }; page.ports.push(port); return port; },
      },
      storage: { onChanged: { addListener() {} } },
    },
  });
  vm.runInContext(SOURCE, context, { filename: 'bridge.js' });
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  page.fetch = async (address, options) => { const res = await vm.runInContext('easelFetch', context)(address, options); await settle(); return res; };
  page.chat = (heard) => { vm.runInContext('easelChat', context)({}, (e) => heard.push(e)); return page.ports.at(-1); };
  page.on = () => vm.runInContext('EASEL_AI_ON', context);
  await page.fetch('/api/data');
  assert.equal(page.asked, 1);
  await page.fetch('/api/data');
  assert.equal(page.asked, 1, 'not again within ten minutes');
  return page;
}
const POST = { method: 'POST', body: '{}' };

test('after an AI answer that failed, how AI is doing is asked again with the next look at the data', async () => {
  for (const answer of [{ status: 200, body: { error: 'Claude Code is signed out.' } }, { status: 400, body: { error: 'no' } }, { status: 200, body: { unavailable: true } }, null]) {
    const page = await bridge();
    page.answer = answer;
    page.connected = false; // signed out meanwhile
    await page.fetch('/api/assignments/11/summary', POST);
    assert.equal(page.asked, 1, 'not at once: a failure is not followed by a question of its own');
    await page.fetch('/api/data');
    assert.deepEqual([page.asked, page.on()], [2, false]);
    await page.fetch('/api/data');
    assert.equal(page.asked, 2, 'once');
  }
});

test('an answer that came is no reason to ask', async () => {
  const page = await bridge();
  for (const body of [{ summary: 'A lab report.' }, { empty: true }]) {
    page.answer = { status: 200, body };
    await page.fetch('/api/assignments/11/summary', POST);
    await page.fetch('/api/data');
  }
  assert.equal(page.asked, 1);
});

test('the same for Ask Easel: an answer that ends in an error', async () => {
  const page = await bridge();
  const heard = [];
  const port = page.chat(heard);
  for (const event of [{ type: 'text', text: 'It is' }, { type: 'done' }]) for (const fn of port.heard) fn(event);
  await page.fetch('/api/data');
  assert.equal(page.asked, 1);
  for (const fn of port.heard) fn({ type: 'error', message: 'Claude Code is signed out.' });
  await page.fetch('/api/data');
  assert.equal(page.asked, 2);
  assert.deepEqual(heard.map((e) => e.type), ['text', 'done', 'error'], 'the page hears every event');
});
