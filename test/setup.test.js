// The parts of "npm run setup" that need no keyboard, and the usage log's arithmetic.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { canvasAddress, looksLikeCanvas, withCanvas, canvasIn } = require('../lib/setup');
const { Usage } = require('../lib/usage');

test('a Canvas address is read however it was typed or pasted', () => {
  assert.equal(canvasAddress('utexas.instructure.com'), 'https://utexas.instructure.com');
  assert.equal(canvasAddress('  https://canvas.school.edu/courses/123?x=1  '), 'https://canvas.school.edu');
  assert.equal(canvasAddress('HTTPS://School.Instructure.com/'), 'https://school.instructure.com');
  for (const bad of ['', '   ', 'http://school.instructure.com', 'localhost', 'javascript:alert(1)', 'not a url']) {
    assert.equal(canvasAddress(bad), null, bad);
  }
});

test('Canvas is recognised by how it answers without a login', async () => {
  const answer = (status, type) => async (url) => {
    assert.equal(url, 'https://canvas.school.edu/api/v1/users/self');
    return new Response('{}', { status, headers: { 'content-type': type } });
  };
  assert.equal(await looksLikeCanvas('https://canvas.school.edu', answer(401, 'application/json; charset=utf-8')), true);
  assert.equal(await looksLikeCanvas('https://canvas.school.edu', answer(404, 'text/html')), false);
  assert.equal(await looksLikeCanvas('https://canvas.school.edu', answer(200, 'application/json')), false);
  assert.equal(await looksLikeCanvas('https://canvas.school.edu', async () => { throw new Error('offline'); }), null);
});

test('.env gets the address and keeps everything else', () => {
  assert.equal(withCanvas('', 'https://a.instructure.com'), 'CANVAS_BASE_URL=https://a.instructure.com\n');
  const before = '# note\nCANVAS_BASE_URL=https://old.instructure.com\n\nCHAT_MODEL=opus\n# CLAUDE_BIN=/x\n';
  const after = withCanvas(before, 'https://canvas.school.edu');
  assert.equal(after, '# note\nCANVAS_BASE_URL=https://canvas.school.edu\n\nCHAT_MODEL=opus\n# CLAUDE_BIN=/x\n');
  assert.equal(canvasIn(after), 'https://canvas.school.edu');
  assert.equal(withCanvas('PORT=5000', 'https://a.instructure.com'), 'CANVAS_BASE_URL=https://a.instructure.com\nPORT=5000\n');
  assert.equal(canvasIn('# CANVAS_BASE_URL=https://x.instructure.com\n'), null);
});

test('the usage log adds up runs by day, week and feature', () => {
  let saved = null;
  const now = new Date(2026, 11, 1, 15, 0).getTime();
  const at = (hoursAgo) => new Date(now - hoursAgo * 3600e3).toISOString();
  const old = [
    { at: at(24 * 30), kind: 'grades', model: 'claude-sonnet-5', input: 10, cacheWrite: 16000, cacheRead: 0, output: 3500, cost: 0.11, ms: 30000 },
    { at: at(24 * 3), kind: 'chat', model: 'claude-opus-5', input: 4, cacheWrite: 24000, cacheRead: 14000, output: 2700, cost: 0.32, ms: 34000 },
    { at: at(2), kind: 'chat', model: 'claude-sonnet-5', input: 2, cacheWrite: 7400, cacheRead: 0, output: 500, cost: 0.04, ms: 6000 },
  ];
  const usage = new Usage({ file: 'usage.json', load: () => old, save: (file, value) => (saved = value) });
  const report = usage.report(now);
  assert.deepEqual([report.today.runs, report.week.runs, report.all.runs], [1, 2, 3]);
  assert.deepEqual(report.week.kinds.chat.models, ['claude-opus-5', 'claude-sonnet-5']);
  assert.equal(report.week.input, 4 + 24000 + 14000 + 2 + 7400);
  assert.equal(report.all.cost.toFixed(2), '0.47');
  assert.equal(report.since, old[0].at);

  usage.record('announcements', { model: 'claude-sonnet-5', input: 5000, cacheWrite: 0, cacheRead: 0, output: 700, cost: 0.03, ms: 8000, turns: 1 });
  usage.record('chat', null); // a run that never got as far as reporting anything
  assert.equal(saved.length, 4);
  assert.equal(saved[3].kind, 'announcements');
  assert.match(usage.text(Date.now()), /Announcement summaries\s+1 runs/);
  assert.match(new Usage({ file: 'x', load: () => null, save() {} }).text(), /Nothing yet/);
});
