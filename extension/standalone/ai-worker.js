// Proof of concept: keeping the student's own Anthropic API key (see docs/extension-only-plan.md).
//
// Loaded by standalone/worker.js. The key is kept in chrome.storage.local on this computer,
// used only by this background script, and sent only to api.anthropic.com. A page of the
// extension can set it, take it away, and ask whether one is set; it is never handed back.
// Checking a key asks Anthropic for its list of models, which costs nothing. Nothing here
// makes a paid request.
importScripts('lib/anthropic.js');

const AI_KEY = 'standalone.ai.key';
const AI_USAGE = 'standalone.ai.usage'; // { runs, cost } so far, for the total on the settings page

async function aiStatus(extra = {}) {
  const kept = await chrome.storage.local.get([AI_KEY, AI_USAGE]);
  const key = cleanApiKey(kept[AI_KEY]);
  return {
    hasKey: Boolean(key),
    // Enough to recognise which key it is, the way the Anthropic Console shows it.
    hint: key ? `${key.slice(0, 7)}…${key.slice(-4)}` : null,
    models: AI_MODELS,
    usage: kept[AI_USAGE] || { runs: 0, cost: 0 },
    ...extra,
  };
}

async function aiSetKey(input) {
  const key = cleanApiKey(input);
  if (!key) {
    const admin = String(input || '').trim().startsWith('sk-ant-admin');
    return aiStatus({ ok: false, code: 'bad_key', error: admin
      ? 'That is an admin key, which manages a whole organization. Create an ordinary API key for Easel instead.'
      : 'That does not look like an Anthropic API key. It starts with sk-ant- and is shown once, when you create it in the Anthropic Console.' });
  }
  try {
    await checkApiKey(key);
  } catch (err) {
    // Not kept unless Anthropic accepted it.
    const wrong = 'Anthropic did not accept this key. Check that all of it was copied, or create a new one in the Anthropic Console.';
    return aiStatus({ ok: false, code: err.code || 'failed', error: err.code === 'bad_key' ? wrong : err.message });
  }
  await chrome.storage.local.set({ [AI_KEY]: key });
  return aiStatus({ ok: true });
}

async function aiForgetKey() {
  await chrome.storage.local.remove(AI_KEY);
  return aiStatus({ ok: true });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !msg || typeof msg.type !== 'string' || !msg.type.startsWith('standalone-ai-')) return;
  // Only the extension's own preview pages may ask.
  if (!sender.url || !sender.url.startsWith(chrome.runtime.getURL('standalone/'))) return;
  let answer;
  if (msg.type === 'standalone-ai-status') answer = aiStatus();
  else if (msg.type === 'standalone-ai-set-key') answer = aiSetKey(msg.key);
  else if (msg.type === 'standalone-ai-forget-key') answer = aiForgetKey();
  else return;
  answer.then(sendResponse, () => sendResponse({ ok: false, code: 'failed', error: 'Something went wrong in the extension.' }));
  return true; // answer asynchronously
});
