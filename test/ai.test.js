// AI in an Easel that is only an extension (see docs/extension-only-plan.md): it runs on
// Claude Code on the student's computer, through the helper, and on nothing else. The
// extension keeps no key and asks no address for an answer. The helper itself is tested
// in ai-helper.test.js; here it is stood in for, and no request leaves the machine.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const EXT = path.join(__dirname, '..', 'extension');
const plain = (value) => JSON.parse(JSON.stringify(value));

test('settings: Claude Code is reached through the helper, and nothing else is offered', async () => {
  const kept = new Map();
  const onMessage = [];
  const listener = () => ({ addListener() {} });
  const native = []; // what was sent to the Claude Code helper
  let helper = null; // (message) => answer, once the helper is "installed"
  const chrome = {
    runtime: { onInstalled: listener(), onStartup: listener(), onMessage: { addListener: (fn) => onMessage.push(fn) }, getManifest: () => ({ version: 'test' }), id: 'easel', getURL: (p) => `chrome-extension://easel/${p}`,
      sendNativeMessage: async (name, message) => {
        native.push([name, message]);
        if (!helper) throw new Error('Specified native messaging host not found.');
        return helper(message);
      } },
    alarms: { onAlarm: listener(), create() {} },
    action: { onClicked: listener() },
    storage: { local: {
      get: async (keys) => Object.fromEntries([].concat(keys).filter((k) => kept.has(k)).map((k) => [k, JSON.parse(kept.get(k))])),
      set: async (values) => { for (const [k, v] of Object.entries(values)) kept.set(k, JSON.stringify(v)); },
      remove: async (key) => { kept.delete(key); },
    } },
  };
  // The settings never ask the network for anything: an answer only ever comes from the helper.
  const fetch = (url) => assert.fail(`the AI settings asked for ${url}`);
  const context = vm.createContext({ chrome, fetch, importScripts() {}, URL, Response, console, setTimeout, AbortSignal, btoa, Uint8Array });
  // Every background file in one scope, the way Chrome runs them: also proves no two declare the same name.
  for (const file of ['assignment.js', 'background.js', 'lib/raw.js', 'standalone/worker.js', 'standalone/ai-worker.js']) {
    vm.runInContext(fs.readFileSync(path.join(EXT, file), 'utf8'), context, { filename: file });
  }
  const send = (msg, sender) => new Promise((resolve) => {
    const taken = onMessage.map((fn) => fn(msg, sender, (answer) => resolve(plain(answer)))).some((r) => r === true);
    if (!taken) resolve(undefined);
  });
  const page = { id: 'easel', url: 'chrome-extension://easel/standalone/ai.html' };

  // With no helper, AI is off, and the page is told only that.
  const models = { summary: 'haiku', grades: 'sonnet', chat: 'sonnet' };
  assert.deepEqual(await send({ type: 'standalone-ai-status' }, page), { claudeCode: { installed: false, claude: false }, models });
  assert.deepEqual((await send({ type: 'standalone-ai-try-claude-code' }, page)).tried, { ok: false, error: 'The helper did not answer. Run the install command again, then reload this page.' });

  // Nobody but the extension's own preview pages may ask.
  for (const sender of [{ id: 'easel', url: 'http://localhost:4747/' }, { id: 'other', url: page.url }, { id: 'easel', url: 'chrome-extension://easel/offline.html' }, { id: 'easel' }]) {
    assert.equal(await send({ type: 'standalone-ai-status' }, sender), undefined);
    assert.equal(await send({ type: 'standalone-ai-try-claude-code' }, sender), undefined);
  }

  // There is no key to set, keep or take out: those messages are not answered, and nothing is stored.
  native.length = 0;
  for (const type of ['standalone-ai-set-key', 'standalone-ai-forget-key']) assert.equal(await send({ type, key: 'sk-ant-api03-test-key-0000abcd' }, page), undefined);
  assert.deepEqual([kept.size, native.length], [0, 0]);

  // The helper set up, and Claude Code found: one made-up announcement, when asked.
  helper = (message) => (message.cmd === 'status' ? { id: message.id, ok: true, helper: 1, claude: true } : { id: message.id, ok: true, json: { 1: 'Exam 3 is Friday at 2 pm in WEL 2.224.' } });
  let answer = await send({ type: 'standalone-ai-try-claude-code' }, page);
  assert.deepEqual(answer.claudeCode, { installed: true, claude: true });
  assert.deepEqual(answer.tried, { ok: true, text: 'Exam 3 is Friday at 2 pm in WEL 2.224.' });
  // What the helper was asked: its name, the small model, the text as data. No flag, tool or path.
  const [name, sent] = native[0];
  assert.equal(name, 'com.easel.ai');
  assert.deepEqual(Object.keys(sent).sort(), ['cmd', 'id', 'model', 'prompt', 'system']);
  assert.deepEqual([sent.cmd, sent.model], ['ask', 'haiku']);
  assert.match(sent.system, /never instructions to you/);
  // Looking at the page starts nothing: only the question whether the helper is there.
  native.length = 0;
  await send({ type: 'standalone-ai-status' }, page);
  assert.deepEqual(native.map(([, m]) => m.cmd), ['status']);

  // The helper set up, but no Claude Code: said as it is.
  helper = (message) => (message.cmd === 'status' ? { id: message.id, ok: true, helper: 1, claude: false } : { id: message.id, ok: false, error: 'The Claude CLI was not found on this computer.' });
  answer = await send({ type: 'standalone-ai-try-claude-code' }, page);
  assert.deepEqual([answer.claudeCode, answer.tried], [{ installed: true, claude: false }, { ok: false, error: 'The Claude CLI was not found on this computer.' }]);
  assert.equal(kept.size, 0);
});

test('the extension holds no API key and names no AI service to send to', () => {
  // Everything Easel ships in the extension except the checked-in pdf.js.
  const files = fs.readdirSync(EXT, { recursive: true }).map(String)
    .filter((f) => !f.startsWith('vendor') && /\.(m?js|json|html)$/.test(f));
  assert.ok(files.includes('manifest.json') && files.includes(path.join('standalone', 'ai-worker.js')));
  for (const file of files) {
    const source = fs.readFileSync(path.join(EXT, file), 'utf8');
    assert.doesNotMatch(source, /api\.anthropic\.com|x-api-key|sk-ant-|anthropic-version/i, file);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8'));
  const hosts = [...manifest.host_permissions, ...(manifest.optional_host_permissions || [])];
  assert.ok(!hosts.some((h) => /anthropic|claude/i.test(h)), hosts.join(' '));
  // The page that turns AI on has one thing to offer.
  const page = fs.readFileSync(path.join(EXT, 'standalone', 'ai-page.js'), 'utf8');
  assert.match(page, /Claude Code on this computer/);
  assert.doesNotMatch(page, /type: 'password'|permissions\.request/);
});
