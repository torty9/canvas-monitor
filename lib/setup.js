// The parts of "npm run setup" that can be checked without a keyboard: reading a Canvas
// link someone typed or pasted, and putting it into .env.

// "name@school.edu", with or without "mailto:" in front. Without this check the part after the @
// would be taken for the school's website.
function isEmail(input) {
  return /^(mailto:)?[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/i.test(String(input || '').trim());
}

// "utexas.instructure.com/courses/123" -> "https://utexas.instructure.com". Null when it is not a web address.
function canvasAddress(input) {
  let text = String(input || '').trim();
  if (!text || isEmail(text)) return null;
  // Chrome only lets the extension read Canvas over https, so a link typed with http:// is read as https://.
  text = text.replace(/^http:\/\//i, 'https://');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = 'https://' + text;
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

// What setup answers when the text typed at its "Canvas link" question cannot be used; null when it can.
function whyNotCanvas(input) {
  if (isEmail(input)) return "That's an email address. Paste the link to your Canvas instead, like https://school.instructure.com.";
  if (!canvasAddress(input)) return "That doesn't look like a link. Paste the link to your Canvas, like https://school.instructure.com.";
  return null;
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

// The text of .env with the Canvas link set. Every other line is kept as it was.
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

module.exports = { isEmail, canvasAddress, whyNotCanvas, looksLikeCanvas, withCanvas, canvasIn };
