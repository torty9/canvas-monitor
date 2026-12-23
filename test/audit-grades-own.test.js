// Items the student added are not in Canvas. Nothing AI is given says that Canvas accepts them, holds instructions for them,
// or shows them as not submitted (lib/chat-context.js, lib/assignment-prompt.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EaselApi } = require('../extension-only/lib/api');
const { memoryStorage } = require('./support/memory');

const CANVAS = 'https://canvas.example.edu';
const NOW = Date.parse('2026-12-01T15:00:00Z');
const day = (n) => new Date(NOW + n * 864e5).toISOString();
const work = (id, name, due) => ({ id, name, due_at: due, points_possible: 10, submission_types: ['online_upload'], submission: {} });

async function withOwn(items) {
  const api = new EaselApi(memoryStorage(), { now: () => NOW });
  await api.request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await api.state.accept({ canvas: CANVAS, announcements: [], events: [], warnings: [], failed: [],
    snapshot: [{ c: { id: 10, name: 'Biology', course_code: 'BIO 101' }, groups: [], as: [work(1, 'Late essay', day(-2)), work(2, 'Reflection', null), work(3, 'Quiz corrections', day(-1))] }] });
  for (const item of items) assert.equal((await api.request('/api/custom', { method: 'POST', body: { courseId: 10, ...item } })).status, 200);
  await api.refresh();
  const idOf = (name) => api.state.custom.find((c) => c.name === name).id;
  return { api, idOf, read: () => {
    const { files, overview } = api.chatExport();
    const sections = new Map(overview.split('\n## ').slice(1).map((part) => [part.split('\n')[0], part]));
    return { overview, klass: files.get('courses/BIO-101.md'), holding: (name) => [...sections].filter(([, part]) => part.includes(`] ${name} |`)).map(([title]) => title),
      status: (name) => [...new Set([...overview.split('\n'), ...files.get('courses/BIO-101.md').split('\n')].filter((l) => new RegExp(`^- (\\[BIO 101\\] )?${name} \\|`).test(l)).map((l) => /\| status: ([^|]*) \|/.exec(l)[1]))] };
  } };
}

test('ask easel: an own item whose date has passed is not overdue, and Canvas is said to accept nothing of it', async () => {
  const { api, idOf, read } = await withOwn([{ name: 'Read chapter 4', due: day(-3) }, { name: 'Bonus walk', kind: 'extra', due: day(-9) }, { name: 'Buy goggles' }, { name: 'Study group', due: day(4) }]);
  const own = 'Added by the student and not marked done: the date has passed, or there is none. Not in Canvas, so not overdue there (3)';
  let got = read();
  assert.deepEqual(['Read chapter 4', 'Bonus walk', 'Buy goggles', 'Study group'].map((name) => [got.holding(name), got.status(name)]), [
    [[own], ['added by the student, its date has passed, not marked done']],
    [[own], ['added by the student, its date has passed, not marked done']],
    [[own], ['added by the student, no date, not marked done']],
    [['Upcoming, still to do (graded or extra credit), soonest first (1)'], ['added by the student, not marked done yet']],
  ]);
  for (const line of [...got.overview.split('\n'), ...got.klass.split('\n')].filter((l) => /added by hand/.test(l))) assert.doesNotMatch(line, /overdue|accepts|submitted/i);
  // Canvas's own work is where it was.
  assert.deepEqual([got.holding('Late essay'), got.status('Late essay')], [['Overdue: not submitted, and not closed in Canvas (2)'], ['OVERDUE: not submitted, Canvas still accepts it']]);
  assert.deepEqual([got.holding('Reflection'), got.status('Reflection')], [['Not submitted and no due date in Canvas (1)'], ['not submitted, no due date in Canvas']]);

  // Marked done: only of Canvas's work is it said that Canvas still shows it as not submitted.
  for (const id of [idOf('Read chapter 4'), 3]) await api.state.mark(id, true);
  got = read();
  assert.deepEqual([got.holding('Read chapter 4'), got.status('Read chapter 4')], [['Marked done by the student (2)'], ['marked done by the student']]);
  assert.deepEqual([got.holding('Quiz corrections'), got.status('Quiz corrections')], [['Marked done by the student (2)'], ['marked done by the student (Canvas still shows it as not submitted)']]);
});

test('ask easel: without own items of that kind there is no list for them', async () => {
  const { read } = await withOwn([{ name: 'Study group', due: day(4) }]);
  assert.doesNotMatch(read().overview, /Added by the student and not marked done/);
});

test('the prompt of an own item says it is the student’s own, and asks for nothing from Canvas', async () => {
  const { api, idOf } = await withOwn([{ name: 'Read chapter 4', due: day(-3), note: 'pages 1 to 20' }, { name: 'Buy goggles' }]);
  const prompt = async (name) => (await api.request(`/api/assignments/${idOf(name)}/prompt`)).body;
  const dated = await prompt('Read chapter 4');
  assert.deepEqual(dated.warnings.filter((w) => !/syllabus/.test(w)), ['You added this item, so Canvas has no instructions or files for it. Add them yourself.']);
  const brief = dated.prompt.slice(dated.prompt.indexOf('\n# Read chapter 4'), dated.prompt.indexOf('# Materials checklist'));
  assert.match(brief, /\nClass in Canvas: https:\/\/canvas\.example\.edu\/courses\/10\nDue: 11\/2[789]\/2026[^\n]*\nStudent note: pages 1 to 20\n/);
  assert.match(brief, /\(I added this item myself\. It is not in Canvas, so it has no instructions or rubric there\.\)/);
  assert.doesNotMatch(brief, /Not specified|Unavailable|Points: 0|rubric returned|source checked|Instructor/i);
  assert.match((await prompt('Buy goggles')).prompt, /\nDue: No date\n/);
  // An assignment of Canvas keeps all of it.
  const canvas = (await api.request('/api/assignments/1/prompt')).body;
  assert.match(canvas.prompt, /\nCanvas: [\s\S]*\nAssignment source checked: [\s\S]*\nPoints: 10\n[\s\S]*## Instructor instructions[\s\S]*## Complete rubric returned by Canvas/);
  assert.ok(canvas.warnings.some((w) => /haven’t been collected yet/.test(w)));
});
