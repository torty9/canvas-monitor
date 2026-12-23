// Takes the Chrome Web Store pictures in store/screenshots/: five screenshots at 1280×800 and
// the small promo tile at 440×280, from the extension-only Easel itself.
//
//   node store/screenshots.js            writes into store/screenshots/
//   node store/screenshots.js <folder>   writes somewhere else, to look before replacing
//
// The five, in the store's order: 1-to-do, 2-assignment, 3-ask-easel, 4-classes, 5-updates.
// Each is a caption band (a headline and one line under it, see CAPTIONS) over the page itself.
// The page is drawn at 1120×560 and scaled to 1280×640 (see UI), so its words are larger at
// store size than they would be at 1280×800.
//
// What runs is in store/browser.js: a copy of extension-only/ in Chrome for Testing, against a stand-in
// Canvas with made-up classes, and a stand-in for the Claude CLI behind the real helper that answers
// with sentences written for the pictures. Picture 5 is taken with AI off. The others with AI on: 1 and
// 2 show nothing written by AI (1 only the "Ask Easel" button), while 3 and 4 show the optional AI
// features.
//
// Needs what store/browser.js needs: Node 22+, openssl, and Playwright's Chromium.
// The pictures show one made-up week, the same whenever they are taken: it is always Tuesday,
// December 1, 2026, at ten in the morning in them (see "The day in the pictures" in store/browser.js).
const fs = require('fs');
const path = require('path');
const { stage, connect, sleep, QUESTION, COURSES } = require('./browser');

const OUT = path.resolve(process.argv[2] || path.join(__dirname, 'screenshots'));
const SIZE = { width: 1280, height: 800 };
// The page under the caption band: 1120×560 in the page's own pixels, drawn at 8/7, which is
// 1280×640 in the picture. The band takes the 160 above it.
const UI = { width: 1120, height: 560, scale: 8 / 7 };
const BAND = SIZE.height - UI.height * UI.scale;

// ----- The caption band -----

// One headline and one line under it for each picture, in the store's order.
const CAPTIONS = {
  '1-to-do.png': ['Everything due, in one list.', 'All your Canvas classes on one page, overdue work first.'],
  '2-assignment.png': ['See what your teacher said.', 'Open an assignment to see what the syllabus, announcements, and module files say about it.'],
  '3-ask-easel.png': ['Ask about your own classes.', 'With AI on, Ask Easel answers from your syllabus, announcements, and lecture slides.'],
  '4-classes.png': ['See where you stand.', 'With AI on, see your grade in each class and what you need on everything left.'],
  '5-updates.png': ['Find the dates teachers announce.', '3 weeks of announcements from every class, in one place.'],
};
// Easel's own type and colours, copied from the tokens at the top of extension-only/pages/dashboard.css (:root, light).
const TOKENS = {
  bg: '#f5f5f7', // --bg
  text: '#1d1d1f', // --text
  text2: '#636366', // --text-2
  font: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif', // --font
};
// Its colour field (--ambient): four lights, each [red, green, blue, strength, size and place], in the page's own units.
const FIELD = [[64, 156, 255, 0.16, '70vw 60vh at 12vw -8vh'], [175, 82, 222, 0.11, '60vw 55vh at 94vw 2vh'], [48, 176, 199, 0.1, '80vw 60vh at 62vw 108vh'], [255, 149, 0, 0.06, '50vw 50vh at -4vw 82vh']];
const field = (stronger = 1) => FIELD.map(([r, g, b, a, where]) => `radial-gradient(${where}, rgba(${r}, ${g}, ${b}, ${Math.min(1, a * stronger)}), transparent 70%)`).join(', ');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// A picture: the caption band on Easel's colour field, and the page under it (`png`, already 1280×640).
// The page's top edge fades in over a few pixels, so its own colour field runs on from the band's.
function captionHtml(png, [headline, line]) {
  return `<head><style>
html, body { margin: 0; }
body { width: ${SIZE.width}px; height: ${SIZE.height}px; overflow: hidden; background: ${field(1.4)}, ${TOKENS.bg}; font-family: ${TOKENS.font}; -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }
.band { box-sizing: border-box; height: ${BAND}px; padding: 0 64px 4px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center; }
h1 { margin: 0; font-size: 44px; line-height: 1.1; font-weight: 600; letter-spacing: -.022em; color: ${TOKENS.text}; }
p { margin: 0; font-size: 22px; line-height: 1.3; letter-spacing: -.005em; color: ${TOKENS.text2}; }
img { display: block; width: ${SIZE.width}px; height: ${SIZE.height - BAND}px; -webkit-mask-image: linear-gradient(transparent, #000 14px); mask-image: linear-gradient(transparent, #000 14px); }
</style></head><body><div class="band"><h1>${esc(headline)}</h1><p>${esc(line)}</p></div><img alt="" src="data:image/png;base64,${png.toString('base64')}"></body>`;
}

// ----- The promo tile -----

// The tile's own two lines. The tagline has Canvas's name in it and does not go beside the logo.
const PROMO_LINES = ['See what’s due.', 'See where you stand.'];
// A saturated field of the lights of the dashboard's colour field (--ambient in dashboard.css, its dark-mode
// values, which are the fuller ones): blue into purple, with the teal low on the left, at full strength. A
// shade over all of it keeps white words at 4.5:1 or more, so they still read at half size.
const PROMO_FIELD = 'radial-gradient(70% 90% at 8% 105%, rgba(64, 200, 224, .75), transparent 70%), linear-gradient(125deg, rgb(10, 132, 255) 15%, rgb(191, 90, 242) 95%)';
const PROMO_SHADE = 'linear-gradient(rgba(0, 0, 0, .22), rgba(0, 0, 0, .22))';

// The icon's tile fills 896 of its 1024 units, so it is drawn at 137 px for a tile of 120.
function promoHtml(svg, lines) {
  return `<body style='margin:0;width:440px;height:280px;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:${PROMO_SHADE}, ${PROMO_FIELD};font-family:${TOKENS.font};color:#fff;-webkit-font-smoothing:antialiased'>
<div style="display:flex;align-items:center;gap:14px">
<img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="137" height="137" alt="" style="margin:-8px;filter:drop-shadow(0 6px 14px rgba(0, 0, 0, .28))">
<div style="font-size:56px;line-height:1;font-weight:700;letter-spacing:-.022em">Easel</div></div>
<div style="font-size:26px;line-height:1.2;font-weight:600;letter-spacing:-.01em;text-align:center">${lines.map(esc).join('<br>')}</div></body>`;
}

// ----- The run -----

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const { browser, worker, canvas, ext, close } = await stage();
  try {
    const page = await browser.open(`chrome-extension://${worker.id}/pages/dashboard.html`);
    await connect(page, canvas);

    // From here the page is laid out at the size it is shown at under the caption band.
    await page.metrics(UI);
    const shots = {}; // picture name -> the page as PNG bytes, 1280×640
    const shot = async (name) => { await sleep(800); shots[name] = await page.capture(); };
    const ready = {};
    // Where the page's own top bar ends: what is scrolled into view has to start below it.
    const BAR = `document.querySelector('.bar').getBoundingClientRect().bottom`;

    // Picture 5 is what works without AI: the announcements as Canvas has them, those that give a date.
    await page.eval(`(location.hash = '#updates', 1)`);
    await sleep(400);
    await page.eval(`(window.scrollTo(0, 0), 1)`);
    // The list ends inside the frame: scrolled down by what it runs over, if it does.
    await page.eval(`(() => { const list = document.querySelector('section .list'); const over = list ? Math.ceil(list.getBoundingClientRect().bottom + 20 - innerHeight) : 0; if (over > 0) window.scrollTo(0, over); return 1; })()`);
    await sleep(500);
    ready.updates = await page.eval(`(() => { const list = document.querySelector('section .list'); const r = list && list.getBoundingClientRect();
      return Boolean(r) && list.querySelectorAll('.row').length === 3 && r.bottom <= innerHeight && document.querySelector('.page-title').getBoundingClientRect().top >= ${BAR} - 4
        && /^All 7$/.test([...document.querySelectorAll('.seg button')].pop().textContent); })()`);
    await shot('5-updates.png');

    // The rest with AI on, as a student who set up Claude Code would have it.
    await worker.eval(`easelStorage().kept.set('ai', { on: true })`);
    await page.eval(`(location.hash = '#classes', load(false), 1)`);
    ready.grades = await page.until(`data.chatReady && data.courses.filter((c) => c.calculated && c.calculated.state === 'ready').length === ${COURSES.length} && calcReading.size === 0`, 150);
    await page.eval(`(location.hash = '#todo', load(false), 1)`);
    await sleep(600);
    await page.eval(`(window.scrollTo(0, 0), 1)`);
    ready.todo = await page.eval(`!showDone && document.querySelector('input[role=switch]').checked === false`);
    await shot('1-to-do.png');

    // Picture 4: the first row of class cards, whole; every card agrees with Canvas and warns of nothing.
    // A card is taller than what is left of the frame under the page's heading, and between the heading and
    // the cards there is less room than the bar takes: scrolled under the bar, the heading's last words would
    // show beside it. So the frame is a stretch of the page below the bar (the page is laid out a little taller
    // for it, at the same width and scale), ending just above the first words of the second row of cards.
    await page.metrics({ ...UI, height: UI.height + 240 });
    await page.eval(`(location.hash = '#classes', 1)`);
    await sleep(400);
    await page.eval(`(() => { const first = document.querySelector('.cards > .card'); window.scrollTo(0, first.getBoundingClientRect().top + scrollY - 140); return 1; })()`);
    await sleep(700);
    // The frame's top lies between the heading's last line and the cards; of those tops, the lowest whose
    // bottom edge cuts through no line of words in the cards below is taken. In the page's own coordinates,
    // as the capture takes them.
    const clip = await page.eval(`(() => { const cards = [...document.querySelectorAll('.cards > .card')]; const first = cards[0].getBoundingClientRect().top;
      const lines = cards.slice(2).flatMap((c) => [...c.querySelectorAll('*')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((el) => el.getBoundingClientRect()));
      const from = Math.ceil(document.querySelector('.page-sub').getBoundingClientRect().bottom + 4);
      for (let top = Math.floor(first - 12); top >= from; top--) {
        const end = top + ${UI.height};
        if (lines.every((r) => r.bottom <= end - 2 || r.top >= end)) return { x: 0, y: scrollY + top, width: innerWidth, height: ${UI.height} };
      }
      return { x: 0, y: scrollY + from, width: innerWidth, height: ${UI.height} }; })()`);
    ready.classes = await page.eval(`(() => { const cards = [...document.querySelectorAll('.cards > .card')]; const top = ${clip.y} - scrollY, end = top + ${UI.height};
      const bar = document.querySelector('.bar').getBoundingClientRect().bottom + 10; const sub = document.querySelector('.page-sub').getBoundingClientRect().bottom;
      return cards.length === ${COURSES.length} && top >= bar && sub <= top && end <= innerHeight && cards.slice(0, 2).every((c) => { const r = c.getBoundingClientRect(); return r.top >= top + 12 && r.bottom <= end; })
        && cards.every((c) => c.querySelector('.verdict.same') && !c.querySelector('.verdict.differs, .warn, .form-error')); })()`);
    await sleep(300);
    shots['4-classes.png'] = await page.capture(clip);
    await page.metrics(UI);

    // The assignment sheet, once the class's modules and pages are read: they are part of what it finds.
    ready.materials = await page.until(`!readingMaterials && data.courses.every((c) => c.materials && !c.materials.pending) && data.courses.find((c) => c.code === 'BIO 101').materials.pages === 2`, 150);
    await page.eval(`(location.hash = '#todo', load(false), 1)`);
    await sleep(800);
    // Opened the way a student opens it: a click on its row in To Do.
    const lab9 = await page.eval(`String((data.items.find((i) => i.id === 101 || String(i.id).endsWith(':101')) || {}).id)`);
    await page.click(`[data-item="${lab9}"] .link`);
    ready.sheet = await page.until(`Boolean(document.querySelector('dialog[open] .todo-summary')) && document.querySelectorAll('dialog[open] .found').length === 3 && !document.querySelector('dialog[open] .btn.busy') && !/^(Reading|Collecting)/.test(document.querySelector('dialog[open] .sheet-status').textContent)`);
    // Scrolled so that what was found elsewhere ends just above the sheet's foot, all of it in view.
    await page.eval(`(() => { const d = document.querySelector('dialog[open]'); const list = d.querySelector('.found-list'); d.scrollTop += list.getBoundingClientRect().bottom - d.querySelector('.sheet-foot').getBoundingClientRect().top + 20; document.activeElement && document.activeElement.blur(); return 1; })()`);
    await sleep(500);
    ready.found = await page.eval(`(() => { const d = document.querySelector('dialog[open]'); const top = d.querySelector('.sheet-head').getBoundingClientRect().bottom; const end = d.querySelector('.sheet-foot').getBoundingClientRect().top;
      const heading = [...d.querySelectorAll('h3')].find((h) => h.textContent === 'Found elsewhere in Canvas');
      return Boolean(heading) && heading.getBoundingClientRect().top >= top && [...d.querySelectorAll('.found')].every((f) => { const r = f.getBoundingClientRect(); return r.top >= top && r.bottom <= end; }); })()`);
    await shot('2-assignment.png');
    await page.eval(`(document.querySelector('dialog[open]').close(), 1)`);
    // Closing the sheet hands the keyboard back to the row that opened it, which can scroll the list
    // to that row. The chat picture starts from the top, like the first.
    await sleep(400);
    await page.eval(`(document.activeElement && document.activeElement.blur(), window.scrollTo(0, 0), 1)`);
    await sleep(300);

    await page.click('#ask');
    await sleep(600);
    await page.eval(`(askChat(${JSON.stringify(QUESTION)}), 1)`);
    ready.chat = await page.until(`chat.messages.length >= 2 && !chat.busy && !chat.messages[1].error`);
    // The study guide is named as a link to its page in the stand-in Canvas, not as Markdown.
    ready.chatLink = await page.eval(`(() => { const bot = document.querySelector('.chat-log .msg.bot'); const a = bot && bot.querySelector('a');
      return Boolean(a) && a.textContent === 'study guide' && a.href.startsWith(${JSON.stringify(canvas.base + '/')}) && !/undefined|\\]\\(/.test(bot.textContent); })()`);
    await page.eval(`(document.activeElement && document.activeElement.blur(), 1)`);
    await sleep(400);
    // The question and the whole answer, without scrolling.
    ready.chatFits = await page.eval(`(() => { const log = document.querySelector('.chat-log'); return log.scrollHeight <= log.clientHeight + 1; })()`);
    await shot('3-ask-easel.png');

    const errors = page.errors().filter((e) => !/401/.test(e));

    // Each picture: its caption band over the page.
    const frame = await browser.open('about:blank', SIZE);
    for (const [name, caption] of Object.entries(CAPTIONS)) {
      await frame.eval(`(document.documentElement.innerHTML = ${JSON.stringify(captionHtml(shots[name], caption))}, 1)`);
      await frame.until(`document.images[0].complete && document.images[0].naturalWidth === ${SIZE.width}`);
      await sleep(300);
      await frame.shot(path.join(OUT, name));
    }

    const promo = await browser.open('about:blank', { width: 440, height: 280 });
    const svg = fs.readFileSync(path.join(ext, 'icons', 'easel.svg'), 'utf8');
    await promo.eval(`(document.documentElement.innerHTML = ${JSON.stringify(promoHtml(svg, PROMO_LINES))}, 1)`);
    await sleep(500);
    await promo.shot(path.join(OUT, 'promo-440x280.png'));

    console.log(JSON.stringify({ out: OUT, ready, errors }, null, 2));
    if (Object.values(ready).some((ok) => !ok) || errors.length) process.exitCode = 1;
  } finally {
    await close();
  }
}

main().catch((e) => { console.error('FAILED', e.stack || e.message); process.exitCode = 1; });
