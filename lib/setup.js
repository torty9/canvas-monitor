// The parts of "npm run setup" that can be checked without a keyboard: reading a Canvas
// address someone typed or pasted, and putting it into .env.

// "utexas.instructure.com/courses/123" -> "https://utexas.instructure.com". Null when it is not a web address.
function canvasAddress(input) {
  let text = String(input || '').trim();
  if (!text) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = 'https://' + text;
  try {
    const url = new URL(text);
    // Chrome only lets the extension read Canvas over https.
    if (url.protocol !== 'https:' || !url.hostname.includes('.')) return null;
    return url.origin;
  } catch {
    return null;
  }
}

// Is there a Canvas at this address? Asked for someone's profile without a login, Canvas answers 401 with JSON.
// Resolves true, false, or null when the address could not be reached at all.
async function looksLikeCanvas(address, fetchFn = fetch) {
  try {
    const res = await fetchFn(address + '/api/v1/users/self', { redirect: 'manual', signal: AbortSignal.timeout(8000) });
    return res.status === 401 && /json/i.test(res.headers.get('content-type') || '');
  } catch {
    return null;
  }
}

// The text of .env with the Canvas address set. Every other line is kept as it was.
function withCanvas(envText, address) {
  const line = `CANVAS_BASE_URL=${address}`;
  const lines = String(envText || '').split('\n');
  const at = lines.findIndex((l) => /^\s*CANVAS_BASE_URL\s*=/.test(l));
  if (at >= 0) lines[at] = line;
  else lines.unshift(line);
  return lines.join('\n').replace(/\n*$/, '\n');
}

// The address a .env text sets, or null.
function canvasIn(envText) {
  const m = /^\s*CANVAS_BASE_URL\s*=\s*(.*?)\s*$/m.exec(String(envText || ''));
  return m ? canvasAddress(m[1]) : null;
}

module.exports = { canvasAddress, looksLikeCanvas, withCanvas, canvasIn };
