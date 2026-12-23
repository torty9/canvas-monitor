// Whether there is a Canvas at an address a student typed or pasted, for the two pages that ask for
// one: the dashboard's first page and Settings. Asked before anything is connected, and without a
// login. These are the only requests a page of Easel makes by itself.
//
// Plain JavaScript with nothing from Node and nothing of chrome.*.
(function (root) {
// Is there a Canvas at this address? Asked for someone's profile without a login, Canvas
// answers 401 with JSON. Resolves true, false, null when the address could not be reached, or
// 'down' when it answered with a server error: not responding right now, which says nothing of
// whether it is Canvas.
async function looksLikeCanvas(address, fetchFn = fetch) {
  try {
    const res = await fetchFn(address + '/api/v1/users/self', { redirect: 'manual', credentials: 'omit', signal: AbortSignal.timeout(8000) });
    if (res.status >= 500) return 'down';
    return res.status === 401 && /json/i.test(res.headers.get('content-type') || '');
  } catch {
    return null;
  }
}

// Is anything at this address at all? Asked before Chrome's permission prompt, so a typo or a
// username never produces a prompt that names a site which does not exist. Needs no permission:
// the answer itself is not read. Resolves true, false, or null when it took too long to tell.
async function somethingAt(address, fetchFn = fetch) {
  try {
    await fetchFn(address + '/', { mode: 'no-cors', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(2500) });
    return true;
  } catch (err) {
    return err && err.name === 'TimeoutError' ? null : false;
  }
}

const api = { looksLikeCanvas, somethingAt };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
