// Turning Canvas's markup into text (extension-only/lib/canvas.js, syllabus-text.js): in time
// with the length whatever the text holds, links and character codes kept right, and cuts said.
// Also the classifying rules and the ids raw.js accepts.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { htmlToText, collectSnapshot } = require('../extension-only/lib/canvas');
const { tidyText } = require('../extension-only/lib/syllabus-text');
const { acceptSnapshot } = require('../extension-only/lib/raw');
const { buildItems } = require('../extension-only/lib/classify');
const { BASE, fakeCanvas, course } = require('./support/fake-canvas');

const timed = (fn) => {
  const started = process.hrtime.bigint();
  const out = fn();
  return { out, ms: Number(process.hrtime.bigint() - started) / 1e6 };
};

test('text: odd blanks and broken markup take time in step with their length', () => {
  // Generous bounds: before, these took from seconds to minutes.
  const odd = timed(() => htmlToText('<p>a' + '　'.repeat(100000) + 'b</p>'));
  assert.equal(odd.out, 'a b');
  assert.ok(odd.ms < 1000, `${odd.ms} ms for 100,000 odd blanks`);
  const tidy = timed(() => tidyText('a' + '　'.repeat(100000) + 'b\f'.repeat(50000)));
  assert.ok(tidy.ms < 1000, `${tidy.ms} ms in tidyText`);
  const megabyte = 1024 * 1024;
  for (const [what, markup] of [
    ['unclosed <style', '<style'.repeat(megabyte / 6) + '>'],
    ['unclosed <script>', '<script>'.repeat(megabyte / 8)],
    ['unclosed links', '<a '.repeat(megabyte / 3) + '>'],
    ['links that never end', '<a href="/files/1">x'.repeat(megabyte / 20) + '>'],
    ['tags that never end', '<p '.repeat(megabyte / 3)],
  ]) {
    const plain = timed(() => htmlToText(markup));
    const linked = timed(() => htmlToText(markup, BASE));
    assert.ok(plain.ms < 1000 && linked.ms < 1000, `${what}: ${plain.ms} and ${linked.ms} ms`);
  }
});

test('text: what is kept looks as it did', () => {
  assert.equal(htmlToText('<p>One</p><p>Two <b>bold</b></p><style>p{}</style><script>x()</script>Three'), 'One\nTwo bold\nThree');
  assert.equal(htmlToText('<a href="/courses/1/files/2">Syllabus</a> and <a href="https://docs.example.com/x">https://docs.example.com/x</a>', BASE),
    `Syllabus (${BASE}/courses/1/files/2) and https://docs.example.com/x`);
  // An unfinished style block is left to the tag stripping, as before.
  assert.equal(htmlToText('<style>p{} Text'), 'p{} Text');
});

test('text: character codes are decoded once, numeric ones too', () => {
  assert.equal(htmlToText('Pages 10&#8211;24; Q&amp;A &#x2014; it&#39;s &rsquo;here&rsquo;'), 'Pages 10–24; Q&A — it\'s \'here\'');
  // "&amp;lt;" is the text "&lt;", not "<".
  assert.equal(htmlToText('Write &amp;lt;b&amp;gt; and &lt;i&gt;'), 'Write &lt;b&gt; and <i>');
  // A code for no character is dropped; what is not a code is left as written.
  assert.equal(htmlToText('&#0;x &#99999999; &unknown;'), 'x &#99999999; &unknown;');
});

test('text: instructions and a rubric that go on say so at their end', async () => {
  const long = '<p>' + 'Answer every question. '.repeat(1000) + '</p>';
  const rubric = Array.from({ length: 23 }, (_, n) => ({ description: `Criterion ${n + 1}`, points: 1, ratings: [] }));
  const canvas = fakeCanvas([
    [/^\/api\/v1\/courses\?/, () => ({ body: [course(1, 'BIO 101')] })],
    [/assignments\?/, () => ({ body: [{ id: 9, name: 'Case study', description: long, rubric }, { id: 10, name: 'Short', description: '<p>Two lines.</p>', rubric: rubric.slice(0, 2) }] })],
    [/./, () => ({ body: [] })],
  ]);
  let r;
  try {
    r = await collectSnapshot(BASE);
  } finally {
    canvas.restore();
  }
  const [cut, whole] = r.snapshot[0].as;
  assert.ok(cut.description.endsWith('\n\n[The instructions go on in Canvas. Easel kept only this much of them.]'), cut.description.slice(-120));
  assert.ok(cut.description.length < 12100);
  assert.equal(cut.rubric.length, 21);
  assert.deepEqual(cut.rubric[20], { description: 'The rubric goes on in Canvas. Easel kept only its first 20 of 23 criteria.', long_description: '', points: null, ratings: [] });
  assert.equal(whole.description, 'Two lines.');
  assert.equal(whole.rubric.length, 2);
});

test('raw: assignments, announcements and events need a whole-number id', () => {
  const collected = {
    snapshot: [{ c: { id: 1, course_code: 'MUS 101' }, groups: [], as: [{ id: '/../../escape', name: 'x' }, { id: -3 }, { id: 1.5 }, { id: 7, name: 'Essay' }] }],
    announcements: [{ id: '../a', context_code: 'course_1' }, { id: 5, context_code: 'course_1' }],
    events: [{ id: null, context_code: 'course_1' }, { id: 6, context_code: 'course_1' }],
  };
  const raw = acceptSnapshot(null, BASE, collected, 'now');
  assert.deepEqual([raw.snapshot[0].as.map((a) => a.id), raw.announcements.map((a) => a.id), raw.events.map((e) => e.id)], [[7], [5], [6]]);
});

test('classify: a discussion with an open step is still to do; "no bonus" is not extra credit', () => {
  const base = { points_possible: 10, published: true, submission_types: ['discussion_topic'] };
  const checkpoints = [{ tag: 'reply_to_topic', due_at: '2026-12-01T00:00:00Z' }, { tag: 'reply_to_entry', due_at: '2026-12-08T00:00:00Z' }];
  const snapshot = [{ c: { id: 1, course_code: 'C' }, groups: [], as: [
    // First post made, replies not yet.
    { ...base, id: 1, name: 'Discussion 1', checkpoints, submission: { submitted_at: '2026-11-30T00:00:00Z', workflow_state: 'submitted',
      subs: [{ tag: 'reply_to_topic', submitted_at: '2026-11-30T00:00:00Z', workflow_state: 'submitted' }, { tag: 'reply_to_entry', workflow_state: 'unsubmitted' }] } },
    // Both done.
    { ...base, id: 2, name: 'Discussion 2', checkpoints, submission: { submitted_at: '2026-11-30T00:00:00Z', workflow_state: 'submitted',
      subs: [{ tag: 'reply_to_topic', submitted_at: '2026-11-30T00:00:00Z' }, { tag: 'reply_to_entry', submitted_at: '2026-12-02T00:00:00Z' }] } },
    // Canvas gave no step details: its word stands.
    { ...base, id: 3, name: 'Discussion 3', checkpoints, submission: { submitted_at: '2026-11-30T00:00:00Z', workflow_state: 'submitted', subs: [] } },
    { ...base, id: 4, name: 'Final Exam (no bonus questions)', submission_types: ['on_paper'] },
    { ...base, id: 5, name: 'Bonus quiz' },
    { ...base, id: 6, name: 'Quiz 3 (without extra credit)' },
  ] }];
  const items = buildItems(snapshot, BASE).items;
  assert.deepEqual(items.map((i) => [i.id, i.status, i.kind]), [[1, 'todo', 'graded'], [2, 'submitted', 'graded'], [3, 'submitted', 'graded'], [4, 'todo', 'graded'], [5, 'todo', 'extra'], [6, 'todo', 'graded']]);
});
