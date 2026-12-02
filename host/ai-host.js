// Native-messaging helper for the AI features, for an Easel that is only an extension.
//
// An extension cannot start a program. This small helper can: Chrome starts it when the
// extension asks, and it runs the Claude CLI (Claude Code) that is installed and signed in
// on this computer, so summaries and the chat run on the student's own Claude account.
//
// What it will and will not do is decided here, not by what the extension sends:
//   - a summary or grading scheme is one run with no tools at all, in an empty folder;
//   - the chat may only read the folder this helper writes the student's export into;
//   - the models are the small and the middle one, never the largest;
//   - nothing the extension sends can name a program, a flag or a path outside that folder.
// Signing in is Claude Code's own: when asked, the helper starts "claude auth login", which
// opens Claude's sign-in page in the browser and waits. The helper sees no password and no
// token, and hands the extension only "signed in or not" and the name of the plan.
// The flags themselves are the ones Easel already uses, in lib/summaries.js and lib/chat.js.
//
// Proof of concept (see docs/extension-only-plan.md). The server does not use it.
// Register it with: node scripts/install-ai-helper.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { Chat, findClaude } = require('../lib/chat');
const { Summaries } = require('../lib/summaries');

const VERSION = 2;
const DIR = process.env.EASEL_AI_DIR || path.join(os.homedir(), '.easel', 'ai');
const BIN = process.env.CLAUDE_BIN || null;
const MODELS = new Set(['haiku', 'sonnet']);
const model = (asked, fallback) => (MODELS.has(asked) ? asked : fallback);
// A file of the export: plain names, at most four folders deep, never "..".
const SAFE_PATH = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}(\/[A-Za-z0-9][A-Za-z0-9._-]{0,120}){0,4}$/;
const MAX_EXPORT = 20 * 1024 * 1024;
const PIECE = 200000; // characters of answer per message to Chrome
const LOGIN_WAIT = Number(process.env.EASEL_AI_LOGIN_WAIT_MS) || 5 * 60 * 1000; // how long a sign-in may stay open
const EMPTY = path.join(DIR, 'empty');

// Chrome's framing: a 4-byte length, then JSON. A message to Chrome may be 1 MB at most.
function send(message) {
  const body = Buffer.from(JSON.stringify(message));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length, 0);
  process.stdout.write(Buffer.concat([header, body]));
}

const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const running = new Map(); // request id -> AbortController, for the chat and for a sign-in

// The same environment lib/chat.js gives the CLI: not tied to a Claude Code session this
// helper may have been started from, and with node findable for a CLI that is a Node script.
function cliEnv() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(CLAUDECODE$|CLAUDE_CODE_|CLAUDE_AGENT_SDK_|CLAUDE_PID$|CLAUDE_EFFORT$)/.test(k)) continue;
    env[k] = v;
  }
  env.PATH = [path.dirname(process.execPath), env.PATH || '/usr/bin:/bin'].join(path.delimiter);
  return env;
}

// Whether Claude Code is signed in, asked of Claude Code itself ("claude auth status"). It
// asks no model and costs nothing. signedIn is null when this CLI cannot say (an old one).
function signIn(bin) {
  return new Promise((resolve) => {
    fs.mkdirSync(EMPTY, { recursive: true });
    const child = execFile(bin, ['auth', 'status', '--json'], { cwd: EMPTY, env: cliEnv(), timeout: 15000, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      try {
        const said = JSON.parse(stdout);
        if (typeof said.loggedIn === 'boolean') {
          const plan = said.loggedIn && typeof said.subscriptionType === 'string' && /^[A-Za-z0-9 _-]{1,30}$/.test(said.subscriptionType) ? said.subscriptionType : null;
          return resolve({ signedIn: said.loggedIn, plan });
        }
      } catch {
        /* not an answer this helper understands */
      }
      resolve({ signedIn: null, plan: null });
    });
    child.stdin.end();
  });
}

// Claude Code's own sign-in, started for the student: it opens Claude's sign-in page in the
// browser and ends when the student has finished there. Resolves when it ends, is stopped,
// or has been open too long.
function login(bin, signal) {
  return new Promise((resolve) => {
    fs.mkdirSync(EMPTY, { recursive: true });
    // stdin stays open and unused: the CLI also offers to take a pasted code, which nobody gives it here.
    const child = spawn(bin, ['auth', 'login'], { cwd: EMPTY, env: cliEnv(), stdio: ['pipe', 'ignore', 'ignore'] });
    const stop = () => child.kill();
    const timer = setTimeout(stop, LOGIN_WAIT);
    signal.addEventListener('abort', stop);
    const over = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      resolve();
    };
    child.on('error', over);
    child.on('exit', over);
  });
}

// One text in, one JSON object out, no tools (see Summaries.turn for the flags).
const summaries = new Summaries({ file: null, dir: path.join(DIR, 'empty'), bin: BIN, model: 'haiku', load: () => null, save() {} });

// The export the chat reads, checked before any of it is written to disk.
function exportFiles(files) {
  const out = new Map();
  let size = 0;
  for (const [name, content] of Object.entries(files && typeof files === 'object' ? files : {})) {
    if (!SAFE_PATH.test(name) || name.split('/').includes('..') || typeof content !== 'string') throw new Error('The export from the extension is not in the expected form.');
    size += content.length;
    if (out.size >= 5000 || size > MAX_EXPORT) throw new Error('The export from the extension is too large.');
    out.set(name, content);
  }
  if (!out.size) throw new Error('The extension sent no data to ask about.');
  return out;
}

async function handle(msg) {
  const id = msg && msg.id;
  if (!msg || typeof msg.cmd !== 'string') return send({ id, ok: false, error: 'not understood' });
  if (msg.cmd === 'status') {
    const bin = findClaude(BIN);
    return send({ id, ok: true, helper: VERSION, claude: Boolean(bin), ...(bin ? await signIn(bin) : { signedIn: null, plan: null }) });
  }
  if (msg.cmd === 'login') {
    const bin = findClaude(BIN);
    if (!bin) return send({ id, ok: false, error: 'Claude Code was not found on this computer.' });
    if (running.size) return send({ id, ok: false, error: 'This helper is busy with something else.' });
    const stop = new AbortController();
    running.set(id, stop);
    await login(bin, stop.signal);
    running.delete(id);
    const now = await signIn(bin);
    if (now.signedIn) return send({ id, ok: true, ...now });
    return send({ id, ok: false, ...now, error: stop.signal.aborted ? 'The sign-in was stopped.' : 'The sign-in was not finished. Press the button to try again.' });
  }
  if (msg.cmd === 'ask') {
    try {
      const json = await summaries.turn(text(msg.prompt, 400000), { system: text(msg.system, 20000), model: model(msg.model, 'haiku'), think: Boolean(msg.think), kind: text(msg.kind, 30) || 'summary' });
      return send({ id, ok: true, json });
    } catch (err) {
      return send({ id, ok: false, error: String(err.message).slice(0, 400) });
    }
  }
  if (msg.cmd === 'chat') {
    const stop = new AbortController();
    running.set(id, stop);
    try {
      const files = exportFiles(msg.files);
      const chat = new Chat({ dir: path.join(DIR, 'chat'), bin: BIN, model: model(msg.model, 'sonnet'), effort: 'low', context: () => ({ files, overview: text(msg.overview, 400000) }) });
      // Events are the ones the dashboard already understands: tool, text, session, done, error.
      await chat.ask({ message: msg.message, sessionId: msg.sessionId, history: msg.history }, (event) => {
        if (event.type !== 'text' || event.text.length <= PIECE) return send({ id, event });
        // A long answer that arrives in one piece is passed on in several, each well under Chrome's limit.
        for (let at = 0; at < event.text.length; at += PIECE) send({ id, event: { type: 'text', text: event.text.slice(at, at + PIECE) } });
      }, stop.signal);
    } catch (err) {
      send({ id, event: { type: 'error', message: String(err.message).slice(0, 400) } });
    } finally {
      running.delete(id);
    }
    return send({ id, closed: true });
  }
  if (msg.cmd === 'cancel') {
    const stop = running.get(msg.target);
    if (stop) stop.abort();
    return send({ id, ok: true });
  }
  send({ id, ok: false, error: 'not understood' });
}

let buffered = Buffer.alloc(0);
let open = 0;
let ended = false;
const finishIfIdle = () => ended && !open && process.exit(0);
process.stdin.on('data', (chunk) => {
  buffered = Buffer.concat([buffered, chunk]);
  while (buffered.length >= 4 && buffered.length >= 4 + buffered.readUInt32LE(0)) {
    const size = buffered.readUInt32LE(0);
    const raw = buffered.subarray(4, 4 + size).toString('utf8');
    buffered = buffered.subarray(4 + size);
    let msg = null;
    try {
      msg = JSON.parse(raw);
    } catch {
      /* answered as not understood */
    }
    open++;
    handle(msg).catch((err) => send({ id: msg && msg.id, ok: false, error: String(err.message).slice(0, 400) })).finally(() => {
      open--;
      finishIfIdle();
    });
  }
});
// Chrome closes the pipe when the extension lets go: stop whatever is still running.
process.stdin.on('end', () => {
  ended = true;
  for (const stop of running.values()) stop.abort();
  finishIfIdle();
  setTimeout(() => process.exit(0), 5000).unref();
});
