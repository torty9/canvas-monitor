// The assignment sheet once its assignment is gone from Canvas.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dashboardPage, course, iso, DAY } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const lab = { id: 11, name: 'Lab 9 report', due_at: iso(NOW + 2 * DAY), points_possible: 50, description: 'Write up the lab.' };
const essay = { id: 12, name: 'Essay 2', due_at: iso(NOW + 5 * DAY), description: 'Two pages.' };
const canvas = (as) => ({ snapshot: [course(1, 'BIO 101', as)], announcements: [], events: [], warnings: [] });

test('under the summary of an assignment that is gone from Canvas nothing sends the student to Canvas', async () => {
  const page = dashboardPage({ now: NOW });
  await page.setCanvas('https://school.instructure.com');
  await page.accept(canvas([lab, essay]));
  await page.storage.kept.set('ai', { on: true });
  let answer = null; // held back until the test lets it go
  page.worker = async (m) => (m.type === 'ai-status' ? { on: true, connected: true, provider: 'claude' }
    : m.type === 'api' && /summary$/.test(m.path) ? new Promise((resolve) => { answer = () => resolve({ status: 200, body: { summary: 'A lab report.', steps: ['Write it'] } }); }) : { ok: true, error: null });
  assert.deepEqual(page.start(), []);
  await page.settle();
  const refresh = async (as) => { await page.accept(canvas(as)); await page.changed(['easel.raw']); await page.settle(); };
  // What can be read: an element that is hidden says nothing.
  const words = (n) => (n.nodeType === 3 ? n.textContent : n.hidden ? '' : n.childNodes.map(words).join(''));
  const note = () => words(page.sheet().querySelector('.ai-note'));
  const open = async () => { page.find(page.$('app'), '.row .link', 'Lab 9 report').click(); await page.settle(); };
  await open();
  answer(); await page.settle();
  assert.equal(note(), 'Summary written by AI from the Canvas instructions. It may contain mistakes. Open Canvas for the full wording.');
  await refresh([essay]);
  assert.equal(note(), 'Summary written by AI from the Canvas instructions. It may contain mistakes.');
  await refresh([lab, essay]);
  assert.match(note(), / Open Canvas for the full wording\.$/, 'back in Canvas');
  // The same when it left while the summary was still being written.
  page.sheet().close();
  answer = null;
  await open();
  await refresh([essay]);
  answer(); await page.settle();
  assert.equal(note(), 'Summary written by AI from the Canvas instructions. It may contain mistakes.');
});
