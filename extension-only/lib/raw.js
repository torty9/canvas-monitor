// The last thing Canvas said, as Easel keeps it between syncs. In the server this is
// data/last-sync.json (see ingest() and accept() in server.js); in an extension with no
// server it is one value in chrome.storage.local. Plain JavaScript, like classify.js.

// "utexas.instructure.com/courses/123" -> "https://utexas.instructure.com". Null for anything
// that is not an https address: Chrome only lets the extension read Canvas over https.
function canvasFromInput(input) {
  let text = String(input == null ? '' : input).trim();
  if (!text) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = 'https://' + text;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && url.hostname.includes('.') ? url.origin : null;
  } catch {
    return null;
  }
}

// previous: what was kept before (or null). collected: what collectSnapshot() returned.
// Returns the new value to keep: { canvas, fetchedAt, snapshot, announcements, events, warnings }.
function acceptSnapshot(previous, canvas, collected, now) {
  if (!collected || !Array.isArray(collected.snapshot)) throw new Error('bad snapshot');
  // What was read from another school's Canvas is not carried over.
  const last = previous && previous.canvas === canvas && Array.isArray(previous.snapshot) ? previous : null;
  const snapshot = collected.snapshot
    .filter((x) => x && x.c && Number.isFinite(x.c.id))
    .map((x) => ({ c: x.c, groups: Array.isArray(x.groups) ? x.groups : [], as: (Array.isArray(x.as) ? x.as : []).filter(Boolean) }));
  // A class Canvas would not open this time keeps what the last sync had, rather than vanishing.
  for (const id of (Array.isArray(collected.failed) ? collected.failed : []).slice(0, 100)) {
    const kept = last && last.snapshot.find((x) => x.c.id === id);
    if (kept && !snapshot.some((x) => x.c.id === id)) snapshot.push(kept);
  }
  const cap = (list, n, fallback) => (Array.isArray(list) ? list.slice(0, n) : fallback);
  return {
    canvas,
    fetchedAt: now,
    snapshot,
    announcements: cap(collected.announcements, 300, (last && last.announcements) || []),
    events: cap(collected.events, 1000, (last && last.events) || []),
    warnings: (Array.isArray(collected.warnings) ? collected.warnings : []).map((w) => String(w).slice(0, 300)).slice(0, 20),
  };
}

if (typeof module !== 'undefined') module.exports = { canvasFromInput, acceptSnapshot };
else Object.assign(globalThis, { canvasFromInput, acceptSnapshot }); // for the background script, which is a module
