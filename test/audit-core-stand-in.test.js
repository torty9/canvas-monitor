// The tests' stand-in for Canvas (test/support/fake-canvas.js) must not let a test wait for ever: a
// request whose time was up before the stand-in looked at it once did, on a machine that was busy.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BASE, fakeCanvas } = require('./support/fake-canvas');

test('a request whose time is up before it is sent ends at once, as with fetch', async () => {
  const canvas = fakeCanvas([[/./, () => ({ hang: true })]]);
  let timer;
  try {
    const late = new Promise((resolve) => { timer = setTimeout(resolve, 2000, 'still waiting'); });
    assert.equal(await Promise.race([fetch(`${BASE}/x`, { signal: AbortSignal.abort(new Error('time is up')) }).catch((err) => err.message), late]), 'time is up');
  } finally {
    clearTimeout(timer);
    canvas.restore();
  }
});
