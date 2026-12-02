// Where the dashboard's questions go. The current Easel's page asks its server with
// fetch('/api/…'); here the same questions, under the same names, are answered from this
// browser's own storage by lib/api.js. Nothing in this file talks to the network.
const EASEL_API = new EaselApi(easelStorage());

// path and options as the page would hand them to fetch(). Resolves what the page reads
// from a response: ok, status, json(), and blob() for a download.
async function easelFetch(path, options = {}) {
  const body = typeof options.body === 'string' && options.body ? JSON.parse(options.body) : options.body || {};
  const answer = await EASEL_API.request(path, { method: options.method || 'GET', body });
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
// session, done, error. It runs on Claude Code through the helper, which is not connected
// to the dashboard yet (plan step 9a); until then the page keeps the box switched off.
async function easelChat(request, onEvent) {
  onEvent({ type: 'error', message: 'Ask Easel is not connected in this version of Easel yet.' });
}
