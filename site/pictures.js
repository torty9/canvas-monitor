// Takes the pictures on Easel's website (site/img/): the To Do tab whole and four close-ups, wide, and
// narrow ones for phones of the To Do tab and three of the close-ups, each in light and in dark, at twice
// the size they are shown at, saved as WebP. And the one shown beside a link to the site (social.jpg).
//
//   node site/pictures.js            writes into site/img/
//   node site/pictures.js <folder>   writes somewhere else, to look before replacing
//
// Nothing is written there unless every picture came out right: they are taken into a temporary folder
// and copied over at the end.
//
// What runs is store/browser.js, the same as for the store pictures, so both sets show the same classes
// and the same answers.
//
// Needs what store/browser.js needs: Node 22+, openssl, and Playwright's Chromium.
// The pictures show the same made-up week whenever they are taken: in them it is always Tuesday,
// December 1, 2026, at ten in the morning (see "The day in the pictures" in store/browser.js). They keep
// the sizes and the framing index.html expects: when Easel's wording or layout has changed, read each alt
// text there against its picture after a run.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { stage, connect, sleep, PICTURE_DAY, QUESTION } = require('../store/browser');

const DEST = path.resolve(process.argv[2] || path.join(__dirname, 'img'));
const SCALE = 2;
const QUALITY = 85;
const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 420, height: 700 };
// The pixels of each picture, as index.html's width and height (times two) expect them.
const PIXELS = {
  hero: [2560, 1600], 'hero-phone': [840, 1400], 'todo-close': [1616, 1810], 'todo-close-phone': [840, 1100],
  'classes-close': [1585, 1042], 'classes-close-phone': [840, 1044], 'assignment-close': [1440, 1552],
  'assignment-close-phone': [768, 1460], 'ask-close': [760, 1280],
};
// social.jpg, as og:image:width and og:image:height in index.html say: the To Do tab under its bar, as wide as the
// window, from "top" points down. Light only: whoever shows a link shows one picture to everyone.
const SOCIAL = { width: 1200, height: 630, top: 64 };

// A lossless picture of part of the page. The area is in the page's own points, from the top left of the
// document. Chrome only cuts at whole points, so the picture is taken a little larger and comes with where
// the area starts in it, in pixels. "beyond" takes what lies below the window without scrolling to it: the
// bar stays at the top of the page, out of the picture.
async function cut(page, area, beyond) {
  const x = Math.floor(area.x);
  const y = Math.floor(area.y);
  const clip = { x, y, width: Math.ceil(area.x + area.width) - x, height: Math.ceil(area.y + area.height) - y, scale: 1 };
  const { data } = await page.send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: beyond });
  return { png: data, left: Math.round((area.x - x) * SCALE), top: Math.round((area.y - y) * SCALE) };
}

// Width and height of a WebP file, whichever of its three kinds it is.
function webpSize(buf) {
  const kind = buf.toString('latin1', 12, 16);
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') return null;
  if (kind === 'VP8X') return [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1];
  if (kind === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') { const bits = buf.readUInt32LE(21); return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1]; }
  return null;
}

// ----- The run -----

async function main() {
  // Chrome draws these pages on the processor, not on the graphics card. Drawn on the card, about one dark
  // picture in thirty came out with a damaged letter or a stray line in a word, in a different place each time.
  const { browser, worker, canvas, close } = await stage({ args: ['--disable-gpu-rasterization'] });
  const taken = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-site-pictures-'));
  try {
    // An empty tab, opened behind, does the cutting: it draws the lossless picture onto a canvas of exactly the
    // wanted pixels and hands it back as WebP. Two of the pictures are an odd number of pixels wide or high.
    // The tab the pictures are taken of must stay in front: behind another it stops drawing, and what is
    // measured on it is no longer where the picture finds it.
    const bench = await browser.open('about:blank', { ...WIDE, scale: SCALE }, { background: true });
    const webp = async ({ png, left, top }, [width, height]) => Buffer.from(await bench.eval(`(async () => {
      const whole = await createImageBitmap(await (await fetch('data:image/png;base64,${png}')).blob(), { colorSpaceConversion: 'none' });
      if (whole.width < ${left + width} || whole.height < ${top + height}) throw new Error('the picture taken is smaller than the picture wanted');
      const canvas = new OffscreenCanvas(${width}, ${height});
      canvas.getContext('2d', { alpha: false }).drawImage(whole, ${-left}, ${-top});
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: ${QUALITY / 100} })).arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(text);
    })()`), 'base64');
    // The same for social.jpg, which is made smaller: from the window's width to its own.
    const jpeg = async ({ png }) => Buffer.from(await bench.eval(`(async () => {
      const whole = await createImageBitmap(await (await fetch('data:image/png;base64,${png}')).blob(), { colorSpaceConversion: 'none' });
      const canvas = new OffscreenCanvas(${SOCIAL.width}, ${SOCIAL.height});
      const context = canvas.getContext('2d', { alpha: false });
      context.imageSmoothingQuality = 'high';
      context.drawImage(whole, 0, 0, ${SOCIAL.width}, ${SOCIAL.height});
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(text);
    })()`), 'base64');

    const page = await browser.open(`chrome-extension://${worker.id}/pages/dashboard.html`, { ...WIDE, scale: SCALE });
    const size = (window) => page.metrics({ ...window, scale: SCALE });
    await connect(page, canvas);

    const ready = {};
    // Easel's page and its background script must both be on the day in the pictures, not on today.
    const today = `new Date().toDateString()`;
    ready.clock = [await page.eval(today), await worker.eval(today)].every((d) => d === new Date(PICTURE_DAY).toDateString());

    // Every picture is taken with AI on, as a student who set up Claude Code would have it.
    await worker.eval(`easelStorage().kept.set('ai', { on: true })`);
    await page.eval(`(location.hash = '#classes', load(false), 1)`);
    ready.grades = await page.until(`data.chatReady && data.courses.filter((c) => c.calculated && c.calculated.state === 'ready').length >= 3 && calcReading.size === 0`, 150);

    const written = [];
    const measured = {};
    const wrong = [];
    const half = (n) => Math.round(n * SCALE) / SCALE;
    // Where something is on the page once the page has drawn, in its points from the top left of the document.
    const box = (pick) => page.eval(`new Promise((done) => {
      setTimeout(() => done(null), 5000);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const el = (${pick})();
        const r = el && el.getBoundingClientRect();
        done(r ? { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height, scrolled: scrollY } : null);
      }));
    })`);
    // One screen, in light and in dark, with the page at its top. The picture is as large as index.html says and
    // starts "from" points left of and above what "pick" finds; without "from" it is what "pick" finds, edge to
    // edge, and must be as large. Each picture is taken until it comes out the same twice in a row, with the
    // other one drawn in between: what Chrome draws wrong once, it does not draw wrong the same way again.
    // What "pick" finds is looked up again after each picture: had the page moved, the picture would be of
    // something else than was measured.
    const take = async (name, pick, from, beyond = false) => {
      const [width, height] = [PIXELS[name][0] / SCALE, PIXELS[name][1] / SCALE];
      const last = {};
      const same = {};
      for (let round = 0; round < 5 && !(same.light && same.dark); round++) {
        for (const scheme of ['light', 'dark']) {
          await page.scheme(scheme);
          await sleep(800);
          const at = await box(pick);
          if (!at) continue;
          const shot = await cut(page, { x: half(at.x - (from ? from.x : 0)), y: half(at.y - (from ? from.y : 0)), width, height }, beyond);
          const after = await box(pick);
          shot.fits = Boolean(from) || (at.width === width && at.height === height);
          shot.still = Boolean(after) && after.x === at.x && after.y === at.y && !at.scrolled && !after.scrolled;
          if (last[scheme] && last[scheme].png === shot.png) same[scheme] = shot;
          last[scheme] = shot;
        }
      }
      for (const scheme of ['light', 'dark']) {
        const file = `${name}-${scheme}.webp`;
        const shot = same[scheme];
        if (!shot) { wrong.push(`${file}: ${last[scheme] ? 'it did not come out the same twice' : 'nothing to take a picture of'}`); continue; }
        if (!shot.fits) wrong.push(`${file}: what it shows is not ${width}×${height} points`);
        if (!shot.still) wrong.push(`${file}: the page moved while its picture was taken`);
        const picture = await webp(shot, PIXELS[name]);
        const made = webpSize(picture) || [];
        if (made.join() !== PIXELS[name].join()) wrong.push(`${file} is ${made.join('×')}, not ${PIXELS[name].join('×')}`);
        fs.writeFileSync(path.join(taken, file), picture);
        written.push(`${file} ${picture.length}`);
      }
      await page.scheme('light');
      await sleep(300);
    };
    const settled = `!document.querySelector('#app .sk') && document.getElementById('app').getAttribute('aria-busy') !== 'true' && !document.getElementById('refresh').disabled`;
    const toTop = `(window.scrollTo(0, 0), document.activeElement && document.activeElement.blur(), 1)`;
    const whole = `() => document.documentElement`;

    // 1. The To Do tab, whole: the window as it opens.
    await page.eval(`(location.hash = '#todo', load(false), 1)`);
    await sleep(600);
    ready.todo = await page.until(settled);
    await page.eval(toTop);
    await take('hero', whole, { x: 0, y: 0 });
    // From the same screen, the picture for links: taken until it comes out the same twice in a row, like the others.
    let social = null;
    for (let round = 0, last = null; round < 5 && !social; round++) {
      await sleep(300);
      const shot = await cut(page, { x: 0, y: SOCIAL.top, width: WIDE.width, height: WIDE.width * SOCIAL.height / SOCIAL.width }, false);
      if (last && last.png === shot.png) social = shot;
      last = shot;
    }
    ready.social = Boolean(social);
    if (social) {
      const picture = await jpeg(social);
      fs.writeFileSync(path.join(taken, 'social.jpg'), picture);
      written.push(`social.jpg ${picture.length}`);
    }

    // A stretch of the page as one area: "points" wide and high from (x, y). For the phone's close-ups.
    const area = (x, y) => `() => ({ getBoundingClientRect: () => ({ x: ${x}, y: ${y} - scrollY, width: 0, height: 0 }) })`;
    const points = (name) => [PIXELS[name][0] / SCALE, PIXELS[name][1] / SCALE];

    // 2. Further down the same list: from the day a week out to the end of "Nothing posted yet". There are 24
    // points of page on either side of the list, and 39.5 above the first day's rows, where that day's heading sits.
    const day = (away) => `() => { const h3 = [...document.querySelectorAll('#app h3')].find((x) => x.textContent.endsWith('in ${away} days')); return h3 && h3.nextElementSibling; }`;
    const end = `() => { const h2 = [...document.querySelectorAll('#app h2')].find((x) => x.textContent === 'Nothing posted yet'); return h2 && h2.parentElement.querySelector('.list'); }`;
    const fits = async (name, first, above) => {
      const [top, bottom] = [await box(first), await box(end)];
      if (!top || !bottom) return false;
      const needed = bottom.y + bottom.height - (top.y - above);
      measured[name] = needed;
      return needed <= points(name)[1];
    };
    ready.list = await fits('todo-close', day(7), 39.5);
    await take('todo-close', day(7), { x: 24, y: 39.5 }, true);

    // 3. The same tab in a narrow window.
    await size(PHONE);
    await sleep(800);
    await page.eval(toTop);
    await take('hero-phone', whole, { x: 0, y: 0 });
    // The same list on the phone, from closer to the end: the whole stretch would be three screens tall.
    ready.listPhone = await fits('todo-close-phone', day(11), 44);
    const listTop = await box(day(11));
    if (listTop) await take('todo-close-phone', area(0, listTop.y - 44), { x: 0, y: 0 }, true);
    // On the phone, the first class card alone.
    await page.eval(`(location.hash = '#classes', 1)`);
    await sleep(600);
    await page.eval(toTop);
    const card = await box(`() => document.querySelector('#app .cards .card')`);
    if (card) measured['classes-close-phone'] = card.height + 32;
    ready.classesPhone = Boolean(card) && card.height + 16 <= points('classes-close-phone')[1];
    if (card) await take('classes-close-phone', area(0, card.y - 16), { x: 0, y: 0 }, true);
    await page.eval(`(location.hash = '#todo', 1)`);
    await size(WIDE);
    await sleep(800);

    // 4. The first two class cards, with 16.5 points of page on either side of them and 17 above.
    await page.eval(`(location.hash = '#classes', 1)`);
    await sleep(600);
    await page.eval(toTop);
    const cards = `() => document.querySelector('#app .cards')`;
    // They must be the two the alt text names, and neither may reach below the picture.
    ready.classes = await page.eval(`(() => {
      const two = [...document.querySelectorAll('#app .cards .card')].slice(0, 2);
      if (two.length < 2) return false;
      const top = (${cards})().getBoundingClientRect().y - 17;
      return two.map((c) => c.querySelector('.code').textContent).join() === 'BIO 101,ENG 150' && two.every((c) => c.getBoundingClientRect().bottom - top <= ${PIXELS['classes-close'][1] / SCALE});
    })()`);
    await take('classes-close', cards, { x: 16.5, y: 17 });

    // 5. The open assignment: the sheet itself, edge to edge.
    await page.eval(`(location.hash = '#todo', 1)`);
    await sleep(400);
    await page.eval(toTop);
    const openLab = async () => {
      await page.eval(`(openAssignment(data.items.find((i) => /Lab 9/.test(i.title || i.name)), (() => { const c = data.courses.find((x) => x.code === 'BIO 101'); return { ...c, color: classColors(data.courses.map((x) => x.id)).get(c.id) }; })()), 1)`);
      const open = await page.until(`Boolean(document.querySelector('dialog[open] .todo-summary')) && !document.querySelector('dialog[open] .btn.busy') && !/^(Reading|Collecting)/.test(document.querySelector('dialog[open] .sheet-status').textContent)`);
      await page.eval(`(document.querySelector('dialog[open]').scrollTop = 0, document.activeElement && document.activeElement.blur(), 1)`);
      await sleep(600);
      return open;
    };
    ready.sheet = await openLab();
    await take('assignment-close', `() => document.querySelector('dialog[open]')`);
    await page.eval(`(document.querySelector('dialog[open]').close(), 1)`);
    // On the phone, the part of the sheet the words are about: the summary, and what was found elsewhere.
    // The window is made tall, and the sheet allowed to grow with it, so it shows down to there without scrolling.
    await size({ width: PHONE.width, height: 1600 });
    await sleep(800);
    await page.eval(toTop);
    ready.sheetPhone = await openLab();
    await page.eval(`(document.querySelector('dialog[open]').style.maxHeight = 'calc(100dvh - 24px)', 1)`);
    await sleep(600);
    const part = await page.eval(`(() => {
      const sheet = document.querySelector('dialog[open]');
      const heading = (text) => [...sheet.querySelectorAll('h3')].find((x) => x.textContent === text);
      const found = heading('Found elsewhere in Canvas');
      const first = found && found.parentElement.querySelector('.found-list .found');
      const todo = heading('What you need to do');
      if (!todo || !first) return null;
      const foot = sheet.querySelector('.sheet-foot');
      const bottom = first.getBoundingClientRect().bottom + 6;
      // The passage must be in view, above the sheet's own foot.
      if (foot && foot.getBoundingClientRect().top < bottom) return null;
      return { x: sheet.getBoundingClientRect().x, width: sheet.getBoundingClientRect().width, y: todo.getBoundingClientRect().y - 16, bottom };
    })()`);
    if (part) measured['assignment-close-phone'] = [part.width, part.bottom - part.y];
    ready.sheetPhone = ready.sheetPhone && Boolean(part) && part.width === points('assignment-close-phone')[0] && part.bottom - part.y <= points('assignment-close-phone')[1];
    if (part) await take('assignment-close-phone', area(part.x, part.y), { x: 0, y: 0 });
    await page.eval(`(document.querySelector('dialog[open]').close(), 1)`);
    await size(WIDE);
    await sleep(800);

    // 6. Ask Easel with one question answered: the panel itself, edge to edge.
    // A real click, then the pointer leaves, so nothing stays hovered.
    // The chat stands beside the page from under the bar to the foot of the window: this height makes it 640.
    await size({ width: WIDE.width, height: 724 });
    await page.click('#ask');
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
    await sleep(600);
    await page.eval(`(askChat(${JSON.stringify(QUESTION)}), 1)`);
    ready.chat = await page.until(`chat.messages.length >= 2 && !chat.busy && !chat.messages[1].error`);
    await page.eval(toTop);
    await sleep(600);
    await take('ask-close', `() => document.querySelector('.chat:not([hidden])')`);

    const errors = page.errors().filter((e) => !/401/.test(e));
    const ok = Object.values(ready).every(Boolean) && !wrong.length && !errors.length && written.length === 2 * Object.keys(PIXELS).length + 1;
    if (ok) {
      fs.mkdirSync(DEST, { recursive: true });
      for (const file of fs.readdirSync(taken)) fs.copyFileSync(path.join(taken, file), path.join(DEST, file));
    } else process.exitCode = 1;
    console.log(JSON.stringify({ out: ok ? DEST : null, ready, measured, written, wrong, errors }, null, 2));
  } finally {
    fs.rmSync(taken, { recursive: true, force: true });
    await close();
  }
}

main().catch((e) => { console.error('FAILED', e.stack || e.message); process.exitCode = 1; });
