// The background script: erasing everything, and ending a read when Easel closes.
const { test } = require('node:test');
const { assert, path, read, CANVAS, background, canvasRoutes, keptNow, claudeHelper } = require('./support/whole-background');

test('erase: what the background script holds in memory does not come back with the next summary', async () => {
  const ext = await background(canvasRoutes());
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  await ext.send({ type: 'read-syllabi' });
  ext.chrome.helper = claudeHelper();
  await ext.send({ type: 'ai-set', on: true });
  assert.ok((await ext.send({ type: 'api', path: '/api/assignments/100/summary', body: {} })).body.summary);
  await ext.settle();
  assert.deepEqual(Object.keys((await ext.storage.kept.get('summaries')).assignments), ['100']);
  // The school's own address and the one ChatGPT's sign-in comes back to were allowed along the way.
  ext.chrome.origins.push('https://canvas.school.edu/*', 'http://127.0.0.1/*');

  const answer = await ext.send({ type: 'erase' });
  assert.deepEqual(answer, { ok: true, chatgpt: null, claude: true, helper: 'forgotten' });
  assert.deepEqual(await keptNow(ext), []);
  assert.ok(ext.native.some(([name, m]) => name === 'com.easel.ai' && m.cmd === 'forget'));
  // Everything Chrome allowed that the manifest does not give from the start is given back.
  assert.deepEqual(ext.chrome.removed.sort(), ['http://127.0.0.1/*', 'https://canvas.school.edu/*']);
  assert.deepEqual(ext.chrome.origins, ['https://*.instructure.com/*', 'https://*.inscloudgate.net/*']);

  // Set up again: the next summary and grading scheme are written alone, not beside the erased ones.
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  await ext.send({ type: 'ai-set', on: true });
  await ext.send({ type: 'api', path: '/api/assignments/101/summary', body: {} });
  await ext.send({ type: 'api', path: '/api/summaries/announcements', body: { ids: [] } });
  await ext.settle();
  const summaries = await ext.storage.kept.get('summaries');
  assert.ok(!summaries || !('100' in summaries.assignments), 'the erased summary is not back');
  assert.equal(await ext.storage.kept.get('grade-schemes'), null);
});

test('erase: a sync or a syllabus read still under way writes nothing back', async () => {
  let release = null;
  let holding = null;
  const gate = (url) => (holding && holding.test(url) ? new Promise((resolve) => { release = resolve; }) : null);
  const ext = await background(canvasRoutes(), { hold: gate });
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });

  // The syllabus PDF is on its way when the student erases.
  holding = /\/files\/7\/download$/;
  const reading = ext.send({ type: 'read-syllabi' });
  await ext.settle();
  assert.ok(release, 'the read is under way');
  assert.equal((await ext.send({ type: 'erase' })).ok, true);
  assert.deepEqual(await keptNow(ext), []);
  release();
  await reading;
  await ext.settle();
  assert.deepEqual(await keptNow(ext), [], 'nothing the read had left to write is written');

  // A stretch of modules, pages and files under way.
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  release = null;
  holding = /\/modules\?/;
  const materials = ext.send({ type: 'read-materials' });
  await ext.settle();
  assert.ok(release, 'the materials read is under way');
  assert.equal((await ext.send({ type: 'erase' })).ok, true);
  release();
  await materials;
  await ext.settle();
  assert.deepEqual(await keptNow(ext), []);

  // A sync waiting on Canvas when the student erases.
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  release = null;
  holding = /\/api\/v1\/courses\?/;
  const syncing = ext.send({ type: 'sync' });
  await ext.settle();
  assert.ok(release, 'the sync is under way');
  assert.equal((await ext.send({ type: 'erase' })).ok, true);
  release();
  // The page that asked for the sync is told why nothing came of it.
  assert.deepEqual(await syncing, { ok: false, error: 'Everything Easel kept was just erased, so what was being read from Canvas wasn’t kept.' });
  await ext.settle();
  assert.deepEqual(await keptNow(ext), []);
  // And a new start is not held up by the old run.
  holding = null;
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  assert.deepEqual(await ext.send({ type: 'sync' }), { ok: true, error: null });
  assert.ok((await keptNow(ext)).includes('cache/raw'));
});

// Everything Easel holds, word for word: to see that a read which was stopped wrote nothing.
const heldNow = async (ext) => JSON.stringify([[...ext.local.held].filter(([k]) => k.startsWith('easel')).sort(),
  await Promise.all((await ext.storage.cache.keys()).sort().map(async (k) => [k, await ext.storage.cache.get(k)]))]);

test('closing Easel: a read under way asks Canvas for nothing more, and nothing unfinished is kept', async () => {
  let release = null;
  let holding = null;
  const gate = (url) => (holding && holding.test(url) ? new Promise((resolve) => { release = resolve; }) : null);
  const COURSES = '/api/v1/courses?enrollment_state=active&include[]=term&include[]=total_scores&per_page=100';
  const routes = {
    ...canvasRoutes(),
    '/api/v1/courses/10/modules?include[]=items&include[]=content_details&per_page=50': [{ id: 1, name: 'Week 3', items: [{ type: 'File', title: 'Guide', content_id: 21 }] }],
    '/api/v1/courses/10/files/21': { display_name: 'Guide.txt', size: 20, updated_at: '2026-11-02T12:00:00Z', url: 'https://files.inscloudgate.net/21' },
    'https://files.inscloudgate.net/21': () => new Response(Buffer.from('The lab report needs a results table.')),
  };
  const ext = await background(routes, { hold: gate });
  // Which pages of Easel are open, as Chrome tells it, and who listens for tabs closing or changing.
  let pages = [{ contextType: 'TAB' }];
  let asked = 0;
  const filters = new Set();
  ext.chrome.runtime.getContexts = async (filter) => {
    asked += 1;
    filters.add(JSON.stringify(filter));
    return pages;
  };
  const heard = { removed: new Set(), updated: new Set() };
  ext.chrome.tabs.onRemoved = { addListener: (fn) => heard.removed.add(fn), removeListener: (fn) => heard.removed.delete(fn) };
  ext.chrome.tabs.onUpdated = { addListener: (fn) => heard.updated.add(fn), removeListener: (fn) => heard.updated.delete(fn) };
  const listening = () => [heard.removed.size, heard.updated.size];
  const closeTab = async () => {
    pages = [];
    for (const fn of heard.removed) fn(7, { windowId: 1, isWindowClosing: false });
    await ext.settle();
  };
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });

  // With a page open, Canvas is read as ever, and Chrome is asked before every request.
  assert.deepEqual(await ext.send({ type: 'sync' }), { ok: true, error: null });
  assert.ok(ext.calls.length > 0 && asked >= ext.calls.length, `${asked} looks for ${ext.calls.length} requests`);
  assert.deepEqual([...filters], ['{"contextTypes":["TAB","POPUP","SIDE_PANEL"]}']);
  assert.deepEqual(listening(), [0, 0], 'tabs are listened to only while a read runs');
  const first = await heldNow(ext);
  assert.match(first, /Intro Biology/);

  // The list of classes is on its way when the last page is closed. No tab event is heard here:
  // the look before the next request is what ends the read.
  routes[COURSES] = [{ id: 10, name: 'Intro Biology II', course_code: 'BIO 102', enrollments: [{ type: 'student', computed_current_score: 91 }] }];
  holding = /\/api\/v1\/courses\?/;
  const closedSync = ext.send({ type: 'sync' });
  await ext.settle();
  assert.ok(release, 'the sync is under way');
  assert.deepEqual(listening(), [1, 1]);
  pages = [];
  const sofar = ext.calls.length;
  release();
  assert.deepEqual(await closedSync, { ok: false, error: 'Easel stopped reading Canvas because its last page was closed. Click Refresh to read again.', closed: true });
  await ext.settle();
  assert.equal(ext.calls.length, sofar, 'nothing more was asked of Canvas');
  assert.equal(await heldNow(ext), first, 'what was kept is as it was, and no failure is noted');
  assert.deepEqual(listening(), [0, 0]);

  // Closed while a request is on its way, and opened again before Canvas answered: the tab's closing
  // ends the read at once, and the new page gets a read of its own, not the answer of the old one.
  pages = [{ contextType: 'TAB' }];
  release = null;
  const oldSync = ext.send({ type: 'sync' });
  await ext.settle();
  assert.ok(release, 'the second sync is under way');
  const letGo = release;
  await closeTab();
  pages = [{ contextType: 'TAB' }];
  holding = null;
  assert.deepEqual(await ext.send({ type: 'sync' }), { ok: true, error: null });
  const second = await heldNow(ext);
  assert.match(second, /Intro Biology II/);
  const afterNew = ext.calls.length;
  letGo();
  assert.equal((await oldSync).closed, true);
  await ext.settle();
  assert.deepEqual([ext.calls.length, await heldNow(ext)], [afterNew, second], 'the read that was stopped asks and writes nothing, though a page is open again');

  // A tab that only finished loading, or one that closed while another page of Easel is open, stops nothing.
  holding = /\/api\/v1\/courses\?/;
  release = null;
  const kept = ext.send({ type: 'sync' });
  await ext.settle();
  for (const fn of heard.updated) fn(3, { status: 'complete' });
  for (const fn of heard.updated) fn(3, { status: 'loading' });
  for (const fn of heard.removed) fn(4, { windowId: 1, isWindowClosing: false });
  await ext.settle();
  release();
  assert.deepEqual(await kept, { ok: true, error: null });

  // A syllabus file on its way: the class is not kept half-read, and nothing is logged.
  holding = /\/files\/7\/download$/;
  release = null;
  const syllabi = ext.send({ type: 'read-syllabi' });
  await ext.settle();
  assert.ok(release, 'the syllabus read is under way');
  const beforeSyllabi = await heldNow(ext);
  await closeTab();
  release();
  assert.deepEqual(await syllabi, { ok: true, logged: 0 });
  await ext.settle();
  assert.equal(await heldNow(ext), beforeSyllabi);
  pages = [{ contextType: 'TAB' }];
  holding = null;
  assert.deepEqual(await ext.send({ type: 'read-syllabi' }), { ok: true, logged: 1 });

  // A class's modules on their way, then one of its files: neither is kept, and the file is not counted
  // as failed. (What was read in full before the page closed is kept, and the log says so.)
  const classNow = async () => JSON.stringify([await ext.storage.cache.get('materials.10'), await ext.storage.cache.get('material-files.10')]);
  // After a new look at Canvas the modules are asked for again, not taken from what the syllabus reader was told.
  assert.equal((await ext.send({ type: 'sync' })).ok, true);
  for (const [what, held] of [['modules', /\/modules\?/], ['file', /inscloudgate\.net\/21$/]]) {
    holding = held;
    release = null;
    const materials = ext.send({ type: 'read-materials' });
    await ext.settle();
    assert.ok(release, `the ${what} are under way`);
    const beforeMaterials = await classNow();
    await closeTab();
    release();
    const stopped = await materials;
    assert.deepEqual([stopped.ok, stopped.files], [true, 0], what);
    await ext.settle();
    assert.equal((await classNow()) === beforeMaterials, true, `${what}: the class is kept as it was`);
    pages = [{ contextType: 'TAB' }];
    holding = null;
  }
  const guide = (await ext.storage.cache.get('material-files.10')).files[0];
  assert.deepEqual([guide.id, guide.chars, guide.error, guide.attempts], ['21', 0, null, 0]);
  assert.deepEqual(await ext.send({ type: 'read-materials' }), { ok: true, outlines: 0, files: 1, pending: 0 });

  // One assignment's instructions and files: an unfinished packet is not kept.
  holding = /\/assignments\/100\?/;
  release = null;
  const packet = ext.send({ type: 'assignment-materials', courseId: 10, assignmentId: 100 });
  await ext.settle();
  assert.ok(release, 'the assignment is being gathered');
  await closeTab();
  release();
  assert.deepEqual([(await packet).ok, await ext.storage.cache.get('packet.10-100')], [false, null]);
  pages = [{ contextType: 'TAB' }];
  holding = null;
  assert.deepEqual(await ext.send({ type: 'assignment-materials', courseId: 10, assignmentId: 100 }), { ok: true });
  assert.deepEqual(listening(), [0, 0], 'and nobody is left listening for tabs');
});

test('erase: the ChatGPT sign-in goes whether or not OpenAI could be told, and a missing helper or site changes nothing', async () => {
  const ext = await background(canvasRoutes(), { openai: { fetch: async () => { throw new TypeError('Failed to fetch'); } } });
  await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
  await ext.send({ type: 'sync' });
  await ext.local.set({ 'easel.ai': { on: true, provider: 'chatgpt' }, 'easel-chatgpt.account': { access_token: 'a', refresh_token: 'r', expires_at: Date.now() + 3600e3, scopes: [], client_id: 'cid', email: 'x@example.edu' },
    'easel-chatgpt.host': 'urn:uuid:00000000-0000-0000-0000-000000000000' });
  await ext.session.set({ 'easel-chatgpt-open.attempt': { at: Date.now() } });
  // No helper on this computer, and Chrome will not give a site back: the erase goes through all the same.
  ext.chrome.permissions.remove = async () => { throw new Error('You cannot remove required permissions.'); };
  ext.chrome.origins.push('https://auth.openai.com/*');
  assert.deepEqual(await ext.send({ type: 'erase' }), { ok: true, chatgpt: { revoked: false }, claude: false, helper: 'not-reached' });
  assert.deepEqual(await keptNow(ext), []);

  // An older helper does not know the command and says so; one that does not answer at all is "not reached".
  const old = await background({}, { helperMs: 200 });
  old.chrome.helper = (message) => (message.cmd === 'status' ? { ok: true, helper: 2, claude: true, signedIn: true } : { ok: false, error: 'not understood' });
  assert.deepEqual(await old.send({ type: 'erase' }), { ok: true, chatgpt: null, claude: true, helper: 'old' });
  old.chrome.granted.push('nativeMessaging'); // given back by that erase; the student sets up Claude again
  old.chrome.helper = claudeHelper({ forget: () => new Promise(() => {}) });
  // The helper is there, so it may hold a copy: the page is told so.
  assert.deepEqual(await old.send({ type: 'erase' }), { ok: true, chatgpt: null, claude: true, helper: 'not-reached' });
  // A slow delete is given eight seconds, and the student is not kept waiting longer.
  assert.ok(old.waits.includes(8000));
});

test('turning AI off, or erasing, stops the prompts of a request that are not sent yet', async () => {
  for (const how of ['off', 'erase']) {
    const ext = await background(canvasRoutes());
    await ext.api().request('/api/canvas', { method: 'POST', body: { canvas: CANVAS } });
    await ext.send({ type: 'sync' });
    // Twelve announcements: more than one prompt's worth.
    const raw = await ext.storage.cache.get('raw');
    raw.announcements = Array.from({ length: 12 }, (_, n) => ({ id: n + 1, title: `News ${n + 1}`, posted_at: '2026-12-01T10:00:00Z', text: `Something about week ${n + 1}.`, context_code: 'course_10' }));
    await ext.storage.cache.set('raw', raw);
    let erased = null;
    const asked = [];
    ext.chrome.helper = (message) => {
      if (message.cmd === 'status') return { ok: true, helper: 3, claude: true, signedIn: true };
      if (message.cmd === 'forget') return { ok: true, forgotten: true };
      asked.push(message.prompt);
      // The student turns AI off, or erases everything, while the first prompt is being answered.
      if (how === 'off') ext.local.held.set('easel.ai', JSON.stringify({ on: false, claudeUsed: true }));
      else erased = ext.send({ type: 'erase' });
      return { ok: true, json: Object.fromEntries(Array.from({ length: 8 }, (_, n) => [n + 1, `Summary ${n + 1}`])) };
    };
    await ext.send({ type: 'ai-set', on: true });
    const answer = (await ext.send({ type: 'api', path: '/api/summaries/announcements', body: { ids: raw.announcements.map((a) => a.id) } })).body;
    assert.equal(asked.length, 1, `${how}: the second prompt is not sent`);
    assert.match(answer.error, how === 'off' ? /AI was turned off/ : /just erased/);
    if (erased) assert.equal((await erased).ok, true);
  }
});

test('erase: a helper that will not delete its copy is told apart from one that did not answer, and the permission goes back after it was asked', async () => {
  const ext = await background({});
  const order = [];
  ext.chrome.helper = claudeHelper({ forget: () => { order.push(`forget, allowed: ${ext.chrome.granted.includes('nativeMessaging')}`); return { ok: false, refused: true, error: 'The helper will not delete /somewhere: it is not a folder of its own.' }; } });
  await ext.send({ type: 'ai-set', on: true });
  assert.deepEqual(await ext.send({ type: 'erase' }), { ok: true, chatgpt: null, claude: true, helper: 'refused' });
  assert.deepEqual([order, ext.chrome.takenBack, ext.chrome.granted], [['forget, allowed: true'], ['nativeMessaging'], []]);
  // Afterwards Easel is where a student who never set up Claude is.
  assert.deepEqual((await ext.send({ type: 'ai-status' })).claudeCode, { installed: false, claude: false, allowed: false });
  assert.deepEqual(await keptNow(ext), []);
});
