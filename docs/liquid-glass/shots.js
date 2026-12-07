// Visual-QA screenshot matrix for Easel's pages (extension-only/pages), built on the approach of
// store/screenshots.js (copied below: that file runs on require and exports nothing).
//
//   node shots.js <output-folder>
//
// Needs Node 22+, openssl, and Playwright's Chrome for Testing in ~/Library/Caches/ms-playwright/chromium-*/.
// Nothing is asked of any real Canvas or AI; the owner's Chrome and Easel data are never touched.
// ---------------------------------------------------------------------------------------------
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.resolve(process.argv[2] || '');
if (!process.argv[2]) { console.error('usage: node shots.js <output-folder>'); process.exit(2); }
const HOST = 'easel-demo.instructure.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    '--disable-sync', '--disable-default-apps', '--hide-scrollbars', '--lang=en-US', '--window-size=1280,800',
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
  // One tab. setup() sets size, scheme and the extra media features for what is shot next; they stay across navigations.
  async function open() {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    for (const domain of ['Runtime', 'Log', 'Page']) await send(`${domain}.enable`, {}, sessionId);
    // A headless tab that does not count as focused is not always given its scroll events: with this it is.
    await send('Emulation.setFocusEmulationEnabled', { enabled: true }, sessionId);
    const page = {
      eval: (expr) => evaluate(sessionId, expr),
      errors: () => errorsOf(sessionId),
      // Returns the features Chrome did not take (it does not say; matchMedia is asked afterwards).
      setup: async ({ width, height, scheme, features = [] }) => {
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: width < 600 }, sessionId);
        const list = [{ name: 'prefers-color-scheme', value: scheme }, ...features];
        await send('Emulation.setEmulatedMedia', { features: list }, sessionId);
      },
      navigate: async (url) => {
        await send('Page.navigate', { url }, sessionId);
        await sleep(300);
        await page.until(`document.readyState === 'complete'`, 50);
      },
      shot: async (file) => fs.writeFileSync(file, Buffer.from((await send('Page.captureScreenshot', { format: 'png' }, sessionId)).data, 'base64')),
      // A real click (it counts as the user's), in the middle of what the selector finds (optionally the one holding some text).
      click: async (selector, { text = null, scroll = true } = {}) => {
        const box = await page.eval(`(() => { const els = [...document.querySelectorAll(${JSON.stringify(selector)})].filter((e) => !${JSON.stringify(text)} || e.textContent.includes(${JSON.stringify(text)})); const el = els[0]; if (!el) return null; if (${scroll}) el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); if (!r.width) return null; return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
        if (!box) throw new Error(`nothing to click at ${selector}${text ? ' with ' + text : ''}`);
        for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 }, sessionId);
      },
      until: async (expr, tries = 100) => {
        for (let i = 0; i < tries; i++) {
          if (await page.eval(expr).catch(() => false)) return true;
          await sleep(200);
        }
        return false;
      },
      close: () => send('Target.closeTarget', { targetId }).catch(() => {}),
    };
    return page;
  }
  return { worker, open, stop, pid: child.pid };
}

// ----- The stand-in Canvas: made-up classes, made-up grades -----

const DAY = 24 * 3600e3;
// Due times on the hour or at 11:59 pm, so the pictures read cleanly.
const at = (d, hour = 23, minute = 59) => { const x = new Date(Date.now() + d * DAY); x.setHours(hour, minute, 0, 0); return x.toISOString(); };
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
  { id: 1, c: 10, title: 'Final exam room and what to bring', d: -1, text: 'The final exam is on December 14 at 9:00 am in Hall 2.224, not in our usual room. Bring a pencil, your student ID and a non-graphing calculator. A review session is on December 11 at 5 pm.', summary: 'The final is December 14 at 9:00 am in Hall 2.224, not the usual room. Bring a pencil, your ID and a non-graphing calculator; a review session is December 11 at 5 pm.' },
  { id: 2, c: 20, title: 'Essay 3 deadline moved', d: -2, text: 'Because of the library closure, Essay 3 is now due Friday December 4 at 11:59 pm instead of Wednesday. Submit as a PDF.', summary: 'Essay 3 is now due Friday, December 4 at 11:59 pm instead of Wednesday. Submit it as a PDF.' },
  { id: 3, c: 30, title: 'Office hours this week', d: -3, text: 'Office hours move to Thursday 3 to 5 pm this week. Problem set 12 is still due tonight at 11:59 pm.', summary: 'Office hours are Thursday 3 to 5 pm this week. Problem set 12 is still due tonight at 11:59 pm.' },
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
const ANSWER = 'Three things are due before Friday:\n\n- **Problem set 12** (MATH 201): tonight at 11:59 PM\n- **Reading response 12** (HIS 110): tomorrow at 9:00 AM\n- **Lab 9 report** (BIO 101): in 2 days at 11:59 PM\n\nReading response 11 for HIS 110 is overdue, and Canvas still accepts it.';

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
    else if (input.includes('<announcement ')) { const out = {}; for (const m of input.matchAll(/<announcement number="(\\d+)"[^>]*>\\nTitle: ([^\\n]+)/g)) out[m[1]] = summaries[m[2]] || 'An update from your instructor.'; text = JSON.stringify(out); }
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

// ===== The matrix =====
// Everything above is the approach of store/screenshots.js; everything below is this script's own.

const LOOKS = ['light', 'dark'];
const SIZES = [{ width: 1280, height: 800 }, { width: 390, height: 844 }];
const VARIANTS = [ // 1280 only, light, for screens 02, 03 and 06
  { name: 'reduced-transparency', features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }], probe: '(prefers-reduced-transparency: reduce)' },
  { name: 'contrast-more', features: [{ name: 'prefers-contrast', value: 'more' }], probe: '(prefers-contrast: more)' },
  { name: 'forced-colors', features: [{ name: 'forced-colors', value: 'active' }], probe: '(forced-colors: active)' },
];
const VARIANT_SCREENS = ['02', '03', '06'];
const SETTLE = 900; // the bar's transition takes about 0.5 s

async function main() {
  const started = Date.now();
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (/\.png$|^index\.html$/.test(f)) fs.rmSync(path.join(OUT, f)); // a rerun replaces the last run
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-vqa-shots-'));
  let browser = null;
  let canvas = null;
  const made = []; // { file, id, label, scheme, width, variant }
  const skipped = [];
  const notes = [];
  try {
    const ext = path.join(work, 'extension-only');
    fs.cpSync(path.join(ROOT, 'extension-only'), ext, { recursive: true });
    const manifest = JSON.parse(fs.readFileSync(path.join(ext, 'manifest.json'), 'utf8'));
    if (manifest.key) delete manifest.key;
    // Headless Chrome cannot show the prompt for the optional "nativeMessaging" permission (a permissions.request
    // never answers), so in this throwaway copy only it is granted at install. Nothing visible changes.
    manifest.permissions = [...new Set([...manifest.permissions, 'nativeMessaging'])];
    fs.writeFileSync(path.join(ext, 'manifest.json'), JSON.stringify(manifest, null, 2));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', `/CN=${HOST}`,
      '-addext', `subjectAltName=DNS:${HOST}`, '-keyout', path.join(work, 'key.pem'), '-out', path.join(work, 'cert.pem')], { stdio: 'ignore' });
    canvas = await canvasServer({ key: fs.readFileSync(path.join(work, 'key.pem')), cert: fs.readFileSync(path.join(work, 'cert.pem')) });
    standInClaude(work, unpackedId(ext));
    browser = await launch({ work, extension: ext, args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`, '--ignore-certificate-errors'] });
    const worker = await browser.worker(manifest.name);
    const base = `chrome-extension://${worker.id}/pages/`;
    const page = await browser.open();

    let current = null; // { scheme, width, height, variant }
    const setMode = async (mode, features = []) => { current = mode; await page.setup({ ...mode, features }); };
    const goto = async (url) => { await page.navigate('about:blank'); await page.navigate(base + url); };
    let aiExpected = false;
    const dashReady = () => page.until(`Boolean(document.getElementById('tabs') && !document.getElementById('tabs').hidden && !document.getElementById('refresh').disabled && document.querySelector('#app .row, #app .empty, #app .card')) && (${aiExpected} ? data.chatReady : true)`, 100);
    const dash = async (hash) => { await goto(`dashboard.html#${hash}`); if (!await dashReady()) notes.push(`dashboard #${hash} was not ready at ${current.scheme} ${current.width}`); await sleep(SETTLE); };
    const scrollTo = async (y) => { await page.eval(`(window.scrollTo(0, ${y}), 1)`); await sleep(SETTLE); };
    const snap = async (id, label) => {
      const v = current.variant;
      const file = `${id}.${current.scheme}.${current.width}${v ? '.' + v : ''}.png`;
      await sleep(150);
      await page.shot(path.join(OUT, file));
      made.push({ file, id, label, scheme: current.scheme, width: current.width, variant: v || '' });
    };
    const skip = (what, why) => { const line = `${what} @ ${current.scheme} ${current.width}${current.variant ? ' ' + current.variant : ''}: ${why}`; if (!skipped.includes(line)) skipped.push(line); };
    // The page's one scrolling element inside the open sheet (the dialog itself or something in it).
    const SCROLLER = `(() => { const d = document.querySelector('dialog[open]'); if (!d) return null; return [d, ...d.querySelectorAll('*')].find((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 4) || null; })()`;
    const closeDialogs = () => page.eval(`(document.querySelectorAll('dialog[open]').forEach((d) => d.close()), 1)`);

    // ----- the screens: each one is shot in the current mode -----
    const screens = [
      { id: '01', run: async () => { // not run through dash(): nothing is connected yet
        await goto('dashboard.html');
        if (!await page.until(`Boolean(document.getElementById('setup-canvas'))`)) return skip('01-first-run', 'the first page did not ask for Canvas');
        await sleep(SETTLE);
        await snap('01-first-run', 'First run (no Canvas yet)');
      } },
      { id: '02', run: async () => { await dash('todo'); await snap('02-todo', 'To Do, top'); } },
      { id: '03', run: async () => {
        await dash('todo');
        const room = await page.eval(`document.documentElement.scrollHeight - window.innerHeight`);
        if (room < 440) notes.push(`To Do only scrolls ${room}px at ${current.width}: the scrolled picture is not at 400px`);
        await page.eval(`(window.scrollTo(0, 400), 1)`);
        // Wait for what is wanted, not for a length of time: the class arrives with the page's own scroll event.
        if (!await page.until(`document.documentElement.classList.contains('scrolled')`, 25)) notes.push(`the bar did not turn into a capsule at ${current.scheme} ${current.width}`);
        await sleep(SETTLE);
        await snap('03-todo-scrolled', 'To Do, scrolled 400px (capsule)');
      } },
      { id: '04', run: async () => {
        await dash('classes');
        await page.until(`typeof calcReading !== 'undefined' && calcReading.size === 0`, 50);
        await sleep(SETTLE);
        await snap('04-classes', 'Classes, top');
        await scrollTo(400);
        await snap('04-classes-scrolled', 'Classes, scrolled 400px');
      } },
      { id: '05', run: async () => { await dash('updates'); await snap('05-updates', 'Updates'); } },
      { id: '06', run: async () => {
        await dash('todo');
        await page.click('#app .row .link', { text: 'Lab 9' });
        if (!await page.until(`Boolean(document.querySelector('dialog[open] .todo-summary')) && !document.querySelector('dialog[open] .btn.busy') && !/^(Loading|Collecting)/.test((document.querySelector('dialog[open] .sheet-status') || { textContent: '' }).textContent)`, 60)) {
          if (!await page.eval(`Boolean(document.querySelector('dialog[open]'))`)) return skip('06-sheet', 'the assignment sheet did not open');
          notes.push('the assignment sheet opened but its AI summary had not arrived');
        }
        await sleep(SETTLE);
        await page.eval(`(document.querySelector('dialog[open]').scrollTop = 0, document.activeElement && document.activeElement.blur(), 1)`);
        await snap('06-sheet', 'Assignment sheet');
        if (await page.eval(`Boolean(${SCROLLER})`)) {
          await page.eval(`(() => { const s = ${SCROLLER}; s.scrollTop = s.scrollHeight; return 1; })()`);
          await sleep(SETTLE);
          await snap('06-sheet-bottom', 'Assignment sheet, scrolled to the bottom');
        } else skip('06-sheet-bottom', 'the sheet does not scroll at this size');
        await closeDialogs();
      } },
      { id: '07', run: async () => {
        await dash('todo');
        await page.click('#add', { scroll: false });
        if (!await page.until(`Boolean(document.querySelector('dialog[open]'))`, 20)) return skip('07-add-dialog', 'the dialog did not open');
        await sleep(SETTLE);
        await snap('07-add-dialog', '"Add item" dialog');
        await closeDialogs();
      } },
      { id: '08', run: async () => {
        await dash('todo');
        await page.eval(`(localStorage.setItem('cm.chatOpen', 'false'), 1)`);
        if (!await page.until(`data.chatReady`, 50)) return skip('08-chat', 'the AI helper was not ready, so Ask Easel is not offered');
        // The last run's exchange is kept by the page (saveChat) and comes back after a reload: start from an empty chat.
        await page.eval(`(chat.abort && chat.abort.abort(), chat.messages = [], chat.sessionId = null, saveChat(), renderChatLog(), 1)`);
        await page.click('#ask', { scroll: false });
        await sleep(SETTLE);
        await snap('08-chat-empty', 'Ask Easel, empty');
        await page.eval(`(askChat(${JSON.stringify(QUESTION)}), 1)`);
        if (!await page.until(`chat.messages.length >= 2 && !chat.busy && !chat.messages[1].error`, 60)) skip('08-chat-exchange', 'the stand-in AI did not answer');
        else { await page.eval(`(document.activeElement && document.activeElement.blur(), 1)`); await sleep(SETTLE); await snap('08-chat-exchange', 'Ask Easel, one exchange'); }
        await page.eval(`(setChatOpen(false), localStorage.setItem('cm.chatOpen', 'false'), 1)`);
      } },
      { id: '09', run: async () => {
        await goto('dashboard.html#tour');
        if (!await page.until(`Boolean(document.querySelector('.tour .tour-card'))`, 60)) return skip('09-tour', 'the tour did not start');
        await sleep(SETTLE + 300);
        await snap('09-tour', 'First-run tour, first step');
      } },
      { id: '10', run: async () => {
        await dash('todo');
        await page.click('#app .row .lead.check:not(.on)', { scroll: false });
        if (!await page.until(`Boolean(document.querySelector('.toast'))`, 20)) return skip('10-toast', 'no toast appeared');
        await sleep(700); // the toast stays 6 s
        await snap('10-toast', 'Toast with Undo');
        await page.click('.toast button', { scroll: false }); // Undo: the mark is taken back
        await sleep(500);
      } },
      { id: '11', run: async () => {
        await goto('settings.html');
        await page.until(`['canvas-app', 'ai-app', 'data-app'].every((id) => document.getElementById(id).children.length) && Boolean(document.getElementById('erase'))`, 60);
        await sleep(SETTLE);
        await snap('11-settings', 'Settings, top');
        await page.eval(`(document.getElementById('ai').scrollIntoView(), 1)`); await sleep(SETTLE);
        await snap('11-settings-ai', 'Settings, AI section');
        await page.eval(`(document.getElementById('data').scrollIntoView(), 1)`); await sleep(SETTLE);
        await snap('11-settings-data', 'Settings, data section');
        // The confirm for erasing: opened, shot, cancelled. Only the Cancel button is ever pressed.
        await page.click('#erase', { scroll: false });
        if (!await page.until(`Boolean(document.querySelector('#erase-ask[open]'))`, 20)) skip('11-settings-erase-dialog', 'the confirm did not open');
        else { await sleep(SETTLE); await snap('11-settings-erase-dialog', 'Settings, "Erase everything?" confirm'); await page.click('#erase-no', { scroll: false }); await sleep(300); }
      } },
      { id: '12', run: async () => { await goto('privacy.html'); await sleep(SETTLE); await snap('12-privacy', 'Privacy'); } },
      { id: '13', run: async () => {
        await goto('syllabus.html?id=10'); // what the Classes cards link to: syllabusLink() in dashboard.js
        if (!await page.until(`Boolean(document.querySelector('.syllabus-part'))`, 30)) return skip('13-syllabus', 'no saved syllabus for the stand-in class');
        await sleep(SETTLE);
        await snap('13-syllabus', 'Saved syllabus page');
      } },
    ];
    const byId = (ids) => screens.filter((s) => ids.includes(s.id));
    const runScreens = async (list) => {
      for (const s of list) {
        try { await s.run(); } catch (e) { skip(`screen ${s.id}`, e.message); }
        try { await closeDialogs(); } catch { /* the page is gone or has none */ }
      }
    };

    // 1. First run, before anything is connected (also sets up each look).
    for (const scheme of LOOKS) for (const size of SIZES) { await setMode({ scheme, ...size }); if (!process.env.ONLY) await runScreens(byId(['01'])); }

    // 2. Connect the stand-in Canvas once, then turn AI on, as store/screenshots.js does.
    await setMode({ scheme: 'light', ...SIZES[0] });
    await goto('dashboard.html');
    await page.eval(`(localStorage.setItem('cm.toured', 'true'), localStorage.setItem('cm.chatOpen', 'false'), 1)`);
    await page.eval(`(location.reload(), 1)`);
    await sleep(1500);
    if (!await page.until(`Boolean(document.getElementById('setup-canvas'))`)) throw new Error('the first page did not ask for Canvas');
    await page.eval(`(document.getElementById('setup-canvas').value = ${JSON.stringify(canvas.base)}, document.querySelector('#setup form').requestSubmit(), 1)`);
    if (!await page.until(`!document.getElementById('tabs').hidden && !document.getElementById('refresh').disabled`)) throw new Error('Canvas was not read');
    await page.until(`Boolean(data && data.courses.every((c) => c.syllabus))`);
    await worker.eval(`easelStorage().kept.set('ai', { on: false })`);
    await sleep(500);
    await worker.eval(`easelStorage().kept.set('ai', { on: true })`);
    await page.eval(`(location.hash = '#classes', load(false), 1)`);
    if (!await page.until(`data.chatReady && data.courses.filter((c) => c.calculated && c.calculated.state === 'ready').length >= 3 && calcReading.size === 0`, 150)) notes.push('the AI helper or the grades were not ready after setup');
    await sleep(500);
    aiExpected = true;

    // 3. The matrix.
    const rest = screens.filter((s) => s.id !== '01' && (!process.env.ONLY || process.env.ONLY.split(',').includes(s.id))); // ONLY=06,08 for quick tries
    for (const scheme of LOOKS) for (const size of SIZES) { await setMode({ scheme, ...size }); await runScreens(rest); }

    // 4. The accessibility variants, 1280 only, light.
    for (const v of process.env.ONLY ? [] : VARIANTS) {
      await setMode({ scheme: 'light', ...SIZES[0], variant: v.name }, v.features);
      await goto('dashboard.html#todo');
      const took = await page.eval(`matchMedia(${JSON.stringify(v.probe)}).matches`);
      if (!took) { skipped.push(`variant ${v.name}: Chrome did not take ${v.features[0].name} (matchMedia ${v.probe} stays false); the pictures are taken anyway and look like the plain ones`); }
      await runScreens(byId(VARIANT_SCREENS));
    }

    const errors = [...new Set(page.errors().filter((e) => !/401/.test(e)))];
    if (errors.length) notes.push(...errors.map((e) => 'page error: ' + e.split('\n')[0]));
    writeIndex(made, skipped, notes);
    const secs = Math.round((Date.now() - started) / 1000);
    console.log(`${made.length} pictures in ${OUT} (${secs}s)`);
    console.log(made.map((m) => m.file).join('\n'));
    console.log(skipped.length ? '\nSKIPPED:\n' + skipped.join('\n') : '\nNothing skipped.');
    if (notes.length) console.log('\nNOTES:\n' + notes.join('\n'));
  } finally {
    if (browser) browser.stop();
    if (canvas) canvas.close();
    await sleep(1500);
    fs.rmSync(work, { recursive: true, force: true });
  }
}

function writeIndex(made, skipped, notes) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ids = [...new Set(made.map((m) => m.id))];
  const fig = (m, extra = '') => m ? `<figure class="${extra}"><a href="${esc(m.file)}"><img loading="lazy" src="${esc(m.file)}" alt="${esc(m.file)}"></a><figcaption>${esc(m.scheme)} ${m.width}${m.variant ? ' · ' + esc(m.variant) : ''}<br><code>${esc(m.file)}</code></figcaption></figure>` : '<figure class="gap">not taken</figure>';
  const find = (id, scheme, width, variant = '') => made.find((m) => m.id === id && m.scheme === scheme && m.width === width && m.variant === variant);
  const sections = ids.map((id) => {
    const label = made.find((m) => m.id === id).label;
    const row = (width, variant = '') => {
      const l = find(id, 'light', width, variant), d = find(id, 'dark', width, variant);
      return (l || d) ? `<div class="pair w${width}">${fig(l)}${fig(d)}</div>` : '';
    };
    const variants = [...new Set(made.filter((m) => m.id === id && m.variant).map((m) => m.variant))];
    return `<section id="${esc(id)}"><h2>${esc(label)}</h2>${row(1280)}${row(390)}${variants.map((v) => `<h3>${esc(v)}</h3>${row(1280, v)}`).join('')}</section>`;
  }).join('\n');
  fs.writeFileSync(path.join(OUT, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Easel screenshot matrix</title>
<style>body{font:14px system-ui;margin:24px;background:#eee;color:#111}h1{font-size:20px}h2{margin:36px 0 8px;font-size:17px;border-top:2px solid #999;padding-top:12px}h3{margin:12px 0 4px;font-size:13px;color:#555}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:6px 0}.pair.w390{grid-template-columns:repeat(2,minmax(0,300px))}
figure{margin:0;background:#fff;padding:6px;border:1px solid #bbb}img{width:100%;height:auto;display:block}figcaption{font-size:11px;color:#444;margin-top:4px}.gap{color:#999;padding:30px;text-align:center}
nav a{margin-right:10px}.skip{background:#fff3cd;padding:8px 12px;margin:8px 0}</style>
<h1>Easel screenshot matrix</h1><p>${esc(new Date().toString())} · ${made.length} pictures · light left, dark right</p>
<nav>${ids.map((id) => `<a href="#${esc(id)}">${esc(id)}</a>`).join('')}</nav>
${skipped.length ? `<div class="skip"><b>Skipped</b><ul>${skipped.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>` : ''}
${notes.length ? `<div class="skip"><b>Notes</b><ul>${notes.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>` : ''}
${sections}`);
}

main().then(() => process.exit(process.exitCode || 0), (e) => { console.error('FAILED', e.stack || e.message); process.exit(1); });
