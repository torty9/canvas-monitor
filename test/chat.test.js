// Ask Easel on Claude (lib/chat.js, the helper's): the check for impossible dates.
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('chat: a weekday that does not belong to its date is caught, right dates are left alone', () => {
  const { dateSlips } = require('../lib/chat');
  const now = new Date(2026, 11, 1, 17, 0); // Tuesday, December 1, 2026
  assert.deepEqual(dateSlips('first post due **tomorrow, Wed Dec 3, 11:59 PM**', now),
    ['“Wed Dec 3”: Dec 3, 2026 is a Thursday', '“tomorrow, Wed Dec 3”: Dec 3 is not tomorrow']);
  assert.deepEqual(dateSlips('due tomorrow (Dec 3)', now), ['“tomorrow (Dec 3”: Dec 3 is not tomorrow']);
  assert.deepEqual(dateSlips([
    '- Post due **Wed, Dec 2, 11:59 PM** (tomorrow)', '- Thu, Dec 3, 11:00 AM: exam', '- Due tomorrow', '- Thu Dec 10 by 11:59 PM',
    'Next term starts Mon, Jan 4. Scored 3 of 12 on Dec 3. Today, Tue Dec 1.', 'Saturday, December 5 at 11:59 PM',
  ].join('\n'), now), []);
});
