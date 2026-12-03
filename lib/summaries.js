// One run of the Claude CLI that is handed a text and can only answer: no tools at all. The
// helper (host/ai-host.js) uses it for what the extension asks: a summary, a grading scheme.
// The extension builds the prompts and keeps what comes back, in a file of its own with this
// name; nothing is kept here.
const { findClaude, runTurn } = require('./chat');
const { privateDir } = require('./chat-context');

const MAX_RUNNING = 2; // runs at a time, for the whole helper and not per message
const slots = { running: 0, waiting: [] };

// The CLI is asked for bare JSON; this also survives a stray sentence or code fence around it.
function readJson(text) {
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  if (from < 0 || to <= from) return null;
  try {
    const value = JSON.parse(text.slice(from, to + 1));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

class Summaries {
  // options: { dir, bin, model, onUsage(kind, usage) }
  constructor(options) {
    this.options = options;
  }

  // At most MAX_RUNNING runs of the CLI at a time; the rest wait their turn.
  // options: { system, model, think }: the instructions the extension sent, and whether to think first (a grading scheme does).
  // `kind` is the name the run goes under in the usage log. `signal` stops the run, or its wait for a turn.
  async turn(prompt, { system = '', model = this.options.model, think = false, kind = 'summary', signal } = {}) {
    const bin = findClaude(this.options.bin);
    if (!bin) throw new Error('The Claude CLI was not found on this computer.');
    while (slots.running >= MAX_RUNNING) {
      if (signal && signal.aborted) throw new Error('The summary was stopped.');
      await new Promise((resolve) => {
        const wake = () => {
          const at = slots.waiting.indexOf(wake);
          if (at >= 0) slots.waiting.splice(at, 1);
          if (signal) signal.removeEventListener('abort', wake);
          resolve();
        };
        slots.waiting.push(wake);
        if (signal) signal.addEventListener('abort', wake);
      });
    }
    if (signal && signal.aborted) {
      const next = slots.waiting.shift(); // a free turn this one may have been given goes on to the next
      if (next) next();
      throw new Error('The summary was stopped.');
    }
    slots.running++;
    try {
      privateDir(this.options.dir);
      const args = [
        '-p', '--restricted', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence',
        '--tools', '', '--permission-mode', 'dontAsk', '--system-prompt', system,
        '--output-format', 'stream-json', '--verbose',
      ];
      if (model) args.push('--model', model);
      // Started in an empty folder of its own: there is nothing there to read even if it could.
      // No thinking first: a summary is a few sentences read while you wait, and thinking made it take five times as long.
      // No prompt cache either: every run reads a different text once, so writing it to the cache is paid for and never used.
      const outcome = await runTurn({ bin, cwd: this.options.dir, args, prompt, emit: () => {}, signal,
        env: { DISABLE_PROMPT_CACHING: '1', ...(think ? {} : { MAX_THINKING_TOKENS: '0' }) } });
      if (outcome.usage && this.options.onUsage) this.options.onUsage(kind, outcome.usage);
      if (outcome.cancelled) throw new Error('The summary was stopped.');
      if (!outcome.ok) throw Object.assign(new Error(outcome.error || 'The Claude CLI gave no answer.'), outcome.detail ? { detail: outcome.detail } : {});
      const json = readJson(outcome.text);
      if (!json) throw new Error('The answer came back in a form that could not be read.');
      return json;
    } finally {
      slots.running--;
      const next = slots.waiting.shift();
      if (next) next();
    }
  }
}

module.exports = { Summaries };
