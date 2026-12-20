// The assignment sheet (pages/assignment-panel.js), run by itself against a small stand-in for
// the dashboard page: what the dashboard defines for it (h, the done marks, easelFetch, the
// date formats) is played here, so what is checked is the sheet's own behaviour.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'extension-only', 'pages', 'assignment-panel.js'), 'utf8');
const BASE = 'https://school.instructure.com';

function fakeDashboard({ packet = null, worker = async () => ({ ok: true }), marked = [] } = {}) {
  const doc = { activeElement: null, listeners: {} };
  class Node {
    constructor(tag, text) {
      Object.assign(this, { nodeType: tag ? 1 : 3, tagName: tag ? tag.toUpperCase() : undefined, text, attrs: new Map(), kids: [], parent: null, listeners: {}, own: {}, dataset: {} });
      this.classList = { add: (c) => this.setAttribute('class', `${this.className} ${c}`.trim()), remove: (c) => this.setAttribute('class', this.className.split(' ').filter((x) => x !== c).join(' ')) };
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    removeAttribute(k) { this.attrs.delete(k); }
    hasAttribute(k) { return this.attrs.has(k); }
    get id() { return this.getAttribute('id') || ''; }
    get className() { return this.getAttribute('class') || ''; }
    get disabled() { return this.hasAttribute('disabled'); }
    set disabled(v) { if (v) this.setAttribute('disabled', ''); else this.removeAttribute('disabled'); }
    get hidden() { return this.hasAttribute('hidden'); }
    set hidden(v) { if (v) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
    get open() { return 'open' in this.own ? this.own.open : this.hasAttribute('open'); }
    set open(v) { this.own.open = v; }
    get value() { return this.own.value ?? ''; }
    set value(v) { this.own.value = v; }
    append(...nodes) {
      for (const n of nodes) {
        if (n == null) continue;
        const node = n instanceof Node ? n : new Node(null, String(n));
        if (node.parent) node.remove();
        node.parent = this;
        this.kids.push(node);
      }
    }
    replaceChildren(...nodes) { for (const kid of this.kids) kid.parent = null; this.kids = []; this.append(...nodes); }
    remove() { if (this.parent) { this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; } }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    fire(type, extra = {}) {
      const event = { type, target: this, ...extra };
      for (let n = this; n; n = n.parent) for (const fn of n.listeners[type] || []) fn(event);
      return event;
    }
    click() { if (!this.disabled) this.fire('click'); }
    focus() { doc.activeElement = this; }
    select() {}
    showModal() { this.open = true; }
    close() { if (!this.open) return; this.open = false; for (const fn of this.listeners.close || []) fn({ type: 'close', target: this }); }
    get textContent() { return this.nodeType === 3 ? this.text : this.kids.map((k) => k.textContent).join(''); }
    set textContent(text) { this.replaceChildren(...(text === '' ? [] : [String(text)])); }
    all(found = []) { if (this.nodeType === 1) found.push(this); for (const kid of this.kids) kid.all(found); return found; }
  }
  doc.body = new Node('body');
  doc.createElement = (tag) => new Node(tag);
  doc.createTextNode = (text) => new Node(null, text);
  doc.getElementById = (id) => doc.body.all().find((n) => n.id === id) || null;
  doc.querySelectorAll = () => [];
  doc.addEventListener = (type, fn) => (doc.listeners[type] ||= []).push(fn);
  doc.removeEventListener = (type, fn) => { doc.listeners[type] = (doc.listeners[type] || []).filter((f) => f !== fn); };
  doc.dispatchEvent = (event) => { for (const fn of doc.listeners[event.type] || []) fn(event); };

  // What dashboard.js gives the sheet.
  const h = (tag, attrs, ...kids) => {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.setAttribute('class', v);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'hidden') el.hidden = true;
      else el.setAttribute(k, v === true ? '' : v);
    }
    if ('open' in (attrs || {})) el.open = Boolean(attrs.open);
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
    return el;
  };
  const sent = [];
  const manualDone = new Set(marked);
  const page = { doc, sent, manualDone, packet, worker };
  const easelFetch = async (address) => {
    if (/\/prompt$/.test(address)) return { ok: true, status: 200, json: async () => page.packet };
    if (/\/summary$/.test(address)) return { ok: true, status: 200, json: async () => ({ empty: true }) };
    if (/\/what-if$/.test(address)) return { ok: false, status: 400, json: async () => ({ error: 'no' }) };
    return { ok: false, status: 404, json: async () => ({ error: 'not found' }) };
  };
  const fmt = { format: (d) => new Date(d).toISOString().slice(0, 16) };
  const context = vm.createContext({
    document: doc, data: { baseUrl: BASE }, view: 'todo', store: { get: (k, d) => d, set() {} },
    h, icon: () => null, aiLink: (t) => t, foundNote: () => '', capital: (s) => s.charAt(0).toUpperCase() + s.slice(1), relative: () => 'soon',
    plural: (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, amount: (n) => String(n), fmtShort: fmt, fmtShortTime: fmt,
    canvasDone: (i) => i.status !== 'todo', isManual: (i) => i.status === 'todo' && manualDone.has(i.id), isDone: (i) => i.status !== 'todo' || manualDone.has(i.id),
    // The dashboard's markDone, as group "dash" makes it: the mark is saved, then said with an event.
    markDone: async (i, done) => page.mark(i, done),
    easelFetch, navigator: { clipboard: { writeText: async () => {} } }, URL, Date, clearTimeout,
    // The sheet's own long waits (140 s for a collection) do not keep the test run open.
    setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref(); return t; }, console, Promise, String, Number, JSON,
    chrome: { runtime: { sendMessage: async (m) => { sent.push(m); return page.worker(m); } } },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
  });
  page.mark = async (i, done) => {
    // As dashboard.js sends it: the whole sentence for the student.
    if (page.failWith) { doc.dispatchEvent(new context.CustomEvent('easel-marks', { detail: { id: i.id, error: `Couldn’t mark that done. ${page.failWith}` } })); return false; }
    if (done) manualDone.add(i.id); else manualDone.delete(i.id);
    doc.dispatchEvent(new context.CustomEvent('easel-marks', { detail: { id: i.id, error: null } }));
    return true;
  };
  vm.runInContext(SOURCE, context, { filename: 'assignment-panel.js' });
  page.context = context;
  page.open = (item, course = { code: 'BIO 101', color: '#0a72e8' }) => context.openAssignment(item, course);
  page.dialog = () => doc.body.all().find((n) => n.tagName === 'DIALOG') || null;
  page.button = (label) => page.dialog() && page.dialog().all().find((n) => (n.tagName === 'BUTTON' || n.tagName === 'A') && n.textContent.trim() === label);
  page.settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
  return page;
}

// Due three days from whenever the test runs: a fixed date goes by, and the item then reads "Overdue".
const ITEM = { id: 11, courseId: 10, name: 'Homework 11', status: 'todo', points: 10, due: new Date(Date.now() + 3 * 86400000).toISOString(), url: `${BASE}/courses/10/assignments/11` };
const packetOf = (extra = {}) => ({ prompt: 'Do it.', warnings: [], resources: [], missingCount: 0, facts: {}, connections: { passages: [], links: [] }, collectedAt: null, filename: 'hw.zip', ...extra });
const factOf = (page, label) => {
  const tile = page.dialog().all().find((n) => n.className === 'fact' && n.kids[0].textContent === label);
  return tile ? tile.kids[1].textContent : null;
};

test('the sheet\'s mark button follows every mark of its item, the toast\'s Undo included, and shows a failure inside the sheet', async () => {
  const page = fakeDashboard({ packet: packetOf({ collectedAt: new Date().toISOString() }) });
  page.open(ITEM);
  await page.settle();
  page.button('Mark done').click();
  await page.settle();
  assert.deepEqual([Boolean(page.button('Mark not done')), factOf(page, 'Status')], [true, 'Marked done']);
  // The toast's Undo, outside the sheet's own button.
  await page.mark(ITEM, false);
  assert.deepEqual([Boolean(page.button('Mark done')), factOf(page, 'Status')], [true, 'Not submitted']);
  // The button now does what it says.
  page.button('Mark done').click();
  await page.settle();
  assert.equal(page.manualDone.has(11), true);
  // A failure is said inside the sheet, not behind it, once and as it came.
  page.failWith = 'Storage is full.';
  page.button('Mark not done').click();
  await page.settle();
  const note = page.dialog().all().find((n) => n.getAttribute('role') === 'alert');
  assert.deepEqual([note.hidden, note.textContent], [false, 'Couldn’t mark that done. Storage is full.']);
  // Marks of other items leave it alone; closing the sheet stops listening.
  page.doc.dispatchEvent({ type: 'easel-marks', detail: { id: 12, error: 'other' } });
  assert.equal(note.textContent, 'Couldn’t mark that done. Storage is full.');
  page.dialog().close();
  assert.equal((page.doc.listeners['easel-marks'] || []).length, 0);
});

test('the sheet links only to the student\'s own Canvas: look-alike hosts and odd addresses are not Canvas links', async () => {
  const page = fakeDashboard({ packet: packetOf({
    collectedAt: new Date().toISOString(),
    resources: [
      { name: 'Look-alike', status: 'missing', url: 'https://school.instructure.com.evil.example/login' },
      { name: 'With a login in it', status: 'missing', url: 'https://school.instructure.com@evil.example/' },
      { name: 'Real', status: 'missing', url: `${BASE}/courses/10/files/5` }],
    connections: { own: true, links: [], passages: [
      { where: 'announcement', quote: 'Due Friday.', url: 'javascript:alert(document.domain)' },
      { where: 'syllabus', quote: 'Homework 11 counts.', url: 'https://evil.example/x' },
      { where: 'page', quote: 'See Homework 11.', url: `${BASE}/courses/10/pages/hw` },
      { where: 'module', quote: 'Homework 11 is here.', url: '/courses/10/modules/1' }] },
  }) });
  page.open(ITEM);
  await page.settle();
  const files = page.dialog().all().filter((n) => n.className === 'open' && n.tagName === 'A').map((a) => a.textContent);
  assert.deepEqual(files, ['Open link', 'Open link', 'Open in Canvas']);
  const sources = page.dialog().all().filter((n) => n.className === 'found-src').map((n) => (n.kids[0].tagName === 'A' ? n.kids[0].getAttribute('href') : null));
  assert.deepEqual(sources, [null, null, `${BASE}/courses/10/pages/hw`, `${BASE}/courses/10/modules/1`]);
});

test('what is on file is shown at once and usable; Canvas is asked again only when it is missing, old, or already being collected', async () => {
  // Collected an hour ago: nothing is asked, and Copy and Download work at once.
  const fresh = fakeDashboard({ packet: packetOf({ collectedAt: new Date(Date.now() - 3600e3).toISOString() }) });
  fresh.open(ITEM);
  await fresh.settle();
  assert.equal(fresh.sent.length, 0);
  assert.deepEqual([fresh.button('Copy prompt').disabled, fresh.button('Download .zip').disabled], [false, false]);
  // Refresh files asks.
  fresh.button('Refresh files').click();
  await fresh.settle();
  assert.deepEqual(fresh.sent.map((m) => m.type), ['assignment-materials']);
  // Two days old, or nothing on file: asked when the sheet opens.
  for (const collectedAt of [new Date(Date.now() - 48 * 3600e3).toISOString(), null]) {
    const old = fakeDashboard({ packet: packetOf({ collectedAt }) });
    old.open(ITEM);
    await old.settle();
    assert.equal(old.sent.length, 1, String(collectedAt));
  }
  // A second opening while the first collection runs joins it.
  let finish;
  const twice = fakeDashboard({ packet: packetOf(), worker: () => new Promise((resolve) => { finish = () => resolve({ ok: true }); }) });
  twice.open(ITEM);
  await twice.settle();
  twice.dialog().close();
  twice.open(ITEM);
  await twice.settle();
  assert.equal(twice.sent.length, 1);
  assert.equal(twice.button('Copy prompt').disabled, true);
  twice.packet = packetOf({ collectedAt: new Date().toISOString() });
  finish();
  await twice.settle();
  assert.equal(twice.button('Copy prompt').disabled, false);
  assert.equal(twice.sent.length, 1);
});

test('a press that begins inside the sheet and ends outside it does not close it', async () => {
  const page = fakeDashboard({ packet: packetOf({ collectedAt: new Date().toISOString() }) });
  page.open(ITEM);
  await page.settle();
  const dialog = page.dialog();
  const inside = dialog.all().find((n) => n.tagName === 'H2');
  inside.fire('pointerdown');
  dialog.fire('click');
  assert.equal(dialog.open, true);
  dialog.fire('pointerdown');
  dialog.fire('click');
  assert.equal(dialog.open, false);
});

test('a failed message to the background script says "updated" only when the extension was', async () => {
  for (const [message, said] of [['Extension context invalidated.', 'Easel was updated. Reload this page, then click “Refresh files” to try again.'],
    ['Could not establish connection. Receiving end does not exist.', 'Easel isn’t responding. Click “Refresh files” to try again.']]) {
    const page = fakeDashboard({ packet: packetOf(), worker: async () => { throw new Error(message); } });
    page.open(ITEM);
    await page.settle();
    const status = page.dialog().all().find((n) => n.className === 'sheet-status');
    assert.ok(status.textContent.startsWith(`Couldn’t collect the files. ${said}`), status.textContent);
  }
});

test('a hand-added item\'s sheet does not read like a Canvas assignment', async () => {
  const page = fakeDashboard({ packet: packetOf({ facts: {} }) });
  page.open({ id: 'c1', courseId: 10, name: 'Midterm exam in Hall 2', status: 'todo', custom: true, points: 0, due: '2026-12-08T21:15:00Z', url: `${BASE}/courses/10` });
  await page.settle();
  const head = page.dialog().all().find((n) => n.tagName === 'A' && /Canvas/.test(n.textContent));
  assert.deepEqual([head.textContent, head.className], ['Class in Canvas', 'btn open']);
  assert.equal(factOf(page, 'Points'), null);
  assert.equal(factOf(page, 'Status'), 'Not done yet');
  assert.equal(page.dialog().all().find((n) => n.className === 'todo').getAttribute('style'), 'min-height:0');
  // An assignment from Canvas keeps all four and the blue button.
  const canvas = fakeDashboard({ packet: packetOf({ collectedAt: new Date().toISOString() }) });
  canvas.open(ITEM);
  await canvas.settle();
  assert.equal(canvas.button('Open in Canvas').className, 'btn primary open');
  assert.deepEqual(['Due', 'Points', 'Submit as', 'Status'].map((k) => factOf(canvas, k) !== null), [true, true, true, true]);
});

test('the what-if field reads "1,000", "9." and a very large number the way they are meant', () => {
  // The reading function itself, as it is in the sheet, for an assignment worth 10 points.
  const src = /const read = \(text\) => \{[\s\S]*?\n {4}\};/.exec(SOURCE)[0];
  const read = new Function('full', `${src}\nreturn read;`)(10);
  assert.deepEqual(read('1,000'), { score: 1000, bare: true });
  assert.deepEqual(read('12,345.5'), { score: 12345.5, bare: true });
  assert.deepEqual(read('9,5'), { score: 9.5, bare: true });
  assert.deepEqual(read('9.'), { score: 9, bare: true });
  assert.deepEqual(read('.5'), { score: 0.5, bare: true });
  assert.deepEqual(read('90%'), { score: 9 });
  assert.deepEqual(read('17/20'), { score: 8.5 });
  assert.match(read('9'.repeat(400)).error, /too large/);
  assert.match(read('9'.repeat(400) + '%').error, /too large/);
  assert.deepEqual(read(''), { empty: true });
  assert.match(read('abc').error, /^Enter a number of points/);
});
