// The dashboard, as a page of the extension. Every question it asks is answered from this
// browser's own storage (easelFetch, see bridge.js and lib/api.js), a sync is a message to
// the background script, a link to Canvas opens in a tab, and the first page asks for the
// school's Canvas address.
// Course colours: mid-tones that hold 3:1 against the page and the card, light and dark.
// None of the first six is a colour that already means something here (red overdue, green done, orange soon, purple
// extra credit, blue the accent); those two come only for a seventh and eighth class.
const COLORS = ['#5e5ce6', '#1a98ad', '#b08008', '#c2409a', '#8f6a48', '#5b7083', '#0a72e8', '#a550d8'];
// For a class Canvas no longer lists.
const GREY = '#858589';
const HOUR = 3600e3, DAY = 24 * HOUR;
// Canvas is read when this page is opened and on Refresh, not on a timer: what was read is called old after this long.
const STALE_MS = 6 * HOUR;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let data = null;
let hiddenCourses = new Set(store.get('cm.hiddenCourses', []));
// Read again before it is changed, and when another tab of Easel changed it: two tabs that each
// wrote the whole of what they remembered would undo one another.
const readHidden = () => { hiddenCourses = new Set(store.get('cm.hiddenCourses', [...hiddenCourses])); };
let showDone = store.get('cm.showDone', true);
let statFilter = null; // the box you clicked in To do: 'overdue', 'today', 'week' or 'extra'
let syncError = null;
let markError = null;
let loads = 0; // looks at what is kept that this page has begun
let markErrorAt = 0; // how many had begun when markError was set: a later one that works takes the banner away
let manualDone = new Set(); // ids you marked done by hand
let showAllAnnouncements = store.get('cm.allAnnouncements', false);
let addCourses = []; // classes offered in the "Add item" sheet
let aiSwitchedOn = false; // AI is turned on in Settings, whether or not it can be reached right now
let aiName = 'Claude'; // what the student chose to run it on

const VIEWS = ['todo', 'classes', 'updates'];
let view = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : store.get('cm.view', 'todo');
if (!VIEWS.includes(view)) view = 'todo';
let viewChanged = false; // the next render plays the view transition and resets focus

// ----- Drawing again while the page is in use -----
// The page draws itself again every minute, after a read of Canvas, and when something it shows was
// saved elsewhere. Nobody asked for that (render(true)), so it must not take anything out of the
// student's hands: text being selected, a click that has begun, the row the pointer is about to reach.
const REST_MS = 500; // the pointer has come to rest
const PUT_OFF_MS = 5 * 60e3; // no drawing waits longer: a selection that old was left behind
let pressed = false; // a pointer is down on the page's content
let pointer = null; // where it was last seen over that content: { x, y, at }
let drawn = { as: '', first: null }; // what the content was drawn from, and the first element of it
let waiting = null; // the timer of a drawing that was put off
let waitingSince = 0;
{
  const over = (e) => { const app = document.getElementById('app'); return Boolean(app && e.target && app.contains(e.target)); };
  document.addEventListener('pointerdown', (e) => { pressed = over(e); });
  // A menu that opens keeps the pointer's release to itself, so it counts as one.
  for (const end of ['pointerup', 'pointercancel', 'contextmenu']) document.addEventListener(end, () => { pressed = false; });
  document.addEventListener('pointermove', (e) => {
    if (!e.buttons) pressed = false;
    pointer = over(e) ? { x: e.clientX, y: e.clientY, at: Date.now() } : null;
  }, { passive: true });
  document.addEventListener('pointerout', (e) => { if (!e.relatedTarget) pointer = null; });
}
function inUse(app) {
  const selection = getSelection();
  return pressed || Boolean(pointer && Date.now() - pointer.at < REST_MS)
    || Boolean(selection && selection.isCollapsed === false && selection.containsNode(app, true));
}
// Draws later, as soon as the page is not in use.
function drawLater() {
  if (waiting) return;
  waitingSince = waitingSince || Date.now();
  waiting = setTimeout(() => {
    waiting = null;
    if (inUse(document.getElementById('app')) && Date.now() - waitingSince < PUT_OFF_MS) drawLater();
    else render(true);
  }, 300);
}
// For a drawing nobody asked for: whether the content stays as it is, because it would come out the
// same (nothing in the data and none of the times has changed), or because it is in use right now.
// `as` is everything it is drawn from and all it says.
function leftAlone(app, as) {
  if (!drawn.first || !drawn.first.isConnected) return false;
  if (drawn.as === as) {
    clearTimeout(waiting);
    [waiting, waitingSince] = [null, 0]; // what had changed has changed back
    return true;
  }
  if (!inUse(app) || (waitingSince && Date.now() - waitingSince >= PUT_OFF_MS)) return false;
  drawLater();
  return true;
}
// Puts the new content in place of the old. When nobody asked for it, what the student is looking at
// stays where it is on the screen: the row under the pointer, or the first one in view once the page
// is scrolled. A row that has itself moved to another list is no measure; the next one is.
function putIn(app, out, calm) {
  const listOf = (row) => { const title = (row.closest('section') || row).querySelector('h2'); return title ? (title.firstChild || title).textContent : ''; };
  const rows = calm && (pointer || window.scrollY > 0) ? [...app.querySelectorAll('[data-item]')] : [];
  const under = rows.length && pointer ? document.elementFromPoint(pointer.x, pointer.y) : null;
  let from = under ? rows.indexOf(under.closest('[data-item]')) : -1;
  if (from < 0 && window.scrollY > 0) from = rows.findIndex((row) => row.getClientRects().length && row.getBoundingClientRect().top >= 0);
  const measures = from < 0 ? [] : rows.slice(from, from + 40).map((row) => ({ item: row.dataset.item, list: listOf(row), top: row.getBoundingClientRect().top }));
  app.replaceChildren(...out);
  if (!measures.length) return;
  const now = new Map([...app.querySelectorAll('[data-item]')].map((row) => [`${row.dataset.item} ${listOf(row)}`, row]));
  const same = measures.find((m) => now.has(`${m.item} ${m.list}`));
  const by = same ? now.get(`${same.item} ${same.list}`).getBoundingClientRect().top - same.top : 0;
  if (by) window.scrollBy({ top: by, behavior: 'instant' });
}

// Canvas opens in a Chrome tab of its own, so the click is not handed to an installed Canvas app. (h() in ui.js asks.)
h.link = (a) => {
  const to = a.getAttribute('href');
  if (!to || !data || !data.baseUrl || (to !== data.baseUrl && !to.startsWith(data.baseUrl + '/'))) return;
  const url = to === data.baseUrl ? to + '/' : to;
  a.setAttribute('href', url);
  a.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0) return;
    // The keys held down mean what they mean on any link: Command or Ctrl opens it behind this page (with Shift, in
    // front), and Shift alone (a new window) or Option is left to Chrome, like the middle button.
    const newTab = e.metaKey || e.ctrlKey;
    if (e.altKey || (e.shiftKey && !newTab)) return;
    e.preventDefault();
    chrome.tabs.create({ url, active: !newTab || Boolean(e.shiftKey) });
  });
};

// One icon family, drawn as strokes so it follows the text colour.
const SVG = 'http://www.w3.org/2000/svg';
const ICONS = {
  check: ['M20 6 9 17l-5-5'],
  chevron: ['m9 18 6-6-6-6'],
  plus: ['M5 12h14', 'M12 5v14'],
  x: ['M18 6 6 18', 'm6 6 12 12'],
  arrowUp: ['m5 12 7-7 7 7', 'M12 19V5'],
  out: ['M7 7h10v10', 'M7 17 17 7'],
  stop: ['M7 7h10v10H7z'],
  calendar: ['M8 2v4', 'M16 2v4', 'M3 10h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'],
  trash: ['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', 'M10 11v6', 'M14 11v6'],
  alert: ['m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3z', 'M12 9v4', 'M12 17h.01'],
  info: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 8v4', 'M12 16h.01'],
  copy: ['M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2z', 'M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2'],
  download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm7 10 5 5 5-5', 'M12 15V3'],
  refresh: ['M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8', 'M21 3v5h-5', 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16', 'M8 16H3v5'],
  sparkle: ['M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0l1.58 6.14a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96l-6.14 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z', 'M20 3v4', 'M22 5h-4'],
  lock: ['M7 11V7a5 5 0 0 1 10 0v4', 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z'],
  megaphone: ['m3 11 18-5v12L3 14v-3z', 'M11.6 16.8a3 3 0 1 1-5.8-1.6'],
  chart: ['M3 3v16a2 2 0 0 0 2 2h16', 'M18 17V9', 'M13 17V5', 'M8 17v-3'],
};
function icon(name, cls) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'ic' + (cls ? ' ' + cls : ''));
  for (const d of ICONS[name]) {
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}

const fmtTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const fmtDay = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
const fmtLong = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const fmtShort = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const fmtShortTime = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const fmtWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dayDiff = (a, b) => Math.round((startOfDay(a) - startOfDay(b)) / DAY);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function relative(due, now) {
  const ms = due - now;
  const abs = Math.abs(ms);
  let txt;
  // "min" is the same for one and for many: "in 45 min", "1 min ago". Counted first and then named: 60 of them are "1 hour".
  const min = Math.max(1, Math.round(abs / 60e3));
  if (min < 60) txt = `${min} min`;
  else if (abs < 36 * HOUR) txt = plural(Math.round(abs / HOUR), 'hour');
  else txt = plural(Math.abs(dayDiff(due, new Date(now))) || 1, 'day');
  return ms >= 0 ? `in ${txt}` : `${txt} ago`;
}

// "5 min ago" for the status in the bar; spelled out ("5 minutes ago") inside a sentence.
function ago(iso, long) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return long ? `${plural(Math.floor(s / 60), 'minute')} ago` : `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${plural(Math.floor(s / 3600), 'hour')} ago`;
  return `${plural(Math.floor(s / 86400), 'day')} ago`;
}

// The end of a sentence, for words that another sentence follows. A text that already ends one gets no second full stop.
const fullStop = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);

// ----- Where the keyboard is -----
// A control that is removed, drawn again or switched off while it has the keyboard drops it, and the next Tab would start at
// the top of the page. The keyboard is then put on the first of these places that can take it. It is left alone
// while it is anywhere at all, so nobody who has gone on to something else is called back.
function landOn(...places) {
  // Chrome only takes it from a control that is switched off or in a sheet just closed when it next draws the page.
  const adrift = () => { const el = document.activeElement; return !el || el === document.body || el.disabled || !el.getClientRects().length; };
  for (const el of places) {
    if (!adrift()) return;
    // The bar is always in view. Chrome would still scroll to where it stands in the page, at the top.
    if (el) el.focus({ preventScroll: Boolean(el.closest('.bar')) });
  }
}
// Canvas read again at the press of a button. Refresh is switched off meanwhile, and a banner's button goes with its banner.
async function readAgain() {
  const from = document.activeElement;
  await load(true, true);
  // This drawing was asked for: it does not wait until the text selected on the page is let go.
  if (waiting) render();
  landOn(from, document.getElementById('refresh'));
}

const FOCUSABLE = 'button, a[href], input, select, textarea, summary';
// A control is known by what it is, not by its place in the page: the nearest thing with an id of its own (an item's row, a
// class card, a disclosure) and the kind of control, never words that change with the time ("in 5 hours") or a state ("on").
function controlKey(el) {
  const has = (c) => ` ${el.className} `.includes(` ${c} `);
  const scope = el.closest('[data-item], [data-key]');
  const kind = scope === el ? 'self' : has('check') ? 'check' : has('link') ? 'link' : has('row-btn') ? 'need'
    : el.closest('.side') ? 'remove' : el.tagName === 'SUMMARY' ? 'summary'
    : `${el.tagName}.${String(el.className).split(' ')[0]}|${el.getAttribute('aria-label') || (el.tagName === 'INPUT' ? '' : el.textContent.trim().slice(0, 40))}`;
  return `${scope ? (scope.dataset.item != null ? 'i' + scope.dataset.item : 'k' + scope.dataset.key) : ''}|${kind}`;
}
// Every control of the page that can take the keyboard, in order, with the item and the list its row belongs to.
// One that is switched off, or inside a closed disclosure, can't take it.
function stopsOf(app) {
  const reachable = (el) => { const d = el.closest('details'); return !el.disabled && (!d || d.open || (el.tagName === 'SUMMARY' && (el.parentElement || el.parentNode) === d)); };
  return [...app.querySelectorAll(FOCUSABLE)].filter(reachable).map((el) => {
    const row = el.closest('[data-item]'), list = el.closest('[data-list]');
    return { el, key: controlKey(el), item: row ? row.dataset.item : null, list: list ? list.dataset.list : null };
  });
}
// The first control of the page's own content, past the numbers and the chips that filter it.
const firstStop = (stops) => (stops.find((s) => s.el.closest('section')) || {}).el || null;
let sentAway = null; // the item whose row the student is sending away right now, by marking or removing it
// Where the keyboard goes when the page has drawn itself again. `before` are the controls there were, `at` the one that
// had the keyboard, `now` the controls there are.
function placeAfter(before, at, now) {
  const here = before[at];
  const sameKey = (stops, key) => stops.filter((s) => s.key === key);
  // Two controls that are alike (two links to announcements) are told apart by their order.
  const find = (s) => { const hits = sameKey(now, s.key); return hits[Math.min(sameKey(before, s.key).indexOf(s), hits.length - 1)] || null; };
  const same = find(here);
  if (same && !(here.item != null && here.item === sentAway && same.list !== here.list)) return same.el;
  // The same control under other words: a number that has changed, "All 12" that is now "All 13".
  const sort = (s) => s.key.split('|').slice(0, 2).join('|');
  if (here.item == null && now[at] && sort(now[at]) === sort(here)) return now[at].el;
  const near = [...before.slice(at + 1), ...before.slice(0, at).reverse()];
  if (here.item == null || !here.list) return ((near.map(find).find(Boolean)) || {}).el || null;
  // A row that is still in its place but has lost this one control: the row itself.
  // A row that is gone from its list: the one that took its place there, the next or else the one before. With none left
  // in that list, the nearest row that is still to do. The keyboard never follows a row to the far end of the page.
  const open = ['overdue', 'upcoming', 'past', 'nodate'];
  const stays = (s) => { const hit = find(s); return Boolean(hit) && hit.list === s.list; };
  const next = near.find((s) => s.item === here.item && stays(s))
    || near.find((s) => s.item != null && s.item !== here.item && s.list === here.list && stays(s))
    || near.find((s) => s.item != null && s.item !== here.item && open.includes(s.list) && stays(s));
  if (!next) return firstStop(now);
  const row = find(next).el.closest('[data-item]');
  return (here.key.endsWith('|check') && row.querySelector('.check')) || row.querySelector('.link') || find(next).el;
}

const canvasDone = (i) => i.status !== 'todo';
const isManual = (i) => !canvasDone(i) && manualDone.has(i.id);
const isDone = (i) => canvasDone(i) || manualDone.has(i.id);
// Work that is handed in in steps: a line for each, in the item's row and in its sheet.
const stepLines = (i) => (i.steps || []).map((st) => `${st.label}: ${st.due ? fmtShortTime.format(new Date(st.due)) : 'no date'} · ${plural(st.points, 'pt')}${st.done ? ' · done' : ''}`);

// A file that could not be read is noted as "name: why" (lib/syllabus-text.js), also in the log of what happened. A name
// can have a ": " of its own ("Unit 1: rules.pdf"), a reason never has, so the last one is where the reason begins.
// Without any it is all name.
function fileProblem(text) {
  const at = String(text).lastIndexOf(': ');
  return at < 0 ? { file: String(text), why: '' } : { file: text.slice(0, at), why: text.slice(at + 2) };
}

// What a failed post() was doing, for the banner: set by each caller.
let markWhat = 'Couldn’t save that';
async function post(path, payload, what = 'Couldn’t save that') {
  markError = null;
  try {
    const res = await easelFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const body = await res.json();
    // With no reason the message is empty: markError is still set, so the banner still shows.
    if (!res.ok) throw new Error(body.error || '');
    data = body;
    return true;
  } catch (e) {
    markError = (e && e.message) || '';
    markWhat = what;
    markErrorAt = loads;
    return false;
  } finally {
    // The next click may have begun already: what it is on is not taken away under it.
    if (pressed) drawLater();
    else render();
  }
}
async function setMark(id, done) {
  const ok = await post('/api/mark', { id, done }, done ? 'Couldn’t mark that done' : 'Couldn’t put that back on your list');
  // The assignment sheet listens for this, wherever the mark was asked from, and draws its own button and status again.
  document.dispatchEvent(new CustomEvent('easel-marks', { detail: { id, error: ok ? null : withReason(markWhat, markError) } }));
  return ok;
}

// ----- Views -----
function setView(next, focusTab) {
  if (!VIEWS.includes(next) || next === view) return;
  view = next;
  viewChanged = true;
  store.set('cm.view', view);
  try { history.replaceState(null, '', '#' + view); } catch {}
  render();
  window.scrollTo(0, 0);
  if (focusTab) document.getElementById('tab-' + view).focus();
}
function syncTabs() {
  const tabs = document.getElementById('tabs');
  tabs.hidden = !data || data.needsSetup;
  // Add item needs a class to add to.
  document.getElementById('add').hidden = tabs.hidden || !data.courses.length;
  // Until a Canvas is connected there is nothing to refresh and nothing to set: the bar is only the name.
  const connected = Boolean(data && data.baseUrl);
  // With nothing else in the bar, a narrow window still has room for the name.
  document.documentElement.classList.toggle('unconnected', Boolean(data && data.needsSetup));
  for (const id of ['sync', 'refresh', 'settings']) document.getElementById(id).hidden = !connected;
  document.querySelector('.bar .rule').hidden = !connected;
  for (const t of tabs.querySelectorAll('[role=tab]')) {
    const on = t.dataset.view === view;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  }
  // A first page with no tabs is not a tab panel; with tabs, it is the panel of the one chosen, and the window title says which.
  const app = document.getElementById('app');
  if (tabs.hidden) { app.removeAttribute('role'); app.removeAttribute('aria-labelledby'); document.title = 'Easel'; }
  else {
    app.setAttribute('role', 'tabpanel');
    app.setAttribute('aria-labelledby', 'tab-' + view);
    document.title = `${{ todo: 'To Do', classes: 'Classes', updates: 'Updates' }[view] || 'Easel'} · Easel`;
  }
}

// Up to when each class's announcements have been looked at: { class id: time }, with one time for all classes under
// 'all' for a class that has none of its own yet. (Up to 1.2.0 that one time, by itself, was all that was kept.)
function updatesSeen() {
  const kept = store.get('cm.updatesSeen', null);
  return typeof kept === 'string' ? { all: kept } : kept && typeof kept === 'object' ? kept : {};
}

// For a class nobody has looked at yet, the last three days are new.
const seenBy = (seen, now) => (id) => seen[id] || seen.all || new Date(now - 3 * DAY).toISOString();

// The numbers next to the tabs: what is left to do, and announcements that came in since you last looked at Updates.
function syncCounts(m) {
  const open = [...m.lists.overdue, ...m.lists.upcoming].filter((i) => m.shown(i) && !isDone(i) && i.kind !== 'event').length;
  document.getElementById('count-todo').textContent = open || '';
  // Read out as "To Do, 5 left" rather than "To Do 5".
  document.getElementById('tab-todo').setAttribute('aria-label', open ? `To Do, ${open} left` : 'To Do');
  const seenOf = seenBy(updatesSeen(), m.now);
  // A tab in the background is open on Updates with nobody looking.
  const looking = view === 'updates' && !document.hidden;
  // Only what the tab lists under the filter it is on: opening it marks these as seen, so none may be counted and then left out.
  const fresh = looking ? 0 : annListed(m).filter((a) => a.postedAt && a.postedAt > seenOf(a.courseId)).length;
  const badge = document.getElementById('count-updates');
  badge.textContent = fresh || '';
  badge.classList.toggle('new', fresh > 0);
  document.getElementById('tab-updates').setAttribute('aria-label', fresh ? `Updates, ${fresh} new` : 'Updates');
}
// Once the page shows what was read: seen are the classes that are shown, up to when Canvas was last read. What is posted
// after that is not on the page yet, and neither is what came with a drawing that was put off.
function markSeen(m) {
  if (view !== 'updates' || document.hidden || !data.fetchedAt) return;
  const seen = updatesSeen();
  const seenOf = seenBy(seen, m.now);
  const read = new Date(data.fetchedAt).toISOString();
  const now = { ...seen };
  for (const c of data.courses) if (m.shown({ courseId: c.id }) && !(seenOf(c.id) >= read)) now[c.id] = read;
  if (JSON.stringify(now) !== JSON.stringify(seen)) store.set('cm.updatesSeen', now);
}

// For an item with no date in Canvas: the deadline its class states somewhere else (i.found, from
// connections.js), said in a sentence with where it is from.
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function foundNote(i, now) {
  const f = i.found;
  if (!f) return null;
  const say = (d) => (d.timed ? fmtShortTime : fmtShort).format(new Date(d.at));
  const others = (f.others || []).map((o) => ` ${capital(o.where)} says ${say(o)}.`).join('');
  // A date without an hour has not passed before its day has (see withFoundDate).
  return (f.timed ? Date.parse(f.at) : todoDayEnd(Date.parse(f.at))) >= now
    ? `No date on this item in Canvas. ${capital(f.where)} says ${say(f)}.${others}`
    : `No date on this item in Canvas. ${capital(f.where)} gave ${say(f)} as the deadline, which has passed.${others}`;
}

// "in 3 hours", or "today" for something that has the whole of today.
const wholeToday = (i, now) => Boolean(i.allDay && i.due && dayDiff(new Date(i.due), new Date(now)) === 0);
// Something for a whole day is counted in days, never in hours to its midnight.
function dueWords(i, now) {
  if (!i.allDay || !i.due) return relative(new Date(i.due), now);
  const days = dayDiff(new Date(i.due), new Date(now));
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return days > 0 ? `in ${plural(days, 'day')}` : `${plural(-days, 'day')} ago`;
}
// The day of something not due today, as a day: "tomorrow", "Wednesday" within the week, "Dec 16" after that.
function dayWords(i, now) {
  const days = dayDiff(new Date(i.due), new Date(now));
  if (days === 1) return 'tomorrow';
  return days >= 2 && days <= 6 ? fmtWeekday.format(new Date(i.due)) : fmtShort.format(new Date(i.due));
}

// A class an item still points at after Canvas stopped listing it (the term ended, the class was
// dropped, another Canvas was connected): the row still draws, so the item can be read and removed.
const goneClass = (id) => ({ id, code: 'No longer in Canvas', name: 'A class Canvas no longer lists', color: GREY, gone: true });

// One colour per class, worked out from the class numbers alone, so a class keeps its colour when
// the order changes, when another class could not be read, or while it has nothing to show. Each
// number has a place of its own among the colours; where two land on the same one, the higher
// number moves on to the next free colour, so the classes of one term can be told apart.
function classColors(ids) {
  const out = new Map();
  const taken = new Set();
  for (const id of [...ids].sort((a, b) => a - b)) {
    const seed = Math.abs(Number(id)) || 0;
    let n = Math.floor(((seed * 0.6180339887) % 1) * COLORS.length);
    if (taken.size < COLORS.length) while (taken.has(n)) n = (n + 1) % COLORS.length;
    taken.add(n);
    out.set(id, COLORS[n]);
  }
  return out;
}

// The line under a title: the class code, then " · " and each other part. A part goes onto the next line
// whole, its dot with it, so no line ends on a dot or starts with one alone; a part longer than the
// line still wraps inside itself (see .meta .part), and even then its dot stays with its first word.
// The words are the same as "CODE · a · b".
function metaLine(tag, code, bits) {
  const seg = (b) => {
    const cut = b.indexOf(' ');
    return cut < 0 ? h('span', { class: 'part' }, `· ${b}`)
      : h('span', { class: 'part' }, h('span', { class: 'part' }, `· ${b.slice(0, cut)}`), b.slice(cut));
  };
  return h(tag, { class: 'meta' }, h('span', { class: 'code' }, code), bits.flatMap((b) => [' ', seg(b)]));
}

let rowSeq = 0; // ids that tie a row's name and description to its parts
function row(i, course, now, opts = {}) {
  const due = i.due ? new Date(i.due) : null;
  const done = isDone(i);
  const metaBits = [];
  // In a class card the class goes without saying, and the category's weight is in "How this grade is built".
  if (i.group) metaBits.push(i.group + (i.groupWeight && !opts.inCard ? ` (${i.groupWeight}% of the grade)` : ''));
  if (i.custom) metaBits.push('Added by you');
  else if (opts.scores && i.status === 'graded' && i.score != null) metaBits.push(i.points ? `${amount(i.score)} of ${pts(i.points)}` : pts(i.score));
  else if (i.points) metaBits.push(pts(i.points));
  else if (i.kind === 'extra') metaBits.push('bonus points');

  const notes = [];
  if (opts.reason) notes.push(opts.reason);
  if (i.note) notes.push(i.note);
  if (i.twin) notes.push(`Canvas now lists “${i.twin}” at about the same time. If it’s the same thing, remove this one.`);
  notes.push(...stepLines(i));
  if (i.dueFrom) notes.push(`No date on this item in Canvas. Date taken from “${i.dueFrom}”.`);
  if (i.found) notes.push(foundNote(i, now));
  if (i.unlockAt && Date.parse(i.unlockAt) > now) notes.push(`Opens ${fmtShortTime.format(new Date(i.unlockAt))}`);
  // Locked with no opening date ahead and no closing date behind: most often a module that asks for something else first.
  else if (i.locked && !done && !(i.lockAt && Date.parse(i.lockAt) <= now)) notes.push('Locked in Canvas for now. You may need to finish something else in its module first.');
  if (i.lockAt && due && Date.parse(i.lockAt) - due > HOUR && Date.parse(i.lockAt) > now) {
    notes.push(`Still accepted until ${fmtShortTime.format(new Date(i.lockAt))}`);
  }

  // Spans, not blocks: the row is a button, and a button holds only words.
  let when;
  if (!due && i.found) {
    // A deadline the class stated elsewhere, already behind us: shown, but not as a date of Canvas.
    when = h('span', { class: 'when' }, h('span', { class: 't' }, fmtShort.format(new Date(i.found.at))), h('span', { class: 'r' }, 'has passed'));
  } else if (!due) {
    when = h('span', { class: 'when' }, h('span', { class: 'r' }, 'No date'));
  } else {
    const ms = due - now;
    // Something for the whole of today is not late at any hour of it.
    const today = wholeToday(i, now);
    // Nor is what the student added late once its time is over: only Canvas could say so.
    const cls = done || (i.custom && ms < 0) ? '' : !today && ms < 0 ? 'late' : ms < DAY ? 'soon' : '';
    when = h('span', { class: 'when' },
      h('span', { class: 't' }, i.allDay || opts.inCard ? (opts.withDate ? fmtShort.format(due) : 'All day') : opts.withDate ? fmtShortTime.format(due) : fmtTime.format(due)),
      opts.day >= 2 || opts.inCard ? null : h('span', { class: 'r ' + cls }, dueWords(i, now)));
  }

  const manual = isManual(i);
  const doneLabel = manual ? 'Marked done' : { submitted: 'Submitted', graded: 'Graded', excused: 'Excused' }[i.status];
  const isEvent = i.kind === 'event';
  // The circle is the manual "done" mark. It is only a button where Canvas itself says "not done".
  let lead;
  if (opts.reason) lead = h('span', { class: 'lead' }, h('span', { class: 'cdot', style: `--c:${course.color}` }));
  else if (isEvent) lead = h('span', { class: 'lead', style: `color:${course.color}` }, icon('calendar'));
  else if (canvasDone(i)) lead = h('span', { class: 'lead' }, h('span', { class: 'tick canvas' }, icon('check')));
  else {
    lead = h('button', {
      class: 'lead check' + (manual ? ' on' : ''), type: 'button', style: `--c:${course.color}`, 'aria-pressed': String(manual),
      title: manual ? 'Mark not done' : 'Mark done', 'aria-label': `Mark done: ${i.name}`,
      onclick: () => markDone(i, !manual),
    }, h('span', { class: 'tick' }, icon('check')));
  }
  const uid = 'r' + (rowSeq += 1);
  const meta = opts.inCard ? h('span', { class: 'meta' }, metaBits.join(' · ')) : metaLine('span', course.code, metaBits);
  meta.id = uid + 'm';
  const noteSpans = notes.map((n, k) => h('span', { class: 'note', id: `${uid}n${k}` }, n));
  if (when) when.id = uid + 'w';
  const link = h(isEvent ? 'a' : 'button', {
    ...(isEvent
      ? { class: 'link', href: i.url, target: '_blank', rel: 'noopener', title: 'Open in Canvas' }
      : { class: 'link', type: 'button', 'aria-haspopup': 'dialog', onclick: () => openAssignment(i, course) }),
    'aria-labelledby': `${uid}t ${uid}w`, 'aria-describedby': [meta.id, ...noteSpans.map((n) => n.id)].join(' ') },
    h('span', { class: 'main' },
      h('span', { class: 'title', id: uid + 't' }, i.name,
        i.kind === 'extra' && h('span', { class: 'badge ec' }, 'Extra credit'),
        i.inPerson && !opts.reason && h('span', { class: 'badge' }, 'No online submission'),
        isEvent && !opts.reason && h('span', { class: 'badge' }, 'Calendar event'),
        i.redo && !done && h('span', { class: 'badge' }, 'Sent back to redo'),
        done && h('span', { class: 'badge done' }, icon('check'), doneLabel)),
      meta,
      noteSpans),
    when,
    icon(isEvent ? 'out' : 'chevron', 'chev'));
  const removeButton = i.custom && h('div', { class: 'side' }, h('button', {
    class: 'btn icon', type: 'button', title: 'Remove this item you added', 'aria-label': `Remove: ${i.name}`,
    // The second click of a double click would meet the row that has moved up under the pointer.
    onclick: (e) => { if (!(e.detail > 1)) removeItem(i); },
  }, icon('trash')));
  // The row carries the item's id, so the keyboard can be put back on it after its sheet closes.
  return h('div', { class: 'row' + (done ? ' done' : '') + (opts.reason ? ' muted' : ''), 'data-item': i.id }, lead, link, removeButton);
}

// A banner: what is wrong in a sentence, then its own buttons. A button is [label, what to do]: a function, or an address to open.
function banner(kind, text, acts = [], detail) {
  const say = h('div', {}, text);
  if (detail) say.append(h('details', {}, h('summary', {}, 'Details'), ' ', detail));
  // A button that would lead nowhere is left out.
  acts = acts.filter(([, go]) => go);
  return h('div', { class: 'banner ' + kind }, icon(kind === 'bad' ? 'alert' : 'info'), say,
    acts.length ? h('div', { class: 'acts' }, acts.map(([label, go]) => (typeof go === 'string'
      ? h('a', { class: 'btn small', href: go, target: '_blank', rel: 'noopener' }, label)
      : h('button', { class: 'btn small', type: 'button', onclick: go }, label)))) : null);
}

// What is wrong right now. Drawn again only when what the banners say changes, and said aloud once
// then; the "47 minutes ago" inside them is kept current without a word.
let bannerKey = '';
let bannerDrawn = ''; // the same, with the words under Details: a new reason is drawn, but not said again
let bannerOld = false; // the banners were drawn with the read over a minute old
// What the background script keeps as the reason when a read of Canvas ran out of time.
const SLOW = /^Canvas did not answer in time\./;
// The school's own sign-in page answered instead of Canvas, or nothing did: Easel cannot tell which.
const NO_CANVAS = /signed out|reach Canvas|Failed to fetch/i;
// "BIO 101", "BIO 101 and HIS 110", "BIO 101, HIS 110, and MATH 201": a list of three or more takes the comma before "and".
const listed = (names) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`);
function showBanners(staleMs) {
  const box = document.getElementById('banners');
  const list = []; // [what it is about, kind, words, buttons, detail]
  const since = () => h('span', { class: 'since' });
  // Left out while the last read is under a minute old: "as of just now" would say nothing.
  const old = Boolean(data.fetchedAt) && Date.now() - Date.parse(data.fetchedAt) >= 60e3;
  const showing = () => (old ? [' This page shows Canvas as of ', since(), '.'] : []);
  const again = ['Try again', readAgain];
  const stale = data.fetchedAt && Date.now() - Date.parse(data.fetchedAt) > staleMs;
  const answered = /Canvas answered (\d+)/.exec(data.error || '');
  // On the first page no Canvas is connected: how the last read of an earlier one went is not news here.
  const connected = Boolean(data.baseUrl);
  if (!connected) {
    // Only what the student just did on this page can have gone wrong.
  } else if (data.signedOut) {
    list.push(['out', 'bad', [h('b', {}, 'You’re signed out of Canvas.'), ...showing()], [['Sign in to Canvas', data.baseUrl]]]);
  } else if (answered) {
    list.push(['down' + answered[1], 'bad', [h('b', {}, 'Canvas isn’t responding right now.'), ...showing()], [again], `Error ${answered[1]}`]);
  } else if (SLOW.test(data.error || '')) {
    // Not the same as signed out: Canvas was asked and took too long over it.
    list.push(['slow', 'bad', [h('b', {}, 'Canvas took too long to respond.'), ...showing()], [again]]);
  } else if (data.error && NO_CANVAS.test(data.error)) {
    list.push(['reach', 'bad', [h('b', {}, 'Couldn’t reach Canvas.'), ' You may be signed out.', ...showing()], [['Open Canvas', data.baseUrl], again]]);
  } else if (data.error) {
    list.push(['error' + data.error, 'bad', [h('b', {}, 'Couldn’t update from Canvas.'), ...showing()], [again], data.error]);
  } else if (stale) {
    list.push(BANNER_STALE(since));
  }
  if (markError != null) list.push(['mark' + markError, 'warn', [withReason(markWhat, markError)]]);
  if (syncError) list.push(['sync' + syncError, 'warn', [withReason('Couldn’t refresh', syncError)]]);
  // Parts of Canvas that could not be read this time, as "<class code>: why", "Announcements: why", "Calendar: why"
  // or "Classes: why" (the list of classes itself).
  // A class that was never read has nothing on this page that could be out of date: its work is missing.
  // One that was read all but for an entry, or for the end of a list, is not out of date: something is missing from it.
  const classes = [], whys = [], missing = [], missingWhys = [], partly = [], partlyWhys = [];
  for (const w of (connected && data.warnings) || []) {
    const known = data.courses.find((c) => w.startsWith(`${c.code}: `));
    const told = known ? [w, known.code, w.slice(known.code.length + 2)] : /^([^:]{1,60}):\s*(.*)$/.exec(w);
    const [, part, why] = told || [w, 'a class', w];
    const status = /Canvas answered (\d+)/.exec(why);
    const detail = status ? `Error ${status[1]}` : why;
    const some = /left out\.|first part of it could be read/.test(why);
    if (part === 'Announcements') list.push(['w-announcements', 'warn', [some ? 'Couldn’t read all announcements this time.' : 'Couldn’t read announcements this time.'], [again], detail]);
    else if (part === 'Calendar') list.push(['w-calendar', 'warn', [some ? 'Couldn’t read the full calendar this time.' : 'Couldn’t read the calendar this time.'], [again], detail]);
    else if (part === 'Classes') list.push(['w-classes', 'warn', ['Couldn’t read the full list of classes this time.'], [again], detail]);
    else if (known && some) { partly.push(part); partlyWhys.push(`${part}: ${detail}`); }
    else if (known || !told) { classes.push(part); whys.push(`${part}: ${detail}`); }
    else { missing.push(part); missingWhys.push(`${part}: ${detail}`); }
  }
  if (missing.length) {
    list.push(['w-missing-' + missing.join('|'), 'warn', [`Couldn’t read ${listed(missing)} this time, so ${missing.length === 1 ? 'its' : 'their'} work isn’t shown yet.`], [again], missingWhys.join(' · ')]);
  }
  if (classes.length) {
    list.push(['w-' + classes.join('|'), 'warn', [`Couldn’t read ${listed(classes)} this time. What’s shown for ${classes.length === 1 ? 'it' : 'them'} may be out of date.`], [again], whys.join(' · ')]);
  }
  if (partly.length) {
    const names = [...new Set(partly)];
    list.push(['w-partly-' + names.join('|'), 'warn', [`Couldn’t read all of ${listed(names)} this time, so some work may be missing.`], [again], partlyWhys.join(' · ')]);
  }

  const key = JSON.stringify(list.map((b) => b[0]));
  const drawn = JSON.stringify(list.map((b) => [b[0], b[4]]));
  const changed = key !== bannerKey;
  // The read turning a minute old brings in "This page shows Canvas as of…": drawn again, not said again.
  if (drawn !== bannerDrawn || old !== bannerOld) {
    const held = box.contains(document.activeElement) ? document.activeElement.textContent : null;
    box.replaceChildren(...list.map(([, kind, words, acts, detail]) => banner(kind, words, acts, detail)));
    // The keyboard was on a banner's button: it goes to the same one, or with its banner gone to Refresh.
    if (held != null) landOn([...box.querySelectorAll('button, a, summary')].find((el) => el.textContent === held), document.getElementById('refresh'));
  }
  bannerDrawn = drawn;
  bannerOld = old;
  sayWhenRead(box);
  if (changed) {
    bannerKey = key;
    const words = [...box.querySelectorAll('.banner > div:first-of-type')].map((el) => { const copy = el.cloneNode(true); for (const d of copy.querySelectorAll('details')) d.remove(); return copy.textContent.trim(); });
    if (words.length) announce(words.join(' '), list.some((b) => b[1] === 'bad'));
  }
}

// The green tick is for the real all-clear. Anything else is neutral: true, or the icon it takes instead of the megaphone.
function emptyState(title, text, neutral, action) {
  return h('div', { class: 'empty' }, h('div', { class: 'orb' + (neutral ? ' neutral' : '') }, icon(!neutral ? 'check' : neutral === true ? 'megaphone' : neutral)), h('b', {}, title), text, action ? h('div', { class: 'empty-acts' }, action) : null);
}

function courseChips(m) {
  return m.classes.filter((c) => m.active.has(c.id)).map((c) => {
    const off = hiddenCourses.has(c.id);
    return h('button', {
      class: 'chip' + (off ? ' off' : ''), type: 'button', title: `${off ? 'Show' : 'Hide'} ${c.code}${!c.name || c.name === c.code ? '' : ` · ${c.name}`}`, 'aria-pressed': String(!off),
      style: `--c:${m.courseById.get(c.id).color}`,
      onclick: () => {
        readHidden();
        if (off) hiddenCourses.delete(c.id); else hiddenCourses.add(c.id);
        store.set('cm.hiddenCourses', [...hiddenCourses]);
        render();
      },
    }, h('span', { class: 'sw' }), h('span', { class: 'chip-code' }, c.code));
  });
}

// "Show all classes", where the page has nothing to show because of the chips. Only the classes of now: a choice made
// for a class of another Canvas is not this button's to change.
function showAllClasses() {
  readHidden();
  for (const c of data.courses) hiddenCourses.delete(c.id);
  store.set('cm.hiddenCourses', [...hiddenCourses]);
  render();
  announce('Showing all classes.');
  const first = firstStop(stopsOf(document.getElementById('app')));
  if (first) first.focus();
}

// Fills in when Canvas was last read, where the page says so: in a sentence, and at its foot.
function sayWhenRead(el) {
  for (const part of el.querySelectorAll('.since')) part.textContent = ago(data.fetchedAt, true);
  for (const part of el.querySelectorAll('.read')) part.textContent = document.getElementById('syncText').textContent;
}

// calm: nobody asked for this drawing, so the content is left alone where it can be (see leftAlone).
function render(calm) {
  const app = document.getElementById('app');
  if (!data) return;
  app.setAttribute('aria-busy', 'false');

  // When Canvas was last read
  const dot = document.getElementById('dot');
  const syncText = document.getElementById('syncText');
  const staleMs = STALE_AFTER();
  if (data.fetchedAt) {
    const stale = Date.now() - Date.parse(data.fetchedAt) > staleMs;
    dot.className = 'dot' + (data.error ? ' bad' : stale ? ' stale' : '');
    syncText.textContent = `Updated ${ago(data.fetchedAt)}`;
  } else {
    dot.className = 'dot' + (data.needsSetup ? ' stale' : ' bad');
    syncText.textContent = 'Not updated yet';
  }
  // The capsule only has room for the dot; the wording stays one hover away.
  document.getElementById('sync').title = syncText.textContent;

  showBanners(staleMs);

  syncChat();
  syncTabs();
  annAgain();
  if (data.needsSetup) return renderSetup(app);

  manualDone = new Set(data.manualDone || []);
  const now = Date.now();
  // Which list an item is on is decided in lib/todo.js.
  const sorted = todoView(data, { now, manualDone });
  const lists = { overdue: sorted.overdue, upcoming: sorted.upcoming, past: sorted.past, nodate: sorted.nodate, marked: sorted.marked, left: sorted.left };
  const hidden = sorted.hidden.map((x) => ({ i: x.item, reason: x.reason }));
  const courseById = new Map();
  // Classes you are actually being graded in right now.
  const classIds = new Set([...lists.overdue, ...lists.upcoming, ...lists.past, ...lists.nodate, ...lists.marked]
    .filter((i) => i.kind !== 'event').map((i) => i.courseId));
  for (const c of data.courses) if (c.score != null || c.isNew) classIds.add(c.id);
  const flagged = (data.announcements || []).filter((a) => a.mentions && a.mentions.length &&
    classIds.has(a.courseId) && now - Date.parse(a.postedAt) < 10 * DAY);
  // A hand-added item that Canvas has since started listing itself.
  const words = (t) => new Set(t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && w !== 'assignment'));
  for (const c of data.items.filter((i) => i.custom && i.due)) {
    const mine = words(c.name);
    const twin = data.items.find((i) => !i.custom && i.courseId === c.courseId && i.due && i.kind !== 'ungraded' &&
      Math.abs(Date.parse(i.due) - Date.parse(c.due)) < 36 * HOUR && [...words(i.name)].some((w) => mine.has(w)));
    c.twin = twin ? twin.name : null;
  }
  // Only courses that have something to show get a chip.
  const active = new Set([...classIds, ...lists.upcoming.map((i) => i.courseId), ...hidden.map((x) => x.i.courseId), ...flagged.map((a) => a.courseId)]);
  const colors = classColors(data.courses.map((c) => c.id));
  for (const c of data.courses) courseById.set(c.id, { ...c, color: colors.get(c.id) });
  const classOf = (id) => courseById.get(id) || goneClass(id);
  // The classes in one order of their own, by code: Canvas's order changes when a class could not be read.
  const classes = [...data.courses].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }) || a.id - b.id);
  // Every class can have something Canvas doesn't list, most of all one whose instructor posts nothing there.
  addCourses = classes;
  const shown = (i) => !hiddenCourses.has(i.courseId);
  const byDue = (a, b) => (a.due || '').localeCompare(b.due || '') || a.name.localeCompare(b.name);
  const m = { now, staleMs, lists, hidden, courseById, classOf, classes, classIds, flagged, active, shown, byDue };

  syncCounts(m);
  // The same classes the Classes tab gives a card: their grades are worked out whichever tab is shown.
  keepCalculated(classes.filter((c) => classIds.has(c.id)));
  let out;
  rowSeq = 0; // the same lists come out the same, ids included (see leftAlone)
  try {
    out = view === 'classes' ? viewClasses(m) : view === 'updates' ? viewUpdates(m) : viewTodo(m);
  } catch (err) {
    // One tab that cannot be drawn must not leave the page on its loading blocks, or take the other tabs with it.
    console.error(err);
    out = [h('div', { class: 'empty', style: 'margin-top:28px' }, h('div', { class: 'orb neutral' }, icon('alert')),
      h('h1', {}, 'This tab can’t be shown right now'),
      'The other tabs still work. Click Refresh, or reload the page if that doesn’t help.',
      // Details only when there is something to put in them.
      err && err.message ? h('details', { style: 'margin-top:8px' }, h('summary', { class: 'linkish' }, 'Details'), ' ', err.message) : null)];
  }

  // An open assignment follows (assignment-panel.js), also where the page behind it can stay as it is.
  document.dispatchEvent(new CustomEvent('easel-drawn', { detail: { classOf } }));

  // When Canvas was last read is not part of it: the places that say so are still empty, and are filled in each time (see sayWhenRead).
  const written = new XMLSerializer();
  const as = `${JSON.stringify({ ...data, fetchedAt: null, checkedAt: null })}\n${out.map((el) => written.serializeToString(el)).join('')}`;
  if (calm && !viewChanged && leftAlone(app, as)) {
    // Left as it is because nothing has changed. A drawing that was put off is still to come, and says it then.
    if (!waiting) { sayWhenRead(app); markSeen(m); }
    return;
  }
  clearTimeout(waiting);
  [drawn, waiting, waitingSince] = [{ as, first: out[0] }, null, 0];

  // Keep the keyboard where it was across the periodic re-render, with the caret of a field being typed in.
  // Something new drawn above it, a grade that arrives, must not move the keyboard to another control.
  const was = document.activeElement;
  const before = !viewChanged && app.contains(was) && was !== app ? stopsOf(app) : [];
  const at = before.findIndex((s) => s.el === was);
  const caret = at >= 0 && was.tagName === 'INPUT' && was.type === 'text' ? [was.selectionStart, was.selectionEnd] : null;
  out.forEach(sayWhenRead);
  putIn(app, out, calm);
  markSeen(m);
  for (const l of app.querySelectorAll('.list')) {
    l.setAttribute('role', 'list');
    for (const r of l.children ? [...l.children] : []) if (r.tagName !== 'H3') r.setAttribute('role', 'listitem');
  }
  if (at >= 0) {
    const el = placeAfter(before, at, stopsOf(app)) || app;
    // The page is only scrolled to it when a click or a key of the student's moved it, never by a redraw of its own.
    el.focus({ preventScroll: sentAway == null });
    if (caret && el.tagName === 'INPUT' && el.type === 'text') el.setSelectionRange(caret[0], caret[1]);
  }
  if (viewChanged) {
    viewChanged = false;
    app.classList.remove('enter');
    void app.offsetWidth; // restart the transition when views are switched quickly
    app.classList.add('enter');
  }
  if (tour.open) placeTour();
  // The first tour waits for classes: before there are any (between terms, say) it would explain an empty page.
  else if ((wantTour || (data.courses.length && !store.get('cm.toured', false))) && !document.querySelector('dialog[open]')) startTour();
}

function viewTodo(m) {
  const { now, lists, courseById, classOf, classIds, shown, byDue } = m;
  const today = new Date(now);
  const overdue = lists.overdue.filter(shown).sort(byDue);
  const upcomingAll = lists.upcoming.filter(shown).sort(byDue);
  const upcoming = upcomingAll.filter((i) => showDone || !isDone(i));
  const past = lists.past.filter(shown).sort(byDue);
  const nodate = lists.nodate.filter(shown).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const todo = upcomingAll.filter((i) => !isDone(i) && i.kind !== 'event');
  // Everything you marked by hand that is not already visible in the upcoming list.
  // (In the all-clear, below, finished work in Upcoming is under "Done" instead.)
  let marked = [...lists.marked.filter(shown), ...(showDone ? [] : upcomingAll.filter(isManual))].sort(byDue);
  // What the switch puts away or brings back: the finished work in Upcoming.
  const upcomingDone = upcomingAll.filter(isDone).length;
  // The number on it is everything done on this page, the same with the switch on or off: Upcoming's
  // finished work, and what you marked done that Upcoming does not list (an item gone late, one with no date).
  // lib/todo.js puts an item on one list only, so none is counted twice.
  const doneCount = upcomingDone + lists.marked.filter(shown).length;
  // With nothing left to do the page goes quiet: no row of zeros and no empty headings, one card.
  // Not before the search for dates is through: something may still turn out to be due.
  const quiet = !data.searching && !overdue.length && !todo.length && !nodate.length;

  const out = [];
  // Greeting, with the one thing to look at next. It is also the heading of this page.
  const hour = today.getHours();
  const greeting = hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const next = todo[0];
  // The same lists as the boxes below: "3 due today" is the Due today box, and "Nothing due today" is
  // only said while every class is counted (a class switched off may have something today).
  const dueToday = lists.left.today.filter(shown);
  // The page speaks for the classes shown, and says so while one is switched off: that one may have work, even overdue.
  const classesOff = m.classes.filter((c) => m.active.has(c.id) && hiddenCourses.has(c.id));
  const anyOff = classesOff.length > 0;
  const allOff = anyOff && !m.classes.some((c) => m.active.has(c.id) && !hiddenCourses.has(c.id));
  const inShown = anyOff ? ' in the classes shown' : '';
  const sub = h('p', { class: 'hero-sub' });
  if (overdue.length) sub.append(h('b', {}, `${overdue.length} overdue. `));
  else if (dueToday.length) sub.append(h('b', {}, `${dueToday.length} due today. `));
  if (data.searching) sub.append('Checking your classes for due dates…');
  else if (next && !overdue.length && !dueToday.length && !anyOff) sub.append('Nothing due today. Next up: ', h('b', {}, next.name), ', ', h('span', { class: 'due' }, `due ${dayWords(next, now)}`), '.');
  else if (next) sub.append('Next up: ', h('b', {}, next.name), ', ', h('span', { class: 'due' }, `due ${dueWords(next, now)}`), '.');
  else sub.append(overdue.length ? `Nothing else with a date is left to do${inShown}.` : !data.courses.length ? 'Canvas lists no classes for you right now.'
    : quiet && allOff ? 'All your classes are hidden.' : quiet && anyOff ? 'Nothing due in the classes shown.' : quiet ? 'You’re all caught up.'
    : `Nothing with a date is left to do${inShown}.`);
  out.push(h('div', { class: 'hero' },
    h('div', { class: 'hero-text' },
      h('div', { class: 'eyebrow' }, fmtLong.format(today)),
      h('h1', { class: 'hero-title' }, greeting),
      sub)));

  // Stats count what is still left to do. Each box is also a filter: click it to see only those.
  // The list below changes without a word, so what it shows now is said aloud.
  const picks = {
    overdue: { label: 'Overdue', cls: 'alert', items: overdue, say: (n) => `Showing ${n} overdue.` },
    today: { label: 'Due today', items: dueToday, say: (n) => `Showing ${n} due today.` },
    week: { label: 'Next 7 days', items: lists.left.week.filter(shown), say: (n) => `Showing ${n} due in the next 7 days.` },
    extra: { label: 'Extra credit', cls: 'ec', items: lists.left.extra.filter(shown), say: (n) => `Showing ${plural(n, 'extra credit item')}.` },
  };
  const filterBy = (key) => {
    statFilter = key;
    render();
    announce(key ? picks[key].say(picks[key].items.length) : 'Showing everything.');
  };
  // A box that has emptied out (the last one got done, or its class was hidden) stops filtering.
  if (!picks[statFilter] || !picks[statFilter].items.length) statFilter = null;
  const pick = picks[statFilter] || null;
  const stat = (key) => {
    const { label, cls, items } = picks[key];
    const on = statFilter === key;
    return h('button', {
      class: 'stat' + (items.length ? ' ' + (cls || '') : ' zero') + (on ? ' on' : ''), type: 'button',
      'aria-pressed': String(on), disabled: !items.length, title: on ? 'Show everything again' : items.length ? `Show only: ${label.toLowerCase()}` : null,
      'data-key': 'stat-' + key, onclick: () => filterBy(on ? null : key),
    }, h('span', { class: 'n' }, items.length), h('span', { class: 'l' }, label));
  };
  if (!quiet) out.push(h('div', { class: 'stats', role: 'group', 'aria-label': 'Show only' }, stat('overdue'), stat('today'), stat('week'), stat('extra')));
  const only = pick && new Set(pick.items);
  const inPick = (list) => (only ? list.filter((i) => only.has(i)) : list);
  const overdueShown = inPick(overdue);
  const upcomingShown = inPick(upcoming);
  const nodateShown = inPick(nodate);

  // Filters. On the quiet page they stay only while a class is switched off; the all-clear's own "Done" list holds the finished work.
  if (!quiet || anyOff) {
    const doneBox = h('input', { type: 'checkbox', role: 'switch', onchange: (e) => { showDone = e.target.checked; store.set('cm.showDone', showDone); render(); } });
    doneBox.checked = showDone;
    out.push(h('div', { class: 'filters' }, h('div', { class: 'chips', role: 'group', 'aria-label': 'Classes shown' }, courseChips(m)), h('span', { class: 'spacer' }),
      pick
        ? h('span', { class: 'only' }, `Only showing: ${pick.label.toLowerCase()}`,
          h('button', { class: 'btn small', type: 'button', onclick: () => {
            // This button goes with the filter: the keyboard goes to the number that had set it.
            const box = `[data-key="stat-${statFilter}"]`;
            filterBy(null);
            document.querySelector(box).focus();
          } }, 'Show everything'))
        : quiet ? null : h('label', { class: 'switch' }, doneBox, h('span', { class: 'track' }), doneCount ? `Show done (${doneCount})` : 'Show done')));
  }

  if (overdueShown.length) {
    out.push(h('section', { 'data-list': 'overdue' },
      h('h2', { class: 'danger' }, 'Overdue', h('span', { class: 'count' }, 'still accepted in Canvas')),
      h('div', { class: 'list' }, overdueShown.map((i) => row(i, classOf(i.courseId), now, { withDate: true })))));
  }

  const offNames = listed(classesOff.map((c) => c.code));
  if (quiet && !upcomingShown.length && !data.courses.length) {
    // No classes at all is not "all caught up": more often it is the wrong Canvas, the wrong account, or the weeks between terms.
    out.push(h('section', {}, emptyState('No classes right now', 'Canvas lists no current classes for this account. That’s normal between terms. If this is the wrong Canvas or the wrong account, change it in Settings.', true,
      h('a', { class: 'btn tint', href: 'settings.html#canvas' }, 'Open Settings'))));
  } else {
    // Nothing left to do: the all-clear leads the page. Calendar events still ahead stay listed under it, and what
    // is done waits behind one click, so the screen that should reward the student is not a list of ticks.
    const clear = quiet && !pick;
    // Everything done in Upcoming, whether the switch shows it or not: the switch opens or closes the list.
    const doneUp = clear ? upcomingAll.filter(isDone) : [];
    if (clear) marked = lists.marked.filter(shown).sort(byDue);
    const listed = clear ? upcomingShown.filter((i) => !isDone(i)) : upcomingShown;
    if (clear && anyOff) {
      // Not the all-clear: which classes are left out, and the way to have them back.
      out.push(h('section', {}, emptyState(allOff ? 'All classes are hidden' : classesOff.length > 3 ? `${classesOff.length} classes are hidden` : `${offNames} ${classesOff.length === 1 ? 'is' : 'are'} hidden`,
        'What’s due there isn’t on this page.', 'info', h('button', { class: 'btn tint', type: 'button', onclick: showAllClasses }, 'Show all classes'))));
    } else if (clear) {
      // "In all 4 classes" only when every class Canvas lists was read this time.
      const all = data.fetchedAt && data.courses.length >= 2 && !(data.warnings || []).length ? `In all ${data.courses.length} classes. ` : '';
      out.push(h('section', {}, emptyState('Nothing due', [all, ...(data.fetchedAt ? ['Updated ', h('span', { class: 'since' }), '. '] : []), NEW_WORK_NOTE], false,
        [h('button', { class: 'btn tint', type: 'button', 'aria-haspopup': 'dialog', onclick: () => openAdd() }, icon('plus'), 'Add item'), RATE_LINK('btn')])));
    }
    const up = h('section', { 'data-list': 'upcoming' }, pick
      ? h('h2', {}, pick.label, h('span', { class: 'count' }, `${upcomingShown.length} to do`))
      // No count at zero, as on the tab ("To Do", not "To Do, 0 left"): never "0 to do".
      : h('h2', {}, 'Upcoming', todo.length ? h('span', { class: 'count' }, `${todo.length} to do`) : null));
    if (!listed.length) {
      if (!clear && !data.searching) up.append(upcomingAll.length
        ? emptyState('All done', `Everything with a date is done${inShown}.`, anyOff && 'info')
        : emptyState('Nothing coming up', `Canvas lists no upcoming graded work${inShown}.`, anyOff && 'info'));
    } else {
      const groups = new Map();
      for (const i of listed) {
        const d = startOfDay(new Date(i.due)).getTime();
        if (!groups.has(d)) groups.set(d, []);
        groups.get(d).push(i);
      }
      for (const [d, list] of groups) {
        const diff = dayDiff(new Date(d), today);
        const tag = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : null;
        up.append(
          h('h3', {}, tag ? [h('span', { class: 'tag' }, tag), h('span', { class: 'sub' }, fmtDay.format(new Date(d)))]
            : [fmtDay.format(new Date(d)), h('span', { class: 'sub' }, `in ${plural(diff, 'day')}`)]),
          h('div', { class: 'list' }, list.map((i) => row(i, classOf(i.courseId), now, { day: diff }))));
      }
    }
    // A box with nothing dated in it (overdue, or extra credit without dates) has no Upcoming part; nor has the all-clear
    // with nothing still ahead.
    if (clear ? listed.length : (!pick || upcomingShown.length)) out.push(up);
    if (doneUp.length) {
      // Still the work of Upcoming, only put away: an item put back from here keeps the keyboard.
      const det = h('details', { class: 'more', 'data-key': 'done-upcoming', 'data-list': 'upcoming', ontoggle: (e) => store.set('cm.doneOpen', e.target.open) },
        h('summary', {}, icon('chevron', 'chev'), `Done (${doneUp.length})`),
        h('div', { class: 'list' }, doneUp.map((i) => row(i, classOf(i.courseId), now, { withDate: true }))));
      det.open = store.get('cm.doneOpen', false);
      out.push(det);
    }
  }

  // What Canvas has or doesn't have is only said of work that is in Canvas, not of a list the student wrote.
  const fromCanvas = (list) => list.some((i) => !i.custom);
  if (nodateShown.length) {
    out.push(h('section', { 'data-list': 'nodate' },
      h('h2', {}, 'No due date', h('span', { class: 'count' }, `${nodateShown.length} ${nodateShown.some((i) => i.custom) ? 'to do' : 'not submitted'}`)),
      fromCanvas(nodateShown) ? h('p', { class: 'hint' }, 'Canvas has no date for these. Check the syllabus.') : null,
      h('div', { class: 'list' }, nodateShown.map((i) => row(i, classOf(i.courseId), now)))));
  }

  // An exam the student added, once it is over: not overdue, and nothing to do about it but put it away.
  if (past.length && !pick) {
    out.push(h('section', { 'data-list': 'past' },
      h('h2', {}, 'Past', h('span', { class: 'count' }, 'added by you')),
      h('p', { class: 'hint' }, 'The date has passed. Mark an item done, or remove it.'),
      h('div', { class: 'list' }, past.map((i) => row(i, classOf(i.courseId), now, { withDate: true })))));
  }

  if (marked.length && !pick) {
    out.push(h('section', { 'data-list': 'marked' },
      h('h2', {}, 'Marked done', h('span', { class: 'count' }, String(marked.length))),
      h('p', { class: 'hint' }, fromCanvas(marked) ? 'You marked these done. Canvas doesn’t show them as submitted yet.' : 'You marked these done.'),
      h('div', { class: 'list' }, marked.map((i) => row(i, classOf(i.courseId), now, { withDate: true })))));
  }

  // Graded categories with nothing posted: the usual sign of an exam that lives only in the syllabus.
  // An item the student added, or an event on the class calendar, with the category's name already gives it a date.
  const gaps = [];
  for (const c of data.courses) {
    if (!classIds.has(c.id) || !shown({ courseId: c.id }) || !c.weighted) continue;
    for (const g of c.groups || []) {
      const named = (text) => Boolean(g.name.trim()) && String(text || '').toLowerCase().includes(g.name.trim().toLowerCase());
      const covered = data.items.some((i) => i.custom && i.courseId === c.id && named(i.name))
        || (data.events || []).some((e) => e.courseId === c.id && e.key && named(e.title));
      if (g.weight > 0 && g.count === 0 && !covered) gaps.push({ c, g });
    }
  }
  if (gaps.length && !pick) {
    out.push(h('section', {},
      h('h2', {}, 'Nothing posted yet'),
      h('p', { class: 'hint' }, 'These count toward your grade, but Canvas lists nothing for them yet. Add the date when you know it.'),
      h('div', { class: 'list' }, gaps.map(({ c, g }) => h('div', { class: 'plain', 'data-key': `gap-${c.id}-${g.id}` },
        h('span', { class: 'lead' }, h('span', { class: 'cdot', style: `--c:${courseById.get(c.id).color}` })),
        h('div', { class: 'main' }, h('div', { class: 'title' }, g.name), metaLine('div', c.code, [`${g.weight}% of the grade`])),
        h('div', { class: 'acts' },
          h('a', { class: 'btn small', href: `${c.url}/assignments/syllabus`, target: '_blank', rel: 'noopener' }, 'Syllabus in Canvas'),
          h('button', { class: 'btn small tint', type: 'button', 'aria-haspopup': 'dialog', 'aria-label': `Add item: ${c.code} ${g.name}`, onclick: () => openAdd({ courseId: c.id, name: g.name }) }, 'Add item')))))));
  }

  const hid = m.hidden.filter((x) => shown(x.i)).sort((a, b) => byDue(a.i, b.i));
  if (hid.length && !pick) {
    const det = h('details', { class: 'more', 'data-list': 'hidden', ontoggle: (e) => store.set('cm.hiddenOpen', e.target.open) },
      h('summary', {}, icon('chevron', 'chev'), `Not shown above (${hid.length})`),
      h('div', { class: 'list' }, hid.map((x) => row(x.i, classOf(x.i.courseId), now, { reason: x.reason, withDate: true }))));
    det.open = store.get('cm.hiddenOpen', false);
    out.push(det);
  }

  out.push(pageFooter());
  return out;
}

// The foot of every tab: the name, and the ways to the tour and the settings. No instructions.
// A narrow window has no room in the bar for when Canvas was last read, or for the gear: both are here.
function pageFooter() {
  const dot = () => h('span', { 'aria-hidden': 'true' }, '·');
  return h('footer', {}, h('div', { class: 'tagline' }, `Easel. ${SLOGAN}`),
    h('div', { class: 'read' }),
    h('div', { class: 'nav' }, h('button', { class: 'linkish', type: 'button', onclick: () => startTour() }, 'Take the tour'), dot(), FOOTER_LINKS(dot)));
}

// ----- The grade Easel calculates itself, from the scores in Canvas and the breakdown in the syllabus. -----
// The syllabus is read once per class (a request each); the number itself arrives with every refresh.
// The reading takes the AI about half a minute a class, so it is not left until the Classes tab is
// opened: it starts on whichever tab is shown, as soon as this page has looked at Canvas (see load),
// and the grades are there, or well on their way, when the student goes to look. On the Classes tab
// itself it starts at once, from what is on file.
let calcEarly = false; // this page's first look at Canvas is over, so what is on file is what Canvas has now
let calcClasses = []; // the classes that have a card, as of the last drawing of the page
const calcTried = new Set(); // class ids already asked for since this page loaded
const calcErrors = new Map(); // class id -> why it could not be read
const calcReading = new Set(); // class ids being read right now, two at a time
const calcWas = new Map(); // class id -> the state its calculation was in when the page last looked
const calcOf = (c) => c.calculated || { state: 'no-syllabus' };
const calcWaiting = (c) => calcReading.has(c.id) || (['none', 'stale'].includes(calcOf(c).state) && Boolean(data.chatReady) && !calcTried.has(c.id));
// Called with every drawing of the page: starts what is not read yet, and what has gone out of date.
function keepCalculated(classes) {
  calcClasses = classes;
  if (!calcEarly && view !== 'classes') return;
  // A calculation that was current and is not any more (a new gradebook column, a changed syllabus) is asked for again.
  for (const c of classes) {
    const state = calcOf(c).state;
    if (state === 'stale' && calcWas.has(c.id) && calcWas.get(c.id) !== 'stale') { calcTried.delete(c.id); calcErrors.delete(c.id); }
    calcWas.set(c.id, state);
  }
  wantCalculated(classes);
}
async function wantCalculated(classes) {
  for (const c of classes) {
    if (calcReading.size >= 2) return;
    if (calcReading.has(c.id) || !calcWaiting(c)) continue;
    calcTried.add(c.id);
    calcErrors.delete(c.id);
    calcReading.add(c.id);
    (async () => {
      try {
        const res = await easelFetch('/api/grades', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: c.id }) });
        const body = await res.json();
        // With no reason the message is empty, and the card says only that the grade couldn't be calculated.
        if (!res.ok) throw new Error(body.error || '');
        const now = data.courses.find((x) => x.id === c.id); // the data may have been refreshed while this ran
        if (now && body.calculated) now.calculated = body.calculated;
        if (body.error) calcErrors.set(c.id, body.error);
      } catch (err) {
        calcErrors.set(c.id, err instanceof TypeError ? 'Easel isn’t responding.' : (err && err.message) || '');
      } finally {
        calcReading.delete(c.id);
        if (view === 'classes') render(true); // shows it and starts the next class
        else wantCalculated(calcClasses); // nothing to show on this tab: only the next class is started
      }
    })();
  }
}

// Up to two decimals. A number too large to be one is shown as no number, not as "∞".
const amount = (n) => (Number.isFinite(Number(n)) ? Number(Number(n).toFixed(2)).toLocaleString() : '–');
// Every grade on this page and in the assignment sheet, with up to two decimals as Canvas shows it: 92.97%, 93%, 92.9%.
// With fewer, a grade just under a cutoff would read as the cutoff itself, beside the letter below it.
const pct = (n) => (Number.isFinite(n) ? `${amount(n)}%` : '–');
const pts = (n) => `${amount(n)} ${Number(n) === 1 ? 'pt' : 'pts'}`;
// AI is turned on, but what it runs on does not answer: that is not "off", and turning it on would not help.
const aiUnreachable = () => aiSwitchedOn && !(data && data.chatReady);

// What to say of two grades less than half a point apart: a match only when the letters are the same too. Where they are
// not, either the two numbers lie on either side of one of the syllabus's cutoffs, or the syllabus has cutoffs of its own.
// A grade in Canvas that is no letter ("Pass", "In progress") has none to compare.
const LETTER = /^[A-F]{1,2}[+-]?$/;
const letterOf = (text) => String(text || '').trim().toUpperCase().replace(/[−–—]/g, '-');
function closeVerdict(c, calc) {
  const [theirs, ours] = [letterOf(c.grade), letterOf(calc.letter)];
  if (theirs === ours || !LETTER.test(theirs) || !LETTER.test(ours)) return h('div', { class: 'verdict same' }, icon('check'), h('span', {}, 'Matches the grade in Canvas.'));
  const step = (calc.scale || []).find((x) => c.score >= x.min);
  return h('div', { class: 'verdict differs' }, icon('alert'), h('span', {}, step && letterOf(step.letter) === ours
    ? 'Close to the grade in Canvas, but the syllabus gives it a different letter.'
    : 'Close to the grade in Canvas, but on the other side of a letter.'));
}

// The two grades side by side, each labelled with where it comes from, and what to make of a difference.
function gradeBlock(c) {
  const calc = calcOf(c);
  const hasCalc = calc.percent != null;
  const canvas = h('div', { class: 'gtile' },
    h('div', { class: 'k' }, 'In Canvas'),
    c.score != null ? h('div', { class: 'n' }, pct(c.score)) : h('div', { class: 'n none' }, '–'),
    h('div', { class: 'g' }, c.score != null ? c.grade || 'Current grade' : 'No grade shown'));
  let mine = null;
  if (hasCalc) {
    mine = h('div', { class: 'gtile calc' },
      h('div', { class: 'k' }, icon('sparkle'), 'Calculated by Easel'),
      h('div', { class: 'n' }, pct(calc.percent)),
      h('div', { class: 'g' }, [calc.letter, 'from the syllabus'].filter(Boolean).join(' · ')));
  } else if (calcWaiting(c)) {
    mine = h('div', { class: 'gtile calc' }, h('div', { class: 'k' }, icon('sparkle'), 'Calculated by Easel'), h('div', { class: 'sk-line' }), h('div', { class: 'g' }, 'Reading the syllabus…'));
  }

  let verdict;
  // Why an earlier reading failed is only worth saying while the AI can be asked again. With AI off or out of
  // reach the card says that instead: the reading may have been tried before the student ever opened this tab.
  // An empty reason is still a failure: the card then says only that it couldn't calculate one.
  const failed = data.chatReady && calcErrors.has(c.id);
  const error = failed ? calcErrors.get(c.id) : null;
  if (hasCalc && c.score == null) {
    verdict = h('div', { class: 'verdict differs' }, icon('alert'), h('span', {}, 'Canvas shows no grade for this class, so this is only Easel’s calculation.'));
  } else if (hasCalc) {
    // To the same two decimals as the grades above it, so the three numbers add up.
    const diff = Math.round((calc.percent - c.score) * 100) / 100;
    verdict = Math.abs(diff) < 0.5 ? closeVerdict(c, calc)
      : h('div', { class: 'verdict differs' }, icon('alert'), h('span', {}, `Easel’s calculation is ${amount(Math.abs(diff))} ${Math.abs(diff) === 1 ? 'percentage point' : 'percentage points'} ${diff > 0 ? 'higher' : 'lower'} than the grade in Canvas. Canvas may weight this class differently from the syllabus.`));
  } else if (mine) {
    verdict = null;
  } else {
    // One sentence about the syllabus, and one that agrees with what the card offers below it.
    const some = Boolean(c.syllabus && c.syllabus.chars > 0);
    const why = failed ? withReason('Couldn’t calculate a grade', error)
      : calc.state === 'ready' ? 'No calculated grade yet. Nothing is graded in the categories the syllabus lists.'
      // A syllabus file that could not be read may be where the breakdown is: the text Easel has is not all of it.
      : calc.state === 'no-breakdown' ? (((c.syllabus || {}).problems || []).length ? 'No calculated grade. Easel couldn’t read a syllabus file, and the text it has doesn’t say how the grade is built.' : 'No calculated grade. The syllabus doesn’t say how the grade is built.')
      : calc.state === 'no-syllabus' ? (some ? 'No calculated grade. The syllabus in Canvas is too short to tell how the grade is built.' : c.syllabus ? 'No calculated grade. Canvas has no syllabus text for this class.' : 'No calculated grade yet. Easel hasn’t read the syllabus for this class.')
      : aiUnreachable() ? [`Easel can’t reach ${aiName} right now, so this grade isn’t calculated. `, aiLink('Check AI in Settings')]
      : !data.chatReady ? ['Easel can calculate this grade from the syllabus when AI is on. ', aiLink('Turn on AI')]
      : 'No calculated grade.';
    verdict = h('div', { class: 'verdict' }, icon('info'), h('span', {}, why, failed ? ' ' : null,
      failed ? h('button', { class: 'linkish', type: 'button', onclick: () => { calcTried.delete(c.id); calcErrors.delete(c.id); render(); } }, 'Try again') : null));
  }

  let working = null;
  if (calc.categories && calc.categories.length) {
    const unit = (n) => calc.basis === 'points' ? pts(n) : `${amount(n)}%`;
    const result = (k) => k.state === 'missing' ? ['Nothing posted', true] : k.state === 'waiting' ? ['Not graded yet', true] : k.state === 'unclear' ? ['Not counted', true]
      : k.extra ? [`+${amount(k.adds)}`, false] : [pct(k.percent), false];
    working = [
      h('div', { class: 'cap' }, 'Calculated by Easel'),
      h('div', {}, 'Your graded scores from Canvas, weighted the way the syllabus says. ',
        calc.gradedWeight < calc.totalWeight ? (calc.basis === 'points' ? `So far, scores cover ${amount(calc.gradedWeight)} of ${pts(calc.totalWeight)}.` : `So far, scores cover ${amount(calc.gradedWeight)}% of the grade.`) : 'Every category has scores.'),
      h('ul', { class: 'calc-rows' }, calc.categories.map((k) => {
        const [text, off] = result(k);
        const detail = [];
        if (k.state === 'graded') detail.push(`${amount(k.earned)} of ${amount(k.possible)} points${k.graded > 1 ? ` across ${k.graded} scores` : ''}`);
        if (k.dropped) detail.push(`lowest ${k.dropped} dropped`);
        if (k.state === 'unclear') detail.push('bonus points Easel can’t place in the grade');
        if (k.note) detail.push(k.note);
        return h('li', {},
          h('span', {}, k.name, k.extra ? h('span', { class: 'badge ec' }, 'Extra credit') : null),
          h('span', { class: 'w' }, k.weight ? [h('span', { class: 'sr' }, 'weight '), unit(k.weight)] : ''),
          h('span', { class: 'r' + (off ? ' off' : '') }, h('span', { class: 'sr' }, 'score '), text),
          detail.length ? h('span', { class: 'd' }, detail.join(' · ')) : null);
      })),
      calc.addsUpTo ? h('div', { style: 'margin-bottom:8px' }, `The categories add up to ${amount(calc.addsUpTo)}%, not 100%.`) : null,
      (calc.notes || []).length ? h('div', {}, 'Also in the syllabus, and not part of this number:') : null,
      (calc.notes || []).length ? h('ul', { class: 'keylines', style: 'color:inherit' }, calc.notes.map((n) => h('li', {}, n))) : null,
      h('div', { class: 'fine' }, 'AI read the breakdown from the syllabus and matched it to your gradebook. The arithmetic is Easel’s. Check it against the syllabus before relying on it.',
        calc.state !== 'stale' ? '' : calcWaiting(c) ? ' The syllabus or gradebook has changed since this was calculated. Easel is calculating it again.' : ' The syllabus or gradebook has changed since this was calculated, so it may be out of date.')];
  }
  return { tiles: h('div', { class: 'grades' }, canvas, mine), verdict, working };
}

// ----- What it takes: the scores needed on what is still ungraded to finish at a chosen grade. -----
const targets = new Map(); // class id -> the percentage you are aiming for
// Read again before one is changed and when another tab of Easel changed one, like the hidden classes.
function readTargets() {
  const kept = store.get('cm.targets', Object.fromEntries(targets)) || {};
  targets.clear();
  for (const [k, v] of Object.entries(kept)) targets.set(k, v);
}
readTargets();
// curve[n] is the final grade if everything left comes in at n percent. The score asked for has to be enough: this one, and any higher.
function needFor(curve, target, tenths = {}) {
  const reached = (v) => Math.round(v * 100) / 100 >= target; // as the grade itself is rounded
  const n = curve.findLastIndex((v) => !reached(v)) + 1;
  if (n === 0) return { secured: true };
  if (n > 100) return { out: true };
  // The tenths in between: worked out where a drop rule or a limit sets in there (outlook() in lib/grades.js), and read off
  // everywhere else, because the grade then grows evenly.
  const at = (t) => (tenths[n] ? tenths[n][t - 1] : curve[n - 1] + ((curve[n] - curve[n - 1]) * t) / 10);
  const short = [9, 8, 7, 6, 5, 4, 3, 2, 1].find((t) => !reached(at(t))) || 0; // the last one that is not enough
  return { need: ((n - 1) * 10 + short + 1) / 10 };
}
// Which class has its list of grades open, and a target being typed: kept here so both survive the page drawing itself again.
let pickOpen = null;
const otherDraft = new Map();
const otherWrong = new Map(); // class id -> why what was typed cannot be a target
function needBlock(c, course) {
  const calc = calcOf(c);
  const ahead = calc.outlook;
  if (calc.percent == null || !ahead || !ahead.curve || !ahead.curve.length) return null;
  const { curve, tenths } = ahead;
  const id = String(c.id);
  // The syllabus's own letter cutoffs when it gives them; otherwise plain percentages, not invented letters.
  const scale = (calc.scale || []).length ? calc.scale.map((x) => ({ label: x.letter, percent: x.min })) : [90, 80, 70].map((x) => ({ label: `${x}%`, percent: x, plain: true }));
  // From the top down to the first grade that is already safe; grades above what full marks can reach are left to one line.
  let rows = [];
  for (const t of scale) {
    const r = { ...t, ...needFor(curve, t.percent, tenths) };
    rows.push(r);
    if (r.secured) break;
  }
  const firstOpen = rows.findIndex((r) => !r.out);
  if (firstOpen > 1) rows = rows.slice(firstOpen - 1);
  rows = rows.slice(0, 6);

  const saved = Number(targets.get(id));
  const fallback = (rows.find((r) => r.need != null) || rows[0]).percent;
  const aim = Number.isFinite(saved) && saved > 0 ? saved : fallback;
  const picked = rows.find((r) => r.percent === aim);
  const result = needFor(curve, aim, tenths);
  const label = picked && !picked.plain ? `${picked.label} (${pct(aim)})` : pct(aim);
  const open = pickOpen === id;
  const toPick = () => { const b = document.querySelector(`.pick[data-class="${id}"]`); if (b) b.focus(); };
  const choose = (value) => {
    readTargets();
    if (value == null) targets.delete(id); else targets.set(id, value);
    store.set('cm.targets', Object.fromEntries(targets));
    otherDraft.delete(id);
    otherWrong.delete(id);
    pickOpen = null;
    render();
    toPick();
    const pickNow = document.querySelector(`.pick[data-class="${id}"]`);
    if (pickNow) announce(pickNow.closest('.answer').textContent); // the sentence that answers the choice
  };
  // The grade aimed for sits in the sentence as a button; pressing it opens the grades to pick from.
  const pick = h('button', { class: 'pick', type: 'button', 'data-class': id, 'aria-expanded': String(open), 'aria-controls': open ? 'targets-' + id : null,
    'aria-label': `Grade to aim for in ${c.code}: ${label}`, onclick: () => { pickOpen = open ? null : id; render(); toPick(); } }, label, icon('chevron'));
  // Any other percentage. What is typed is kept while the page redraws, and taken when the field is left or Return is pressed.
  // What cannot be a target is said under the field, and stays in the field to be put right.
  const wrong = h('div', { class: 'form-error', id: 'targets-wrong-' + id, role: 'alert', hidden: !otherWrong.has(id), style: 'margin:2px 10px 4px' }, otherWrong.get(id) || '');
  const take = (field) => {
    if (!field.isConnected || !otherDraft.has(id)) return;
    const text = otherDraft.get(id).trim().replace(/\s*%$/, '');
    if (text === '') { otherDraft.delete(id); otherWrong.delete(id); wrong.hidden = true; if (!picked) choose(null); return; }
    const v = /^\d{1,3}(?:[.,]\d{1,2})?$/.test(text) ? Number(text.replace(',', '.')) : NaN;
    if (v > 0 && v <= 110) return choose(v);
    otherWrong.set(id, 'Enter a percentage from 1 to 110, like 85.');
    wrong.textContent = otherWrong.get(id);
    wrong.hidden = false;
    field.setAttribute('aria-invalid', 'true');
  };
  const other = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '85', 'aria-label': `Other target for ${c.code}, in percent`,
    'aria-invalid': otherWrong.has(id) ? 'true' : null, 'aria-describedby': 'targets-wrong-' + id,
    oninput: (e) => otherDraft.set(id, e.target.value),
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); take(e.target); } },
    onblur: (e) => take(e.target) });
  other.value = otherDraft.has(id) ? otherDraft.get(id) : picked ? '' : String(aim);
  const shut = (e) => {
    if (e.key !== 'Escape' || pickOpen !== id) return;
    e.stopPropagation(); // the list closes, not whatever else Escape would close
    pickOpen = null; otherDraft.delete(id); otherWrong.delete(id); render(); toPick();
  };
  const menu = open ? h('ul', { class: 'targets', id: 'targets-' + id },
    rows.map((r) => h('li', {}, h('button', { class: 'target' + (r.out ? ' out' : ''), type: 'button', 'aria-pressed': String(r.percent === aim), onclick: () => choose(r.percent) },
      h('span', { class: 'l' }, r.label), h('span', { class: 'c' }, r.plain ? '' : pct(r.percent)),
      r.secured ? h('span', { class: 'r ok' }, 'already secured') : r.out ? h('span', { class: 'r off' }, 'out of reach') : h('span', { class: 'r' }, `${amount(r.need)}% average`)))),
    h('li', {}, h('label', { class: 'other' }, 'Other', other, '%'), wrong)) : null;

  const itemOf = new Map(data.items.map((i) => [String(i.id), i]));
  const left = ahead.remaining.map((r) => ({ ...r, item: itemOf.get(String(r.id)) }))
    .sort((a, b) => String((a.item && a.item.due) || '9').localeCompare(String((b.item && b.item.due) || '9')) || a.name.localeCompare(b.name));
  const points = (p) => result.need != null ? `${amount(Math.ceil(p * result.need) / 100)} of ${amount(p)}` : result.secured ? 'any score' : `more than ${amount(p)}`;
  const count = left.length + ahead.unposted.length;
  const now = Date.now();
  // What the number stands on. Most of a semester is not in Canvas yet, and work that closed without being handed in is a
  // zero nobody has entered.
  const named = (names) => listed(names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names);
  const closed = (ahead.closed || []).map((r) => r.name);
  const basis = `${closed.length ? `Counts ${named(closed)} as zero: ${closed.length === 1 ? 'it has' : 'they have'} closed. ` : ''}Counts only what Canvas lists so far${
    ahead.unposted.length ? `, plus ${named(ahead.unposted.map((k) => k.name))}` : ''}.`;
  // Listed although it has a column: one worth no points, or only extra credit.
  const begun = new Set((calc.categories || []).filter((k) => k.count > 0).map((k) => k.name));
  // Escape closes the list from the button that opened it as well as from inside it.
  const node = h('div', { class: 'need', onkeydown: shut },
    h('p', { class: 'answer' },
      result.secured ? ['For ', pick, ' you’re already there. Zeros on everything left would still leave you at ', h('b', {}, pct(curve[0])), '.']
        : result.out ? [pick, ' is out of reach. A perfect score on everything left gets you to ', h('b', {}, pct(curve[100])), '.']
        : count === 1
          // One thing left: say which, and in its own points.
          ? (left.length
            ? ['For ', pick, ' you need ', h('b', {}, `${points(left[0].points)} points`), ` (${amount(result.need)}%) on `, h('b', {}, left[0].name), '.']
            : ['For ', pick, ' you need ', h('b', {}, `${amount(result.need)}%`), ' on ', h('b', {}, ahead.unposted[0].name), '.'])
          : ['For ', pick, ' you need to average ', h('b', {}, `${amount(result.need)}%`), ' on everything left.']),
    menu,
    h('p', { class: 'fine', style: 'margin-top:4px' }, basis),
    count ? h('details', { class: 'calc', 'data-key': 'need-' + c.id, ontoggle: (e) => store.set('cm.need.' + c.id, e.target.open), open: store.get('cm.need.' + c.id, false) },
      h('summary', {}, icon('chevron', 'chev'), 'Score needed on each'),
      h('ul', { class: 'calc-rows need-rows' },
        left.slice(0, 40).map((r) => {
          const i = r.item;
          const when = !i ? null : i.status === 'submitted' ? 'submitted, not graded yet' : i.due ? `due ${fmtShortTime.format(new Date(i.due))}${Date.parse(i.due) < now ? ' · has passed' : ''}` : 'no date';
          const cells = [h('span', {}, r.name), h('span', { class: 'r' }, h('span', { class: 'sr' }, 'needed: '), points(r.points)), h('span', { class: 'd' }, [r.category, when].filter(Boolean).join(' · '))];
          return h('li', { 'data-item': i ? i.id : null }, i ? h('button', { class: 'row-btn', type: 'button', 'aria-haspopup': 'dialog', onclick: () => openAssignment(i, course) }, cells) : cells);
        }),
        ahead.unposted.map((k) => h('li', {}, h('span', {}, k.name), h('span', { class: 'r' }, h('span', { class: 'sr' }, 'needed: '), result.need != null ? `${amount(result.need)}%` : result.secured ? 'any score' : 'more than 100%'),
          h('span', { class: 'd' }, `${calc.basis === 'points' ? pts(k.weight) : `${amount(k.weight)}%`} of the grade · ${begun.has(k.name) ? 'not graded yet' : 'nothing posted yet'}`))))) : null);
  return { node, fine: `Assumes the same score on everything left and no extra credit. From here, your grade can end anywhere from ${pct(curve[0])} to ${pct(curve[100])}.` };
}

function viewClasses(m) {
  const classes = m.classes.filter((c) => m.classIds.has(c.id));
  const out = [h('h1', { class: 'page-title' }, 'Classes'),
    h('p', { class: 'page-sub' }, 'The grade in Canvas, beside the one Easel calculates from your scores and the syllabus.')];
  if (!classes.length) {
    out.push(emptyState('No classes right now', 'Classes appear here when Canvas lists something graded in them.', true), pageFooter());
    return out;
  }
  out.push(h('div', { class: 'cards' }, classes.map((c) => {
    const course = m.courseById.get(c.id);
    const groups = c.groups || [];
    const sy = c.syllabus;
    const grade = gradeBlock(c);
    const need = needBlock(c, course);
    // Behind one click: how Canvas weights the class, how Easel got its own number, and what the target sentence assumes.
    const built = [
      groups.length ? h('div', { class: 'cap' }, 'Categories in Canvas') : null,
      groups.length ? h('ul', { class: 'weights' }, groups.map((g) => h('li', { class: g.weight > 0 && g.count === 0 ? 'gap' : '' },
        h('span', {}, g.name, g.dropLowest ? ` (lowest ${g.dropLowest} dropped)` : '', g.weight > 0 && g.count === 0 ? ' · nothing posted' : ''),
        h('span', { class: 'w' }, g.weight != null ? `${g.weight}%` : g.count ? plural(g.count, 'item') : 'No items')))) : null,
      !c.weighted && groups.length ? h('div', {}, 'Canvas shows no category weights for this class. Check the syllabus.') : null,
      grade.working,
      need ? h('div', { class: 'fine' }, need.fine) : null,
    ].flat().filter(Boolean);
    // Work Canvas counts as done: graded, submitted or excused, newest first. Each opens its sheet, where a
    // different score can be tried. To Do no longer lists most of it, so this is the way back to it.
    const finished = data.items.filter((i) => i.courseId === c.id && canvasDone(i) && i.kind !== 'ungraded')
      .sort((a, b) => String(b.due || '').localeCompare(String(a.due || '')) || a.name.localeCompare(b.name));
    return h('div', { class: 'card', 'data-key': 'class-' + c.id },
      h('div', { style: 'min-width:0' },
        h('h2', { class: 'code' }, h('span', { class: 'cdot', style: `--c:${course.color}` }), c.code, c.isNew && h('span', { class: 'badge new', style: 'margin:0' }, 'New')),
        h('div', { class: 'name' }, c.name)),
      grade.tiles, grade.verdict,
      need ? need.node : null,
      built.length ? h('details', { class: 'calc', 'data-key': 'built-' + c.id, ontoggle: (e) => store.set('cm.built.' + c.id, e.target.open), open: store.get('cm.built.' + c.id, false) },
        h('summary', {}, icon('chevron', 'chev'), 'How this grade is built'), h('div', { class: 'inner' }, built)) : null,
      finished.length ? h('details', { class: 'calc finished', 'data-key': 'finished-' + c.id, ontoggle: (e) => store.set('cm.finished.' + c.id, e.target.open), open: store.get('cm.finished.' + c.id, false) },
        h('summary', {}, icon('chevron', 'chev'), `Done in Canvas (${finished.length})`),
        h('div', { class: 'inner' },
          h('p', { class: 'hint' }, 'Graded, submitted, or excused. Click one to see it or to try another score.'),
          h('div', { class: 'list' }, finished.map((i) => row(i, course, Date.now(), { withDate: true, scores: true, inCard: true }))))) : null,
      sy && sy.highlights.length ? h('details', { class: 'calc', 'data-key': 'syl-' + c.id, ontoggle: (e) => store.set('cm.syl.' + c.id, e.target.open), open: store.get('cm.syl.' + c.id, false) },
        h('summary', {}, icon('chevron', 'chev'), `Dates and grading in the syllabus (${sy.highlights.length})`),
        h('ul', { class: 'keylines' }, sy.highlights.map((line) => h('li', {}, line)))) : null,
      classNotes(c),
      h('div', { class: 'links' },
        h('a', { class: 'btn small', href: `${c.url}/grades`, target: '_blank', rel: 'noopener' }, 'Grades in Canvas'),
        // Easel's saved copy when it has any text; otherwise the page in Canvas, named as that.
        sy && sy.chars > 0 ? syllabusLink(c, 'Syllabus', 'btn small') : h('a', { class: 'btn small', href: `${c.url}/assignments/syllabus`, target: '_blank', rel: 'noopener' }, 'Syllabus in Canvas')));
  })));
  out.push(pageFooter());
  return out;
}

// The log of what Easel did, read for what it means to the student: a changed syllabus, a new class,
// something that could not be read. Anything else is only in the reading log.
function whatChanged(a, m) {
  const c = a.courseId != null ? m.courseById.get(a.courseId) : null;
  const text = a.message || '';
  let got;
  if (a.type === 'syllabus-changed' && c) return [h('b', {}, `The ${c.code} syllabus changed.`), ...(c.syllabus ? [' ', syllabusLink(c, 'Open the new version', 'linkish')] : [])];
  if (a.type === 'class-added' && c) return /^New class/.test(text) ? [h('b', {}, `New class: ${c.code}`), ` (${c.name})`] : [`${c.code} is back in your classes.`];
  if (a.type === 'class-removed' && (got = /^(.+?) is no longer/.exec(text))) return [`${got[1]} is no longer one of your classes.`];
  if (a.type === 'sent-back') return [h('b', {}, text)];
  if (a.type === 'syllabus-problem' && (got = /couldn’t read “(.+)”/.exec(text))) {
    // The log says "name: why" inside the quotation marks: the name stays in them, the reason follows.
    const { file, why } = fileProblem(got[1]);
    return [withReason(`Couldn’t read “${file}”${c ? ` in ${c.code}` : ''}`, why)];
  }
  if ((got = /(\d+) couldn’t be read/.exec(text)) && c) return [`${plural(Number(got[1]), 'file')} in ${c.code} couldn’t be read.`];
  return null;
}

// The announcements the Updates tab lists under the filter it is on: the ones that mention a date, or all of them.
const ANN_FIRST = 60; // of "All", until the rest is asked for
let annEvery = false;
function annListed(m) {
  const list = (showAllAnnouncements ? data.announcements || [] : m.flagged).filter(m.shown);
  return list.slice(0, showAllAnnouncements ? (annEvery ? list.length : ANN_FIRST) : 12);
}

function viewUpdates(m) {
  const { classOf, shown } = m;
  const out = [h('h1', { class: 'page-title' }, 'Updates'),
    h('p', { class: 'page-sub' }, 'Announcements from your classes, and what changed in Canvas.'),
    h('div', { class: 'filters' }, h('div', { class: 'chips', role: 'group', 'aria-label': 'Classes shown' }, courseChips(m)))];

  const anns = annListed(m);
  const annTotal = (data.announcements || []).filter(shown).length;
  const pick = (all) => () => { showAllAnnouncements = all; annEvery = false; store.set('cm.allAnnouncements', all); render(); };
  const toggle = h('div', { class: 'seg end', role: 'group', 'aria-label': 'Which announcements to show', style: `--n:2;--i:${showAllAnnouncements ? 1 : 0}` },
    h('span', { class: 'seg-thumb', 'aria-hidden': 'true' }),
    h('button', { type: 'button', 'aria-pressed': String(!showAllAnnouncements), onclick: pick(false) }, 'With dates'),
    h('button', { type: 'button', 'aria-pressed': String(showAllAnnouncements), onclick: pick(true) }, `All ${annTotal}`));
  out.push(h('section', {},
    // The switch sits beside the heading, not in it: a heading is read out with everything inside it.
    h('div', { class: 'head' }, h('h2', {}, 'Announcements', h('span', { class: 'count' }, showAllAnnouncements ? 'from the last 3 weeks' : 'that mention a date')), annTotal ? toggle : null),
    anns.length
      ? h('div', { class: 'list' }, anns.map((a) => {
          const course = classOf(a.courseId);
          const summary = annSummaryOf(a);
          let body;
          if (summary) body = h('div', { class: 'note ai' }, icon('sparkle'), h('span', {}, h('span', { class: 'sr' }, 'AI summary: '), summary));
          else if (annWaiting(a)) body = h('div', { class: 'note' }, h('span', { class: 'sr' }, 'Writing a summary…'), h('div', { class: 'sk-line', style: 'width:88%' }), h('div', { class: 'sk-line', style: 'width:56%' }));
          else {
            // No summary to show: quote the lines that mention a date, as before.
            const quoted = (a.mentions || []).filter((t) => t !== a.title);
            body = quoted.length ? quoted.map((t) => h('div', { class: 'note' }, `“${t}”`)) : a.snippet ? h('div', { class: 'note' }, a.snippet) : null;
          }
          return h('div', { class: 'row' },
            h('span', { class: 'lead' }, h('span', { class: 'cdot', style: `--c:${course.color}` })),
            h('a', { class: 'link', href: a.url, target: '_blank', rel: 'noopener', title: 'Read the full announcement in Canvas' },
              h('div', { class: 'main' },
                h('div', { class: 'title' }, a.title),
                metaLine('div', course.code, a.postedAt ? [ago(a.postedAt)] : []),
                body),
              icon('out', 'chev')));
        }))
      // What Easel looks for is a list of words: a deadline said in others is still under All.
      : annTotal ? emptyState('No deadlines found in the last 10\u00a0days', 'Easel looks for a date beside words such as “due” and “exam”.', true,
        h('button', { class: 'btn tint', type: 'button', onclick: pick(true) }, annTotal === 1 ? 'Show the announcement' : `Show all ${annTotal}`))
      : emptyState('No announcements', 'None from the classes shown in the last 3 weeks.', true),
    showAllAnnouncements && anns.length < annTotal ? h('p', { class: 'hint' }, `Showing the newest ${anns.length} of ${annTotal}. `,
      h('button', { class: 'linkish', type: 'button', onclick: () => { annEvery = true; render(); } }, `Show all ${annTotal}`)) : null,
    anns.some(annSummaryOf) ? h('div', { class: 'ai-note' }, icon('sparkle'), 'Summaries are written by AI from each announcement and may contain mistakes. Click an announcement to read it in Canvas.') : null,
    // Why the last summaries asked for did not come, or were not kept: said once, under the list, as the sheet says it.
    annError && data.chatReady ? h('div', { class: 'ai-note' }, icon('info'), h('span', {}, annError.text, annError.retry ? ' ' : null,
      annError.retry ? h('button', { class: 'linkish', type: 'button', onclick: () => { annError = null; annTried.clear(); render(); } }, 'Try again') : null)) : null));
  wantAnnSummaries(anns);

  const log = (data.activity || []).filter((a) => a.courseId == null || shown({ courseId: a.courseId }));
  if (log.length) {
    const changes = log.map((a) => ({ a, say: whatChanged(a, m) })).filter((x) => x.say).slice(0, 12);
    out.push(h('section', {},
      h('h2', {}, 'What changed'),
      changes.length
        ? h('div', { class: 'list' }, changes.map(({ a, say }) => h('div', { class: 'logrow' }, h('span', { class: 'at' }, fmtShort.format(new Date(a.at))), h('span', {}, say))))
        : h('p', { class: 'hint' }, 'No class was added or removed, and no syllabus changed.'),
      h('details', { class: 'more', ontoggle: (e) => store.set('cm.logOpen', e.target.open), open: store.get('cm.logOpen', false) },
        h('summary', {}, icon('chevron', 'chev'), `Easel activity (${log.length})`),
        h('div', { class: 'list' }, log.map((a) => h('div', { class: 'logrow' },
          h('span', { class: 'at' }, fmtShortTime.format(new Date(a.at))), h('span', {}, a.message)))))));
  }
  out.push(pageFooter());
  return out;
}

// ----- Announcement summaries: asked for a few at a time when the Updates tab shows them, then kept by the monitor. -----
const annSummaries = new Map(); // id -> summary written since this page loaded (the next data refresh carries them too)
const annTried = new Set(); // ids already asked for, so a failure is not asked again and again
let annBusy = false;
let annOff = false; // summaries cannot be written right now
let annError = null; // { text, retry }: why the last ones asked for were not written, or not kept
// What was so when they could not be, or null: { data }, `unasked` (AI was never asked), `said` (the page says why),
// `last` (the latest question is the one that failed), `down` (AI was seen to be away since).
let annFailed = null;
let annLook = null; // when Canvas had been looked at, for the latest question that was answered or failed
const annSummaryOf = (a) => a.summary || annSummaries.get(String(a.id)) || null;
const annWaiting = (a) => !annSummaryOf(a) && Boolean(data.chatReady) && !annOff && !annTried.has(String(a.id));
// After a failure they are asked for again once something is different: AI was away and is back, Canvas has been looked at
// again (Refresh), or the student pressed Try again. Where AI was never asked, a new look at what is kept is enough, since
// that costs nothing. Without a failure, AI may have left some of them out: those too are asked for after the next look at
// Canvas. Called whenever the page is drawn, whichever tab is shown.
function annAgain() {
  if (!data.chatReady) { if (annFailed) annFailed.down = true; return; }
  const looked = annTried.size > 0 && data.checkedAt !== annLook;
  if (!(looked || (annFailed && (annFailed.down || (annFailed.unasked && data !== annFailed.data) || (annFailed.said && !annError))))) return;
  if (annFailed) annError = null;
  annFailed = null;
  annOff = false;
  annTried.clear();
}
async function wantAnnSummaries(list) {
  if (annBusy) return;
  // Each question to AI holds one class only, so it is filled from the class of the first one waiting.
  const waiting = list.filter(annWaiting);
  const ids = waiting.filter((a) => a.courseId === waiting[0].courseId).slice(0, 8).map((a) => String(a.id));
  if (!ids.length) return;
  annBusy = true;
  const now = { data, last: true };
  const look = data.checkedAt;
  try {
    const res = await easelFetch('/api/summaries/announcements', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
    const body = await res.json();
    for (const [id, text] of Object.entries(body.summaries || {})) annSummaries.set(id, text);
    // Written but not kept: the reason alone. Nothing written: worth another try.
    const wrote = Object.keys(body.summaries || {}).length > 0;
    const failed = body.error && !body.unavailable && !wrote;
    if (body.error && !body.unavailable) annError = { text: wrote ? body.error : withReason('Couldn’t write summaries', body.error), retry: !wrote && res.ok };
    // Why others before these did not come stays, as long as they are missing.
    else if (!annFailed || !annFailed.said) annError = null;
    if (!res.ok || body.unavailable) {
      annOff = true;
      annFailed = { ...now, unasked: Boolean(body.unavailable) };
    } else if (failed) {
      // One odd announcement may be the reason. Twice in a row, the AI is, and the rest is not tried on it as well.
      annOff = Boolean(annFailed && annFailed.last);
      annFailed = { ...now, said: true };
    } else if (annFailed) annFailed.last = false;
  } catch {
    annOff = true;
    annFailed = now;
  } finally {
    for (const id of ids) annTried.add(id);
    annLook = look;
    annBusy = false;
    if (view === 'updates') render(true); // shows what arrived and asks for the next few
  }
}

// On the class card: only what could not be read, or is still being read. The rest of Easel's own reading is in the reading log under Updates.
function classNotes(c) {
  const sy = c.syllabus, mat = c.materials;
  const lines = [];
  // Short, not missing: said in a way that holds whether or not the short text says how the grade is built,
  // and not at all once a grade has been worked out from it. No text at all is told once, where the grade would be.
  if (sy && sy.chars > 0 && sy.chars < 400) {
    if (calcOf(c).percent == null) lines.push(h('div', { class: 'warn' }, 'The syllabus in Canvas is short. The full one may be handed out somewhere else.'));
  } else if (sy && !sy.chars && calcOf(c).state !== 'no-syllabus') lines.push(h('div', { class: 'warn' }, 'Canvas has no syllabus text for this class. It may be handed out somewhere else.'));
  for (const p of (sy && sy.problems) || []) {
    const { file, why } = fileProblem(p);
    lines.push(h('div', { class: 'warn' }, withReason(`Couldn’t read “${file}”`, why)));
  }
  if (mat && mat.pending) lines.push(h('div', {}, `Still reading ${plural(mat.pending, 'file')} from this class’s modules.`));
  return lines.length ? h('div', { class: 'syl' }, lines) : null;
}

// The copy of a syllabus that Easel saved has a page of its own.
function syllabusLink(c, label, cls) {
  return h('a', { class: cls, href: `syllabus.html?id=${c.id}` }, label);
}

// Settings is a page of its own; every mention of turning AI on leads to its AI part.
const aiLink = (label) => h('a', { href: 'settings.html#ai' }, label);
const aiButton = (label) => h('a', { class: 'btn primary', href: 'settings.html#ai' }, label);

// How old a read may get, what the page says about new work and AI, and where its footer leads, in one place.
const STALE_AFTER = () => STALE_MS;
const NEW_WORK_NOTE = 'New work appears when you open Easel or click Refresh.';
// Easel's page in the Chrome Web Store, by its item id: the address holds whatever the listing is called.
// The one thing Easel asks for, and only as a link: at the foot of each tab and when nothing is due.
const STORE_PAGE = 'https://chromewebstore.google.com/detail/ifibpaanljflbcnfpdohkpmcmoaofpek';
const RATE_LINK = (cls) => h('a', { class: cls, href: `${STORE_PAGE}/reviews`, target: '_blank', rel: 'noopener' }, 'Rate Easel');
const FOOTER_LINKS = (dot) => [h('a', { href: 'settings.html' }, 'Settings'), dot(), h('a', { href: 'privacy.html' }, 'Privacy'), dot(), RATE_LINK()];
const CHAT_OFF_NOTE = 'It answers questions about your classes using your own Claude or ChatGPT account.';
// Under the question field for as long as Ask Easel can answer: what AI wrote can be wrong, and where to check it.
const CHAT_CHECK_NOTE = 'Answers may contain mistakes. Check anything important in Canvas.';
// No word from Canvas for a while: this page reads Canvas itself, so Refresh is always there.
const BANNER_STALE = (since) => ['stale', 'warn', ['Last updated ', since(), '.'], [['Refresh', readAgain]]];

// ----- Add something Canvas doesn't list. Built once so what you typed survives the periodic re-render. -----
let addSheet = null;
// The years a deadline can be in. A typing slip (202609, or 2062) is nearly always outside them.
const addYears = () => [new Date().getFullYear() - 1, new Date().getFullYear() + 5];
// What the form holds: { item }, ready to be kept, or { field, say }, what has to be put right first and where.
function readAddForm({ name, course, kind, when }) {
  if (!name.value.trim()) return { field: name, say: 'Enter a name for the item.' };
  // A date without its time, or a day that doesn't exist, reads as no value: only this tells it from an empty field.
  if (when.validity && when.validity.badInput) return { field: when, say: 'Enter a date and a time, or clear the field.' };
  // "26" typed for the year is kept by the field as the year 26: 2026 is meant.
  const due = when.value ? new Date(when.value.replace(/^00(?=\d\d-)/, '20')) : null;
  const [first, last] = addYears();
  if (due && !(due.getFullYear() >= first && due.getFullYear() <= last)) return { field: when, say: `Enter a year from ${first} to ${last}.` };
  return { item: { name: name.value.trim(), courseId: (addCourses.find((c) => String(c.id) === course.value) || {}).id, kind: kind.value, due: due ? due.toISOString() : null } };
}
// The form as it is before anything is entered, or with the name a button suggests. The class is left as it is.
function resetAddForm(sheet, suggested = '') {
  sheet.name.value = suggested;
  sheet.when.value = '';
  sheet.kind.value = 'graded';
  sheet.suggested = suggested;
}
function buildAddSheet() {
  const name = h('input', { id: 'add-name', name: 'name', placeholder: 'Final exam', required: true, maxlength: '200', autocomplete: 'off', oninput: () => quiet() });
  const course = h('select', { id: 'add-course', name: 'course' });
  const kind = h('select', { id: 'add-kind', name: 'kind' }, h('option', { value: 'graded' }, 'Graded'), h('option', { value: 'extra' }, 'Extra credit'));
  // With a last year of four digits the field goes on to the hour after the fourth. What is typed is checked in readAddForm.
  const [first, last] = addYears();
  const when = h('input', { id: 'add-when', name: 'when', type: 'datetime-local', min: `${first}-01-01T00:00`, max: `${last}-12-31T23:59`, 'aria-describedby': 'add-when-help', oninput: () => quiet() });
  const error = h('div', { class: 'form-error', id: 'add-error', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn primary', type: 'submit' }, 'Add');
  const dialog = h('dialog', { class: 'sheet narrow', tabindex: '-1', 'aria-labelledby': 'add-title' });
  // What is wrong, in words that can be seen and are read out, and on the field they are about until it is changed.
  const wrong = (say, field) => {
    error.textContent = say;
    error.hidden = false;
    if (!field) return;
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', field === when ? 'add-error add-when-help' : 'add-error');
    field.focus();
  };
  const quiet = () => {
    error.textContent = '';
    error.hidden = true;
    for (const field of [name, when]) field.removeAttribute('aria-invalid');
    name.removeAttribute('aria-describedby');
    when.setAttribute('aria-describedby', 'add-when-help');
  };
  const form = h('form', { class: 'form', novalidate: '', onsubmit: async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    quiet();
    const { item, field, say } = readAddForm(addSheet);
    if (!item) return wrong(say, field);
    const had = new Set(data.items.map((x) => x.id));
    submit.disabled = true; submit.textContent = 'Adding…';
    let ok = false;
    try {
      ok = await post('/api/custom', item);
    } finally {
      submit.disabled = false; submit.textContent = 'Add';
    }
    if (!ok) {
      wrong(withReason('Couldn’t add that', markError));
      markError = null; // shown here, next to the form, instead of behind the sheet
      render();
      landOn(submit);
      return;
    }
    resetAddForm(addSheet);
    dialog.close();
    // The new row is most often further down, on another tab, or under a chip that is off: the way to it is on the message.
    const added = data.items.find((x) => x.custom && !had.has(x.id));
    const off = hiddenCourses.has(item.courseId) && data.courses.find((c) => c.id === item.courseId);
    toast(off ? `${fullStop(`Added: ${item.name}`)} ${off.code} is hidden on To Do.` : `Added: ${item.name}`, added ? 'Show' : null, () => showItem(added));
  } },
    h('div', { class: 'field' }, h('label', { for: 'add-name' }, 'Name'), name),
    h('div', { class: 'two' },
      h('div', { class: 'field' }, h('label', { for: 'add-course' }, 'Class'), course),
      h('div', { class: 'field' }, h('label', { for: 'add-kind' }, 'Type'), kind)),
    h('div', { class: 'field' }, h('label', { for: 'add-when' }, 'Due'), when,
      h('div', { class: 'help', id: 'add-when-help' }, 'Leave empty if there’s no date yet.')),
    error,
    h('div', { class: 'form-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Cancel'), submit));
  dialog.append(
    h('div', { class: 'sheet-head' },
      h('div', { class: 'spacer' }, h('h2', { id: 'add-title' }, 'Add item'),
        h('p', { class: 'hint' }, 'Add an exam or deadline Canvas doesn’t list.'))),
    h('div', { class: 'sheet-body' }, form));
  // Chrome gives the keyboard back to the button that opened the sheet. When the page has drawn itself again meanwhile,
  // that is the same button as it is now, or the one in the bar.
  dialog.addEventListener('close', () => {
    const again = stopsOf(document.getElementById('app')).find((s) => s.key === addSheet.from);
    landOn(again && again.el, document.getElementById('add'));
  });
  document.body.append(dialog);
  return { dialog, name, course, kind, when, quiet, suggested: '', from: null };
}
function openAdd(prefill = {}) {
  addSheet ||= buildAddSheet();
  const { dialog, name, course, quiet } = addSheet;
  const from = document.activeElement;
  addSheet.from = from && document.getElementById('app').contains(from) ? controlKey(from) : null;
  // What was typed and not added is still there the next time, for the same thing. Opened for another one, the form
  // starts over: a date or a type left from the last would be one click from a wrong deadline.
  const other = prefill.name ? prefill.name !== addSheet.suggested || (prefill.courseId != null && String(prefill.courseId) !== course.value)
    : Boolean(addSheet.suggested) && name.value === addSheet.suggested;
  if (other) resetAddForm(addSheet, prefill.name);
  const keep = prefill.courseId != null ? String(prefill.courseId) : other ? '' : course.value;
  course.replaceChildren(...addCourses.map((c) => h('option', { value: String(c.id) }, c.code)));
  course.value = keep || (addCourses.length ? String(addCourses[0].id) : '');
  quiet();
  if (!dialog.open) dialog.showModal();
  name.focus();
  name.select();
}
// The way to an item's row on To Do, whatever keeps it out of sight: another tab, its class switched off, a number
// clicked above the list, or a closed part of the page.
function showItem(item) {
  readHidden();
  if (hiddenCourses.delete(item.courseId)) store.set('cm.hiddenCourses', [...hiddenCourses]);
  statFilter = null;
  if (view === 'todo') render(); else setView('todo');
  const link = rowLink(item.id);
  const part = link && link.closest('details');
  if (part) part.open = true;
  if (!link) return landOn(document.getElementById('tab-todo'));
  link.focus({ preventScroll: true });
  link.scrollIntoView({ block: 'center' });
}

// ----- First run: which Canvas? -----
// Nothing is known until the student says where their Canvas is. The address is checked
// for shape, Chrome is asked for permission to read that one site when it is not at
// instructure.com, and the site is asked whether it answers like Canvas, before it is kept.
let setupBusy = false;
const CANVAS_EXAMPLE = 'https://school.instructure.com';
async function connectCanvas(input, say) {
  // A link that starts with http:// is read as https://, the only way Chrome lets Easel read Canvas.
  const typed = String(input || '').trim().replace(/^http:\/\//i, 'https://');
  if (!typed) return say(`Paste the link to your Canvas, like ${CANVAS_EXAMPLE}.`);
  // An email would otherwise pass as an address ("name@school.edu" reads as the site school.edu).
  if (typed.includes('@')) return say(`That’s an email address. Paste the link to your Canvas instead, like ${CANVAS_EXAMPLE}.`);
  const canvas = /\s/.test(typed) ? null : canvasFromInput(typed);
  if (!canvas) return say(`That doesn’t look like a link. Paste the link to your Canvas, like ${CANVAS_EXAMPLE}.`);
  const origins = [canvas + '/*'];
  const host = new URL(canvas).host;
  const unreachable = `Couldn’t reach ${host}. Check the link and your internet connection, then try again.`;
  let allowed = await chrome.permissions.contains({ origins }).catch(() => false);
  if (!allowed) {
    say(`Checking ${host}…`, true);
    if ((await somethingAt(canvas)) === false) return say(unreachable);
    // Chrome only asks in answer to a click, which this still is.
    allowed = await chrome.permissions.request({ origins }).catch(() => false);
  }
  if (!allowed) return say(`Chrome didn’t allow Easel to read ${host}, so nothing was read. Click Connect again and choose Allow.`);
  say(`Checking ${host}…`, true);
  const isCanvas = await looksLikeCanvas(canvas);
  if (isCanvas === null) return say(unreachable);
  if (isCanvas === 'down') return say(`${host} isn’t responding right now. Try again in a few minutes.`);
  if (!isCanvas) {
    await giveBack(canvas);
    return say(`${host} doesn’t look like Canvas. If it’s your school’s sign-in page, sign in, then copy the link from the page that lists your classes.`);
  }
  const res = await easelFetch('/api/canvas', { method: 'POST', body: JSON.stringify({ canvas }) });
  if (!res.ok) return say((await res.json()).error || 'Couldn’t save the link. Try again.');
  data = await res.json();
  render();
  load(true);
}

// ----- Marking done by hand, with a way back -----
const UNDO_KEY = /Mac|iPhone|iPad/.test(navigator.platform || '') ? 'Command-Z' : 'Ctrl+Z';
const toasts = []; // the messages that are up, the newest last: { el, close, undo, keep }
// One message at a time, the newest. Only one that `keep`s stays for its own time above what is said after it: it is the
// way back to something that is gone from Easel, and a mark made a second later must not take it away.
function toast(text, actionLabel, action, { keep = false } = {}) {
  for (const old of toasts.filter((t) => !t.keep)) old.close();
  let timer = null; // this toast's own: a late event from one that was replaced can't touch it
  const me = { keep, close: () => {
    clearTimeout(timer);
    el.remove();
    if (toasts.includes(me)) toasts.splice(toasts.indexOf(me), 1);
    if (!sheet && !place.children.length) place.remove(); // no landmark with nothing in it
  } };
  const act = async () => {
    const held = el.contains(document.activeElement);
    me.close();
    if ((await action()) !== false) return;
    // It didn't work, and the banner says why: the button is offered again, for as long as before.
    const again = toast(text, actionLabel, action, { keep });
    if (held) landOn(again.querySelector('button'));
  };
  const el = h('div', { class: 'toast' }, h('span', {}, text),
    actionLabel ? h('button', { type: 'button', onclick: act }, actionLabel) : null);
  me.el = el;
  me.undo = actionLabel === 'Undo' ? act : null; // what Command-Z (Ctrl+Z) does while it is up
  // Gone after a while, but never while it is pointed at or holds the keyboard; one with a button stays longer.
  const arm = () => { clearTimeout(timer); timer = setTimeout(me.close, actionLabel ? 15000 : 6000); };
  el.addEventListener('pointerenter', () => clearTimeout(timer));
  el.addEventListener('pointerleave', arm);
  el.addEventListener('focusin', () => clearTimeout(timer));
  el.addEventListener('focusout', arm);
  // Inside the sheet when one is open: anything behind a sheet cannot be reached. It goes when the sheet closes, and so does its Undo.
  const sheet = document.querySelector('dialog[open]');
  if (sheet) sheet.addEventListener('close', me.close, { once: true });
  let place = sheet || document.querySelector('.toasts');
  // A part of the page with a name of its own: a screen reader lists it, and nothing on the page is outside such a part.
  if (!place) document.body.append(place = h('div', { class: 'toasts', role: 'region', 'aria-label': 'Messages' }));
  place.append(el);
  toasts.push(me);
  arm();
  // Only when the keyboard is what is being used: rows do not move under a mouse that marks one after another.
  if (document.activeElement?.matches(':focus-visible')) clearOfToasts();
  // Read out from the page's one status line: a status that arrives already filled is often not read at all.
  announce(me.undo ? `${fullStop(text)} To undo, press ${UNDO_KEY}.` : text);
  return el;
}
// The row that has the keyboard is kept clear of the messages at the foot of the window: scrolled up by what they cover of it.
function clearOfToasts() {
  const at = document.activeElement;
  const up = document.querySelector('.toasts');
  if (!up || !at || !document.getElementById('app').contains(at)) return;
  const [row, over] = [at, up].map((el) => el.getBoundingClientRect());
  if (row.left < over.right && row.right > over.left && row.top < over.bottom && row.bottom > over.top - 12) window.scrollBy({ top: row.bottom - over.top + 12, behavior: 'instant' });
}
document.addEventListener('keydown', (e) => {
  if (!toasts.length || String(e.key || '').toLowerCase() !== 'z' || e.shiftKey || e.altKey || !(e.metaKey || e.ctrlKey)) return;
  if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
  // The newest that is on screen, and not one that a sheet is in front of. The one before it is next.
  const sheet = document.querySelector('dialog[open]');
  const last = toasts.filter((t) => t.undo && t.el.isConnected && (!sheet || sheet.contains(t.el))).pop();
  if (!last) return;
  e.preventDefault();
  last.undo();
});
// The control that opens an item, on its row in the page.
function rowLink(id) {
  const row = [...document.getElementById('app').querySelectorAll('[data-item]')].find((r) => r.getAttribute('data-item') === String(id));
  return row ? row.querySelector('.link') : null;
}
// After Undo the row is back on the list, and the keyboard with it: it had been put on the row that took its place.
function backToRow(id) {
  if (document.querySelector('dialog[open]')) return;
  const link = rowLink(id);
  if (link) link.focus();
  landOn(document.getElementById('tab-' + view));
}
async function markDone(i, done) {
  sentAway = String(i.id);
  const ok = await setMark(i.id, done);
  if (sentAway === String(i.id)) sentAway = null;
  if (!ok) return ok;
  let text = done ? `Marked done: ${i.name}` : `Back on your list: ${i.name}`;
  // The last one due today. Counted over every class, whether its chip is on or off: the toast speaks of the day.
  if (done && i.due && i.kind !== 'event' && dayDiff(new Date(i.due), new Date()) === 0) {
    const left = todoView(data, { now: Date.now(), manualDone: new Set(data.manualDone || []) }).counts;
    if (!left.overdue && !left.dueToday) text += '. Nothing else is due today.';
  }
  toast(text, done ? 'Undo' : null, async () => {
    const back = await markDone(i, false);
    if (back) backToRow(i.id);
    return back;
  });
  return ok;
}

// ----- Removing an item you added, with the same way back -----
// The item is taken off file at once, so it is gone whatever happens to this page next. Undo adds
// it again as it was, done mark and all. An item whose class Canvas no longer lists could not be
// added again, so for that one no Undo is offered.
const removing = new Set(); // ids on their way out: a second click on the bin asks for nothing
async function removeItem(i) {
  if (removing.has(i.id)) return;
  const marked = manualDone.has(i.id);
  removing.add(i.id);
  sentAway = String(i.id);
  const gone = await post('/api/custom', { remove: i.id }, 'Couldn’t remove that item');
  if (sentAway === String(i.id)) sentAway = null;
  removing.delete(i.id);
  if (!gone) return;
  const back = data.courses.some((c) => c.id === i.courseId);
  toast(`Removed: ${i.name}`, back ? 'Undo' : null, async () => {
    const had = new Set(data.items.map((x) => x.id));
    if (!(await post('/api/custom', { name: i.name, courseId: i.courseId, kind: i.kind, due: i.due, note: i.note, url: i.url }, 'Couldn’t bring that item back'))) return false;
    const again = data.items.find((x) => x.custom && !had.has(x.id));
    if (marked && again) await setMark(again.id, true);
    if (again) backToRow(again.id);
  }, { keep: true });
}

// ----- First time here: what Easel is, then a short walk around the page -----
const SLOGAN = 'Put your Canvas where you can see it.';
function welcomePoints() {
  const point = (name, title, text) => h('div', { class: 'point' }, h('div', { class: 'orb' }, icon(name)), h('b', {}, title), h('span', {}, text));
  return h('div', { class: 'points' },
    point('check', 'What’s due', 'Graded work from every class, by day.'),
    point('chart', 'Where you stand', 'Each grade, and what it’s made of.'),
    point('lock', 'Only reads', 'Never submits or posts.'));
}

// Three steps, each pointing at something else. Ask Easel is only mentioned while it can answer.
const TOUR_STEPS = [
  { at: () => document.querySelector('#app section .list') || document.querySelector('#app .empty'), title: 'Here’s what’s due',
    text: () => 'Graded work from every class, by day. Click a row to open it, or its circle to mark it done.' },
  { at: () => document.getElementById('tabs'), fixed: true, title: 'Grades and announcements',
    text: () => 'Click Classes to see each grade and what it’s made of, or Updates for announcements that mention a date.' },
  { at: () => [document.getElementById('add'), data.chatReady ? document.getElementById('ask') : null], fixed: true, title: 'Add what isn’t listed',
    text: () => 'Add an exam or deadline Canvas doesn’t list.' + (data.chatReady ? ' Ask Easel answers questions about your classes.' : '') },
];
let wantTour = location.hash === '#tour'; // asked for by address, from the settings
const tour = { open: false, steps: [], n: 0, ui: null };
// The part of the page a step points at, in window coordinates, or null for a step that points at nothing.
function tourBox(step) {
  const got = step.at ? step.at() : null;
  const boxes = (Array.isArray(got) ? got : [got]).filter((el) => el && el.isConnected && !el.hidden && el.getClientRects().length).map((el) => el.getBoundingClientRect());
  if (!boxes.length) return null;
  return { top: Math.min(...boxes.map((b) => b.top)), left: Math.min(...boxes.map((b) => b.left)), right: Math.max(...boxes.map((b) => b.right)), bottom: Math.max(...boxes.map((b) => b.bottom)) };
}
function placeTour() {
  if (!tour.open || !tour.ui) return; // not drawn yet: the tour is still switching to the To Do tab
  const { hole, card } = tour.ui;
  const box = tourBox(tour.steps[tour.n]);
  const vw = window.innerWidth, vh = window.innerHeight;
  const cw = card.offsetWidth, ch = card.offsetHeight;
  let spot = { top: vh / 2, left: vw / 2, width: 0, height: 0 };
  let at = { top: (vh - ch) / 2, left: (vw - cw) / 2 };
  if (box) {
    const top = Math.max(8, box.top - 6), left = Math.max(8, box.left - 6);
    spot = { top, left, width: Math.min(vw - 8 - left, box.right - box.left + 12), height: Math.min(vh * 0.5, box.bottom - box.top + 12) };
    // Under what it points at when there is room, otherwise above it.
    let cardTop = spot.top + spot.height + 14;
    if (cardTop + ch > vh - 12) cardTop = spot.top - ch - 14;
    if (cardTop < 12) cardTop = vh - ch - 12;
    at = { top: cardTop, left: Math.min(Math.max(12, spot.left), vw - cw - 12) };
  }
  hole.style.cssText = `top:${spot.top}px;left:${spot.left}px;width:${spot.width}px;height:${spot.height}px`;
  card.style.top = `${at.top}px`;
  card.style.left = `${at.left}px`;
}
function showTourStep(n) {
  const { ui, steps } = tour;
  tour.n = n;
  const step = steps[n];
  const last = n === steps.length - 1;
  ui.title.textContent = step.title;
  ui.text.textContent = step.text();
  ui.count.textContent = `${n + 1} of ${steps.length}`;
  ui.back.hidden = n === 0;
  ui.skip.hidden = last; // Done is the way out of the last step
  ui.next.textContent = last ? 'Done' : 'Next';
  const box = step.fixed ? null : tourBox(step);
  if (box && (box.top < 90 || box.bottom > window.innerHeight - 240)) window.scrollTo(0, Math.max(0, window.scrollY + box.top - 150));
  placeTour();
  // Once more when the top bar has finished changing shape.
  setTimeout(placeTour, 80);
  setTimeout(placeTour, 600);
  ui.next.focus();
}
// The keys of the tour, heard wherever the keyboard is: a click on the dimmed page takes it off the card.
function tourKeys(e) {
  if (!tour.open || !tour.ui) return;
  const { ui } = tour;
  if (e.key === 'Escape') return endTour();
  if (e.key === 'ArrowRight' && tour.n < tour.steps.length - 1) return showTourStep(tour.n + 1);
  if (e.key === 'ArrowLeft' && tour.n > 0) return showTourStep(tour.n - 1);
  if (e.key !== 'Tab') return;
  // The keyboard stays with the card while it is up.
  const stops = [ui.skip, ui.back, ui.next].filter((b) => !b.hidden);
  const here = stops.indexOf(document.activeElement);
  e.preventDefault();
  stops[(here + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
}
function endTour() {
  if (!tour.open) return;
  tour.open = false;
  window.removeEventListener('scroll', placeTour);
  window.removeEventListener('resize', placeTour);
  document.removeEventListener('keydown', tourKeys);
  tour.ui.root.remove();
  tour.ui = null;
  syncBehind();
  // Back to what it was started from, when that was a control.
  const back = tour.opener && tour.opener.isConnected && tour.opener !== document.body && tour.opener.id !== 'app' ? tour.opener : document.getElementById('tab-todo');
  tour.opener = null;
  back.focus();
}
function startTour() {
  wantTour = false;
  if (tour.open || !data || data.needsSetup) return;
  tour.open = true;
  tour.opener = document.activeElement;
  // Seen from the moment it starts, so reloading the page halfway does not start it over. Asked for from Settings while
  // there are no classes, it has not shown much yet: the first tour is still to come.
  if (data.courses.length) store.set('cm.toured', true);
  if (chat.open) { // the open chat would cover what the tour points at
    chat.open = false;
    store.set('cm.chatOpen', false);
    if (chat.ui) syncChat();
  }
  if (view !== 'todo') setView('todo');
  if (location.hash === '#tour') { try { history.replaceState(null, '', '#todo'); } catch {} }
  window.scrollTo(0, 0);
  // A step whose subject is not on the page is left out.
  tour.steps = TOUR_STEPS.filter((s) => tourBox(s));
  if (!tour.steps.length) { tour.open = false; return; }
  const ui = {};
  ui.title = h('h2', { id: 'tour-title' });
  ui.text = h('p', { id: 'tour-text' });
  ui.count = h('span', { class: 'count' });
  ui.skip = h('button', { class: 'linkish', type: 'button', onclick: endTour }, 'Skip');
  ui.back = h('button', { class: 'btn', type: 'button', onclick: () => showTourStep(tour.n - 1) }, 'Back');
  ui.next = h('button', { class: 'btn primary', type: 'button', onclick: () => (tour.n === tour.steps.length - 1 ? endTour() : showTourStep(tour.n + 1)) }, 'Next');
  ui.hole = h('div', { class: 'tour-hole', 'aria-hidden': 'true' });
  // The words are a live region, so each step is read out as it comes up.
  ui.card = h('div', { class: 'tour-card' }, h('div', { 'aria-live': 'polite' }, ui.title, ui.text), h('div', { class: 'tour-foot' }, ui.count, ui.skip, ui.back, ui.next));
  ui.root = h('div', { class: 'tour', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tour-title', 'aria-describedby': 'tour-text',
    // A click beside the card would leave the keyboard nowhere: it goes back to the card.
    onclick: (e) => { if (!ui.card.contains(e.target)) ui.next.focus(); } }, ui.hole, ui.card);
  tour.ui = ui;
  document.body.append(ui.root);
  window.addEventListener('scroll', placeTour, { passive: true });
  window.addEventListener('resize', placeTour);
  document.addEventListener('keydown', tourKeys);
  syncBehind();
  showTourStep(0);
}

// Canvas open in another tab of this Chrome, so it can be offered by name and nothing has to be
// copied. Chrome only shows Easel tabs at instructure.com (the sites it may read from the start),
// so a school with an address of its own still pastes its link.
async function openCanvasTabs() {
  let tabs = [];
  try {
    tabs = await chrome.tabs.query({ url: 'https://*.instructure.com/*' });
  } catch {
    return [];
  }
  const sites = [...new Set(tabs.map((t) => canvasFromInput(t.url)).filter(Boolean))].slice(0, 3);
  const answers = await Promise.all(sites.map((site) => looksLikeCanvas(site)));
  return sites.filter((_, n) => answers[n] === true);
}

// The first screen: one field and one button. How to find the link is one click away, and a Canvas
// that is already open in another tab is offered by name.
function setupCard() {
  const input = h('input', { id: 'setup-canvas', name: 'canvas', type: 'text', inputmode: 'url', placeholder: CANVAS_EXAMPLE, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', required: true, 'aria-describedby': 'setup-note setup-promise' });
  // A label you can see: the example link in the field could be taken for one already typed.
  const label = h('label', { for: 'setup-canvas', class: 'setup-label' }, 'Your Canvas link');
  const note = h('div', { class: 'form-error', id: 'setup-note', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn primary', type: 'submit' }, 'Connect');
  const say = (text, working) => {
    note.textContent = text;
    note.hidden = false;
    note.className = working ? 'help' : 'form-error';
    // "Checking…" is progress, not something gone wrong.
    note.setAttribute('role', working ? 'status' : 'alert');
    if (working) input.removeAttribute('aria-invalid'); else input.setAttribute('aria-invalid', 'true');
  };
  const connect = async (address) => {
    if (setupBusy) return;
    setupBusy = true;
    submit.disabled = true;
    try {
      await connectCanvas(address, say);
    } finally {
      setupBusy = false;
      submit.disabled = false;
      // Connect was switched off meanwhile. Still on this screen, there is something to put right in the field.
      landOn(card.isConnected ? input : document.getElementById('app'));
    }
  };
  // Filled in when Canvas is found open in another tab, and again each time this tab is come back to.
  const found = h('div', { class: 'found', hidden: true });
  const lede = h('p', { class: 'lede' }, 'Paste the link to your school’s Canvas. Easel reads it with the login this browser already\u00a0has.');
  const card = h('div', { class: 'setup first', id: 'setup' },
    h('p', { class: 'eyebrow' }, 'Welcome to Easel'),
    h('h1', {}, 'Connect your Canvas'),
    lede,
    found,
    h('form', { class: 'connect', novalidate: '', onsubmit: (e) => {
      e.preventDefault();
      connect(input.value);
    } }, label, input, submit),
    note,
    // Each " · part" goes onto the next line whole, as in a row's meta line; the words are unchanged.
    h('p', { class: 'promise' }, h('span', { id: 'setup-promise' }, 'Read-only', ' ', h('span', { class: 'part' }, '· Kept in this browser'), ' ', h('span', { class: 'part' }, '· No password')),
      ' ', h('span', { class: 'part' }, '· ', h('a', { href: 'privacy.html' }, 'Privacy'))),
    h('details', { class: 'more' },
      h('summary', {}, icon('chevron', 'chev'), 'Where to find the link'),
      h('ol', {},
        h('li', {}, 'Open Canvas in another tab and sign in, the way you normally get to your classes.'),
        h('li', {}, 'Copy the link from the address bar of that tab. It looks like ', h('code', {}, CANVAS_EXAMPLE), '.'),
        h('li', {}, 'Paste it here. Any Canvas page works: your Canvas dashboard, a class, or an assignment.'))));
  const look = async () => {
    if (!card.isConnected) return window.removeEventListener('focus', look);
    const sites = await openCanvasTabs();
    found.replaceChildren(...(sites.length ? [
      h('span', {}, 'Canvas is open in another tab.'),
      ...sites.map((site) => h('button', { class: 'btn primary', type: 'button', onclick: () => { input.value = site; connect(site); } }, `Use ${new URL(site).host}`)),
    ] : []));
    found.hidden = !sites.length;
    lede.textContent = sites.length ? 'Or paste a different link. Easel reads Canvas with the login this browser already\u00a0has.' : 'Paste the link to your school’s Canvas. Easel reads it with the login this browser already\u00a0has.';
    // With a Canvas on offer the field is the second choice: the offer comes first and the button on the field steps back.
    card.insertBefore(found, sites.length ? lede : card.querySelector('form'));
    submit.classList.toggle('primary', !sites.length);
  };
  window.addEventListener('focus', look);
  setTimeout(look, 0);
  return card;
}

function renderSetup(app) {
  // The address is known and the first read is under way, or did not work (the banner above says why).
  if (data.baseUrl) {
    const host = new URL(data.baseUrl).host;
    const card = h('div', { class: 'setup' },
      h('h1', {}, data.error ? `Couldn’t read ${host} yet` : `Reading ${host}…`),
      // The pulsing dot belongs to the reading, so it sits with those words and not beside the link below.
      // The advice to sign in is only for when that can be the reason: a Canvas that is down has nothing to do with the login.
      h('p', { class: 'lede' }, SLOW.test(data.error || '') ? 'Canvas took too long to respond. Click Refresh to try again.'
        : data.error && !data.signedOut && !NO_CANVAS.test(data.error) ? 'Try again in a few minutes.' : data.error
        ? ['Make sure this browser is ', h('a', { href: data.baseUrl, target: '_blank', rel: 'noopener' }, 'signed in to Canvas'), ', then click Refresh.']
        : [h('span', { class: 'pulse' }), 'This takes a few seconds.']),
      h('div', { class: 'status' },
        h('button', { class: 'linkish', type: 'button', onclick: async () => {
          data = await (await easelFetch('/api/canvas', { method: 'POST', body: JSON.stringify({ canvas: null }) })).json();
          render();
        } }, 'Use a different Canvas link')));
    // Drawn every minute: the same words are left alone, and with other words the keyboard stays on the link. It is not put
    // there from the form this card follows: Return, pressed twice to connect, would give the connection up again.
    const as = new XMLSerializer().serializeToString(card);
    if (drawn.first && drawn.first.isConnected && drawn.as === as) return;
    const held = Boolean(drawn.first) && drawn.first.contains(document.activeElement);
    drawn = { as, first: card };
    app.replaceChildren(card);
    if (held) card.querySelector('.linkish').focus({ preventScroll: true });
    return;
  }
  // Drawn once and then left alone, so a refresh of the page's data does not wipe what is being typed.
  if (app.querySelector('#setup')) return;
  // Under the cards, the name and what it is for: no status and no links on this screen's foot.
  app.replaceChildren(setupCard(), welcomePoints(), h('footer', {}, h('div', { class: 'tagline' }, `Easel. ${SLOGAN}`)));
  app.querySelector('#setup-canvas').focus({ preventScroll: true });
}

// ----- Ask Easel: questions answered by the AI the student connected (Claude or ChatGPT), from the data on this page -----
// Below this width there is no room for the page (560px and its margins) beside the chat, so the chat lies over it.
// The same number stands in dashboard.css, where the page makes room.
const covers = window.matchMedia('(max-width: 1019px)');
covers.addEventListener('change', () => { if (chat.ui) syncChat(); });
const chat = {
  open: store.get('cm.chatOpen', false) && !covers.matches, // over the page it is opened by a click, never by itself
  sessionId: null, messages: [], busy: false, abort: null, ui: null,
  kept: true, // whether this browser keeps the conversation: with its storage full or shut, it lives on this page alone
};
// The conversation as it is kept: read when the page opens, when another tab of Easel has written it, and before this
// tab adds to it. A question is kept as soon as it is asked, its answer still open (`pending`). `live` says that the
// tab that asked is still there; when a page opens on such an answer, nobody is waiting for it any more.
function readChat(live) {
  const saved = store.get('cm.chat', null);
  const kept = saved && Array.isArray(saved.messages);
  chat.sessionId = kept && typeof saved.sessionId === 'string' ? saved.sessionId : null;
  chat.messages = !kept ? [] : saved.messages
    .filter((m) => m && typeof m.text === 'string' && (m.text || m.error || m.stopped || m.pending)).slice(-60)
    .map((m) => (!m.pending ? m : live ? { ...m, status: 'Answering in another tab' } : { ...m, pending: false, stopped: true }));
  return Boolean(kept && saved.messages.some((m) => m && m.pending));
}
function saveChat() {
  const what = {
    sessionId: chat.sessionId,
    messages: chat.messages.slice(-60).map(({ role, text, error, stopped, pending, id }) => ({ role, text, error, stopped, pending: pending || undefined, id })),
  };
  store.set('cm.chat', what);
  chat.kept = JSON.stringify(store.get('cm.chat', null)) === JSON.stringify(what);
}
// An open answer is written back as stopped, so that it is not taken for one still being written. If it is one, in another tab, that tab's answer replaces it.
if (readChat()) saveChat();
// Puts one exchange (a question and its answer) into what is kept now, to which another tab may have added: in its own
// place if it is there, otherwise at the end. False when nothing is kept any more: the conversation was erased meanwhile.
function keepExchange(mine) {
  if (chat.kept) {
    if (store.get('cm.chat', null) === null) return false;
    const { sessionId } = chat;
    readChat(true);
    chat.sessionId = sessionId;
    const { id } = mine[0];
    const at = chat.messages.findIndex((m) => m.id === id);
    chat.messages = chat.messages.filter((m) => m.id !== id);
    chat.messages.splice(at < 0 ? chat.messages.length : at, 0, ...mine);
  }
  saveChat();
  return true;
}

// Answers arrive as light Markdown. Built as DOM nodes, never as HTML, and only Canvas links become links.
function mdLink(label, url) {
  if (!data || !data.baseUrl || !url.startsWith(data.baseUrl + '/')) return label === url ? url : `${label} (${url})`;
  // A bare address is shown as "Open in Canvas": the help tag would only say the same words again, so it has none.
  return h('a', { href: url, target: '_blank', rel: 'noopener', title: label === url ? null : 'Open in Canvas' }, label === url ? 'Open in Canvas' : label.replace(/[*`]/g, ''));
}
function mdInline(text) {
  const out = [];
  // The name and the address of a link have a longest length, so a long line of brackets is not searched to its end from each one.
  const re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]{1,300})\]\((https?:\/\/[^\s)]{1,2000})\)|(https?:\/\/[^\s<>)\]]+)|(?<![\w*])\*([^*\s][^*]*?)\*(?![\w*])/g;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    last = re.lastIndex;
    if (m[1] != null) out.push(h('strong', {}, mdInline(m[1])));
    else if (m[2] != null) out.push(h('code', {}, m[2]));
    else if (m[3] != null) out.push(mdLink(m[3], m[4]));
    else if (m[5] != null) {
      const url = m[5].replace(/[.,;:!?]+$/, ''); // punctuation after a bare link is not part of it
      out.push(mdLink(url, url));
      last = re.lastIndex = m.index + url.length;
    } else out.push(h('em', {}, mdInline(m[6])));
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
function mdBlocks(text) {
  const out = [];
  let para = [], list = null;
  const endPara = () => {
    if (!para.length) return;
    out.push(h('p', {}, para.flatMap((line, i) => [...(i ? [' ', h('br', {})] : []), ...mdInline(line)])));
    para = [];
  };
  const endList = () => { if (list) out.push(list.el); list = null; };
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    const bullet = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (/^\s*```/.test(line) || /^\s*(-{3,}|\*{3,})\s*$/.test(line)) continue;
    if (bullet) {
      endPara();
      const ordered = /\d/.test(bullet[2]);
      if (!list || list.ordered !== ordered) { endList(); list = { ordered, el: h(ordered ? 'ol' : 'ul', {}) }; }
      list.el.append(h('li', { value: ordered ? parseInt(bullet[2], 10) : null, style: bullet[1].length >= 2 ? 'margin-left:18px' : null }, mdInline(bullet[3])));
    } else if (!line.trim()) {
      endPara();
    } else if (list && /^\s{2,}\S/.test(line)) {
      list.el.lastChild.append(' ', ...mdInline(line.trim())); // a wrapped list item
    } else {
      endList();
      const heading = /^#{1,6}\s+(.*)$/.exec(line);
      if (heading) { endPara(); out.push(h('p', {}, h('strong', {}, mdInline(heading[1].replace(/\*\*/g, ''))))); }
      else para.push(line.trim());
    }
  }
  endPara();
  endList();
  return out;
}

// Who is speaking is shown by side and colour; a screen reader is told.
const speaker = (name) => h('span', { class: 'sr' }, `${name}: `);
// `named`: in the log. What is read out when an answer is whole says so in its own words.
function fillAnswer(el, m, named) {
  const kids = mdBlocks(m.text);
  if (named) kids.unshift(speaker('Easel'));
  if (m.pending && m.status) kids.push(h('div', { class: 'status' }, h('span', { class: 'pulse' }), m.status + '…'));
  if (m.stopped) kids.push(h('div', { class: 'status' }, 'Stopped.'));
  if (m.error) kids.push(h('div', { class: 'err' }, m.error));
  el.replaceChildren(...kids);
}

// An answer as it is read out: its paragraphs and list items one after the other, with a stop after each item.
const aloud = (el) => [...el.querySelectorAll('p, li, div')].map((part) => (part.tagName === 'LI' ? fullStop(part.textContent) : part.textContent)).join(' ');

// Four questions to start with, made here from what the page already has about the student's own
// classes. Nothing is sent anywhere until one is pressed. With no classes there are none.
function chatSuggestions() {
  if (!data || !(data.courses || []).length) return [];
  // In the Classes tab's order (by code), without a class whose chip is off or whose code is too long to read in a question.
  const classes = [...data.courses].sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }) || a.id - b.id)
    .filter((c) => !hiddenCourses.has(c.id) && c.code.length <= 16);
  const day = new Date().getDay(); // 0 is Sunday
  const first = day >= 1 && day <= 4 ? 'What’s due before Friday?' : 'What’s due next week?';
  const syllabus = classes.find((c) => c.syllabus && c.syllabus.chars >= 400);
  const workLeft = (c) => {
    const calc = calcOf(c);
    const ahead = calc.outlook || {};
    return calc.percent != null && (ahead.remaining || []).length + (ahead.unposted || []).length > 0;
  };
  const graded = classes.find((c) => c !== syllabus && workLeft(c)) || classes.find(workLeft);
  return [first,
    syllabus ? `What does the ${syllabus.code} syllabus say about late work?` : 'What should I work on first?',
    graded ? `What scores do I still need in ${graded.code}?` : 'How are my grades, and what could still change them?',
    'Is there any extra credit I can still do?'];
}

function buildChat() {
  const ui = {};
  ui.ask = document.getElementById('ask'); // lives in the top bar
  ui.ask.addEventListener('click', () => setChatOpen(!chat.open));
  // Not a live region: an answer is drawn again many times a second while it arrives. It is read out once, when it is whole.
  ui.log = h('div', { class: 'chat-log' });
  ui.input = h('textarea', {
    rows: '1', placeholder: 'Ask a question', 'aria-label': 'Ask a question', maxlength: '6000',
    oninput: () => { ui.input.style.height = 'auto'; ui.input.style.height = Math.min(ui.input.scrollHeight + 2, 140) + 'px'; },
    onkeydown: (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      // While an answer is being written, Return leaves it alone and keeps what was typed: only the Stop button stops.
      if (!chat.busy) ui.form.requestSubmit();
    },
  });
  ui.send = h('button', { class: 'btn primary send', type: 'submit', 'aria-label': 'Send' }, icon('arrowUp'));
  ui.form = h('form', { class: 'chat-form', onsubmit: (e) => {
    e.preventDefault();
    ui.input.focus(); // from Send, and from Stop: the next thing is the next question
    if (chat.busy) { chat.abort.abort(); return; }
    const text = ui.input.value;
    ui.input.value = '';
    ui.input.style.height = 'auto';
    askChat(text);
  } }, ui.input, ui.send);
  ui.fresh = h('button', { class: 'btn small', type: 'button', title: 'Forget this conversation and start over', onclick: () => {
    if (chat.abort) chat.abort.abort();
    chat.messages = [];
    chat.sessionId = null;
    saveChat();
    renderChatLog();
    ui.input.focus();
  } }, 'New chat');
  ui.close = h('button', { class: 'btn icon', type: 'button', 'aria-label': 'Close chat', title: 'Close', onclick: () => setChatOpen(false) }, icon('x'));
  ui.panel = h('div', { class: 'chat', role: 'dialog', 'aria-label': 'Ask Easel', hidden: true,
    onkeydown: (e) => {
      // Lying over the page, the chat keeps the keyboard to itself like any other dialog.
      if (e.key !== 'Tab' || !covers.matches) return;
      const stops = [...ui.panel.querySelectorAll('button, a[href], textarea')].filter((el) => !el.disabled && !el.hidden && el.getClientRects().length);
      const here = stops.indexOf(document.activeElement);
      if (!stops.length) return;
      e.preventDefault();
      stops[(here + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
    } },
    h('div', { class: 'chat-head' },
      h('div', { class: 't' }, 'Ask Easel', h('span', { class: 's' }, 'Answers from your own classes')),
      ui.fresh, ui.close),
    ui.log, ui.form,
    // The line under the question field. Always: answers can be wrong. After that, wherever answers come out of
    // the student's ChatGPT plan, that plan and the way to its limits (filled in by syncChat).
    ui.plan = h('div', { class: 'chat-plan', hidden: true }, CHAT_CHECK_NOTE));
  ui.usage = h('a', { target: '_blank', rel: 'noopener' }, 'Manage usage');
  // What dims the page while the chat lies over it. A click on it is a click beside the chat, and closes it.
  ui.scrim = h('div', { class: 'chat-scrim', hidden: true, onclick: () => setChatOpen(false) });
  document.body.append(ui.scrim, ui.panel);
  // Beside the page, Escape closes the chat when the keyboard is in it, on its button, or nowhere: the question field
  // is switched off while AI is, so the keyboard may never have got into the panel. Over the page, always.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || ui.panel.hidden || tour.open || document.querySelector('dialog[open]')) return;
    const at = document.activeElement;
    if (covers.matches || !at || at === document.body || at === ui.ask || ui.panel.contains(at)) setChatOpen(false);
  });
  chat.ui = ui;
  renderChatLog();
}

function setChatOpen(open) {
  chat.open = open;
  store.set('cm.chatOpen', open);
  syncChat();
  if (open) focusChat();
  else chat.ui.ask.focus({ preventScroll: true }); // in the bar, which is always in view
}
// The question field when it can be typed in; otherwise the way to turn AI on, or the close button.
function focusChat() {
  const { ui } = chat;
  (ui.input.disabled ? ui.log.querySelector('.chat-empty a[href], .chat-empty button') || ui.close : ui.input).focus();
}

// While the tour is up, or the chat lies over the page, the page behind is out of reach.
function syncBehind() {
  const modal = Boolean(chat.ui && data && !data.needsSetup && chat.open && covers.matches);
  const behind = [...document.querySelectorAll('.skip, .bar, .wrap')];
  // The window became too narrow for both while the keyboard was in the page.
  const caught = modal && !tour.open && behind.some((el) => el.contains(document.activeElement));
  for (const el of behind) el.inert = modal || tour.open;
  if (chat.ui) chat.ui.scrim.hidden = !modal;
  if (caught) focusChat();
  return modal;
}

// Show or hide the chat and reflect whether it can be used right now.
function syncChat() {
  if (!chat.ui) buildChat();
  const { ui } = chat;
  const usable = Boolean(data && !data.needsSetup);
  const opens = ui.panel.hidden && usable && chat.open;
  ui.panel.hidden = !(usable && chat.open);
  ui.ask.hidden = !usable;
  ui.ask.setAttribute('aria-expanded', String(usable && chat.open));
  const ready = Boolean(data && data.chatReady);
  // Shown whenever Ask Easel can answer, on Claude as on ChatGPT; the plan and its link only for ChatGPT.
  const onPlan = Boolean(ready && EASEL_CHATGPT_USAGE);
  ui.plan.hidden = !ready;
  if (onPlan) ui.usage.href = EASEL_CHATGPT_USAGE;
  if (ui.onPlan !== onPlan) {
    ui.onPlan = onPlan;
    // The dot goes onto the next line with the link, as in a row's meta line: no line ends on a dot.
    ui.plan.replaceChildren(CHAT_CHECK_NOTE, ...(onPlan ? [' Uses your ChatGPT plan ·\u00a0', ui.usage] : []));
  }
  // The one solid blue button in the bar only while it has something to offer.
  ui.ask.classList.toggle('primary', ready);
  ui.form.hidden = !ready;
  ui.input.disabled = !ready;
  ui.send.disabled = !ready;
  // The end of the conversation, whether opened now or with the page. Only here is the log as tall as it stays: what
  // stands under it has taken its room.
  if (opens) ui.log.scrollTop = ui.log.scrollHeight;
  // Where the open chat lies over the page, the page behind it is out of reach until it closes.
  ui.panel.setAttribute('aria-modal', String(syncBehind()));
  if (ui.sendBusy !== chat.busy) {
    ui.sendBusy = chat.busy;
    ui.send.replaceChildren(icon(chat.busy ? 'stop' : 'arrowUp'));
    ui.send.setAttribute('aria-label', chat.busy ? 'Stop' : 'Send');
    ui.send.title = chat.busy ? 'Stop' : 'Send';
    ui.send.classList.toggle('primary', !chat.busy);
  }
  ui.fresh.hidden = !chat.messages.length;
  // The questions on offer follow what has been read since they were drawn (a syllabus, a grade) and the day of the week.
  const offerChanged = !chat.messages.length && ui.state === 'ready' && ui.offered !== JSON.stringify(chatSuggestions());
  if (ui.state !== chatState() || offerChanged) renderChatLog();
}

// Whether Ask Easel can answer right now, and if not, which of the two reasons it is.
const chatState = () => (!data || data.chatReady ? 'ready' : aiUnreachable() ? 'unreachable' : 'off');
function chatNote(state) {
  // Chrome's yes for the helper is not there (after an update of Easel it may ask again): the button asks.
  if (state === 'unreachable' && EASEL_AI_SHUT) {
    return h('div', { class: 'chat-empty' },
      h('div', {}, h('b', {}, 'Easel can’t reach Claude Code.'), 'AI is on, but Easel isn’t allowed to reach Claude Code on this computer. Click Allow, then choose Allow when Chrome asks.'),
      h('button', { class: 'btn primary', type: 'button', onclick: async () => { await easelAllowClaude(); load(); } }, 'Allow'));
  }
  return state === 'unreachable'
    ? h('div', { class: 'chat-empty' },
        h('div', {}, h('b', {}, `Ask Easel can’t reach ${aiName} right now.`), `AI is on, but ${aiName} may need to be signed in or set up again.`),
        aiButton('Check AI in Settings'))
    : h('div', { class: 'chat-empty' },
        h('div', {}, h('b', {}, 'Ask Easel is off.'), CHAT_OFF_NOTE),
        aiButton('Turn on AI'));
}

// `toEnd` for a question just asked. Otherwise the reader's place is kept, unless they were at the end already.
const atEnd = (log) => log.scrollHeight - log.scrollTop - log.clientHeight < 60;
function renderChatLog(toEnd) {
  const { ui } = chat;
  const place = toEnd || atEnd(ui.log) ? null : ui.log.scrollTop;
  const held = ui.log.contains(document.activeElement);
  ui.state = chatState();
  ui.live = null;
  const offer = chatSuggestions();
  ui.offered = JSON.stringify(offer);
  if (!chat.messages.length) {
    ui.log.replaceChildren(ui.state === 'ready'
      ? h('div', { class: 'chat-empty' },
          h('div', {}, h('b', {}, 'Ask anything about your classes.'), 'Answers come from what Easel has read in Canvas: assignments, grades, announcements, each syllabus, and the files in your modules. Ask Easel only reads. It can’t change anything in Canvas.'),
          offer.length ? h('div', { class: 'chat-suggest' }, offer.map((q) => h('button', { type: 'button', onclick: () => askChat(q) }, q))) : null)
      : chatNote(ui.state));
  } else {
    ui.log.replaceChildren(...chat.messages.map((m, i) => {
      if (m.role === 'user') return h('div', { class: 'msg user' }, speaker('You'), m.text);
      const el = h('div', { class: 'msg bot' });
      fillAnswer(el, m, true);
      if (m.pending) ui.live = el;
      // The last answer was stopped, or the page was closed on it: the same question again is one click away.
      const asked = chat.messages[i - 1];
      if (m.stopped && i === chat.messages.length - 1 && asked && asked.role === 'user' && ui.state === 'ready') {
        el.lastChild.append(h('button', { class: 'linkish', type: 'button', onclick: () => askChat(asked.text) }, 'Ask again'));
      }
      return el;
    }));
    // With a conversation up and no way to go on with it, the reason is said under it, where the field was.
    if (ui.state !== 'ready') ui.log.append(chatNote(ui.state));
  }
  ui.log.scrollTop = place == null ? ui.log.scrollHeight : place;
  syncChat();
  // What was pressed in the log (a suggested question, "Ask again") is gone with this drawing: the keyboard goes on in the field.
  if (held && !ui.panel.hidden && !ui.log.contains(document.activeElement)) focusChat();
}

async function askChat(question) {
  const text = question.trim();
  if (!text || chat.busy || !data || !data.chatReady) return;
  const { ui } = chat;
  if (chat.kept) readChat(true); // another tab may have gone on with the conversation, or erased it
  // Sent along so the conversation can be picked up again if the CLI no longer has it.
  const history = chat.messages.filter((m) => m.text).slice(-16).map((m) => ({ role: m.role, text: m.text }));
  const id = crypto.randomUUID();
  const answer = { role: 'assistant', text: '', pending: true, status: `Asking ${aiName}`, id };
  const mine = [{ role: 'user', text, id }, answer];
  chat.messages.push(...mine);
  chat.busy = true;
  chat.abort = new AbortController();
  saveChat(); // at once: a page closed before the answer is whole does not take the question with it
  renderChatLog(true);
  // Closed or reloaded in the middle of the answer: what has arrived is kept, as an answer that was stopped.
  const leave = () => {
    if (chat.wiped || !chat.messages.includes(answer)) return;
    keepExchange([mine[0], { ...answer, text: answer.text.trim(), pending: false, stopped: true }]);
  };
  window.addEventListener('pagehide', leave);

  let queued = false;
  const update = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (!ui.live || !chat.messages.includes(answer)) return;
      const pinned = atEnd(ui.log);
      fillAnswer(ui.live, answer, true);
      if (pinned) ui.log.scrollTop = ui.log.scrollHeight;
    });
  };
  let finished = false;
  const onEvent = (e) => {
    if (e.type === 'text') { answer.text += e.text; answer.status = null; }
    else if (e.type === 'tool') { answer.text = ''; answer.status = e.text; } // drops any "let me check" before a lookup
    else if (e.type === 'session') chat.sessionId = e.id;
    else if (e.type === 'done') finished = true;
    else if (e.type === 'error') { answer.error = e.message; finished = true; if (e.erased) chat.wiped = true; }
    update();
  };
  try {
    await easelChat({ message: text, sessionId: chat.sessionId, history }, onEvent, chat.abort.signal);
    if (!finished) answer.error = 'The answer was cut off. Ask again.';
    else if (!answer.error && !answer.text.trim()) answer.error = `${aiName} didn’t respond. Ask again.`;
  } catch (err) {
    if (err.name === 'AbortError') answer.stopped = true;
    else answer.error = err.message;
  } finally {
    window.removeEventListener('pagehide', leave);
    answer.pending = false;
    answer.text = answer.text.trim();
    chat.busy = false;
    chat.abort = null;
    const shown = chat.messages.includes(answer); // not after "New chat"
    if (chat.wiped || (shown && !keepExchange(mine))) {
      // Everything was erased while this answer was coming (here or in another tab): nothing of the conversation is
      // kept or saved again, the session included, so the next question starts a new one.
      chat.wiped = false;
      chat.messages = [];
      chat.sessionId = null;
      renderChatLog();
      announce('Everything Easel kept was just erased, so this answer was stopped.');
      return;
    }
    if (shown) {
      renderChatLog();
      // Said once, now that it is whole.
      const said = h('div', {});
      fillAnswer(said, answer);
      if (chat.open) announce(`${answer.text ? 'Answer: ' : ''}${aloud(said)}`);
    } else syncChat();
  }
}

// A sync is a message to the background script, which reads Canvas and keeps what it read.
// Chrome may stop the background script in the middle of a read. Asking again starts it afresh, so
// that is tried once. Only an Easel that was itself replaced leaves this page with nobody to ask.
async function syncViaExtension() {
  for (let attempt = 1; ; attempt++) {
    try {
      return (await chrome.runtime.sendMessage({ type: 'sync' })) || { ok: false, error: 'Easel isn’t responding. Reload this page.' };
    } catch (err) {
      if (!chrome.runtime.id || /context invalidated/i.test(String(err && err.message))) return { ok: false, error: 'Easel was updated. Reload this page.' };
      if (attempt === 2) return { ok: false, error: 'Easel was interrupted. Click Refresh again.' };
    }
  }
}

// After a sync that worked, the syllabi that are due are read (new classes, and a daily re-check).
// It can take a while with PDFs, so nobody waits for it: the page looks again when it is through.
// Then what each class holds beyond its assignments: its modules, pages and files. That is far
// more to read, so it is asked for a stretch at a time, for as long as this page is open and
// something is still coming in.
let readingMaterials = false;
function readDueSyllabi(asked) {
  chrome.runtime.sendMessage({ type: 'read-syllabi', ...(asked && { asked }) }).then(() => load(false), () => {}).then(readDueMaterials);
}
async function readDueMaterials() {
  if (readingMaterials) return;
  readingMaterials = true;
  try {
    for (let round = 0; round < 200; round++) {
      const answer = await chrome.runtime.sendMessage({ type: 'read-materials' });
      if (!answer || !answer.ok) break;
      if (answer.outlines || answer.files) await load(false);
      // Nothing left, or nothing came in this time (Canvas would not open it): the next Refresh tries again.
      if (!answer.pending || !(answer.outlines || answer.files)) break;
    }
  } catch {
    // The background script was stopped or the browser is closing: the next opening of this page goes on.
  } finally {
    readingMaterials = false;
  }
}

let refreshing = 0; // reads of Canvas this page is waiting for
// asked: the student clicked Refresh, so a class Canvas gave no answer about is asked again now.
async function load(force, asked) {
  const btn = document.getElementById('refresh');
  const setBusy = (busy) => {
    btn.disabled = busy;
    btn.classList.toggle('busy', busy);
    btn.querySelector('.lbl').textContent = busy ? 'Refreshing…' : 'Refresh';
  };
  const mine = loads += 1;
  try {
    if (force) {
      refreshing += 1;
      setBusy(true);
      syncError = null;
      const result = await syncViaExtension();
      if (!result.ok) syncError = result.error;
      else readDueSyllabi(asked);
      // Canvas has been looked at (or could not be): from here the grading schemes are read without
      // waiting for the Classes tab. Not before, so that none is read against yesterday's gradebook
      // and then again a moment later against today's.
      calcEarly = true;
    }
    let next = await (await easelFetch('/api/data')).json();
    // Whether AI is turned on, apart from whether it can be reached: the two are told apart where Ask Easel cannot answer.
    const ai = (await easelStorage().kept.get('ai').catch(() => null)) || {};
    aiSwitchedOn = Boolean(ai.on);
    aiName = ai.provider === 'chatgpt' ? 'ChatGPT' : 'Claude';
    // With a lot of work that has no date in Canvas, looking for one in the classes takes a moment. A
    // page with nothing on it yet shows its lists first; one that has them keeps them until it is done.
    if (next.searching) {
      if (!data) {
        data = next;
        render();
      }
      next = await (await easelFetch('/api/data/whole')).json();
    }
    data = next;
    // A failed sync is already said by the banner for the last check; not twice.
    if (syncError && data.error) syncError = null;
    // A mark that could not be kept has been said; it is not said again after every later look.
    if (markError != null && mine > markErrorAt) markError = null;
  } catch (err) {
    document.getElementById('dot').className = 'dot bad';
    document.getElementById('syncText').textContent = 'Couldn’t open your Easel data';
    if (!data) {
      const app = document.getElementById('app');
      app.setAttribute('aria-busy', 'false');
      app.replaceChildren(h('div', { class: 'empty', style: 'margin-top:28px' }, h('div', { class: 'orb neutral' }, icon('alert')),
        h('h1', {}, 'Couldn’t open your Easel data'),
        'Reload this page. If that doesn’t help, quit Chrome and open it again.',
        // The browser's own words go under Details, and only when it gave some.
        err && err.message ? h('details', { style: 'margin-top:8px' }, h('summary', { class: 'linkish' }, 'Details'), ' ', err.message) : null));
    }
    return;
  } finally {
    // Only a read of Canvas ends the spinning it began; the page's own look at what is kept does not.
    if (force && (refreshing -= 1) === 0) setBusy(false);
  }
  render(true);
  // A refresh that left a class or a part of Canvas unread says so in its banner, not "Updated."
  if (force && !data.needsSetup && !syncError && !data.error && !(data.warnings || []).length) announce('Updated.');
}

// Tabs: click, arrow keys, and a #todo / #classes / #updates address that can be bookmarked.
{
  const tabs = document.getElementById('tabs');
  tabs.addEventListener('click', (e) => {
    const t = e.target.closest('[role=tab]');
    if (t) setView(t.dataset.view);
  });
  tabs.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? VIEWS.length - 1 : step ? (VIEWS.indexOf(view) + step + VIEWS.length) % VIEWS.length : null;
    if (to == null) return;
    e.preventDefault();
    setView(VIEWS[to], true);
  });
  window.addEventListener('hashchange', () => (location.hash === '#tour' ? startTour() : setView(location.hash.slice(1))));
  document.getElementById('add').addEventListener('click', () => openAdd());
  // "Skip to content": past the bar, straight to the page.
  document.getElementById('skip').addEventListener('click', (e) => { e.preventDefault(); document.getElementById('app').focus(); });
  // Toolbar at the top of the page, capsule once you are on your way down. The gap between the two
  // thresholds keeps it from flickering when you rest right at the edge.
  const onScroll = () => {
    const root = document.documentElement;
    const y = window.scrollY;
    if (y > 40) root.classList.add('scrolled');
    else if (y < 12) root.classList.remove('scrolled');
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

document.getElementById('refresh').addEventListener('click', readAgain);
// What is on file is shown at once; then Canvas is read, as on every opening of this page,
// also when what is on file could not be drawn.
load(false).catch((err) => console.error(err)).then(() => { if (data && data.baseUrl) load(true); });
// Another tab, or the background script, changed something: show it.
{
  let pending = null;
  const news = new Map(); // what has changed since the last look -> what it is now
  // What a read of Canvas writes. While this page waits for one, it looks at these itself when it is through.
  const ofSync = new Set(['easel.status', 'easel.classes', 'easel.activity']);
  // What this page's own click wrote is told to it as well. It is on the page already, and not looked
  // up again, when the marks, or the items added by hand, are the ones the page has.
  const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  const shown = (key, value) => {
    if (!data || !data.baseUrl || !value) return false;
    if (key === 'easel.overrides') return Boolean(value.marks) && !value.done && same(Object.keys(value.marks[data.baseUrl] || {}), data.manualDone.map(String));
    const own = (i) => JSON.stringify([i.id, i.courseId, i.name, i.due, i.kind, i.note, i.url]);
    if (key === 'easel.custom') return Array.isArray(value.items) && same(value.items.filter((i) => i.canvas === data.baseUrl).map(own), data.items.filter((i) => i.custom).map(own));
    return false;
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    const keys = Object.keys(changes).filter((key) => key.startsWith('easel.'));
    if (area !== 'local' || !keys.length) return;
    // Everything was erased in Settings: start over, so nothing this tab still remembers is written back.
    if (changes['easel.canvas'] && changes['easel.canvas'].newValue === undefined && data && data.baseUrl) return location.reload();
    for (const key of keys) if (!(refreshing && ofSync.has(key))) news.set(key, changes[key].newValue);
    if (!news.size) return;
    clearTimeout(pending);
    pending = setTimeout(() => {
      const old = [...news].every(([key, value]) => shown(key, value));
      news.clear();
      if (!old) load(false);
    }, 150);
  });
}
// Keeps "Updated 5 min ago" and "in 2 hours" current. A tab nobody looks at has no need of it, and looks when it is shown again.
setInterval(() => { if (!document.hidden) load(false); }, 60e3);
// The background script has said whether AI can be reached, and it is not what this page went by.
document.addEventListener('easel-ai', () => load(false));
// Another tab of Easel hid a class, set a grade to aim for, or went on with the conversation: this one follows.
window.addEventListener('storage', (e) => {
  // A key removed in another tab (Erase everything) is gone here too: what this page remembers is not written back.
  if (e.key === 'cm.hiddenCourses') { if (e.newValue === null) hiddenCourses = new Set(); else readHidden(); }
  else if (e.key === 'cm.targets') { if (e.newValue === null) targets.clear(); else readTargets(); }
  else if (e.key === 'cm.chat') {
    // An answer that is still arriving here is not thrown away: the two are put together when it is whole.
    // After an erase it is: the conversation was erased, and this answer with it.
    if (chat.busy) { if (e.newValue === null) chat.wiped = true; }
    else { readChat(true); if (chat.ui) renderChatLog(); }
    return;
  } else return;
  if (data) render(true);
});
// Coming back to this tab after signing in to Canvas (or after Canvas was down) reads Canvas again, so nobody has to press Refresh.
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(Boolean(data && data.baseUrl && (data.signedOut || data.error))); });
