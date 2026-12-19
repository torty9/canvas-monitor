// The wording of the assignment sheet and of the libraries behind it, as the copy deck has it:
// "Try a score" and its hint, a reason that is a sentence of its own after "Couldn’t …", and the
// sentences that are put together from parts. The sheet (pages/assignment-panel.js) runs by itself
// against a small stand-in for the dashboard page, as in fix-pages-sheet.test.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const EXT = path.join(__dirname, '..', 'extension-only');
const SOURCE = fs.readFileSync(path.join(EXT, 'pages', 'assignment-panel.js'), 'utf8');
const BASE = 'https://school.instructure.com';

// ----- the stand-in page -----
function fakeDashboard({ packet = null, worker = async () => ({ ok: true }), summary = () => ({ ok: true, body: { empty: true } }), whatIf = () => ({ ok: false, body: { error: 'no' } }) } = {}) {
  const doc = { listeners: {} };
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
    fire(type) { const event = { type, target: this }; for (let n = this; n; n = n.parent) for (const fn of n.listeners[type] || []) fn(event); }
    click() { if (!this.disabled) this.fire('click'); }
    focus() {}
    select() {}
    showModal() { this.open = true; }
    close() { if (!this.open) return; this.open = false; for (const fn of this.listeners.close || []) fn({ type: 'close', target: this }); }
    get textContent() { return this.nodeType === 3 ? this.text : this.kids.map((k) => k.textContent).join(''); }
    set textContent(text) { this.replaceChildren(...(text === '' ? [] : [String(text)])); }
    all(found = []) { if (this.nodeType === 1) found.push(this); for (const kid of this.kids) kid.all(found); return found; }
  }
  doc.body = new Node('body');
  doc.createElement = (tag) => new Node(tag);
  doc.getElementById = (id) => doc.body.all().find((n) => n.id === id) || null;
  doc.querySelectorAll = () => [];
  doc.addEventListener = (type, fn) => (doc.listeners[type] ||= []).push(fn);
  doc.removeEventListener = (type, fn) => { doc.listeners[type] = (doc.listeners[type] || []).filter((f) => f !== fn); };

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
  const page = { doc, packet, worker };
  const answer = (r) => ({ ok: r.ok, status: r.ok ? 200 : 400, json: async () => r.body });
  const easelFetch = async (address, options = {}) => {
    if (/\/prompt$/.test(address)) return answer({ ok: true, body: page.packet });
    if (/\/summary$/.test(address)) return answer(await summary());
    if (/\/what-if$/.test(address)) return answer(await whatIf(JSON.parse(options.body).score));
    return answer({ ok: false, body: { error: 'not found' } });
  };
  const fmt = { format: (d) => new Date(d).toISOString().slice(0, 16) };
  const context = vm.createContext({
    document: doc, data: { baseUrl: BASE }, view: 'todo', store: { get: (k, d) => d, set() {} },
    h, icon: () => null, aiLink: (t) => t, foundNote: () => '', capital: (s) => s.charAt(0).toUpperCase() + s.slice(1), relative: () => 'soon',
    plural: (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, amount: (n) => String(n), fmtShort: fmt, fmtShortTime: fmt,
    canvasDone: (i) => i.status !== 'todo', isManual: () => false, isDone: (i) => i.status !== 'todo', markDone: async () => true,
    easelFetch, navigator: { clipboard: { writeText: async () => {} } }, URL, Date, clearTimeout,
    setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref(); return t; }, console, Promise, String, Number, JSON,
    chrome: { runtime: { sendMessage: async (m) => page.worker(m) } },
  });
  vm.runInContext(SOURCE, context, { filename: 'assignment-panel.js' });
  page.context = context;
  page.open = (item) => context.openAssignment(item, { code: 'BIO 101', color: '#0a72e8' });
  page.dialog = () => doc.body.all().find((n) => n.tagName === 'DIALOG') || null;
  page.find = (cls) => page.dialog().all().find((n) => n.className === cls);
  page.findAll = (cls) => page.dialog().all().filter((n) => n.className === cls);
  page.button = (label) => page.dialog().all().find((n) => n.tagName === 'BUTTON' && n.textContent.trim() === label);
  page.settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
  page.type = async (text) => {
    page.dialog().all().find((n) => n.tagName === 'INPUT').value = text;
    page.dialog().all().find((n) => n.tagName === 'INPUT').fire('input');
    await new Promise((r) => setTimeout(r, 220));
    await page.settle();
  };
  return page;
}

const ITEM = { id: 11, courseId: 10, name: 'Homework 11', status: 'todo', points: 10, due: '2026-12-10T12:00:00Z', url: `${BASE}/courses/10/assignments/11` };
const fresh = () => new Date().toISOString();
const packetOf = (extra = {}) => ({ prompt: 'Do it.', warnings: [], resources: [], missingCount: 0, facts: {}, connections: { passages: [], links: [] }, collectedAt: fresh(), filename: 'hw.zip', ...extra });
// What the sheet is told for a score: the grade with it in place of the real one.
const baseOf = (extra = {}) => ({ points: 10, counts: true, graded: false, score: null, canvas: { shown: true, exact: true, now: 80, low: 70, high: 90 }, calculated: null, ...extra });
const thenOf = (base) => ({ ...base, canvas: { ...base.canvas, then: 85 } });
const whatIfWith = (base, then = (score) => ({ ok: true, body: { whatIf: thenOf(base) } })) => (score) => (score == null ? { ok: true, body: { whatIf: base } } : then(score));

// ----- Try a score -----

test('Try a score: the row says what it is for and names the class; the hint inside no longer does', async () => {
  for (const [base, hint] of [
    [baseOf(), 'Enter a score in points or as a percentage. Nothing is saved or sent to Canvas.'],
    [baseOf({ graded: true, score: 9 }), 'Enter a score in points or as a percentage. Nothing is saved or sent to Canvas.'],
    [baseOf({ points: 0 }), 'Enter a score in points. Nothing is saved or sent to Canvas.'],
    [baseOf({ points: 0, graded: true, score: 2 }), 'Enter a score in points. Nothing is saved or sent to Canvas.'],
  ]) {
    const page = fakeDashboard({ packet: packetOf(), whatIf: whatIfWith(base) });
    page.open(ITEM);
    await page.settle();
    const row = page.findAll('disclose').find((d) => d.all().some((n) => n.className === 'ttl' && n.textContent === 'Try a score'));
    assert.ok(row, 'the row is called Try a score');
    assert.equal(row.hidden, false);
    assert.equal(row.all().find((n) => n.className === 'sub').textContent, 'See what it would do to your grade in BIO 101.');
    const inner = page.find('whatif');
    assert.equal(inner.kids[0].textContent, hint);
    assert.equal(inner.kids[0].all().some((n) => n.tagName === 'B'), false, 'the class code is not in the hint');
    // What is special about graded work is still said under it.
    const said = page.findAll('wi-note').map((n) => n.textContent);
    if (base.graded) assert.ok(said.some((s) => s.startsWith(`Graded at ${base.points > 0 ? `${base.score} of 10 points` : `${base.score} bonus points`} now. Enter another score`)), said.join(' | '));
  }
});

test('Try a score: work that cannot move the grade says so in two sentences', async () => {
  const page = fakeDashboard({ packet: packetOf(), whatIf: whatIfWith(baseOf({ counts: false })) });
  page.open(ITEM);
  await page.settle();
  assert.equal(page.find('whatif').textContent, 'No score on this one would move your grade in BIO 101 right now. It isn’t counted, or it would be dropped as one of the lowest scores.');
});

test('Try a score: the notes under a typed score', async () => {
  const base = baseOf({ graded: true, score: 9, canvas: { shown: true, exact: false, now: 80, low: 70, high: 90 } });
  const page = fakeDashboard({ packet: packetOf(), whatIf: whatIfWith(base) });
  page.open(ITEM);
  await page.settle();
  await page.type('20');
  const notes = page.findAll('wi-note').map((n) => n.textContent);
  assert.deepEqual(notes, [
    '20 of 10 points is 200%. It’s graded at 9 now. The grades shown use your score in its place.',
    'That’s more than the 10 points this is worth. For a percentage, enter it with the sign, like 20%.',
    'The grade in Canvas isn’t only the scores it lists. Some may be hidden, or it may count by grading period. So that line is an estimate.',
  ]);
});

test('Couldn’t calculate that: the reason is a sentence of its own, and with none the opening stands alone', async () => {
  for (const [failure, said] of [
    [{ error: 'Easel can’t find this assignment. Press Refresh, then open it again.' }, 'Couldn’t calculate that. Easel can’t find this assignment. Press Refresh, then open it again.'],
    [{}, 'Couldn’t calculate that.'],
    [{ error: 'the grade could not be worked out' }, 'Couldn’t calculate that. The grade could not be worked out.'],
  ]) {
    const page = fakeDashboard({ packet: packetOf(), whatIf: whatIfWith(baseOf(), () => ({ ok: false, body: failure })) });
    page.open(ITEM);
    await page.settle();
    page.button('90%').click();
    await page.settle();
    assert.deepEqual(page.findAll('wi-note').map((n) => n.textContent), [said]);
    assert.ok(!page.dialog().textContent.includes('Easel couldn’t do that.'));
  }
});

// ----- What you need to do -----

test('Couldn’t write a summary: the reason is its own sentence; with none, the opening and Try again', async () => {
  for (const [summary, said] of [
    [() => ({ ok: false, body: { error: 'ChatGPT isn’t answering right now.' } }), 'Couldn’t write a summary. ChatGPT isn’t answering right now. Try again'],
    [() => ({ ok: false, body: { error: 'AI is off, or Easel can’t reach it right now.' } }), 'Couldn’t write a summary. AI is off, or Easel can’t reach it right now. Try again'],
    [() => ({ ok: false, body: {} }), 'Couldn’t write a summary. Try again'],
    [() => ({ ok: true, body: {} }), 'Couldn’t write a summary. Try again'],
    [() => { throw new Error('offline'); }, 'Couldn’t write a summary. Easel isn’t responding. Reload this page. Try again'],
  ]) {
    const page = fakeDashboard({ packet: packetOf(), summary });
    page.open(ITEM);
    await page.settle();
    assert.equal(page.find('ai-note').textContent, said);
    assert.ok(!/no answer|Easel couldn’t do that/.test(page.dialog().textContent));
  }
});

// ----- Prompt for your own AI -----

test('Couldn’t collect the files: the reason is its own sentence, then what the prompt still uses', async () => {
  const tail = ' The prompt still uses what was collected before.';
  for (const [worker, said] of [
    [async () => ({ ok: false, error: 'It took too long. Check that you’re signed in to Canvas, then click “Refresh files.”' }),
      'Couldn’t collect the files. It took too long. Check that you’re signed in to Canvas, then click “Refresh files.”' + tail],
    [async () => { throw new Error('Could not establish connection. Receiving end does not exist.'); },
      'Couldn’t collect the files. Easel isn’t responding. Click “Refresh files” to try again.' + tail],
    [async () => { throw new Error('Extension context invalidated.'); },
      'Couldn’t collect the files. Easel was updated. Reload this page, then click “Refresh files.”' + tail],
    [async () => ({ ok: false }), 'Couldn’t collect the files.' + tail],
    [async () => null, 'Couldn’t collect the files. Easel isn’t responding. Reload this page and try again.' + tail],
  ]) {
    // Nothing collected yet, so the sheet asks for the files as it opens.
    const page = fakeDashboard({ packet: packetOf({ collectedAt: null }), worker });
    page.open(ITEM);
    await page.settle();
    assert.equal(page.find('sheet-status').textContent, said);
    assert.ok(!page.find('sheet-status').textContent.includes('no answer'));
  }
});

test('Couldn’t … with no reason at all: the opening stands alone; a reason gets a capital and a stop', () => {
  const page = fakeDashboard();
  const { sheetReason } = page.context;
  assert.equal(sheetReason('Couldn’t collect the files.', ''), 'Couldn’t collect the files.');
  assert.equal(sheetReason('Couldn’t collect the files.', undefined), 'Couldn’t collect the files.');
  assert.equal(sheetReason('Couldn’t collect the files.', '   '), 'Couldn’t collect the files.');
  assert.equal(sheetReason('Couldn’t calculate that.', 'the class is gone'), 'Couldn’t calculate that. The class is gone.');
  assert.equal(sheetReason('Couldn’t calculate that.', 'Is it gone?'), 'Couldn’t calculate that. Is it gone?');
  assert.equal(sheetReason('Couldn’t calculate that.', 'Canvas said “not now.”'), 'Couldn’t calculate that. Canvas said “not now.”');
});

test('Files collected: the time only; the Files part says what is left to open', async () => {
  const at = '2026-12-06T16:02:00.000Z';
  const page = fakeDashboard({ packet: packetOf({ collectedAt: null }), worker: async () => {
    page.packet = packetOf({ collectedAt: at, missingCount: 2, resources: [
      { name: 'Reading', status: 'missing', url: `${BASE}/courses/10/files/1` }, { name: 'Video', status: 'missing', url: 'https://video.example/1' }] });
    return { ok: true };
  } });
  page.open(ITEM);
  await page.settle();
  assert.equal(page.find('sheet-status').textContent, 'Files collected 2026-12-06T16:02.');
  assert.ok(page.dialog().textContent.includes('2 links to open yourself.'));
});

test('the prompt part: copied, not copied, and Show all', async () => {
  const long = 'Homework 11 is due Friday. '.repeat(30);
  const page = fakeDashboard({ packet: packetOf({ connections: { own: true, links: [], passages: [{ where: 'page', quote: long, url: `${BASE}/courses/10/pages/hw` }] } }) });
  page.open(ITEM);
  await page.settle();
  assert.ok(page.button('Show all'));
  page.button('Copy prompt').click();
  await page.settle();
  assert.equal(page.find('sheet-status').textContent, 'Copied. Paste it into your own AI and attach the files listed here.');
  page.context.navigator.clipboard.writeText = async () => { throw new Error('denied'); };
  page.button('Copy prompt').click();
  await page.settle();
  assert.equal(page.find('sheet-status').textContent, 'Couldn’t copy the prompt. It’s selected. Press Command-C or Ctrl+C.');
});

// ----- the libraries -----

test('api: what AI wrote that the browser would not keep, with the browser’s reason as its own sentence', async () => {
  const { EaselApi } = require('../extension-only/lib/api');
  const { memoryStorage } = require('../extension-only/lib/storage');
  const api = new EaselApi(memoryStorage(), {});
  for (const [err, said] of [
    [new Error('QUOTA_BYTES quota exceeded'), 'Easel couldn’t keep what AI wrote in this browser. QUOTA_BYTES quota exceeded.'],
    [new Error('The disk is full.'), 'Easel couldn’t keep what AI wrote in this browser. The disk is full.'],
    ['the disk is full', 'Easel couldn’t keep what AI wrote in this browser. The disk is full.'],
    [new Error(''), 'Easel couldn’t keep what AI wrote in this browser.'],
    [undefined, 'Easel couldn’t keep what AI wrote in this browser.'],
  ]) {
    api.keptFiles = { written: async () => { throw err; } };
    assert.equal(await api.notKept(), said);
  }
  api.keptFiles = { written: async () => {} };
  assert.equal(await api.notKept(), null);
});

test('classify: why work does not count, in the deck’s words', () => {
  const { buildItems } = require('../extension-only/lib/classify');
  const groups = [{ id: 1, name: 'Homework', group_weight: 100 }, { id: 2, name: 'Practice', group_weight: 0 }];
  const data = buildItems([{ c: { id: 10, name: 'Intro Biology', course_code: 'BIO 101', apply_assignment_group_weights: true }, groups, as: [
    { id: 5, name: 'Dropped column', points_possible: 5, omit_from_final_grade: true, assignment_group_id: 1 },
    { id: 7, name: 'Practice set', points_possible: 5, assignment_group_id: 2 }] }], 'https://canvas.example.edu');
  const why = Object.fromEntries(data.items.map((i) => [i.name, i.why]));
  assert.equal(why['Dropped column'], 'Doesn’t count toward the final grade');
  assert.equal(why['Practice set'], 'Its category, “Practice”, is 0% of the grade');
});

test('syllabus page: a failure to open it gives its reason as a sentence of its own, or none', async () => {
  const source = fs.readFileSync(path.join(EXT, 'pages', 'syllabus-page.js'), 'utf8');
  for (const [failure, said] of [
    [new Error('Easel didn’t answer. Reload this page.'), 'Couldn’t open the syllabus. Easel didn’t answer. Reload this page.'],
    [new Error('the record is damaged'), 'Couldn’t open the syllabus. The record is damaged.'],
    [new Error(''), 'Couldn’t open the syllabus.'],
    [null, 'Couldn’t open the syllabus.'],
  ]) {
    const made = (tag) => ({ tag, kids: [], attrs: {}, style: {}, nodeType: 1, setAttribute(k, v) { this.attrs[k] = v; }, append(k) { this.kids.push(k); },
      get textContent() { return this.kids.map((k) => (k.nodeType === 3 ? k.text : k.textContent)).join(''); } });
    const main = made('main');
    main.replaceChildren = (...kids) => { main.kids = kids; };
    const context = vm.createContext({
      document: { getElementById: () => main, createElement: made, createTextNode: (text) => ({ nodeType: 3, text }) },
      location: { search: '?id=10' }, URLSearchParams, Date, Number, String,
      easelFetch: async () => { throw failure; },
    });
    vm.runInContext(source, context);
    await new Promise((r) => setImmediate(r));
    assert.equal(main.kids[1].textContent, said);
  }
});
