// What is kept of a syllabus's text, the lines of it worth showing on the dashboard, and
// the rules of the syllabus log that do not depend on where the log is kept.
//
// Plain JavaScript with nothing from Node. The body is not indented inside its wrapper.
(function (root) {
// Lines worth showing on the dashboard: dates of exams and deadlines, and how the grade works.
const KEY_WORD =
  /\b(exams?|final|midterm|quiz(zes)?|due|deadline|late|last (class )?day|no exceptions|grading|grades?|percent|attendance|dropped|extra credit|make-?ups?)\b/i;
const DATE_OR_SHARE =
  /(\d{1,2}\/\d{1,2}|\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.? \d{1,2}|\b\d{1,2}(:\d{2})? ?(am|pm)\b|\d{1,3} ?%|\b\d{1,3} percent\b)/i;

// A text as it is kept: one kind of line break, runs of blanks collapsed, bounded. Cut before
// anything else to twice what is kept (collapsed blanks make room), and every pattern takes time
// in step with the length, whatever the text holds.
const tidyText = (text) =>
  String(text || '')
    .slice(0, 800000)
    .replace(/\r/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n\s*/g, '\n')
    .trim()
    .slice(0, 400000);

function syllabusHighlights(text, max = 16) {
  const out = [];
  const seen = new Set();
  let prev = '';
  for (const raw of String(text || '').split(/\n|(?<=[.!?])\s+(?=[A-Z(])/)) {
    let line = raw.trim().replace(/^[•·\-–]\s*/, '');
    const before = prev;
    if (line) prev = line;
    if (line.length < 12 || !KEY_WORD.test(line) || !DATE_OR_SHARE.test(line)) continue;
    // A bare "Due September 18." comes from a table; the cell before it says what is due.
    const orphan = /^(due|opens?|closes?|available)\b/i.test(line) || /^[a-z]/.test(line);
    if (orphan && before && before.length <= 140 && before !== line && /[a-z]{3}/i.test(before)) {
      line = /^[a-z]/.test(line) ? `${before} ${line}` : `${before} — ${line}`;
    }
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line.length > 260 ? line.slice(0, 257) + '…' : line);
    if (out.length === max) break;
  }
  return out;
}

// ----- the syllabus log: what both stores do with a record, wherever they keep it -----
//
// A record: { courseId, code, name, checkedAt, readAt, firstReadAt, hash, chars, bodyText,
//             pages: [{ slug, title, text }], files: [{ id, name, size, updatedAt, text, error }],
//             misses, partial, canvas }   the last three, and more on a file: see save() in syllabus-store.js

const SYLLABUS_DAY = 24 * 3600 * 1000;
const SYLLABUS_RETRY = 10 * 60 * 1000; // how soon a look that fell short, or a failed download, is tried again
const SYLLABUS_RETRIES = 5; // and how often, before it waits for the daily check

// Everything readable in a record as one text. Its hash is what names the syllabus's content.
function syllabusJoined({ bodyText, pages, files }) {
  const parts = [];
  if (bodyText) parts.push(`===== Canvas syllabus page =====\n${bodyText}`);
  for (const p of pages) if (p.text) parts.push(`===== Page: ${p.title} =====\n${p.text}`);
  for (const f of files) if (f.text) parts.push(`===== File: ${f.name} =====\n${f.text}`);
  return parts.join('\n\n');
}

// The syllabus as a page of plain text, headed by the class and by `at`, the date it is logged under.
function syllabusLogged(course, at, text) {
  return `${course.code} — ${course.name}\nSyllabus as logged ${at}\n\n${text || '(Canvas has no syllabus text for this class.)'}\n`;
}

// Which classes should be read now: never read, not re-checked for a day, or with a part that
// did not answer or a file that would not download a while ago.
// records: Map(courseId -> record). `have` names the files already dealt with, by the version
// held, so an unchanged file is not downloaded again: those whose text is on file, and those
// a reader has already tried in vain (`read`).
function syllabusWanted(records, courseIds, limit = 4, now = Date.now()) {
  const out = [];
  for (const courseId of courseIds) {
    const rec = records.get(courseId);
    // What failed is not left for a day: the next few looks at Canvas try it again.
    const failing = (n) => n > 0 && n <= SYLLABUS_RETRIES;
    const soon = rec && (failing(rec.misses) || (rec.files || []).some((f) => failing(f.tries)));
    if (rec && now - Date.parse(rec.checkedAt) < (soon ? SYLLABUS_RETRY : SYLLABUS_DAY)) continue;
    const have = {};
    for (const f of (rec && rec.files) || []) if ((f.text != null || f.read) && f.updatedAt) have[f.id] = f.updatedAt;
    out.push({ courseId, have });
    if (out.length === limit) break;
  }
  return out;
}

// What the dashboard needs of a record; the full text stays where it is kept.
function syllabusSummary(rec) {
  if (!rec) return null;
  const sources = [];
  if (rec.bodyText) sources.push('the Canvas syllabus page');
  for (const p of rec.pages) if (p.text) sources.push(`the page “${p.title}”`);
  for (const f of rec.files) if (f.text) sources.push(`the file “${f.name}”`);
  const text = [rec.bodyText, ...rec.pages.map((p) => p.text), ...rec.files.map((f) => f.text || '')].join('\n');
  return {
    checkedAt: rec.checkedAt,
    readAt: rec.readAt,
    chars: rec.chars,
    sources,
    problems: rec.files.filter((f) => f.error).map((f) => `${f.name}: ${f.error}`),
    highlights: syllabusHighlights(text), // worked out on the fly so rule changes apply to old logs
  };
}

// What goes into the dashboard's log after a syllabus was saved. outcome: 'new', 'changed', 'more' or
// 'same' (see save() in syllabus-store.js). info: syllabusSummary() of the saved record. Returns [{ type, courseId, message }], oldest first.
function syllabusEvents(course, outcome, info) {
  const events = [];
  if (outcome === 'same') return events;
  const say = (type, message) => events.push({ type, courseId: course.id, message });
  const s = info.sources;
  const from = s.length < 3 ? s.join(' and ') : `${s.slice(0, -1).join(', ')}, and ${s[s.length - 1]}`;
  // With a file that could not be read, "none posted" would be wrong: what follows says why.
  if (outcome === 'new' && !info.sources.length && info.problems.length) { /* said below */ }
  else if (outcome === 'new' && !info.sources.length) say('syllabus-read', `Looked for a syllabus for ${course.code}: Canvas has none posted.`);
  else if (outcome === 'new') say('syllabus-read', `Read the syllabus for ${course.code} from ${from}.`);
  else if (outcome === 'changed') say('syllabus-changed', from ? `The syllabus for ${course.code} changed in Canvas. Saved the new version, from ${from}.` : `The syllabus for ${course.code} changed in Canvas. It’s now empty.`);
  else if (outcome === 'more') say('syllabus-read', `Read more of the syllabus for ${course.code}. It now comes from ${from}.`);
  for (const problem of outcome === 'more' ? [] : info.problems) say('syllabus-problem', `${course.code}: couldn’t read “${problem}”`);
  return events;
}

const api = { tidyText, syllabusHighlights, syllabusJoined, syllabusLogged, syllabusWanted, syllabusSummary, syllabusEvents };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
