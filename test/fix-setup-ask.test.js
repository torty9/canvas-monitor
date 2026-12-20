// Ask Easel when Chrome does not let Easel talk to its helper for Claude (the permission is asked
// of the student who sets up Claude, and Chrome may ask again after an update): the panel says
// so in one sentence, with a button that has Chrome ask. On the real page scripts.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dashboardPage, course, iso, DAY } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const SHUT = { on: true, connected: false, provider: 'claude', claudeCode: { installed: false, claude: false, allowed: false } };
const WORKING = { on: true, connected: true, provider: 'claude', claudeCode: { installed: true, claude: true, signedIn: true } };

async function dashboard(status) {
  const page = dashboardPage({ now: NOW });
  await page.setCanvas('https://school.instructure.com');
  await page.accept({ snapshot: [course(1, 'BIO 110C', [{ id: 11, name: 'Homework 11', due_at: iso(NOW + 2 * DAY) }], { score: 85 })], announcements: [], events: [], warnings: [] });
  await page.storage.kept.set('ai', { on: true });
  page.status = status;
  page.worker = async (m) => (m.type === 'sync' ? { ok: true, error: null } : m.type === 'ai-status' ? page.status : { ok: false });
  assert.deepEqual(page.start(), []);
  await page.settle();
  page.$('ask').click();
  await page.settle();
  page.panel = () => page.doc.querySelector('.chat');
  page.log = () => page.text(page.panel().querySelector('.chat-log'));
  return page;
}

test('fix-setup: Ask Easel says that Chrome has to allow Claude again, and its button asks Chrome', async () => {
  const page = await dashboard(SHUT);
  assert.equal(page.log(), 'Easel can’t reach Claude Code.AI is on, but Easel isn’t allowed to reach Claude Code on this computer. Click Allow, then choose Allow when Chrome asks.Allow');
  // Not said as Claude not responding, or as something to set up again.
  assert.doesNotMatch(page.text(page.panel()), /not answering|isn’t answering|not responding|isn’t responding|setting up again|set up again|Check AI in Settings|is off|not installed/);
  assert.equal(page.panel().querySelector('form').hidden, true);
  const allow = () => page.find(page.panel(), 'button', 'Allow');
  assert.equal(allow().getAttribute('type'), 'button');

  // The student says no to Chrome: the sentence and the button stay.
  page.allow = false;
  allow().click();
  await page.settle();
  assert.deepEqual(page.asked, ['nativeMessaging']);
  assert.match(page.log(), /^Easel can’t reach Claude Code\./);

  // And then yes: the background script is asked again, and the question field is back.
  page.allow = true;
  page.status = WORKING;
  const before = page.sent.filter((m) => m.type === 'ai-status').length;
  allow().click();
  await page.settle();
  assert.deepEqual(page.asked, ['nativeMessaging', 'nativeMessaging']);
  assert.equal(page.sent.filter((m) => m.type === 'ai-status').length, before + 1);
  assert.equal(page.panel().querySelector('form').hidden, false);
  assert.doesNotMatch(page.log(), /Chrome needs your permission/);
});

test('fix-setup: any other reason Claude cannot be reached is said as before', async () => {
  const page = await dashboard({ on: true, connected: false, provider: 'claude', claudeCode: { installed: false, claude: false } });
  assert.match(page.log(), /^Ask Easel can’t reach Claude right now\.AI is on, but Claude may need to be signed in or set up again\.Check AI in Settings$/);
  assert.equal(page.find(page.panel(), 'button', 'Allow'), null);
  assert.deepEqual(page.asked, []);
});
