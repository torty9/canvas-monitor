// Starts the real server on a spare port with an empty data folder and talks to it over HTTP.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { extensionId, extensionVersion } = require('../lib/extension');

const ROOT = path.join(__dirname, '..');
const CANVAS = 'https://canvas.example.edu';
const EXTENSION = `chrome-extension://${extensionId()}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-server-'));
const dataDir = path.join(dir, 'data');
let port, page, child;

// Stands in for the Claude CLI: reports how it was started, in the CLI's own output format.
const fakeCli = path.join(dir, 'claude');
fs.writeFileSync(fakeCli, `#!/usr/bin/env node
const fs = require('fs');
const args = process.argv.slice(2);
let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  const say = (o) => console.log(JSON.stringify(o));
  const model = args[args.indexOf('--model') + 1];
  // Like the real CLI's closing line: what the run used.
  const result = { type: 'result', is_error: false, result: 'unused', total_cost_usd: 0.01, duration_ms: 2000, num_turns: 1,
    usage: { input_tokens: 100, cache_creation_input_tokens: 20, cache_read_input_tokens: 30, output_tokens: 40 },
    modelUsage: { ['claude-' + model + '-test']: { canonicalModel: 'claude-' + model, costUSD: 0.01 } } };
  if (args[args.indexOf('--tools') + 1] === '') {
    // Asked for a summary: no tools, and an empty folder of its own to run in.
    fs.appendFileSync('calls.log', 'x');
    const alone = fs.readdirSync('.').join() === 'calls.log' && args.includes('--restricted');
    const answer = input.includes('<gradebook>')
      // Asked for a grading scheme: a stronger model, and the syllabus next to the gradebook's columns (never the scores).
      ? { found: args[args.indexOf('--model') + 1] === 'sonnet' && input.includes('Homework is 40%') && input.includes('- "Reading quiz": 10 points'), basis: 'percent',
          categories: [{ name: 'Homework', weight: 40, groups: ['Homework'] }, { name: 'Final exam', weight: 60, groups: ['Final'] }], scale: [{ letter: 'A-', min: 90 }] }
      : input.includes('<announcement ')
      ? { 1: 'Final exam is Friday at 9 am. alone=' + alone }
      : { summary: input.includes('Full instructions with the template.') ? 'Write up the lab in the template.' : 'Write up the lab.', steps: ['Open the template', 'Upload the report', ''], headsUp: '' };
    say({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Here it is:\\n' + JSON.stringify(answer) } } });
    return say(result);
  }
  const report = { tools: args[args.indexOf('--tools') + 1], restricted: args.includes('--restricted'),
    exported: fs.existsSync('overview.md') && fs.existsSync('courses/BIO-101.md'), toldOverview: input.includes('# Canvas overview'),
    question: input.trim().split('\\n').pop(), resumed: args.includes('--resume'), model, effort: args[args.indexOf('--effort') + 1] };
  say({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Let me check.' } } });
  say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'overview.md' } }] } });
  say({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: JSON.stringify(report) } } });
  say(result);
});
`, { mode: 0o755 });

function start() {
  return new Promise((resolve, reject) => {
    child = spawn(process.execPath, ['server.js'], {
      cwd: ROOT,
      env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, CANVAS_BASE_URL: CANVAS, CLAUDE_BIN: fakeCli },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    const seen = (chunk) => {
      out += chunk;
      if (out.includes('running at')) resolve();
    };
    child.stdout.on('data', seen);
    child.stderr.on('data', seen);
    child.on('exit', (code) => reject(new Error(`server exited with ${code}: ${out}`)));
  });
}

function stop() {
  return new Promise((resolve) => {
    if (!child || child.exitCode != null) return resolve();
    child.removeAllListeners('exit');
    child.on('exit', resolve);
    child.kill();
  });
}

// { method, origin, host, body } -> { status, headers, text, json }
function call(pathname, { method = 'GET', origin, host, body } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const headers = { Host: host || `localhost:${port}` };
    if (origin) headers.Origin = origin;
    if (payload) Object.assign(headers, { 'Content-Type': 'application/json', 'Content-Length': payload.length });
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (d) => chunks.push(d));
      res.on('end', () => {
        const bytes = Buffer.concat(chunks);
        const text = bytes.toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, bytes, text, json });
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

const soon = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();
const earlier = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
const sync = {
  extensionVersion: extensionVersion(),
  snapshot: [{
    c: { id: 10, name: 'Intro Biology', course_code: 'BIO 101', apply_assignment_group_weights: true, score: 91.5, grade: 'A-' },
    groups: [{ id: 1, name: 'Homework', group_weight: 40 }, { id: 2, name: 'Final', group_weight: 60 }],
    as: [
      { id: 100, name: 'Lab report', html_url: `${CANVAS}/courses/10/assignments/100`, due_at: soon, points_possible: 50,
        submission_types: ['online_upload'], assignment_group_id: 1, description: 'Write up the enzyme lab.', rubric: [], submission: {} },
      { id: 101, name: 'Reading quiz', due_at: earlier, points_possible: 10, submission_types: ['online_quiz'], assignment_group_id: 1,
        description: 'x'.repeat(20000), submission: { submitted_at: earlier, workflow_state: 'graded', score: 9 } },
      null,
    ],
  }, { c: { name: 'no id' } }],
  announcements: [{ id: 1, context_code: 'course_10', title: 'Exam room', posted_at: earlier, text: 'The final exam is Friday at 9 am.' }],
  events: [{ id: 5, context_code: 'course_10', title: 'Final exam', start_at: soon }],
  warnings: ['CHM 201: Canvas answered 500'],
};

before(async () => {
  port = await new Promise((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const free = probe.address().port;
      probe.close(() => resolve(free));
    });
  });
  page = `http://localhost:${port}`;
  await start();
});
after(async () => {
  await stop();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('answers only requests addressed to this computer', async () => {
  // The ping also tells the extension which Canvas to read, so the address lives in .env alone.
  assert.deepEqual((await call('/api/ping')).json, { ok: true, app: 'easel', canvas: CANVAS });
  assert.equal((await call('/api/ping', { host: `127.0.0.1:${port}` })).status, 200);
  assert.equal((await call('/api/ping', { host: 'evil.example' })).status, 403);
  assert.equal((await call('/api/data', { host: `evil.example:${port}` })).status, 403);
  assert.equal((await call('/nothing-here')).status, 404);
});

test('before the first sync the dashboard is told to set up', async () => {
  const { json, headers } = await call('/api/data');
  assert.equal(json.needsSetup, true);
  assert.deepEqual([json.items, json.courses, json.fetchedAt], [[], [], null]);
  assert.equal(headers['cache-control'], 'no-store');
  // Every kind of answer carries the same protective headers.
  for (const route of ['/', '/api/data', '/api/ping', '/nothing-here', '/go?u=x', '/syllabus/1']) {
    const h = (await call(route)).headers;
    assert.deepEqual([h['x-content-type-options'], h['x-frame-options'], h['referrer-policy']], ['nosniff', 'DENY', 'no-referrer'], route);
    assert.match(h['content-security-policy'], /connect-src 'self'; frame-ancestors 'none'/, route);
  }
  assert.match((await call('/')).text, /<title>/i);
  assert.equal((await call('/api/chat', { method: 'POST', origin: page, body: { message: 'hi' } })).status, 400);
});

test('only the extension may deliver Canvas data', async () => {
  for (const route of ['/api/ingest', '/api/syllabus', '/api/assignment-materials']) {
    assert.equal((await call(route, { method: 'POST', body: sync })).status, 403, route);
    assert.equal((await call(route, { method: 'POST', origin: page, body: sync })).status, 403, route);
    assert.equal((await call(route, { method: 'POST', origin: 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', body: sync })).status, 403, route);
    assert.equal((await call(route, { origin: EXTENSION })).status, 405, route);
    const preflight = await call(route, { method: 'OPTIONS', origin: EXTENSION });
    assert.deepEqual([preflight.status, preflight.headers['access-control-allow-origin']], [204, EXTENSION], route);
  }
  assert.equal((await call('/api/ingest', { method: 'POST', origin: EXTENSION, body: '{not json' })).status, 400);
  assert.equal((await call('/api/ingest', { method: 'POST', origin: EXTENSION, body: { snapshot: 'nope' } })).status, 400);
  assert.equal((await call('/api/data')).json.needsSetup, true);
});

test('a sync turns into the dashboard view and asks for the syllabus', async () => {
  const res = await call('/api/ingest', { method: 'POST', origin: EXTENSION, body: sync });
  assert.deepEqual(res.json, { ok: true, extensionVersion: extensionVersion(), needSyllabus: [{ courseId: 10, have: {} }], needMaterials: [{ courseId: 10, linked: [] }] });

  const { json } = await call('/api/data');
  assert.equal(json.needsSetup, false);
  assert.equal(json.extensionOutdated, false);
  assert.deepEqual(json.warnings, sync.warnings);
  assert.deepEqual(json.courses.map((c) => [c.id, c.code, c.syllabus, c.isNew]), [[10, 'BIO 101', null, false]]);
  assert.deepEqual(json.items.map((i) => [i.id, i.kind, i.status]), [[100, 'graded', 'todo'], [101, 'graded', 'submitted']]);
  assert.equal(json.announcements[0].mentions[0], 'The final exam is Friday at 9 am.');
  assert.equal(json.events[0].key, true);
  assert.ok(Date.now() - Date.parse(json.fetchedAt) < 5000);
  // Instructions are kept for the chat, bounded, and never sent to the page.
  assert.ok(!JSON.stringify(json).includes('enzyme lab'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, 'last-sync.json'), 'utf8')).snapshot[0].as[1].description.length, 12000);
});

test('a failed check keeps the last good data and says what went wrong', async () => {
  await call('/api/ingest', { method: 'POST', origin: EXTENSION, body: { error: 'signed_out', message: 'Chrome is signed out of Canvas.' } });
  let { json } = await call('/api/data');
  assert.deepEqual([json.signedOut, json.error, json.items.length], [true, 'Chrome is signed out of Canvas.', 2]);
  await call('/api/ingest', { method: 'POST', origin: EXTENSION, body: sync });
  ({ json } = await call('/api/data'));
  assert.deepEqual([json.signedOut, json.error], [false, null]);
});

test('marking done and hand-added items: from the dashboard page only', async () => {
  assert.equal((await call('/api/mark', { method: 'POST', body: { id: 100, done: true } })).status, 403);
  assert.equal((await call('/api/mark', { method: 'POST', origin: 'https://evil.example', body: { id: 100, done: true } })).status, 403);
  assert.equal((await call('/api/custom', { method: 'POST', origin: EXTENSION, body: { name: 'x', courseId: 10 } })).status, 403);

  assert.deepEqual((await call('/api/mark', { method: 'POST', origin: page, body: { id: 100, done: true } })).json.manualDone, [100]);
  assert.equal((await call('/api/mark', { method: 'POST', origin: page, body: { id: 424242, done: true } })).status, 400);
  assert.equal((await call('/api/mark', { method: 'POST', origin: page, body: 'x'.repeat(5000) })).status, 400);

  assert.equal((await call('/api/custom', { method: 'POST', origin: page, body: { name: '', courseId: 10 } })).status, 400);
  assert.equal((await call('/api/custom', { method: 'POST', origin: page, body: { name: 'x', courseId: 999 } })).status, 400);
  assert.equal((await call('/api/custom', { method: 'POST', origin: page, body: { name: 'x', courseId: 10, due: 'never' } })).status, 400);
  const added = await call('/api/custom', { method: 'POST', origin: page,
    body: { name: '  Buy lab coat ', courseId: 10, due: soon, kind: 'extra', note: 'bookstore', url: 'https://evil.example/x' } });
  const mine = added.json.items.find((i) => i.custom);
  assert.deepEqual([mine.name, mine.kind, mine.note, mine.url, mine.due], ['Buy lab coat', 'extra', 'bookstore', `${CANVAS}/courses/10`, soon]);

  assert.deepEqual((await call('/api/mark', { method: 'POST', origin: page, body: { id: mine.id, done: true } })).json.manualDone, [100, mine.id]);
  const removed = await call('/api/custom', { method: 'POST', origin: page, body: { remove: mine.id } });
  assert.deepEqual([removed.json.items.some((i) => i.custom), removed.json.manualDone], [false, [100]]);
  assert.equal((await call('/api/custom', { method: 'POST', origin: page, body: { remove: mine.id } })).status, 400);
});

test('the Canvas hop only forwards to Canvas', async () => {
  const ok = await call('/go?u=' + encodeURIComponent(`${CANVAS}/courses/10?x=</script><script>alert(1)`));
  assert.equal(ok.status, 200);
  assert.ok(!ok.text.includes('</script><script>alert'));
  for (const bad of ['https://evil.example/', `${CANVAS}.evil.example/`, 'javascript:alert(1)', '']) {
    assert.equal((await call('/go?u=' + encodeURIComponent(bad))).status, 400, bad);
  }
});

test('syllabus: delivered by the extension, logged, readable from the dashboard', async () => {
  assert.equal((await call('/syllabus/10')).status, 404);
  const body = { courseId: 10, bodyText: 'The final exam is on December 14 at 9 am.', pages: [], files: [] };
  assert.equal((await call('/api/syllabus', { method: 'POST', origin: EXTENSION, body: { ...body, courseId: 999 } })).status, 400);
  assert.equal((await call('/api/syllabus', { method: 'POST', origin: EXTENSION, body })).status, 200);

  const text = await call('/syllabus/10');
  assert.match(text.text, /The final exam is on December 14 at 9 am\./);
  assert.match(text.headers['content-type'], /^text\/plain/);
  const { json } = await call('/api/data');
  assert.deepEqual(json.courses[0].syllabus.highlights, ['The final exam is on December 14 at 9 am.']);
  assert.match(json.activity[0].message, /Read the syllabus for BIO 101/);
  // Read today, so the next sync does not ask again.
  assert.deepEqual((await call('/api/ingest', { method: 'POST', origin: EXTENSION, body: sync })).json.needSyllabus, []);
});

test('course materials: the outline, then each file; only the text is kept', async () => {
  const outline = {
    courseId: 10,
    modules: [{ name: 'Final review', items: [
      { type: 'File', title: 'Study guide', fileId: '7', url: `${CANVAS}/courses/10/modules/items/1` },
      { type: 'File', title: 'Lecture video', fileId: '8' },
      { type: 'Page', title: 'Welcome', page: 'welcome', url: 'javascript:alert(1)' },
    ] }],
    pages: [{ slug: 'welcome', title: 'Welcome', text: 'Bring a calculator.' }],
    announcements: [{ id: 3, title: 'Old news', postedAt: earlier, text: 'Posted long ago.' }],
    files: [
      { id: '7', name: 'Study guide.txt', size: 20, updatedAt: earlier, from: 'module “Final review”' },
      { id: '8', name: 'lecture.mp4', size: 5, updatedAt: earlier },
      { id: '../9', name: 'x.txt' },
    ],
  };
  assert.equal((await call('/api/materials', { method: 'POST', origin: page, body: outline })).status, 403);
  assert.equal((await call('/api/materials', { method: 'POST', origin: EXTENSION, body: { ...outline, courseId: 999 } })).status, 400);
  // Only the document is asked for; the recording is listed but never downloaded.
  assert.deepEqual((await call('/api/materials', { method: 'POST', origin: EXTENSION, body: outline })).json, { ok: true, need: ['7'] });
  // Until it arrives, each sync asks for just that file.
  assert.deepEqual((await call('/api/ingest', { method: 'POST', origin: EXTENSION, body: sync })).json.needMaterials, [{ courseId: 10, files: ['7'] }]);

  const file = { courseId: 10, id: '7', name: 'Study guide.txt', updatedAt: earlier, data: Buffer.from('Chapters 8 to 20.').toString('base64') };
  assert.equal((await call('/api/material-file', { method: 'POST', origin: EXTENSION, body: { ...file, id: '55' } })).status, 400);
  assert.equal((await call('/api/material-file', { method: 'POST', origin: EXTENSION, body: file })).status, 200);
  assert.equal(fs.readFileSync(path.join(dataDir, 'materials', 'text', '10-7.txt'), 'utf8'), 'Chapters 8 to 20.');
  assert.deepEqual(fs.readdirSync(path.join(dataDir, 'materials')).sort(), ['10.json', 'text']);

  const { json } = await call('/api/data');
  const { checkedAt, ...numbers } = json.courses[0].materials;
  assert.deepEqual(numbers, { modules: 1, pages: 1, announcements: 1, files: 2, readable: 1, read: 1, pending: 0 });
  assert.match(json.activity[0].message, /Finished reading the files of BIO 101: 1 read/);
  assert.ok(!JSON.stringify(json).includes('Chapters 8 to 20'));
  assert.deepEqual((await call('/api/ingest', { method: 'POST', origin: EXTENSION, body: sync })).json.needMaterials, []);
});

test('assignment package: preview text first, the original files only in the ZIP', async () => {
  assert.equal((await call('/api/assignments/424242/prompt')).status, 404);
  assert.equal((await call('/api/assignments/..%2F..%2Fx/prompt')).status, 404);

  const snapshotOnly = (await call('/api/assignments/100/prompt')).json;
  assert.match(snapshotOnly.prompt, /# Lab report[\s\S]*Write up the enzyme lab\./);
  assert.ok(snapshotOnly.warnings.some((w) => w.includes('have not been collected yet')));
  assert.equal(snapshotOnly.files, undefined);

  const bytes = Buffer.from([0, 1, 2, 255, 254, 128]);
  const packet = { courseId: 10, assignmentId: 100, collectedAt: new Date().toISOString(),
    assignment: { id: 100, name: 'Lab report', description: 'Full instructions with the template.', rubric: [] },
    resources: [{ name: '../template.docx', url: `${CANVAS}/files/3`, status: 'included', data: bytes.toString('base64') }],
    pages: [{ title: 'Lab safety', url: `${CANVAS}/courses/10/pages/safety`, text: 'Wear goggles.', extra: 'dropped' }] };
  assert.equal((await call('/api/assignment-materials', { method: 'POST', origin: EXTENSION, body: { ...packet, courseId: 11 } })).status, 400);
  assert.equal((await call('/api/assignment-materials', { method: 'POST', origin: EXTENSION, body: { ...packet, assignmentId: 424242, assignment: { id: 424242 } } })).status, 400);
  assert.deepEqual((await call('/api/assignment-materials', { method: 'POST', origin: EXTENSION, body: packet })).json, { ok: true });
  assert.deepEqual(fs.readdirSync(path.join(dataDir, 'assignment-packages')), ['10-100.json']);

  const collected = (await call('/api/assignments/100/prompt')).json;
  assert.match(collected.prompt, /Full instructions with the template\.[\s\S]*Wear goggles\./);
  assert.deepEqual(collected.resources, [{ name: '../template.docx', url: `${CANVAS}/files/3`, status: 'included', error: '', size: 6, path: 'attachments/01---template.docx' }]);
  assert.ok(!collected.prompt.includes('dropped'));

  const zip = await call('/api/assignments/100/package');
  assert.equal(zip.headers['content-type'], 'application/zip');
  assert.equal(zip.headers['content-disposition'], 'attachment; filename="Lab-report-ai-package.zip"');
  assert.equal(zip.bytes.subarray(0, 2).toString(), 'PK');
  assert.ok(zip.bytes.includes(bytes), 'the attachment is stored byte for byte');
  for (const name of ['PROMPT.md', 'assignment.md', 'course-context.md', 'MATERIALS.md', 'attachments/01---template.docx']) assert.ok(zip.bytes.includes(name), name);
});

test('chat: runs the CLI read-only inside the export and streams its answer', async () => {
  assert.equal((await call('/api/chat', { method: 'POST', body: { message: 'What is due?' } })).status, 403);
  const empty = await call('/api/chat', { method: 'POST', origin: page, body: { message: '   ' } });
  assert.deepEqual(empty.text.trim().split('\n').map(JSON.parse), [{ type: 'error', message: 'Type a question first.' }]);

  const res = await call('/api/chat', { method: 'POST', origin: page, body: { message: 'What is due?' } });
  const events = res.text.trim().split('\n').map(JSON.parse);
  assert.deepEqual(events.map((e) => e.type), ['text', 'tool', 'text', 'session', 'done']);
  assert.equal(events[1].text, 'Checking what is due');
  assert.deepEqual(JSON.parse(events[2].text), { tools: 'Read,Grep,Glob', restricted: true, exported: true, toldOverview: true, question: 'What is due?', resumed: false, model: 'sonnet', effort: 'medium' });

  const followUp = await call('/api/chat', { method: 'POST', origin: page, body: { message: 'And after that?', sessionId: events[3].id } });
  const second = followUp.text.trim().split('\n').map(JSON.parse);
  assert.deepEqual(JSON.parse(second[2].text), { tools: 'Read,Grep,Glob', restricted: true, exported: true, toldOverview: false, question: 'And after that?', resumed: true, model: 'sonnet', effort: 'medium' });
  assert.equal(second[3].id, events[3].id);

  // The export the CLI reads includes the course materials, with the text of each file.
  const exported = (file) => fs.readFileSync(path.join(dataDir, 'chat', file), 'utf8');
  assert.match(exported('materials/BIO-101/outline.md'), /- File: Study guide \| file name: Study guide\.txt \| text: materials\/BIO-101\/files\/study-guide-7\.txt \(17 characters\)/);
  assert.match(exported('materials/BIO-101/outline.md'), /- File: Lecture video \| file name: lecture\.mp4 \| no text: A recording, not a document\./);
  assert.ok(!exported('materials/BIO-101/outline.md').includes('javascript:'));
  assert.match(exported('materials/BIO-101/files/study-guide-7.txt'), /Chapters 8 to 20\./);
  assert.match(exported('materials/BIO-101/pages/welcome.md'), /Bring a calculator\./);
  assert.match(exported('materials/BIO-101/announcements.md'), /Posted long ago\./);
  assert.match(exported('courses/BIO-101.md'), /## Exam, review and study-guide material in the modules\n\n- File: Study guide/);
});

test('summaries: written once by the CLI with no tools, kept, and shown with the announcement', async () => {
  const calls = () => fs.readFileSync(path.join(dataDir, 'summaries', 'calls.log'), 'utf8').length;
  assert.equal((await call('/api/summaries/announcements', { method: 'POST', body: { ids: [1] } })).status, 403);
  assert.equal((await call('/api/assignments/100/summary', { method: 'POST', body: {} })).status, 403);
  assert.equal((await call('/api/data')).json.announcements[0].summary, null);

  const first = (await call('/api/summaries/announcements', { method: 'POST', origin: page, body: { ids: [1, 999] } })).json;
  assert.deepEqual(first, { summaries: { 1: 'Final exam is Friday at 9 am. alone=true' }, error: null });
  assert.deepEqual((await call('/api/summaries/announcements', { method: 'POST', origin: page, body: { ids: [1] } })).json, first);
  assert.equal(calls(), 1, 'the second request is answered from the file');
  assert.equal((await call('/api/data')).json.announcements[0].summary, 'Final exam is Friday at 9 am. alone=true');

  assert.equal((await call('/api/assignments/424242/summary', { method: 'POST', origin: page, body: {} })).status, 404);
  const summary = (await call('/api/assignments/100/summary', { method: 'POST', origin: page, body: {} })).json;
  assert.deepEqual(summary, { summary: 'Write up the lab in the template.', steps: ['Open the template', 'Upload the report'], headsUp: '' });
  assert.deepEqual((await call('/api/assignments/100/summary', { method: 'POST', origin: page, body: { cachedOnly: true } })).json, summary);
  assert.equal(calls(), 2);
  // Nothing to summarise where Canvas holds no instructions; nothing is started for a look at what is on file.
  const added = (await call('/api/data')).json.items.find((i) => i.custom);
  if (added) assert.deepEqual((await call(`/api/assignments/${added.id}/summary`, { method: 'POST', origin: page, body: {} })).json, { empty: true });
  assert.equal(calls(), 2);
});

test('calculated grade: the syllabus is read once, the arithmetic is redone from the scores', async () => {
  const calls = () => fs.readFileSync(path.join(dataDir, 'summaries', 'calls.log'), 'utf8').length;
  const before = calls();
  // The syllabus logged so far is one line: nothing to build a grade from.
  assert.deepEqual((await call('/api/data')).json.courses[0].calculated, { state: 'no-syllabus' });
  const syllabus = { courseId: 10, bodyText: 'Homework is 40% of the grade and the final exam is 60%. '.repeat(10), pages: [], files: [] };
  assert.equal((await call('/api/syllabus', { method: 'POST', origin: EXTENSION, body: syllabus })).status, 200);
  assert.deepEqual((await call('/api/data')).json.courses[0].calculated, { state: 'none' });

  assert.equal((await call('/api/grades', { method: 'POST', body: { id: 10 } })).status, 403);
  assert.equal((await call('/api/grades', { method: 'POST', origin: page, body: { id: 999 } })).status, 404);
  const { calculated } = (await call('/api/grades', { method: 'POST', origin: page, body: { id: 10 } })).json;
  // Only the reading quiz is graded (9 of 10); Canvas itself reports 91.5.
  assert.deepEqual([calculated.state, calculated.percent, calculated.letter, calculated.gradedWeight, calculated.totalWeight], ['ready', 90, 'A-', 40, 100]);
  assert.deepEqual(calculated.categories.map((c) => [c.name, c.state, c.earned, c.possible]), [['Homework', 'graded', 9, 10], ['Final exam', 'missing', 0, 0]]);
  const shown = (await call('/api/data')).json.courses[0];
  assert.deepEqual([shown.score, shown.calculated.percent], [91.5, 90]);
  await call('/api/grades', { method: 'POST', origin: page, body: { id: 10 } });
  assert.equal(calls(), before + 1, 'answered from the scheme on file');
});

test('what if: a score on one assignment, and what it would do to both grades', async () => {
  const ask = async (id, body) => call(`/api/assignments/${id}/what-if`, { method: 'POST', origin: page, body });
  // Homework holds the graded quiz (9 of 10) and the lab report (50 points, not graded); the final has nothing yet.
  // Canvas reports 91.5 where its scores add up to 90, so its line is moved by the change: an estimate.
  const open = (await ask(100, {})).json.whatIf;
  assert.deepEqual([open.name, open.points, open.score, open.graded, open.counts], ['Lab report', 50, null, false, true]);
  assert.deepEqual(open.canvas, { now: 91.5, then: null, low: 16.5, high: 99.83, exact: false, shown: true });
  assert.deepEqual([open.calculated.now, open.calculated.then, open.calculated.low, open.calculated.high], [90, null, 15, 98.33]);
  // 40 of 50 on it: 49 of 60 in homework is 81.67.
  const then = (await ask(100, { score: 40 })).json.whatIf;
  assert.deepEqual([then.canvas.then, then.calculated.then, then.calculated.letterNow], [83.17, 81.67, 'A-']);
  // Work that is graded: the number takes the place of the real score.
  const redo = (await ask(101, { score: 5 })).json.whatIf;
  assert.deepEqual([redo.score, redo.graded, redo.calculated.now, redo.calculated.then], [9, true, 90, 50]);
  // Anything that is not a score is no score, and nothing was asked of the CLI or written.
  assert.equal((await ask(100, { score: 'full' })).json.whatIf.canvas.then, null);
  assert.equal((await ask(999, { score: 5 })).status, 404);
  assert.equal((await call('/api/data')).json.items.find((i) => i.id === 101).score, 9);
});

test('usage: every run of the CLI is logged with its model, tokens and cost', async () => {
  const report = (await call('/api/usage')).json;
  // By now: two chat questions and one grading scheme on Sonnet, one batch of announcements and one assignment summary on Haiku.
  assert.deepEqual(Object.fromEntries(Object.entries(report.all.kinds).map(([kind, k]) => [kind, [k.runs, k.models]])),
    { chat: [2, ['claude-sonnet']], announcements: [1, ['claude-haiku']], assignment: [1, ['claude-haiku']], grades: [1, ['claude-sonnet']] });
  assert.deepEqual([report.all.runs, report.all.input, report.all.output, report.all.cost.toFixed(2), report.today.runs], [5, 750, 200, '0.05', 5]);
  const text = (await call('/usage')).text;
  assert.match(text, /Today: 5 runs, 750 tokens in, 200 out, about \$0\.05 at API prices/);
  assert.match(text, /Chat questions\s+2 runs/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dataDir, 'usage.json'), 'utf8')).length, 5);
});

test('everything survives a restart, in one state file', async () => {
  const before = (await call('/api/data')).json;
  await stop();
  assert.ok(!fs.existsSync(path.join(dataDir, 'cache.json')));
  assert.deepEqual(fs.readdirSync(dataDir).filter((f) => f.endsWith('.tmp')), []);
  await start();
  const again = (await call('/api/data')).json;
  for (const key of ['fetchedAt', 'items', 'courses', 'manualDone', 'announcements', 'events', 'activity']) assert.deepEqual(again[key], before[key], key);
  assert.equal(again.needsSetup, false);
  // Runtime-only: not carried over.
  assert.deepEqual([again.checkedAt, again.warnings], [null, []]);
});

test('a class leaving Canvas is logged, and its hand-added items stop being offered as packages', async () => {
  const added = await call('/api/custom', { method: 'POST', origin: page, body: { name: 'Poster', courseId: 10 } });
  const id = added.json.items.find((i) => i.custom).id;
  assert.equal((await call(`/api/assignments/${id}/prompt`)).status, 200);
  const other = { ...sync, snapshot: [{ c: { id: 20, name: 'Art History', course_code: 'ART 110' }, groups: [], as: [] }] };
  await call('/api/ingest', { method: 'POST', origin: EXTENSION, body: other });
  const { json } = await call('/api/data');
  assert.deepEqual(json.courses.map((c) => [c.code, c.isNew]), [['ART 110', true]]);
  assert.deepEqual(json.activity.slice(0, 2).map((a) => a.type), ['class-removed', 'class-added']);
  // The mark is kept: the class may only have been unreachable for one sync.
  assert.deepEqual(json.manualDone, [100]);
  assert.equal((await call(`/api/assignments/${id}/prompt`)).status, 404);
});

test('a class Canvas would not open for one sync keeps its last data', async () => {
  await call('/api/ingest', { method: 'POST', origin: EXTENSION, body: sync });
  const logged = (await call('/api/data')).json.activity.length;
  const partial = { ...sync, snapshot: [{ c: { id: 20, name: 'Art History', course_code: 'ART 110' }, groups: [], as: [] }],
    failed: [10, 999, 'x'], warnings: ['BIO 101: Canvas answered 500'] };
  await call('/api/ingest', { method: 'POST', origin: EXTENSION, body: partial });
  const { json } = await call('/api/data');
  assert.deepEqual(json.courses.map((c) => c.code), ['ART 110', 'BIO 101']);
  assert.deepEqual(json.items.filter((i) => !i.custom).map((i) => i.id), [100, 101]);
  assert.deepEqual(json.warnings, ['BIO 101: Canvas answered 500']);
  assert.equal(json.activity.length, logged + 1, 'only ART 110 coming back is logged; BIO 101 is not reported as dropped');
});

test('refuses to start without a Canvas address, or on a port that is taken', async () => {
  const run = (env) => new Promise((resolve) => {
    const p = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, DATA_DIR: dataDir, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('exit', (code) => resolve({ code, err }));
  });
  const taken = await run({ PORT: String(port), CANVAS_BASE_URL: CANVAS });
  assert.equal(taken.code, 1);
  assert.match(taken.err, /already in use/);
  const noAddress = await run({ PORT: String(port), CANVAS_BASE_URL: 'not a url' });
  assert.equal(noAddress.code, 1);
  assert.match(noAddress.err, /CANVAS_BASE_URL/);
});
