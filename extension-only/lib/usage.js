// A log of what the AI features have used: one line per run of the Claude CLI, with the
// model, the tokens in and out, and what those tokens would cost at API prices. On a Claude
// plan nothing is billed per run; the same tokens count against the plan's limits instead.
//
// The extension-only Easel's own copy of lib/usage.js in the current Easel. Plain JavaScript
// with nothing from Node: where the log is kept is passed in (load, save).
(function (root) {
const KEEP = 5000; // runs remembered, unless options.keep says otherwise

const KINDS = {
  announcements: 'Announcement summaries',
  assignment: 'Assignment summaries',
  grades: 'Grading schemes read from a syllabus',
  chat: 'Chat questions',
};

const DAY = 24 * 3600 * 1000;
const empty = () => ({ runs: 0, input: 0, output: 0, cost: 0, seconds: 0 });

class Usage {
  // options: { file, load(file, fallback), save(file, value), keep }
  constructor(options) {
    this.options = options;
    const saved = options.load(options.file, null);
    this.runs = Array.isArray(saved) ? saved : [];
  }

  // usage: what runTurn() reports (see chat.js).
  record(kind, usage) {
    if (!usage) return;
    this.runs.push({ at: new Date().toISOString(), kind, ...usage });
    const keep = this.options.keep || KEEP;
    if (this.runs.length > keep) this.runs = this.runs.slice(-keep);
    this.options.save(this.options.file, this.runs);
  }

  // Totals for today, the last 7 days and everything on file, each split by feature.
  report(now = Date.now()) {
    const midnight = new Date(now);
    midnight.setHours(0, 0, 0, 0);
    const spans = { today: midnight.getTime(), week: now - 7 * DAY, all: 0 };
    const out = { since: this.runs.length ? this.runs[0].at : null };
    for (const [name, from] of Object.entries(spans)) {
      const total = empty();
      const kinds = {};
      for (const run of this.runs) {
        if (Date.parse(run.at) < from) continue;
        const k = (kinds[run.kind] ||= { ...empty(), models: [] });
        for (const sum of [total, k]) {
          sum.runs++;
          // Everything the model read, whether or not part of it came out of the cache.
          sum.input += (run.input || 0) + (run.cacheWrite || 0) + (run.cacheRead || 0);
          sum.output += run.output || 0;
          sum.cost += run.cost || 0;
          sum.seconds += (run.ms || 0) / 1000;
        }
        if (run.model && !k.models.includes(run.model)) k.models.push(run.model);
      }
      out[name] = { ...total, kinds };
    }
    return out;
  }

  // The same report as a page of plain text.
  text(now = Date.now()) {
    const report = this.report(now);
    const n = (v) => Math.round(v).toLocaleString('en-US');
    const lines = ['Easel: what the AI features have used', ''];
    if (!report.since) return lines.concat('Nothing yet. A line appears here after the first summary, grade calculation or chat question.', '').join('\n');
    const block = (title, span) => {
      lines.push(`${title}: ${n(span.runs)} runs, ${n(span.input)} tokens in, ${n(span.output)} out, about $${span.cost.toFixed(2)} at API prices`);
      for (const [kind, k] of Object.entries(span.kinds).sort((a, b) => b[1].cost - a[1].cost)) {
        lines.push(`  ${(KINDS[kind] || kind).padEnd(38)} ${String(k.runs).padStart(4)} runs  $${k.cost.toFixed(2).padStart(6)}  ` +
          `${(k.seconds / k.runs).toFixed(0).padStart(3)} s each  ${k.models.join(', ')}`);
      }
      lines.push('');
    };
    block('Today', report.today);
    block('Last 7 days', report.week);
    block(`Since ${new Date(report.since).toDateString()}`, report.all);
    lines.push('The dollar figure is what these tokens cost at API prices. On a Claude plan you are not billed per run;',
      'the same tokens count against your plan\'s limits. Summaries and grading schemes are written once and kept,',
      'so most of what you see here over time is chat.', '');
    return lines.join('\n');
  }
}

const api = { Usage };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
