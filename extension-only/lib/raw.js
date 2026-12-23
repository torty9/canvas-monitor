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

// The number Canvas gives a class, an assignment, an announcement: a whole number above zero. Where
// several schools share a Canvas it can be longer than JavaScript keeps exactly, and is then text
// (see parseCanvas in canvas.js). Every other one is a number, and so are the ids already kept.
function isCanvasId(id) {
  if (typeof id === 'number') return Number.isSafeInteger(id) && id > 0;
  return typeof id === 'string' && /^[1-9]\d{15,19}$/.test(id) && !Number.isSafeInteger(Number(id));
}
// The same from an address or a key, where every id is text: "12" -> 12. Null for anything else.
function canvasIdOf(text) {
  if (!/^\d{1,20}$/.test(String(text))) return null;
  return isCanvasId(Number(text)) ? Number(text) : isCanvasId(text) ? text : null;
}

// Class numbers repeat from one school to the next, so what is kept of a class names the Canvas it was
// read from (`canvas`). records: Map(class id -> record). Those of another Canvas are taken out. One
// kept before records named theirs belongs to the Canvas connected when it is first seen.
// Returns the records that were given their Canvas just now.
function recordsOf(canvas, records) {
  const given = [];
  if (!canvas) return given;
  for (const [id, rec] of [...records]) {
    if (!rec.canvas) {
      rec.canvas = canvas;
      given.push(rec);
    } else if (rec.canvas !== canvas) records.delete(id);
  }
  return given;
}

// previous: what was kept before (or null). collected: what collectSnapshot() returned.
// Returns the new value to keep: { canvas, fetchedAt, snapshot, announcements, events, warnings, missing }.
// missing: the classes that are not in it although the student may still have them, because Canvas would not
// open them, or null when that cannot be told, because the list of classes broke off.
function acceptSnapshot(previous, canvas, collected, now) {
  if (!collected || !Array.isArray(collected.snapshot)) throw new Error('bad snapshot');
  // What was read from another school's Canvas is not carried over.
  const last = previous && previous.canvas === canvas && Array.isArray(previous.snapshot) ? previous : null;
  const warnings = (Array.isArray(collected.warnings) ? collected.warnings : []).slice();
  // Ids name files and keys later on, so only one of Canvas's own numbers is taken for one. What has
  // to be left out for that is said.
  const idOk = (x) => Boolean(x) && isCanvasId(x.id);
  const withId = (list, part, ok = idOk) => {
    const good = list.filter(ok);
    const out = list.length - good.length;
    if (out) warnings.push(`${part}: ${out === 1 ? '1 entry was' : `${out} entries were`} left out. Easel can’t use the number Canvas gave ${out === 1 ? 'it' : 'them'}.`);
    return good;
  };
  const snapshot = withId(collected.snapshot, 'Classes', (x) => x && idOk(x.c))
    .map((x) => ({ c: x.c, groups: Array.isArray(x.groups) ? x.groups : [], as: withId(Array.isArray(x.as) ? x.as : [], x.c.course_code || x.c.name || 'Class') }));
  // A class Canvas would not open this time keeps what the last sync had, rather than vanishing.
  for (const id of (Array.isArray(collected.failed) ? collected.failed : []).slice(0, 100)) {
    const kept = last && last.snapshot.find((x) => x.c.id === id);
    if (kept && !snapshot.some((x) => x.c.id === id)) snapshot.push(kept);
  }
  // Announcements and events of classes whose request failed this time keep what the last sync had.
  const cap = (list, n, failedIds, before, part) => {
    if (!Array.isArray(list)) return before;
    const failing = new Set((Array.isArray(failedIds) ? failedIds : []).map((id) => `course_${id}`));
    const kept = failing.size ? before.filter((x) => x && failing.has(x.context_code)) : [];
    return [...withId(list, part), ...kept].slice(0, n);
  };
  return {
    canvas,
    fetchedAt: now,
    snapshot,
    announcements: cap(collected.announcements, 300, collected.failedAnnouncements, (last && last.announcements) || [], 'Announcements'),
    events: cap(collected.events, 1000, collected.failedEvents, (last && last.events) || [], 'Calendar'),
    warnings: warnings.map((w) => String(w).slice(0, 300)).slice(0, 20),
    missing: collected.cut ? null : (Array.isArray(collected.failed) ? collected.failed : []).filter((id) => !snapshot.some((x) => x.c.id === id)),
  };
}

if (typeof module !== 'undefined') module.exports = { canvasFromInput, acceptSnapshot, isCanvasId, canvasIdOf, recordsOf };
else Object.assign(globalThis, { canvasFromInput, acceptSnapshot, isCanvasId, canvasIdOf, recordsOf }); // for the background script, which is a module
