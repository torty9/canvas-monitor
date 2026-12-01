// The syllabus log and the export the chat reads from.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SyllabusStore } = require('../lib/syllabus');
const { buildContext, writeContext } = require('../lib/chat-context');
const { buildItems } = require('../lib/classify');

const tmp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const course = { id: 10, code: 'BIO 101', name: 'Intro Biology' };
const b64 = (s) => Buffer.from(s).toString('base64');

test('syllabus log: new, same, changed, and what the dashboard shows of it', async (t) => {
  const dir = tmp(t);
  const store = new SyllabusStore(dir);
  assert.deepEqual(store.wanted([10]), [{ courseId: 10, have: {} }]);
  assert.equal(store.summary(10), null);
  assert.equal(store.text(10), null);

  const body = {
    bodyText: 'Welcome to the class.\nThe final exam is on December 14 at 9 am.\nHomework is 40% of the grade.',
    pages: [{ title: 'Late policy', text: 'Late work loses 10% per day.' }],
    files: [
      { id: 7, name: 'schedule.txt', size: 30, updatedAt: '2026-08-01T00:00:00Z', data: b64('Quiz 1 is due September 18.') },
      { id: 8, name: 'slides.key', size: 30, updatedAt: '2026-08-01T00:00:00Z', data: b64('x') },
      { id: 9, name: 'gone.pdf', error: 'Canvas would not open this file.' },
    ],
  };
  assert.equal(await store.save(course, body), 'new');
  assert.equal(await store.save(course, body), 'same');

  const info = store.summary(10);
  assert.deepEqual(info.sources, ['Canvas syllabus page', 'page “Late policy”', 'file “schedule.txt”']);
  assert.deepEqual(info.problems, ['slides.key: Not a document type this can read.', 'gone.pdf: Canvas would not open this file.']);
  for (const line of ['The final exam is on December 14 at 9 am.', 'Homework is 40% of the grade.', 'Late work loses 10% per day.', 'Quiz 1 is due September 18.']) {
    assert.ok(info.highlights.includes(line), line);
  }
  assert.match(store.text(10), /===== File: schedule\.txt =====\nQuiz 1 is due September 18\./);
  assert.ok(fs.existsSync(path.join(dir, 'files', '10-7.txt')), 'keeps the original file, named by ids only');

  // Checked a moment ago, so not wanted again today.
  assert.deepEqual(store.wanted([10, 11]), [{ courseId: 11, have: {} }]);

  // An unchanged file is not sent again; the text already held is kept.
  const unchanged = { ...body, files: [{ id: 7, name: 'schedule.txt', size: 30, updatedAt: '2026-08-01T00:00:00Z' }] };
  assert.equal(await store.save(course, { ...unchanged, bodyText: body.bodyText + '\nRoom changed to 2.104.' }), 'changed');
  assert.match(store.text(10), /Quiz 1 is due September 18\./);

  // A fresh start reads the log back from disk.
  const again = new SyllabusStore(dir);
  assert.equal(again.summary(10).chars, store.summary(10).chars);
  const stale = again.records.get(10);
  stale.checkedAt = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
  assert.deepEqual(again.wanted([10]), [{ courseId: 10, have: { 7: '2026-08-01T00:00:00Z' } }]);
});

test('a file name cannot steer where a syllabus file is written', async (t) => {
  const dir = tmp(t);
  const store = new SyllabusStore(dir);
  await store.save(course, { files: [{ id: '../../7', name: '../../../escape.txt', data: b64('hello') }] });
  assert.deepEqual(fs.readdirSync(path.join(dir, 'files')), ['10-7.txt']);
});

test('chat export: every list in the overview, one file per class and per assignment', (t) => {
  const now = Date.parse('2026-12-01T18:00:00Z');
  const at = (days) => new Date(now + days * 24 * 3600 * 1000).toISOString();
  const data = buildItems([{
    c: { id: 10, name: 'Intro Biology', course_code: 'BIO 101', apply_assignment_group_weights: true, score: 91.5, grade: 'A-' },
    groups: [{ id: 1, name: 'Homework', group_weight: 40 }, { id: 2, name: 'Final', group_weight: 60 }],
    as: [
      { id: 1, name: 'Lab report', points_possible: 50, due_at: at(3), submission_types: ['online_upload'], assignment_group_id: 1 },
      { id: 2, name: 'Late essay', points_possible: 20, due_at: at(-2), submission_types: ['online_upload'], assignment_group_id: 1 },
      { id: 3, name: 'Reading quiz', points_possible: 10, due_at: at(-5), submission_types: ['online_quiz'], assignment_group_id: 1, submission: { workflow_state: 'graded', score: 9 } },
      { id: 4, name: 'Reflection', points_possible: 5, submission_types: ['online_text_entry'], assignment_group_id: 1 },
      { id: 5, name: 'Marked by hand', points_possible: 5, due_at: at(1), submission_types: ['online_upload'], assignment_group_id: 1 },
      { id: 6, name: 'Ungraded survey', points_possible: 0, due_at: at(1), submission_types: ['online_quiz'], assignment_group_id: 1 },
    ],
  }], 'https://canvas.example.edu', { events: [{ id: 1, context_code: 'course_10', title: 'Final exam', start_at: at(10) }] });

  const { files, overview } = buildContext({
    data,
    rawAnnouncements: [{ context_code: 'course_10', title: 'Exam room', posted_at: at(-1), text: 'The final is in room 2.104.' }],
    details: new Map([[1, { description: 'Write up the enzyme lab.', rubric: [{ description: 'Method', points: 20, ratings: [{ description: 'Clear', points: 20 }] }], attempts: -1, known: true }]]),
    custom: [{ id: 'c-1', courseId: 10, name: 'Buy lab coat', due: at(2), kind: 'graded', status: 'todo', custom: true, points: 0, url: 'https://canvas.example.edu/courses/10', note: 'bookstore' }],
    manualDone: { 5: at(0) },
    syllabi: { summary: () => null, text: () => 'Syllabus text.' },
    activity: [{ at: at(-1), message: 'Read the syllabus for BIO 101.' }],
    fetchedAt: at(0),
    error: 'Canvas answered 500',
    signedOut: false,
  }, now);

  const section = (title) => overview.split(/\n## /).find((part) => part.startsWith(title)) || '';
  assert.match(section('Overdue'), /Late essay/);
  assert.match(section('Upcoming'), /Lab report[\s\S]*instructions: instructions\/BIO-101\/lab-report-1\.md/);
  assert.match(section('Upcoming'), /Buy lab coat.*added by hand.*note: bookstore/);
  assert.match(section('Exam-like calendar events'), /Final exam/);
  assert.match(section('Not submitted and no due date'), /Reflection/);
  assert.match(section('Marked done by the student'), /Marked by hand/);
  assert.match(section('Grade categories that count but have nothing posted'), /Final: 60% of the grade/);
  assert.match(overview, /WARNING: the most recent Canvas check failed \(Canvas answered 500\)/);
  assert.doesNotMatch(overview, /Ungraded survey|Reading quiz/);

  assert.deepEqual([...files.keys()].sort(), ['courses/BIO-101.md', 'instructions/BIO-101/lab-report-1.md', 'log.md', 'overview.md', 'syllabus/BIO-101.txt']);
  const klass = files.get('courses/BIO-101.md');
  assert.match(klass, /Current grade in Canvas: 91\.5% \(A-\)/);
  assert.match(klass, /Reading quiz \| graded \| status: graded \| score 9\/10 \(90%\)/);
  assert.match(klass, /The final is in room 2\.104\./);
  assert.match(files.get('instructions/BIO-101/lab-report-1.md'), /Attempts allowed: unlimited[\s\S]*Write up the enzyme lab\.[\s\S]*Method \(20 pts\)/);

  // Writing brings the folder in line: stale files go, unchanged ones are left alone.
  const dir = tmp(t);
  fs.mkdirSync(path.join(dir, 'courses'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'courses', 'OLD-999.md'), 'left over');
  fs.mkdirSync(path.join(dir, 'instructions', 'OLD-999'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'instructions', 'OLD-999', 'x.md'), 'left over');
  writeContext(dir, files);
  const listed = fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort();
  assert.deepEqual(listed, [...files.keys()].sort());
  const before = fs.statSync(path.join(dir, 'overview.md')).mtimeMs;
  writeContext(dir, files);
  assert.equal(fs.statSync(path.join(dir, 'overview.md')).mtimeMs, before);
});
