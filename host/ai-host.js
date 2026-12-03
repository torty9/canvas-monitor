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
// The flags themselves are in lib/summaries.js and lib/chat.js.
//
// What it writes stays in ~/.easel/ai, private to this account, and "forget" deletes all of it.
// Students get it from helper/connect.sh; a developer can register it with
// node scripts/install-ai-helper.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { Chat, findClaude } = require('../lib/chat');
const { Summaries } = require('../lib/summaries');
const { privateDir } = require('../lib/chat-context');

const VERSION = 3;
let DIR = path.join(os.homedir(), '.easel', 'ai');
let LOGIN_WAIT = 5 * 60 * 1000; // how long a sign-in may stay open
// <tests> For the tests only: helper/build.js leaves these lines out of the helper it publishes.
DIR = process.env.EASEL_AI_DIR || DIR;
LOGIN_WAIT = Number(process.env.EASEL_AI_LOGIN_WAIT_MS) || LOGIN_WAIT;
// </tests>
const BIN = process.env.CLAUDE_BIN || null; // for a Claude Code installed somewhere unusual
const MODELS = new Set(['haiku', 'sonnet']);
const model = (asked, fallback) => (MODELS.has(asked) ? asked : fallback);
// A file of the export: plain names, at most four folders deep, never "..".
const SAFE_PATH = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}(\/[A-Za-z0-9][A-Za-z0-9._-]{0,120}){0,4}$/;
const MAX_EXPORT = 20 * 1024 * 1024;
const PIECE = 200000; // characters of answer per message to Chrome
const EMPTY = path.join(DIR, 'empty');
const MAX_MESSAGE = 64 * 1024 * 1024; // bytes of one message from Chrome

// Chrome's framing: a 4-byte length, then JSON. A message to Chrome may be 1 MB at most.
function send(message) {
  const body = Buffer.from(JSON.stringify(message));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length, 0);
  process.stdout.write(Buffer.concat([header, body]));
}

const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const running = new Map(); // request id -> AbortController, for a question, a summary or a sign-in
const stoppers = new Set(); // every one of them, also when two requests share an id
function track(id, stop) {
  running.set(id, stop);
  stoppers.add(stop);
  return () => {
    if (running.get(id) === stop) running.delete(id);
    stoppers.delete(stop);
  };
}
const stopAll = () => stoppers.forEach((stop) => stop.abort());

// The helper's folder and the empty one, private to this account: also when an older helper made them open to all.
function ready() {
  privateDir(DIR);
  privateDir(EMPTY);
}

// Everything the helper has written: the export, the empty folder, which overview each
// conversation was given. Its own program files (~/.easel/helper) are elsewhere and stay.
// Decided on real paths, with every link resolved: the folder must be a real folder directly in
// a real ".easel" folder, and must not be or hold the home folder or the helper's own files.
function forget() {
  const target = path.resolve(DIR);
  const easel = path.dirname(target);
  let stat;
  try {
    stat = fs.lstatSync(target);
  } catch (err) {
    if (err.code === 'ENOENT') return; // nothing to delete
    throw err;
  }
  const real = (p) => {
    try {
      return fs.realpathSync(p);
    } catch {
      return path.resolve(p);
    }
  };
  const holds = (outer, inner) => inner === outer || inner.startsWith(outer + path.sep);
  const realTarget = real(target);
  const own = !stat.isSymbolicLink() && stat.isDirectory()
    && path.basename(easel) === '.easel' && !fs.lstatSync(easel).isSymbolicLink() && path.dirname(realTarget) === real(easel)
    && !holds(realTarget, real(os.homedir())) && !holds(realTarget, real(__dirname)) && !holds(realTarget, real(path.join(os.homedir(), '.easel', 'helper')));
  if (!own) throw new Error(`The helper will not delete ${target}: it is not a folder of its own.`);
  fs.rmSync(realTarget, { recursive: true, force: true }); // links inside are removed, never followed
}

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
// Asked in a folder made for the question and removed after it: the helper's own folder is
// not made for this, so after "forget" it stays gone until there is something to write.
function signIn(bin) {
  return new Promise((resolve) => {
    let cwd = null;
    try {
      cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-'));
    } catch {
      /* nowhere for temporary files: the home folder does */
    }
    const child = execFile(bin, ['auth', 'status', '--json'], { cwd: cwd || os.homedir(), env: cliEnv(), timeout: 15000, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      try {
        if (cwd) fs.rmSync(cwd, { recursive: true, force: true });
      } catch {
        /* an empty folder among the temporary files: the system clears it */
      }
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
    ready();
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
const summaries = new Summaries({ dir: EMPTY, bin: BIN, model: 'haiku' });

// The export the chat reads, checked before any of it is written to disk. A file Claude Code
// would take as instructions (CLAUDE.md, in any case, in any folder) is left out: a course
// page called "Claude" is one.
function exportFiles(files) {
  const out = new Map();
  let size = 0;
  for (const [name, content] of Object.entries(files && typeof files === 'object' ? files : {})) {
    if (!SAFE_PATH.test(name) || name.split('/').includes('..') || typeof content !== 'string') throw new Error('The export from the extension is not in the expected form.');
    if (name.split('/').some((part) => part.toLowerCase() === 'claude.md')) continue;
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
    const done = track(id, stop);
    await login(bin, stop.signal);
    done();
    const now = await signIn(bin);
    if (now.signedIn) return send({ id, ok: true, ...now });
    return send({ id, ok: false, ...now, error: stop.signal.aborted ? 'The sign-in was stopped.' : 'The sign-in was not finished. Press the button to try again.' });
  }
  if (msg.cmd === 'ask') {
    const stop = new AbortController();
    const done = track(id, stop);
    try {
      ready();
      const json = await summaries.turn(text(msg.prompt, 400000), { system: text(msg.system, 20000), model: model(msg.model, 'haiku'), think: Boolean(msg.think), kind: text(msg.kind, 30) || 'summary', signal: stop.signal });
      return send({ id, ok: true, json });
    } catch (err) {
      return send({ id, ok: false, error: String(err.message).slice(0, 400), ...(err.detail ? { detail: String(err.detail).slice(0, 400) } : {}) });
    } finally {
      done();
    }
  }
  if (msg.cmd === 'chat') {
    const stop = new AbortController();
    const done = track(id, stop);
    try {
      const files = exportFiles(msg.files);
      ready();
      // Every question starts the helper afresh, so which overview a conversation was given is kept on disk.
      const chat = new Chat({ dir: path.join(DIR, 'chat'), seenFile: path.join(DIR, 'conversations.json'), bin: BIN, model: model(msg.model, 'sonnet'), effort: 'low',
        context: () => ({ files, overview: text(msg.overview, 400000) }) });
      // Events are the ones the dashboard already understands: tool, text, session, done, error.
      await chat.ask({ message: msg.message, sessionId: msg.sessionId, history: msg.history }, (event) => {
        if (event.type !== 'text' || event.text.length <= PIECE) return send({ id, event });
        // A long answer that arrives in one piece is passed on in several, each well under Chrome's limit.
        for (let at = 0; at < event.text.length; at += PIECE) send({ id, event: { type: 'text', text: event.text.slice(at, at + PIECE) } });
      }, stop.signal);
    } catch (err) {
      send({ id, event: { type: 'error', message: String(err.message).slice(0, 400) } });
    } finally {
      done();
    }
    return send({ id, closed: true });
  }
  if (msg.cmd === 'forget') {
    stopAll(); // a question still running here would write the export again
    try {
      forget();
    } catch (err) {
      // Said apart from "not understood", which is all a helper from before this command answers.
      return send({ id, ok: false, refused: true, error: String(err.message).slice(0, 400) });
    }
    return send({ id, ok: true, forgotten: true });
  }
  if (msg.cmd === 'cancel') {
    const stop = running.get(msg.target);
    if (stop) stop.abort();
    return send({ id, ok: true });
  }
  send({ id, ok: false, error: 'not understood' });
}

// Pieces of the pipe are kept in a list and joined once per message: joining at every piece
// costs memory many times the size of a large export.
let chunks = [];
let have = 0;
let size = null; // the length of the message being read, once its 4 bytes have arrived
let open = 0;
let ended = false;
const take = (n) => {
  const all = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, have);
  chunks = all.length > n ? [all.subarray(n)] : [];
  have -= n;
  return all.subarray(0, n);
};
// Exits once what was sent has left, so the last answer is not cut off.
const finishIfIdle = () => ended && !open && process.stdout.write('', () => process.exit(0));
// After a length the helper will not take, nothing more in the pipe can be read as messages: say so and stop.
function refuse() {
  const error = `The message from Easel is too large: the helper takes at most ${MAX_MESSAGE / 1048576} MB at a time.`;
  send({ id: null, ok: false, error, event: { type: 'error', message: error }, closed: true });
  ended = true;
  chunks = [];
  process.stdin.pause();
  stopAll();
  finishIfIdle();
  setTimeout(() => process.exit(1), 3000).unref();
}
process.stdin.on('data', (chunk) => {
  if (ended) return;
  chunks.push(chunk);
  have += chunk.length;
  for (;;) {
    if (size == null) {
      if (have < 4) return;
      size = take(4).readUInt32LE(0);
      if (size > MAX_MESSAGE) return refuse();
    }
    if (have < size) return;
    const raw = take(size).toString('utf8');
    size = null;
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
  stopAll();
  finishIfIdle();
  setTimeout(() => process.exit(0), 3000).unref();
});
// With Chrome gone there is no one left to answer.
process.stdout.on('error', () => {
  stopAll();
  process.exit(0);
});
// Chrome, or the computer shutting down, may end the helper instead: its Claude runs end with it
// (lib/chat.js stops them as the helper exits).
for (const signal of ['SIGTERM', 'SIGHUP', 'SIGINT']) {
  process.on(signal, () => {
    stopAll();
    process.exit(0);
  });
}
