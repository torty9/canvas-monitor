// Takes the Chrome Web Store pictures in store/screenshots/: five screenshots at 1280×800 and
// the small promo tile at 440×280, from the extension-only Easel itself.
//
//   node store/screenshots.js            writes into store/screenshots/
//   node store/screenshots.js <folder>   writes somewhere else, to look before replacing
//
// What runs: a copy of extension-only/ in Playwright's Chrome for Testing (headless, a
// throwaway profile, stopped by its PID), against a stand-in Canvas with made-up classes
// served here over HTTPS. Picture 3 is taken with AI off. The others with AI on: 1 shows
// nothing written by AI (only the "Ask Easel" button), while 2, 4 and 5 show the optional AI
// features. For those the real helper (host/ai-host.js) is set up for this profile only, with
// a stand-in for the Claude CLI that answers with sentences written for the pictures. Nothing is asked of any real Canvas or AI,
// and nothing of the owner's Chrome or Easel data is read or touched.
//
// Needs: Node 22+, openssl (for the stand-in's certificate), and Playwright's Chromium in
// ~/Library/Caches/ms-playwright/chromium-*/ (`npx playwright install chromium` puts it there).
// The pictures show one made-up week, the same whenever they are taken: it is always Tuesday,
// December 1, 2026, at ten in the morning in them (see "The day in the pictures").
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(__dirname, 'screenshots'));
const SIZE = { width: 1280, height: 800 };
const HOST = 'easel-demo.instructure.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ----- The day in the pictures -----

// The made-up classes name their dates in words ("The final exam is on December 14", "now due
// Friday December 4"), in the syllabi and the announcements, next to due dates that are counted
// from today. So the clock is set to the day those words were written for, here and inside
// Easel: its pages and its background script see the same shifted time, and count on from it.
const PICTURE_DAY = new Date(2026, 11, 1, 10, 0, 0).getTime();
const CLOCK = PICTURE_DAY - Date.now(); // added to the real time, wherever the pictures' time is asked
// What runs first in each of Easel's pages and in its background script: Date, moved by that much.
const CLOCK_SHIM = `(() => { const Real = Date; if (Real.movedForPictures) return; const move = ${CLOCK}; class Moved extends Real { constructor(...args) { super(...(args.length ? args : [Real.now() + move])); } static now() { return Real.now() + move; } } Moved.movedForPictures = true; globalThis.Date = Moved; })();`;

// ----- The browser -----

function chromeForTesting() {
  const caches = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  const found = (fs.existsSync(caches) ? fs.readdirSync(caches) : []).filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
    .flatMap((d) => ['chrome-mac-arm64', 'chrome-mac', 'chrome-mac-x64'].map((sub) => path.join(caches, d, sub, 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing')))
    .find((f) => fs.existsSync(f));
  if (!found) throw new Error('Chrome for Testing not found; run `npx playwright install chromium`');
  return found;
}

// The id Chrome gives an unpacked extension without a key: from the folder's path.
function unpackedId(dir) {
  const hex = crypto.createHash('sha256').update(fs.realpathSync(dir)).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

async function launch({ work, extension, args }) {
  const profile = path.join(work, 'profile');
  const child = spawn(chromeForTesting(), ['--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0',
    `--load-extension=${extension}`, `--disable-extensions-except=${extension}`,
    // Chrome 137+ ignores --load-extension without this.
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update',
    '--disable-sync', '--disable-default-apps', '--hide-scrollbars', '--lang=en-US', `--window-size=${SIZE.width},${SIZE.height}`,
    ...args, 'about:blank'], { stdio: 'ignore', env: { ...process.env, LANG: 'en_US.UTF-8' } });
  const stop = () => { try { process.kill(child.pid, 'SIGTERM'); } catch { /* gone */ } };
  let ws = null;
  for (let i = 0; i < 100 && !ws; i++) {
    await sleep(200);
    try {
      const [port, p] = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').trim().split('\n');
      ws = `ws://127.0.0.1:${port}${p}`;
    } catch { /* not up yet */ }
  }
  if (!ws) { stop(); throw new Error('the browser did not start'); }
  const socket = new WebSocket(ws);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('no DevTools connection')); });
  let seq = 0;
  const waiting = new Map();
  const events = [];
  socket.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) {
      const { resolve, reject } = waiting.get(msg.id);
      waiting.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    } else events.push(msg);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  const evaluate = async (sessionId, expression) => {
    const out = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
    if (out.exceptionDetails) throw new Error('evaluate: ' + ((out.exceptionDetails.exception && out.exceptionDetails.exception.description) || out.exceptionDetails.text));
    return out.result.value;
  };
  const errorsOf = (sessionId) => events.filter((e) => e.sessionId === sessionId && (e.method === 'Runtime.exceptionThrown' || (e.method === 'Log.entryAdded' && e.params.entry.level === 'error')))
    .map((e) => (e.params.exceptionDetails ? (e.params.exceptionDetails.exception && e.params.exceptionDetails.exception.description) || e.params.exceptionDetails.text : `${e.params.entry.text} ${e.params.entry.url || ''}`));

  // Easel's service worker, found by its manifest's name: Chromium runs some of its own.
  async function worker(name) {
    for (let i = 0; i < 60; i++) {
      for (const t of (await send('Target.getTargets')).targetInfos.filter((x) => x.type === 'service_worker' && x.url.startsWith('chrome-extension://'))) {
        const { sessionId } = await send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
        if (await evaluate(sessionId, 'chrome.runtime.getManifest().name').catch(() => null) === name) {
          return { id: new URL(t.url).host, eval: (expr) => evaluate(sessionId, expr) };
        }
      }
      await sleep(250);
    }
    throw new Error(`no service worker for ${name}`);
  }
  async function open(url, size = SIZE) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    for (const domain of ['Runtime', 'Log', 'Page']) await send(`${domain}.enable`, {}, sessionId);
    await send('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 1, mobile: false }, sessionId);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] }, sessionId);
    await send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK_SHIM }, sessionId);
    await send('Page.navigate', { url }, sessionId);
    await sleep(1200);
    const page = {
      eval: (expr) => evaluate(sessionId, expr),
      errors: () => errorsOf(sessionId),
      shot: async (file) => fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' }, sessionId)).data, 'base64')),
      // A real click (it counts as the user's), in the middle of what the selector finds.
      click: async (selector) => {
        const box = await page.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
        if (!box) throw new Error(`nothing to click at ${selector}`);
        for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 }, sessionId);
      },
      until: async (expr, tries = 100) => {
        for (let i = 0; i < tries; i++) {
          if (await page.eval(expr).catch(() => false)) return true;
          await sleep(300);
        }
        return false;
      },
    };
    return page;
  }
  return { worker, open, stop, pid: child.pid };
}

// ----- The stand-in Canvas: made-up classes, made-up grades -----

const DAY = 24 * 3600e3;
// Due times on the hour or at 11:59 pm, so the pictures read cleanly.
const at = (d, hour = 23, minute = 59) => { const x = new Date(Date.now() + CLOCK + d * DAY); x.setHours(hour, minute, 0, 0); return x.toISOString(); };
const graded = (score, d = -6) => ({ submitted_at: at(d), workflow_state: 'graded', score });
const COURSES = [
  { id: 10, name: 'Introductory Biology', course_code: 'BIO 101', score: 91.4, grade: 'A-', weights: true,
    groups: [{ id: 11, name: 'Homework', group_weight: 20 }, { id: 12, name: 'Labs', group_weight: 30 }, { id: 13, name: 'Exams', group_weight: 50 }],
    // Paragraphs of different lengths, as a real syllabus has: Easel tells them apart by that.
    syllabus: ['Introductory Biology, Fall 2026. Lectures are on Monday, Wednesday and Friday at 10:00 am in the Life Sciences building, and the weekly lab meets on Tuesday afternoons in Lab Wing B. Office hours are on the course home page.',
      'Grading: homework 20%, labs 30%, exams 50%. The lowest homework score is dropped.',
      'Letter grades: A 93, A- 90, B+ 87, B 83, B- 80, C+ 77, C 73.',
      'Lab reports use the report template and are due two days after the lab. Late lab reports lose 10% per day.',
      'The final exam is on December 14 at 9:00 am in Hall 2.224.'],
    as: [
      { id: 101, name: 'Lab 9 report: enzyme kinetics', g: 12, pts: 50, due: at(2), types: ['online_upload'], description: '<p>Write up the enzyme kinetics lab using the report template. Include your raw data table, a Michaelis-Menten plot, and a one-page discussion.</p>' },
      { id: 102, name: 'Homework 11', g: 11, pts: 20, due: at(4), types: ['online_quiz'] },
      { id: 103, name: 'Homework 10', g: 11, pts: 20, due: at(-3), types: ['online_quiz'], sub: graded(18) },
      { id: 104, name: 'Homework 9', g: 11, pts: 20, due: at(-10), types: ['online_quiz'], sub: graded(19, -10) },
      { id: 105, name: 'Lab 8 report', g: 12, pts: 50, due: at(-8), types: ['online_upload'], sub: graded(46, -8) },
      { id: 106, name: 'Exam 2', g: 13, pts: 100, due: at(-20), types: ['on_paper'], sub: graded(91, -20) },
      { id: 107, name: 'Exam 1', g: 13, pts: 100, due: at(-50), types: ['on_paper'], sub: graded(89, -50) },
    ] },
  { id: 20, name: 'World History since 1500', course_code: 'HIS 110', score: 86.2, grade: 'B', weights: true,
    groups: [{ id: 21, name: 'Essays', group_weight: 50 }, { id: 22, name: 'Reading responses', group_weight: 25 }, { id: 23, name: 'Final', group_weight: 25 }],
    syllabus: ['World History since 1500, Fall 2026. We meet Tuesday and Thursday at 1:00 pm.',
      'Grading: essays are 50% of the grade, reading responses 25% and the final exam 25%.',
      'Reading responses are posted to the discussion board by 9:00 am on the day of class.',
      'Essay 3 is due December 4 at 11:59 pm. Late essays lose one third of a letter grade per day.',
      'The final exam is on December 16 at 2:00 pm.'],
    as: [
      { id: 201, name: 'Essay 3: The long nineteenth century', g: 21, pts: 100, due: at(3), types: ['online_upload'], description: '<p>1,500 words on one of the three prompts. Chicago-style footnotes, at least four primary sources from the course reader.</p>' },
      { id: 202, name: 'Reading response 12', g: 22, pts: 10, due: at(1, 9, 0), types: ['discussion_topic'] },
      { id: 203, name: 'Reading response 11', g: 22, pts: 10, due: at(-1, 9, 0), types: ['discussion_topic'] },
      { id: 204, name: 'Essay 2', g: 21, pts: 100, due: at(-25), types: ['online_upload'], sub: graded(84, -25) },
      { id: 205, name: 'Essay 1', g: 21, pts: 100, due: at(-55), types: ['online_upload'], sub: graded(88, -55) },
    ] },
  { id: 30, name: 'Calculus I', course_code: 'MATH 201', score: 78.9, grade: 'C+', weights: true,
    groups: [{ id: 31, name: 'Problem sets', group_weight: 30 }, { id: 32, name: 'Midterms', group_weight: 40 }, { id: 33, name: 'Final exam', group_weight: 30 }],
    syllabus: ['Calculus I, Fall 2026. Lectures Monday to Thursday at 8:00 am.',
      'Grading: problem sets are 30% of the grade, the two midterms 40% and the final exam 30%. The lowest two problem sets are dropped.',
      'Problem sets are due Wednesdays at 11:59 pm. No late problem sets are accepted.',
      'The final exam is on December 12 at 7:00 pm.'],
    as: [
      { id: 301, name: 'Problem set 12', g: 31, pts: 25, due: at(0, 23, 59), types: ['online_upload'] },
      { id: 302, name: 'Problem set 13', g: 31, pts: 25, due: at(6), types: ['online_upload'] },
      { id: 303, name: 'Extra credit: integration worksheet', g: 31, pts: 5, due: at(8), types: ['online_upload'] },
      { id: 304, name: 'Midterm 2', g: 32, pts: 100, due: at(-18), types: ['on_paper'], sub: graded(74, -18) },
      { id: 305, name: 'Midterm 1', g: 32, pts: 100, due: at(-48), types: ['on_paper'], sub: graded(81, -48) },
      { id: 306, name: 'Problem set 11', g: 31, pts: 25, due: at(-7), types: ['online_upload'], sub: graded(21, -7) },
    ] },
  { id: 40, name: 'College Composition', course_code: 'ENG 150', score: 94.0, grade: 'A', weights: false,
    groups: [{ id: 41, name: 'Assignments', group_weight: 0 }],
    syllabus: ['College Composition, Fall 2026.',
      'Your grade is the total of your points out of 500.',
      'Peer reviews are due two days after each draft. The final portfolio is due December 9 at 5:00 pm.'],
    as: [
      { id: 401, name: 'Final portfolio', g: 41, pts: 150, due: at(8, 17, 0), types: ['online_upload'] },
      { id: 402, name: 'Peer review: draft 3', g: 41, pts: 20, due: at(5), types: ['online_text_entry'] },
      { id: 403, name: 'Draft 3', g: 41, pts: 50, due: at(-2), types: ['online_upload'], sub: { submitted_at: at(-2), workflow_state: 'submitted' } },
    ] },
];
const ANNOUNCEMENTS = [
  { id: 1, c: 10, title: 'Final exam room and what to bring', d: -1, text: 'The final exam is on December 14 at 9:00 am in Hall 2.224, not in our usual room. Bring a pencil, your student ID and a non-graphing calculator. A review session is on December 11 at 5 pm.', summary: 'The final is December 14 at 9:00 am in Hall 2.224, not the usual room, with a review session on December 11 at 5 pm. Bring a pencil, your ID, and a non-graphing calculator.' },
  { id: 2, c: 20, title: 'Essay 3 deadline moved', d: -2, text: 'Because of the library closure, Essay 3 is now due Friday December 4 at 11:59 pm instead of Wednesday. Submit as a PDF.', summary: 'Essay 3 is now due Friday, December 4, at 11:59 pm instead of Wednesday. Submit it as a PDF.' },
  { id: 3, c: 30, title: 'Office hours this week', d: -3, text: 'Office hours move to Thursday 3 to 5 pm this week. Problem set 12 is still due Tuesday at 11:59 pm.', summary: 'Office hours are Thursday 3 to 5 pm this week. Problem set 12 is still due Tuesday at 11:59 pm.' },
];

function canvasServer(tls) {
  let base = '';
  const server = https.createServer(tls, (req, res) => {
    const json = (body, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    const p = new URL(req.url, base).pathname;
    const course = (id) => COURSES.find((c) => c.id === Number(id));
    let m;
    if (p === '/api/v1/users/self') return json({ status: 'unauthenticated' }, 401);
    if (p === '/api/v1/courses') return json(COURSES.map((c) => ({ id: c.id, name: c.name, course_code: c.course_code, term: { name: 'Fall 2026' }, apply_assignment_group_weights: c.weights, enrollments: [{ type: 'student', computed_current_score: c.score, computed_current_grade: c.grade }] })));
    if ((m = /^\/api\/v1\/courses\/(\d+)\/assignment_groups$/.exec(p))) return json(course(m[1]).groups);
    if ((m = /^\/api\/v1\/courses\/(\d+)\/assignments$/.exec(p))) return json(course(m[1]).as.map((a) => ({ id: a.id, name: a.name, html_url: `${base}/courses/${m[1]}/assignments/${a.id}`, due_at: a.due, points_possible: a.pts, submission_types: a.types, assignment_group_id: a.g, description: a.description || '', submission: a.sub || {} })));
    if ((m = /^\/api\/v1\/courses\/(\d+)\/assignments\/(\d+)$/.exec(p))) {
      const a = course(m[1]).as.find((x) => x.id === Number(m[2]));
      return json({ id: a.id, name: a.name, due_at: a.due, points_possible: a.pts, submission_types: a.types, description: a.description || '',
        rubric: [{ description: 'Data and plot', points: 20, long_description: 'Complete table, labeled axes', ratings: [] }, { description: 'Discussion', points: 30, long_description: 'Interprets Km and Vmax', ratings: [] }] });
    }
    if (p === '/api/v1/announcements') return json(ANNOUNCEMENTS.map((a) => ({ id: a.id, context_code: `course_${a.c}`, title: a.title, posted_at: at(a.d, 10, 30), html_url: `${base}/courses/${a.c}/discussion_topics/${a.id}`, message: `<p>${a.text}</p>` })));
    if (p === '/api/v1/calendar_events') return json([{ id: 5, context_code: 'course_10', title: 'Final exam', start_at: at(13, 9, 0), html_url: `${base}/calendar?event_id=5` }, { id: 6, context_code: 'course_30', title: 'Final exam', start_at: at(11, 19, 0), html_url: `${base}/calendar?event_id=6` }]);
    if ((m = /^\/api\/v1\/courses\/(\d+)$/.exec(p))) { const c = course(m[1]); return json({ id: c.id, syllabus_body: c.syllabus.map((t) => `<p>${t}</p>`).join('\n') }); }
    json({ errors: [{ message: 'not found' }] }, 404);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    base = `https://${HOST}:${server.address().port}`;
    resolve({ base, port: server.address().port, close: () => server.close() });
  }));
}

// ----- The stand-in for the Claude CLI, behind the real helper -----

// What "Claude" answers, written for the pictures.
const SCHEMES = {
  'BIO 101': { found: true, basis: 'percent', categories: [{ name: 'Homework', weight: 20, groups: ['Homework'], dropLowest: 1 }, { name: 'Labs', weight: 30, groups: ['Labs'] }, { name: 'Exams', weight: 50, groups: ['Exams'] }], scale: [{ letter: 'A', min: 93 }, { letter: 'A-', min: 90 }, { letter: 'B+', min: 87 }, { letter: 'B', min: 83 }] },
  'HIS 110': { found: true, basis: 'percent', categories: [{ name: 'Essays', weight: 50, groups: ['Essays'] }, { name: 'Reading responses', weight: 25, groups: ['Reading responses'] }, { name: 'Final exam', weight: 25, groups: ['Final'] }], scale: [{ letter: 'A', min: 93 }, { letter: 'A-', min: 90 }, { letter: 'B+', min: 87 }, { letter: 'B', min: 83 }, { letter: 'B-', min: 80 }] },
  'MATH 201': { found: true, basis: 'percent', categories: [{ name: 'Problem sets', weight: 30, groups: ['Problem sets'], dropLowest: 2 }, { name: 'Midterms', weight: 40, groups: ['Midterms'] }, { name: 'Final exam', weight: 30, groups: ['Final exam'] }], scale: [{ letter: 'B', min: 83 }, { letter: 'B-', min: 80 }, { letter: 'C+', min: 77 }, { letter: 'C', min: 73 }] },
  'ENG 150': { found: false },
};
const ASSIGNMENT = { summary: 'A written report on the enzyme kinetics lab, submitted as one file using the class template.', steps: ['Fill in the raw data table from your lab notebook', 'Make the Michaelis-Menten plot with labeled axes', 'Write the one-page discussion, interpreting Km and Vmax', 'Upload the finished report to Canvas'], headsUp: 'The discussion is worth 30 of the 50 points, and late reports lose 10% per day.' };
const QUESTION = 'What’s due before Friday?';
const ANSWER = 'Three assignments are due before Friday:\n\n- **Problem set 12** (MATH 201): tonight at 11:59 PM\n- **Reading response 12** (HIS 110): tomorrow at 9:00 AM\n- **Lab 9 report** (BIO 101): in 2 days at 11:59 PM\n\nReading response 11 for HIS 110 is overdue, and Canvas still accepts it.';

function standInClaude(work, extensionId) {
  const cli = path.join(work, 'claude');
  fs.writeFileSync(cli, `#!${process.execPath}
const args = process.argv.slice(2);
const say = (o) => console.log(JSON.stringify(o));
if (args[0] === 'auth') { say({ loggedIn: true, subscriptionType: 'pro' }); process.exit(0); }
if (args[0] === '--version') { console.log('2.0.0 (Claude Code)'); process.exit(0); }
let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  const schemes = ${JSON.stringify(SCHEMES)};
  const summaries = ${JSON.stringify(Object.fromEntries(ANNOUNCEMENTS.map((a) => [a.title, a.summary])))};
  let text;
  if (args[args.indexOf('--tools') + 1] === '') {
    if (input.includes('<gradebook>')) text = JSON.stringify(schemes[Object.keys(schemes).find((code) => input.includes('syllabus for ' + code))] || { found: false });
    else if (input.includes('<announcement ')) { const out = {}; for (const m of input.matchAll(/<announcement number="(\\d+)"[^>]*>\\nTitle: ([^\\n]+)/g)) out[m[1]] = summaries[m[2]] || 'An update for this class.'; text = JSON.stringify(out); }
    else text = JSON.stringify(${JSON.stringify(ASSIGNMENT)});
  } else {
    say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'overview.md' } }] } });
    text = ${JSON.stringify(ANSWER)};
  }
  say({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
  say({ type: 'result', is_error: false, result: 'unused', total_cost_usd: 0, usage: {} });
});
`, { mode: 0o755 });
  const helper = path.join(work, 'easel-ai-host');
  fs.writeFileSync(helper, `#!/bin/bash\nexport CLAUDE_BIN="${cli}"\nexport EASEL_AI_DIR="${path.join(work, 'ai')}"\nexec "${process.execPath}" "${path.join(ROOT, 'host', 'ai-host.js')}"\n`, { mode: 0o755 });
  // Known to this throwaway profile only: Chrome for Testing looks here before the system's folders.
  const hosts = path.join(work, 'profile', 'NativeMessagingHosts');
  fs.mkdirSync(hosts, { recursive: true });
  fs.writeFileSync(path.join(hosts, 'com.easel.ai.json'), JSON.stringify({ name: 'com.easel.ai', description: 'Easel store screenshots', path: helper, type: 'stdio', allowed_origins: [`chrome-extension://${extensionId}/`] }));
}

// ----- The promo tile -----

// The tile's own two lines. The tagline has Canvas's name in it and does not go beside the logo.
const PROMO_LINES = ['See what’s due.', 'See where you stand.'];
// Colors are copied from Easel's own tokens in extension-only/pages/dashboard.css (:root).
const PROMO_BG = '#f5f5f7';      // --bg
const PROMO_TEXT = '#1d1d1f';    // --text
const PROMO_TEXT_2 = '#636366';  // --text-2
const PROMO_ACCENT = '#0071e3';  // --accent

function promoHtml(svg, lines) {
  return `<body style='margin:0;width:440px;height:280px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:${PROMO_BG};font-family:"Helvetica Neue", Helvetica, Arial, sans-serif;color:${PROMO_TEXT};-webkit-font-smoothing:antialiased'>
<img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="96" height="96" alt="">
<div style="font-size:36px;font-weight:700;letter-spacing:-0.6px;margin-top:2px">Easel</div>
<div style="width:28px;height:3px;border-radius:2px;background:${PROMO_ACCENT}"></div>
<div style="font-size:16px;color:${PROMO_TEXT_2};text-align:center;line-height:1.35">${lines.join('<br>')}</div></body>`;
}

// ----- The run -----

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-store-shots-'));
  let browser = null;
  let canvas = null;
  try {
    // A copy of the extension, never the folder itself; it carries no key, so it gets its own id.
    const ext = path.join(work, 'extension-only');
    fs.cpSync(path.join(ROOT, 'extension-only'), ext, { recursive: true });
    const manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
    if (manifest.key) delete manifest.key;
    // Headless Chrome cannot show the prompt for the optional "nativeMessaging" permission (a permissions.request
    // never answers), so in this throwaway copy only it is granted at install. Nothing visible changes.
    manifest.permissions = [...new Set([...manifest.permissions, 'nativeMessaging'])];
    fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(manifest, null, 2));
    // The background script of the copy starts with the pictures' clock (its pages get it from open()).
    fs.writeFileSync(path.join(ext, 'picture-clock.js'), CLOCK_SHIM + '\n');
    fs.writeFileSync(path.join(ext, 'background.js'), "import './picture-clock.js';\n" + fs.readFileSync(path.join(ext, 'background.js'), 'utf8'));

    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', `/CN=${HOST}`,
      '-addext', `subjectAltName=DNS:${HOST}`, '-keyout', path.join(work, 'key.pem'), '-out', path.join(work, 'cert.pem')], { stdio: 'ignore' });
    canvas = await canvasServer({ key: fs.readFileSync(path.join(work, 'key.pem')), cert: fs.readFileSync(path.join(work, 'cert.pem')) });
    standInClaude(work, unpackedId(ext));

    browser = await launch({ work, extension: ext, args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`, '--ignore-certificate-errors'] });
    const worker = await browser.worker(manifest.name);
    await worker.eval(`easelStorage().kept.set('ai', { on: false })`);

    const page = await browser.open(`chrome-extension://${worker.id}/pages/dashboard.html`);
    // The welcome tour is for a first visit, not for the pictures.
    await page.eval(`(localStorage.setItem('cm.toured', 'true'), localStorage.setItem('cm.chatOpen', 'false'), 1)`);
    await page.eval(`(location.reload(), 1)`);
    await sleep(1500);
    if (!await page.until(`Boolean(document.getElementById('setup-canvas'))`)) throw new Error('the first page did not ask for Canvas');
    await page.eval(`(document.getElementById('setup-canvas').value = ${JSON.stringify(canvas.base)}, document.querySelector('#setup form').requestSubmit(), 1)`);
    if (!await page.until(`!document.getElementById('tabs').hidden && !document.getElementById('refresh').disabled`)) throw new Error('Canvas was not read');
    await page.until(`Boolean(data && data.courses.every((c) => c.syllabus))`);

    const shot = async (name) => { await sleep(800); await page.shot(path.join(OUT, name)); };
    const ready = {};
    // Picture 3 is what works without AI: the announcements as Canvas has them.
    await page.eval(`(location.hash = '#updates', 1)`);
    await sleep(400);
    await page.eval(`(window.scrollTo(0, 0), 1)`);
    await shot('3-updates.png');

    // The rest with AI on, as a student who set up Claude Code would have it.
    await worker.eval(`easelStorage().kept.set('ai', { on: true })`);
    await page.eval(`(location.hash = '#classes', load(false), 1)`);
    ready.grades = await page.until(`data.chatReady && data.courses.filter((c) => c.calculated && c.calculated.state === 'ready').length >= 3 && calcReading.size === 0`, 150);
    await page.eval(`(location.hash = '#todo', load(false), 1)`);
    await sleep(600);
    await page.eval(`(window.scrollTo(0, 0), 1)`);
    await shot('1-to-do.png');
    await page.eval(`(location.hash = '#classes', 1)`);
    await sleep(400);
    await page.eval(`(window.scrollTo(0, 0), 1)`);
    await shot('2-classes.png');

    await page.eval(`(location.hash = '#todo', 1)`);
    await sleep(400);
    await page.eval(`(openAssignment(data.items.find((i) => i.id === 101 || String(i.id).endsWith(':101')) || data.items.find((i) => /Lab 9/.test(i.title || i.name)), (() => { const c = data.courses.find((x) => x.code === 'BIO 101'); return { ...c, color: classColors(data.courses.map((x) => x.id)).get(c.id) }; })()), 1)`);
    ready.sheet = await page.until(`Boolean(document.querySelector('dialog[open] .todo-summary')) && !document.querySelector('dialog[open] .btn.busy') && !/^(Reading|Collecting)/.test(document.querySelector('dialog[open] .sheet-status').textContent)`);
    await page.eval(`(document.querySelector('dialog[open]').scrollTop = 0, document.activeElement && document.activeElement.blur(), 1)`);
    await shot('4-assignment.png');
    await page.eval(`(document.querySelector('dialog[open]').close(), 1)`);
    // Closing the sheet hands the keyboard back to the row that opened it, which can scroll the list
    // to that row. The last picture starts from the top, like the first.
    await sleep(400);
    await page.eval(`(document.activeElement && document.activeElement.blur(), window.scrollTo(0, 0), 1)`);
    await sleep(300);

    await page.click('#ask');
    await sleep(600);
    await page.eval(`(askChat(${JSON.stringify(QUESTION)}), 1)`);
    ready.chat = await page.until(`chat.messages.length >= 2 && !chat.busy && !chat.messages[1].error`);
    await page.eval(`(document.activeElement && document.activeElement.blur(), 1)`);
    await shot('5-ask-easel.png');

    const errors = page.errors().filter((e) => !/401/.test(e));
    const promo = await browser.open('about:blank', { width: 440, height: 280 });
    const svg = fs.readFileSync(path.join(ext, 'icons', 'easel.svg'), 'utf8');
    await promo.eval(`(document.documentElement.innerHTML = ${JSON.stringify(promoHtml(svg, PROMO_LINES))}, 1)`);
    await sleep(500);
    await promo.shot(path.join(OUT, 'promo-440x280.png'));

    console.log(JSON.stringify({ out: OUT, ready, errors }, null, 2));
    if (Object.values(ready).some((ok) => !ok) || errors.length) process.exitCode = 1;
  } finally {
    if (browser) browser.stop();
    if (canvas) canvas.close();
    await sleep(1500);
    fs.rmSync(work, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error('FAILED', e.stack || e.message); process.exitCode = 1; });
