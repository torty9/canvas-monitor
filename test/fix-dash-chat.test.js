// Ask Easel on the real page scripts: what Return and Stop do while an answer arrives, what the
// panel says when it cannot answer, where the keyboard goes, and two tabs sharing one conversation.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dashboardPage, course, iso, plain, DAY } = require('./support/dashboard-page');

const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const hw = (id, days) => ({ id, name: 'Homework ' + id, due_at: iso(NOW + days * DAY) });
const LONG = 'Grading. Homework is 100% of the grade. ' + 'Attendance is expected at every meeting of the class. '.repeat(12);

// A dashboard whose AI is as the test says: `ai` is what the student chose in Settings (kept in
// storage), `status` what the background script answers when asked whether AI can be reached.
async function withChat({ ai = { on: true }, status = { on: true, connected: true, provider: 'claude' }, narrow = false, before } = {}) {
  const page = dashboardPage({ now: NOW, narrow });
  await page.setCanvas('https://school.instructure.com');
  await page.accept({ snapshot: [course(1, 'BIO 110C', [hw(11, 2)], { score: 85 })], announcements: [], events: [], warnings: [] });
  await page.saveSyllabus(1, 'BIO 110C', LONG);
  page.ai = { kept: ai, status };
  await page.storage.kept.set('ai', ai);
  page.worker = async (m) => (m.type === 'sync' ? { ok: true, error: null } : m.type === 'ai-status' ? page.ai.status : { ok: false });
  if (before) before(page);
  assert.deepEqual(page.start(), []);
  await page.settle();
  page.panel = () => page.doc.querySelector('.chat');
  // What is seen of the conversation: without the hidden "You:" and "Easel:" before each message.
  page.log = () => page.text(page.panel().querySelector('.chat-log')).replace(/(You|Easel): /g, '');
  page.field = () => page.panel().querySelector('textarea');
  // What the student changes in Settings reaches an open dashboard through storage.
  page.setAi = async (kept, answer) => {
    page.ai.status = answer;
    await page.storage.kept.set('ai', kept);
    await page.changed(['easel.ai']);
  };
  page.ask = async (text) => { page.field().value = text; page.field().fire('keydown', { key: 'Enter' }); await page.settle(); };
  return page;
}
const key = (page, k) => { page.doc.activeElement.fire('keydown', { key: k }); return page.settle(); };

test('Ask Easel: Return leaves a running answer alone, only Stop stops it, and a finished answer is read out once', async () => {
  const page = await withChat();
  page.$('ask').click();
  await page.settle();
  assert.equal(page.doc.activeElement, page.field(), 'the question field takes the keyboard');
  // The log is not a live region: it is drawn again with every piece of an answer.
  assert.equal(page.panel().querySelector('.chat-log').getAttribute('aria-live'), null);

  await page.ask('What is due this week?');
  assert.equal(page.ports.length, 1);
  assert.equal(page.ports[0].asked.message, 'What is due this week?');
  page.ports[0].say({ type: 'text', text: 'Homework 11 is due on' });
  await page.settle();
  assert.equal(page.log(), 'What is due this week?Homework 11 is due on');
  await page.advance(100);
  assert.doesNotMatch(page.text(page.$('say')), /Homework 11/, 'nothing is read out while it is still coming');

  // The next question is typed while the first answer is still being written, and Return is pressed.
  await page.ask('And next week?');
  assert.equal(page.ports[0].disconnected, false, 'the answer goes on');
  assert.equal(page.ports.length, 1);
  assert.equal(page.field().value, 'And next week?', 'what was typed is kept');
  assert.doesNotMatch(page.log(), /Stopped/);

  // The answer comes to its end and is said once, whole.
  page.ports[0].say({ type: 'text', text: ' Saturday.' });
  page.ports[0].say({ type: 'done' });
  page.ports[0].end();
  await page.settle();
  await page.advance(100);
  assert.equal(page.log(), 'What is due this week?Homework 11 is due on Saturday.');
  assert.equal(page.text(page.$('say')), 'Answer: Homework 11 is due on Saturday.');

  // Now Return sends, and the Stop button is what stops.
  await page.ask('And next week?');
  assert.equal(page.ports.length, 2);
  assert.equal(page.field().value, '');
  page.ports[1].say({ type: 'text', text: 'Next week' });
  await page.settle();
  const send = page.panel().querySelector('button.send');
  assert.equal(send.getAttribute('aria-label'), 'Stop');
  send.click();
  await page.advance(100);
  assert.equal(page.ports[1].disconnected, true);
  assert.match(page.log(), /Next weekStopped\.Ask again$/);
  assert.equal(send.getAttribute('aria-label'), 'Send');
});

test('Ask Easel says why it cannot answer, under a conversation too, and tells "off" from "cannot be reached"', async () => {
  const page = await withChat({ before: (p) => p.localStorage.setItem('cm.chat', JSON.stringify({ sessionId: 's1', messages: [{ role: 'user', text: 'What is due?' }, { role: 'assistant', text: 'Homework 11.' }] })) });
  page.$('ask').click();
  await page.settle();
  assert.equal(page.log(), 'What is due?Homework 11.');
  assert.equal(page.panel().querySelector('form').hidden, false);

  // AI is turned off in Settings while the conversation is on screen.
  await page.setAi({ on: false }, { on: false, connected: true, provider: 'claude' });
  assert.equal(page.panel().querySelector('form').hidden, true);
  assert.match(page.log(), /^What is due\?Homework 11\.Ask Easel is off\..*Turn on AI$/);
  assert.equal(page.find(page.panel(), 'a', 'Turn on AI').href, 'settings.html#ai');

  // AI is on, but what it runs on does not answer (signed out, removed, a sign-in that ran out).
  await page.setAi({ on: true, provider: 'chatgpt' }, { on: true, connected: false, provider: 'chatgpt' });
  assert.equal(page.panel().querySelector('form').hidden, true);
  assert.match(page.log(), /^What is due\?Homework 11\.Ask Easel can’t reach ChatGPT right now\.AI is on, but ChatGPT may need to be signed in or set up again\.Check AI in Settings$/);
  assert.doesNotMatch(page.text(page.panel()), /is off|Turn on AI/);
  assert.equal(page.find(page.panel(), 'a', 'Check AI in Settings').href, 'settings.html#ai');
  // The class card speaks of the same thing in the same way.
  page.$('tab-classes').click();
  await page.settle();
  assert.match(page.text(page.$('app').querySelector('.card')), /Easel can’t reach ChatGPT right now, so this grade isn’t calculated\. Check AI in Settings/);
  assert.doesNotMatch(page.text(page.$('app').querySelector('.card')), /Turn on AI/);

  // Back again: the field returns and the note goes.
  await page.setAi({ on: true }, { on: true, connected: true, provider: 'claude' });
  assert.equal(page.panel().querySelector('form').hidden, false);
  assert.equal(page.log(), 'What is due?Homework 11.');

  // With no conversation yet the same two notes stand alone.
  const fresh = await withChat({ ai: { on: true }, status: { on: true, connected: false, provider: 'claude' } });
  fresh.$('ask').click();
  await fresh.settle();
  assert.match(fresh.log(), /^Ask Easel can’t reach Claude right now\.AI is on, but Claude may need to be signed in or set up again\./);
  const off = await withChat({ ai: { on: false }, status: { on: false } });
  off.$('ask').click();
  await off.settle();
  assert.match(off.log(), /^Ask Easel is off\./);
});

test('Ask Easel with AI off: the keyboard goes into the panel and Escape closes it, on a wide window and on a phone', async () => {
  const page = await withChat({ ai: { on: false }, status: { on: false } });
  page.$('ask').focus();
  page.$('ask').click();
  await page.settle();
  assert.equal(page.panel().hidden, false);
  assert.equal(page.field().disabled, true);
  assert.equal(page.text(page.doc.activeElement), 'Turn on AI', 'the first thing that can be used in the panel');
  await key(page, 'Escape');
  assert.equal(page.panel().hidden, true);
  assert.equal(page.doc.activeElement, page.$('ask'));
  // With the keyboard nowhere, or still on the button, Escape closes it as well.
  for (const where of ['ask', 'body']) {
    page.$('ask').click();
    await page.settle();
    if (where === 'ask') page.$('ask').focus(); else page.doc.activeElement = page.doc.body;
    await key(page, 'Escape');
    assert.equal(page.panel().hidden, true, where);
  }
  // Working somewhere else on a wide page, Escape is not the chat's.
  page.$('ask').click();
  await page.settle();
  page.$('app').querySelector('button.link').focus();
  await key(page, 'Escape');
  assert.equal(page.panel().hidden, false);
  // Nor while a sheet is open over it.
  page.$('app').querySelector('button.link').click();
  await page.settle();
  page.doc.activeElement = page.doc.body;
  await key(page, 'Escape');
  assert.equal(page.panel().hidden, false);

  // A phone: the panel fills the screen and the page behind is out of reach.
  const phone = await withChat({ ai: { on: false }, status: { on: false }, narrow: true });
  phone.$('ask').click();
  await phone.settle();
  assert.equal(phone.doc.querySelector('.bar').inert, true);
  assert.equal(phone.doc.querySelector('.wrap').inert, true);
  assert.ok(phone.panel().contains(phone.doc.activeElement), 'the keyboard is inside the panel');
  await key(phone, 'Escape');
  assert.equal(phone.panel().hidden, true);
  assert.equal(phone.doc.querySelector('.bar').inert, false);
});

test('Ask Easel: a link in an answer is found without searching a long line of brackets from each one', () => {
  const page = dashboardPage({ now: NOW });
  page.start();
  const inline = page.run('mdInline');
  const started = process.hrtime.bigint();
  assert.equal(inline('['.repeat(100000)).length, 1);
  assert.equal(inline('[a'.repeat(50000)).length, 1);
  const ms = Number(process.hrtime.bigint() - started) / 1e6;
  assert.ok(ms < 2000, `took ${Math.round(ms)} ms`);
  // What an answer really holds is read as before.
  const parts = inline('See **Homework 11** in [the list](https://example.org/x) or `here`.');
  assert.deepEqual([...parts].map((p) => (typeof p === 'string' ? p : `<${p.tagName.toLowerCase()}>${p.textContent}`)), ['See ', '<strong>Homework 11', ' in ', 'the list (https://example.org/x)', ' or ', '<code>here', '.']);
});

test('two tabs of Easel: hidden classes and the conversation are not written over from an old copy', async () => {
  const page = await withChat();
  page.$('ask').click();
  await page.settle();

  // The other tab hides a class: this one follows at once.
  await page.otherTab('cm.hiddenCourses', [1]);
  assert.deepEqual(page.rows(), []);
  assert.equal(page.find(page.$('app'), '.chip', 'BIO 110C').getAttribute('aria-pressed'), 'false');
  // The other tab hides another one, and this tab's next press is made on top of that, not instead of it.
  page.localStorage.setItem('cm.hiddenCourses', JSON.stringify([1, 2]));
  page.find(page.$('app'), '.chip', 'BIO 110C').click();
  await page.settle();
  assert.deepEqual(JSON.parse(page.localStorage.getItem('cm.hiddenCourses')), [2]);
  assert.deepEqual(page.rows(), ['Homework 11']);

  // The other tab goes on with the conversation: this one shows it.
  await page.otherTab('cm.chat', { sessionId: 's1', messages: [{ role: 'user', text: 'From the other tab' }, { role: 'assistant', text: 'Answered there.' }] });
  assert.equal(page.log(), 'From the other tabAnswered there.');
  // A question here is added to that conversation.
  await page.ask('And here?');
  assert.deepEqual(plain(page.ports[0].asked.history).map((m) => m.text), ['From the other tab', 'Answered there.']);
  // While its answer is coming, the other tab writes again. Neither exchange is lost.
  await page.otherTab('cm.chat', { sessionId: 's1', messages: [{ role: 'user', text: 'From the other tab' }, { role: 'assistant', text: 'Answered there.' }, { role: 'user', text: 'One more there' }, { role: 'assistant', text: 'Done there.' }] });
  page.ports[0].say({ type: 'text', text: 'Answered here.' });
  page.ports[0].say({ type: 'done' });
  page.ports[0].end();
  await page.settle();
  assert.deepEqual(JSON.parse(page.localStorage.getItem('cm.chat')).messages.map((m) => m.text), ['From the other tab', 'Answered there.', 'One more there', 'Done there.', 'And here?', 'Answered here.']);
  assert.equal(page.log(), 'From the other tabAnswered there.One more thereDone there.And here?Answered here.');
});

test('Erase everything in another tab while an answer is coming: nothing of the conversation, the aimed-for grades or the hidden classes comes back', async () => {
  const page = await withChat({ before: (p) => {
    p.localStorage.setItem('cm.chat', JSON.stringify({ sessionId: 's1', messages: [{ role: 'user', text: 'My earlier question' }, { role: 'assistant', text: 'Earlier answer.' }] }));
    p.localStorage.setItem('cm.targets', JSON.stringify({ 1: 93 }));
    p.localStorage.setItem('cm.hiddenCourses', JSON.stringify([2]));
  } });
  page.$('ask').click();
  await page.settle();
  await page.ask('Am I failing BIO?');
  // Settings removes the page's own keys first, then the background script stops the answer, saying it was an erase.
  for (const k of ['cm.chat', 'cm.targets', 'cm.hiddenCourses']) await page.otherTabRemoves(k);
  page.ports[0].say({ type: 'error', message: 'Everything Easel kept was just erased, so this answer was stopped.', erased: true });
  page.ports[0].end();
  await page.settle();
  for (const k of ['cm.chat', 'cm.targets', 'cm.hiddenCourses']) assert.equal(page.localStorage.getItem(k), null, k);
  assert.equal(page.log().includes('My earlier question'), false);
  // What this tab remembered is gone too: the next change here writes only itself, not the erased choices with it.
  assert.equal(await page.run('targets.size'), 0);
  page.find(page.$('app'), '.chip', 'BIO 110C').click();
  await page.settle();
  assert.deepEqual(JSON.parse(page.localStorage.getItem('cm.hiddenCourses')), [1]);
  // The next question starts a conversation of its own: no session from before the erase is picked up again.
  await page.ask('A new question');
  assert.equal(plain(page.ports[1].asked).sessionId, null);
  assert.deepEqual(plain(page.ports[1].asked.history), []);
});
