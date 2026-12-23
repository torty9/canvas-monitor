// The second thing Easel's AI can run on: the student's own ChatGPT plan.
//
// OpenAI lets an open-source app that runs on the student's own computer do this, under the
// name "Sign in with ChatGPT" (developers.openai.com/siwc, "ChatGPT plan usage"). The student
// presses "Continue with ChatGPT", signs in on OpenAI's own page and allows Easel to use their
// plan. Easel never sees a password and holds no API key: it is handed a token that is good for
// asking OpenAI's models on that plan and for nothing else (not the student's conversations,
// not their account). The student can take it back at any time, here or in ChatGPT's settings.
//
// Unlike Claude, which Easel reaches through Claude Code and a helper on the computer, this
// needs nothing installed: the text to summarise or the question goes from this extension
// straight to api.openai.com, and to nowhere else.
//
// What this file does, following OpenAI's pages to the letter where they are specific:
//   - the sign-in: OAuth with PKCE, as a new registration the first time and with the client
//     id OpenAI issued from then on; the ID token is checked against OpenAI's published keys;
//   - keeping the token set, and renewing it (the renewal token changes each time it is used);
//   - one streamed request to the Responses API, with nothing stored at OpenAI (store: false);
//   - which of the account's models to use: the small one for summaries, the everyday one for
//     grading schemes and questions, never the largest.
//
// Plain JavaScript with nothing from Node and nothing of chrome.*: where things are kept, and
// fetch, are handed in. The token set is kept apart from everything else Easel keeps, so that
// "Export" never contains it.
(function (root) {
const AUTH = 'https://auth.openai.com';
const AUTHORIZE = `${AUTH}/api/accounts/authorize`;
const TOKEN = `${AUTH}/api/accounts/oauth/token`;
const REVOKE = `${AUTH}/api/accounts/oauth/revoke`;
const KEYS = `${AUTH}/.well-known/jwks.json`;
const API = 'https://api.openai.com/v1';
const USAGE_PAGE = 'https://chatgpt.com/settings/usage';
// OpenAI sends the browser back to an address on this computer, and takes no other kind. Nothing
// listens there: the background script sees the tab arrive at it and hands the address over.
const CALLBACK_HOST = 'http://127.0.0.1';
const CALLBACK_PATH = '/auth/callback';
// What Chrome is asked to allow when the student presses the button: OpenAI's sign-in, its API,
// and seeing that one address come back.
const ORIGINS = [`${AUTH}/*`, 'https://api.openai.com/*', `${CALLBACK_HOST}/*`];
const NEW_CLIENT = 'dynamic_agent_client';
const APP_NAME = 'Easel';
const PLAN_SCOPE = 'chatgpt.tokens.use.direct';
const SCOPE = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`;
const ATTEMPT_MS = 20 * 60 * 1000; // how long one sign-in may stay open
const CLOCK_MS = 5 * 60 * 1000; // how far this computer's clock may be from OpenAI's and still pass
const MODELS_MS = 24 * 3600 * 1000; // how long the account's list of models is trusted
const TURN_MS = 4 * 60 * 1000; // one request, as long as the Claude CLI is given
const RETRY_MAX_S = 20; // the longest wait OpenAI may ask for before a request is sent again

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (text) => Uint8Array.from(atob(String(text).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const random = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const short = (value, max = 300) => String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
// A reason as a sentence of its own: capital first, stopped at the end.
const sentence = (text) => `${text[0].toUpperCase()}${text.slice(1)}${/[.!?]$/.test(text) ? '' : '.'}`;

// Why something did not work, in words for the student. `code` is OpenAI's own, when it gave one.
//   signIn  the token set is of no more use: the student has to sign in again
//   limit   a usage limit was reached (the plan's, or the one the student set for Easel)
class ChatGPTError extends Error {
  constructor(message, { code = null, status = null, signIn = false, limit = false } = {}) {
    super(message);
    this.name = 'ChatGPTError';
    Object.assign(this, { code, status, signIn, limit });
  }
}

const SAID = {
  subscription_sharing_user_not_eligible: 'ChatGPT says this account can’t use its plan in other apps. On a school or work account, that’s the organization’s setting. A personal ChatGPT account may work.',
  subscription_sharing_usage_limit_exceeded: `A ChatGPT usage limit has been reached: your plan’s, or the one set for Easel. See ${USAGE_PAGE}`,
  subscription_sharing_usage_unavailable: 'ChatGPT couldn’t check your usage just now. Try again in a minute.',
  subscription_sharing_user_unavailable: 'ChatGPT couldn’t look up your account just now. Try again in a minute.',
  subscription_sharing_invalid_user: 'ChatGPT didn’t accept the sign-in. Open Settings and sign in again.',
};

const BUSY = 'ChatGPT is busy right now. Try again in a minute.';

// What OpenAI answered when it refused, as one error. `body` is the JSON it sent, if any.
function refusal(status, body) {
  const error = body && typeof body.error === 'object' && body.error ? body.error : null;
  const code = error && typeof error.code === 'string' ? error.code : null;
  const detail = short((error && error.message) || (body && typeof body.detail === 'string' && body.detail) || '');
  const param = error && typeof error.param === 'string' ? ` (${short(error.param, 60)})` : '';
  // Only the plan's own code is a usage limit. Any other 429 is a short rate limit that clears in moments.
  const at = { code, status, limit: code === 'subscription_sharing_usage_limit_exceeded', signIn: code === 'subscription_sharing_invalid_user' };
  if (code && SAID[code]) return new ChatGPTError(SAID[code], at);
  if (status === 429 || code === 'rate_limit_exceeded') return new ChatGPTError(BUSY, at);
  if (status === 401) return new ChatGPTError('ChatGPT didn’t accept the sign-in. Open Settings and sign in again.', { ...at, signIn: true });
  if (status === 403) return new ChatGPTError(`ChatGPT doesn’t allow this for your account.${detail ? ` ${sentence(detail)}` : ''}`, at);
  if (status >= 500) return new ChatGPTError('ChatGPT isn’t responding right now. Try again in a minute.', at);
  return new ChatGPTError(`ChatGPT refused the request${code ? ` (${code}${param})` : ''}.${detail ? ` ${sentence(detail)}` : ''}`, at);
}

// The refresh-token answers after which the token set is of no more use.
const SPENT = new Set(['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused']);

// A reply that should be one JSON object; this also survives a stray sentence or code fence around it.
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

// Which of the account's models Easel uses. OpenAI names its families: the small one for
// easier tasks, an efficient middle one, the everyday one, and the largest. Summaries take
// the small one; grading schemes and questions the everyday one. The largest is never picked
// while anything else is offered. Within a family the newest wins.
const FAMILIES = [['luna', /luna/], ['terra', /terra/], ['sol', /sol/], ['astra', /astra/]];
const familyOf = (slug) => (FAMILIES.find(([, re]) => re.test(slug)) || [null])[0];
const versionOf = (slug) => Number((/(\d+(?:\.\d+)?)/.exec(slug) || [0, 0])[1]) || 0;
function pickModels(list) {
  const shown = (Array.isArray(list) ? list : [])
    .filter((m) => m && typeof m.slug === 'string' && /^[A-Za-z0-9._-]{1,80}$/.test(m.slug) && (m.visibility === undefined || m.visibility === 'list'))
    .map((m) => ({ slug: m.slug, name: short(m.display_name || m.slug, 60) }));
  if (!shown.length) return null;
  const best = (family) => shown.filter((m) => familyOf(m.slug) === family).sort((a, b) => versionOf(b.slug) - versionOf(a.slug))[0];
  const first = (...families) => families.map(best).find(Boolean) || shown.find((m) => familyOf(m.slug) !== 'astra') || shown[0];
  return { summary: first('luna', 'terra', 'sol'), chat: first('sol', 'terra', 'luna') };
}

// Settles as `work` does, or ends as soon as `signal` says stop. The work itself goes on: a renewal
// of the token set is shared by whoever needs one, and what it brings back works only once.
function orStopped(work, signal) {
  if (!signal) return work;
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

class ChatGPT {
  // options: { kept     an area (see storage.js) for what lasts: this computer's id for OpenAI,
  //                     the account and its token set, the models;
  //            pending  an area for one sign-in while it is open, gone when the browser closes;
  //            fetch, now() -> ms }
  constructor(options) {
    this.kept = options.kept;
    this.pending = options.pending;
    this.fetch = options.fetch || ((...args) => fetch(...args));
    this.now = options.now || (() => Date.now());
    this.renewing = null;
    this.keys = null;
    this.ended = 0; // counts the times it was all over (see end)
    this.changed = 0; // counts the times the token set on file was given up for another, or for none
    this.leaving = 0; // sign-outs under way
  }

  // Cancelled, signed out, or erased. What is still under way, a sign-in that is being finished or
  // the list of models, keeps nothing from here on.
  end() {
    this.ended += 1;
  }

  // What the settings page shows. Asks OpenAI nothing.
  //   signedIn  there is a token set      planUse  and it may use the student's plan
  //   email     whose account it is       known    an account was connected here before
  async status() {
    const [account, attempt, models] = await Promise.all([this.kept.get('account'), this.pending.get('attempt'), this.kept.get('models')]);
    const signedIn = Boolean(account && account.refresh_token);
    return {
      signedIn,
      planUse: signedIn && Array.isArray(account.scopes) && account.scopes.includes(PLAN_SCOPE),
      email: account && typeof account.email === 'string' ? account.email : null,
      known: Boolean(account && account.client_id),
      signingIn: Boolean(attempt && this.now() - attempt.at < ATTEMPT_MS),
      welcomed: Boolean(account && account.welcomed),
      models: models && models.summary && models.chat ? { summary: models.summary.name, chat: models.chat.name } : null,
      origins: ORIGINS,
      usagePage: USAGE_PAGE,
    };
  }

  // This computer's name for OpenAI: made once, says nothing about the student, and is no secret.
  async hostId() {
    let id = await this.kept.get('host');
    if (typeof id !== 'string' || !/^urn:uuid:[0-9a-f-]{36}$/.test(id)) {
      id = `urn:uuid:${crypto.randomUUID()}`;
      await this.kept.set('host', id);
    }
    return id;
  }

  // Starts a sign-in. Resolves { url, redirect }: the page to open, and the address the browser
  // comes back to when the student is through. `fresh` signs in as an account not seen before.
  // `consent` asks OpenAI to show its permission page again, for a student who said no to it earlier.
  async begin({ fresh = false, consent = false } = {}) {
    const account = fresh ? null : await this.kept.get('account');
    const returning = Boolean(account && account.client_id);
    const verifier = random(48);
    // Only the port may differ from one sign-in to the next. One that nothing is likely to be using.
    const port = 49152 + (crypto.getRandomValues(new Uint16Array(1))[0] % 16000);
    const attempt = { state: random(24), nonce: random(24), verifier, redirect: `${CALLBACK_HOST}:${port}${CALLBACK_PATH}`,
      clientId: returning ? account.client_id : null, subject: returning ? account.subject : null, at: this.now() };
    const query = new URLSearchParams({
      client_id: returning ? account.client_id : NEW_CLIENT,
      ...(returning ? {} : { agent_name_hint: APP_NAME }),
      ext_agent_host_id: await this.hostId(),
      ...(returning && account.id_token ? { id_token_hint: account.id_token } : {}),
      ...(returning && account.email ? { login_hint: account.email } : {}),
      ...(consent ? { prompt: 'consent' } : {}),
      response_type: 'code',
      redirect_uri: attempt.redirect,
      scope: SCOPE,
      resource: API,
      state: attempt.state,
      nonce: attempt.nonce,
      code_challenge_method: 'S256',
      code_challenge: b64url(await sha256(verifier)),
    });
    await this.pending.set('attempt', attempt);
    return { url: `${AUTHORIZE}?${query}`, redirect: attempt.redirect };
  }

  async cancel() {
    this.end();
    await this.pending.remove('attempt');
  }

  // The address the browser came back to. Everything in it is checked against the sign-in that
  // was started here before any of it is used. Resolves { ok, error }, and with { revoked } when it
  // was ended meanwhile: OpenAI is then told that what it just gave is not wanted.
  async finish(address) {
    const run = this.ended;
    const attempt = await this.pending.get('attempt');
    await this.pending.remove('attempt'); // one try per sign-in, whatever comes of it
    if (!attempt || this.now() - attempt.at > ATTEMPT_MS) return { ok: false, error: 'That sign-in is no longer open. Click “Continue with ChatGPT” to start again.' };
    let back;
    try {
      back = new URL(address);
    } catch {
      return { ok: false, error: 'The sign-in came back in a form Easel didn’t expect. Click “Continue with ChatGPT” to try again.' };
    }
    if (`${back.origin}${back.pathname}` !== attempt.redirect || back.searchParams.get('state') !== attempt.state) {
      return { ok: false, error: 'That sign-in isn’t the one Easel started. Click “Continue with ChatGPT” to start again.' };
    }
    const refused = back.searchParams.get('error');
    if (refused) {
      return { ok: false, error: refused === 'access_denied' ? 'Easel wasn’t allowed to use your ChatGPT plan, so nothing was connected.' : `ChatGPT didn’t finish the sign-in (${short(refused, 60)}).` };
    }
    const code = back.searchParams.get('code');
    const issued = back.searchParams.get('client_id');
    // A new registration is told its client id here. A returning one keeps the id it has.
    if (attempt.clientId && issued && issued !== attempt.clientId) return { ok: false, error: 'ChatGPT responded for a different connection than the one Easel has. Nothing was changed.' };
    const clientId = attempt.clientId || issued;
    if (!code || !clientId || clientId === NEW_CLIENT || !/^[A-Za-z0-9_.-]{4,200}$/.test(clientId)) return { ok: false, error: 'ChatGPT didn’t finish registering Easel. Click “Continue with ChatGPT” to try again.' };
    try {
      const tokens = await this.form(TOKEN, { grant_type: 'authorization_code', client_id: clientId, code, code_verifier: attempt.verifier, redirect_uri: attempt.redirect, resource: API });
      const who = await this.identity(tokens.id_token, clientId, attempt.nonce);
      if (attempt.subject && who.sub !== attempt.subject) {
        return { ok: false, error: 'That’s a different ChatGPT account from the one Easel was connected to. Click “Use a different ChatGPT account” to switch.' };
      }
      const before = attempt.clientId ? await this.kept.get('account') : null;
      if (this.ended !== run) {
        return { ok: false, error: 'The sign-in was stopped, so nothing was connected.', revoked: await this.revoke({ refresh_token: tokens.refresh_token, client_id: clientId }) };
      }
      this.changed += 1;
      await this.kept.set('account', { ...this.tokenSet(tokens), email: short(who.email, 200) || null, subject: who.sub, client_id: clientId, id_token: tokens.id_token,
        welcomed: Boolean(before && before.welcomed) });
      await this.kept.remove('models'); // another account may be offered other models
      return { ok: true };
    } catch (err) {
      return { ok: false, error: short(err && err.message, 400) || 'Couldn’t finish the sign-in. Click “Continue with ChatGPT” to try again.' };
    }
  }

  // `before`: the token set being renewed. A renewal answer may leave out the permissions or a new
  // renewal token; then the ones on file still hold.
  tokenSet(tokens, before = null) {
    const refresh = tokens && typeof tokens.refresh_token === 'string' ? tokens.refresh_token : before && before.refresh_token;
    if (!tokens || typeof tokens.access_token !== 'string' || typeof refresh !== 'string') throw new ChatGPTError('ChatGPT didn’t give Easel what it needs to stay signed in. Click “Continue with ChatGPT” to try again.');
    const scopes = String(tokens.scope || '').split(/\s+/).filter(Boolean);
    return {
      access_token: tokens.access_token,
      refresh_token: refresh,
      expires_at: this.now() + (Number(tokens.expires_in) > 0 ? Number(tokens.expires_in) : 3600) * 1000,
      scopes: scopes.length || !before || !Array.isArray(before.scopes) ? scopes : before.scopes,
      saved_at: new Date(this.now()).toISOString(),
    };
  }

  // A form sent to OpenAI's sign-in server. Resolves its JSON, or throws what it refused with.
  async form(url, fields) {
    let res;
    try {
      res = await this.fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams(fields).toString(), signal: AbortSignal.timeout(30000) });
    } catch {
      throw new ChatGPTError('Couldn’t reach the ChatGPT sign-in. Check your internet connection and try again.');
    }
    const body = await res.json().catch(() => null);
    if (res.ok && body) return body;
    const code = body && typeof body.error === 'string' ? body.error : body && body.error && typeof body.error.code === 'string' ? body.error.code : null;
    throw new ChatGPTError(`ChatGPT refused the sign-in (${short(code || res.status, 60)}).`, { code, status: res.status });
  }

  // Who signed in, from the ID token, once it is shown to be OpenAI's and meant for this sign-in.
  async identity(idToken, clientId, nonce) {
    const bad = () => new ChatGPTError('Couldn’t confirm that the sign-in came from ChatGPT. Nothing was connected. Click “Continue with ChatGPT” to try again.');
    const parts = String(idToken || '').split('.');
    if (parts.length !== 3) throw bad();
    let header, claims;
    try {
      header = JSON.parse(new TextDecoder().decode(fromB64url(parts[0])));
      claims = JSON.parse(new TextDecoder().decode(fromB64url(parts[1])));
    } catch {
      throw bad();
    }
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw bad();
    const findKey = async () => {
      if (!this.keys) {
        const res = await this.fetch(KEYS, { signal: AbortSignal.timeout(30000) }).catch(() => null);
        const body = res && res.ok ? await res.json().catch(() => null) : null;
        this.keys = body && Array.isArray(body.keys) ? body.keys : null;
      }
      return (this.keys || []).find((k) => k && k.kid === header.kid && k.kty === 'RSA');
    };
    let jwk = await findKey();
    if (!jwk) {
      this.keys = null; // OpenAI may have changed its keys since they were last read
      jwk = await findKey();
    }
    if (!jwk) throw bad();
    const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const signed = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromB64url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const until = Number(claims.exp) * 1000 + CLOCK_MS;
    if (!signed || claims.iss !== AUTH || !audience.includes(clientId) || !(until > 0) || claims.nonce !== nonce || typeof claims.sub !== 'string' || !claims.sub) throw bad();
    // OpenAI's, meant for this sign-in, and made moments ago: when only the time is wrong, it is this computer's.
    if (until <= this.now()) throw new ChatGPTError('Couldn’t finish the sign-in. By this computer’s clock, it had already expired. Check that the date and time on this computer are right, then try again.');
    return { sub: claims.sub, email: typeof claims.email === 'string' ? claims.email : '' };
  }

  // A token that is good for the next request, renewed first if it is about to run out. Two
  // requests at once share one renewal: the renewal token works once. A renewal of a token set that
  // was given up meanwhile keeps nothing, and what it brings is given back.
  async token(force = false) {
    const changed = this.changed;
    const account = await this.kept.get('account');
    if (!account || !account.refresh_token || this.leaving) throw new ChatGPTError('ChatGPT isn’t connected. Open Settings and connect ChatGPT.', { signIn: true });
    if (!force && account.expires_at - this.now() > 120000) return account.access_token;
    if (!this.renewing) {
      this.renewing = (async () => {
        const mine = this.changed;
        const now = await this.kept.get('account'); // as it is this moment, not as it was a line ago
        if (!now || !now.refresh_token) throw new ChatGPTError('ChatGPT isn’t connected. Open Settings and connect ChatGPT.', { signIn: true });
        let tokens;
        try {
          tokens = await this.form(TOKEN, { grant_type: 'refresh_token', client_id: now.client_id, refresh_token: now.refresh_token, resource: API });
        } catch (err) {
          // A bad connection is no reason to forget the sign-in. A refusal is, whatever its code.
          if (!SPENT.has(err.code) && err.status !== 400 && err.status !== 401) throw err;
          if (this.changed === mine) await this.forget(now);
          throw new ChatGPTError('The ChatGPT sign-in expired. Open Settings and sign in to ChatGPT again.', { code: err.code, signIn: true });
        }
        const next = { ...now, ...this.tokenSet(tokens, now), ...(typeof tokens.id_token === 'string' ? { id_token: tokens.id_token } : {}) };
        if (this.changed !== mine) return { spent: now.refresh_token, revoked: await this.revoke(next) };
        await this.kept.set('account', next);
        return next;
      })().finally(() => {
        this.renewing = null;
      });
    }
    const next = await this.renewing.catch((err) => { if (this.changed === changed) throw err; });
    return this.changed === changed ? next.access_token : this.token(); // whoever is signed in now, if anyone
  }

  // The token set goes; who it was stays, so that signing in again is the short way.
  async forget(account, { idToken = true } = {}) {
    const { access_token, refresh_token, expires_at, scopes, saved_at, ...who } = account;
    if (!idToken) delete who.id_token;
    await this.kept.set('account', who);
    await this.kept.remove('models');
  }

  // Tells OpenAI that a token set is no longer wanted. Resolves whether it could be told.
  async revoke({ refresh_token, client_id }) {
    try {
      const res = await this.fetch(REVOKE, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: refresh_token, token_type_hint: 'refresh_token', client_id }).toString(), signal: AbortSignal.timeout(15000) });
      return res.status === 200;
    } catch {
      return false;
    }
  }

  // Signs out: OpenAI is told the token set is no longer wanted, and it is removed here either way.
  // Resolves { revoked }: false when OpenAI could not be told, in which case ChatGPT's own
  // settings are where the student disconnects Easel.
  async signOut({ everything = false } = {}) {
    this.end();
    this.changed += 1;
    this.leaving += 1;
    try {
      const run = this.ended;
      // A renewal under way has used up the token set on file. It gives back the one it brings.
      const late = await Promise.resolve(this.renewing).catch(() => null);
      const account = await this.kept.get('account');
      await this.pending.remove('attempt');
      const revoked = !account || !account.refresh_token ? true : late && late.spent === account.refresh_token ? late.revoked : await this.revoke(account);
      if (everything) {
        await this.kept.clear();
      } else if (account && this.ended === run) {
        await this.forget(account, { idToken: false });
      }
      return { revoked };
    } finally {
      this.leaving -= 1;
    }
  }

  async markWelcomed() {
    const run = this.ended;
    const account = await this.kept.get('account');
    if (account && !account.welcomed && this.ended === run) await this.kept.set('account', { ...account, welcomed: true });
  }

  // The models Easel uses on this account: { summary: { slug, name }, chat: { slug, name } }.
  // Asked of OpenAI once a day; what was learned last time is used when it cannot be reached.
  async models({ signal } = {}) {
    const run = this.ended;
    const have = await this.kept.get('models');
    if (have && have.summary && have.chat && this.now() - have.at < MODELS_MS) return have;
    try {
      const limit = AbortSignal.timeout(30000);
      const res = await this.authorized(`${API}/models`, { headers: { Accept: 'application/json' }, signal: signal ? AbortSignal.any([signal, limit]) : limit });
      const body = await res.json().catch(() => null);
      const picked = pickModels(body && (body.models || body.data));
      if (!picked) throw new ChatGPTError('ChatGPT offers this account no model that Easel can use.');
      const next = { ...picked, at: this.now() };
      if (this.ended === run) await this.kept.set('models', next);
      return next;
    } catch (err) {
      if (signal && signal.aborted) throw signal.reason;
      if (have && have.summary && have.chat && !err.signIn) return have;
      throw err;
    }
  }

  // A request with the student's token. One that is refused as not signed in is tried once more
  // with a renewed token before it counts as refused. init.signal ends all of it, whatever it is
  // waiting for: nothing is sent once it has said stop.
  async authorized(url, init) {
    const { signal } = init;
    const late = () => new ChatGPTError('That took too long, so Easel stopped. Try again.');
    const over = () => (signal.reason && signal.reason.name === 'TimeoutError' ? late() : signal.reason);
    const send = async (force) => {
      const token = await orStopped(this.token(force), signal).catch((err) => { throw signal && signal.aborted ? over() : err; });
      if (signal && signal.aborted) throw over();
      try {
        return await this.fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
      } catch (err) {
        if (signal && signal.aborted) throw over();
        if (err && err.name === 'AbortError') throw err;
        if (err && err.name === 'TimeoutError') throw late();
        throw new ChatGPTError('Couldn’t reach ChatGPT. Check your internet connection and try again.');
      }
    };
    let res = await send();
    if (res.status === 401) {
      await res.body?.cancel().catch(() => {});
      res = await send(true);
    }
    if (res.status === 429) {
      // A short rate limit says how long to wait. That is waited for once, if it is short.
      const body = await res.json().catch(() => null);
      const after = res.headers && res.headers.get('retry-after');
      const wait = after && /^\s*\d+(\.\d+)?\s*$/.test(after) ? Number(after) : NaN;
      if (!(body && body.error && body.error.code === 'subscription_sharing_usage_limit_exceeded') && wait >= 0 && wait <= RETRY_MAX_S) {
        await new Promise((resolve, reject) => {
          if (signal && signal.aborted) return reject(over());
          const done = setTimeout(resolve, wait * 1000);
          if (signal) signal.addEventListener('abort', () => { clearTimeout(done); reject(over()); }, { once: true });
        });
        res = await send();
      } else throw refusal(res.status, body);
    }
    if (!res.ok) throw refusal(res.status, await res.json().catch(() => null));
    return res;
  }

  // One request to the Responses API, read as it streams. Resolves { text, items, usage } once
  // OpenAI says the response is complete; anything short of that throws.
  //   request   model, instructions, input, and optionally reasoning, tools, include
  //   onText    called with each piece of the answer as it arrives
  async respond(request, { signal, onText } = {}) {
    const limit = AbortSignal.timeout(TURN_MS);
    const res = await this.authorized(`${API}/responses`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      // Nothing is kept at OpenAI, and the answer always comes as a stream: both are OpenAI's rule for this kind of sign-in.
      body: JSON.stringify({ ...request, store: false, stream: true }), signal: signal ? AbortSignal.any([signal, limit]) : limit });
    const items = [];
    let streamed = '';
    let usage = null;
    let complete = false;
    const take = (event) => {
      if (!event || typeof event.type !== 'string') return;
      if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') {
        streamed += event.delta;
        if (onText) onText(event.delta);
      } else if (event.type === 'response.output_item.done' && event.item) {
        items.push(event.item);
      } else if (event.type === 'response.completed') {
        complete = true;
        usage = (event.response && event.response.usage) || null;
      } else if (event.type === 'response.failed' || event.type === 'error') {
        throw refusal(null, { error: (event.response && event.response.error) || event.error || event });
      } else if (event.type === 'response.incomplete') {
        throw new ChatGPTError('ChatGPT stopped before the answer was finished. Try again.');
      }
    };
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffered = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        buffered += done ? decoder.decode() : decoder.decode(value, { stream: true });
        // Events are separated by an empty line; each carries its JSON on "data:" lines.
        const blocks = buffered.split(/\r?\n\r?\n/);
        buffered = done ? '' : blocks.pop();
        for (const block of blocks) {
          const data = block.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
          if (!data || data === '[DONE]') continue;
          let event = null;
          try {
            event = JSON.parse(data);
          } catch {
            continue;
          }
          take(event);
        }
        if (done) break;
      }
    } catch (err) {
      await reader.cancel().catch(() => {});
      if (signal && signal.aborted) throw signal.reason;
      if (err instanceof ChatGPTError || (err && err.name === 'AbortError')) throw err;
      if (err && err.name === 'TimeoutError') throw new ChatGPTError('That took too long, so Easel stopped. Try again.');
      throw new ChatGPTError('The connection to ChatGPT broke off before the answer was finished. Try again.');
    }
    if (!complete) throw new ChatGPTError('The connection to ChatGPT broke off before the answer was finished. Try again.');
    const written = items.filter((i) => i.type === 'message').flatMap((i) => (Array.isArray(i.content) ? i.content : []))
      .filter((c) => c && c.type === 'output_text' && typeof c.text === 'string').map((c) => c.text).join('');
    return { text: written || streamed, items, usage };
  }

  // One text in, one JSON object out, with no tools: what a summary or a grading scheme is.
  // `model` is Easel's name for the size, as the Claude side has it ("haiku" the small one).
  // `signal` ends it, and nothing is sent after that.
  async ask(prompt, { system, model, think, signal } = {}) {
    const models = await this.models({ signal });
    const out = await this.respond({
      model: (model === 'haiku' ? models.summary : models.chat).slug,
      ...(system ? { instructions: String(system) } : {}),
      input: [{ role: 'user', content: String(prompt) }],
      reasoning: { effort: think ? 'medium' : 'low' },
    }, { signal });
    const json = readJson(out.text);
    if (!json) throw new ChatGPTError('ChatGPT responded in a form Easel couldn’t read.');
    return json;
  }
}

const api = { ChatGPT, ChatGPTError, pickModels, CHATGPT_ORIGINS: ORIGINS };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
