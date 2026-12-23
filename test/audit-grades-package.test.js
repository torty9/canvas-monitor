// The AI package of one assignment (lib/assignment-prompt.js): both deadlines of a discussion at the top, and file names
// that can be stored and opened anywhere.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildAssignmentPrompt, validatePacket } = require('../extension-only/lib/assignment-prompt');
const { buildItems } = require('../extension-only/lib/classify');
const { zip } = require('../extension-only/lib/zip');
const { unzip } = require('../extension-only/lib/unzip');

const NOW = Date.parse('2026-12-01T15:00:00Z');
const said = (iso) => new Date(iso).toLocaleString('en-US', { timeZoneName: 'short' });
const POST = '2026-12-04T05:59:00Z';
const REPLIES = '2026-12-08T05:59:00Z';
const discussion = (more = {}) => ({ id: 1, name: 'Discussion 4', due_at: null, points_possible: 10, submission_types: ['discussion_topic'], description: 'Talk about the reading.', published: true, submission: {},
  checkpoints: [{ tag: 'reply_to_entry', due_at: REPLIES, points_possible: 4 }, { tag: 'reply_to_topic', due_at: POST, points_possible: 6 }], ...more });
const itemOf = (raw) => buildItems([{ c: { id: 10, name: 'World History', course_code: 'HIS 110' }, groups: [], as: [raw] }], 'https://x.instructure.com', []).items[0];
const found = { passages: [], links: [], due: { at: '2026-12-03T04:59:00.000Z', timed: false, where: 'the syllabus', quote: 'Discussion 4: December 2', others: [] } };
const build = (raw, more = {}) => buildAssignmentPrompt({ item: itemOf(raw), course: { code: 'HIS 110', name: 'World History' }, raw, fetchedAt: new Date(NOW).toISOString(), ...more });
// The lines between the date the source was checked and the points: where the reader looks for the deadline.
const top = (built) => { const lines = built.prompt.split('\n'); const from = lines.findIndex((l) => l.startsWith('Assignment source checked:')); return lines.slice(from + 1, lines.findIndex((l, n) => n > from && l.startsWith('Points:'))); };

test('package: a discussion with two deadlines starts with both, in the words To Do uses', () => {
  const both = [`First post due: ${said(POST)} (6 points)`, `Replies due: ${said(REPLIES)} (4 points)`];
  const built = build(discussion());
  assert.deepEqual(top(built), both);
  assert.ok(!/Not specified|Checkpoint|reply_to/.test(built.prompt));
  assert.deepEqual(top({ prompt: built.files.get('assignment.md') }), both);
  // A date the syllabus gives for the discussion as a whole does not take the place of the two in Canvas.
  assert.deepEqual(top(build(discussion(), { found })), both);
  assert.equal(build(discussion(), { found }).connections.due, null);
  // Collected materials, or a copy from before the parts were kept: To Do's own list is used then.
  assert.deepEqual(top(build(discussion(), { packet: { assignment: discussion(), collectedAt: new Date(NOW).toISOString() } })), both);
  assert.deepEqual(top(buildAssignmentPrompt({ item: itemOf(discussion()), course: { code: 'X', name: 'Y' }, raw: discussion({ checkpoints: undefined }) })), both);
});

test('package: one of the two without a date, neither, or a date on the discussion as well', () => {
  const [first, second] = discussion().checkpoints;
  assert.deepEqual(top(build(discussion({ checkpoints: [{ ...first, due_at: null }, { ...second, points_possible: 1 }] }))), [`First post due: ${said(POST)} (1 point)`, 'Replies due: Not specified (4 points)']);
  const none = discussion({ checkpoints: [{ ...second, due_at: null }, { ...first, due_at: null }] });
  assert.deepEqual(top(build(none)), ['Due: Not specified', 'First post due: Not specified (6 points)', 'Replies due: Not specified (4 points)']);
  assert.match(top(build(none, { found }))[1], /^Deadline stated elsewhere in the class: /);
  assert.deepEqual(top(build(discussion({ due_at: REPLIES }))).length, 3);
  // Ordinary work is as it was.
  assert.deepEqual(top(build(discussion({ checkpoints: [], due_at: POST }))), [`Due: ${said(POST)}`]);
});

test('package: a summary of such a discussion is written again when a deadline moves, not when the first post is in', () => {
  const key = (raw) => build(raw).key;
  const later = discussion();
  later.checkpoints[0] = { ...later.checkpoints[0], due_at: '2026-12-09T05:59:00Z' };
  assert.notEqual(key(discussion()), key(later));
  const posted = discussion({ submission: { subs: [{ tag: 'reply_to_topic', submitted_at: '2026-11-30T00:00:00Z' }] } });
  assert.notEqual(itemOf(posted).due, itemOf(discussion()).due);
  assert.equal(key(discussion()), key(posted));
});

// ----- File names -----

const paths = (...names) => validatePacket({ courseId: 10, assignmentId: 1, collectedAt: new Date(NOW).toISOString(), assignment: discussion(), pages: [], warnings: [],
  resources: names.map((name, n) => ({ name, url: `https://x.instructure.com/files/${n}`, status: 'included', data: 'JVBERi0=' })) }).resources.map((r) => r.path);

test('package: a file name keeps its ending and the letters of its own script', () => {
  assert.deepEqual(paths('作业说明.pdf', 'Übungsblatt 3.docx', 'Лабораторная работа №2.pdf', 'गृहकार्य.pdf', 'واجب.pdf', 'Résumé.txt'),
    ['attachments/01-作业说明.pdf', 'attachments/02-Übungsblatt-3.docx', 'attachments/03-Лабораторная-работа-2.pdf', 'attachments/04-गृहकार्य.pdf', 'attachments/05-واجب.pdf', 'attachments/06-Résumé.txt']);
  const [long, wide] = paths(`${'Reading '.repeat(30)}.pdf`, `${'读'.repeat(200)}.pptx`).map((p) => p.replace(/^attachments\/\d\d-/, ''));
  assert.deepEqual([long.length, long.endsWith('.pdf'), long.startsWith('Reading-Reading-')], [130, true, true]);
  // The limit of a file system counts bytes: three for each of these.
  assert.ok(new TextEncoder().encode(wide).length <= 200 && wide.endsWith('读.pptx') && [...wide].length > 60);
  // Written into the ZIP and read back, the name is the same.
  const built = build(discussion(), { packet: validatePacket({ courseId: 10, assignmentId: 1, collectedAt: new Date(NOW).toISOString(), assignment: discussion(),
    resources: [{ name: '作业说明.pdf', url: 'https://x.instructure.com/files/1', status: 'included', data: 'JVBERi0=' }] }) });
  assert.ok(unzip(zip(built.files)).has('attachments/01-作业说明.pdf'));
  assert.match(built.prompt, /Attach: attachments\/01-作业说明\.pdf/);
});

test('package: file names stay safe on every computer', () => {
  assert.deepEqual(paths('../../etc/passwd', '..\\..\\evil.exe', 'a/b:c*d?"<e>|f.pdf', 'notes\u0000\u0007\n.txt', '.hidden', 'Essay...', 'Essay .', '', '???', 'report\u202Efdp.exe', '\ud800.pdf'),
    ['attachments/01-----etc-passwd', 'attachments/02-----evil.exe', 'attachments/03-a-b-c-d-e-f.pdf', 'attachments/04-notes-.txt', 'attachments/05-hidden', 'attachments/06-Essay-', 'attachments/07-Essay-',
      'attachments/08-file', 'attachments/09--', 'attachments/10-reportfdp.exe', 'attachments/11--.pdf']);
  // The name of the ZIP begins with the assignment's.
  const zipName = (name) => build(discussion({ name })).filename;
  assert.deepEqual([zipName('Lab report'), zipName('Aufsatz über Goethe'), zipName('CON'), zipName('作业 3')], ['Lab-report-ai-package.zip', 'Aufsatz-über-Goethe-ai-package.zip', '_CON-ai-package.zip', '作业-3-ai-package.zip']);
});
