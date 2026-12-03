// Where the dashboard's questions go. The page asks by method and path ('/api/…'), as it
// would ask a server, and is answered in this browser: from its own storage by lib/api.js,
// or, for the three things the AI writes,
// by the background script, which asks Claude Code through the helper, or ChatGPT.
// Nothing in this file talks to the network.

// AI is on when the student turned it on and what they chose is connected: the helper finds
// Claude Code, or they are signed in to ChatGPT (see AI in Settings). The background
// script knows; with Claude, asking it starts the helper, so not too often, and not at all
// while the switch is off. The page is never kept waiting for that answer: the switch as it
// is kept counts until the background script has said more (a question it cannot answer is
// answered "not available" by the background script itself).
let EASEL_AI_ON = false;
let EASEL_AI_CHECKED = 0;
// Where "Manage usage" leads while answers come out of the student's ChatGPT plan; null otherwise.
let EASEL_CHATGPT_USAGE = null;
let EASEL_AI_ASKED = null; // the question to the background script while it is under way
let EASEL_AI_KNOWN = false; // the background script has answered since the switch last moved
// AI is on and runs on Claude, but Chrome is not letting Easel talk to its helper (see AI in
// Settings). Ask Easel then says so, with a button that has Chrome ask the student again.
let EASEL_AI_SHUT = false;
// In answer to that button: Chrome shows its question only to a page, and only after a click.
async function easelAllowClaude() {
  const yes = await chrome.permissions.request({ permissions: ['nativeMessaging'] }).catch(() => false);
  if (yes) EASEL_AI_SHUT = false;
  EASEL_AI_CHECKED = 0;
  EASEL_AI_KNOWN = false;
  return yes;
}
async function easelAiCheck() {
  EASEL_AI_CHECKED = Date.now();
  let on = false;
  try {
    on = Boolean(((await easelStorage().kept.get('ai')) || {}).on);
  } catch {
    on = false;
  }
  if (!on) {
    EASEL_AI_ON = false;
    EASEL_AI_SHUT = false;
    EASEL_CHATGPT_USAGE = null;
    return;
  }
  if (!EASEL_AI_KNOWN) EASEL_AI_ON = true; // until the background script says otherwise
  EASEL_AI_ASKED = EASEL_AI_ASKED || chrome.runtime.sendMessage({ type: 'ai-status' }).then((status) => {
    EASEL_AI_KNOWN = true;
    EASEL_AI_ON = Boolean(status && status.on && status.connected);
    EASEL_AI_SHUT = Boolean(status && status.on && status.provider !== 'chatgpt' && status.claudeCode && status.claudeCode.allowed === false);
    EASEL_CHATGPT_USAGE = EASEL_AI_ON && status.provider === 'chatgpt' && status.chatgpt ? status.chatgpt.usagePage : null;
  }, () => {
    EASEL_AI_KNOWN = true;
    EASEL_AI_ON = false;
    EASEL_AI_SHUT = false;
    EASEL_CHATGPT_USAGE = null;
  }).finally(() => {
    EASEL_AI_ASKED = null;
  });
}
chrome.storage.onChanged.addListener((changes) => {
  // Turned on or off on the settings page: look again.
  if ('easel.ai' in changes) {
    EASEL_AI_CHECKED = 0;
    EASEL_AI_KNOWN = false;
  }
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
  if (!ok && path === '/api/data') throw new Error((answer.body && answer.body.error) || 'Easel couldn’t read its storage.');
  return {
    ok,
    status: answer.status,
    json: async () => answer.body,
    blob: async () => new Blob([answer.bytes], { type: 'application/zip' }),
  };
}

// A question for Ask Easel. The answer comes as events: text, tool,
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
