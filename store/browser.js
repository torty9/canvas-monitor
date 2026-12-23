// The browser the pictures are taken in, for store/screenshots.js and site/pictures.js: Playwright's
// Chrome for Testing (headless, a throwaway profile, stopped by its PID) with a copy of extension-only/
// loaded, a stand-in Canvas with made-up classes served here over HTTPS, and a stand-in for the Claude
// CLI behind the real helper (host/ai-host.js), set up for this profile only. Nothing is asked of any
// real Canvas or AI, and nothing of the owner's Chrome or Easel data is read or touched.
//
// Needs: Node 22+, openssl (for the stand-in's certificate), and Playwright's Chromium in
// ~/Library/Caches/ms-playwright/chromium-*/ (`npx playwright install chromium` puts it there).
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
// The window a page opens in, unless a size is given.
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
  // A tab at `url`, laid out at `size`, on the pictures' clock. `background` opens it without taking the front.
  async function open(url, size = SIZE, { background = false } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', background });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    for (const domain of ['Runtime', 'Log', 'Page']) await send(`${domain}.enable`, {}, sessionId);
    const metrics = ({ width, height, scale = 1 }) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false }, sessionId);
    await metrics(size);
    const scheme = (value) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }, { name: 'prefers-reduced-motion', value: 'reduce' }] }, sessionId);
    await scheme('light');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK_SHIM }, sessionId);
    await send('Page.navigate', { url }, sessionId);
    await sleep(1200);
    const page = {
      eval: (expr) => evaluate(sessionId, expr),
      errors: () => errorsOf(sessionId),
      // The size the page is laid out at, and how many picture pixels each of its own takes.
      metrics,
      // 'light' or 'dark', as the computer's setting would say.
      scheme,
      // Anything else DevTools can be asked about this tab.
      send: (method, params) => send(method, params, sessionId),
      // What is on screen, as PNG bytes.
      // With a clip ({ x, y, width, height } in the page's own coordinates), only that stretch of it.
      capture: async (clip) => Buffer.from((await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }, sessionId)).data, 'base64'),
      shot: async (file) => fs.writeFileSync(file, await page.capture()),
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
  return { worker, open, stop };
}

// ----- The stand-in Canvas: made-up classes, made-up grades -----

const DAY = 24 * 3600e3;
// Due times on the hour or at 11:59 pm, so the pictures read cleanly.
const at = (d, hour = 23, minute = 59) => { const x = new Date(Date.now() + CLOCK + d * DAY); x.setHours(hour, minute, 0, 0); return x.toISOString(); };
const graded = (score, d = -6) => ({ submitted_at: at(d), workflow_state: 'graded', score });
// Each class's Canvas grade is the one Easel calculates from the same scores and the syllabus, so every
// card says the two match; and each class has work left that the grade still depends on.
const COURSES = [
  { id: 10, name: 'Introductory Biology', course_code: 'BIO 101', score: 92.85, grade: 'A-', weights: true,
    groups: [{ id: 11, name: 'Homework', group_weight: 20, rules: { drop_lowest: 1 } }, { id: 12, name: 'Labs', group_weight: 30 }, { id: 13, name: 'Exams', group_weight: 50 }],
    // Paragraphs of different lengths, as a real syllabus has: Easel tells them apart by that.
    syllabus: ['Introductory Biology, Fall 2026. Lectures are on Monday, Wednesday and Friday at 10:00 am in the Life Sciences building, and the weekly lab meets on Tuesday afternoons in Lab Wing B. Office hours are on the course home page.',
      'Grading: homework 20%, labs 30%, exams 50%. The lowest homework score is dropped.',
      'Letter grades: A 93, A- 90, B+ 87, B 83, B- 80, C+ 77, C 73.',
      'Lab reports use the report template and are due two days after the lab. Late lab reports lose 10% per day.',
      'Lab 9, on enzyme kinetics, is the last lab of the term. Its report is due two days after the lab, like the others.',
      'The final exam is on December 14 at 9:00 am in Hall 2.224.'],
    as: [
      { id: 101, name: 'Lab 9 report: enzyme kinetics', g: 12, pts: 50, due: at(2), types: ['online_upload'], description: '<p>Write up the enzyme kinetics lab using the report template. Include your raw data table, a Michaelis-Menten plot, and a one-page discussion.</p>' },
      { id: 102, name: 'Homework 11', g: 11, pts: 20, due: at(4), types: ['online_quiz'] },
      { id: 103, name: 'Homework 10', g: 11, pts: 20, due: at(-3), types: ['online_quiz'], sub: graded(18) },
      { id: 104, name: 'Homework 9', g: 11, pts: 20, due: at(-10), types: ['online_quiz'], sub: graded(19, -10) },
      { id: 105, name: 'Lab 8 report', g: 12, pts: 50, due: at(-12), types: ['online_upload'], sub: graded(46, -12) },
      { id: 106, name: 'Exam 2', g: 13, pts: 100, due: at(-20), types: ['on_paper'], sub: graded(93, -20) },
      { id: 107, name: 'Exam 1', g: 13, pts: 100, due: at(-50), types: ['on_paper'], sub: graded(92, -50) },
      { id: 108, name: 'Final exam', g: 13, pts: 100, due: at(13, 9, 0), types: ['on_paper'] },
    ],
    // The Modules page, as the materials reader asks for it: items point at assignments (by id) or at pages (by slug).
    modules: [
      { id: 191, name: 'Module 9: Enzymes', items: [{ page: 'module-9-overview' }, { a: 104 }, { a: 101 }] },
      { id: 192, name: 'Module 10: Cell respiration', items: [{ a: 103 }] },
      { id: 193, name: 'Module 11: Photosynthesis', items: [{ a: 102 }] },
      { id: 194, name: 'Module 12: Final exam review', items: [{ page: 'final-exam-study-guide' }, { a: 108 }] },
    ],
    // Headings on their own lines, as a Canvas page has them: Easel takes a section by its heading.
    pages: {
      'module-9-overview': { title: 'Module 9 overview', d: -12, body: ['<h3>This week</h3>', '<p>Enzymes: how they speed up reactions, and what changes how fast they work. Read chapter 6 before Monday’s lecture.</p>',
        '<h3>Lab 9 report</h3>', '<p>Use the new report template in this module, not the earlier one. Plot reaction rate against substrate concentration, and estimate Km and Vmax from your plot.</p>',
        '<h3>Homework 9</h3>', '<p>Ten questions on chapter 6, in Canvas.</p>'] },
      'final-exam-study-guide': { title: 'Final exam study guide', d: -6, body: ['<p>The final exam is cumulative, with most questions on Modules 9 to 11. It has 50 multiple-choice questions and 3 short-answer questions.</p>',
        '<h3>Enzymes</h3>', '<p>What an enzyme does to activation energy. How to read a Michaelis-Menten plot. How temperature, pH, and inhibitors change the rate of a reaction.</p>',
        '<h3>Cell respiration</h3>', '<p>Glycolysis, the Krebs cycle, and the electron transport chain: where each takes place, and what each makes.</p>',
        '<h3>Photosynthesis</h3>', '<p>The light reactions and the Calvin cycle, and how the two are linked.</p>',
        '<h3>Genetics</h3>', '<p>Mendel’s laws, Punnett squares for one and two traits, and how DNA is copied.</p>'] },
    } },
  { id: 20, name: 'World History since 1500', course_code: 'HIS 110', score: 86.0, grade: 'B', weights: true,
    groups: [{ id: 21, name: 'Essays', group_weight: 50 }, { id: 22, name: 'Reading responses', group_weight: 25 }, { id: 23, name: 'Final', group_weight: 25 }],
    syllabus: ['World History since 1500, Fall 2026. We meet Tuesday and Thursday at 1:00 pm.',
      'Grading: essays are 50% of the grade, reading responses 25% and the final exam 25%.',
      'Reading responses are posted to the discussion board by 9:00 am on the day of class.',
      'Essay 3 is due December 2 at 11:59 pm. Late essays lose one third of a letter grade per day.',
      'The final exam is on December 16 at 2:00 pm.'],
    as: [
      { id: 201, name: 'Essay 3: The long nineteenth century', g: 21, pts: 100, due: at(3), types: ['online_upload'], description: '<p>1,500 words on one of the three prompts. Chicago-style footnotes, at least four primary sources from the course reader.</p>' },
      { id: 202, name: 'Reading response 12', g: 22, pts: 10, due: at(1, 9, 0), types: ['discussion_topic'] },
      { id: 203, name: 'Reading response 11', g: 22, pts: 10, due: at(-1, 9, 0), types: ['discussion_topic'] },
      { id: 204, name: 'Essay 2', g: 21, pts: 100, due: at(-25), types: ['online_upload'], sub: graded(84, -25) },
      { id: 205, name: 'Essay 1', g: 21, pts: 100, due: at(-55), types: ['online_upload'], sub: graded(88, -55) },
    ] },
  { id: 30, name: 'Calculus I', course_code: 'MATH 201', score: 80.29, grade: 'B-', weights: true,
    groups: [{ id: 31, name: 'Problem sets', group_weight: 30 }, { id: 32, name: 'Midterms', group_weight: 40 }, { id: 33, name: 'Final exam', group_weight: 30 }],
    syllabus: ['Calculus I, Fall 2026. Lectures Monday to Thursday at 8:00 am.',
      'Grading: problem sets are 30% of the grade, the two midterms 40% and the final exam 30%. The lowest two problem sets are dropped.',
      'Problem sets are due Tuesdays at 11:59 pm. No late problem sets are accepted.',
      'The final exam is on December 12 at 7:00 pm.'],
    as: [
      { id: 301, name: 'Problem set 12', g: 31, pts: 25, due: at(0, 23, 59), types: ['online_upload'] },
      { id: 302, name: 'Problem set 13', g: 31, pts: 25, due: at(7), types: ['online_upload'] },
      { id: 303, name: 'Extra credit: integration worksheet', g: 31, pts: 5, due: at(8), types: ['online_upload'] },
      { id: 304, name: 'Midterm 2', g: 32, pts: 100, due: at(-18), types: ['on_paper'], sub: graded(74, -18) },
      { id: 305, name: 'Midterm 1', g: 32, pts: 100, due: at(-48), types: ['on_paper'], sub: graded(81, -48) },
      { id: 306, name: 'Problem set 11', g: 31, pts: 25, due: at(-7), types: ['online_upload'], sub: graded(21, -7) },
    ] },
  // Graded by points, without weights in Canvas: the syllabus says what each part is worth.
  { id: 40, name: 'College Composition', course_code: 'ENG 150', score: 94.29, grade: 'A', weights: false,
    groups: [{ id: 41, name: 'Assignments', group_weight: 0 }],
    syllabus: ['College Composition, Fall 2026. We meet Monday and Wednesday at 11:00 am in the Humanities building. Bring a printed copy of your current draft to every class.',
      'Grading: three drafts (50 points each), three peer reviews (20 points each), four reading journals (35 points each), and the final portfolio (150 points), 500 points in all.',
      'Letter grades: A 93%, A- 90%, B+ 87%, B 83%, B- 80%.',
      'Peer reviews are due two days after each draft. Reading journal 4 is due December 11 at 11:59 pm.',
      'The final portfolio is due December 9 at 5:00 pm.'],
    as: [
      { id: 401, name: 'Final portfolio', g: 41, pts: 150, due: at(8, 17, 0), types: ['online_upload'] },
      { id: 402, name: 'Peer review: draft 3', g: 41, pts: 20, due: at(5), types: ['online_text_entry'] },
      { id: 403, name: 'Draft 3', g: 41, pts: 50, due: at(3), types: ['online_upload'], sub: { submitted_at: at(-2), workflow_state: 'submitted' } },
      { id: 404, name: 'Reading journal 4', g: 41, pts: 35, due: at(10), types: ['online_text_entry'] },
      { id: 405, name: 'Reading journal 3', g: 41, pts: 35, due: at(-6), types: ['online_text_entry'], sub: graded(33, -6) },
      { id: 406, name: 'Peer review: draft 2', g: 41, pts: 20, due: at(-19), types: ['online_text_entry'], sub: graded(19, -19) },
      { id: 407, name: 'Draft 2', g: 41, pts: 50, due: at(-21), types: ['online_upload'], sub: graded(47, -21) },
      { id: 408, name: 'Reading journal 2', g: 41, pts: 35, due: at(-34), types: ['online_text_entry'], sub: graded(34, -34) },
      { id: 409, name: 'Peer review: draft 1', g: 41, pts: 20, due: at(-40), types: ['online_text_entry'], sub: graded(20, -40) },
      { id: 410, name: 'Draft 1', g: 41, pts: 50, due: at(-42), types: ['online_upload'], sub: graded(46, -42) },
      { id: 411, name: 'Reading journal 1', g: 41, pts: 35, due: at(-62), types: ['online_text_entry'], sub: graded(32, -62) },
    ] },
];
// Three weeks of announcements, newest first. Three of them give a date (a deadline word and a date in
// one sentence: what Easel's "With dates" picks out); the other four do not.
const ANNOUNCEMENTS = [
  { id: 1, c: 10, title: 'Final exam room and what to bring', d: -1, text: 'The final exam is on December 14 at 9:00 am in Hall 2.224, not in our usual room. Bring a pencil, your student ID and a non-graphing calculator. A review session is on December 11 at 5 pm.', summary: 'The final is December 14 at 9:00 am in Hall 2.224, not the usual room, with a review session on December 11 at 5 pm. Bring a pencil, your ID, and a non-graphing calculator.' },
  { id: 2, c: 20, title: 'Essay 3 deadline moved', d: -2, text: 'Because of the library closure, Essay 3 is now due Friday December 4 at 11:59 pm instead of Wednesday. Submit as a PDF.', summary: 'Essay 3 is now due Friday, December 4, at 11:59 pm instead of Wednesday. Submit it as a PDF.' },
  { id: 3, c: 30, title: 'Office hours this week', d: -3, text: 'Office hours move to Thursday 3 to 5 pm this week. Problem set 12 is still due Tuesday at 11:59 pm.', summary: 'Office hours are Thursday 3 to 5 pm this week. Problem set 12 is still due Tuesday at 11:59 pm.' },
  { id: 4, c: 10, title: 'Lab 9 report: new template', d: -4, text: 'The Lab 9 report uses the new report template in Module 9, not the one from earlier labs. Submit it as one PDF, with the data table, the plot, and the discussion in that order.', summary: 'The Lab 9 report uses the new template in Module 9. Submit it as one PDF: data table, plot, then discussion.' },
  { id: 5, c: 40, title: 'Peer review groups for draft 3', d: -5, text: 'Your peer review groups for draft 3 are on the People page. Read your partners’ drafts closely and leave comments they can use.', summary: 'Peer review groups for draft 3 are on the People page.' },
  { id: 6, c: 10, title: 'Study guide for the final', d: -6, text: 'The study guide for the final is in Module 12. It lists the topics and the kinds of questions to expect.', summary: 'The study guide for the final is in Module 12, with the topics and the kinds of questions.' },
  { id: 7, c: 20, title: 'Reading for this week', d: -8, text: 'This week we read chapters 14 and 15 of the course reader. Come ready to talk about the debate over industrialization.', summary: 'This week’s reading is chapters 14 and 15 of the course reader.' },
];

function canvasServer(tls) {
  let base = '';
  const server = https.createServer(tls, (req, res) => {
    const json = (body, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    const url = new URL(req.url, base);
    const p = url.pathname;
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
    // Modules with their items in one answer, as Canvas gives them for include[]=items. A class without any has an empty list.
    if ((m = /^\/api\/v1\/courses\/(\d+)\/modules$/.exec(p))) {
      const c = course(m[1]);
      return json((c.modules || []).map((mod) => ({ id: mod.id, name: mod.name, state: 'unlocked', unlock_at: null, items: mod.items.map((it, n) => {
        const item = { id: mod.id * 100 + n, indent: 0, html_url: `${base}/courses/${c.id}/modules/items/${mod.id * 100 + n}` };
        if (it.page) return { ...item, type: 'Page', title: c.pages[it.page].title, page_url: it.page };
        const a = c.as.find((x) => x.id === it.a);
        return { ...item, type: 'Assignment', title: a.name, content_id: a.id, content_details: { due_at: a.due, points_possible: a.pts } };
      }) })));
    }
    if ((m = /^\/api\/v1\/courses\/(\d+)\/pages\/([a-z0-9-]+)$/.exec(p))) {
      const c = course(m[1]);
      const page = c && c.pages && c.pages[m[2]];
      if (page) return json({ url: m[2], title: page.title, body: page.body.join('\n'), updated_at: at(page.d, 9, 0), html_url: `${base}/courses/${c.id}/pages/${m[2]}`, locked_for_user: false });
    }
    // Only the classes asked for, and only from the stretch of time asked for: three weeks for a sync, the term for the materials.
    if (p === '/api/v1/announcements') {
      const codes = url.searchParams.getAll('context_codes[]');
      const from = Date.parse(url.searchParams.get('start_date') || '') || -Infinity;
      return json(ANNOUNCEMENTS.filter((a) => (!codes.length || codes.includes(`course_${a.c}`)) && Date.parse(at(a.d, 10, 30)) >= from)
        .map((a) => ({ id: a.id, context_code: `course_${a.c}`, title: a.title, posted_at: at(a.d, 10, 30), html_url: `${base}/courses/${a.c}/discussion_topics/${a.id}`, message: `<p>${a.text}</p>` })));
    }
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
  'ENG 150': { found: true, basis: 'points', categories: [{ name: 'Drafts', weight: 150, items: ['Draft 1', 'Draft 2', 'Draft 3'] }, { name: 'Peer reviews', weight: 60, items: ['Peer review: draft 1', 'Peer review: draft 2', 'Peer review: draft 3'] },
    { name: 'Reading journals', weight: 140, items: ['Reading journal 1', 'Reading journal 2', 'Reading journal 3', 'Reading journal 4'] }, { name: 'Final portfolio', weight: 150, items: ['Final portfolio'] }],
  scale: [{ letter: 'A', min: 93 }, { letter: 'A-', min: 90 }, { letter: 'B+', min: 87 }, { letter: 'B', min: 83 }, { letter: 'B-', min: 80 }] },
};
const ASSIGNMENT = { summary: 'A written report on the enzyme kinetics lab, on the new report template and submitted as one PDF.', steps: ['Fill in the raw data table from your lab notebook', 'Make the Michaelis-Menten plot with labeled axes', 'Write the one-page discussion, interpreting Km and Vmax', 'Submit the report as one PDF, in the order the template gives'], headsUp: 'The discussion is worth 30 of the 50 points, and late reports lose 10% per day.' };
const QUESTION = 'What does the study guide say is on the final?';
// From the BIO 101 study guide page and the Nov 30 announcement, both in the stand-in Canvas. `base` is that Canvas, for the link.
const answerFor = (base) => `The [study guide](${base}/courses/10/pages/final-exam-study-guide) lists four topics for the BIO 101 final, which is cumulative:

- Enzymes and Michaelis-Menten plots
- Cell respiration, from glycolysis to ATP
- Photosynthesis and the Calvin cycle
- Genetics: Mendel’s laws and Punnett squares

It’s on **December 14 at 9:00 AM** in Hall 2.224, not the usual room.`;

function standInClaude(work, extensionId, base) {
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
    say({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'materials/bio-101/pages/final-exam-study-guide.md' } }] } });
    text = ${JSON.stringify(answerFor(base))};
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

// ----- The stage -----

// Everything a run of pictures needs, started: `browser`, Easel's background script (`worker`, with AI
// off), the stand-in `canvas`, and the copy of the extension (`ext`). `close()` stops and removes it all.
// `args` are further switches for the browser.
async function stage({ args = [] } = {}) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-pictures-'));
  let browser = null;
  let canvas = null;
  const close = async () => {
    if (browser) browser.stop();
    if (canvas) canvas.close();
    await sleep(1500);
    fs.rmSync(work, { recursive: true, force: true });
  };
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
    standInClaude(work, unpackedId(ext), canvas.base);

    browser = await launch({ work, extension: ext, args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`, '--ignore-certificate-errors', ...args] });
    const worker = await browser.worker(manifest.name);
    await worker.eval(`easelStorage().kept.set('ai', { on: false })`);
    return { browser, worker, canvas, ext, close };
  } catch (e) {
    await close();
    throw e;
  }
}

// Connects the stand-in Canvas the way a student does, on the first page of a dashboard tab, and waits
// until everything is read. The welcome tour is for a first visit, not for the pictures; To Do lists only
// what is still to do.
async function connect(page, canvas) {
  await page.eval(`(localStorage.setItem('cm.toured', 'true'), localStorage.setItem('cm.chatOpen', 'false'), localStorage.setItem('cm.showDone', 'false'), 1)`);
  await page.eval(`(location.reload(), 1)`);
  await sleep(1500);
  if (!await page.until(`Boolean(document.getElementById('setup-canvas'))`)) throw new Error('the first page did not ask for Canvas');
  await page.eval(`(document.getElementById('setup-canvas').value = ${JSON.stringify(canvas.base)}, document.querySelector('#setup form').requestSubmit(), 1)`);
  if (!await page.until(`!document.getElementById('tabs').hidden && !document.getElementById('refresh').disabled`)) throw new Error('Canvas was not read');
  await page.until(`Boolean(data && data.courses.every((c) => c.syllabus))`);
}

module.exports = { stage, connect, sleep, PICTURE_DAY, QUESTION, COURSES };
