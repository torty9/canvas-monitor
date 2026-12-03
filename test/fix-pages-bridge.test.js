// pages/bridge.js: the dashboard's first draw does not wait for the AI status, and with AI
// switched off the background script (and so the Claude helper) is not asked at all.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { memoryStorage } = require('../extension-only/lib/storage');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'extension-only', 'pages', 'bridge.js'), 'utf8');

function bridge(statusAnswer) {
  const storage = memoryStorage();
  const sent = [];
  const listeners = [];
  const available = [];
  class EaselApi {
    constructor(store, options) { this.options = options; }
    async request(address) { available.push(this.options.ai.available()); return { status: 200, body: { path: address } }; }
  }
  const context = vm.createContext({
    easelStorage: () => storage, EaselApi, Date, Promise, Blob, JSON, console,
    chrome: { runtime: { sendMessage: (m) => { sent.push(m); return statusAnswer(m); } }, storage: { onChanged: { addListener: (fn) => listeners.push(fn) } } },
  });
  vm.runInContext(SOURCE, context, { filename: 'bridge.js' });
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
  return { storage, sent, listeners, available, context, settle, fetch: (p) => vm.runInContext('easelFetch', context)(p) };
}

test('with AI off, the dashboard\'s data is answered without asking the background script', async () => {
  const page = bridge(() => new Promise(() => {})); // a helper that never answers
  const res = await page.fetch('/api/data');
  assert.equal(res.ok, true);
  assert.deepEqual(page.sent, []);
  assert.deepEqual(page.available, [false]);
});

test('with AI on, the first draw does not wait for the helper; the switch counts until the background script answers', async () => {
  let answer;
  const page = bridge(() => new Promise((resolve) => { answer = resolve; }));
  await page.storage.kept.set('ai', { on: true });
  const res = await page.fetch('/api/data'); // resolves although the status has not come back
  assert.equal(res.ok, true);
  assert.deepEqual(JSON.parse(JSON.stringify(page.sent)), [{ type: 'ai-status' }]);
  assert.deepEqual(page.available, [true]);
  // The background script says Claude Code is not there after all: from then on, AI is off.
  answer({ on: true, connected: false, provider: 'claude' });
  await page.settle();
  vm.runInContext('EASEL_AI_CHECKED = 0', page.context);
  await page.fetch('/api/data');
  assert.deepEqual(page.available, [true, false]);
  assert.equal(page.sent.length, 2, 'asked again after a minute, while the switch is on');
});
