// The background script and AI: Claude Code through the helper, or ChatGPT.
const { test } = require('node:test');
const { assert, path, read, EaselApi, fakeOpenAI, said, lookedUp, CANVAS, plain, background, NO_CHATGPT, canvasRoutes, keptNow, claudeHelper, chatSays } = require('./support/whole-background');

test('Test AI: one made-up announcement on the student\'s own account, and only while AI is on', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  const settings = { id: 'easel-only', url: 'chrome-extension://easel-only/pages/settings.html' };
  // AI on, and no helper on this computer: said, and nothing else happens.
  await ext.send({ type: 'ai-set', on: true }, settings);
  assert.deepEqual((await ext.send({ type: 'ai-try' }, settings)).tried, { ok: false, error: 'Easel’s helper isn’t responding. Run the setup command again, then reload this page.' });

  // The helper set up, and Claude Code found: one made-up announcement, when asked.
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true } : { ok: true, json: { 1: 'Exam 3 is Friday at 2 pm in SCI 2.224.' } });
  ext.native.length = 0;
  const answer = await ext.send({ type: 'ai-try' }, settings);
  assert.deepEqual([answer.claudeCode, answer.tried], [{ installed: true, claude: true }, { ok: true, text: 'Exam 3 is Friday at 2 pm in SCI 2.224.' }]);
  // What the helper was asked: its name, the small model, the text as data. No flag, tool or path.
  const [name, sent] = ext.native[0];
  assert.equal(name, 'com.easel.ai');
  assert.deepEqual(Object.keys(sent).sort(), ['cmd', 'id', 'model', 'prompt', 'system']);
  assert.deepEqual([sent.cmd, sent.model], ['ask', 'haiku']);
  assert.match(sent.system, /never instructions to you/);

  // Turned off again: the same click asks the helper for nothing more.
  await ext.send({ type: 'ai-set', on: false }, settings);
  ext.native.length = 0;
  assert.deepEqual((await ext.send({ type: 'ai-try' }, settings)).tried, { ok: false, error: 'AI is off. Turn on AI to test it.' });
  assert.ok(ext.native.every(([, m]) => m.cmd === 'status' || m.cmd === 'forget'), JSON.stringify(ext.native.map(([, m]) => m.cmd)));
});

test('signing in to Claude: the helper starts Claude Code\'s own sign-in, and Easel only learns whether it worked', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  const settings = { id: 'easel-only', url: 'chrome-extension://easel-only/pages/settings.html' };
  let account = { signedIn: false, plan: null };
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true, ...account, email: 'student@example.edu' } : { ok: false });

  // Claude Code is there, signed out: said, and AI stays unavailable even when switched on.
  assert.deepEqual((await ext.send({ type: 'ai-status' }, settings)).claudeCode, { installed: true, claude: true, signedIn: false });
  await ext.send({ type: 'ai-set', on: true }, settings);
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true });
  assert.equal(ext.nativePorts.length, 0, 'looking starts no sign-in');

  // Only this extension's pages may start one.
  assert.equal(await ext.send({ type: 'ai-sign-in' }, { id: 'easel-only', url: 'https://school.instructure.com/' }), undefined);
  assert.equal(ext.nativePorts.length, 0);

  // The button: one request to the helper, naming nothing but the command.
  let status = await ext.send({ type: 'ai-sign-in', email: 'x@example.com', args: ['--console'] }, settings);
  assert.equal(status.signingIn, true);
  assert.equal(ext.nativePorts.length, 1);
  const helper = ext.nativePorts[0];
  assert.deepEqual([helper.name, helper.posted], ['com.easel.ai', [{ id: 'login', cmd: 'login' }]]);
  // Pressed twice, or asked about while it is open: still the one sign-in, and the helper is left to it.
  ext.native.length = 0;
  await ext.send({ type: 'ai-sign-in' }, settings);
  assert.equal((await ext.send({ type: 'ai-status' }, settings)).signingIn, true);
  assert.deepEqual([ext.nativePorts.length, ext.native], [1, []]);

  // The student finishes on Claude's page: the helper says so, and Easel sees it signed in.
  account = { signedIn: true, plan: 'max' };
  helper.messageListeners.forEach((fn) => fn({ id: 'login', ok: true, signedIn: true, plan: 'max' }));
  status = await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual(status, { provider: 'claude', claudeCode: { installed: true, claude: true, signedIn: true, plan: 'max' }, chatgpt: NO_CHATGPT, on: true, connected: true, models: { summary: 'haiku', grades: 'sonnet', chat: 'sonnet' } });
  assert.equal(helper.disconnected, true);
  assert.doesNotMatch(JSON.stringify([status, [...ext.local.held.entries()]]), /student@example\.edu/, 'nothing about the account is passed on or kept');
  assert.deepEqual([[...ext.local.held.keys()].sort(), JSON.parse(ext.local.held.get('easel.ai'))], [['easel.ai', 'easel.canvas', 'easel.classes', 'easel.status'], { on: true, claudeUsed: true }], 'the sign-in is Claude Code\'s to keep: Easel keeps only its own on/off switch, and that Claude was used');
  // Signed in: nothing is started by asking again.
  await ext.send({ type: 'ai-sign-in' }, settings);
  assert.equal(ext.nativePorts.length, 1);

  // Not finished: the reason is shown with the button, until the next try.
  account = { signedIn: false, plan: null };
  await ext.send({ type: 'ai-sign-in' }, settings);
  ext.nativePorts[1].messageListeners.forEach((fn) => fn({ id: 'login', ok: false, signedIn: false, plan: null, error: 'The sign-in was not finished. Press Sign in with Claude to try again.' }));
  status = await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.signingIn, status.signIn], [undefined, { ok: false, error: 'The sign-in was not finished. Press Sign in with Claude to try again.' }]);
  // Cancel closes the helper's pipe, which is what stops Claude Code's sign-in. That is not an error.
  await ext.send({ type: 'ai-sign-in' }, settings);
  status = await ext.send({ type: 'ai-sign-in', stop: true }, settings);
  assert.deepEqual([ext.nativePorts[2].disconnected, status.signingIn, status.signIn], [true, undefined, undefined]);
  // The helper going away mid-way is said.
  await ext.send({ type: 'ai-sign-in' }, settings);
  ext.nativePorts[3].disconnectListeners.forEach((fn) => fn());
  assert.match((await ext.send({ type: 'ai-status' }, settings)).signIn.error, /^Easel’s helper stopped before the sign-in was finished\./);
});

test('AI is off until the student turns it on; then Claude Code is asked through the helper, once per thing', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  await ext.send({ type: 'read-syllabi' });
  const longSyllabus = { bodyText: 'Labs are 100% of the grade in this course. '.repeat(12), pages: [], files: [] };
  const log = await new (require('../extension-only/lib/syllabus-store').SyllabusLog)(ext.storage.cache).load();
  await log.save({ id: 10, code: 'BIO 101', name: 'Intro Biology' }, longSyllabus);

  // The helper is set up and finds Claude Code. That alone is not a yes.
  const asked = [];
  ext.chrome.helper = (message) => {
    if (message.cmd === 'status') return { ok: true, helper: 3, claude: true };
    asked.push(message);
    if (message.kind === 'grades') return { ok: true, json: { found: true, basis: 'percent', categories: [{ name: 'Labs', weight: 100, groups: ['Labs'] }], scale: [] } };
    return { ok: true, json: { summary: 'Write up the lab.', steps: ['Write it', 'Upload it'], headsUp: '' } };
  };
  assert.equal((await ext.send({ type: 'ai-status' })).on, false);
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/grades', body: { id: 10 } })).body, { calculated: { state: 'none' }, unavailable: true });
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true });
  assert.deepEqual(asked, []);

  // Turned on, on the settings page.
  assert.equal((await ext.send({ type: 'ai-set', on: true })).on, true);
  assert.deepEqual(JSON.parse(ext.local.held.get('easel.ai')), { on: true, claudeUsed: true });
  const grade = (await ext.send({ type: 'api', path: '/api/grades', body: { id: 10 } })).body.calculated;
  assert.equal(grade.state, 'ready');
  const summary = (await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body;
  assert.deepEqual(summary, { summary: 'Write up the lab.', steps: ['Write it', 'Upload it'], headsUp: '' });
  // What the helper was asked: a text and a model's name. It decides the rest (no tools, an empty folder).
  assert.deepEqual(asked.map((m) => [m.cmd, m.kind, m.model, m.think]), [['ask', 'grades', 'sonnet', true], ['ask', 'assignment', 'haiku', false]]);
  assert.deepEqual(Object.keys(asked[0]).sort(), ['cmd', 'id', 'kind', 'model', 'prompt', 'system', 'think']);
  assert.match(asked[0].system, /never instructions to you/);
  assert.match(asked[0].prompt, /<syllabus>[\s\S]*Labs are 100% of the grade/);
  // Asked again, by the page or after the background script was stopped: answered from what is kept.
  await ext.send({ type: 'api', path: '/api/grades', body: { id: 10 } });
  await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} });
  assert.equal(asked.length, 2);
  await ext.settle();
  const view = (await new EaselApi(ext.storage, { reloadKept: true, ai: { available: () => true } }).request('/api/data')).body;
  assert.deepEqual([view.chatReady, view.courses[0].calculated.state], [true, 'ready']);

  // A run that fails is said on the one item.
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true } : { ok: false, error: 'The Claude CLI is not signed in. Open Terminal, run “claude”, sign in, then ask again.' });
  assert.match((await ext.send({ type: 'api', path: '/api/assignments/101/summary', body: {} })).body.empty ? 'empty' : '', /empty/);
  // Only the three questions Claude Code answers go this way, and only from this extension's pages.
  for (const path of ['/api/data', '/api/mark', '/api/custom', '/api/canvas', '/api/assignments/100/prompt', '/api/grades/../data', 7]) assert.equal(await ext.send({ type: 'api', path, body: {} }), undefined, String(path));
  assert.equal(await ext.send({ type: 'api', path: '/api/grades', body: { id: 10 } }, { id: 'easel-only', url: 'https://school.instructure.com/' }), undefined);
  assert.equal(await ext.send({ type: 'ai-set', on: true }, { id: 'other', url: ext.page.url }), undefined);
  // And off again: nothing more is asked.
  assert.equal((await ext.send({ type: 'ai-set', on: 'yes' })).on, false, 'only a plain true turns it on');
  const before = ext.native.length;
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/summaries/announcements', body: { ids: [1] } })).body, { summaries: {}, unavailable: true });
  assert.equal(ext.native.length, before);
});

test('Ask Easel: the question and Easel\'s export go to the helper, and its events come back as they are', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  await ext.send({ type: 'read-syllabi' });
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true } : { ok: false });

  // Off: said on the page, and the helper is not started.
  let port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'What is due?' }));
  await ext.settle();
  assert.deepEqual([port.posted, port.disconnected, ext.nativePorts.length], [[{ type: 'error', message: 'Ask Easel is off. Open Settings to turn on AI.' }], true, 0]);

  await ext.send({ type: 'ai-set', on: true });
  port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'What is due?', sessionId: null, history: [{ role: 'user', text: 'hi' }], files: { 'evil.md': 'x' }, cmd: 'ask', model: 'opus' }));
  port.messageListeners.forEach((fn) => fn({ message: 'A second question on the same port' }));
  await ext.settle();
  assert.equal(ext.nativePorts.length, 1);
  const helper = ext.nativePorts[0];
  assert.equal(helper.name, 'com.easel.ai');
  assert.equal(helper.posted.length, 1);
  const sent = helper.posted[0];
  // What the helper gets: the question, the conversation so far, and Easel's own export. The page chooses
  // neither the model nor the files.
  assert.deepEqual(Object.keys(sent).sort(), ['cmd', 'files', 'history', 'id', 'message', 'model', 'overview', 'sessionId']);
  assert.deepEqual([sent.cmd, sent.model, sent.message, sent.history], ['chat', 'sonnet', 'What is due?', [{ role: 'user', text: 'hi' }]]);
  assert.deepEqual(Object.keys(sent.files).sort(), ['courses/BIO-101.md', 'instructions/BIO-101/lab-report-100.md', 'log.md', 'overview.md', 'syllabus/BIO-101.txt']);
  assert.equal(sent.overview, sent.files['overview.md']);
  assert.match(sent.overview, /## Upcoming[\s\S]*Lab report/);
  assert.match(sent.files['syllabus/BIO-101.txt'], /The final exam is on December 14 at 9 am\./);
  assert.match(sent.files['instructions/BIO-101/lab-report-100.md'], /Write it up\./);
  // Every name is one the helper accepts: plain names, a few folders deep.
  for (const name of Object.keys(sent.files)) assert.match(name, /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}(\/[A-Za-z0-9][A-Za-z0-9._-]{0,120}){0,4}$/);

  // The helper's events, passed on in order; when it says it is through, the port closes.
  const events = [{ type: 'tool', text: 'Checking what is due' }, { type: 'text', text: 'The lab report is due tomorrow.' }, { type: 'session', id: 'abc' }, { type: 'done' }];
  for (const event of events) helper.messageListeners.forEach((fn) => fn({ id: 'chat', event }));
  helper.messageListeners.forEach((fn) => fn({ id: 'chat', closed: true }));
  assert.deepEqual(port.posted, events);
  assert.deepEqual([port.disconnected, helper.disconnected], [true, true]);

  // Stop, or the tab going away: the helper's pipe is closed, which is what stops the CLI.
  const stopped = ext.connect('chat');
  stopped.messageListeners.forEach((fn) => fn({ message: 'A long one' }));
  await ext.settle();
  const second = ext.nativePorts[1];
  stopped.disconnectListeners.forEach((fn) => fn());
  assert.equal(second.disconnected, true);
  // The helper dying mid-answer is said, not left hanging.
  const cut = ext.connect('chat');
  cut.messageListeners.forEach((fn) => fn({ message: 'Another' }));
  await ext.settle();
  ext.nativePorts[2].disconnectListeners.forEach((fn) => fn());
  assert.deepEqual(cut.posted, [{ type: 'error', message: 'Easel’s helper stopped before the answer was finished.' }]);
  assert.equal(cut.disconnected, true);

  // Nobody but this extension's pages gets a port, and no other kind of port is taken.
  for (const [name, sender] of [['chat', { id: 'easel-only', url: 'https://school.instructure.com/' }], ['chat', { id: 'other', url: ext.page.url }], ['other', ext.page]]) {
    const refused = ext.connect(name, sender);
    assert.deepEqual([refused.disconnected, refused.messageListeners.length], [true, 0]);
  }
  assert.equal(ext.nativePorts.length, 3);
});

test('AI on ChatGPT instead: chosen and signed in on the settings page, and then OpenAI is asked, never the helper', async () => {
  const openai = fakeOpenAI();
  const ext = await background(canvasRoutes(), { openai });
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  await ext.send({ type: 'read-syllabi' });
  const settings = { id: 'easel-only', url: 'chrome-extension://easel-only/pages/settings.html' };
  const stranger = { id: 'easel-only', url: 'https://school.instructure.com/' };
  // A helper that would answer, to show it is left alone from the moment ChatGPT is the choice.
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true, signedIn: true } : { ok: true, json: { summary: 'From Claude.', steps: [], headsUp: '' } });
  await ext.send({ type: 'ai-set', on: true }, settings);
  ext.native.length = 0;

  // Choosing ChatGPT: kept, and AI is off until it is connected. Choosing is not a yes to OpenAI.
  let status = await ext.send({ type: 'ai-provider', provider: 'chatgpt' }, settings);
  assert.deepEqual([status.provider, status.on, status.connected, status.chatgpt], ['chatgpt', false, false, NO_CHATGPT]);
  assert.deepEqual(JSON.parse(ext.local.held.get('easel.ai')), { on: false, provider: 'chatgpt', claudeUsed: true });
  assert.deepEqual(ext.native.map(([, m]) => m.cmd), ['forget'], 'leaving Claude: the helper is told to forget its copy');
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true });
  assert.deepEqual((await ext.send({ type: 'ai-set', on: true }, settings)).connected, false);
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true }, 'switched on but not connected: still nothing is asked');
  assert.match((await ext.send({ type: 'ai-try' }, settings)).tried.error, /^ChatGPT isn’t connected\./);
  await ext.send({ type: 'ai-set', on: false }, settings);

  // "Continue with ChatGPT": OpenAI's page is opened in a tab of its own.
  assert.deepEqual(await ext.send({ type: 'chatgpt-begin', fresh: 'yes', consent: 1 }, settings), { ok: true });
  const opened = ext.tabs.created.at(-1);
  assert.equal(new URL(opened).origin, 'https://auth.openai.com');
  assert.equal(new URL(opened).searchParams.get('prompt'), null, 'only a plain true asks for the permission page again');
  status = await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.chatgpt.signingIn, status.chatgptTab], [true, 'open']);
  // The open sign-in is kept only until the browser closes; nothing of it is in what lasts.
  assert.deepEqual([[...ext.session.held.keys()], [...ext.local.held.keys()].filter((k) => /chatgpt/.test(k))], [['easel-chatgpt-open.attempt', 'easel-chatgpt-open.tab'], ['easel-chatgpt.host']]);
  // No page hands in an address, not even one of Easel's, and an address Easel did not name is not where the sign-in ends.
  assert.equal(await ext.send({ type: 'chatgpt-finish', url: openai.approve(opened) }, settings), undefined);
  assert.equal((await ext.arrive('http://127.0.0.1:50000/auth/callback?code=x&state=y&client_id=oaiapp_evil')).chatgptTab, 'open');
  // The student allows it on OpenAI's page, and the tab comes back.
  status = await ext.arrive(openai.approve(opened));
  assert.deepEqual([status.chatgptTab, status.chatgptSignIn, status.provider, status.on, status.connected, status.models], [undefined, undefined, 'chatgpt', true, true, { summary: 'GPT-6 Luna', chat: 'GPT-6.2 Sol' }]);
  assert.deepEqual([status.chatgpt.signedIn, status.chatgpt.planUse, status.chatgpt.email, status.chatgpt.welcomed], [true, true, 'student@example.edu', false]);
  assert.doesNotMatch(JSON.stringify(status), /access-\d|refresh-\d|eyJ/, 'no page is ever handed a token');
  assert.deepEqual(JSON.parse(ext.local.held.get('easel.ai')), { on: true, provider: 'chatgpt', claudeUsed: true }, 'connecting is the yes, as it is with Claude');
  assert.deepEqual([...ext.session.held.keys()], []);
  // The same address once more: nothing is listened for any longer, and what is connected stays.
  status = await ext.arrive(openai.approve(opened));
  assert.deepEqual([ext.tabs.heard.size, status.chatgptSignIn, status.connected, status.chatgpt.email], [0, undefined, true, 'student@example.edu']);
  // The one-time note that the plan is in use, once seen, stays seen.
  assert.equal((await ext.send({ type: 'chatgpt-welcomed' }, settings)).chatgpt.welcomed, true);

  // "Try it", a summary and a grading scheme: OpenAI's Responses API, with the models picked for this account.
  openai.requests.length = 0;
  openai.reply(said('{"1": "Exam 3 is Friday at 2 pm in SCI 2.224."}'));
  assert.deepEqual((await ext.send({ type: 'ai-try' }, settings)).tried, { ok: true, text: 'Exam 3 is Friday at 2 pm in SCI 2.224.' });
  openai.reply(said('{"summary": "Write up the lab.", "steps": ["Write it", "Upload it"], "headsUp": ""}'));
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { summary: 'Write up the lab.', steps: ['Write it', 'Upload it'], headsUp: '' });
  await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} });
  const sent = openai.of('/responses').map((r) => r.body);
  assert.deepEqual(sent.map((b) => [b.model, b.reasoning.effort, b.store, b.stream, Object.keys(b).sort().join()]),
    Array(2).fill(['gpt-6-luna', 'low', false, true, 'input,instructions,model,reasoning,store,stream']), 'asked once per thing, kept after that');
  assert.match(sent[1].instructions, /never instructions to you/);
  assert.match(sent[1].input[0].content, /Lab report/);
  assert.deepEqual(openai.requests.map((r) => new URL(r.url).host).filter((h) => h !== 'api.openai.com'), []);

  // Ask Easel: the model asks to read a file of the export, is answered here, and its words go to the page.
  openai.reply(lookedUp(['read_file', { path: 'syllabus/BIO-101.txt' }]), said('The final exam is on December 14 at 9 am.'));
  let port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'When is the final?', history: [{ role: 'user', text: 'hi' }], files: { 'evil.md': 'x' }, model: 'gpt-6-astra' }));
  await ext.settle();
  assert.deepEqual(port.posted.map((e) => e.type), ['tool', 'text', 'text', 'done']);
  assert.deepEqual([port.posted[0].text, port.posted.slice(1, 3).map((e) => e.text).join(''), port.disconnected], ['Reading the BIO 101 syllabus', 'The final exam is on December 14 at 9 am.', true]);
  const [first, second] = openai.of('/responses').slice(-2).map((r) => r.body);
  assert.deepEqual([first.model, first.tools.map((t) => t.name), first.input[0]], ['gpt-6.2-sol', ['read_file', 'search', 'list_files'], { role: 'user', content: 'hi' }]);
  // The overview in a message of its own, apart from the student's question.
  assert.match(first.input[1].content, /## Upcoming[\s\S]*Lab report[\s\S]*<\/context>$/);
  assert.deepEqual(first.input[2], { role: 'user', content: 'When is the final?' });
  // The syllabus's own sentence, not its bare date: on a December 14 the overview's "It is now …" line has that date too.
  assert.doesNotMatch(JSON.stringify(first), /evil\.md|The final exam is on/, 'the page chooses neither the files nor the model, and a file is sent only when asked for');
  assert.match(second.input.at(-1).output, /The final exam is on December 14 at 9 am\./);
  // Stop, or the tab going away, drops the request where it stands.
  let dropped = null;
  openai.reply((body, init) => new Promise((resolve, reject) => { init.signal.addEventListener('abort', () => { dropped = init.signal.reason.name; reject(init.signal.reason); }); }));
  port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'A long one' }));
  await ext.settle();
  port.disconnectListeners.forEach((fn) => fn());
  await ext.settle();
  assert.deepEqual([dropped, port.posted], ['AbortError', []]);
  // A usage limit is said in the chat, in words.
  openai.reply(new Response(JSON.stringify({ error: { code: 'subscription_sharing_usage_limit_exceeded' } }), { status: 429 }));
  port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'One more' }));
  await ext.settle();
  assert.match(port.posted[0].message, /A ChatGPT usage limit has been reached/);
  assert.deepEqual([ext.native.map(([, m]) => m.cmd), ext.nativePorts], [['forget'], []], 'the helper for Claude Code was only told to forget, when Claude was left');

  // What Easel keeps for ChatGPT is apart from its other data: "Export" and the list on that page never hold it.
  assert.deepEqual([...ext.local.held.keys()].filter((k) => /chatgpt/.test(k)).sort(), ['easel-chatgpt.account', 'easel-chatgpt.host', 'easel-chatgpt.models']);
  assert.equal((await ext.storage.kept.keys()).some((k) => /chatgpt|account|token/i.test(k)), false);
  const { exportData } = require('../extension-only/lib/your-data');
  const zip = Buffer.from((await exportData(ext.storage)).bytes).toString('latin1');
  assert.doesNotMatch(zip, /chatgpt\.|access-\d|refresh-\d|student@example\.edu/);

  // Back to Claude: talking to its helper was given back to Chrome when Claude was left, so Claude waits for
  // "Set up Claude", which has Chrome ask again. ChatGPT stays connected meanwhile.
  assert.deepEqual([ext.chrome.takenBack, ext.chrome.granted], [['nativeMessaging'], []]);
  status = await ext.send({ type: 'ai-provider', provider: 'claude' }, settings);
  assert.deepEqual([status.provider, status.on, status.connected, status.claudeCode, status.chatgpt.planUse, JSON.parse(ext.local.held.get('easel.ai'))],
    ['claude', false, false, { installed: false, claude: false, allowed: false }, true, { on: false, claudeUsed: true }]);
  assert.equal(status.settingUp, undefined, 'nothing says to run the setup command: Easel cannot know what is on this computer');
  ext.chrome.granted.push('nativeMessaging'); // the settings page asked Chrome, in answer to the click
  status = await ext.send({ type: 'ai-setup', start: true }, settings);
  assert.deepEqual([status.on, status.connected, JSON.parse(ext.local.held.get('easel.ai'))], [true, true, { on: true, claudeUsed: true }]);
  // And to ChatGPT again: it is still connected, so AI stays on across the change.
  status = await ext.send({ type: 'ai-provider', provider: 'anything else' }, settings);
  assert.equal(status.provider, 'claude');
  status = await ext.send({ type: 'ai-provider', provider: 'chatgpt' }, settings);
  assert.deepEqual([status.provider, status.on, status.connected], ['chatgpt', true, true]);

  // Signing out: OpenAI is told, the token set is gone, AI is off, and who it was is remembered for next time.
  assert.equal(await ext.send({ type: 'chatgpt-sign-out' }, stranger), undefined);
  status = await ext.send({ type: 'chatgpt-sign-out' }, settings);
  assert.deepEqual([status.chatgptSignedOut, status.on, status.connected, status.chatgpt.signedIn, status.chatgpt.known, status.chatgpt.email], [{ revoked: true }, false, false, false, true, 'student@example.edu']);
  assert.deepEqual([openai.revoked.length, openai.refresh, Object.keys(JSON.parse(ext.local.held.get('easel-chatgpt.account'))).sort()], [1, null, ['client_id', 'email', 'subject', 'welcomed']]);
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/summaries/announcements', body: { ids: [1] } })).body, { summaries: {}, unavailable: true });
  // Cancel on a sign-in that is open closes it.
  await ext.send({ type: 'chatgpt-begin' }, settings);
  assert.equal((await ext.send({ type: 'chatgpt-cancel' }, settings)).chatgpt.signingIn, false);
  // "Erase everything" (the Your data page asks for this first): nothing about ChatGPT is left in the browser.
  await ext.send({ type: 'chatgpt-begin' }, settings);
  assert.equal((await ext.arrive(openai.approve(ext.tabs.created.at(-1)))).connected, true);
  status = await ext.send({ type: 'chatgpt-sign-out', everything: true }, settings);
  assert.deepEqual([status.chatgpt, [...ext.local.held.keys()].filter((k) => /chatgpt/.test(k)), [...ext.session.held.keys()], openai.revoked.length], [NO_CHATGPT, [], [], 2]);
});

test('"Set up Claude" turns nothing on by itself: AI comes on when the helper, Claude Code and its sign-in are all there', async () => {
  const withCanvas = async () => {
    const made = await background(canvasRoutes());
    await made.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
    await made.send({ type: 'sync' });
    return made;
  };
  const ext = await withCanvas();
  const settings = { id: 'easel-only', url: 'chrome-extension://easel-only/pages/settings.html' };
  const kept = () => JSON.parse(ext.local.held.get('easel.ai'));
  // Pressed with nothing on this computer yet: the page is told the setup is under way, and AI is off.
  let status = await ext.send({ type: 'ai-setup', start: true }, settings);
  assert.deepEqual([status.on, status.connected, status.settingUp, status.claudeCode], [false, false, true, { installed: false, claude: false }]);
  assert.deepEqual(kept(), { on: false, settingUp: true });
  // Asked again while the student is in Terminal: still waiting, still off.
  status = await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.on, status.settingUp], [false, true]);
  // The helper is there but Claude Code is signed out: not yet.
  let account = { signedIn: false, plan: null };
  ext.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true, ...account } : { ok: false });
  status = await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.on, status.connected, status.settingUp, status.claudeCode.signedIn], [false, false, true, false]);
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true });
  // Signed in: the setup is finished, and the press on "Set up Claude" was the yes.
  account = { signedIn: true, plan: 'pro' };
  status = await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.on, status.connected, status.settingUp], [true, true, undefined]);
  assert.deepEqual(kept(), { on: true, claudeUsed: true }, 'kept as the plain switch it is from here on, with a note that Claude was used');

  // The switch, moved off, stays off: a finished setup is not finished a second time.
  await ext.send({ type: 'ai-set', on: false }, settings);
  status = await ext.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.on, status.settingUp, kept()], [false, undefined, { on: false, claudeUsed: true }]);

  // "Not now" calls the setup off, and a helper that turns up later turns nothing on.
  const other = await background(canvasRoutes());
  await other.send({ type: 'ai-setup', start: true }, settings);
  status = await other.send({ type: 'ai-setup', start: false }, settings);
  assert.deepEqual([status.on, status.settingUp, JSON.parse(other.local.held.get('easel.ai'))], [false, undefined, { on: false }]);
  other.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 3, claude: true, signedIn: true, plan: 'pro' } : { ok: false });
  status = await other.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.on, status.connected], [false, true]);
  // Choosing ChatGPT in the middle of it drops the setup as well.
  await other.send({ type: 'ai-setup', start: true }, settings);
  other.chrome.helper = null;
  await other.send({ type: 'ai-setup', start: true }, settings);
  status = await other.send({ type: 'ai-provider', provider: 'chatgpt' }, settings);
  assert.deepEqual([status.provider, status.on, status.settingUp, JSON.parse(other.local.held.get('easel.ai'))], ['chatgpt', false, undefined, { on: false, provider: 'chatgpt', claudeUsed: true }]);
  // With ChatGPT chosen there is no setup in Terminal to start.
  status = await other.send({ type: 'ai-setup', start: true }, settings);
  assert.deepEqual([status.settingUp, JSON.parse(other.local.held.get('easel.ai'))], [undefined, { on: false, provider: 'chatgpt', claudeUsed: true }]);

  // AI left on from before, with no helper on this computer (an older Easel turned it on at
  // the first press): the page is told the same thing, that the setup command has to be run.
  const older = await withCanvas();
  await older.storage.kept.set('ai', { on: true });
  status = await older.send({ type: 'ai-status' }, settings);
  assert.deepEqual([status.on, status.connected, status.settingUp], [true, false, true]);
  assert.deepEqual((await older.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true });
});

test('AI switched off with Claude chosen: the helper is told to forget, and the answer does not wait for it', async () => {
  const ext = await background({});
  ext.chrome.helper = claudeHelper({ forget: () => new Promise(() => {}) });
  await ext.send({ type: 'ai-set', on: true });
  assert.equal(ext.native.filter(([, m]) => m.cmd === 'forget').length, 0);
  assert.equal((await ext.send({ type: 'ai-set', on: false })).on, false);
  assert.equal(ext.native.filter(([, m]) => m.cmd === 'forget').length, 1);
});

test('the sites allowed for ChatGPT are given back: the sign-in address once the tab is back, OpenAI\'s on sign-out', async () => {
  const ext = await background({});
  ext.chrome.origins.push('https://auth.openai.com/*', 'https://api.openai.com/*', 'http://127.0.0.1/*');
  // The tab came back with something Easel did not start: no sign-in, and the address on this computer is given back all the same.
  await ext.send({ type: 'chatgpt-begin' });
  const back = await ext.arrive(`${new URL(ext.tabs.created.at(-1)).searchParams.get('redirect_uri')}?code=x&state=y`);
  assert.equal(back.chatgptSignIn.ok, false);
  assert.deepEqual(ext.chrome.removed, ['http://127.0.0.1/*']);
  await ext.send({ type: 'chatgpt-sign-out' });
  assert.deepEqual(ext.chrome.origins, ['https://*.instructure.com/*', 'https://*.inscloudgate.net/*']);
});

test('Ask Easel says why it cannot answer: off, or on with what is missing named', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  const ask = async () => {
    const port = ext.connect('chat');
    port.messageListeners.forEach((fn) => fn({ message: 'What is due?' }));
    await ext.settle();
    return port.posted.map((e) => e.message).join(' ');
  };
  await ext.local.set({ 'easel.ai': { on: true } });
  assert.match(await ask(), /helper isn’t set up on this computer\. Open Settings and run the setup command again\./);
  ext.chrome.helper = (m) => (m.cmd === 'status' ? { ok: true, claude: false } : null);
  await ext.send({ type: 'ai-sign-in', stop: true }); // the helper is asked again from here
  assert.match(await ask(), /Claude Code wasn’t found on this computer/);
  ext.chrome.helper = (m) => (m.cmd === 'status' ? { ok: true, claude: true, signedIn: false } : null);
  await ext.send({ type: 'ai-sign-in', stop: true });
  assert.match(await ask(), /Claude Code is signed out\. Open Settings and sign in to Claude again\./);

  // ChatGPT chosen: never connected, or a sign-in that expired.
  await ext.local.set({ 'easel.ai': { on: false, provider: 'chatgpt' } });
  assert.equal(await ask(), 'Ask Easel is off. Open Settings and connect ChatGPT to turn it on.');
  await ext.local.set({ 'easel.ai': { on: true, provider: 'chatgpt' } });
  assert.equal(await ask(), 'ChatGPT isn’t connected. Open Settings and connect ChatGPT.');
  await ext.local.set({ 'easel-chatgpt.account': { client_id: 'cid', subject: 's', email: 'x@example.edu' } });
  assert.equal(await ask(), 'The ChatGPT sign-in expired. Open Settings and sign in to ChatGPT again.');
  await ext.local.set({ 'easel.ai': { on: false } });
  assert.equal(await ask(), 'Ask Easel is off. Open Settings to turn on AI.');
});

test('Ask Easel: Stop pressed before the run has started means it never starts', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  ext.chrome.helper = claudeHelper();
  await ext.send({ type: 'ai-set', on: true });
  const port = ext.connect('chat');
  // The page goes away just as the background script looks up which AI to ask, once the export is built.
  const get = ext.local.get;
  let looked = 0;
  ext.local.get = async (keys) => {
    if (keys === 'easel.ai' && ++looked === 2) port.disconnectListeners.forEach((fn) => fn());
    return get(keys);
  };
  port.messageListeners.forEach((fn) => fn({ message: 'A long one' }));
  await ext.settle();
  ext.local.get = get;
  assert.equal(looked >= 2, true);
  assert.equal(ext.nativePorts.length, 0, 'the helper is not started');
});

test('leaving Claude for ChatGPT tells the helper to forget, and an erase later still says Claude may hold a copy', async () => {
  const ext = await background(canvasRoutes());
  ext.chrome.helper = claudeHelper({ forget: () => new Promise(() => {}) });
  await ext.send({ type: 'ai-set', on: true });
  // Not waited for: a helper that never answers does not hold up the switch.
  const status = await ext.send({ type: 'ai-provider', provider: 'chatgpt' });
  assert.equal(status.provider, 'chatgpt');
  assert.equal(ext.native.filter(([, m]) => m.cmd === 'forget').length, 1);
  assert.deepEqual(JSON.parse(ext.local.held.get('easel.ai')), { on: false, provider: 'chatgpt', claudeUsed: true });
  // Then the helper is gone from this computer (or was never reachable): the page is told Claude was used.
  ext.chrome.helper = null;
  assert.deepEqual(await ext.send({ type: 'erase' }), { ok: true, chatgpt: null, claude: true, helper: 'not-reached' });
  assert.deepEqual(await keptNow(ext), [], 'the note that Claude was used goes last, with the rest');
  // Erased once, it is not said again.
  assert.equal((await ext.send({ type: 'erase' })).claude, false);
});

test('before Chrome has been asked, the helper is never reached and nothing is said about what is installed', async () => {
  const ext = await background(canvasRoutes(), { helper: 'never' });
  ext.chrome.helper = claudeHelper();
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  let status = await ext.send({ type: 'ai-status' });
  assert.deepEqual([status.provider, status.on, status.connected, status.claudeCode, status.settingUp], ['claude', false, false, { installed: false, claude: false, allowed: false }, undefined]);
  assert.deepEqual([ext.native, ext.nativePorts], [[], []]);
  // A sign-in or a trial run asked for all the same reaches nothing either, and fails in words.
  await ext.send({ type: 'ai-sign-in' });
  assert.match((await ext.send({ type: 'ai-try' })).tried.error, /^AI is off\./);
  assert.deepEqual([ext.native, ext.nativePorts], [[], []]);

  // "Set up Claude": the page has Chrome ask, in answer to the click, and then tells the background script.
  // Here Chrome hands a running background script the two calls at once.
  ext.chrome.granted.push('nativeMessaging');
  ext.chrome.bound = true;
  status = await ext.send({ type: 'ai-setup', start: true });
  assert.deepEqual([status.on, status.connected, status.claudeCode], [true, true, { installed: true, claude: true, signedIn: true }]);
  assert.equal(await chatSays(ext), '');
  assert.equal(ext.nativePorts.length, 1, 'the question went to the helper');
});

test('leaving Claude stops an answer Claude is still writing, before the helper is told to forget', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  const order = [];
  ext.chrome.helper = claudeHelper({ forget: () => { order.push(`forget, the answer's connection closed: ${ext.nativePorts.every((p) => p.disconnected)}`); return { ok: true, forgotten: true }; } });
  await ext.send({ type: 'ai-set', on: true });
  const port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'A long one' }));
  await ext.settle();
  assert.deepEqual([ext.nativePorts.length, ext.nativePorts[0].disconnected, port.posted], [1, false, []], 'Claude is answering');

  await ext.send({ type: 'ai-provider', provider: 'chatgpt' });
  await ext.settle();
  // The page is told why its answer stopped, and the helper's run was closed first.
  assert.deepEqual(port.posted, [{ type: 'error', message: 'You switched to ChatGPT, so this answer from Claude was stopped.' }]);
  assert.deepEqual([ext.nativePorts[0].disconnected, order], [true, ['forget, the answer\'s connection closed: true']]);
  // Nothing wrote after the forget, so the note that Claude may hold a copy is rightly gone.
  assert.deepEqual(JSON.parse(ext.local.held.get('easel.ai')), { on: false, provider: 'chatgpt' });
});

test('turning AI off stops an answer that is being written, before the helper is told to forget', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  const order = [];
  ext.chrome.helper = claudeHelper({ forget: () => { order.push(`forget, the answer's connection closed: ${ext.nativePorts.every((p) => p.disconnected)}`); return { ok: true, forgotten: true }; } });
  await ext.send({ type: 'ai-set', on: true });
  const port = ext.connect('chat');
  port.messageListeners.forEach((fn) => fn({ message: 'A long one' }));
  await ext.settle();
  assert.deepEqual([ext.nativePorts.length, ext.nativePorts[0].disconnected, port.posted], [1, false, []], 'Claude is answering');

  assert.equal((await ext.send({ type: 'ai-set', on: false })).on, false);
  await ext.settle();
  // The page is told why its answer stopped, and the helper's run was closed before it was told to forget.
  assert.deepEqual(port.posted, [{ type: 'error', message: 'You turned off AI, so this answer was stopped.' }]);
  assert.deepEqual([ext.nativePorts[0].disconnected, order], [true, ['forget, the answer\'s connection closed: true']]);
  // Off already: turning it off again stops and asks nothing.
  order.length = 0;
  await ext.send({ type: 'ai-set', on: false });
  await ext.settle();
  assert.deepEqual(order, []);
});

test('Claude was working and Chrome no longer counts the permission: said as that, with AI left on, and never as something missing on this computer', async () => {
  const ext = await background(canvasRoutes(), { helper: 'withdrawn', kept: { 'easel.ai': { on: true, claudeUsed: true } } });
  ext.chrome.helper = claudeHelper();
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  let status = await ext.send({ type: 'ai-status' });
  assert.deepEqual([status.on, status.connected, status.claudeCode, status.settingUp], [true, false, { installed: false, claude: false, allowed: false }, undefined]);
  const said = await chatSays(ext);
  assert.equal(said, 'Easel isn’t allowed to reach Claude Code on this computer. Open Settings and click Allow under AI.');
  assert.doesNotMatch(said, /not set up|isn’t set up|not found|wasn’t found|setup command|signed out/);
  // Nothing was asked of the AI meanwhile, and the helper was not reached.
  assert.deepEqual((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body, { unavailable: true });
  assert.deepEqual([ext.native, ext.nativePorts], [[], []]);
  // "Allow" on the settings page, and Chrome says yes: Claude answers again without anything else being done.
  ext.chrome.granted.push('nativeMessaging');
  status = await ext.send({ type: 'ai-status' });
  assert.deepEqual([status.on, status.connected, status.claudeCode], [true, true, { installed: true, claude: true, signedIn: true }]);
  assert.equal(await chatSays(ext), '');
});

test('the helper says which version it is: one from before version 3 is marked as older, and only that', async () => {
  const ext = await background({});
  const helperOf = (version) => (message) => (message.cmd === 'status' ? { ok: true, ...(version ? { helper: version } : {}), claude: true, signedIn: true } : { ok: false, error: 'not understood' });
  for (const [version, old] of [[3, undefined], [4, undefined], [2, true], [1, true], [null, true], ['new', true]]) {
    ext.chrome.helper = helperOf(version);
    const status = await ext.send({ type: 'ai-status' });
    assert.deepEqual(status.claudeCode, { installed: true, claude: true, signedIn: true, ...(old ? { old } : {}) }, String(version));
    // An older helper still answers questions: Claude counts as connected.
    assert.equal(status.connected, true);
  }
  // No helper at all is not an older one.
  ext.chrome.helper = null;
  assert.deepEqual((await ext.send({ type: 'ai-status' })).claudeCode, { installed: false, claude: false });
});

test('leaving Claude: once the helper has forgotten, the permission goes back and a later erase has no copy to warn about', async () => {
  const ext = await background({});
  ext.chrome.helper = claudeHelper();
  await ext.send({ type: 'ai-set', on: true });
  await ext.send({ type: 'ai-provider', provider: 'chatgpt' });
  await ext.settle();
  assert.deepEqual([ext.native.map(([, m]) => m.cmd).filter((cmd) => cmd === 'forget'), ext.chrome.takenBack, JSON.parse(ext.local.held.get('easel.ai'))], [['forget'], ['nativeMessaging'], { on: false, provider: 'chatgpt' }]);
  assert.deepEqual(await ext.send({ type: 'erase' }), { ok: true, chatgpt: null, claude: false, helper: 'not-reached' });

  // Back at Claude before the helper has answered: the permission stays, and so does the note that Claude was used.
  const back = await background({});
  let answer = null;
  back.chrome.helper = claudeHelper({ forget: () => new Promise((resolve) => { answer = resolve; }) });
  await back.send({ type: 'ai-set', on: true });
  await back.send({ type: 'ai-provider', provider: 'chatgpt' });
  await back.send({ type: 'ai-provider', provider: 'claude' });
  answer({ ok: true, forgotten: true });
  await back.settle();
  assert.deepEqual([back.chrome.takenBack, back.chrome.granted, JSON.parse(back.local.held.get('easel.ai'))], [[], ['nativeMessaging'], { on: false, claudeUsed: true }]);
});
