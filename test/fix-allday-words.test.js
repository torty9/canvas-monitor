// Beside something that lasts a whole day the dashboard says which day, not how many hours
// are left to the midnight it starts at.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { opened, term, iso, DAY, HOUR } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 13, 0).getTime();
const midnight = (days) => iso(new Date(2026, 11, 3 + days).getTime());

test('an all-day item is counted in days: today, tomorrow, in 3 days', async () => {
  const page = await opened(term(NOW), { now: NOW });
  const words = (item) => page.run(`dueWords(${JSON.stringify(item)}, ${NOW})`);
  assert.equal(words({ allDay: true, due: midnight(0) }), 'today');
  assert.equal(words({ allDay: true, due: midnight(1) }), 'tomorrow');
  assert.equal(words({ allDay: true, due: midnight(3) }), 'in 3 days');
  assert.equal(words({ allDay: true, due: midnight(-2) }), '2 days ago');
  // Anything with a time keeps its hours.
  assert.equal(words({ due: iso(NOW + 11 * HOUR) }), 'in 11 hours');
  assert.equal(words({ due: iso(NOW + 3 * DAY) }), 'in 3 days');
});
