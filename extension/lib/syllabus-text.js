// What is kept of a syllabus's text, and the lines of it worth showing on the dashboard.
//
// Plain JavaScript with nothing from Node, so the server (through lib/syllabus.js) and the
// extension load the same file. The body is not indented inside its wrapper, so the lines
// read as they did before the move.
(function (root) {
// Lines worth showing on the dashboard: dates of exams and deadlines, and how the grade works.
const KEY_WORD =
  /\b(exams?|final|midterm|quiz(zes)?|due|deadline|late|last (class )?day|no exceptions|grading|grades?|percent|attendance|dropped|extra credit|make-?ups?)\b/i;
const DATE_OR_SHARE =
  /(\d{1,2}\/\d{1,2}|\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.? \d{1,2}|\b\d{1,2}(:\d{2})? ?(am|pm)\b|\d{1,3} ?%|\b\d{1,3} percent\b)/i;

// A text as it is kept: one kind of line break, runs of blanks collapsed, bounded.
const tidyText = (text) =>
  String(text || '')
    .replace(/\r/g, '\n')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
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

const api = { tidyText, syllabusHighlights };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
