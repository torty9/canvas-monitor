// pages/ui.js: what the pages have in common. Each page loads it before its own scripts and has no copy of its own.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fakePage } = require('./support/settings-page');
const { opened, term } = require('./support/dashboard-page');

const PAGES = path.join(__dirname, '..', 'extension-only', 'pages');
const read = (file) => fs.readFileSync(path.join(PAGES, file), 'utf8');

test('a page with scripts of its own loads ui.js first, and nothing in it is written a second time', () => {
  const names = [...read('ui.js').matchAll(/^(?:async )?function (\w+)/gm)].map((m) => m[1]);
  assert.deepEqual(names, ['h', 'withReason', 'announce', 'giveBack']);
  const using = [];
  for (const page of fs.readdirSync(PAGES).filter((f) => f.endsWith('.html'))) {
    const own = [...read(page).matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]).filter((f) => !f.startsWith('../'));
    // privacy.html has no script; ai.html and data.html only send the student on to Settings.
    if (!own.length || (own.length === 1 && own[0] === 'moved.js')) continue;
    using.push(page);
    assert.equal(own[0], 'ui.js', page);
    for (const file of own.slice(1)) for (const name of names) assert.doesNotMatch(read(file), new RegExp(`function ${name}\\(|const ${name} =`), `${file}: ${name}`);
  }
  assert.deepEqual(using.sort(), ['dashboard.html', 'settings.html', 'syllabus.html']);
});

test('an element: its class, its style, what it answers to, and lists in lists; nothing for null and false', () => {
  const { context, doc } = fakePage();
  let clicked = 0;
  const el = context.h('button', { class: 'btn', type: 'button', disabled: false, title: null, hidden: true, onclick: () => { clicked += 1; } }, ['Mark ', ['done', [null, false]]], 0);
  assert.deepEqual([el.className, el.getAttribute('type'), el.hasAttribute('disabled'), el.hasAttribute('title'), el.getAttribute('hidden'), el.textContent], ['btn', 'button', false, false, '', 'Mark done0']);
  doc.body.append(el);
  el.click();
  assert.equal(clicked, 1);
});

test('a reason is a sentence of its own, with one stop at its end', () => {
  const { withReason } = fakePage().context;
  assert.equal(withReason('Couldn’t save that', 'the browser refused the request'), 'Couldn’t save that. The browser refused the request.');
  for (const reason of ['Try again.', 'Is Canvas open?', 'Canvas said “No.”', 'Easel is still reading…']) assert.equal(withReason('Couldn’t refresh', reason), `Couldn’t refresh. ${reason}`);
  for (const none of [null, undefined, '', '  ']) assert.equal(withReason('Couldn’t refresh', none), 'Couldn’t refresh.');
});

test('a permission is given back, but not the one every install has', async () => {
  const { context, chrome } = fakePage();
  await context.giveBack('https://canvas.myschool.edu');
  await context.giveBack('https://school.instructure.com');
  assert.deepEqual(JSON.parse(JSON.stringify(chrome.permissions.removed)), [['https://canvas.myschool.edu/*']]);
  chrome.permissions.remove = async () => { throw new Error('no'); };
  await context.giveBack('https://canvas.myschool.edu'); // a failure changes nothing
});

test('the dashboard’s links into Canvas open in a Chrome tab; every other link is left alone', async () => {
  const page = await opened(term(Date.parse('2026-12-01T16:00:00Z')), { now: Date.parse('2026-12-01T16:00:00Z') });
  const link = (href) => { page.context.HREF = href; return page.run(`h('a', { href: HREF, target: '_blank' }, 'x')`); };
  assert.equal(link('https://school.instructure.com').href, 'https://school.instructure.com/');
  const event = link('https://school.instructure.com/courses/1').click();
  assert.deepEqual([event.defaultPrevented, page.opened], [true, ['https://school.instructure.com/courses/1']]);
  for (const other of ['https://school.instructure.com.evil.example/x', 'settings.html#ai']) assert.equal(link(other).click().defaultPrevented, false, other);
  assert.equal(page.opened.length, 1);
});

test('work in steps: a line for each, the same in the row and in the sheet', async () => {
  const page = await opened(term(Date.parse('2026-12-01T16:00:00Z')), { now: Date.parse('2026-12-01T16:00:00Z') });
  assert.deepEqual(JSON.parse(page.run(`JSON.stringify([stepLines({}), stepLines({ steps: [{ label: 'Reply to topic', due: null, points: 1, done: true }, { label: 'Replies', due: null, points: 4 }] })])`)),
    [[], ['Reply to topic: no date · 1 pt · done', 'Replies: no date · 4 pts']]);
  for (const file of ['dashboard.js', 'assignment-panel.js']) assert.match(read(file), /\.push\(\.\.\.stepLines\(/, file);
});
