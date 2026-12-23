// ChatGPT (extension-only/lib/chatgpt.js and chatgpt-chat.js): a sign-in on a computer whose clock is
// wrong, and the export's files found however the model writes their names.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { memoryArea } = require('./support/memory');
const { ChatGPT } = require('../extension-only/lib/chatgpt');
const { chatgptChat, chatTool, CHATGPT_CHAT_TOOLS } = require('../extension-only/lib/chatgpt-chat');
const { fakeOpenAI, said, asked } = require('./support/fake-openai');

const NOW = new Date(2026, 11, 2, 9, 0).getTime();
const MINUTE = 60 * 1000;

// Signs in on a computer whose clock is `ahead` of OpenAI's. OpenAI's note is good for an hour.
async function signIn(ahead, claims) {
  const ai = fakeOpenAI({ now: () => NOW });
  if (claims) ai.idClaims = claims;
  const kept = memoryArea();
  const gpt = new ChatGPT({ kept, pending: memoryArea(), fetch: ai.fetch, now: () => NOW + ahead });
  const result = await gpt.finish(ai.approve((await gpt.begin()).url));
  return { ai, gpt, kept, result };
}

test('signing in to ChatGPT with a clock that is wrong: a few minutes do not matter, and more is said as what it is', async () => {
  for (const ahead of [0, 59 * MINUTE, 64 * MINUTE, -120 * MINUTE]) assert.deepEqual((await signIn(ahead)).result, { ok: true }, `${ahead / MINUTE} minutes ahead`);
  const { result, kept } = await signIn(120 * MINUTE);
  assert.deepEqual([result.ok, result.error, await kept.get('account')],
    [false, 'Couldn’t finish the sign-in. By this computer’s clock, it had already expired. Check that the date and time on this computer are right, then try again.', null]);
  // Only when the time is all that is wrong. Anything else is still not known to be from ChatGPT.
  for (const claims of [{ iss: 'https://auth.example.com' }, { aud: 'oaiapp_other' }, { nonce: 'replayed' }, { sub: '' }, { exp: 'soon' }]) {
    assert.match((await signIn(120 * MINUTE, claims)).result.error, /^Couldn’t confirm that the sign-in came from ChatGPT\./, JSON.stringify(claims));
  }
});

// Named as lib/chat-context.js names them: "BIO 101" is "BIO-101".
const FILES = new Map([
  ['overview.md', '# Overview\n'],
  ['courses/BIO-101.md', '# BIO 101\n- Lab report: due Thu, Dec 3\n'],
  ['syllabus/BIO-101.txt', 'The final exam is on December 14 at 9 am.\n'],
  ['materials/BIO-101/files/Enzymes-21.txt', 'Enzymes speed up reactions.\n'],
  ['materials/BIO-101/files/enzymes-21.txt', 'The same name in small letters.\n'],
]);

test('Ask Easel on ChatGPT finds a file or folder whichever way its name is capitalized', async () => {
  assert.equal(chatTool(FILES, 'read_file', { path: 'courses/bio-101.md' }), FILES.get('courses/BIO-101.md'));
  assert.equal(chatTool(FILES, 'read_file', { path: '/Syllabus/bio-101.TXT' }), FILES.get('syllabus/BIO-101.txt'));
  assert.equal(chatTool(FILES, 'read_file', { path: 'materials/BIO-101/files/enzymes-21.txt' }), 'The same name in small letters.\n', 'the name as written comes first');
  assert.equal(chatTool(FILES, 'read_file', { path: 'bio-101.md' }), 'There is no file "bio-101.md". Did you mean: courses/BIO-101.md?');
  assert.equal(chatTool(FILES, 'search', { query: 'final exam', folder: 'syllabus/bio-101.txt' }), 'syllabus/BIO-101.txt:1: The final exam is on December 14 at 9 am.');
  assert.equal(chatTool(FILES, 'list_files', { folder: 'materials/bio-101' }).split('\n').length, 2);
  assert.match(chatTool(FILES, 'read_file', { path: 'courses/chem-101.md' }), /^There is no file "courses\/chem-101\.md"\./);

  const { ai, gpt } = await signIn(0);
  ai.reply(asked(['read_file', { path: 'syllabus/bio-101.txt' }], ['read_file', { path: 7 }]), said('It is on December 14.'));
  const events = [];
  await chatgptChat({ client: gpt, files: FILES, overview: '', message: 'When is the final?', now: new Date(NOW) }, (e) => events.push(e));
  assert.deepEqual(events.filter((e) => e.type === 'tool').map((e) => e.text), ['Reading the BIO 101 syllabus', 'Reading your Canvas data'], 'the class is named as it is written');
});

test('the examples ChatGPT is given name a class nobody is in, the way the files are named', () => {
  const words = JSON.stringify(CHATGPT_CHAT_TOOLS);
  const named = [...words.matchAll(/(?:courses|syllabus|materials)\/([A-Za-z0-9-]+)/g)].map((m) => m[1]);
  assert.deepEqual([named.length, [...new Set(named)]], [4, ['BIO-101']]);
});
