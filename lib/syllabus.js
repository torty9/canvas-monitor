// Keeps a logged copy of every class's syllabus: the Canvas syllabus page, any
// "syllabus" pages in the modules, and the text of linked PDF / Word files.
//
//   data/syllabus/<courseId>.json   everything, structured
//   data/syllabus/<courseId>.txt    the same as plain text, easy to read or search
//   data/syllabus/files/            the original files as downloaded
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const DAY = 24 * 3600 * 1000;
const PDF_SCRIPT = path.join(__dirname, 'pdf-text.js');
const EXTENSIONS = new Set(['pdf', 'docx', 'doc', 'rtf', 'txt', 'html', 'htm']);

// Lines worth showing on the dashboard: dates of exams and deadlines, and how the grade works.
const KEY_WORD =
  /\b(exams?|final|midterm|quiz(zes)?|due|deadline|late|last (class )?day|no exceptions|grading|grades?|percent|attendance|dropped|extra credit|make-?ups?)\b/i;
const DATE_OR_SHARE =
  /(\d{1,2}\/\d{1,2}|\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.? \d{1,2}|\b\d{1,2}(:\d{2})? ?(am|pm)\b|\d{1,3} ?%|\b\d{1,3} percent\b)/i;

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 45000, maxBuffer: 32 * 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });
}

// Uses what ships with macOS: PDFKit for PDFs, textutil for Word / RTF / HTML.
async function extractText(file, ext) {
  if (ext === 'txt') return fs.readFileSync(file, 'utf8');
  if (ext === 'pdf') return run('/usr/bin/osascript', ['-l', 'JavaScript', PDF_SCRIPT, file]);
  return run('/usr/bin/textutil', ['-convert', 'txt', '-stdout', file]);
}

const tidy = (text) =>
  String(text || '')
    .replace(/\r/g, '\n')
    .replace(/[ \t ]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim()
    .slice(0, 400000);

function highlights(text, max = 16) {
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

class SyllabusStore {
  constructor(dir) {
    this.dir = dir;
    this.records = new Map();
    try {
      for (const name of fs.readdirSync(dir)) {
        if (!/^\d+\.json$/.test(name)) continue;
        const rec = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
        this.records.set(rec.courseId, rec);
      }
    } catch {
      /* nothing logged yet */
    }
  }

  // Which classes the extension should read now: never read, or not re-checked for a day.
  wanted(courseIds, limit = 4) {
    const out = [];
    for (const courseId of courseIds) {
      const rec = this.records.get(courseId);
      if (rec && Date.now() - Date.parse(rec.checkedAt) < DAY) continue;
      const have = {};
      for (const f of (rec && rec.files) || []) if (f.text != null && f.updatedAt) have[f.id] = f.updatedAt;
      out.push({ courseId, have });
      if (out.length === limit) break;
    }
    return out;
  }

  // Returns 'new', 'changed' or 'same'.
  async save(course, body) {
    const prev = this.records.get(course.id);
    const filesDir = path.join(this.dir, 'files');
    fs.mkdirSync(filesDir, { recursive: true });

    const files = [];
    for (const f of (Array.isArray(body.files) ? body.files : []).slice(0, 5)) {
      const id = String(f.id).replace(/\D/g, '').slice(0, 20);
      const name = String(f.name || 'file').slice(0, 200);
      const entry = { id, name, size: Number(f.size) || null, updatedAt: f.updatedAt || null, text: null, error: null };
      const old = prev && prev.files.find((x) => x.id === id && x.updatedAt === entry.updatedAt && x.text != null);
      if (typeof f.data === 'string' && f.data) {
        const ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1];
        if (!ext || !EXTENSIONS.has(ext.toLowerCase())) entry.error = 'Not a document type this can read.';
        else {
          // Named by ids only, so nothing in a file name can steer where it is written.
          const file = path.join(filesDir, `${course.id}-${id}.${ext.toLowerCase()}`);
          try {
            fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
            entry.text = tidy(await extractText(file, ext.toLowerCase()));
            if (!entry.text) entry.error = 'No readable text in the file (it may be a scan).';
          } catch (err) {
            entry.error = 'Could not read the text out of this file.';
          }
        }
      } else if (old) entry.text = old.text;
      else entry.error = String(f.error || 'File was not delivered.').slice(0, 200);
      files.push(entry);
    }

    const pages = (Array.isArray(body.pages) ? body.pages : []).slice(0, 3).map((p) => ({
      title: String(p.title || 'Syllabus').slice(0, 200),
      text: tidy(p.text),
    }));
    const bodyText = tidy(body.bodyText);

    const parts = [];
    if (bodyText) parts.push(`===== Canvas syllabus page =====\n${bodyText}`);
    for (const p of pages) if (p.text) parts.push(`===== Page: ${p.title} =====\n${p.text}`);
    for (const f of files) if (f.text) parts.push(`===== File: ${f.name} =====\n${f.text}`);
    const text = parts.join('\n\n');
    const hash = crypto.createHash('sha256').update(text).digest('hex');
    const now = new Date().toISOString();

    const outcome = !prev ? 'new' : prev.hash !== hash ? 'changed' : 'same';
    const rec = {
      courseId: course.id,
      code: course.code,
      name: course.name,
      checkedAt: now,
      readAt: outcome === 'same' ? prev.readAt : now, // when the content last changed
      firstReadAt: prev ? prev.firstReadAt : now,
      hash,
      chars: text.length,
      bodyText,
      pages,
      files,
    };
    this.records.set(course.id, rec);
    fs.writeFileSync(path.join(this.dir, `${course.id}.json`), JSON.stringify(rec, null, 1));
    fs.writeFileSync(
      path.join(this.dir, `${course.id}.txt`),
      `${course.code} — ${course.name}\nSyllabus as logged ${now}\n\n${text || '(Canvas has no syllabus text for this class.)'}\n`
    );
    return outcome;
  }

  // What the dashboard needs; the full text stays on disk.
  summary(courseId) {
    const rec = this.records.get(courseId);
    if (!rec) return null;
    const sources = [];
    if (rec.bodyText) sources.push('Canvas syllabus page');
    for (const p of rec.pages) if (p.text) sources.push(`page “${p.title}”`);
    for (const f of rec.files) if (f.text) sources.push(`file “${f.name}”`);
    const text = [rec.bodyText, ...rec.pages.map((p) => p.text), ...rec.files.map((f) => f.text || '')].join('\n');
    return {
      checkedAt: rec.checkedAt,
      readAt: rec.readAt,
      chars: rec.chars,
      sources,
      problems: rec.files.filter((f) => f.error).map((f) => `${f.name}: ${f.error}`),
      highlights: highlights(text), // worked out on the fly so rule changes apply to old logs
    };
  }

  text(courseId) {
    try {
      return fs.readFileSync(path.join(this.dir, `${courseId}.txt`), 'utf8');
    } catch {
      return null;
    }
  }
}

module.exports = { SyllabusStore, extractText, tidy };
