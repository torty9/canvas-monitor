// When something counts as handed in: discussions with one deadline for the first post and one for
// the replies, and work the teacher sent back.
const test = require('node:test');
const assert = require('node:assert/strict');
const { collectSnapshot } = require('../extension-only/lib/canvas.js');
const { buildItems } = require('../extension-only/lib/classify.js');
const { BASE, fakeCanvas, course } = require('./support/fake-canvas.js');

const FIRST = '2026-12-01T14:00:00Z';
const REPLIES = '2026-12-04T04:59:00Z';
const BETWEEN = Date.parse('2026-12-01T15:00:00Z');
const steps = [{ tag: 'reply_to_topic', due_at: FIRST, points_possible: 5 }, { tag: 'reply_to_entry', due_at: REPLIES, points_possible: 5 }];

// What Canvas sends for one assignment, as its source has it: the part about the steps only when
// it is asked for by name, and without a workflow_state.
async function fromCanvas(assignment, parts) {
  const canvas = fakeCanvas([
    [/^\/api\/v1\/courses\?/, () => ({ body: [course(1, 'BIO 101')] })],
    [/\/assignments\?/, (url) => {
      const include = url.searchParams.getAll('include[]');
      const { submission, checkpoints, ...rest } = assignment;
      return { body: [{ ...rest,
        ...(include.includes('checkpoints') ? { checkpoints } : {}),
        ...(include.includes('submission') ? { submission: { ...submission, ...(parts && include.includes('sub_assignment_submissions') ? { sub_assignment_submissions: parts } : {}) } } : {}) }] };
    }],
    [/./, () => ({ body: [] })],
  ]);
  try {
    return await collectSnapshot(BASE, { pause: async () => {} });
  } finally {
    canvas.restore();
  }
}
const discussion = (submission) => ({ id: 7, name: 'Discussion 3', points_possible: 10, due_at: null, submission_types: ['discussion_topic'], published: true, checkpoints: steps, submission });
const itemOf = (collected, now = BETWEEN) => buildItems(collected.snapshot, BASE, { now }).items[0];

test('a discussion with two deadlines stays to do until the replies are in', async () => {
  // The first post is in and waits for its grade.
  let item = itemOf(await fromCanvas(discussion({ workflow_state: 'pending_review', submitted_at: '2026-12-01T13:00:00Z', score: null }), [
    { sub_assignment_tag: 'reply_to_topic', submitted_at: '2026-12-01T13:00:00Z', score: null, missing: false, excused: false },
    { sub_assignment_tag: 'reply_to_entry', submitted_at: null, score: null, missing: false, excused: false }]));
  assert.deepEqual([item.status, item.due], ['todo', REPLIES]);
  assert.deepEqual(item.steps.map((s) => [s.label, s.due, s.done]), [['First post', FIRST, true], ['Replies', REPLIES, false]]);

  // The first post is graded: Canvas calls the whole of it unsubmitted again.
  item = itemOf(await fromCanvas(discussion({ workflow_state: 'unsubmitted', submitted_at: null, score: 5 }), [
    { sub_assignment_tag: 'reply_to_topic', submitted_at: '2026-12-01T13:00:00Z', score: 5, missing: false, excused: false },
    { sub_assignment_tag: 'reply_to_entry', submitted_at: null, score: null, missing: false, excused: false }]));
  assert.deepEqual([item.status, item.due], ['todo', REPLIES], 'not overdue under the date of the first post');

  // Both are in.
  item = itemOf(await fromCanvas(discussion({ workflow_state: 'submitted', submitted_at: '2026-12-01T13:30:00Z', score: null }), [
    { sub_assignment_tag: 'reply_to_topic', submitted_at: '2026-12-01T13:00:00Z', score: null },
    { sub_assignment_tag: 'reply_to_entry', submitted_at: '2026-12-01T13:30:00Z', score: null }]));
  assert.equal(item.status, 'submitted');
});

test('a step that was missed is open, one the teacher excused or graded is not', async () => {
  const parts = (first, second) => [{ sub_assignment_tag: 'reply_to_topic', ...first }, { sub_assignment_tag: 'reply_to_entry', ...second }];
  // Canvas gave the missed first post a 0 by itself.
  let item = itemOf(await fromCanvas(discussion({ workflow_state: 'unsubmitted', score: 0 }), parts({ missing: true, score: 0 }, { missing: false, score: null })));
  assert.deepEqual([item.status, item.due, item.steps.map((s) => s.done)], ['todo', FIRST, [false, false]]);
  item = itemOf(await fromCanvas(discussion({ workflow_state: 'unsubmitted', score: 4 }), parts({ excused: true }, { missing: false, score: 4 })));
  assert.deepEqual([item.status, item.steps.map((s) => s.done)], ['submitted', [true, true]]);
});

test('without the part that says which step is done, a step still ahead is not hidden', async () => {
  // First post in; then graded; then nothing at all.
  let item = itemOf(await fromCanvas(discussion({ workflow_state: 'submitted', submitted_at: '2026-12-01T13:00:00Z' })));
  assert.deepEqual([item.status, item.due], ['todo', REPLIES]);
  item = itemOf(await fromCanvas(discussion({ workflow_state: 'unsubmitted', score: 5 })));
  assert.deepEqual([item.status, item.due], ['todo', REPLIES]);
  item = itemOf(await fromCanvas(discussion({ workflow_state: 'unsubmitted', score: null })));
  assert.deepEqual([item.status, item.due], ['todo', FIRST]);
  // Nothing is ahead any more, or all of it is graded: Canvas's word stands.
  const handedIn = await fromCanvas(discussion({ workflow_state: 'submitted', submitted_at: '2026-12-01T13:00:00Z' }));
  assert.equal(itemOf(handedIn, Date.parse('2026-12-05T00:00:00Z')).status, 'submitted');
  assert.equal(itemOf(await fromCanvas(discussion({ workflow_state: 'graded', score: 9 }))).status, 'graded');
});

// ----- work the teacher sent back ("Reassign" in Canvas) -----

const { EaselState } = require('../extension-only/lib/state.js');
const { memoryStorage } = require('./support/memory');
const { buildContext } = require('../extension-only/lib/chat-context.js');
const { opened, course: klass, iso, DAY } = require('./support/dashboard-page');

const report = (submission) => ({ id: 9, name: 'Lab 9 report', points_possible: 50, due_at: '2026-12-04T17:00:00Z', submission_types: ['online_upload'], published: true, submission });
const graded = { workflow_state: 'graded', score: 20, submitted_at: '2026-11-28T10:00:00Z', attempt: 1 };

test('work sent back to redo is to do again, until it is handed in again', async () => {
  let item = itemOf(await fromCanvas(report({ ...graded, redo_request: true })));
  assert.deepEqual([item.status, item.redo, item.score], ['todo', true, 20]);
  // Canvas takes the mark away with the next hand-in. An excused one needs no redo.
  item = itemOf(await fromCanvas(report({ ...graded, workflow_state: 'submitted', redo_request: false })));
  assert.deepEqual([item.status, item.redo], ['submitted', false]);
  item = itemOf(await fromCanvas(report({ ...graded, excused: true, redo_request: true })));
  assert.deepEqual([item.status, item.redo], ['excused', false]);
  // A discussion with both steps in, sent back as a whole.
  item = itemOf(await fromCanvas(discussion({ ...graded, redo_request: true }), [
    { sub_assignment_tag: 'reply_to_topic', submitted_at: '2026-11-28T10:00:00Z', score: 2 }, { sub_assignment_tag: 'reply_to_entry', submitted_at: '2026-11-28T10:00:00Z', score: 2 }]));
  assert.deepEqual([item.status, item.redo], ['todo', true]);
});

test('work sent back is logged once, and a mark from before it no longer hides it', async () => {
  const state = new EaselState(memoryStorage(), { now: () => BETWEEN });
  await state.setCanvas(BASE);
  const look = async (submission) => { await state.accept({ ...(await fromCanvas(report(submission))), canvas: BASE }); };
  const logged = () => state.activity.filter((a) => a.type === 'sent-back').map((a) => [a.courseId, a.message]);
  await look({ workflow_state: 'unsubmitted' });
  await state.mark(9, true);
  // Handed in, graded and sent back between two looks.
  await look({ ...graded, redo_request: true });
  assert.deepEqual(logged(), [[1, '“Lab 9 report” in BIO 101 was sent back to redo.']]);
  assert.deepEqual(state.manualDone, {});
  // The student's own mark from now on stays, and the same news is not told again.
  await state.mark(9, true);
  await look({ ...graded, redo_request: true });
  assert.equal(logged().length, 1);
  assert.deepEqual(Object.keys(state.manualDone), ['9']);

  // What was sent back before Easel first looked is on To Do, and no news.
  const fresh = new EaselState(memoryStorage(), { now: () => BETWEEN });
  await fresh.setCanvas(BASE);
  await fresh.accept({ ...(await fromCanvas(report({ ...graded, redo_request: true }))), canvas: BASE });
  assert.deepEqual([fresh.data.items[0].status, fresh.activity], ['todo', []]);
});

test('the row, the sheet, Updates and Ask Easel say that work was sent back to redo', async () => {
  const NOW = new Date(2026, 11, 3, 10, 20).getTime();
  const lab = (submission) => ({ snapshot: [klass(1, 'BIO 101', [{ id: 9, name: 'Lab 9 report', points_possible: 50, due_at: iso(NOW + 3 * DAY), submission }])], announcements: [], events: [], warnings: [] });
  const page = await opened(lab(graded), { now: NOW, before: (p) => p.accept(lab({ ...graded, redo_request: true })) });
  const row = page.$('app').querySelectorAll('.row').find((r) => /Lab 9/.test(page.text(r)));
  assert.equal(page.text(row.querySelector('.title')), 'Lab 9 reportSent back to redo');
  row.querySelector('button.link').click();
  await page.settle();
  assert.match(page.text(page.sheet()), /StatusSent back to redo/);
  page.sheet().close();
  page.$('tab-updates').click();
  await page.settle();
  assert.match(page.text(page.$('app')), /What changed.*“Lab 9 report” in BIO 101 was sent back to redo\./);

  const state = { data: buildItems(lab({ ...graded, redo_request: true }).snapshot, BASE) };
  const built = buildContext({ data: state.data, rawAnnouncements: [], details: new Map(), custom: [], manualDone: {}, syllabi: { summary: () => null, text: () => null }, activity: [], fetchedAt: iso(NOW), error: null, signedOut: false }, NOW);
  assert.match([...built.files.values()].join('\n'), /Lab 9 report.*the teacher sent it back to be done again/);
});
