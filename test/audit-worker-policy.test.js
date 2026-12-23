// The privacy policy next to the code it speaks of: what goes to Claude and to ChatGPT with a question
// and with a calculated grade. When one of these changes, the other has to.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { schemePrompt } = require('../extension-only/lib/grades');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const policy = read('extension-only/pages/privacy.html').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
const says = (words) => assert.ok(policy.includes(words), words);

test('the policy: how much of a conversation goes along, with ChatGPT and with Claude', () => {
  assert.match(read('extension-only/lib/chatgpt-chat.js'), /history : \[\]\)\.slice\(-16\)/);
  says('With ChatGPT, up to 16 earlier messages go along.');
  // Claude Code goes on with its own conversation, which holds everything said and read in it.
  assert.match(read('lib/chat.js'), /'--resume', id/);
  says('With Claude, all of them do, together with what was read to answer them.');
});

test('the policy: everything a calculated grade is worked out from', () => {
  const prompt = schemePrompt('BIO 101', 'Homework 20%.', { weighted: true, groups: [{ name: 'Homework', weight: 20, dropLowest: 1 }],
    items: [{ name: 'Homework 1', group: 'Homework', points: 20, omit: true, score: 17.25 }] });
  assert.match(prompt, /syllabus for BIO 101[\s\S]*Group "Homework" \(Canvas weight 20%, Canvas drops the lowest 1\):\n- "Homework 1": 20 points \(Canvas leaves it out of the final grade\)/);
  assert.doesNotMatch(prompt, /17\.25/);
  says('the class’s code and name, the text of its syllabus, and how its gradebook is set up: the names, point values, and categories of the columns, the weight and drop rule of each category, and whether a column is left out of the final grade (not your scores)');
});

test('the policy: turning AI off ends what is under way, and nothing promises a late answer', () => {
  says('When you turn AI off, Easel sends nothing more, and what AI is writing at that moment is stopped');
  assert.doesNotMatch(policy, /may still arrive/);
});

test('the policy: what the overview sent with a question holds', () => {
  const { buildContext } = require('../extension-only/lib/chat-context');
  const { overview } = buildContext({ data: { courses: [], items: [], events: [], announcements: [] }, syllabi: {}, activity: [], custom: [], manualDone: {}, base: 'https://school.instructure.com' });
  for (const part of ['Not submitted and no due date in Canvas', 'Marked done by the student', 'Grade categories that count but have nothing posted in Canvas']) assert.ok(overview.includes(part), part);
  says('your items, with their scores and your notes: those that are overdue, due, without a due date, or marked done, and those you added whose date has passed. The overview also names the grade categories that have nothing posted yet.');
});

test('the policy: what is kept, and when it goes', () => {
  says('of an assignment that is no longer there, and of one that is handed in or closed and was due more than six weeks ago, unless they were collected in the last seven days');
  says('a mark you set goes away once Canvas itself shows the work as done, or shows that it was sent back to be redone');
  says('When Canvas lists your classes and one of them is gone, Easel removes that class’s syllabus, modules, pages, and files.');
});

test('Settings and the store description name what the policy names, in short', () => {
  const plain = (text) => text.replace(/’/g, "'");
  const settings = plain(read('extension-only/pages/ai-page.js'));
  const { description } = JSON.parse(read('store/listing.json'));
  for (const words of ["an announcement with its class and date, or an assignment's instructions and rubric, its class, dates, and points, the pages it links to, and what the class says about it elsewhere",
    "the class's name, its syllabus, and the names, point values, categories, weights, and drop rules in its gradebook"]) {
    assert.ok(settings.includes(words), `Settings: ${words}`);
    assert.ok(description.includes(words), `the store: ${words}`);
  }
  says('For a summary of an announcement: its title and text, its class, and the date it was posted');
  says('the details Canvas lists for it (such as its class, dates, points,');
});

test('the README and the policy: when Canvas is read', () => {
  const readme = read('README.md').replace(/\s+/g, ' ');
  assert.ok(readme.includes('Easel reads Canvas when you connect your Canvas link, when you open Easel or an assignment in it, and when you click Refresh.'));
  says('It reads when you connect your Canvas, when you open its dashboard, when you open an assignment in it, when you click Refresh');
});
