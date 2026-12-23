// Ask Easel: the reader's place while an answer ends, who is speaking, a question kept from the moment it is asked,
// two tabs that answer at once, an answer with nothing in it, where the keyboard goes, and the chat over the page.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dashboardPage, course, iso, read, DAY } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const hw = (id, days) => ({ id, name: 'Homework ' + id, due_at: iso(NOW + days * DAY) });
const KEPT = 'cm.chat';

async function withChat({ saved, narrow = false, open = true, before } = {}) {
  const page = dashboardPage({ now: NOW, narrow });
  await page.setCanvas('https://school.instructure.com');
  await page.accept({ snapshot: [course(1, 'BIO 110C', [hw(11, 2)], { score: 85 })], announcements: [], events: [], warnings: [] });
  await page.storage.kept.set('ai', { on: true });
  page.worker = async (m) => (m.type === 'sync' ? { ok: true, error: null } : m.type === 'ai-status' ? { on: true, connected: true, provider: 'claude' } : { ok: false });
  if (saved) page.localStorage.setItem(KEPT, JSON.stringify(saved));
  if (before) before(page);
  assert.deepEqual(page.start(), []);
  await page.settle();
  page.panel = () => page.doc.querySelector('.chat');
  page.logBox = () => page.panel().querySelector('.chat-log');
  page.field = () => page.panel().querySelector('textarea');
  page.kept = () => JSON.parse(page.localStorage.getItem(KEPT));
  page.keptTexts = () => page.kept().messages.map((m) => m.text);
  page.ask = async (text) => { page.field().value = text; page.field().fire('keydown', { key: 'Enter' }); await page.settle(); };
  page.answer = async (n, text) => { if (text) page.ports[n].say({ type: 'text', text }); page.ports[n].say({ type: 'done' }); page.ports[n].end(); await page.settle(); };
  // What a tab that closes, or is loaded again, hears last.
  page.leave = () => { for (const fn of page.winListeners.pagehide || []) fn({}); };
  if (open) { page.$('ask').click(); await page.settle(); }
  return page;
}
const pair = (q, a) => [{ role: 'user', text: q }, { role: 'assistant', text: a }];

test('the reader keeps their place when an answer ends, and follows it when they were at the end', async () => {
  const page = await withChat({ saved: { sessionId: 's', messages: pair('Earlier', 'Said.') } });
  const log = page.logBox();
  Object.defineProperty(log, 'scrollHeight', { value: 3000, configurable: true });
  Object.defineProperty(log, 'clientHeight', { value: 500, configurable: true });
  log.scrollTop = 0;
  await page.ask('Explain everything');
  assert.equal(log.scrollTop, 3000, 'a question just asked is shown, wherever the reader was');
  page.ports[0].say({ type: 'text', text: 'A long answer' });
  await page.settle();
  log.scrollTop = 200; // reading higher up
  await page.answer(0, ' that ends.');
  assert.equal(log.scrollTop, 200);
  // Another tab writing to the conversation does not move them either.
  await page.otherTab(KEPT, { sessionId: 's', messages: [...page.kept().messages, ...pair('There', 'Also.')] });
  assert.equal(log.scrollTop, 200);
  // At the end, they stay at the end.
  await page.ask('And then?');
  log.scrollTop = 2480;
  await page.answer(1, 'This.');
  assert.equal(log.scrollTop, 3000);
});

test('a conversation that opens with the page is shown to its very end, with the line under the field in place', async () => {
  // The line under the field takes 45 points from the log: whoever measures before it is there stops short.
  const page = await withChat({ open: false, saved: { sessionId: 's', messages: pair('Earlier', 'Said.') } });
  Object.defineProperty(page.logBox(), 'scrollHeight', { get: () => (page.panel().querySelector('.chat-plan').hidden ? 3000 : 3045), configurable: true });
  page.panel().querySelector('.chat-plan').hidden = true; // as it is when the page has just been built
  page.$('ask').click();
  await page.settle();
  assert.equal(page.panel().querySelector('.chat-plan').hidden, false);
  assert.equal(page.logBox().scrollTop, 3045);
});

test('a screen reader is told who is speaking, in the log and not in what is read out', async () => {
  const page = await withChat();
  await page.ask('What is due before Friday?');
  page.ports[0].say({ type: 'text', text: 'Homework 11' });
  await page.settle();
  const said = () => page.logBox().querySelectorAll('.msg').map((m) => page.text(m));
  assert.deepEqual(said(), ['You: What is due before Friday?', 'Easel: Homework 11']);
  await page.answer(0, ' only.');
  await page.advance(100);
  assert.deepEqual(said(), ['You: What is due before Friday?', 'Easel: Homework 11 only.']);
  assert.deepEqual(page.logBox().querySelectorAll('.msg .sr').map((s) => s.textContent), ['You: ', 'Easel: ']);
  assert.equal(page.text(page.$('say')), 'Answer: Homework 11 only.');
});

test('a question is kept as soon as it is asked; a page left in the middle shows its answer as stopped, with a way to ask again', async () => {
  const first = await withChat({ saved: { sessionId: 's', messages: pair('Earlier', 'Said.') } });
  await first.ask('A slow question');
  assert.deepEqual(first.keptTexts(), ['Earlier', 'Said.', 'A slow question', '']);
  first.ports[0].say({ type: 'text', text: 'Half an answer' });
  await first.settle();
  // The browser goes down: nothing more is written.
  const crashed = await withChat({ saved: first.kept() });
  assert.match(crashed.text(crashed.logBox()), /You: A slow questionEasel: Stopped\.Ask again$/);
  // Read once as stopped, it is not taken for one still being answered later.
  assert.deepEqual(crashed.kept().messages.at(-1), { role: 'assistant', text: '', stopped: true, id: first.kept().messages.at(-1).id });

  // The page is closed or loaded again: what had arrived is kept too.
  first.leave();
  const back = await withChat({ saved: first.kept() });
  assert.match(back.text(back.logBox()), /You: A slow questionEasel: Half an answerStopped\.Ask again$/);
  assert.equal(back.kept().messages.length, 4);
  back.find(back.logBox(), 'button', 'Ask again').click();
  await back.settle();
  assert.equal(back.ports[0].asked.message, 'A slow question');
  assert.equal(back.find(back.logBox(), 'button', 'Ask again'), null, 'only the last answer offers it');
  assert.equal(back.doc.activeElement, back.field());
  await back.answer(0, 'Whole.');
  assert.deepEqual(back.keptTexts(), ['Earlier', 'Said.', 'A slow question', 'Half an answer', 'A slow question', 'Whole.']);
});

test('what 1.2.0 kept is read as it was: no ids, nothing open', async () => {
  const saved = { sessionId: 's1', messages: [...pair('One', 'Two'), { role: 'user', text: 'Three' }, { role: 'assistant', text: '', error: 'The answer was cut off. Ask again.' }] };
  const page = await withChat({ saved });
  assert.deepEqual(page.kept(), saved);
  assert.equal(page.text(page.logBox()), 'You: OneEasel: TwoYou: ThreeEasel: The answer was cut off. Ask again.');
  await page.ask('Four');
  await page.answer(0, 'Five');
  assert.deepEqual(page.keptTexts(), ['One', 'Two', 'Three', '', 'Four', 'Five']);
});

test('two tabs that finish at the same moment keep both exchanges, whether or not one has heard of the other', async () => {
  const page = await withChat({ saved: { sessionId: 's', messages: pair('Earlier', 'Said.') } });
  await page.ask('Question one');
  // The other tab wrote its whole conversation over this tab's, and this tab has not been told.
  page.localStorage.setItem(KEPT, JSON.stringify({ sessionId: 's', messages: [...pair('Earlier', 'Said.'), ...pair('Question two', 'Answer two')] }));
  await page.answer(0, 'Answer one');
  assert.deepEqual(page.keptTexts(), ['Earlier', 'Said.', 'Question two', 'Answer two', 'Question one', 'Answer one']);
  // The other way round: the other tab added to what this one had begun. The answer goes under its own question.
  await page.ask('Question three');
  page.localStorage.setItem(KEPT, JSON.stringify({ ...page.kept(), messages: [...page.kept().messages, ...pair('Question four', 'Answer four')] }));
  await page.answer(1, 'Answer three');
  assert.deepEqual(page.keptTexts().slice(-4), ['Question three', 'Answer three', 'Question four', 'Answer four']);
  assert.equal(page.kept().messages.some((m) => m.pending), false);
});

test('an answer being written in another tab is shown as that, and goes on to its end', async () => {
  const page = await withChat();
  const asked = { role: 'user', text: 'Asked there', id: 'x' };
  await page.otherTab(KEPT, { sessionId: null, messages: [asked, { role: 'assistant', text: '', pending: true, id: 'x' }] });
  assert.equal(page.text(page.logBox()), 'You: Asked thereEasel: Answering in another tab…');
  // A question here meanwhile leaves it open.
  await page.ask('Asked here');
  await page.answer(0, 'Answered here.');
  assert.equal(page.kept().messages[1].pending, true);
  await page.otherTab(KEPT, { sessionId: 's', messages: [asked, { role: 'assistant', text: 'Answered there.', id: 'x' }, ...page.kept().messages.slice(2)] });
  assert.equal(page.text(page.logBox()), 'You: Asked thereEasel: Answered there.You: Asked hereEasel: Answered here.');
});

test('an erased conversation is not brought back: not by the answer, not by leaving the page, not by the next question', async () => {
  const saved = { sessionId: 's1', messages: pair('My earlier question', 'Earlier answer.') };
  // The keys are gone and nobody has told this tab yet.
  const page = await withChat({ saved });
  await page.ask('Am I failing BIO?');
  page.localStorage.removeItem(KEPT);
  page.leave();
  assert.equal(page.localStorage.getItem(KEPT), null);
  await page.answer(0, 'No.');
  assert.equal(page.localStorage.getItem(KEPT), null);
  assert.doesNotMatch(page.text(page.logBox()), /earlier question|failing/);
  // Between two questions.
  const idle = await withChat({ saved });
  idle.localStorage.removeItem(KEPT);
  await idle.ask('A new question');
  assert.deepEqual(idle.keptTexts(), ['A new question', '']);
  assert.equal(idle.ports[0].asked.sessionId, null);
});

test('"New chat" in the middle of an answer leaves nothing of it', async () => {
  const page = await withChat({ saved: { sessionId: 's1', messages: pair('One', 'Two') } });
  await page.ask('Three');
  page.find(page.panel(), 'button', 'New chat').click();
  await page.settle();
  assert.deepEqual(page.kept(), { sessionId: null, messages: [] });
  await page.ask('Four');
  await page.answer(1, 'Five');
  assert.deepEqual(page.keptTexts(), ['Four', 'Five']);
});

test('a browser that keeps nothing: the conversation goes on, on this page alone', async () => {
  const page = await withChat({ before: (p) => { p.localStorage.setItem = () => { throw new Error('QuotaExceededError'); }; } });
  await page.ask('One');
  await page.answer(0, 'Two');
  await page.ask('Three');
  await page.answer(1, 'Four');
  assert.equal(page.text(page.logBox()), 'You: OneEasel: TwoYou: ThreeEasel: Four');
  assert.equal(page.ports[1].asked.history.length, 2);
});

test('an answer that ends with nothing in it says so', async () => {
  const page = await withChat();
  await page.ask('What is due?');
  page.ports[0].say({ type: 'text', text: 'Let me look.' });
  page.ports[0].say({ type: 'tool', text: 'Reading a file' });
  await page.answer(0);
  assert.equal(page.text(page.logBox()), 'You: What is due?Easel: Claude didn’t respond. Ask again.');
  assert.equal(page.kept().messages[1].error, 'Claude didn’t respond. Ask again.');
});

test('the keyboard goes to the question field after a suggested question, after Send, and after Stop', async () => {
  const page = await withChat();
  const suggestion = page.logBox().querySelector('.chat-suggest button');
  suggestion.focus();
  suggestion.click();
  await page.settle();
  assert.equal(page.ports.length, 1);
  assert.equal(page.doc.activeElement, page.field());
  const send = page.panel().querySelector('button.send');
  send.focus();
  send.click(); // Stop
  await page.settle();
  assert.equal(page.ports[0].disconnected, true);
  assert.equal(page.doc.activeElement, page.field());
  page.field().value = 'Another';
  send.focus();
  send.click(); // Send
  await page.settle();
  assert.equal(page.ports[1].asked.message, 'Another');
  assert.equal(page.doc.activeElement, page.field(), 'not on Send, which is Stop now');
  // A drawing that takes nothing away from the keyboard does not take the keyboard either.
  page.$('refresh').focus();
  await page.answer(1, 'Done.');
  assert.equal(page.doc.activeElement, page.$('refresh'));
});

test('where the chat lies over the page: the page is out of reach, Escape closes it from anywhere, and so does a click beside it', async () => {
  const page = await withChat({ narrow: true, open: false, before: (p) => p.localStorage.setItem('cm.chatOpen', 'true') });
  const inert = () => ['.skip', '.bar', '.wrap'].map((s) => page.doc.querySelector(s)).filter(Boolean).map((el) => Boolean(el.inert));
  const scrim = () => page.doc.querySelector('.chat-scrim');
  // Left open on a wide window, it does not open by itself over the page.
  assert.equal(page.panel().hidden, true);
  assert.equal(scrim().hidden, true);
  page.$('ask').click();
  await page.settle();
  assert.equal(inert().every(Boolean), true);
  assert.equal(page.panel().getAttribute('aria-modal'), 'true');
  assert.equal(scrim().hidden, false);
  // From anywhere: a toast, say, that is still up.
  const elsewhere = page.doc.createElement('button');
  page.doc.body.append(elsewhere);
  elsewhere.focus();
  elsewhere.fire('keydown', { key: 'Escape' });
  await page.settle();
  assert.equal(page.panel().hidden, true);
  assert.equal(inert().some(Boolean), false);
  page.$('ask').click();
  await page.settle();
  scrim().click();
  await page.settle();
  assert.equal(page.panel().hidden, true);
  assert.equal(scrim().hidden, true);
  assert.equal(page.doc.activeElement, page.$('ask'));

  // Beside the page nothing is out of reach, and an open chat comes back with the page.
  const wide = await withChat({ open: false, before: (p) => p.localStorage.setItem('cm.chatOpen', 'true') });
  assert.equal(wide.panel().hidden, false);
  assert.equal(wide.doc.querySelector('.wrap').inert, false);
  assert.equal(wide.doc.querySelector('.chat-scrim').hidden, true);
});

test('the page makes room at exactly the widths where the chat does not lie over it', () => {
  const script = read('pages/dashboard.js');
  const css = read('pages/dashboard.css');
  const covers = Number(/const covers = window\.matchMedia\('\(max-width: (\d+)px\)'\)/.exec(script)[1]);
  const room = [...css.matchAll(/@media \(min-width: (\d+)px\) \{\s*body:has\(\.chat:not\(\[hidden\]\)\) \{ padding-right: (\d+)px; \}/g)];
  assert.equal(room.length, 1);
  assert.equal(Number(room[0][1]), covers + 1);
  assert.ok(covers + 1 - Number(room[0][2]) - 40 >= 560, 'at least 560px of page between its margins');
  // The place the messages rise from (see toast() in dashboard.js) stands in the middle of that page, not under the panel.
  assert.match(css, /body:has\(\.chat:not\(\[hidden\]\)\) > \.toasts \{ left: calc\(50% - 206px\); max-width: calc\(100% - 444px\); \}/);
  assert.match(script, /document\.body\.append\(place = h\('div', \{ class: 'toasts'[^}]*\}\)\)/);
});
