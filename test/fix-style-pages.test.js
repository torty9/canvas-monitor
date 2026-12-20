// Small things on the pages: what the export says it holds, why announcement summaries did not
// come, and what the assignment sheet says aloud.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { opened, term, plain } = require('./support/dashboard-page');
const { memoryStorage } = require('../extension-only/lib/storage');
const { EaselState } = require('../extension-only/lib/state');
const { exportData } = require('../extension-only/lib/your-data');
const { unzip } = require('../extension-only/lib/unzip');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const show = async (page, tab) => { page.$('tab-' + tab).click(); await page.settle(); };

test('"Export" says the number of files that are in the ZIP, README.txt included', async () => {
  const storage = memoryStorage();
  const empty = await exportData(storage);
  assert.equal(empty.count, unzip(empty.bytes).size);
  const state = await new EaselState(storage).load();
  await state.setCanvas('https://canvas.example.edu');
  await state.accept({ snapshot: [{ c: { id: 10, name: 'Intro Biology', course_code: 'BIO 101' }, groups: [], as: [{ id: 100, name: 'Lab report', points_possible: 50 }] }] });
  const full = await exportData(storage);
  const names = [...unzip(full.bytes).keys()];
  assert.ok(names.includes('README.txt'));
  assert.equal(full.count, names.length);
});

// A dashboard with AI on, whose background script answers the AI's questions as the test says.
async function withAi(answer) {
  const asked = [];
  const page = await opened(term(NOW), {
    now: NOW,
    before: async (p) => {
      await p.storage.kept.set('ai', { on: true });
      p.localStorage.setItem('cm.view', JSON.stringify('updates'));
      p.worker = async (m) => {
        if (m.type === 'sync') return { ok: true, error: null };
        if (m.type === 'ai-status') return { on: true, connected: true, provider: 'claude' };
        if (m.type === 'api') { asked.push(plain(m)); return answer(m); }
        return { ok: false };
      };
    },
  });
  await page.settle(60);
  return { page, asked };
}
const notes = (page) => page.$('app').querySelectorAll('.ai-note').map((n) => page.text(n));

test('Updates: a failure to write announcement summaries is said once, quietly, under the list, with a way to try again', async () => {
  let answer = { status: 200, body: { summaries: {}, error: 'Claude is overloaded right now. Wait a minute, then try again.' } };
  const { page, asked } = await withAi(() => answer);
  assert.equal(asked.filter((m) => m.path === '/api/summaries/announcements').length, 1);
  assert.deepEqual(notes(page), ['Couldn’t write summaries. Claude is overloaded right now. Wait a minute, then try again. Try again']);
  // Not an alert, not a banner, not a live region: it is there when the student looks.
  const note = page.$('app').querySelectorAll('.ai-note')[0];
  // (The tab panel around everything is a container, not an announcement.)
  for (let n = note; n; n = n.parentNode) assert.ok(!n.getAttribute || ((!n.getAttribute('role') || n.getAttribute('role') === 'tabpanel') && !n.getAttribute('aria-live')), 'quiet');
  assert.equal(page.text(page.$('banners')), '');
  // Drawn again, still once, and not asked again by itself.
  await show(page, 'todo');
  await show(page, 'updates');
  assert.equal(notes(page).length, 1);
  assert.equal(asked.filter((m) => m.path === '/api/summaries/announcements').length, 1);

  // Try again asks again; what comes is shown and the note goes.
  answer = { status: 200, body: { summaries: { 5001: 'Problem set 5 is due Friday at 5pm.' }, error: null } };
  page.find(page.$('app'), '.ai-note button', 'Try again').click();
  await page.settle(60);
  assert.equal(asked.filter((m) => m.path === '/api/summaries/announcements').length, 2);
  assert.match(page.text(page.$('app')), /Problem set 5 is due Friday at 5pm./);
  assert.deepEqual(notes(page), ['Summaries are written by AI from each announcement and may contain mistakes. Click an announcement to read it in Canvas.']);
});

test('Updates: summaries that were written but not kept show, and the reason is said once without a retry', async () => {
  const { page } = await withAi(() => ({ status: 200, body: { summaries: { 5001: 'Due Friday at 5pm.' }, error: 'Easel couldn’t keep what AI wrote in this browser. The disk is full.' } }));
  assert.match(page.text(page.$('app')), /Due Friday at 5pm./);
  assert.deepEqual(notes(page), ['Summaries are written by AI from each announcement and may contain mistakes. Click an announcement to read it in Canvas.',
    'Easel couldn’t keep what AI wrote in this browser. The disk is full.']);
  assert.equal(page.$('app').querySelectorAll('.ai-note button').length, 0);
});

test('the assignment sheet says what changed once, from one status line; its parts are not live regions', async () => {
  const { page, asked } = await withAi((m) => (/\/summary$/.test(m.path)
    ? { status: 200, body: { summary: 'Solve the five problems in chapter 5.', steps: ['Read 5.1', 'Solve'] } }
    : { status: 200, body: { summaries: {}, error: null } }));
  await show(page, 'todo');
  page.find(page.$('app'), 'button.link', 'Problem set 5').click();
  await page.settle(60);
  await page.advance(100);
  const sheet = page.sheet();
  assert.ok(sheet);
  // One status line in the sheet's body (the prompt part's own line is said only when that part is open and used).
  const lines = sheet.querySelectorAll('[role=status]').filter((n) => n.classList.contains('sr'));
  assert.equal(lines.length, 1);
  const said = lines[0];
  for (const n of sheet.querySelectorAll('.todo, .wi-out')) assert.equal(n.getAttribute('aria-live'), null, n.className);
  assert.ok(asked.some((m) => /\/summary$/.test(m.path)));
  assert.match(page.text(sheet.querySelector('.todo')), /Solve the five problems/);
  assert.equal(page.text(said), 'The summary is ready, under “What you need to do.”');

  // A score typed into the what-if: its result is said once.
  const field = sheet.querySelector('.wi-in input');
  assert.ok(field, 'the what-if part is there');
  field.value = '8';
  field.fire('input');
  await page.advance(300);
  await page.advance(1000); // said once typing has paused
  await page.advance(100);
  assert.match(page.text(said), /^Canvas grade: \d+([.,]\d+)?%/);
  const first = page.text(said);
  // The same result again is not said again; a mistake is.
  field.fire('input');
  await page.advance(300);
  await page.advance(1000);
  await page.advance(100);
  assert.equal(page.text(said), first);
  field.value = 'abc';
  field.fire('input');
  await page.advance(300);
  await page.advance(100);
  assert.equal(page.text(said), 'Enter a number of points, or a percentage like 90%.');
  sheet.close();
});
