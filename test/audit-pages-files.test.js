// A file that could not be read: its name and the reason, taken apart where the one ends and the other begins.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { opened, course, iso, plain, read, DAY } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const canvas = { snapshot: [course(1, 'BIO 101', [{ id: 11, name: 'Lab 9 report', due_at: iso(NOW + 2 * DAY) }])], announcements: [], events: [], warnings: [] };

test('a file whose own name has a colon in it keeps its name, on the class card and in the log', async () => {
  const page = await opened(canvas, { now: NOW });
  const problem = 'Unit 1: rules.pdf: The file is larger than 15 MB.';
  assert.deepEqual(plain(page.run('fileProblem')(problem)), { file: 'Unit 1: rules.pdf', why: 'The file is larger than 15 MB.' });
  const notes = page.run('classNotes')({ id: 5, syllabus: { chars: 900, problems: [problem] } });
  assert.deepEqual(notes.querySelectorAll('.warn').map((n) => page.text(n)), ['Couldn’t read “Unit 1: rules.pdf”. The file is larger than 15 MB.']);
  const said = page.run('whatChanged')({ type: 'syllabus-problem', courseId: 1, message: `BIO 101: couldn’t read “${problem}”` }, { courseById: new Map([[1, { code: 'BIO 101' }]]) });
  assert.deepEqual(plain(said), ['Couldn’t read “Unit 1: rules.pdf” in BIO 101. The file is larger than 15 MB.']);
});

test('no reason a file can fail with has a colon in it: the last one is where the reason begins', () => {
  const reasons = [];
  for (const file of ['lib/canvas.js', 'lib/file-text.js', 'lib/syllabus-store.js']) {
    for (const m of read(file).matchAll(/(?:error(?::| =)|fail\(|GIVEN_UP = \{[\s\S]*?\n\}|LOCKED_OR_OLD =|NO_ADDRESS =|: 'it )[^;]*/g)) {
      for (const [, one, two] of m[0].matchAll(/'([^'\n]{6,})'|`([^`\n]{6,})`/g)) reasons.push(one || two);
    }
  }
  assert.ok(reasons.length > 8 && reasons.some((r) => /15 MB/.test(r)) && reasons.some((r) => /old Word file/.test(r)) && reasons.some((r) => /stored outside/.test(r)), reasons.join('\n'));
  assert.deepEqual(reasons.filter((r) => r.includes(': ')), []);
});
