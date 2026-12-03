// The To Do lists, the Canvas address a student types, and what is kept between syncs
// (extension-only/lib/todo.js and raw.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { todoView } = require('../extension-only/lib/todo');
const { canvasFromInput, acceptSnapshot } = require('../extension-only/lib/raw');

const base = 'https://canvas.example.edu';

const NOW = Date.parse('2026-12-01T18:00:00Z');
const at = (hours) => new Date(NOW + hours * 3600e3).toISOString();
const item = (id, extra = {}) => ({ id, courseId: 10, name: `Item ${id}`, kind: 'graded', status: 'todo', points: 10, due: null, ...extra });

test('to do: every item lands on the list the dashboard would put it on', () => {
  const data = {
    items: [
      item(1, { name: 'Due tomorrow', due: at(20) }),
      item(2, { name: 'Late, still open', due: at(-30) }),
      item(3, { name: 'Late, closed', due: at(-30), locked: true }),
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

test('a Canvas address is reduced to its https origin, or refused', () => {
  assert.equal(canvasFromInput('utexas.instructure.com/courses/123?x=1'), 'https://utexas.instructure.com');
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
