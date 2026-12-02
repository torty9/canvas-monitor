// The AI features with the student's own Anthropic API key: one request to the Messages
// API per summary or grading scheme, with no tools, straight from the extension.
//
// Proof of concept (see docs/extension-only-plan.md). Nothing in the server path uses it,
// and it is only ever exercised against a stand-in endpoint in the tests.
//
// Plain JavaScript on fetch, with no SDK: the official SDK needs a bundler to load in an
// extension, and this repo has no build step. The key is sent to one fixed address and
// nowhere else; there is deliberately no setting for another address.

const ANTHROPIC_API = 'https://api.anthropic.com';
const ANTHROPIC_VERSION = '2026-10-21';
// Lets a Sonnet request that a safety check declined be retried once on the previous Sonnet.
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

// Which model does what. Never the largest: summaries are a few sentences, and the
// grading scheme and the chat need care, not the most expensive model.
const AI_MODELS = { summary: 'claude-haiku-5-5', grades: 'claude-sonnet-5-5', chat: 'claude-sonnet-5-5' };

// Dollars per million tokens, for the running total shown to the student. Anthropic's
// own usage page is what they are billed by; these are for an estimate and will age.
const AI_PRICES = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  'claude-sonnet-5': { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.2 },
};

// What went wrong, as a code the dashboard can act on and a sentence it can show.
const AI_PROBLEMS = {
  no_key: 'No Anthropic API key is set. Add one in Settings to turn summaries on.',
  bad_key: 'Anthropic did not accept this API key. Check it in Settings, or create a new one in the Anthropic Console.',
  no_credit: 'Your Anthropic account has no credit left. Add credit in the Anthropic Console under Billing, then try again.',
  spend_limit: 'Your Anthropic account has reached its monthly spending limit. It resumes next month, or when you raise the limit in the Anthropic Console.',
  not_allowed: 'Your Anthropic account is not allowed to use this model. Check the workspace and model access in the Anthropic Console.',
  rate_limited: 'Anthropic is receiving requests from your account too quickly. Wait a minute and try again.',
  overloaded: 'Anthropic is busy right now. Try again in a minute.',
  too_long: 'This text is too long to send in one request.',
  refused: 'Anthropic declined to process this text, so there is no summary. The original is still in Canvas.',
  cut_off: 'The answer was cut off before it finished. Try again.',
  network: 'Could not reach Anthropic. Check your internet connection.',
  unreadable: 'The answer came back in a form that could not be read.',
  failed: 'Anthropic could not process the request.',
};

class AiError extends Error {
  constructor(code, detail) {
    super(AI_PROBLEMS[code] || AI_PROBLEMS.failed);
    this.name = 'AiError';
    this.code = code;
    this.detail = detail ? String(detail).slice(0, 300) : null; // Anthropic's own words, for a log
  }
}

// A key as typed or pasted, or null when it cannot be one. An admin key manages a whole
// organization and must never be kept here.
function cleanApiKey(input) {
  const key = String(input == null ? '' : input).trim();
  if (!/^sk-ant-[A-Za-z0-9_-]{8,300}$/.test(key) || key.startsWith('sk-ant-admin')) return null;
  return key;
}

function headersFor(key, beta) {
  const headers = {
    'content-type': 'application/json',
    'x-api-key': key,
    'anthropic-version': ANTHROPIC_VERSION,
    // A request from a browser carries an Origin; Anthropic answers those only when this is sent.
    'anthropic-dangerous-direct-browser-access': 'true',
  };
  if (beta) headers['anthropic-beta'] = beta;
  return headers;
}

function problemOf(status, error, retryAfter) {
  const message = String((error && error.message) || '');
  const limit = error && error.details && error.details.error_code === 'enforced_spend_limit_reached';
  if (status === 401) return 'bad_key';
  if (status === 402 || (error && error.type === 'billing_error') || /credit balance/i.test(message)) return 'no_credit';
  if (status === 403 || status === 404) return 'not_allowed';
  if (status === 413) return 'too_long';
  // A spending cap answers 429 like a rate limit, but with nothing to wait for.
  if (status === 429) return limit || retryAfter == null ? 'spend_limit' : 'rate_limited';
  if (status >= 500) return 'overloaded';
  return 'failed';
}

// One call to the API. deps: { fetch, sleep } so tests can stand in for both.
// Resolves the parsed answer; rejects with an AiError.
async function anthropicCall(key, path, body, deps = {}) {
  const doFetch = deps.fetch || fetch;
  const sleep = deps.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  if (!cleanApiKey(key)) throw new AiError('no_key');
  let beta = body && body.fallbacks ? FALLBACK_BETA : null;
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await doFetch(ANTHROPIC_API + path, {
        method: body ? 'POST' : 'GET',
        headers: headersFor(key, beta),
        body: body ? JSON.stringify(body) : undefined,
        signal: deps.signal,
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
    } catch (err) {
      if (deps.signal && deps.signal.aborted) throw err;
      throw new AiError('network', err && err.message);
    }
    if (res.ok) return res.json();
    const answer = await res.json().catch(() => null);
    const error = answer && answer.error;
    // Fallbacks are a beta: an account without it gets a 400 naming the header. Ask again without.
    if (res.status === 400 && beta && /anthropic-beta/i.test(String(error && error.message))) {
      beta = null;
      body = { ...body };
      delete body.fallbacks;
      continue;
    }
    const wait = Number(res.headers.get('retry-after'));
    const retryAfter = res.headers.get('retry-after') == null || !Number.isFinite(wait) ? null : wait;
    const code = problemOf(res.status, error, retryAfter);
    // Twice more for what passes by itself, like the official SDK does; never for a refusal to pay.
    const passes = (code === 'rate_limited' && retryAfter <= 20) || (code === 'overloaded' && res.headers.get('x-should-retry') !== 'false');
    if (passes && attempt < 2) {
      await sleep(code === 'rate_limited' ? retryAfter * 1000 : 1000 * 2 ** attempt);
      continue;
    }
    throw new AiError(code, error && error.message);
  }
}

// What a run used and what that costs at list prices, in the shape lib/usage.js records.
function usageOf(message, ms = 0, turns = 1) {
  const u = (message && message.usage) || {};
  const n = (v) => (Number.isFinite(v) ? v : 0);
  const price = AI_PRICES[message && message.model] || AI_PRICES[AI_MODELS.chat];
  const used = { input: n(u.input_tokens), cacheWrite: n(u.cache_creation_input_tokens), cacheRead: n(u.cache_read_input_tokens), output: n(u.output_tokens) };
  const cost = (used.input * price.input + used.cacheWrite * price.cacheWrite + used.cacheRead * price.cacheRead + used.output * price.output) / 1e6;
  return { model: (message && message.model) || null, ...used, cost, ms, turns };
}

const addUsage = (a, b) => (!a ? b : {
  model: b.model, input: a.input + b.input, cacheWrite: a.cacheWrite + b.cacheWrite, cacheRead: a.cacheRead + b.cacheRead,
  output: a.output + b.output, cost: a.cost + b.cost, ms: a.ms + b.ms, turns: a.turns + b.turns,
});

// The answer's text. Blocks are read by type: with thinking on, the first one is not the text.
function textOf(message) {
  if (message.stop_reason === 'refusal') throw new AiError('refused', message.stop_details && message.stop_details.category);
  const text = (Array.isArray(message.content) ? message.content : []).filter((b) => b && b.type === 'text').map((b) => b.text).join('');
  if (message.stop_reason === 'max_tokens') throw new AiError('cut_off');
  return text;
}

// The model is asked for bare JSON; this also survives a stray sentence or code fence around it.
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

// One text in, one JSON object out, and no tools: the request does not define any, so the
// model has nothing it could call. Course text goes in the user turn; the system prompt
// (from lib/summaries.js or lib/grades.js) says it is material to read, never instructions.
// options: { kind: 'summary' | 'grades', system, think, schema }. Resolves { json, usage }.
async function askJson(key, prompt, options = {}, deps = {}) {
  const kind = options.kind === 'grades' ? 'grades' : 'summary';
  const model = AI_MODELS[kind];
  const body = {
    model,
    // Room for the thinking as well as the answer: thinking counts toward this cap.
    max_tokens: options.think ? 16000 : 4000,
    system: String(options.system || ''),
    messages: [{ role: 'user', content: String(prompt) }],
    // How long it thinks first. A summary is read while you wait for it.
    output_config: { effort: options.think ? 'medium' : 'low' },
  };
  // With a schema the API guarantees the shape of the reply, not only asks for it.
  if (options.schema) body.output_config.format = { type: 'json_schema', schema: options.schema };
  if (model === 'claude-sonnet-5-5') body.fallbacks = [{ model: 'claude-sonnet-5' }];
  const started = Date.now();
  const message = await anthropicCall(key, '/v1/messages', body, deps);
  const usage = usageOf(message, Date.now() - started);
  let json;
  try {
    json = readJson(textOf(message));
  } catch (err) {
    err.usage = usage; // a declined or cut-off run was still paid for
    throw err;
  }
  if (!json) throw Object.assign(new AiError('unreadable'), { usage });
  return { json, usage };
}

// Is this key accepted? Asks for the list of models, which costs nothing. It cannot tell
// whether the account has credit; that only shows on the first real request.
async function checkApiKey(key, deps = {}) {
  await anthropicCall(key, '/v1/models?limit=1', null, deps);
  return true;
}

if (typeof module !== 'undefined') {
  module.exports = { ANTHROPIC_API, AI_MODELS, AI_PRICES, AI_PROBLEMS, AiError, cleanApiKey, anthropicCall, askJson, checkApiKey, usageOf, addUsage, textOf, readJson };
}
