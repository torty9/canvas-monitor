// The stand-in for Easel's Settings page that the Settings tests run the page scripts in:
// elements, text, events, focus and Chrome's answers, with no layout. Shared by
// test/extension-only-settings.test.js and test/voice-settings.test.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { memoryStorage } = require('./memory');
const { EaselState } = require('../../extension-only/lib/state');
const { canvasFromInput } = require('../../extension-only/lib/raw');
const yourData = require('../../extension-only/lib/your-data');
const helperSetup = require('../../extension-only/lib/helper-setup');

const EXT = path.join(__dirname, '..', '..', 'extension-only');
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');

// ----- a page to run the scripts in: elements, text, events, focus; no layout -----

function fakePage({ hash = '', userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/153', platform = 'MacIntel' } = {}) {
  const docHeard = {};
  // hidden: this tab is behind another one; focused: the window is the one being typed in.
  const doc = { activeElement: null, title: '', hidden: false, focused: true, hasFocus: () => doc.focused,
    addEventListener: (type, fn) => (docHeard[type] ||= []).push(fn), fire: (type) => { for (const fn of docHeard[type] || []) fn({ type }); },
    // Only the one question the pages ask: is a dialog open.
    querySelector: (what) => { assert.equal(what, 'dialog[open]'); return doc.body.all().find((n) => n.tagName === 'DIALOG' && n.open) || null; } };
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
    setSelectionRange(from, to) { this.selection = [from, to]; }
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
  // Help is plain links, and one button a script answers: the link to rate Easel, as the page has it,
  // and the button that copies the same address without its last part.
  const helpControls = (page) => {
    const rate = /<a class="btn" id="rate" href="([^"]+)" target="_blank" rel="noopener">Rate Easel<\/a>/.exec(page);
    const note = /<span class="set-note" id="share-note">([^<]+)<\/span>/.exec(page);
    assert.ok(rate && note && /<button class="btn" id="share" type="button" aria-describedby="share-note">Copy link<\/button>/.test(page), 'Help has its Rate Easel link and its Copy link button');
    return [el('a', { id: 'rate', href: rate[1] }, 'Rate Easel'), el('span', { id: 'share-note' }, note[1]), el('button', { id: 'share', type: 'button' }, 'Copy link')];
  };
  // The page as settings.html lays it out: four sections, three of them filled in by a script.
  const html = read('pages/settings.html');
  for (const part of ['canvas', 'ai', 'data', 'help']) {
    assert.match(html, new RegExp(`<section id="${part}"`), part);
    doc.body.append(el('section', { id: part }, ...(part === 'help' ? helpControls(html) : [el('div', { id: `${part}-app` })])));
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
  const changeHeard = [];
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
    // What another tab, or the background script, changed: chrome.changed({ 'easel.ai': … }).
    changed: (changes, area = 'local') => { for (const fn of changeHeard) fn(changes, area); },
    storage: { onChanged: { addListener: (fn) => changeHeard.push(fn) }, local: { held: local, get: async (keys) => (keys == null ? Object.fromEntries(local) : {}), remove: async (keys) => { for (const k of [].concat(keys)) local.delete(k); } } },
    tabs: { onUpdated: { addListener() {} }, onRemoved: { addListener() {} }, create: async () => ({ id: 1 }), remove: async () => {}, getCurrent: async () => null, update: async () => {} },
  };
  const storage = memoryStorage();
  const location = { hash, href: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop/pages/settings.html' + hash };
  const context = vm.createContext({ document: doc, window, chrome, location, navigator: { userAgent, platform, clipboard: { writeText: async (text) => { copied.push(text); } } },
    Event: class { constructor(type) { this.type = type; } }, CustomEvent: class { constructor(type, { detail } = {}) { this.type = type; this.detail = detail; } }, Date: FakeDate, setTimeout, clearTimeout, getSelection: () => ({ selectAllChildren() {} }), confirm: () => context.confirmAnswer !== false,
    URL, Blob, TextEncoder, TextDecoder, console, easelStorage: () => storage, EaselState, canvasFromInput, looksLikeCanvas: async (address) => context.isCanvas(address), isCanvas: () => true, somethingAt: async (address) => context.isThere(address), isThere: () => true, ...yourData, ...helperSetup });
  const run = (file) => vm.runInContext(read(`pages/${file}`), context, { filename: file });
  run('ui.js'); // as every page loads it, before its own scripts
  const $ = (id) => doc.getElementById(id);
  const textOf = (id) => ($(id) ? $(id).textContent.replace(/\s+/g, ' ').trim() : null);
  return { doc, window, windowEvents, chrome, sent, copied, storage, location, context, clock, pass, settle, run, $, textOf };
}

// What the background script says about AI (see aiStatus() in worker.js).
const NO_CHATGPT = { signedIn: false, planUse: false, email: null, known: false, signingIn: false, welcomed: false, models: null,
  origins: ['https://auth.openai.com/*', 'https://api.openai.com/*', 'http://127.0.0.1/*'], usagePage: 'https://chatgpt.com/settings/usage' };
const statusOf = (extra = {}) => ({ provider: 'claude', claudeCode: { installed: false, claude: false }, chatgpt: NO_CHATGPT, on: false, connected: false, models: { summary: 'haiku', grades: 'sonnet', chat: 'sonnet' }, ...extra });
const READY = { installed: true, claude: true, signedIn: true, plan: 'pro' };

module.exports = { fakePage, statusOf, NO_CHATGPT, READY };
