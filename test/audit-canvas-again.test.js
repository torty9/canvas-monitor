// More of when something counts as handed in: a discussion whose replies have no date, and work that
// was sent back twice between two looks at Canvas.
const test = require('node:test');
const assert = require('node:assert/strict');
const { collectSnapshot } = require('../extension-only/lib/canvas.js');
const { buildItems } = require('../extension-only/lib/classify.js');
const { todoView } = require('../extension-only/lib/todo.js');
const { EaselState } = require('../extension-only/lib/state.js');
const { memoryStorage } = require('./support/memory');
const { BASE, fakeCanvas, course } = require('./support/fake-canvas.js');
const { opened, iso, DAY } = require('./support/dashboard-page');

test('a discussion whose replies have no date is to do without one once the first post is in, and not overdue', async () => {
  const now = new Date(2026, 11, 3, 10, 20).getTime();
  const post = iso(now); // when the first post is due
  const half = { workflow_state: 'submitted', submitted_at: iso(now - DAY / 2), score: null, first: iso(now - DAY / 2) }; // it is in
  const none = { workflow_state: 'unsubmitted', submitted_at: null, score: null, first: null };
  // As Canvas sends it, and as the reader hands it on.
  const collected = async ({ first, ...submission }) => {
    const discussion = { id: 7, name: 'Discussion 3', points_possible: 10, due_at: null, submission_types: ['discussion_topic'], published: true,
      submission: { ...submission, sub_assignment_submissions: [{ sub_assignment_tag: 'reply_to_topic', submitted_at: first, score: null }, { sub_assignment_tag: 'reply_to_entry', submitted_at: null, score: null }] },
      checkpoints: [{ tag: 'reply_to_topic', due_at: post, points_possible: 5 }, { tag: 'reply_to_entry', due_at: null, points_possible: 5 }] };
    const canvas = fakeCanvas([[/^\/api\/v1\/courses\?/, () => ({ body: [course(1, 'BIO 101')] })], [/\/assignments\?/, () => ({ body: [discussion] })], [/./, () => ({ body: [] })]]);
    try {
      return await collectSnapshot(BASE, { pause: async () => {} });
    } finally {
      canvas.restore();
    }
  };
  const at = async (time, submission) => {
    const data = buildItems((await collected(submission)).snapshot, BASE, { now: time });
    const view = todoView(data, { now: time });
    return [data.items[0].status, data.items[0].due, ['overdue', 'upcoming', 'nodate'].filter((list) => view[list].length)];
  };
  assert.deepEqual(await at(now + DAY, half), ['todo', null, ['nodate']]);
  assert.deepEqual(await at(now - DAY / 4, half), ['todo', null, ['nodate']], 'nor under the date of what is done');
  // The first post is still to write: its date is the date.
  assert.deepEqual(await at(now - DAY, none), ['todo', post, ['upcoming']]);
  assert.deepEqual(await at(now + DAY, none), ['todo', post, ['overdue']]);

  // On the page: in the list for work without a date, counted there, with both steps and what is known of them.
  const page = await opened(await collected(half), { now: now + DAY });
  const lists = page.$('app').querySelectorAll('section');
  assert.match(page.text(lists.find((s) => s.getAttribute('data-list') === 'nodate')), /^No due date1 not submitted.*Discussion 3.*First post: .* · done.*Replies: no date · 5 pts/);
  assert.equal(lists.find((s) => s.getAttribute('data-list') === 'overdue'), undefined);
});

test('work sent back, handed in, and sent back again between two looks is news, and the old mark no longer hides it', async () => {
  const state = new EaselState(memoryStorage(), { now: () => Date.parse('2026-12-01T15:00:00Z') });
  await state.setCanvas(BASE);
  const look = (submitted_at, redo_request = true) => state.accept({ canvas: BASE, announcements: [], events: [], warnings: [],
    snapshot: [{ c: { id: 1, name: 'Biology', course_code: 'BIO 101' }, groups: [], as: [{ id: 9, name: 'Lab 9', points_possible: 10, published: true, submission_types: ['online_upload'], submission: { workflow_state: 'graded', score: 2, submitted_at, redo_request } }] }] });
  const news = () => state.activity.filter((a) => a.type === 'sent-back').length;
  await look('2026-11-20T10:00:00Z', false);
  await look('2026-11-20T10:00:00Z');
  await state.mark(9, true);
  await look('2026-11-20T10:00:00Z');
  assert.deepEqual([news(), Object.keys(state.manualDone)], [1, ['9']], 'the same as last time');
  await look('2026-11-28T10:00:00Z');
  assert.deepEqual([news(), Object.keys(state.manualDone)], [2, []]);
});
