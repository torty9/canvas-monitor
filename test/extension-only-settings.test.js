// The pages of the extension-only Easel besides the dashboard: Settings (Canvas, AI, Your
// data, Help), the two old pages that now lead there, the privacy policy and a class's saved
// syllabus. The scripts of Settings are run here against a small stand-in for the page, so
// what a student would read in each state is checked as words, not as source text.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { memoryStorage } = require('../extension-only/lib/storage');
const { EaselState } = require('../extension-only/lib/state');
const { canvasFromInput } = require('../extension-only/lib/raw');
const yourData = require('../extension-only/lib/your-data');
const helperSetup = require('../extension-only/lib/helper-setup');

const EXT = path.join(__dirname, '..', 'extension-only');
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');
const PAGES = ['settings.html', 'privacy.html', 'syllabus.html', 'ai.html', 'data.html'];
// What a script made, as plain values (the scripts run in a scope of their own).
const plain = (value) => JSON.parse(JSON.stringify(value));

// ----- a page to run the scripts in: elements, text, events, focus; no layout -----

function fakePage({ hash = '', userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/153', platform = 'MacIntel' } = {}) {
  const doc = { activeElement: null };
  class Node {
    constructor(tag, text) {
      Object.assign(this, { nodeType: tag ? 1 : 3, tagName: tag ? tag.toUpperCase() : undefined, text, attrs: new Map(), kids: [], parent: null, listeners: {}, own: {} });
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    hasAttribute(k) { return this.attrs.has(k); }
    get id() { return this.getAttribute('id') || ''; }
    get className() { return this.getAttribute('class') || ''; }
    set className(v) { this.setAttribute('class', v); }
    get disabled() { return this.hasAttribute('disabled'); }
    get href() { return this.getAttribute('href'); }
    get checked() { return 'checked' in this.own ? this.own.checked : this.hasAttribute('checked'); }
    set checked(v) { this.own.checked = v; }
    get open() { return 'open' in this.own ? this.own.open : this.hasAttribute('open'); }
    set open(v) { this.own.open = v; }
    get value() { return 'value' in this.own ? this.own.value : this.getAttribute('value') || ''; }
    set value(v) { this.own.value = v; }
    get isConnected() { return this === doc.body || Boolean(this.parent && this.parent.isConnected); }
    append(...nodes) {
      for (const n of nodes) {
        const node = n instanceof Node ? n : new Node(null, String(n));
        if (node.parent) node.remove();
        node.parent = this;
        this.kids.push(node);
      }
    }
    replaceChildren(...nodes) {
      if (doc.activeElement && doc.activeElement !== this && this.contains(doc.activeElement)) doc.activeElement = null; // as a browser does when the focused element leaves the page
      for (const kid of this.kids) kid.parent = null;
      this.kids = [];
      this.append(...nodes);
    }
    remove() {
      if (!this.parent) return;
      this.parent.kids = this.parent.kids.filter((k) => k !== this);
      this.parent = null;
    }
    contains(node) { for (let n = node; n; n = n.parent) if (n === this) return true; return false; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    // An event at this element, heard here and by everything it is inside of.
    fire(type, extra = {}) {
      const event = { type, target: this, prevented: false, preventDefault() { this.prevented = true; }, ...extra };
      for (let n = this; n; n = n.parent) for (const fn of n.listeners[type] || []) fn(event);
      return event;
    }
    click() {
      if (this.disabled) return;
      this.fire('click');
      if (this.tagName === 'BUTTON' && this.getAttribute('type') === 'submit') {
        for (let n = this.parent; n; n = n.parent) if (n.tagName === 'FORM') return void n.fire('submit');
      }
    }
    focus() { if (!this.disabled && this.isConnected) doc.activeElement = this; }
    showModal() { this.open = true; }
    scrollIntoView() { doc.scrolledTo = this.id; }
    get textContent() { return this.nodeType === 3 ? this.text : this.kids.map((k) => k.textContent).join(''); }
    set textContent(text) { this.replaceChildren(...(text === '' ? [] : [String(text)])); }
    // A dialog closed with a value, or with Escape (no value): heard by its 'close' listeners.
    close(value) { this.open = false; this.returnValue = value ?? ''; this.fire('close'); }
    all(found = []) {
      if (this.nodeType === 1) found.push(this);
      for (const kid of this.kids) kid.all(found);
      return found;
    }
  }
  const el = (tag, attrs = {}, ...kids) => { const n = new Node(tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };
  doc.body = el('body', {});
  doc.createElement = (tag) => new Node(tag);
  doc.createTextNode = (text) => new Node(null, text);
  doc.getElementById = (id) => doc.body.all().find((n) => n.id === id) || null;
  // The page as settings.html lays it out: four sections, three of them filled in by a script.
  const html = read('pages/settings.html');
  for (const part of ['canvas', 'ai', 'data', 'help']) {
    assert.match(html, new RegExp(`<section id="${part}"`), part);
    doc.body.append(el('section', { id: part }, ...(part === 'help' ? [] : [el('div', { id: `${part}-app` })])));
  }
  // The page's one status line, where what changed is said once.
  assert.match(html, /<p id="say" class="sr" role="status"><\/p>/);
  doc.body.append(el('p', { id: 'say', class: 'sr', role: 'status' }));
  const heard = {};
  const windowEvents = [];
  const window = {
    addEventListener: (type, fn) => (heard[type] ||= []).push(fn),
    dispatchEvent: (event) => { windowEvents.push(event.type); for (const fn of heard[event.type] || []) fn(event); },
    localStorage: (() => {
      const held = new Map();
      return { held, get length() { return held.size; }, key: (i) => [...held.keys()][i] ?? null, getItem: (k) => (held.has(k) ? held.get(k) : null), setItem: (k, v) => held.set(k, String(v)), removeItem: (k) => held.delete(k) };
    })(),
  };
  // Time stands still until a test moves it: timers are kept and run when the test says so.
  const clock = { now: Date.parse('2026-12-02T12:00:00Z'), timers: new Map(), next: 1 };
  class FakeDate extends Date { static now() { return clock.now; } }
  const setTimeout = (fn, ms) => { clock.timers.set(clock.next, { fn, at: clock.now + ms }); return clock.next++; };
  const clearTimeout = (id) => clock.timers.delete(id);
  // Lets `ms` pass, running each timer that comes due, in order, and whatever it starts.
  const pass = async (ms) => {
    const until = clock.now + ms;
    for (;;) {
      const due = [...clock.timers.entries()].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      clock.timers.delete(due[0]);
      clock.now = due[1].at;
      await due[1].fn();
      await settle();
    }
    clock.now = until;
  };
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve)); };

  const sent = []; // every message a script sent to the background script
  const copied = [];
  const local = new Map(); // chrome.storage.local, for what the pages touch there directly
  const chrome = {
    answer: () => null, // the background script, as a test wants it to answer
    runtime: { id: 'abcdefghijklmnopabcdefghijklmnop', sendMessage: async (message) => { sent.push(JSON.parse(JSON.stringify(message))); return chrome.answer(message); },
      getManifest: () => JSON.parse(read('manifest.json')) },
    // What Chrome was asked for and what it gave: a site (origins), or talking to the helper for Claude
    // (permissions: 'nativeMessaging'). `allow` is the student's answer to Chrome's question.
    permissions: { asked: [], removed: [], allow: true, granted: new Set(), contains: async (what) => (what.origins || what.permissions).every((o) => chrome.permissions.granted.has(o)),
      request: async (what) => { const names = what.origins || what.permissions; chrome.permissions.asked.push(names); if (chrome.permissions.allow) for (const o of names) chrome.permissions.granted.add(o); return chrome.permissions.allow; },
      remove: async (what) => { const names = what.origins || what.permissions; chrome.permissions.removed.push(names); for (const o of names) chrome.permissions.granted.delete(o); return true; } },
    storage: { local: { held: local, get: async (keys) => (keys == null ? Object.fromEntries(local) : {}), remove: async (keys) => { for (const k of [].concat(keys)) local.delete(k); } } },
    tabs: { onUpdated: { addListener() {} }, onRemoved: { addListener() {} }, create: async () => ({ id: 1 }), remove: async () => {}, getCurrent: async () => null, update: async () => {} },
  };
  const storage = memoryStorage();
  const location = { hash, href: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop/pages/settings.html' + hash };
  const context = vm.createContext({ document: doc, window, chrome, location, navigator: { userAgent, platform, clipboard: { writeText: async (text) => { copied.push(text); } } },
    Event: class { constructor(type) { this.type = type; } }, Date: FakeDate, setTimeout, clearTimeout, getSelection: () => ({ selectAllChildren() {} }), confirm: () => context.confirmAnswer !== false,
    URL, Blob, TextEncoder, TextDecoder, console, easelStorage: () => storage, EaselState, canvasFromInput, looksLikeCanvas: async (address) => context.isCanvas(address), isCanvas: () => true, somethingAt: async (address) => context.isThere(address), isThere: () => true, ...yourData, ...helperSetup });
  const run = (file) => vm.runInContext(read(`pages/${file}`), context, { filename: file });
  const $ = (id) => doc.getElementById(id);
  const textOf = (id) => ($(id) ? $(id).textContent.replace(/\s+/g, ' ').trim() : null);
  return { doc, window, windowEvents, chrome, sent, copied, storage, location, context, clock, pass, settle, run, $, textOf };
}

// What the background script says about AI (see aiStatus() in worker.js).
const NO_CHATGPT = { signedIn: false, planUse: false, email: null, known: false, signingIn: false, welcomed: false, models: null,
  origins: ['https://auth.openai.com/*', 'https://api.openai.com/*', 'http://127.0.0.1/*'], usagePage: 'https://chatgpt.com/settings/usage' };
const statusOf = (extra = {}) => ({ provider: 'claude', claudeCode: { installed: false, claude: false }, chatgpt: NO_CHATGPT, on: false, connected: false, models: { summary: 'haiku', grades: 'sonnet', chat: 'sonnet' }, ...extra });
const READY = { installed: true, claude: true, signedIn: true, plan: 'pro' };

// ----- the pages as files -----

test('every page besides the dashboard: one header, one main heading, script files only, and a way back', () => {
  for (const page of PAGES) {
    const html = read(`pages/${page}`);
    // An extension page may only run script files that ship with it: nothing inline, no handler attributes.
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>|\son[a-z]+=|javascript:|<style/i, page);
    for (const m of html.matchAll(/<(?:script|link|img)[^>]*\b(?:src|href)="([^"]+)"/g)) assert.ok(fs.existsSync(path.join(EXT, 'pages', m[1])), `${page} names ${m[1]}`);
    // The same stylesheet as each other, with the dashboard's colours.
    assert.match(html, /<link rel="stylesheet" href="todo\.css">/, page);
    assert.doesNotMatch(html, /extension-only|localhost|Easel Sync|class="pill"/i, page);
    if (page === 'ai.html' || page === 'data.html') continue;
    // The shared header: Easel's icon and name, and the way back to the dashboard.
    assert.match(html, /<header class="top">\s*<span class="brand"><img src="\.\.\/icons\/icon-32\.png" width="24" height="24" alt="">Easel<\/span>\s*<span class="spacer"><\/span>\s*<a class="btn" href="dashboard\.html(#classes)?">Back to dashboard<\/a>\s*<\/header>/, page);
    assert.equal(html.match(/<h1\b/g).length, 1, `${page} has one h1`);
    assert.equal(html.match(/<main\b/g).length, 1, page);
  }
  assert.deepEqual(PAGES.slice(0, 3).map((page) => /<title>([^<]*)<\/title>/.exec(read(`pages/${page}`))[1]), ['Settings · Easel', 'Privacy · Easel', 'Syllabus · Easel']);

  // Settings: four parts, each with an address of its own and an h2; Help is plain links.
  const settings = read('pages/settings.html');
  assert.deepEqual([...settings.matchAll(/<section id="([a-z]+)" aria-labelledby="\1-title">\s*<h2 id="\1-title">([^<]+)<\/h2>/g)].map((m) => [m[1], m[2]]),
    [['canvas', 'Canvas'], ['ai', 'AI'], ['data', 'Your data'], ['help', 'Help']]);
  assert.match(settings, /<a class="btn" id="tour" href="dashboard\.html#tour">Take the tour<\/a>/);
  assert.match(settings, /<a class="btn" id="privacy" href="privacy\.html">/);
  assert.deepEqual([...settings.matchAll(/<script src="([^"]+)">/g)].map((m) => m[1]).slice(-3), ['settings-page.js', 'ai-page.js', 'data-page.js']);
  // The sections are drawn by scripts, with h3 at most: the page keeps one h1 and its four h2.
  for (const file of ['settings-page.js', 'ai-page.js', 'data-page.js', 'syllabus-page.js']) {
    const source = read(`pages/${file}`);
    if (file !== 'syllabus-page.js') assert.doesNotMatch(source, /h\('h1'/, file);
    // What comes from Canvas or the AI goes onto the page as text.
    assert.doesNotMatch(source, /innerHTML|insertAdjacentHTML|document\.write|\beval\(/, file);
  }

  // The two old pages only lead to their part of Settings, also for a link that was kept somewhere.
  for (const [page, part] of [['ai.html', '#ai'], ['data.html', '#data']]) {
    const html = read(`pages/${page}`);
    assert.match(html, new RegExp(`<a id="go" href="settings\\.html${part}">Go to Settings</a>`), page);
    assert.deepEqual([...html.matchAll(/<script src="([^"]+)">/g)].map((m) => m[1]), ['moved.js'], page);
  }
  assert.match(read('pages/moved.js'), /^location\.replace\(document\.getElementById\('go'\)\.href\);$/m);
});

test('the shared stylesheet carries the dashboard\'s final colours and stands on its own', () => {
  const css = read('pages/todo.css');
  // No other file is named: no font, no image, no second stylesheet.
  assert.doesNotMatch(css, /url\(|@import/);
  const [light, dark] = [css.slice(0, css.indexOf('@media (prefers-color-scheme: dark)')), css.slice(css.indexOf('@media (prefers-color-scheme: dark)'))];
  const token = (block, name) => (new RegExp(`--${name}:\\s*([^;]+);`).exec(block) || [])[1];
  // Light and dark, as the dashboard has them.
  for (const [name, inLight, inDark] of [['bg', '#f5f5f7', '#000'], ['surface', '#fff', '#1c1c1e'], ['text', '#1d1d1f', '#f5f5f7'], ['text-2', '#636366', '#a1a1a6'], ['edge', '#86868b', '#7c7c80'],
    ['accent', '#0071e3', undefined], ['link', '#0062c4', '#409cff'], ['red', '#c40013', '#ff6961'], ['orange', '#a34900', '#ff9f0a'], ['switch-on', '#248a3d', '#248a3d']]) {
    assert.equal(token(light, name), inLight, `--${name} in light`);
    if (inDark) assert.equal(token(dark, name), inDark, `--${name} in dark`);
  }
  // One rule says where the keyboard is, for every control.
  assert.equal(css.match(/^:focus-visible \{/gm).length, 1);
  // Motion is dropped for those who ask for that, and controls are finger-sized where a finger is used.
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(pointer: coarse\)/);
});

// ----- Settings: Canvas -----

test('Settings, Canvas: the link Easel reads, and "Change" to connect a different one without erasing anything', async () => {
  const page = fakePage();
  await new EaselState(page.storage).setCanvas('https://school.instructure.com');
  page.chrome.permissions.granted.add('https://school.instructure.com/*');
  await page.storage.kept.set('overrides', { done: { 100: '2026-12-01T00:00:00Z' } });
  page.run('settings-page.js');
  await page.settle();
  assert.equal(page.textOf('canvas-host'), 'school.instructure.com');
  assert.equal(page.textOf('canvas-change'), 'Change');
  assert.equal(page.$('canvas-form'), null, 'no form until it is asked for');

  page.$('canvas-change').click();
  assert.equal(page.$('canvas-change'), null);
  assert.equal(page.doc.activeElement.id, 'canvas-link');
  assert.deepEqual([page.$('canvas-link').getAttribute('placeholder'), page.$('canvas-form').all().find((n) => n.tagName === 'LABEL').textContent], ['https://school.instructure.com', 'Canvas link']);
  const submit = async (value) => {
    page.$('canvas-link').value = value;
    page.$('canvas-connect').click();
    await page.settle();
    return page.textOf('canvas-note');
  };
  // A login is not a link, and nothing is asked of Chrome or of any site for one.
  assert.equal(await submit('student@school.edu'), 'That’s an email address. Paste the link to your Canvas instead, like https://school.instructure.com.');
  assert.equal(await submit('my canvas'), 'That doesn’t look like a link. Paste the link to your Canvas, like https://school.instructure.com.');
  assert.equal(await submit('https://school.instructure.com/courses/1'), 'Easel already reads school.instructure.com.');
  assert.deepEqual(plain(page.chrome.permissions.asked), []);
  // Chrome's question, answered no: nothing changes.
  page.chrome.permissions.allow = false;
  assert.equal(await submit('canvas.other.edu'), 'Chrome didn’t allow Easel to read canvas.other.edu, so nothing was changed. Press Connect again to allow it.');
  assert.deepEqual(plain(page.chrome.permissions.asked), [['https://canvas.other.edu/*']]);
  page.chrome.permissions.allow = true;
  // Nothing at that address (a typo, a username with a dot in it): said before Chrome is asked anything.
  page.context.isThere = () => false;
  assert.equal(await submit('john.smith'), 'Couldn’t reach john.smith. Check the link and your internet connection, then try again.');
  assert.deepEqual(plain(page.chrome.permissions.asked), [['https://canvas.other.edu/*']], 'no prompt for a site that is not there');
  page.context.isThere = () => true;
  // Not reachable, and reachable but not Canvas.
  page.context.isCanvas = () => null;
  assert.equal(await submit('http://canvas.other.edu/login'), 'Couldn’t reach canvas.other.edu. Check the link and your internet connection, then try again.');
  page.context.isCanvas = () => false;
  assert.match(await submit('login.other.edu'), /^login\.other\.edu isn’t Canvas\. If it’s your school’s sign-in page, sign in first/);
  assert.equal((await new EaselState(page.storage).load()).canvas, 'https://school.instructure.com', 'still the first one');
  // The form is not read out whole: the one status line says what went wrong, and the keyboard is back in the box.
  assert.equal(page.$('canvas-note').getAttribute('role'), null);
  await page.pass(100);
  assert.match(page.textOf('say'), /^login\.other\.edu isn’t Canvas\./);
  assert.equal(page.doc.activeElement.id, 'canvas-link');

  // Cancel puts it back as it was.
  page.$('canvas-cancel').click();
  assert.deepEqual([page.$('canvas-form'), page.doc.activeElement.id], [null, 'canvas-change']);

  // A Canvas that answers: kept, and on to the dashboard, which reads it. Marks stay.
  page.$('canvas-change').click();
  page.context.isCanvas = () => true;
  await submit('canvas.other.edu/courses/5');
  assert.equal(page.location.href, 'dashboard.html');
  assert.equal((await new EaselState(page.storage).load()).canvas, 'https://canvas.other.edu');
  assert.deepEqual(await page.storage.kept.get('overrides'), { marks: { 'https://school.instructure.com': { 100: '2026-12-01T00:00:00Z' } } });
  // The old site is one the manifest grants every install: there is nothing to give back.
  // Only the site that turned out not to be Canvas was given back, on the way.
  assert.deepEqual(plain(page.chrome.permissions.removed), [['https://login.other.edu/*']]);

  // With no Canvas yet (a link to Settings opened before the first page was filled in), the form is there from the start.
  const fresh = fakePage();
  fresh.run('settings-page.js');
  await fresh.settle();
  assert.deepEqual([fresh.textOf('canvas-host'), Boolean(fresh.$('canvas-form')), fresh.$('canvas-cancel')], ['Not connected', true, null]);
});

test('Settings goes to the part its address names, once that part has been drawn', async () => {
  const page = fakePage({ hash: '#data' });
  page.chrome.answer = () => statusOf();
  for (const file of ['settings-page.js', 'ai-page.js', 'data-page.js']) page.run(file);
  await page.settle();
  // Each section says when it has its full height; the page is brought back to the part named each time.
  assert.equal(page.windowEvents.filter((type) => type === 'easel-drawn').length, 3);
  assert.equal(page.doc.scrolledTo, 'data');
  // Anything else after the # goes nowhere.
  const other = fakePage({ hash: '#ai-app' });
  other.run('settings-page.js');
  await other.settle();
  assert.equal(other.doc.scrolledTo, undefined);
});

// ----- Settings: AI -----

test('Settings, AI, at the start: one sentence, the choice, and one button; the long explanation is one click away', async () => {
  const page = fakePage();
  page.chrome.answer = () => statusOf();
  page.run('ai-page.js');
  await page.settle();
  assert.deepEqual(page.sent, [{ type: 'ai-status' }]);
  const app = page.$('ai-app');
  assert.equal(app.kids[0].textContent, 'Optional. Easel can write short summaries, work out how each grade is built, and answer questions about your classes. It runs on your own Claude or ChatGPT account.');
  // The full explanation, kept whole, closed until asked for.
  const sentBox = page.$('more-sent');
  assert.deepEqual([sentBox.tagName, sentBox.open, page.textOf('more-sent-title')], ['DETAILS', false, 'What gets sent, and where']);
  assert.match(sentBox.textContent, /With Claude, AI runs on Claude Code on this computer and nothing else/);
  assert.match(sentBox.textContent, /sends it to Anthropic under your own Claude account/);
  assert.match(sentBox.textContent, /Easel never sees your password/);
  // The two tiles, as radio buttons.
  const picker = app.all().find((n) => n.getAttribute('role') === 'radiogroup');
  assert.deepEqual(picker.kids.map((tile) => [tile.getAttribute('role'), tile.getAttribute('aria-checked'), tile.getAttribute('tabindex'), tile.kids.map((k) => k.textContent)]), [
    ['radio', 'true', '0', ['Claude', 'One setup step in Terminal. Mac or Linux.']],
    ['radio', 'false', '-1', ['ChatGPT', 'Sign in. Nothing to install.']]]);
  // The card.
  const card = page.$('provider-card');
  assert.deepEqual(card.kids.map((k) => k.textContent), ['Claude', 'Uses Claude Code on this computer, with your own Claude account.', 'Set up Claude', 'Not connected.']);
  assert.equal(card.kids[0].tagName, 'H3');
  // About 60 words are in view before the button, and none of them is about keys or model sizes.
  const inView = app.all().filter((n) => !sentBox.contains(n) || n === sentBox).filter((n) => n.kids.every((k) => k.nodeType === 3) && n.kids.length).map((n) => n.textContent).join(' ');
  assert.ok(inView.split(/\s+/).length <= 75, `${inView.split(/\s+/).length} words in view`);
  assert.doesNotMatch(app.textContent, /API key|haiku|sonnet|small model|middle one/i);
  assert.doesNotMatch(card.textContent, /AI is (on|off)/i);
  assert.doesNotMatch(read('pages/ai-page.js'), /API key/i);
  assert.equal(page.$('switch'), null, 'no switch before there is something to switch');

  // The arrow keys move between the two tiles without choosing; a click chooses.
  page.$('pick-claude').focus();
  assert.equal(page.$('pick-claude').fire('keydown', { key: 'ArrowRight' }).prevented, true);
  assert.equal(page.doc.activeElement.id, 'pick-chatgpt');
  page.$('pick-chatgpt').fire('keydown', { key: 'ArrowDown' });
  assert.equal(page.doc.activeElement.id, 'pick-claude');
  page.$('pick-claude').fire('keydown', { key: 'ArrowLeft' });
  assert.equal(page.doc.activeElement.id, 'pick-chatgpt');
  assert.equal(page.$('pick-chatgpt').fire('keydown', { key: 'a' }).prevented, false);
  assert.deepEqual(page.sent, [{ type: 'ai-status' }], 'moving between them asks for nothing');
  page.chrome.answer = () => statusOf({ provider: 'chatgpt' });
  page.$('pick-chatgpt').click();
  await page.settle();
  assert.deepEqual(page.sent.at(-1), { type: 'ai-provider', provider: 'chatgpt' });
  assert.deepEqual([page.$('pick-chatgpt').getAttribute('aria-checked'), page.$('pick-chatgpt').getAttribute('tabindex'), page.$('pick-claude').getAttribute('tabindex')], ['true', '0', '-1']);
  assert.equal(page.doc.activeElement.id, 'pick-chatgpt', 'the keyboard stays on the tile that was chosen');
  assert.deepEqual(page.$('provider-card').kids.slice(0, 3).map((k) => k.textContent), ['ChatGPT', 'Sign in on ChatGPT’s own page and allow Easel to use your plan. Nothing to install.', 'Continue with ChatGPT']);
  assert.match(page.$('more-sent').textContent, /goes from Easel straight to OpenAI, under your own ChatGPT account/);
});

test('Settings, AI: "Set up Claude" says where the setup stands, and never that AI is off while it is on', async () => {
  const page = fakePage();
  let now = statusOf();
  page.chrome.answer = (message) => {
    if (message.type === 'ai-setup') now = statusOf(message.start ? { settingUp: true } : {});
    return now;
  };
  page.run('ai-page.js');
  await page.settle();
  page.$('connect').click();
  await page.settle();
  // The command is copied in answer to the click. It downloads the setup script to a file, checks it against the
  // checksum this Easel carries, and only then runs it, with this extension's id. Nothing is piped into a shell.
  assert.deepEqual(page.copied, [helperSetup.setupCommand('abcdefghijklmnopabcdefghijklmnop')]);
  // (Its exact words are held in test/fix-setup-command.test.js.)
  assert.match(page.copied[0], new RegExp(`^\\(f=\\$\\(mktemp\\) && curl --proto '=https' --tlsv1\\.2 -fsSL https://torty9\\.github\\.io/canvas-monitor/h/${helperSetup.HELPER_BUILD}/connect\\.sh -o "\\$f" && case .* in "${helperSetup.HELPER_SCRIPT_SHA256} "\\*\\) bash "\\$f" abcdefghijklmnopabcdefghijklmnop;; .* Nothing was run\\.";; esac; rm -f "\\$f"\\)$`));
  assert.doesNotMatch(page.copied[0], /\|\s*(ba)?sh\b|\n/);
  // Chrome was asked, in answer to the same click, whether Easel may talk to its helper; only then was the setup begun.
  assert.deepEqual(plain(page.chrome.permissions.asked), [['nativeMessaging']]);
  assert.deepEqual(page.sent.at(-1), { type: 'ai-setup', start: true }, 'the setup has begun, and nothing is switched on');
  assert.ok(!page.sent.some((m) => m.type === 'ai-set'));
  const card = () => page.$('provider-card');
  assert.equal(card().kids[0].textContent, 'Setting up Claude');
  const steps = card().all().find((n) => n.tagName === 'OL');
  assert.equal(steps.kids.length, 2, 'two steps in Terminal');
  assert.equal(steps.kids[0].textContent, 'Open Terminal: press ⌘ and Space, type Terminal, press Return.');
  assert.match(steps.kids[1].textContent, /^Paste the setup command with ⌘V and press Return\./);
  assert.equal(page.textOf('setup-command'), page.copied[0]);
  assert.equal(page.textOf('copy'), 'Copied');
  assert.equal(page.doc.activeElement.id, 'copy', 'the keyboard goes on to the command');
  assert.deepEqual([page.$('more-does').open, page.$('more-does').kids.map((k) => k.textContent)], [false, ['What does this do?', 'It downloads Easel’s setup script, checks that it is the one this version of Easel expects, and runs it. The script installs a small Easel helper and, if missing, Claude Code. No computer password is asked for.']]);
  // Said once, from the page's status line; the card itself is not a live region.
  assert.deepEqual([page.textOf('cc-state'), page.$('cc-state').getAttribute('role')], ['Waiting for Terminal…', null]);
  await page.pass(100);
  assert.equal(page.textOf('say'), 'Waiting for Terminal…');
  assert.doesNotMatch(card().textContent, /Not connected|AI is (on|off)/);
  assert.doesNotMatch(page.$('ai-app').textContent, /the line|install command|API key/i);
  assert.equal(page.$('again'), null);

  // The page asks how it is going every few seconds, and after ten minutes stops and says so.
  const asked = () => page.sent.filter((m) => m.type === 'ai-status').length;
  const before = asked();
  await page.pass(9 * 60000);
  assert.ok(asked() - before >= 170, `${asked() - before} looks in nine minutes`);
  assert.equal(page.textOf('cc-state'), 'Waiting for Terminal…');
  await page.pass(2 * 60000);
  assert.equal(page.textOf('cc-state'), 'Still waiting for Terminal.');
  assert.equal(page.textOf('again'), 'Check again');
  const stopped = asked();
  await page.pass(30 * 60000);
  assert.deepEqual([asked(), page.clock.timers.size], [stopped, 0], 'a tab left open asks for nothing more');
  // "Check again" starts the watch over.
  page.$('again').click();
  await page.settle();
  assert.deepEqual([asked(), page.textOf('cc-state'), page.$('again')], [stopped + 1, 'Waiting for Terminal…', null]);

  // The setup command has done its work, and Claude Code is signed out: the checks say what is left.
  now = statusOf({ settingUp: true, claudeCode: { installed: true, claude: true, signedIn: false } });
  await page.pass(3000);
  assert.equal(page.textOf('cc-state'), 'Claude Code is on this computer, but it is not signed in.');
  assert.equal(page.textOf('sign-in'), 'Sign in with Claude');
  // Signed in: the background script has turned AI on, and the card is one switch that says so once.
  now = statusOf({ on: true, connected: true, claudeCode: READY });
  await page.pass(3000);
  assert.equal(card().kids[0].textContent, 'Claude');
  const row = page.$('ai-switch');
  assert.deepEqual([row.all().find((n) => n.tagName === 'LABEL').textContent, page.textOf('ai-note'), page.$('switch').checked, page.$('switch').getAttribute('role')], ['AI', 'Claude Code · Pro plan', true, 'switch']);
  assert.equal(page.textOf('try'), 'Test it');
  assert.deepEqual([page.$('more-can').open, page.textOf('more-can-title')], [false, 'What it can and can’t do']);
  assert.doesNotMatch(card().textContent, /AI is (on|off)|Not connected/i);
  assert.doesNotMatch(page.$('ai-app').textContent, /haiku|sonnet|API key/i);
  assert.equal(page.clock.timers.size, 0, 'nothing left to wait for');

  // The switch, and one trial run.
  page.chrome.answer = (message) => (message.type === 'ai-try' ? { ...now, tried: { ok: true, text: 'Exam 3 is Friday at 2 pm.' } } : (now = statusOf({ on: message.on === true, connected: true, claudeCode: READY })));
  page.$('switch').checked = false;
  page.$('switch').fire('change');
  await page.settle();
  assert.deepEqual([page.sent.at(-1), page.$('switch').checked], [{ type: 'ai-set', on: false }, false]);
  page.$('try').click();
  await page.settle();
  assert.equal(page.textOf('tried'), 'Claude summarized a made-up announcement: Exam 3 is Friday at 2 pm.');

  // "Not now" calls the setup off: back to the start.
  const other = fakePage();
  let state = statusOf({ settingUp: true });
  other.chrome.answer = (message) => (message.type === 'ai-setup' ? (state = statusOf(message.start ? { settingUp: true } : {})) : state);
  other.run('ai-page.js');
  await other.settle();
  assert.equal(other.textOf('cc-state'), 'Waiting for Terminal…', 'a setup begun earlier is still under way when the page is opened again');
  other.$('not-now').click();
  await other.settle();
  await other.pass(100); // the status line says it
  assert.deepEqual([other.sent.at(-1), other.textOf('connect'), other.textOf('cc-state'), other.clock.timers.size], [{ type: 'ai-setup', start: false }, 'Set up Claude', 'Not connected.', 0]);
});

test('Settings, AI, on a computer the setup command is not for: one sentence, and ChatGPT one press away', async () => {
  for (const [system, sentence] of [
    [{ userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) Chrome/153', platform: 'Linux x86_64' }, 'Claude needs a Mac or Linux computer. ChatGPT works on this Chromebook.'],
    [{ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/153', platform: 'Win32' }, 'Claude setup is for Mac and Linux so far. ChatGPT works on Windows.']]) {
    const page = fakePage(system);
    page.chrome.answer = (message) => statusOf(message.type === 'ai-provider' ? { provider: message.provider } : {});
    page.run('ai-page.js');
    await page.settle();
    assert.deepEqual(page.$('provider-card').kids.map((k) => k.textContent), ['Claude', sentence, 'Use ChatGPT', 'Not connected.']);
    assert.deepEqual([page.$('connect'), page.$('setup-command')], [null, null]);
    assert.doesNotMatch(page.$('ai-app').textContent, /node scripts|install-ai-helper|curl/);
    page.$('use-chatgpt').click();
    await page.settle();
    assert.deepEqual(page.sent.at(-1), { type: 'ai-provider', provider: 'chatgpt' });
    assert.equal(page.textOf('gpt-connect'), 'Continue with ChatGPT');
  }
  // The developer's command for Windows is in the README now, not on the page.
  assert.doesNotMatch(read('pages/ai-page.js'), /install-ai-helper/);
  assert.match(read('README.md'), /Claude on Windows[\s\S]*node scripts\/install-ai-helper\.js --id <id>/);
  // Linux has the command, worded for its terminal.
  const linux = fakePage({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/153', platform: 'Linux x86_64' });
  linux.chrome.answer = () => statusOf({ settingUp: true });
  linux.run('ai-page.js');
  await linux.settle();
  assert.match(linux.$('provider-card').textContent, /Open a terminal\.Paste the setup command with Ctrl\+Shift\+V and press Return\./);
});

test('Settings, AI, connected to ChatGPT: the same one row, with the plan, the account and where its usage is managed', async () => {
  const page = fakePage();
  page.chrome.answer = () => statusOf({ provider: 'chatgpt', on: true, connected: true, chatgpt: { ...NO_CHATGPT, signedIn: true, planUse: true, known: true, welcomed: true, email: 'student@example.edu' } });
  page.run('ai-page.js');
  await page.settle();
  assert.deepEqual([page.textOf('ai-note'), page.$('switch').checked], ['ChatGPT plan · student@example.edu · Manage usage', true]);
  assert.deepEqual([page.$('gpt-usage').href, page.$('gpt-usage').getAttribute('rel')], ['https://chatgpt.com/settings/usage', 'noopener']);
  assert.deepEqual([page.textOf('try'), page.textOf('gpt-sign-out'), page.textOf('more-can-title')], ['Test it', 'Sign out of ChatGPT', 'What it can and can’t do']);
  assert.doesNotMatch(page.$('provider-card').textContent, /AI is (on|off)/i);
  assert.doesNotMatch(page.$('ai-app').textContent, /gpt-\d|API key/i);
});

// ----- Settings: Your data -----

test('Settings, Your data: what is kept with its size, the export, and an erase that leaves nothing behind', async () => {
  const page = fakePage();
  await new EaselState(page.storage).setCanvas('https://school.instructure.com');
  const local = page.window.localStorage;
  local.setItem('cm.chat', JSON.stringify({ messages: [{ role: 'user', text: 'When is the final?' }] }));
  local.setItem('cm.targets', JSON.stringify({ 10: 93 }));
  local.setItem('cm.toured', 'true');
  local.setItem('cm.view', '"classes"');
  page.chrome.answer = () => statusOf();
  for (const file of ['settings-page.js', 'ai-page.js', 'data-page.js']) page.run(file);
  await page.settle();
  assert.match(page.textOf('state'), /^\d+ B kept in this browser$/);
  assert.deepEqual([page.textOf('export'), page.textOf('erase')], ['Export my data', 'Erase everything']);
  const kept = page.$('kept');
  assert.deepEqual([kept.tagName, kept.open, kept.kids[0].textContent], ['DETAILS', false, 'What is kept (4)']);
  const lines = page.$('inventory').kids.map((li) => li.textContent);
  for (const what of ['Your Ask Easel conversation', 'The grade you are aiming for in each class', 'Your Canvas link']) assert.ok(lines.some((line) => new RegExp(`^${what} · \\d+ B$`).test(line)), `${what}: ${lines.join(' | ')}`);

  // Asked first, in a sheet of Easel's own; a no (or Escape) changes nothing.
  page.$('erase').click();
  await page.settle();
  assert.deepEqual([page.$('erase-ask').open, page.textOf('erase-ask-title'), page.doc.activeElement.id], [true, 'Erase everything?', 'erase-no']);
  page.$('erase-no').click();
  await page.settle();
  assert.deepEqual([page.$('erase-ask'), local.held.size, page.sent.some((m) => m.type === 'erase')], [null, 4, false]);
  page.$('erase').click();
  await page.settle();
  page.$('erase-ask').close();
  await page.settle();
  assert.deepEqual([page.$('erase-ask'), local.held.size], [null, 4]);
  // A yes: the background script erases what it keeps, and the page its own things.
  page.chrome.answer = (message) => {
    if (message.type !== 'erase') return statusOf();
    return (async () => { await yourData.eraseData(page.storage); return { ok: true, chatgpt: null, claude: false, helper: 'forgotten' }; })();
  };
  page.$('erase').click();
  await page.settle();
  page.$('erase-yes').click();
  await page.settle();
  assert.ok(page.sent.some((m) => m.type === 'erase'));
  assert.deepEqual([[...local.held.keys()], await page.storage.kept.keys(), await page.storage.cache.keys()], [[], [], []]);
  assert.equal(page.textOf('state'), 'Nothing is kept in this browser yet');
  assert.equal(page.textOf('note'), 'Everything is erased. Easel starts from its first page again.');
  assert.equal(page.$('erase').disabled, true);
  // The parts above show it too: no Canvas link, and AI asked about again.
  assert.equal(page.textOf('canvas-host'), 'Not connected');
  assert.deepEqual(page.sent.at(-1), { type: 'ai-status' });
});

// ----- the syllabus page -----

test('the syllabus page: the class as the heading, when it was saved, and the text set to be read', async () => {
  const html = read('pages/syllabus.html');
  assert.match(html, /<title>Syllabus · Easel<\/title>/);
  const css = read('pages/syllabus.css');
  assert.match(css, /\.syllabus-text \{[^}]*max-width: 72ch;[^}]*white-space: pre-wrap;/);
  assert.doesNotMatch(css, /monospace|font-family|url\(|@import/, 'the page\'s own font, not a typewriter\'s');
  // Run against a stand-in page and a stand-in for lib/api.js's answer.
  const show = async (answer, search = '?id=10') => {
    const page = fakePage();
    const main = page.doc.createElement('main');
    main.setAttribute('id', 'syllabus');
    page.doc.body.append(main);
    const asked = [];
    Object.assign(page.context, { URLSearchParams, location: { search }, easelFetch: async (address) => { asked.push(address); if (answer instanceof Error) throw answer; return { ok: answer.status === 200, status: answer.status, json: async () => answer.body }; } });
    page.run('syllabus-page.js');
    await page.settle();
    return { main, asked };
  };
  const body = { text: 'unused here', code: 'BIO 101', name: 'Intro Biology', savedAt: '2026-11-20T15:00:00.000Z',
    body: '===== Canvas syllabus page =====\nWelcome.\n\nThe final exam is on December 14.\n\n===== File: <b>syllabus</b>.pdf =====\nLate work loses 10% a day.' };
  const { main, asked } = await show({ status: 200, body });
  assert.deepEqual(asked, ['/syllabus/10']);
  assert.deepEqual(main.kids.map((k) => [k.tagName, k.getAttribute('class')]), [['P', 'eyebrow'], ['H1', null], ['P', 'sub'], ['SECTION', 'syllabus-part'], ['SECTION', 'syllabus-part']]);
  assert.deepEqual(main.kids.slice(0, 2).map((k) => k.textContent), ['BIO 101', 'Intro Biology']);
  assert.match(main.kids[2].textContent, /^Saved .*2026/);
  assert.equal(main.kids[2].all().find((n) => n.tagName === 'TIME').getAttribute('datetime'), '2026-11-20T15:00:00.000Z');
  // Each source under a heading of its own, with its line breaks, and as text whatever it contains.
  assert.deepEqual(main.kids.slice(3).map((part) => part.kids.map((k) => [k.tagName, k.textContent])), [
    [['H2', 'Canvas syllabus page'], ['DIV', 'Welcome.\n\nThe final exam is on December 14.']],
    [['H2', 'File: <b>syllabus</b>.pdf'], ['DIV', 'Late work loses 10% a day.']]]);
  assert.equal(main.all().filter((n) => n.tagName === 'H1').length, 1);

  // Nothing saved for the class, an address with no class in it, and storage that will not open.
  for (const [answer, search, line] of [
    [{ status: 404, body: { error: 'No syllabus saved for this class yet.' } }, '?id=10', 'No syllabus saved for this class yet.'],
    [{ status: 404, body: { error: 'No syllabus saved for this class yet.' } }, '?id=../../x', 'No syllabus saved for this class yet.'],
    [new Error('The database is closed.'), '?id=10', 'Couldn’t open the syllabus: The database is closed.']]) {
    const empty = await show(answer, search);
    assert.deepEqual(empty.main.kids.map((k) => [k.tagName, k.textContent]), [['H1', 'Syllabus'], ['P', line]]);
    if (search !== '?id=10') assert.deepEqual(empty.asked, ['/syllabus/0'], 'only a number is ever asked for');
  }
  // A syllabus Canvas has no text for.
  const blank = await show({ status: 200, body: { ...body, body: '' } });
  assert.equal(blank.main.kids.at(-1).textContent, 'Canvas has no syllabus text for this class.');
  // No "Saved December 3" above it: nothing was saved to speak of.
  assert.deepEqual(blank.main.kids.map((k) => k.textContent), ['BIO 101', 'Intro Biology', 'Canvas has no syllabus text for this class.']);
});

// ----- after the audit of December 3 -----

test('Settings, Canvas: the same link with its permission taken back asks Chrome again; a new link gives back the old site', async () => {
  // Site access withdrawn in Chrome: the dashboard sends the student here, and the same link asks for it again.
  const page = fakePage();
  await new EaselState(page.storage).setCanvas('https://canvas.myschool.edu');
  page.run('settings-page.js');
  await page.settle();
  page.$('canvas-change').click();
  // What was read from this Canvas is said to stay until it is erased.
  assert.match(page.$('canvas-app').textContent, /Your marks and the items you added for canvas\.myschool\.edu stay in this browser and come back if you connect it again\. Everything else Easel read from canvas\.myschool\.edu is replaced once the new Canvas has been read, and its class files are removed\./);
  assert.doesNotMatch(page.$('canvas-app').textContent, /What Easel read from canvas\.myschool\.edu stays/);
  page.$('canvas-link').value = 'https://canvas.myschool.edu/courses/1';
  page.$('canvas-connect').click();
  await page.settle();
  assert.deepEqual(plain(page.chrome.permissions.asked), [['https://canvas.myschool.edu/*']]);
  assert.equal(page.location.href, 'dashboard.html');
  // Allowed, the same link is left as it is.
  const same = fakePage();
  await new EaselState(same.storage).setCanvas('https://canvas.myschool.edu');
  same.chrome.permissions.granted.add('https://canvas.myschool.edu/*');
  same.run('settings-page.js');
  await same.settle();
  same.$('canvas-change').click();
  same.$('canvas-link').value = 'canvas.myschool.edu';
  same.$('canvas-connect').click();
  await same.settle();
  assert.deepEqual([same.textOf('canvas-note'), plain(same.chrome.permissions.asked)], ['Easel already reads canvas.myschool.edu.', []]);

  // Another Canvas: Chrome's permission for the old site, which only this install was given, is given back.
  same.$('canvas-link').value = 'https://canvas.other.edu';
  same.$('canvas-connect').click();
  await same.settle();
  assert.equal(same.location.href, 'dashboard.html');
  assert.deepEqual(plain(same.chrome.permissions.removed), [['https://canvas.myschool.edu/*']]);
  assert.equal(same.chrome.permissions.granted.has('https://canvas.other.edu/*'), true);
  // A failure to give it back changes nothing else.
  const failing = fakePage();
  await new EaselState(failing.storage).setCanvas('https://canvas.myschool.edu');
  failing.chrome.permissions.remove = async () => { throw new Error('no'); };
  failing.run('settings-page.js');
  await failing.settle();
  failing.$('canvas-change').click();
  failing.$('canvas-link').value = 'https://school.instructure.com';
  failing.$('canvas-connect').click();
  await failing.settle();
  assert.equal((await new EaselState(failing.storage).load()).canvas, 'https://school.instructure.com');
  assert.equal(failing.location.href, 'dashboard.html');
});

test('Settings, Canvas: a typed site that turns out not to be Canvas gets its permission given back, but not one that was only down', async () => {
  const page = fakePage();
  page.run('settings-page.js');
  await page.settle();
  const submit = async (value) => {
    page.$('canvas-link').value = value;
    page.$('canvas-connect').click();
    await page.settle();
  };
  // Not Canvas: allowed a moment ago, given back now.
  page.context.isCanvas = () => false;
  await submit('login.myschool.edu');
  assert.deepEqual(plain(page.chrome.permissions.removed), [['https://login.myschool.edu/*']]);
  assert.equal(page.chrome.permissions.granted.has('https://login.myschool.edu/*'), false);
  // A site the manifest grants every install is left alone.
  await submit('www.instructure.com');
  assert.deepEqual(plain(page.chrome.permissions.removed), [['https://login.myschool.edu/*']]);
  // Canvas not responding (may well be Canvas) or not reached: the permission stays.
  page.context.isCanvas = () => 'down';
  await submit('canvas.myschool.edu');
  page.context.isCanvas = () => null;
  await submit('canvas.other.edu');
  assert.deepEqual(plain(page.chrome.permissions.removed), [['https://login.myschool.edu/*']]);
  assert.equal(page.chrome.permissions.granted.has('https://canvas.myschool.edu/*'), true);
  assert.equal((await new EaselState(page.storage).load()).canvas, null);
});

test('Settings, AI: a failed answer keeps the chosen ChatGPT card and says why on it; the consent text names pages and files', async () => {
  const page = fakePage();
  const connected = statusOf({ provider: 'chatgpt', on: true, connected: true, chatgpt: { ...NO_CHATGPT, signedIn: true, planUse: true, known: true, welcomed: true, email: 'student@example.edu' } });
  page.chrome.answer = (message) => (message.type === 'ai-set' ? { ok: false, error: 'Storage is full.' } : connected);
  page.run('ai-page.js');
  await page.settle();
  page.$('switch').checked = false;
  page.$('switch').fire('change');
  await page.settle();
  assert.equal(page.$('provider-card').kids[0].textContent, 'ChatGPT');
  assert.equal(page.textOf('ai-why'), 'Storage is full.');
  assert.equal(page.$('pick-chatgpt').getAttribute('aria-checked'), 'true');
  await page.pass(100);
  assert.equal(page.textOf('say'), 'Storage is full.');
  // No answer at all: the same.
  page.chrome.answer = (message) => (message.type === 'ai-try' ? undefined : connected);
  page.$('try').click();
  await page.settle();
  assert.deepEqual([page.$('provider-card').kids[0].textContent, page.textOf('ai-why')], ['ChatGPT', 'The extension did not answer. Reload this page.']);
  // What is handed over names the class pages and files, for either choice.
  assert.match(page.$('more-sent').textContent, /syllabus text, the text of your class pages and files, and for questions your grades and due dates\) goes from Easel straight to OpenAI/);
  assert.match(read('pages/ai-page.js'), /syllabus text, the text of your class pages and files, and for questions your grades and due dates\) is handed to Claude Code/);
});

test('Settings, AI: when the browser will not copy the setup command, the page says how to copy it', async () => {
  const page = fakePage();
  page.chrome.answer = () => statusOf({ settingUp: true });
  page.context.navigator.clipboard.writeText = async () => { throw new Error('not allowed'); };
  page.run('ai-page.js');
  await page.settle();
  page.$('copy').click();
  await page.settle();
  assert.equal(page.textOf('copy-why'), 'Couldn’t copy it for you. The command is selected: press ⌘C.');
  await page.pass(100);
  assert.equal(page.textOf('say'), 'Couldn’t copy it for you. The command is selected: press ⌘C.');
});

test('Settings, Your data: erase goes through the background script, and says what it could not do', async () => {
  const setUp = async () => {
    const page = fakePage();
    await new EaselState(page.storage).setCanvas('https://school.instructure.com');
    page.window.localStorage.setItem('cm.chat', JSON.stringify({ messages: [{ role: 'user', text: 'Hi' }] }));
    page.window.localStorage.setItem('other.key', 'not Easel’s');
    page.chrome.storage.local.held.set('easel-chatgpt.refresh', 'r');
    page.chrome.storage.local.held.set('easel-chatgpt.host', 'urn:uuid:1');
    page.chrome.storage.local.held.set('easel.canvas', 'kept by storage.js');
    for (const file of ['settings-page.js', 'ai-page.js', 'data-page.js']) page.run(file);
    await page.settle();
    return page;
  };
  const erase = async (page) => {
    page.$('erase').click();
    await page.settle();
    page.$('erase-yes').click();
    await page.settle();
  };
  // The sentence about erasing is true for a Claude user, and no longer says nothing is uploaded.
  const first = await setUp();
  const text = first.$('data-app').textContent;
  assert.doesNotMatch(text, /Removing the extension in Chrome does the same|nothing is uploaded/);
  assert.match(text, /Erasing asks the helper to delete that copy, and tells you if it couldn’t; removing the extension does not, so then delete the folder yourself\./);
  // The dialog promises only what Easel can do: ask the helper, and say if it could not.
  first.$('erase').click();
  await first.settle();
  assert.match(first.textOf('erase-ask-text'), /If you use Claude, Easel also asks its helper to delete Claude’s copy of your class data, and tells you if it couldn’t\./);
  assert.doesNotMatch(first.textOf('erase-ask-text'), /is deleted too/);
  first.$('erase-no').click();
  await first.settle();

  // OpenAI could not be told, and the helper could not be reached: both are said.
  let release;
  first.chrome.answer = (message) => (message.type === 'erase'
    ? new Promise((resolve) => { release = async () => { await yourData.eraseData(first.storage); resolve({ ok: true, chatgpt: { revoked: false }, claude: true, helper: 'not-reached' }); }; })
    : statusOf());
  await erase(first);
  // While it runs, Erase cannot be pressed again.
  assert.deepEqual([first.textOf('erase'), first.$('erase').disabled, first.textOf('note')], ['Erasing…', true, 'Erasing…']);
  first.$('erase').click();
  await first.settle();
  assert.equal(first.sent.filter((m) => m.type === 'erase').length, 1);
  await release();
  await first.settle();
  assert.equal(first.textOf('note'), 'Everything is erased. Easel starts from its first page again. Signed out of ChatGPT here. ChatGPT couldn’t be told just now: to be sure, remove Easel under Settings, then Security and login, in ChatGPT. Claude still has a copy of your class data in the .easel folder in your home folder, because Easel couldn’t reach its helper. Delete that folder to remove it.');
  assert.deepEqual([...first.window.localStorage.held.keys()], ['other.key'], 'the page removes its own cm.* keys');
  assert.ok(first.windowEvents.includes('easel-erased'));
  assert.equal(first.doc.activeElement.id, 'export', 'the keyboard stays in the section');

  // Why the helper's copy is still there is said as what it was: it would not delete it, it is too old to, or it was not reached.
  const COPY = 'Claude still has a copy of your class data in the .easel folder in your home folder, ';
  for (const [helper, claude, said] of [
    ['refused', true, `${COPY}because Easel’s helper would not delete it. Delete that folder to remove it.`],
    ['old', true, `${COPY}because the helper on this computer is an older one that cannot delete it. Delete that folder to remove it.`],
    ['forgotten', true, ''],
    ['not-reached', false, ''], // Claude was never used here: there is no copy to speak of
  ]) {
    const page = await setUp();
    page.chrome.answer = async (message) => { if (message.type !== 'erase') return statusOf(); await yourData.eraseData(page.storage); return { ok: true, chatgpt: null, claude, helper }; };
    await erase(page);
    assert.equal(page.textOf('note'), `Everything is erased. Easel starts from its first page again.${said ? ` ${said}` : ''}`, helper);
  }

  // No answer from the background script: the page erases what it can reach, the ChatGPT sign-in included, and says what that means.
  const second = await setUp();
  second.chrome.answer = (message) => { if (message.type === 'erase') throw new Error('Could not establish connection.'); return statusOf(); };
  await erase(second);
  assert.deepEqual([[...second.chrome.storage.local.held.keys()], await second.storage.kept.keys(), [...second.window.localStorage.held.keys()]], [['easel.canvas'], [], ['other.key']]);
  assert.equal(second.textOf('note'), 'Everything Easel keeps in this browser is erased, but Easel’s background part didn’t answer. The ChatGPT sign-in was removed here, but OpenAI was not told: to be sure, remove Easel under Settings, then Security and login, in ChatGPT. If you used Claude, a copy of your class data may remain in the .easel folder in your home folder. Delete that folder to remove it.');
  // An answer that says no is the same.
  const third = await setUp();
  third.chrome.answer = (message) => (message.type === 'erase' ? { ok: false, error: 'busy' } : statusOf());
  await erase(third);
  assert.match(third.textOf('note'), /^Everything Easel keeps in this browser is erased, but Easel’s background part didn’t answer\./);
  assert.ok(third.windowEvents.includes('easel-erased'));
});

test('Settings, Your data: a failed export says so, and the keyboard stays on the button', async () => {
  const page = fakePage();
  await new EaselState(page.storage).setCanvas('https://school.instructure.com');
  page.context.exportData = async () => { throw new Error('The disk is full.'); };
  page.run('data-page.js');
  await page.settle();
  page.$('export').focus();
  page.$('export').click();
  await page.settle();
  assert.equal(page.textOf('note'), 'Couldn’t make the export: The disk is full. Try again.');
  assert.equal(page.doc.activeElement.id, 'export');
  await page.pass(100);
  assert.equal(page.textOf('say'), 'Couldn’t make the export: The disk is full. Try again.');
});

test('the pages after the audit: no section is a live region', () => {
  for (const part of ['canvas', 'ai', 'data']) assert.match(read('pages/settings.html'), new RegExp(`<div id="${part}-app"></div>`));
  assert.match(read('pages/syllabus.html'), /<main id="syllabus">/);
  assert.doesNotMatch(read('pages/settings.html') + read('pages/syllabus.html'), /aria-live/);
});

// ----- Settings, AI: Chrome's permission to talk to the helper, and an older helper -----

test('Settings, AI: "Set up Claude" has Chrome ask first; a no sets nothing up and says so, and a yes carries on', async () => {
  const page = fakePage();
  let now = statusOf({ claudeCode: { installed: false, claude: false, allowed: false } });
  page.chrome.answer = (message) => {
    if (message.type === 'ai-setup') now = statusOf(message.start ? { settingUp: true } : {});
    return now;
  };
  page.run('ai-page.js');
  await page.settle();
  // Before the student has pressed anything, the card is the start: nothing about Chrome, and nobody is asked.
  assert.deepEqual([page.$('provider-card').kids[0].textContent, page.textOf('cc-state'), page.$('allow'), page.$('cc-why'), plain(page.chrome.permissions.asked)], ['Claude', 'Not connected.', null, null, []]);
  assert.equal(page.clock.timers.size, 0, 'nothing to wait for');

  page.chrome.permissions.allow = false;
  page.$('connect').click();
  await page.settle();
  assert.deepEqual(plain(page.chrome.permissions.asked), [['nativeMessaging']]);
  assert.ok(!page.sent.some((m) => m.type === 'ai-setup'), 'nothing was begun');
  assert.equal(page.textOf('cc-why'), 'Chrome was not allowed to let Easel reach Claude Code, so nothing was set up. Press the button again and choose Allow.');
  assert.equal(page.textOf('connect'), 'Set up Claude');
  await page.pass(100);
  assert.match(page.textOf('say'), /Chrome was not allowed to let Easel reach Claude Code/);

  page.chrome.permissions.allow = true;
  page.$('connect').click();
  await page.settle();
  assert.deepEqual([page.sent.at(-1), page.$('cc-why'), page.$('provider-card').kids[0].textContent], [{ type: 'ai-setup', start: true }, null, 'Setting up Claude']);
});

test('Settings, AI: when Chrome no longer lets Easel reach the helper, one sentence and a button that asks again', async () => {
  const page = fakePage();
  // Claude was working (AI is on), then an update of Easel: Chrome does not count the permission.
  let now = statusOf({ on: true, claudeCode: { installed: false, claude: false, allowed: false } });
  page.chrome.answer = (message) => {
    if (message.type === 'ai-setup' && !message.start) now = statusOf({ claudeCode: { installed: false, claude: false, allowed: false } });
    return now;
  };
  page.run('ai-page.js');
  await page.settle();
  const card = () => page.$('provider-card');
  assert.equal(card().kids[0].textContent, 'Claude');
  assert.equal(page.textOf('cc-state'), 'Chrome is not letting Easel reach Claude Code on this computer, so AI can’t run on Claude until you allow it.');
  assert.deepEqual([page.textOf('allow'), page.textOf('not-now')], ['Allow', 'Not now']);
  // Not said as something missing on this computer, and no steps in Terminal.
  assert.doesNotMatch(card().textContent, /not installed|not on this computer|setup command|Terminal|Not connected|Set up Claude/);
  assert.deepEqual([page.$('connect'), page.$('setup-command'), page.$('checks')], [null, null, null]);
  assert.equal(page.clock.timers.size, 0, 'the page waits for the button, not for Terminal');
  await page.pass(100);

  // Chrome says no: the sentence stays, with what to do.
  page.chrome.permissions.allow = false;
  page.$('allow').click();
  await page.settle();
  assert.deepEqual([plain(page.chrome.permissions.asked), page.sent.filter((m) => m.type !== 'ai-status')], [[['nativeMessaging']], []]);
  assert.match(page.textOf('cc-why'), /Press the button again and choose Allow\./);

  // Chrome says yes: the background script is asked again, and Claude is back as it was.
  page.chrome.permissions.allow = true;
  now = statusOf({ on: true, connected: true, claudeCode: READY });
  page.$('allow').click();
  await page.settle();
  assert.deepEqual([page.$('allow'), page.$('switch').checked, page.textOf('ai-note')], [null, true, 'Claude Code · Pro plan']);

  // "Not now" instead: AI is off, and the card is the start again.
  const other = fakePage();
  let state = statusOf({ settingUp: true, claudeCode: { installed: false, claude: false, allowed: false } });
  other.chrome.answer = (message) => { if (message.type === 'ai-setup') state = statusOf({ claudeCode: { installed: false, claude: false, allowed: false } }); return state; };
  other.run('ai-page.js');
  await other.settle();
  assert.equal(other.textOf('allow'), 'Allow');
  other.$('not-now').click();
  await other.settle();
  assert.deepEqual([other.sent.at(-1), other.textOf('connect'), other.$('allow')], [{ type: 'ai-setup', start: false }, 'Set up Claude', null]);
});

test('Settings, AI: when Chrome said yes but Easel has to start again, the page says so and offers the restart', async () => {
  const page = fakePage();
  page.chrome.answer = () => statusOf({ settingUp: true, claudeCode: { installed: false, claude: false, restart: true } });
  page.run('ai-page.js');
  await page.settle();
  assert.equal(page.textOf('cc-state'), 'Chrome has allowed it. Easel has to start again once before it can reach Claude Code.');
  assert.equal(page.textOf('restart'), 'Restart Easel');
  // What the press does is said before it is pressed, with what to do if Settings does not come back.
  assert.match(page.$('provider-card').textContent, /This page closes and comes back by itself\. If it does not, click Easel’s icon in the toolbar\.$/);
  assert.deepEqual([page.$('connect'), page.$('setup-command'), page.clock.timers.size], [null, null, 0]);
  page.$('restart').click();
  await page.settle();
  assert.deepEqual(page.sent.at(-1), { type: 'ai-restart' });

  // Easel has started again and still cannot reach the helper: the button is not offered again. Chrome has to be quit.
  const again = fakePage();
  let now = statusOf({ settingUp: true, claudeCode: { installed: false, claude: false, restart: true, restarted: true } });
  again.chrome.answer = (message) => {
    if (message.type === 'ai-setup' && !message.start) now = statusOf({ claudeCode: now.claudeCode });
    return now;
  };
  again.run('ai-page.js');
  await again.settle();
  assert.equal(again.textOf('cc-state'), 'Chrome has allowed it, but starting Easel again was not enough. Quit Chrome completely and open it again, then come back to this page.');
  assert.deepEqual([again.$('restart'), again.$('connect'), again.$('setup-command'), again.clock.timers.size], [null, null, null, 0]);
  assert.doesNotMatch(again.$('provider-card').textContent, /Restart Easel|comes back by itself/);
  // "Not now" is the way out of either: the card is the start again, though nothing about Chrome has changed.
  again.$('not-now').click();
  await again.settle();
  assert.deepEqual([again.sent.at(-1), again.textOf('connect'), again.textOf('cc-state'), again.$('restart')], [{ type: 'ai-setup', start: false }, 'Set up Claude', 'Not connected.', null]);
});

test('Settings, AI: an older helper is said in one sentence, with the command that updates it, and nowhere else', async () => {
  const page = fakePage();
  let now = statusOf({ on: true, connected: true, claudeCode: { ...READY, old: true } });
  page.chrome.answer = () => now;
  page.run('ai-page.js');
  await page.settle();
  // Claude goes on working: the switch is there as always.
  assert.deepEqual([page.$('switch').checked, page.textOf('ai-note')], [true, 'Claude Code · Pro plan']);
  assert.equal(page.textOf('cc-old'), 'The helper on this computer is an older one. Running the setup command again updates it.');
  assert.equal(page.textOf('setup-command'), helperSetup.setupCommand('abcdefghijklmnopabcdefghijklmnop'));
  assert.equal(page.clock.timers.size, 0, 'the page does not keep asking');
  // Back from Terminal with the command run: the page looks once, and the sentence is gone.
  now = statusOf({ on: true, connected: true, claudeCode: READY });
  page.window.dispatchEvent({ type: 'focus' });
  await page.settle();
  assert.deepEqual([page.$('cc-old'), page.$('setup-command'), page.$('switch').checked], [null, null, true]);
  // With a current helper, coming back to the page asks nothing.
  const asked = page.sent.length;
  page.window.dispatchEvent({ type: 'focus' });
  await page.settle();
  assert.equal(page.sent.length, asked);

  // Where the command is on the card already (Claude Code is missing), it is not shown twice.
  const missing = fakePage();
  missing.chrome.answer = () => statusOf({ settingUp: true, claudeCode: { installed: true, claude: false, old: true } });
  missing.run('ai-page.js');
  await missing.settle();
  assert.equal(missing.textOf('cc-old'), 'The helper on this computer is an older one. Running the setup command again updates it.');
  assert.equal(missing.$('ai-app').all().filter((n) => n.id === 'setup-command').length, 1);
  // On a computer the command is not for, there is nothing to run again, so nothing is said.
  const windows = fakePage({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/153', platform: 'Win32' });
  windows.chrome.answer = () => statusOf({ on: true, connected: true, claudeCode: { ...READY, old: true } });
  windows.run('ai-page.js');
  await windows.settle();
  assert.equal(windows.$('cc-old'), null);
});
