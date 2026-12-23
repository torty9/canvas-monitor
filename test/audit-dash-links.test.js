// Two small things every row has: a link to Canvas, clicked with a key held down, and the time in words.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { opened, course, iso, DAY } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const MIN = 60e3;
const hw = (id, days, extra = {}) => ({ id, name: 'Homework ' + id, due_at: iso(NOW + days * DAY), ...extra });
const only = (snapshot, extra = {}) => ({ snapshot, announcements: [], events: [], warnings: [], ...extra });

test('a link to Canvas does with a key held down what every link does', async () => {
  const page = await opened(only([course(1, 'BIO 110C', [hw(11, 2)])]), { now: NOW });
  const tabs = [];
  page.context.chrome.tabs.create = async (tab) => { tabs.push(JSON.parse(JSON.stringify(tab))); return { id: 1 }; };
  const a = page.run(`h('a', { href: 'https://school.instructure.com/courses/1' }, 'Open')`);
  const click = (keys) => { tabs.length = 0; const e = a.fire('click', keys); return [e.defaultPrevented, tabs.map((t) => t.active)]; };
  assert.deepEqual(click({}), [true, [true]]);
  assert.deepEqual(click({ metaKey: true }), [true, [false]]);
  assert.deepEqual(click({ ctrlKey: true }), [true, [false]]);
  assert.deepEqual(click({ metaKey: true, shiftKey: true }), [true, [true]]);
  // Chrome's own: a new window, a download, the middle button.
  assert.deepEqual(click({ shiftKey: true }), [false, []]);
  assert.deepEqual(click({ altKey: true }), [false, []]);
  assert.deepEqual(click({ button: 1 }), [false, []]);
});

test('minutes that round up to sixty are an hour', async () => {
  const page = await opened(only([course(1, 'BIO 110C', [hw(11, 2)])]), { now: NOW });
  const words = (min) => page.run(`relative(${NOW + min * MIN}, ${NOW})`);
  assert.deepEqual([59.4, 59.6, 60, 0.2, -59.6, -1].map(words), ['in 59 min', 'in 1 hour', 'in 1 hour', 'in 1 min', '1 hour ago', '1 min ago']);
});
