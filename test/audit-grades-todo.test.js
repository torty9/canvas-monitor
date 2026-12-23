// Ask Easel says what the To Do tab shows: every assignment is on the list of overview.md (lib/chat-context.js) that belongs
// to the one To Do has it on (lib/todo.js), or on none when To Do does not show it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EaselApi } = require('../extension-only/lib/api');
const { memoryStorage } = require('./support/memory');
const { todoView } = require('../extension-only/lib/todo');

const CANVAS = 'https://canvas.example.edu';
const NOW = Date.parse('2026-12-01T15:00:00Z');
const day = (n) => new Date(NOW + n * 864e5).toISOString();
const work = (name, due, more = {}) => ({ name, due_at: due, points_possible: 10, submission_types: ['online_upload'], submission: {}, ...more });
const paper = { submission_types: ['on_paper'] };
const locked = { locked_for_user: true };

const WORK = [work('Lab report', day(2)), work('Late essay', day(-2)), work('Late essay, open for two more days', day(-2), { lock_at: day(2) }), work('Late essay, closed', day(-2), { lock_at: day(-1), ...locked }),
  work('Late, behind a module', day(-2), locked), work('Late, opens tomorrow', day(-2), { ...locked, unlock_at: day(1) }), work('Late, behind a module, closes later', day(-2), { ...locked, lock_at: day(3) }),
  work('Presentation', day(-2), paper), work('Extra credit: walk', day(-2)), work('Extra credit: talk', day(2)), work('Practice, not graded', day(-2), { grading_type: 'not_graded' }),
  work('Reflection', null), work('Reflection behind a module', null, locked), work('Reflection, opens later', null, { ...locked, unlock_at: day(3) }), work('Reflection, closed', null, { ...locked, lock_at: day(-1) }), work('Participation', null, paper),
  work('Sent back', day(-2), { submission: { score: 4, workflow_state: 'graded', submitted_at: day(-3), redo_request: true } }), work('Handed in', day(-2), { submission: { submitted_at: day(-3), workflow_state: 'submitted' } }),
  work('Marked, late', day(-2)), work('Marked, closed', day(-2), { lock_at: day(-1), ...locked }), work('Marked, on paper', day(-2), paper), work('Closes in an hour', day(-1), { lock_at: day(1 / 24) }),
].map((a, n) => ({ id: n + 1, ...a }));

async function easel(events = []) {
  const clock = { now: NOW };
  const api = new EaselApi(memoryStorage(), { now: () => clock.now });
  await api.request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await api.state.accept({ canvas: CANVAS, announcements: [], events, warnings: [], failed: [], snapshot: [{ c: { id: 10, name: 'Biology', course_code: 'BIO 101' }, groups: [], as: WORK }] });
  for (const a of WORK.filter((x) => x.name.startsWith('Marked'))) await api.state.mark(a.id, true);
  await api.refresh();
  const TITLES = { overdue: 'Overdue', upcoming: 'Upcoming', nodate: 'Not submitted and no due date', marked: 'Marked done' };
  return { clock, read() {
    const { files, overview } = api.chatExport();
    const parts = overview.split('\n## ').slice(1);
    const list = (title) => [...(parts.find((p) => p.startsWith(title)) || '').matchAll(/^- \[BIO 101\] (.*?) \|/gm)].map((m) => m[1]).sort();
    const view = todoView(api.state.data, { now: clock.now, manualDone: Object.keys(api.state.manualDone).map(Number) });
    return { events: list('Exam-like'), ai: Object.fromEntries(Object.entries(TITLES).map(([k, title]) => [k, list(title)])), todo: Object.fromEntries(Object.keys(TITLES).map((k) => [k, view[k].filter((i) => i.kind !== 'event').map((i) => i.name).sort()])),
      calendar: view.upcoming.filter((i) => i.kind === 'event').map((i) => i.name).sort(),
      status: (name) => files.get('courses/BIO-101.md').split('\n').find((l) => l.startsWith(`- ${name} |`)).match(/status: ([^|]*) \|/)[1] };
  } };
}

test('ask easel: every assignment is on the list To Do has it on', async () => {
  const { read } = await easel();
  const { ai, todo, status } = read();
  assert.deepEqual(ai, todo);
  assert.deepEqual(todo.overdue, ['Closes in an hour', 'Late essay', 'Late essay, open for two more days', 'Late, behind a module', 'Late, behind a module, closes later', 'Late, opens tomorrow', 'Sent back']);
  assert.deepEqual(todo.nodate, ['Reflection', 'Reflection behind a module', 'Reflection, opens later']);
  assert.deepEqual(todo.marked, ['Marked, late']);
  // What is locked is not said to be accepted, and what To Do does not list is not called overdue.
  assert.equal(status('Late essay'), 'OVERDUE: not submitted, Canvas still accepts it');
  assert.equal(status('Late, behind a module'), 'OVERDUE: not submitted, not closed, but locked in Canvas right now');
  for (const name of ['Extra credit: walk', 'Practice, not graded']) assert.equal(status(name), 'past its date, not submitted, not closed in Canvas, and not counted as overdue');
  for (const name of ['Late essay, closed', 'Presentation']) assert.equal(status(name), 'past its date, not submitted, and closed or nothing to submit online');
  assert.equal(status('Reflection behind a module'), 'not submitted, no due date in Canvas');
  assert.equal(status('Reflection, closed'), 'no due date, closed');
});

test('ask easel: work that closes after the last look at Canvas is off the list, as on To Do', async () => {
  const { clock, read } = await easel();
  assert.ok(read().ai.overdue.includes('Closes in an hour'));
  clock.now += 2 * 36e5;
  const { ai, todo, status } = read();
  assert.deepEqual(ai, todo);
  assert.ok(!ai.overdue.includes('Closes in an hour'));
  assert.equal(status('Closes in an hour'), 'past its date, not submitted, and closed or nothing to submit online');
});

test('ask easel: an exam in the calendar for the whole of today is there until midnight', async () => {
  const today = new Date(NOW);
  const date = [today.getFullYear(), today.getMonth() + 1, today.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const event = (id, title, more) => ({ id, context_code: 'course_10', title, all_day: false, ...more });
  const { clock, read } = await easel([
    event(1, 'Final exam', { all_day: true, all_day_date: date, start_at: new Date(today.getFullYear(), today.getMonth(), today.getDate()).toISOString() }),
    // The school is hours to the east: its midnight is on the day before here.
    event(2, 'Midterm exam', { all_day: true, all_day_date: date, start_at: new Date(new Date(today.getFullYear(), today.getMonth(), today.getDate()) - 5 * 36e5).toISOString() }),
    event(3, 'Exam at noon yesterday', { start_at: day(-1) }), event(4, 'Exam in two days', { start_at: day(2) })]);
  const all = ['Exam in two days', 'Final exam', 'Midterm exam'];
  assert.deepEqual([read().events, read().calendar], [all, all]);
  clock.now = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 0, 1).getTime();
  assert.deepEqual([read().events, read().calendar], [['Exam in two days'], ['Exam in two days']]);
});
