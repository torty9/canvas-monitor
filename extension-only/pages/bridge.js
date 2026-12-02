// Where the dashboard's questions go. The current Easel's page asks its server with
// fetch('/api/…'); here the same questions, under the same names, are answered in this
// browser: from its own storage by lib/api.js, or, for the three things the AI writes,
// by the background script, which asks Claude Code through the helper, or ChatGPT.
// Nothing in this file talks to the network.

// AI is on when the student turned it on and what they chose is connected: the helper finds
// Claude Code, or they are signed in to ChatGPT (see the AI settings page). The background
// script knows; with Claude, asking it starts the helper, so not too often.
let EASEL_AI_ON = false;
let EASEL_AI_CHECKED = 0;
// Where "Manage usage" leads while answers come out of the student's ChatGPT plan; null otherwise.
let EASEL_CHATGPT_USAGE = null;
async function easelAiCheck() {
  EASEL_AI_CHECKED = Date.now();
  try {
    const status = await chrome.runtime.sendMessage({ type: 'ai-status' });
    EASEL_AI_ON = Boolean(status && status.on && status.connected);
    EASEL_CHATGPT_USAGE = EASEL_AI_ON && status.provider === 'chatgpt' && status.chatgpt ? status.chatgpt.usagePage : null;
  } catch {
    EASEL_AI_ON = false;
    EASEL_CHATGPT_USAGE = null;
  }
}
chrome.storage.onChanged.addListener((changes) => {
  if ('easel.ai' in changes) EASEL_AI_CHECKED = 0; // turned on or off on the settings page: look again
});

const EASEL_API = new EaselApi(easelStorage(), { reloadKept: true, ai: { available: () => EASEL_AI_ON } });
const EASEL_AI_PATHS = /^\/api\/(grades|summaries\/announcements|assignments\/[a-zA-Z0-9-]+\/summary)$/;

// path and options as the page would hand them to fetch(). Resolves what the page reads
// from a response: ok, status, json(), and blob() for a download.
async function easelFetch(path, options = {}) {
  const method = options.method || 'GET';
  const body = typeof options.body === 'string' && options.body ? JSON.parse(options.body) : options.body || {};
  if (path === '/api/data' && Date.now() - EASEL_AI_CHECKED > 60000) await easelAiCheck();
  let answer;
  if (method === 'POST' && EASEL_AI_PATHS.test(path) && EASEL_AI_ON) {
    answer = (await chrome.runtime.sendMessage({ type: 'api', path, body })) || { status: 400, body: { error: 'The extension did not answer. Reload this page.' } };
  } else {
    answer = await EASEL_API.request(path, { method, body });
  }
  const ok = answer.status >= 200 && answer.status < 300;
  // The page cannot draw anything without its data: that failing is an error, not an answer.
  if (!ok && path === '/api/data') throw new Error((answer.body && answer.body.error) || 'Easel could not read its storage.');
  return {
    ok,
    status: answer.status,
    json: async () => answer.body,
    blob: async () => new Blob([answer.bytes], { type: 'application/zip' }),
  };
}

// A question for Ask Easel. The events are the ones the current Easel streams: text, tool,
// session, done, error. The background script hands the question to the helper for Claude
// Code, or asks ChatGPT itself, and passes the events back over a port, which stays open for
// as long as the answer takes.
function easelChat(request, onEvent, signal) {
  return new Promise((resolve, reject) => {
    const port = chrome.runtime.connect({ name: 'chat' });
    const stop = () => {
      port.disconnect();
      reject(Object.assign(new Error('Stopped.'), { name: 'AbortError' }));
    };
    if (signal) {
      if (signal.aborted) return stop();
      signal.addEventListener('abort', stop, { once: true });
    }
    port.onMessage.addListener(onEvent);
    port.onDisconnect.addListener(() => {
      if (signal) signal.removeEventListener('abort', stop);
      resolve();
    });
    port.postMessage(request);
  });
}
