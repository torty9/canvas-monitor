// A stand-in for the dashboard page, so its real scripts can be run by a test: the libraries
// dashboard.html lists, bridge.js, dashboard.js and assignment-panel.js, in one scope as in the
// browser. The page is a small tree of elements with text, events and focus, and no layout.
// Storage is held in memory, the background script is played by `page.worker` (a function from
// message to answer), and the clock and the timers are the test's: time only passes when the
// test says so (page.advance).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const EXT = path.join(__dirname, '..', '..', 'extension-only');
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');
// What the page's scripts made, as plain values of the test's own (the scripts run in a scope of theirs).
const plain = (value) => JSON.parse(JSON.stringify(value));

// ----- the page: elements, text, events, focus -----
// querySelector understands tag, #id, .class, [attr], [attr=v], :first-of-type, descendant, child and comma.
function makeDom() {
  const doc = { activeElement: null, listeners: {} };
  const REFLECT = new Set(['hidden', 'disabled', 'open', 'inert']);
  const QUIET = new Set(['close', 'toggle', 'blur', 'focus']); // events that stay on their element

  class Node {
    constructor(tag, text) {
      this.nodeType = tag ? 1 : 3;
      this.tagName = tag ? String(tag).toUpperCase() : undefined;
      this._text = text;
      this.attrs = new Map();
      this.childNodes = [];
      this.parentNode = null;
      this.listeners = {};
      this.own = {};
      this.style = { cssText: '' };
      const self = this;
      const classes = () => new Set(self.className.split(/\s+/).filter(Boolean));
      this.classList = {
        add: (...c) => { const s = classes(); c.forEach((x) => s.add(x)); self.className = [...s].join(' '); },
        remove: (...c) => { const s = classes(); c.forEach((x) => s.delete(x)); self.className = [...s].join(' '); },
        contains: (c) => classes().has(c),
        toggle: (c, on) => { const want = on === undefined ? !classes().has(c) : Boolean(on); if (want) self.classList.add(c); else self.classList.remove(c); return want; },
      };
      this.dataset = new Proxy({}, {
        get: (_, k) => (self.attrs.has('data-' + String(k)) ? self.attrs.get('data-' + String(k)) : undefined),
        set: (_, k, v) => { self.attrs.set('data-' + String(k), String(v)); return true; },
      });
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    hasAttribute(k) { return this.attrs.has(k); }
    removeAttribute(k) { this.attrs.delete(k); }
    get id() { return this.getAttribute('id') || ''; }
    get className() { return this.getAttribute('class') || ''; }
    set className(v) { this.setAttribute('class', v); }
    get title() { return this.getAttribute('title') || ''; }
    set title(v) { this.setAttribute('title', v); }
    get href() { return this.getAttribute('href'); }
    set href(v) { this.setAttribute('href', v); }
    get type() { return this.getAttribute('type') || (this.tagName === 'INPUT' ? 'text' : ''); }
    get tabIndex() { return Number(this.getAttribute('tabindex') || 0); }
    set tabIndex(v) { this.setAttribute('tabindex', v); }
    get checked() { return 'checked' in this.own ? this.own.checked : this.hasAttribute('checked'); }
    set checked(v) { this.own.checked = Boolean(v); }
    get value() {
      if ('value' in this.own) return this.own.value;
      if (this.tagName === 'SELECT') { const o = this.children.find((c) => c.tagName === 'OPTION'); return o ? o.getAttribute('value') || '' : ''; }
      return this.getAttribute('value') || '';
    }
    set value(v) {
      if (this.tagName === 'SELECT' && !this.children.some((c) => c.getAttribute('value') === String(v))) { delete this.own.value; return; }
      this.own.value = String(v);
    }
    get isConnected() { return this === doc.body || Boolean(this.parentNode && this.parentNode.isConnected); }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
    get offsetWidth() { return 100; }
    get offsetHeight() { return 40; }
    get scrollHeight() { return 0; }
    get clientHeight() { return 0; }
    getClientRects() { return this.isConnected && !this.hidden ? [{}] : []; }
    getBoundingClientRect() { return { top: 100, left: 100, right: 300, bottom: 200 }; }
    append(...nodes) {
      for (const n of nodes) {
        const node = n instanceof Node ? n : new Node(null, String(n));
        if (node.parentNode) node.remove();
        node.parentNode = this;
        this.childNodes.push(node);
      }
    }
    insertBefore(node, ref) {
      if (node.parentNode) node.remove();
      node.parentNode = this;
      const at = ref ? this.childNodes.indexOf(ref) : -1;
      if (at < 0) this.childNodes.push(node); else this.childNodes.splice(at, 0, node);
    }
    replaceChildren(...nodes) {
      // As a browser does when the focused element leaves the page.
      if (doc.activeElement && doc.activeElement !== this && this.contains(doc.activeElement)) doc.activeElement = doc.body;
      for (const kid of this.childNodes) kid.parentNode = null;
      this.childNodes = [];
      this.append(...nodes);
    }
    remove() {
      if (!this.parentNode) return;
      if (doc.activeElement && this.contains(doc.activeElement)) doc.activeElement = doc.body;
      this.parentNode.childNodes = this.parentNode.childNodes.filter((k) => k !== this);
      this.parentNode = null;
    }
    contains(node) { for (let n = node; n; n = n.parentNode) if (n === this) return true; return false; }
    cloneNode(deep) {
      const c = new Node(this.tagName, this._text);
      for (const [k, v] of this.attrs) c.attrs.set(k, v);
      if (deep) for (const k of this.childNodes) c.append(k.cloneNode(true));
      return c;
    }
    addEventListener(type, fn, opts) { (this.listeners[type] ||= []).push({ fn, once: Boolean(opts && opts.once) }); }
    removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter((l) => l.fn !== fn); }
    // An event on this element, heard on the way up to the document. Returns the event.
    fire(type, extra = {}) {
      let stopped = false;
      const event = { type, target: this, button: 0, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { stopped = true; }, ...extra };
      const bubbles = !QUIET.has(type);
      const reached = this.isConnected;
      for (let n = this; n && !stopped; n = n.parentNode) {
        for (const l of [...(n.listeners[type] || [])]) {
          if (l.once) n.listeners[type] = n.listeners[type].filter((x) => x !== l);
          event.currentTarget = n;
          l.fn(event);
        }
        if (!bubbles) return event;
      }
      if (reached && !stopped) for (const fn of [...(doc.listeners[type] || [])]) fn(event);
      return event;
    }
    click() {
      if (this.disabled) return null;
      const e = this.fire('click');
      if (!e.defaultPrevented && this.tagName === 'BUTTON' && this.getAttribute('type') === 'submit') {
        for (let n = this.parentNode; n; n = n.parentNode) if (n.tagName === 'FORM') { n.fire('submit'); break; }
      }
      return e;
    }
    requestSubmit() { this.fire('submit'); }
    // No element that is switched off, hidden, or inside something inert takes the keyboard.
    focus() {
      if (this.disabled || !this.isConnected) return;
      for (let n = this; n; n = n.parentNode) if (n.hidden || n.inert) return;
      doc.activeElement = this;
    }
    blur() { if (doc.activeElement === this) { doc.activeElement = doc.body; this.fire('blur'); } }
    select() {}
    setSelectionRange() {}
    scrollIntoView() {}
    showModal() { this.open = true; }
    close() { if (!this.open) return; this.open = false; this.fire('close'); }
    get textContent() { return this.nodeType === 3 ? this._text : this.childNodes.map((k) => k.textContent).join(''); }
    set textContent(v) { if (this.nodeType === 3) this._text = String(v); else this.replaceChildren(...(v === '' ? [] : [String(v)])); }
    // The ring is there when the keyboard is what is being used: doc.ring, as a test sets it.
    matches(sel) { return sel === ':focus-visible' ? doc.activeElement === this && Boolean(doc.ring) : matches(this, sel); }
    closest(sel) { for (let n = this; n; n = n.parentNode) if (n.nodeType === 1 && matches(n, sel)) return n; return null; }
    all(found = []) { for (const kid of this.childNodes) { if (kid.nodeType === 1) { found.push(kid); kid.all(found); } } return found; }
    querySelectorAll(sel) { return this.all().filter((n) => matches(n, sel)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  for (const name of REFLECT) {
    Object.defineProperty(Node.prototype, name, {
      get() { return this.hasAttribute(name); },
      set(v) { if (v) this.setAttribute(name, ''); else this.removeAttribute(name); },
    });
  }

  function compound(text) {
    const tests = [];
    let rest = text;
    const tag = /^[a-zA-Z][\w-]*/.exec(rest);
    if (tag) { const t = tag[0].toUpperCase(); tests.push((n) => n.tagName === t); rest = rest.slice(tag[0].length); }
    while (rest) {
      let m;
      if ((m = /^#([\w-]+)/.exec(rest))) { const v = m[1]; tests.push((n) => n.id === v); }
      else if ((m = /^\.([\w-]+)/.exec(rest))) { const v = m[1]; tests.push((n) => n.classList.contains(v)); }
      else if ((m = /^\[([\w-]+)(?:=("?)([^\]"]*)\2)?\]/.exec(rest))) { const [, k, , v] = m; const has = m[0].includes('='); tests.push((n) => (has ? n.getAttribute(k) === v : n.hasAttribute(k))); }
      else if ((m = /^:first-of-type/.exec(rest))) { tests.push((n) => n.parentNode && n.parentNode.children.find((c) => c.tagName === n.tagName) === n); }
      else throw new Error('selector not understood: ' + text);
      rest = rest.slice(m[0].length);
    }
    return (n) => tests.every((t) => t(n));
  }
  function matches(node, selector) {
    return selector.split(',').some((one) => {
      const tokens = one.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/);
      const parts = [];
      for (let i = 0; i < tokens.length; i++) {
        if (tokens[i] === '>') continue;
        parts.push({ test: compound(tokens[i]), child: tokens[i - 1] === '>' });
      }
      const step = (n, at) => {
        if (!parts[at].test(n)) return false;
        if (at === 0) return true;
        if (parts[at].child) return Boolean(n.parentNode && n.parentNode.nodeType === 1 && step(n.parentNode, at - 1));
        for (let p = n.parentNode; p && p.nodeType === 1; p = p.parentNode) if (step(p, at - 1)) return true;
        return false;
      };
      return step(node, parts.length - 1);
    });
  }

  const el = (tag, attrs = {}, ...kids) => { const n = new Node(tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); n.append(...kids); return n; };
  doc.body = el('body');
  doc.documentElement = el('html');
  doc.activeElement = doc.body;
  doc.hidden = false;
  doc.createElement = (tag) => new Node(tag);
  doc.createElementNS = (_, tag) => new Node(tag);
  doc.createTextNode = (text) => new Node(null, String(text));
  doc.getElementById = (id) => doc.body.all().find((n) => n.id === id) || null;
  doc.querySelector = (sel) => doc.body.querySelector(sel);
  doc.querySelectorAll = (sel) => doc.body.querySelectorAll(sel);
  doc.addEventListener = (type, fn) => (doc.listeners[type] ||= []).push(fn);
  doc.removeEventListener = (type, fn) => { doc.listeners[type] = (doc.listeners[type] || []).filter((x) => x !== fn); };
  doc.dispatchEvent = (event) => { for (const fn of [...(doc.listeners[event.type] || [])]) fn(event); return true; };
  return { doc, el, Node };
}

// The part of pages/dashboard.html that the scripts reach for by id or class.
function dashboardBody({ doc, el }) {
  const tab = (view, label, count) => el('button', { type: 'button', role: 'tab', id: 'tab-' + view, 'data-view': view }, label, ...(count ? [el('span', { id: 'count-' + view })] : []));
  doc.body.append(
    el('a', { id: 'skip', href: '#app' }),
    el('header', { class: 'bar' },
      el('div', { id: 'tabs', role: 'tablist', hidden: '' }, tab('todo', 'To Do', true), tab('classes', 'Classes'), tab('updates', 'Updates', true)),
      el('span', { class: 'rule' }),
      el('div', { id: 'sync' }, el('span', { id: 'dot' }), el('span', { id: 'syncText' }, 'Loading…')),
      el('button', { id: 'refresh', type: 'button' }, el('span', { class: 'lbl' }, 'Refresh')),
      el('button', { id: 'add', type: 'button', hidden: '' }),
      el('button', { id: 'ask', type: 'button', hidden: '' }),
      el('a', { id: 'settings', href: 'settings.html', hidden: '' })),
    el('div', { id: 'say' }), el('div', { id: 'shout' }),
    el('div', { class: 'wrap' }, el('div', { id: 'banners' }), el('main', {}, el('div', { id: 'app', 'aria-busy': 'true' }, el('div', { class: 'skeleton' }, 'SKELETON')))));
}

// options: now (ms, where the page's clock starts), hash, toured (the tour was seen), narrow (a
// phone-sized window), log (where console.error of the page goes; nowhere by default).
function dashboardPage({ now = Date.now(), hash = '', toured = true, narrow = false, log = () => {} } = {}) {
  const dom = makeDom();
  dashboardBody(dom);
  const { doc } = dom;

  // The page's own clock and timers.
  let clock = now;
  class PageDate extends Date {
    constructor(...args) { if (args.length) super(...args); else super(clock); }
    static now() { return clock; }
  }
  const timers = new Map();
  let nextTimer = 0;
  const setTimer = (fn, ms) => { timers.set(++nextTimer, { fn, at: clock + (Number(ms) || 0) }); return nextTimer; };
  const runDue = () => {
    for (;;) {
      const due = [...timers].filter(([, t]) => t.at <= clock).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) return;
      timers.delete(due[0]);
      due[1].fn();
    }
  };
  // Dates and times are written the American way whatever this computer is set to, so a test can read them.
  const intl = Object.create(Intl);
  intl.DateTimeFormat = function (locale, options) { return new Intl.DateTimeFormat(locale || 'en-US', options); };

  const held = new Map(toured ? [['cm.toured', 'true']] : []);
  const localStorage = { held, get length() { return held.size; }, key: (i) => [...held.keys()][i] ?? null, getItem: (k) => (held.has(k) ? held.get(k) : null), setItem: (k, v) => held.set(k, String(v)), removeItem: (k) => held.delete(k) };
  const winListeners = {};
  const media = { matches: narrow, addEventListener() {} };
  const window = {
    addEventListener: (t, fn) => (winListeners[t] ||= []).push(fn),
    removeEventListener: (t, fn) => { winListeners[t] = (winListeners[t] || []).filter((x) => x !== fn); },
    dispatchEvent() {}, matchMedia: () => media, scrollTo() {}, scrollBy: ({ top }) => page.scrolled.push(top), scrollY: 0, innerWidth: narrow ? 420 : 1200, innerHeight: 800, localStorage,
  };
  // An element written out: its tags, attributes and text.
  class Serializer {
    serializeToString(n) { return n.nodeType === 3 ? n.textContent : `<${n.tagName}${[...n.attrs].map(([k, v]) => ` ${k}="${v}"`).join('')}${n.style.cssText ? ` style="${n.style.cssText}"` : ''}>${n.childNodes.map((k) => this.serializeToString(k)).join('')}</>`; }
  }
  const storageListeners = [];
  const granted = new Set();
  const page = { dom, doc, localStorage, sent: [], opened: [], scrolled: [], ports: [], removed: [], asked: [], allow: true, worker: async () => null, storageListeners, winListeners, intervals: [] };
  const chrome = {
    runtime: {
      id: 'x'.repeat(32),
      getManifest: () => JSON.parse(read('manifest.json')),
      sendMessage: async (m) => { page.sent.push(JSON.parse(JSON.stringify(m))); return page.worker(m); },
      // The background script's end of an Ask Easel answer: the test says what it hears (port.say), and when it ends (port.end).
      connect: () => {
        const heard = [], closed = [];
        const port = { asked: null, disconnected: false, onMessage: { addListener: (fn) => heard.push(fn) }, onDisconnect: { addListener: (fn) => closed.push(fn) },
          postMessage: (m) => { port.asked = m; }, disconnect: () => { port.disconnected = true; },
          say: (event) => heard.forEach((fn) => fn(event)), end: () => closed.forEach((fn) => fn()) };
        page.ports.push(port);
        return port;
      },
    },
    storage: { onChanged: { addListener: (fn) => storageListeners.push(fn) } },
    tabs: { create: async (tab) => { page.opened.push(tab.url); return { id: 1 }; }, query: async () => [] },
    // Chrome's own answers about site access: what the manifest grants is always there, anything else once it was
    // asked for (the student says yes). What Easel gives back is noted in page.removed.
    // Talking to the helper for Claude ('nativeMessaging') is asked for by name: what was asked is noted in
    // page.asked, and the student's answer is page.allow (yes, unless a test says no).
    permissions: {
      contains: async ({ origins, permissions }) => (permissions || origins).every((o) => granted.has(o) || /^https:\/\/[^/]*\.instructure\.com\//.test(o)),
      request: async ({ origins, permissions }) => {
        if (permissions) page.asked.push(...permissions);
        if (permissions && page.allow === false) return false;
        for (const o of permissions || origins) granted.add(o);
        return true;
      },
      remove: async ({ origins, permissions }) => { for (const o of permissions || origins) { granted.delete(o); page.removed.push(o); } return true; },
    },
  };
  const context = vm.createContext({
    document: doc, window, chrome, localStorage, location: { hash, search: '', reload() { page.reloaded = true; } }, history: { replaceState() {} },
    navigator: { clipboard: { writeText: async () => {} } }, requestAnimationFrame: (fn) => setTimer(fn, 0),
    setInterval: (fn, ms) => { page.intervals.push({ fn, ms }); return page.intervals.length; }, clearInterval() {},
    setTimeout: setTimer, clearTimeout: (id) => { timers.delete(id); },
    getSelection: () => page.selection || { selectAllChildren() {} }, XMLSerializer: Serializer, Date: PageDate, Intl: intl, CustomEvent, Event,
    console: { ...console, error: log, warn: log },
    URL, URLSearchParams, TextEncoder, TextDecoder, Blob, Response, AbortController, AbortSignal, DecompressionStream, atob, btoa, crypto, structuredClone,
  });
  page.context = context;

  const html = read('pages/dashboard.html');
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => path.join('pages', m[1]).replace(/\\/g, '/').replace('pages/../', ''));
  for (const file of scripts.slice(0, -3)) vm.runInContext(read(file), context, { filename: file });
  // Storage held in memory, made inside the page's scope so the libraries see their own kind of objects.
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'memory.js'), 'utf8'), context, { filename: 'memory.js' });
  vm.runInContext('globalThis.__mem = memoryStorage(); globalThis.easelStorage = () => globalThis.__mem;', context);
  page.run = (code) => vm.runInContext(code, context);
  Object.defineProperty(page, 'storage', { get: () => context.__mem, set: (kept) => { context.__mem = kept; } });
  // What a sync does in the background script: what Canvas said is accepted and kept.
  page.accept = (collected) => page.run('(async (c) => { await new EaselState(easelStorage()).accept(c); })')(collected);
  page.setCanvas = (address) => page.run('(async (a) => { await new EaselState(easelStorage()).setCanvas(a); })')(address);
  // A syllabus as the background script would have saved it.
  page.saveSyllabus = (id, code, text) => page.run('(async (c, text) => { const log = await new SyllabusLog(easelStorage().cache).load(); await log.save(c, { bodyText: text, pages: [], files: [] }); })')({ id, code, name: code + ' name' }, text);
  // The page's three own scripts, run in the order the page lists them. Returns what they threw.
  page.start = () => {
    const errors = [];
    for (const file of scripts.slice(-3)) {
      try { vm.runInContext(read(file), context, { filename: file }); } catch (err) { errors.push(err); }
    }
    return errors;
  };
  // Lets everything that is waiting on a promise or a timer that is due run to its end.
  page.settle = async (rounds = 30) => { for (let i = 0; i < rounds; i++) { await new Promise((r) => setImmediate(r)); runDue(); } };
  // Time passes: the clock moves on and the timers that come due are run.
  page.advance = async (ms) => { clock += ms; runDue(); await page.settle(); };
  // The page's own look at storage that comes round every minute.
  page.minute = async () => { for (const t of page.intervals.filter((x) => x.ms === 60e3)) t.fn(); await page.settle(); };
  // Something in the browser's storage changed (the background script wrote, or another tab did).
  page.changed = async (keys) => { for (const fn of storageListeners) fn(Object.fromEntries(keys.map((k) => [k, {}])), 'local'); await page.advance(200); };
  // Another tab of Easel wrote to the page's own storage (localStorage).
  page.otherTab = async (key, value) => { held.set(key, JSON.stringify(value)); for (const fn of winListeners.storage || []) fn({ key, newValue: JSON.stringify(value) }); await page.settle(); };
  // Another tab removed the key, as Erase everything does.
  page.otherTabRemoves = async (key) => { held.delete(key); for (const fn of winListeners.storage || []) fn({ key, newValue: null }); await page.settle(); };
  page.$ = (id) => doc.getElementById(id);
  page.text = (node) => (node ? node.textContent.replace(/\s+/g, ' ').trim() : null);
  // The first element under `root` that matches and holds this text.
  page.find = (root, selector, text) => root.querySelectorAll(selector).find((n) => n.textContent.includes(text)) || null;
  page.sheet = () => doc.querySelectorAll('dialog').find((d) => d.open) || null;
  page.rows = () => page.$('app').querySelectorAll('.row').map((r) => page.text(r.querySelector('.title')));
  page.data = async () => plain(await (await page.run(`easelFetch('/api/data')`)).json());
  return page;
}

// A class as collectSnapshot() hands it to EaselState.accept().
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
function course(id, code, assignments = [], extra = {}) {
  return { c: { id, course_code: code, name: code + ' name', score: extra.score ?? null, grade: extra.grade ?? null, apply_assignment_group_weights: Boolean(extra.weighted) },
    groups: extra.groups || [{ id: id * 10, name: 'Homework', group_weight: 0 }],
    as: assignments.map((a) => ({ assignment_group_id: id * 10, points_possible: 10, submission_types: ['online_upload'], published: true, submission: {}, html_url: `https://school.instructure.com/courses/${id}/assignments/${a.id}`, ...a })) };
}

// A term's worth of Canvas, as a sync delivers it: four classes (one of them with nothing graded in
// Canvas), work that is ahead, late, handed in, graded, undated, locked and optional, announcements
// with and without a date, and a calendar with an exam for the whole of today.
const DAY = 864e5, HOUR = 36e5;
function term(now) {
  const d = new Date(now);
  const midnight = (days) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
  const school = 'https://school.instructure.com';
  const ann = (id, classId, hoursAgo, title, text) => ({ id, context_code: `course_${classId}`, title, posted_at: iso(now - hoursAgo * HOUR), text, html_url: `${school}/courses/${classId}/discussion_topics/${id}` });
  const event = (id, classId, title, start, allDay) => ({ id, context_code: `course_${classId}`, title, start_at: iso(start), all_day: allDay, html_url: `${school}/calendar?event_id=${id}` });
  return {
    snapshot: [
      course(1101, 'BIO 110C', [
        { id: 1, name: 'Problem set 5', due_at: iso(now + DAY) },
        { id: 2, name: 'Problem set 4', due_at: iso(now - 2 * DAY) },
        { id: 3, name: 'Problem set 3', due_at: iso(now - 9 * DAY), submission: { workflow_state: 'graded', score: 9, submitted_at: iso(now - 10 * DAY) } },
        { id: 4, name: 'Lab report', due_at: iso(now + 2 * DAY), submission: { workflow_state: 'submitted', submitted_at: iso(now - HOUR) } },
      ], { score: 88.5, grade: 'B+', weighted: true, groups: [{ id: 11010, name: 'Homework', group_weight: 40 }, { id: 11011, name: 'Exams', group_weight: 60 }] }),
      course(1202, 'HIS 315K', [
        { id: 21, name: 'Essay 2', due_at: iso(now + 3 * DAY), points_possible: 100 },
        { id: 22, name: 'Reading journal', due_at: null },
        { id: 23, name: 'Museum visit (extra credit)', due_at: iso(now - 3 * DAY) },
        { id: 24, name: 'Final project', due_at: null, locked_for_user: true, points_possible: 200 },
      ]),
      course(1303, 'M 408D', []),
      course(1404, 'ENG 150', [{ id: 41, name: 'Draft 1', due_at: iso(now + 6 * DAY) }], { score: 91 }),
    ],
    announcements: [
      ann(5001, 1101, 5, 'Problem set 5', 'Problem set 5 is due Friday at 5pm. Start early.'),
      ann(5002, 1202, 20, 'Office hours moved', 'I will be in room 2.224 from now on.'),
      ann(5003, 1404, 12 * 24, 'Welcome back', 'Draft 1 is due Monday at noon.'),
    ],
    events: [
      event(9001, 1101, 'Exam 2', midnight(0), true),
      event(9002, 1202, 'Office hours', now + DAY, false),
      event(9003, 1404, 'Midterm exam', now + 4 * DAY, false),
    ],
    warnings: [],
  };
}

// A dashboard opened on what a sync brought, with a background script that answers "all went well" and "AI is off".
async function opened(collected, options = {}) {
  const page = dashboardPage(options);
  await page.setCanvas('https://school.instructure.com');
  if (collected) await page.accept(collected);
  page.worker = async (m) => (m.type === 'sync' ? { ok: true, error: null } : m.type === 'ai-status' ? { on: false } : { ok: false });
  if (options.before) await options.before(page);
  const errors = page.start();
  if (errors.length) throw errors[0];
  await page.settle();
  return page;
}

module.exports = { dashboardPage, opened, term, course, iso, read, plain, EXT, DAY, HOUR };
