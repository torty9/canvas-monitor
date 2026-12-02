// Proof of concept: Easel with no local server (see docs/extension-only-plan.md).
//
// Loaded at the end of background.js. On request from the preview page in this folder it
// reads Canvas with collectSnapshot() and keeps the result in chrome.storage.local, where
// the page picks it up. Nothing here talks to localhost, and nothing in the server path
// uses it: the dashboard on localhost:4747 works exactly as before.
importScripts('lib/raw.js');
importScripts('standalone/ai-worker.js'); // the other half of the preview: AI through Claude Code on this computer

const STANDALONE_RAW = 'standalone.raw'; // what acceptSnapshot() returns
const STANDALONE_STATUS = 'standalone.status'; // { at, ok, error, signedOut }

let standaloneInFlight = null;

function standaloneSync(address) {
  if (standaloneInFlight) return standaloneInFlight;
  standaloneInFlight = (async () => {
    const canvas = canvasFromInput(address);
    if (!canvas) return { ok: false, error: 'That does not look like a Canvas address.' };
    const now = new Date().toISOString();
    let status;
    try {
      const collected = await collectSnapshot(canvas);
      const previous = (await chrome.storage.local.get(STANDALONE_RAW))[STANDALONE_RAW] || null;
      await chrome.storage.local.set({ [STANDALONE_RAW]: acceptSnapshot(previous, canvas, collected, now) });
      status = { at: now, ok: true, error: null, signedOut: false };
    } catch (err) {
      // What was read last time stays; the page says how old it is.
      status = { at: now, ok: false, error: String((err && err.message) || err).slice(0, 300), signedOut: Boolean(err && err.code === 'signed_out') };
    }
    await chrome.storage.local.set({ [STANDALONE_STATUS]: status });
    return status;
  })().finally(() => {
    standaloneInFlight = null;
  });
  return standaloneInFlight;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !msg || msg.type !== 'standalone-sync') return;
  // Only the extension's own preview page may ask; the address it sends is checked again above.
  if (!sender.url || !sender.url.startsWith(chrome.runtime.getURL('standalone/'))) return;
  standaloneSync(msg.canvas).then(sendResponse);
  return true; // answer asynchronously
});
