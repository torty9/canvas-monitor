// A stand-in for OpenAI, for the tests of "Sign in with ChatGPT" (extension-only/lib/chatgpt.js):
// its sign-in server (the page, the token endpoint with PKCE and one-time renewal tokens, its
// keys, revoking) and its API (the list of models, the Responses API as a stream). The ID
// tokens are signed for real, with a key made here. Nothing leaves this process.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const AUTH = 'https://auth.openai.com';
const API = 'https://api.openai.com/v1';
const SCOPE = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct';
const b64url = (value) => Buffer.from(value).toString('base64url');
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// What OpenAI streams for an answer in words, and for a request to look something up.
const said = (text, { id = 'msg_1' } = {}) => {
  const half = Math.ceil(text.length / 2);
  return [
    { type: 'response.created', response: { id: 'resp_1' } },
    { type: 'response.output_text.delta', delta: text.slice(0, half) },
    { type: 'response.output_text.delta', delta: text.slice(half) },
    { type: 'response.output_item.done', item: { id, type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text, annotations: [] }] } },
    { type: 'response.completed', response: { id: 'resp_1', usage: { input_tokens: 10, output_tokens: 5 } } },
  ];
};
const asked = (...calls) => [
  { type: 'response.output_item.done', item: { id: 'rs_1', type: 'reasoning', encrypted_content: 'sealed', summary: [] } },
  ...calls.map(([name, args], i) => ({ type: 'response.output_item.done',
    item: { id: `fc_${i}`, type: 'function_call', call_id: `call_${name}_${i}`, name, arguments: typeof args === 'string' ? args : JSON.stringify(args), status: 'completed' } })),
  { type: 'response.completed', response: { id: 'resp_1', usage: null } },
];
// The stream itself, cut into pieces at awkward places: an event is rarely one read.
function stream(events, { cut = 37, end = true } = {}) {
  const text = events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('') + (end ? 'data: [DONE]\n\n' : '');
  const bytes = new TextEncoder().encode(text);
  let at = 0;
  return new Response(new ReadableStream({
    pull(controller) {
      if (at >= bytes.length) return controller.close();
      controller.enqueue(bytes.slice(at, at + cut));
      at += cut;
    },
  }), { headers: { 'Content-Type': 'text/event-stream' } });
}

let pair = null; // made once: it takes a while
function fakeOpenAI({ now = () => Date.now() } = {}) {
  pair = pair || crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const { publicKey, privateKey } = pair;
  const ai = {
    requests: [], // every request made: { url, method, auth, form | body }
    person: { sub: 'user-abc', email: 'student@example.edu' },
    clientId: 'oaiapp_3f9a1c',
    scope: SCOPE,
    kid: 'key-1', // the key the next ID token says it was signed with; OpenAI lists key-1
    key: privateKey,
    models: [
      { slug: 'gpt-6-astra', display_name: 'GPT-6 Astra', visibility: 'list' },
      { slug: 'gpt-6.1-sol', display_name: 'GPT-6.1 Sol', visibility: 'list' },
      { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2 Sol', visibility: 'list' },
      { slug: 'gpt-6-luna', display_name: 'GPT-6 Luna', visibility: 'list' },
      { slug: 'gpt-6.3-sol-internal', display_name: 'hidden', visibility: 'hide' },
    ],
    replies: [], // what the Responses API answers next: a list of events, a Response, or (body) => either
    codes: new Map(),
    access: new Set(),
    refresh: null, // the one renewal token that works
    spent: new Set(),
    revoked: [],
    counter: 0,
    idClaims: {}, // changes to the next ID token, for the tests that forge one
    tokenError: null, // answer the token endpoint with this instead, once
  };
  ai.of = (path) => ai.requests.filter((r) => r.url.includes(path));
  ai.reply = (...replies) => { ai.replies.push(...replies); return ai; };

  ai.idToken = (claims, { key = ai.key, kid = ai.kid, alg = 'RS256' } = {}) => {
    const head = `${b64url(JSON.stringify({ alg, kid, typ: 'JWT' }))}.${b64url(JSON.stringify(claims))}`;
    return `${head}.${crypto.sign('sha256', Buffer.from(head), key).toString('base64url')}`;
  };

  // The student on OpenAI's page: signs in and says yes (or no). Answers with the address the
  // browser is sent back to.
  ai.approve = (address, { deny = false } = {}) => {
    const url = new URL(address);
    const q = url.searchParams;
    assert.equal(`${url.origin}${url.pathname}`, `${AUTH}/api/accounts/authorize`);
    const back = new URL(q.get('redirect_uri'));
    assert.match(back.href, /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/, 'OpenAI takes no other address to come back to');
    back.searchParams.set('state', q.get('state'));
    if (deny) {
      back.searchParams.set('error', 'access_denied');
      return back.href;
    }
    const fresh = q.get('client_id') === 'dynamic_agent_client';
    const code = `code-${++ai.counter}`;
    ai.codes.set(code, { challenge: q.get('code_challenge'), redirect: q.get('redirect_uri'), nonce: q.get('nonce'), client: fresh ? ai.clientId : q.get('client_id'), scope: ai.scope });
    back.searchParams.set('code', code);
    if (fresh) back.searchParams.set('client_id', ai.clientId);
    return back.href;
  };

  const issue = (grant, extra = {}) => {
    const n = ++ai.counter;
    const access = `access-${n}`;
    ai.access.add(access);
    if (ai.refresh) ai.spent.add(ai.refresh);
    ai.refresh = `refresh-${n}`;
    return json({ access_token: access, refresh_token: ai.refresh, token_type: 'Bearer', expires_in: 3600, scope: grant.scope, ...extra });
  };

  ai.fetch = async (url, init = {}) => {
    const method = init.method || 'GET';
    const headers = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
    const record = { url, method, auth: headers.authorization || null };
    if (headers['content-type'] === 'application/x-www-form-urlencoded') record.form = Object.fromEntries(new URLSearchParams(init.body));
    else if (init.body) record.body = JSON.parse(init.body);
    ai.requests.push(record);
    if (init.signal && init.signal.aborted) throw init.signal.reason;

    if (url === `${AUTH}/.well-known/jwks.json`) return json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'key-1', use: 'sig', alg: 'RS256' }] });
    if (url === `${AUTH}/api/accounts/oauth/token`) {
      assert.equal(method, 'POST');
      const f = record.form;
      assert.equal(f.client_secret, undefined, 'there is no secret to send');
      assert.equal(f.resource, API);
      if (ai.tokenError) {
        const error = ai.tokenError;
        ai.tokenError = null;
        if (error === 'offline') throw new TypeError('Failed to fetch');
        return json({ error }, 400);
      }
      if (f.grant_type === 'authorization_code') {
        const grant = ai.codes.get(f.code);
        ai.codes.delete(f.code); // a code works once
        const challenge = crypto.createHash('sha256').update(String(f.code_verifier)).digest('base64url');
        if (!grant || grant.challenge !== challenge || grant.redirect !== f.redirect_uri || grant.client !== f.client_id) return json({ error: 'invalid_grant' }, 400);
        const at = Math.floor(now() / 1000);
        return issue(grant, { id_token: ai.idToken({ iss: AUTH, aud: grant.client, sub: ai.person.sub, email: ai.person.email, nonce: grant.nonce, iat: at, exp: at + 3600, ...ai.idClaims }) });
      }
      if (f.grant_type === 'refresh_token') {
        if (ai.spent.has(f.refresh_token)) return json({ error: 'refresh_token_reused' }, 400);
        if (f.refresh_token !== ai.refresh || f.client_id !== ai.clientId) return json({ error: 'invalid_grant' }, 400);
        return issue({ scope: ai.scope });
      }
      return json({ error: 'unsupported_grant_type' }, 400);
    }
    if (url === `${AUTH}/api/accounts/oauth/revoke`) {
      ai.revoked.push(record.form);
      if (record.form.token === ai.refresh) { ai.spent.add(ai.refresh); ai.refresh = null; ai.access.clear(); }
      return new Response('', { status: 200 });
    }
    if (url.startsWith(API)) {
      const token = String(record.auth || '').replace(/^Bearer /, '');
      if (!ai.access.has(token)) return json({ error: { code: 'invalid_token', message: 'The access token is not valid.' } }, 401);
      if (url === `${API}/models`) return json({ models: ai.models });
      if (url === `${API}/responses`) {
        assert.equal(method, 'POST');
        assert.ok(ai.replies.length, `nothing was expected to be asked of ChatGPT: ${JSON.stringify(record.body).slice(0, 200)}`);
        let reply = ai.replies.shift();
        if (typeof reply === 'function') reply = await reply(record.body, init);
        return reply instanceof Response ? reply : stream(reply);
      }
    }
    return new Response('not found', { status: 404 });
  };
  return ai;
}

module.exports = { fakeOpenAI, said, asked, stream, json, OPENAI_AUTH: AUTH, OPENAI_API: API, OPENAI_SCOPE: SCOPE };
