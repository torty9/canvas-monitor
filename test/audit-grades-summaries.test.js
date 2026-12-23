// Announcement summaries on Updates: when they are asked for again after a failure, how many go into one question, and
// what counts as a summary at all (lib/summaries.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { opened, course, iso, plain, HOUR } = require('./support/dashboard-page');
const { Summaries } = require('../extension-only/lib/summaries');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const PATH = '/api/summaries/announcements';
// Announcements by class, newest first: 'aab' is two of class 1 and then one of class 2.
const letters = 'abcdefgh';
const collected = (order) => ({
  snapshot: [...new Set(order)].sort().map((c) => course(letters.indexOf(c) + 1, `CLS ${letters.indexOf(c) + 1}`, [{ id: 900 + letters.indexOf(c), name: 'Homework 1', due_at: iso(NOW + 48 * HOUR) }])),
  announcements: [...order].map((c, n) => ({ id: 100 + n, context_code: `course_${letters.indexOf(c) + 1}`, title: `News ${n}`, posted_at: iso(NOW - (n + 1) * HOUR), text: 'The exam is due Friday, December 4.', html_url: 'https://school.instructure.com/a' })),
  events: [], warnings: [] });

// A dashboard on Updates with every announcement listed. `state` is the background script's: what a test changes on it counts from then on.
async function updates(order, state) {
  state.asked = [];
  state.ai = state.ai || { on: true, connected: true, provider: 'claude' };
  const page = await opened(collected(order), {
    now: NOW,
    before: async (p) => {
      await p.storage.kept.set('ai', { on: true });
      p.localStorage.setItem('cm.view', JSON.stringify('updates'));
      p.localStorage.setItem('cm.allAnnouncements', 'true');
      p.worker = async (m) => {
        if (m.type === 'sync') { await p.accept(collected(order)); return { ok: true, error: null }; }
        if (m.type === 'ai-status') return state.ai;
        if (m.type !== 'api') return { ok: false };
        if (m.path !== PATH) return { status: 200, body: { unavailable: true } };
        state.asked.push(plain(m.body.ids).map((id) => order[Number(id) - 100]).join(''));
        return state.answer(m.body.ids);
      };
    },
  });
  await page.settle(200);
  return page;
}
const written = (ids) => ({ status: 200, body: { summaries: Object.fromEntries(ids.map((id) => [id, `Summary of ${id}.`])), error: null } });
const failing = () => ({ status: 200, body: { summaries: {}, error: 'Claude Code is signed out.' } });
const shown = (page) => page.$('app').querySelectorAll('.note.ai').length;
const refresh = async (page) => { await page.advance(5000); page.$('refresh').click(); await page.settle(200); };
// Long enough for the page to ask again how AI is, which it does only now and then.
const later = async (page) => { await page.advance(11 * 60e3); await page.minute(); await page.settle(200); await page.minute(); await page.settle(200); };

test('summaries: each question holds up to eight announcements of one class', async () => {
  // Twelve announcements of three classes, mixed: the first eight by date would be three questions of two or three each.
  const state = { answer: written };
  const page = await updates('abcabcabcabc', state);
  assert.deepEqual(state.asked, ['aaaa', 'bbbb', 'cccc']);
  assert.equal(shown(page), 12);
  const many = { answer: written };
  await updates('b' + 'a'.repeat(9) + 'bb', many);
  assert.deepEqual(many.asked, ['bbb', 'aaaaaaaa', 'a']);
});

test('summaries: after a failure they are asked for again on Refresh, once, and not by the page itself', async () => {
  const state = { answer: failing };
  const page = await updates('aa', state);
  assert.deepEqual([state.asked, shown(page)], [['aa'], 0]);
  for (let i = 0; i < 5; i += 1) await later(page);
  assert.equal(state.asked.length, 1, 'the page’s own look every minute asks nothing');
  await refresh(page);
  assert.equal(state.asked.length, 2, 'still failing: one more try for one Refresh');
  assert.match(page.text(page.$('app')), /Couldn’t write summaries\. Claude Code is signed out\. Try again/);
  state.answer = written;
  await refresh(page);
  assert.deepEqual([state.asked.length, shown(page)], [3, 2]);
  assert.doesNotMatch(page.text(page.$('app')), /Couldn’t write summaries/);
  await refresh(page);
  assert.equal(state.asked.length, 3);
});

test('summaries: once AI is back they are asked for again, whichever tab was open meanwhile', async () => {
  const state = { answer: failing };
  const page = await updates('aa', state);
  assert.equal(state.asked.length, 1);
  page.$('tab-todo').click();
  await page.settle();
  // Signed out, seen as such while To Do is shown, and signed in again.
  state.ai = { on: true, connected: false, provider: 'claude' };
  await later(page);
  state.ai = { on: true, connected: true, provider: 'claude' };
  state.answer = written;
  await later(page);
  assert.equal(state.asked.length, 1, 'nothing is asked while nobody looks at Updates');
  page.$('tab-updates').click();
  await page.settle(200);
  assert.deepEqual([state.asked.length, shown(page)], [2, 2]);
});

test('summaries: where AI could not even be asked, the next look at what is kept is enough', async () => {
  const state = { answer: () => ({ status: 200, body: { summaries: {}, unavailable: true } }) };
  const page = await updates('aa', state);
  assert.equal(shown(page), 0);
  // Drawn again and again without a new look: not asked.
  const before = state.asked.length;
  for (const tab of ['todo', 'updates', 'todo', 'updates']) { page.$('tab-' + tab).click(); await page.settle(); }
  assert.equal(state.asked.length, before);
  state.answer = written;
  await later(page);
  assert.equal(shown(page), 2);
});

test('summaries: with an AI that keeps failing, two questions are the end of it', async () => {
  const state = { answer: failing };
  const page = await updates('abcdefgh', state);
  assert.deepEqual(state.asked, ['a', 'b']);
  await later(page);
  assert.equal(state.asked.length, 2);
  page.find(page.$('app'), '.ai-note button', 'Try again').click();
  await page.settle(200);
  assert.equal(state.asked.length, 4);
});

test('summaries: one class that fails does not hold up the others, is not forgotten, and is not asked for over and over', async () => {
  const state = { answer: (ids) => (ids.includes('100') ? { status: 200, body: { summaries: {}, error: 'The summary came back empty.' } } : written(ids)) };
  const page = await updates('abcd', state);
  assert.deepEqual([state.asked, shown(page)], [['a', 'b', 'c', 'd'], 3]);
  assert.match(page.text(page.$('app')), /Couldn’t write summaries\. The summary came back empty\. Try again/);
  state.answer = written;
  page.find(page.$('app'), '.ai-note button', 'Try again').click();
  await page.settle(200);
  assert.deepEqual([state.asked.length, shown(page)], [5, 4]);
});

test('summaries: what AI left out of an answer is asked for again after the next Refresh, and only then', async () => {
  // Of five announcements of one class, the answer holds the first two, and says of no failure.
  const state = { answer: (ids) => written(ids.slice(0, 2)) };
  const page = await updates('aaaaa', state);
  assert.deepEqual([state.asked, shown(page)], [['aaaaa'], 2]);
  for (const tab of ['todo', 'updates']) { page.$('tab-' + tab).click(); await page.settle(200); }
  await later(page);
  assert.equal(state.asked.length, 1);
  await refresh(page);
  assert.deepEqual([state.asked, shown(page)], [['aaaaa', 'aaa'], 4]);
  await refresh(page);
  assert.deepEqual([state.asked, shown(page)], [['aaaaa', 'aaa', 'a'], 5]);
  await refresh(page);
  assert.equal(state.asked.length, 3, 'nothing is missing any more');
});

test('summaries: asking again for what was left out ends after two failures as well', async () => {
  const state = { answer: (ids) => written(ids.slice(0, 1)) };
  const page = await updates('aabbccdd', state);
  assert.deepEqual([state.asked, shown(page)], [['aa', 'bb', 'cc', 'dd'], 4]);
  state.answer = failing;
  await refresh(page);
  assert.deepEqual(state.asked.slice(4), ['a', 'b']);
  for (let i = 0; i < 3; i += 1) await later(page);
  assert.equal(state.asked.length, 6);
  state.answer = written;
  await refresh(page);
  assert.deepEqual([state.asked.slice(6), shown(page)], [['a', 'b', 'c', 'd'], 8]);
});

test('summaries: “[object Object]”, as an earlier Easel could keep it, counts as missing and is written again', async () => {
  // Kept by a version that made text of whatever the answer held.
  const list = [1, 2, 3].map((id) => ({ id, course: 'BIO 101', title: `News ${id}`, text: 'The exam is Friday.' }));
  const steps = 'Write up the lab.';
  let kept = null;
  const make = (load, answer) => new Summaries({ file: 'f', load: () => load, save: (_, value) => { kept = plain(value); }, ask: async () => answer });
  await make(null, { 1: 'x', 2: 'y', 3: 'The exam is Friday.' }).announcements(list);
  for (const id of ['a', 'b', 'c', 'd']) await make(kept, { summary: 'Write up the lab.', steps: ['Read', 'Write'], headsUp: '' }).assignmentSummary(id, steps);
  kept.announcements[1].text = '[object Object]';
  kept.announcements[2].text = '[object Object],[object Object]';
  Object.assign(kept.assignments.a, { summary: '[object Object]' });
  Object.assign(kept.assignments.b, { steps: ['Read', '[object Object]'] });
  Object.assign(kept.assignments.c, { headsUp: '[object Object]' });
  const later = make(kept, { 1: 'The exam moved.', 2: 'Bring a pen.' });
  assert.deepEqual(list.map((a) => later.announcement(a)), [null, null, 'The exam is Friday.']);
  assert.deepEqual(['a', 'b', 'c', 'd'].map((id) => Boolean(later.assignment(id, steps))), [false, false, false, true]);
  assert.deepEqual(await later.announcements(list), { summaries: { 1: 'The exam moved.', 2: 'Bring a pen.', 3: 'The exam is Friday.' }, error: null });
  // A sentence that only speaks of it is a sentence.
  kept.announcements[3].text = 'Why console.log prints [object Object].';
  assert.equal(make(kept).announcement(list[2]), 'Why console.log prints [object Object].');
});

test('summaries: only words and numbers are a summary; anything else is missing', async () => {
  let kept = null;
  let answer;
  const s = new Summaries({ file: 'f', load: () => null, save: (_, value) => { kept = plain(value); }, ask: async () => answer });
  const list = [1, 2, 3].map((id) => ({ id, course: 'BIO 101', title: `News ${id}`, text: 'The exam is Friday.' }));
  answer = { 1: { summary: 'The exam is Friday.' }, 2: ['The exam is Friday.'], 3: true };
  assert.deepEqual(await s.announcements(list), { summaries: {}, error: 'The summary came back empty.' });
  assert.equal(kept, null, 'nothing is kept, so it is asked for again');
  answer = { 1: { text: 'x' }, 2: 'The exam is Friday.', 3: 42 };
  assert.deepEqual(await s.announcements(list), { summaries: { 2: 'The exam is Friday.', 3: '42' }, error: null });
  assert.deepEqual(Object.keys(kept.announcements), ['2', '3']);

  answer = { summary: { text: 'Write up the lab.' }, steps: [], headsUp: '' };
  await assert.rejects(s.assignmentSummary(7, 'Write up the lab.'), { message: 'The summary came back empty.' });
  answer = { summary: 'Write up the lab.', steps: ['Read the handout', { step: 'Write' }, null, ['Submit'], NaN, 3], headsUp: { text: 'x' } };
  assert.deepEqual(await s.assignmentSummary(7, 'Write up the lab.'), { summary: 'Write up the lab.', steps: ['Read the handout', '3'], headsUp: '' });
});
