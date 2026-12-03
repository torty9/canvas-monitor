// The export Ask Easel answers from: built by the extension, written to disk by the helper.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildContext } = require('../extension-only/lib/chat-context');
const { writeContext } = require('../lib/chat-context');
const { buildItems } = require('../extension-only/lib/classify');

const tmp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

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
