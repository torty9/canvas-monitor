// The last thing Canvas said, as Easel keeps it between syncs: one value in the
// extension's storage. Plain JavaScript, like classify.js.

// "northfield.instructure.com/courses/123" -> "https://northfield.instructure.com". Null for anything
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
  // Ids name files and keys later on, so only a whole number above zero is taken for one.
  const idOk = (x) => Boolean(x) && Number.isSafeInteger(x.id) && x.id > 0;
  const snapshot = collected.snapshot
    .filter((x) => x && x.c && Number.isFinite(x.c.id))
    .map((x) => ({ c: x.c, groups: Array.isArray(x.groups) ? x.groups : [], as: (Array.isArray(x.as) ? x.as : []).filter(idOk) }));
  // A class Canvas would not open this time keeps what the last sync had, rather than vanishing.
  for (const id of (Array.isArray(collected.failed) ? collected.failed : []).slice(0, 100)) {
    const kept = last && last.snapshot.find((x) => x.c.id === id);
    if (kept && !snapshot.some((x) => x.c.id === id)) snapshot.push(kept);
  }
  // Announcements and events of classes whose request failed this time keep what the last sync had.
  const cap = (list, n, failedIds, before) => {
    if (!Array.isArray(list)) return before;
    const failing = new Set((Array.isArray(failedIds) ? failedIds : []).map((id) => `course_${id}`));
    const kept = failing.size ? before.filter((x) => x && failing.has(x.context_code)) : [];
    return [...list.filter(idOk), ...kept].slice(0, n);
  };
  return {
    canvas,
    fetchedAt: now,
    snapshot,
    announcements: cap(collected.announcements, 300, collected.failedAnnouncements, (last && last.announcements) || []),
    events: cap(collected.events, 1000, collected.failedEvents, (last && last.events) || []),
    warnings: (Array.isArray(collected.warnings) ? collected.warnings : []).map((w) => String(w).slice(0, 300)).slice(0, 20),
  };
}

if (typeof module !== 'undefined') module.exports = { canvasFromInput, acceptSnapshot };
else Object.assign(globalThis, { canvasFromInput, acceptSnapshot }); // for the background script, which is a module
