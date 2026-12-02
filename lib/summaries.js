// The summaries' prompts, what is kept of them and the batching live in
// extension/lib/summaries.js, where the extension can use them too. This adds the half that
// needs Node: running the Claude CLI, with no tools at all, in an empty folder of its own.
// The server uses it for the dashboard, and the helper (host/ai-host.js) for the extension.
const fs = require('fs');
const { findClaude, runTurn } = require('./chat');
const core = require('../extension/lib/summaries');

const { SUMMARY_SYSTEM_PROMPT, readSummaryJson } = core;
const MAX_RUNNING = 2;

class Summaries extends core.Summaries {
  // options: { file, dir, bin, model, load(file, fallback), save(file, value), onUsage(kind, usage) }
  constructor(options) {
    super(options);
    this.running = 0;
    this.waiting = [];
  }

  available() {
    return Boolean(findClaude(this.options.bin));
  }

  // At most MAX_RUNNING runs of the CLI at a time; the rest wait their turn.
  // options: { system, model, think } for the other things read this way (see grades.js); a summary uses none of them.
  // `kind` is the name the run goes under in the usage log.
  async turn(prompt, { system = SUMMARY_SYSTEM_PROMPT, model = this.options.model, think = false, kind = 'summary' } = {}) {
    const bin = findClaude(this.options.bin);
    if (!bin) throw new Error('The Claude CLI was not found on this computer.');
    while (this.running >= MAX_RUNNING) await new Promise((resolve) => this.waiting.push(resolve));
    this.running++;
    try {
      fs.mkdirSync(this.options.dir, { recursive: true });
      const args = [
        '-p', '--restricted', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence',
        '--tools', '', '--permission-mode', 'dontAsk', '--system-prompt', system,
        '--output-format', 'stream-json', '--verbose',
      ];
      if (model) args.push('--model', model);
      // Started in an empty folder of its own: there is nothing there to read even if it could.
      // No thinking first: a summary is a few sentences read while you wait, and thinking made it take five times as long.
      // No prompt cache either: every run reads a different text once, so writing it to the cache is paid for and never used.
      const outcome = await runTurn({ bin, cwd: this.options.dir, args, prompt, emit: () => {},
        env: { DISABLE_PROMPT_CACHING: '1', ...(think ? {} : { MAX_THINKING_TOKENS: '0' }) } });
      if (outcome.usage && this.options.onUsage) this.options.onUsage(kind, outcome.usage);
      if (!outcome.ok) throw new Error(outcome.error || 'The Claude CLI gave no answer.');
      const json = readSummaryJson(outcome.text);
      if (!json) throw new Error('The answer came back in a form that could not be read.');
      return json;
    } finally {
      this.running--;
      const next = this.waiting.shift();
      if (next) next();
    }
  }
}

module.exports = { Summaries };
