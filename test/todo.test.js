// The To Do lists, the Canvas address a student types, and what is kept between syncs
// (extension-only/lib/todo.js and raw.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { todoView } = require('../extension-only/lib/todo');
const { canvasFromInput, acceptSnapshot } = require('../extension-only/lib/raw');

const base = 'https://canvas.example.edu';

// Noon by the clock of whoever runs this: the lists go by local days, so the test does too.
const NOW = new Date(2026, 11, 1, 12, 0).getTime();
const at = (hours) => new Date(NOW + hours * 3600e3).toISOString();
const item = (id, extra = {}) => ({ id, courseId: 10, name: `Item ${id}`, kind: 'graded', status: 'todo', points: 10, due: null, ...extra });

test('to do: every item lands on the list the dashboard would put it on', () => {
  const data = {
    items: [
      item(1, { name: 'Due tomorrow', due: at(20) }),
      item(2, { name: 'Late, still open', due: at(-30) }),
      item(3, { name: 'Late, closed', due: at(-30), locked: true, lockAt: at(-5) }),
      item(4, { name: 'Late, on paper', due: at(-30), inPerson: true }),
      item(5, { name: 'Never dated', kind: 'extra' }),
      item(6, { name: 'Never dated column', inPerson: true }),
      item(7, { name: 'Optional reading', kind: 'ungraded', why: 'Worth 0 points', due: at(40) }),
      item(8, { name: 'Handed in already', status: 'submitted', due: at(21) }),
      item(9, { name: 'Graded last week', status: 'graded', due: at(-200) }),
      item(10, { name: 'Late, marked by hand', due: at(-10) }),
      item(11, { name: 'Lab 4 due', due: at(60), points: 0, reminderFor: 'Lab 4' }),
      item(12, { name: 'Due in three days', due: at(72) }),
    ],
    events: [
      { id: 1, courseId: 10, title: 'Midterm exam', start: at(22), key: true, url: `${base}/calendar` },
      { id: 2, courseId: 10, title: 'Office hours', start: at(23), key: false, url: `${base}/calendar` },
      { id: 3, courseId: 10, title: 'Old exam', start: at(-100), key: true, url: `${base}/calendar` },
    ],
  };
  const view = todoView(data, { now: NOW, manualDone: [10] });
  const names = (list) => list.map((i) => i.name);
  assert.deepEqual(names(view.overdue), ['Late, still open']);
  assert.deepEqual(names(view.marked), ['Late, marked by hand']);
  assert.deepEqual(names(view.nodate), ['Never dated']);
  assert.deepEqual(view.days.map((d) => names(d.items)), [['Due tomorrow', 'Handed in already', 'Midterm exam'], ['Due in three days']]);
  assert.deepEqual(view.hidden.map((x) => [x.item.name, x.reason]), [
    ['Never dated column', 'Gradebook column with no date and nothing to submit online'],
    ['Office hours', 'Calendar event, not an assignment'],
    ['Optional reading', 'Worth 0 points'],
    ['Lab 4 due', 'Date placeholder; the date is shown on “Lab 4”'],
  ]);
  // Counted: what is still left to do. Not the exam on the calendar, not what is handed in.
  assert.deepEqual(view.counts, { overdue: 1, todo: 2, dueToday: 0, dueWeek: 2, extraCredit: 1 });
  // Days are local midnights, in order.
  assert.ok(view.days[0].day < view.days[1].day && new Date(view.days[0].day).getHours() === 0);
  // Nothing is marked by hand unless told so.
  assert.deepEqual(names(todoView(data, { now: NOW }).overdue), ['Late, still open', 'Late, marked by hand']);
});

// These rules are the ones the page runs: dashboard.html loads this file and dashboard.js has no copy of its own.
test('to do: the dashboard page draws from these rules, not from a copy', () => {
  const page = (file) => fs.readFileSync(path.join(__dirname, '..', 'extension-only', 'pages', file), 'utf8');
  assert.match(page('dashboard.html'), /<script src="\.\.\/lib\/todo\.js"><\/script>/);
  assert.match(page('dashboard.js'), /\btodoView\(/);
  assert.doesNotMatch(page('dashboard.js'), /function bucket\(|reminderFor \?|Calendar event, not an assignment/);
});

test('to do: something for a whole day stays until that day is over', () => {
  // Nine in the morning, by the clock of whoever runs this.
  const now = new Date(2026, 11, 10, 9, 0).getTime();
  const midnight = (days) => new Date(2026, 11, 10 + days).toISOString();
  const data = {
    items: [
      // A deadline found elsewhere as "December 10", with no hour.
      item(1, { name: 'Essay', due: midnight(0), allDay: true }),
      item(2, { name: 'Lab, due at eight', due: new Date(2026, 11, 10, 8, 0).toISOString() }),
    ],
    events: [
      { id: 1, courseId: 10, title: 'Exam 2', start: midnight(0), allDay: true, key: true, url: `${base}/calendar` },
      { id: 2, courseId: 10, title: 'Final exam', start: midnight(1), allDay: true, key: true, url: `${base}/calendar` },
      { id: 3, courseId: 10, title: 'Exam 1', start: midnight(-1), allDay: true, key: true, url: `${base}/calendar` },
      { id: 4, courseId: 10, title: 'Review session at eight', start: new Date(2026, 11, 10, 8, 0).toISOString(), allDay: false, key: true, url: `${base}/calendar` },
    ],
  };
  const names = (list) => list.map((i) => i.name);
  const morning = todoView(data, { now });
  assert.deepEqual(morning.days.map((d) => names(d.items)), [['Essay', 'Exam 2'], ['Final exam']]);
  assert.equal(morning.days[0].day, new Date(2026, 11, 10).getTime(), 'listed under its own day');
  assert.deepEqual(names(morning.overdue), ['Lab, due at eight']);
  assert.deepEqual([morning.counts.dueToday, morning.counts.overdue], [1, 1]);
  // Still there in the last minute of the day, and gone with the day.
  assert.deepEqual(names(todoView(data, { now: new Date(2026, 11, 10, 23, 59).getTime() }).days[0].items), ['Essay', 'Exam 2']);
  const next = todoView(data, { now: new Date(2026, 11, 11, 0, 0, 1).getTime() });
  assert.deepEqual(next.days.map((d) => names(d.items)), [['Final exam']]);
  assert.deepEqual(names(next.overdue), ['Essay', 'Lab, due at eight']);
});

test('to do: locked is not closed, and extra credit that went by is not overdue', () => {
  const data = {
    items: [
      // Canvas also says "locked" for a module that asks for something else first, and for an opening date still ahead.
      item(1, { name: 'Final project, behind a module', locked: true }),
      item(2, { name: 'Portfolio, opens next week', locked: true, unlockAt: at(170) }),
      item(3, { name: 'Lab 7, late, behind a module', due: at(-30), locked: true }),
      item(4, { name: 'Lab 8, late, closes tomorrow', due: at(-30), locked: true, lockAt: at(20) }),
      item(5, { name: 'Lab 6, late and closed', due: at(-30), locked: true, lockAt: at(-2) }),
      item(6, { name: 'Undated and closed', locked: true, lockAt: at(-2) }),
      item(7, { name: 'Practice set, behind a module', kind: 'ungraded', why: 'Worth 0 points', locked: true }),
      item(8, { name: 'Museum visit', kind: 'extra', due: at(-30) }),
      item(9, { name: 'Museum visit, marked by hand', kind: 'extra', due: at(-30) }),
      item(10, { name: 'Bonus quiz, ahead', kind: 'extra', due: at(30) }),
      item(11, { name: 'Bonus quiz, closed', kind: 'extra', due: at(-30), locked: true, lockAt: at(-2) }),
    ],
    events: [],
  };
  const view = todoView(data, { now: NOW, manualDone: [9] });
  const names = (list) => list.map((i) => i.name);
  assert.deepEqual(names(view.nodate), ['Final project, behind a module', 'Portfolio, opens next week']);
  assert.deepEqual(names(view.overdue), ['Lab 7, late, behind a module', 'Lab 8, late, closes tomorrow']);
  assert.deepEqual(names(view.marked), ['Museum visit, marked by hand']);
  assert.deepEqual(view.days.map((d) => names(d.items)), [['Bonus quiz, ahead']]);
  assert.deepEqual(view.hidden.map((x) => [x.item.name, x.reason]), [
    ['Practice set, behind a module', 'Worth 0 points'],
    ['Museum visit', 'Extra credit, and its date has passed'],
  ]);
  // The red number counts late work only.
  assert.deepEqual(view.counts, { overdue: 2, todo: 1, dueToday: 0, dueWeek: 1, extraCredit: 1 });
  // What is closed for good is on no list.
  const listed = new Set([...view.overdue, ...view.nodate, ...view.marked, ...view.upcoming, ...view.hidden.map((x) => x.item)].map((i) => i.name));
  for (const gone of ['Lab 6, late and closed', 'Undated and closed', 'Bonus quiz, closed']) assert.ok(!listed.has(gone), gone);
});

test('a Canvas address is reduced to its https origin, or refused', () => {
  assert.equal(canvasFromInput('westfield.instructure.com/courses/123?x=1'), 'https://westfield.instructure.com');
  assert.equal(canvasFromInput('  https://canvas.school.edu/ '), 'https://canvas.school.edu');
  for (const bad of ['', null, 'http://canvas.school.edu', 'localhost', 'javascript:alert(1)', 'file:///etc/passwd', 'not an address']) {
    assert.equal(canvasFromInput(bad), null, String(bad));
  }
});

test('what is kept between syncs: bounded, and a class Canvas would not open keeps its last data', () => {
  const entry = (id, as = []) => ({ c: { id, name: `Class ${id}` }, groups: [], as });
  const first = acceptSnapshot(null, base, { snapshot: [entry(1, [{ id: 5 }]), entry(2)], announcements: [{ id: 1 }], events: [{ id: 2 }], warnings: [], failed: [] }, 'T1');
  assert.deepEqual(first, { canvas: base, fetchedAt: 'T1', snapshot: [entry(1, [{ id: 5 }]), entry(2)], announcements: [{ id: 1 }], events: [{ id: 2 }], warnings: [] });

  const second = acceptSnapshot(first, base, { snapshot: [entry(2), { broken: true }, null], failed: [1, 99], warnings: ['Class 1: Canvas answered 500', 'x'.repeat(999)] }, 'T2');
  assert.deepEqual(second.snapshot.map((x) => x.c.id), [2, 1]);
  assert.deepEqual(second.snapshot[1].as, [{ id: 5 }]);
  assert.equal(second.fetchedAt, 'T2');
  // An older collector that sends no announcements keeps the last ones.
  assert.deepEqual(second.announcements, [{ id: 1 }]);
  assert.equal(second.warnings[1].length, 300);

  // A different school: nothing is carried over.
  const moved = acceptSnapshot(first, 'https://other.instructure.com', { snapshot: [entry(2)], failed: [1] }, 'T3');
  assert.deepEqual(moved.snapshot.map((x) => x.c.id), [2]);
  assert.deepEqual(moved.announcements, []);
  assert.throws(() => acceptSnapshot(first, base, { error: 'signed_out' }, 'T4'), /bad snapshot/);
});
