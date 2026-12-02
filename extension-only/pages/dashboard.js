// The dashboard of the extension-only Easel: the current Easel's page (public/index.html),
// as a page of the extension. What it shows and how is the same. What differs is where it
// asks: every question the current page puts to its server is answered from this
// browser's own storage (easelFetch, see bridge.js and lib/api.js), a sync is a message to
// the background script, a link to Canvas opens in a tab, and the first page asks for the
// school's Canvas address. Derived from the current page; changed lines say so.
// Course colours: mid-tones that hold 3:1 against both the light and the dark card.
const COLORS = ['#0a72e8', '#e8730c', '#1f9d55', '#a550d8', '#e8365d', '#1a98ad', '#5e5ce6', '#b8860b'];
const HOUR = 3600e3, DAY = 24 * HOUR;
// Canvas is read when this page is opened and on Refresh, not on a timer: what was read is called old after this long.
const STALE_MS = 6 * HOUR;
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let data = null;
let hiddenCourses = new Set(store.get('cm.hiddenCourses', []));
let showDone = store.get('cm.showDone', true);
let statFilter = null; // the box you clicked in To do: 'overdue', 'today', 'week' or 'extra'
let syncError = null;
let markError = null;
let manualDone = new Set(); // ids you marked done by hand
let showAllAnnouncements = store.get('cm.allAnnouncements', false);
let addCourses = []; // classes offered in the "Add item" sheet
const extensionHere = () => true; // this page is the extension

const VIEWS = ['todo', 'classes', 'updates'];
let view = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : store.get('cm.view', 'todo');
if (!VIEWS.includes(view)) view = 'todo';
let viewChanged = false; // the next render plays the view transition and resets focus

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'href' && tag === 'a' && data && data.baseUrl && (v === data.baseUrl || String(v).startsWith(data.baseUrl + '/'))) {
      // Open Canvas in a Chrome tab of its own, so the click is not handed to an installed Canvas app.
      const url = v === data.baseUrl ? v + '/' : v;
      el.setAttribute('href', url);
      el.addEventListener('click', (e) => {
        if (e.defaultPrevented || e.button !== 0) return;
        e.preventDefault();
        chrome.tabs.create({ url });
      });
      continue;
    }
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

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
  chat: ['M7.9 20A9 9 0 1 0 4 16.1L2 22z'],
  sparkle: ['M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0l1.58 6.14a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96l-6.14 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z', 'M20 3v4', 'M22 5h-4'],
  easel: ['M12 14.2v7', 'M12 2 4.9 22', 'M12 2l7.1 20', 'M2.8 14.2h18.4'],
  lock: ['M7 11V7a5 5 0 0 1 10 0v4', 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z'],
  megaphone: ['m3 11 18-5v12L3 14v-3z', 'M11.6 16.8a3 3 0 1 1-5.8-1.6'],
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
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const dayDiff = (a, b) => Math.round((startOfDay(a) - startOfDay(b)) / DAY);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function relative(due, now) {
  const ms = due - now;
  const abs = Math.abs(ms);
  let txt;
  if (abs < HOUR) txt = plural(Math.max(1, Math.round(abs / 60e3)), 'min');
  else if (abs < 36 * HOUR) txt = plural(Math.round(abs / HOUR), 'hour');
  else txt = plural(Math.abs(dayDiff(due, new Date(now))) || 1, 'day');
  return ms >= 0 ? `in ${txt}` : `${txt} ago`;
}

function ago(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${plural(Math.floor(s / 3600), 'hour')} ago`;
  return `${plural(Math.floor(s / 86400), 'day')} ago`;
}

const canvasDone = (i) => i.status !== 'todo';
const isManual = (i) => !canvasDone(i) && manualDone.has(i.id);
const isDone = (i) => canvasDone(i) || manualDone.has(i.id);

async function post(path, payload) {
  markError = null;
  try {
    const res = await easelFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Easel refused it.');
    data = body;
    return true;
  } catch (e) {
    markError = e.message;
    return false;
  } finally {
    render();
  }
}
const setMark = (id, done) => post('/api/mark', { id, done });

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
  document.getElementById('add').hidden = tabs.hidden;
  for (const t of tabs.querySelectorAll('[role=tab]')) {
    const on = t.dataset.view === view;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  }
  document.getElementById('app').setAttribute('aria-labelledby', 'tab-' + view);
}

// The numbers next to the tabs: what is left to do, and announcements that came in since you last looked at Updates.
function syncCounts(m) {
  const open = [...m.lists.overdue, ...m.lists.upcoming].filter((i) => m.shown(i) && !isDone(i) && i.kind !== 'event').length;
  document.getElementById('count-todo').textContent = open || '';
  const seen = store.get('cm.updatesSeen', null) || new Date(m.now - 3 * DAY).toISOString();
  const fresh = view === 'updates' ? 0 : (data.announcements || []).filter((a) => m.classIds.has(a.courseId) && m.shown(a) && a.postedAt && a.postedAt > seen).length;
  const badge = document.getElementById('count-updates');
  badge.textContent = fresh || '';
  badge.classList.toggle('new', fresh > 0);
  if (view === 'updates') store.set('cm.updatesSeen', new Date(m.now).toISOString());
}

// For an item with no date in Canvas: the deadline its class states somewhere else (i.found, from
// connections.js), said in a sentence with where it is from.
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function foundNote(i, now) {
  const f = i.found;
  if (!f) return null;
  const say = (d) => (d.timed ? fmtShortTime : fmtShort).format(new Date(d.at));
  const others = (f.others || []).map((o) => ` ${capital(o.where)} says ${say(o)}.`).join('');
  return Date.parse(f.at) >= now
    ? `No date on this item in Canvas. ${capital(f.where)} says ${say(f)}.${others}`
    : `No date on this item in Canvas. ${capital(f.where)} gave ${say(f)} as the deadline, which has passed.${others}`;
}

// Decide where an item belongs right now.
function bucket(i, now) {
  const due = i.due ? Date.parse(i.due) : null;
  const future = due != null && due >= now;
  if (i.kind === 'event') {
    if (!future) return null;
    return i.key ? { list: 'upcoming' } : { hidden: 'Calendar event, not an assignment' };
  }
  if (i.reminderFor) return future ? { hidden: `Date placeholder; the date is shown on “${i.reminderFor}”` } : null;
  if (i.kind === 'ungraded') {
    if (future || (due == null && !canvasDone(i) && !i.inPerson && !i.locked)) return { hidden: i.why };
    return null;
  }
  if (future) return { list: 'upcoming' };
  if (canvasDone(i)) return null;
  const marked = manualDone.has(i.id);
  if (due != null) return !i.inPerson && !i.locked ? { list: marked ? 'marked' : 'overdue' } : null;
  if (i.inPerson) return { hidden: 'Gradebook column with no date and nothing to submit online' };
  return i.locked ? null : { list: marked ? 'marked' : 'nodate' };
}

function row(i, course, now, opts = {}) {
  const due = i.due ? new Date(i.due) : null;
  const done = isDone(i);
  const metaBits = [];
  if (i.group) metaBits.push(i.group + (i.groupWeight ? ` (${i.groupWeight}% of grade)` : ''));
  if (i.custom) metaBits.push('Added by hand');
  else if (i.points) metaBits.push(`${i.points} pts`);
  else if (i.kind === 'extra') metaBits.push('bonus points');

  const notes = [];
  if (opts.reason) notes.push(opts.reason);
  if (i.note) notes.push(i.note);
  if (i.twin) notes.push(`Canvas now lists “${i.twin}” around the same time. If that is this item, remove this one.`);
  for (const st of i.steps || []) {
    notes.push(`${st.label}: ${st.due ? fmtShortTime.format(new Date(st.due)) : 'no date'} · ${plural(st.points, 'pt')}${st.done ? ' · done' : ''}`);
  }
  if (i.dueFrom) notes.push(`No date on this item in Canvas. Date taken from “${i.dueFrom}”.`);
  if (i.found) notes.push(foundNote(i, now));
  if (i.unlockAt && Date.parse(i.unlockAt) > now) notes.push(`Opens ${fmtShortTime.format(new Date(i.unlockAt))}`);
  if (i.lockAt && due && Date.parse(i.lockAt) - due > HOUR && Date.parse(i.lockAt) > now) {
    notes.push(`Still accepted until ${fmtShortTime.format(new Date(i.lockAt))}`);
  }

  let when;
  if (!due && i.found) {
    // A deadline the class stated elsewhere, already behind us: shown, but not as a date of Canvas.
    when = h('div', { class: 'when' }, h('div', { class: 't' }, fmtShort.format(new Date(i.found.at))), h('div', { class: 'r' }, 'has passed'));
  } else if (!due) {
    when = h('div', { class: 'when' }, h('div', { class: 'r' }, 'No date'));
  } else {
    const ms = due - now;
    const cls = ms < 0 ? 'late' : ms < DAY && !done ? 'soon' : '';
    when = h('div', { class: 'when' },
      h('div', { class: 't' }, i.allDay ? (opts.withDate ? fmtShort.format(due) : 'All day') : opts.withDate ? fmtShortTime.format(due) : fmtTime.format(due)),
      h('div', { class: 'r ' + cls }, relative(due, now)));
  }

  const manual = isManual(i);
  const doneLabel = manual ? 'Marked done by you' : { submitted: 'Submitted', graded: 'Graded', excused: 'Excused' }[i.status];
  const isEvent = i.kind === 'event';
  // The circle is the manual "done" mark. It is only a button where Canvas itself says "not done".
  let lead;
  if (opts.reason) lead = h('span', { class: 'lead' }, h('span', { class: 'cdot', style: `--c:${course.color}` }));
  else if (isEvent) lead = h('span', { class: 'lead', style: `color:${course.color}` }, icon('calendar'));
  else if (canvasDone(i)) lead = h('span', { class: 'lead' }, h('span', { class: 'tick canvas' }, icon('check')));
  else {
    lead = h('button', {
      class: 'lead check' + (manual ? ' on' : ''), type: 'button', style: `--c:${course.color}`, 'aria-pressed': String(manual),
      title: manual ? 'Canvas still shows this as not submitted. Click to put it back on your list.' : 'Canvas is wrong? Mark it as done yourself.',
      'aria-label': `${manual ? 'Undo mark done' : 'Mark done'}: ${i.name}`,
      onclick: () => markDone(i, !manual),
    }, h('span', { class: 'tick' }, icon('check')));
  }
  const link = h(isEvent ? 'a' : 'button', isEvent
    ? { class: 'link', href: i.url, target: '_blank', rel: 'noopener', title: 'Open in Canvas' }
    : { class: 'link', type: 'button', title: 'What it is, what to do, and the AI prompt', 'aria-haspopup': 'dialog', onclick: () => openAssignment(i, course) },
    h('div', { class: 'main' },
      h('div', { class: 'title' }, i.name,
        i.kind === 'extra' && h('span', { class: 'badge ec' }, 'Extra credit'),
        i.inPerson && !opts.reason && h('span', { class: 'badge' }, 'No online submission'),
        isEvent && !opts.reason && h('span', { class: 'badge' }, 'Calendar event'),
        i.custom && h('span', { class: 'badge' }, 'Not in Canvas'),
        done && h('span', { class: 'badge done' }, icon('check'), doneLabel)),
      h('div', { class: 'meta' }, h('span', { class: 'code' }, course.code), metaBits.length ? ' · ' + metaBits.join(' · ') : ''),
      notes.map((n) => h('div', { class: 'note' }, n))),
    when,
    icon(isEvent ? 'out' : 'chevron', 'chev'));
  const removeButton = i.custom && h('div', { class: 'side' }, h('button', {
    class: 'btn icon', type: 'button', title: 'Remove this item you added', 'aria-label': `Remove: ${i.name}`,
    onclick: () => { if (confirm(`Remove “${i.name}” from the dashboard?`)) post('/api/custom', { remove: i.id }); },
  }, icon('trash')));
  // The same thing spelled out, for the mouse: a circle alone does not say what it does. The keyboard and screen readers have the circle.
  const markButton = lead.tagName === 'BUTTON' && h('button', { class: 'btn small mark', type: 'button', tabindex: '-1', 'aria-hidden': 'true', onclick: () => markDone(i, !manual) }, manual ? 'Undo' : 'Mark done');
  if (markButton && removeButton) removeButton.prepend(markButton);
  const side = removeButton || (markButton && h('div', { class: 'side' }, markButton));
  return h('div', { class: 'row' + (done ? ' done' : '') + (opts.reason ? ' muted' : '') }, lead, link, side);
}

function banner(kind, ...kids) {
  return h('div', { class: 'banner ' + kind, role: kind === 'bad' ? 'alert' : 'status' }, icon(kind === 'bad' ? 'alert' : 'info'), h('div', {}, ...kids));
}

function emptyState(title, text, neutral) {
  return h('div', { class: 'empty' }, h('div', { class: 'orb' + (neutral ? ' neutral' : '') }, icon(neutral ? 'megaphone' : 'check')), h('b', {}, title), text);
}

function courseChips(m) {
  return data.courses.filter((c) => m.active.has(c.id)).map((c) => {
    const off = hiddenCourses.has(c.id);
    return h('button', {
      class: 'chip' + (off ? ' off' : ''), type: 'button', title: (off ? 'Show ' : 'Hide ') + c.name, 'aria-pressed': String(!off),
      style: `--c:${m.courseById.get(c.id).color}`,
      onclick: () => {
        if (off) hiddenCourses.delete(c.id); else hiddenCourses.add(c.id);
        store.set('cm.hiddenCourses', [...hiddenCourses]);
        render();
      },
    }, h('span', { class: 'sw' }), c.code);
  });
}

function render() {
  const app = document.getElementById('app');
  const banners = document.getElementById('banners');
  banners.replaceChildren();
  if (!data) return;
  app.setAttribute('aria-busy', 'false');

  // Sync status
  const dot = document.getElementById('dot');
  const syncText = document.getElementById('syncText');
  const staleMs = STALE_MS;
  if (data.fetchedAt) {
    const stale = Date.now() - Date.parse(data.fetchedAt) > staleMs;
    dot.className = 'dot' + (data.error ? ' bad' : stale ? ' stale' : '');
    syncText.textContent = `Canvas checked ${ago(data.fetchedAt)}`;
  } else {
    dot.className = 'dot bad';
    syncText.textContent = 'Waiting for first sync';
  }
  // The capsule only has room for the dot; the wording stays one hover away.
  document.getElementById('sync').title = syncText.textContent;

  const canvasLink = () => h('a', { href: data.baseUrl, target: '_blank', rel: 'noopener' }, 'Sign in to Canvas');
  if (data.signedOut) {
    banners.append(banner('bad', 'Chrome is signed out of Canvas. ', canvasLink(),
      ' in Chrome, then press Refresh here.',
      data.fetchedAt ? ` Showing what Canvas said ${ago(data.fetchedAt)}.` : ''));
  } else if (data.error) {
    banners.append(banner('bad', `The last Canvas check failed: ${data.error} `,
      data.fetchedAt ? `Showing what Canvas said ${ago(data.fetchedAt)}.` : ''));
  } else if (data.fetchedAt && Date.now() - Date.parse(data.fetchedAt) > staleMs) {
    banners.append(banner('warn',
      `No update from Canvas since ${ago(data.fetchedAt)}. `,
      'Press Refresh to read Canvas again.'));
  }
  if (markError) banners.append(banner('warn', `Couldn’t save that: ${markError}`));
  if (syncError) banners.append(banner('warn', `Refresh didn’t go through: ${syncError}`));
  for (const w of data.warnings || []) banners.append(banner('warn', `Skipped a course: ${w}`));

  syncChat();
  syncTabs();
  if (data.needsSetup) return renderSetup(app);

  manualDone = new Set(data.manualDone || []);
  const now = Date.now();
  const lists = { overdue: [], upcoming: [], nodate: [], marked: [] };
  const hidden = [];
  const courseById = new Map();
  const eventItems = (data.events || []).map((e) => ({
    id: 'e-' + e.id, courseId: e.courseId, name: e.title, url: e.url, kind: 'event', key: e.key,
    status: 'todo', points: 0, due: e.start, allDay: e.allDay,
  }));
  for (const i of [...data.items, ...eventItems]) {
    const b = bucket(i, now);
    if (!b) continue;
    if (b.hidden) hidden.push({ i, reason: b.hidden });
    else lists[b.list].push(i);
  }
  // Classes you are actually being graded in right now.
  const classIds = new Set([...lists.overdue, ...lists.upcoming, ...lists.nodate, ...lists.marked]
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
  // Only courses that have something to show get a colour and a chip.
  const active = new Set([...classIds, ...lists.upcoming.map((i) => i.courseId), ...hidden.map((x) => x.i.courseId), ...flagged.map((a) => a.courseId)]);
  let n = 0;
  for (const c of data.courses) {
    courseById.set(c.id, { ...c, color: active.has(c.id) ? COLORS[n++ % COLORS.length] : '#8e8e93' });
  }
  addCourses = data.courses.filter((c) => classIds.has(c.id));
  const shown = (i) => !hiddenCourses.has(i.courseId);
  const byDue = (a, b) => (a.due || '').localeCompare(b.due || '') || a.name.localeCompare(b.name);
  const m = { now, staleMs, lists, hidden, courseById, classIds, flagged, active, shown, byDue };

  syncCounts(m);
  const out = view === 'classes' ? viewClasses(m) : view === 'updates' ? viewUpdates(m) : viewTodo(m);

  // Keep the keyboard where it was across the periodic re-render.
  const FOCUSABLE = 'button, a[href], input, select, textarea, summary';
  const at = !viewChanged && app.contains(document.activeElement) ? [...app.querySelectorAll(FOCUSABLE)].indexOf(document.activeElement) : -1;
  app.replaceChildren(...out);
  if (at >= 0) {
    const el = app.querySelectorAll(FOCUSABLE)[at];
    if (el) el.focus({ preventScroll: true });
  }
  if (viewChanged) {
    viewChanged = false;
    app.classList.remove('enter');
    void app.offsetWidth; // restart the transition when views are switched quickly
    app.classList.add('enter');
  }
  if (tour.open) placeTour();
  else if (!store.get('cm.toured', false) && !document.querySelector('dialog[open]')) startTour();
}

function viewTodo(m) {
  const { now, lists, courseById, classIds, shown, byDue } = m;
  const today = new Date(now);
  const overdue = lists.overdue.filter(shown).sort(byDue);
  const upcomingAll = lists.upcoming.filter(shown).sort(byDue);
  const upcoming = upcomingAll.filter((i) => showDone || !isDone(i));
  const nodate = lists.nodate.filter(shown).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const todo = upcomingAll.filter((i) => !isDone(i) && i.kind !== 'event');
  const doneCount = upcomingAll.filter(isDone).length;
  // Everything you marked by hand that is not already visible in the upcoming list.
  const marked = [...lists.marked.filter(shown), ...(showDone ? [] : upcomingAll.filter(isManual))].sort(byDue);

  const out = [];
  const isStale = !data.fetchedAt || Date.now() - Date.parse(data.fetchedAt) > m.staleMs;
  if (data.mode === 'extension' && isStale && !data.signedOut && !extensionHere()) {
    out.push(setupCard('Chrome isn’t sending updates yet'));
  }

  // Greeting, with the one thing to look at next.
  const hour = today.getHours();
  const greeting = hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const next = todo[0];
  const sub = h('p', { class: 'hero-sub' });
  if (overdue.length) sub.append(h('b', {}, `${overdue.length} overdue. `));
  if (next) sub.append('Next up: ', h('b', {}, next.name), `, due ${relative(new Date(next.due), now)}.`);
  else sub.append(overdue.length ? 'Nothing else with a date is left to do.' : 'You’re all caught up. Nothing with a date is left to do.');
  out.push(h('div', { class: 'hero' },
    h('div', { class: 'hero-text' },
      h('div', { class: 'eyebrow' }, fmtLong.format(today)),
      h('p', { class: 'hero-title' }, greeting),
      sub)));

  // Stats count what is still left to do. Each box is also a filter: click it to see only those.
  const picks = {
    overdue: { label: 'Overdue', cls: 'alert', items: overdue },
    today: { label: 'Due today', items: todo.filter((i) => dayDiff(new Date(i.due), today) === 0) },
    week: { label: 'Next 7 days', items: todo.filter((i) => Date.parse(i.due) - now < 7 * DAY) },
    extra: { label: 'Extra credit', cls: 'ec', items: [...todo, ...nodate].filter((i) => i.kind === 'extra') },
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
      onclick: () => { statFilter = on ? null : key; render(); },
    }, h('div', { class: 'n' }, items.length), h('div', { class: 'l' }, label));
  };
  out.push(h('div', { class: 'stats' }, stat('overdue'), stat('today'), stat('week'), stat('extra')));
  const only = pick && new Set(pick.items);
  const inPick = (list) => (only ? list.filter((i) => only.has(i)) : list);
  const overdueShown = inPick(overdue);
  const upcomingShown = inPick(upcoming);
  const nodateShown = inPick(nodate);

  // Filters
  const doneBox = h('input', { type: 'checkbox', role: 'switch', onchange: (e) => { showDone = e.target.checked; store.set('cm.showDone', showDone); render(); } });
  doneBox.checked = showDone;
  out.push(h('div', { class: 'filters' }, courseChips(m), h('span', { class: 'spacer' }),
    pick
      ? h('span', { class: 'only' }, `Only showing: ${pick.label.toLowerCase()}`,
        h('button', { class: 'btn small', type: 'button', onclick: () => { statFilter = null; render(); } }, 'Show everything'))
      : h('label', { class: 'switch' }, doneBox, h('span', { class: 'track' }), `Show completed (${doneCount})`)));

  if (overdueShown.length) {
    out.push(h('section', {},
      h('h2', { class: 'danger' }, 'Overdue', h('span', { class: 'count' }, 'not submitted, Canvas still accepts it')),
      h('div', { class: 'list' }, overdueShown.map((i) => row(i, courseById.get(i.courseId), now, { withDate: true })))));
  }

  const up = h('section', {}, pick
    ? h('h2', {}, pick.label, h('span', { class: 'count' }, `${upcomingShown.length} to do`))
    : h('h2', {}, 'Upcoming', h('span', { class: 'count' }, `${todo.length} to do`)));
  if (!upcomingShown.length) {
    up.append(upcomingAll.length
      ? emptyState('All done', 'Everything with a date is already done.')
      : emptyState('Nothing coming up', 'Nothing graded is coming up in Canvas.'));
  } else {
    const groups = new Map();
    for (const i of upcomingShown) {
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
        h('div', { class: 'list' }, list.map((i) => row(i, courseById.get(i.courseId), now))));
    }
  }
  // A box with nothing dated in it (overdue, or extra credit without dates) has no Upcoming part.
  if (!pick || upcomingShown.length) out.push(up);

  if (nodateShown.length) {
    out.push(h('section', {},
      h('h2', {}, 'No due date', h('span', { class: 'count' }, `${nodateShown.length} not submitted`)),
      h('p', { class: 'hint' }, 'Graded or extra credit, not submitted yet, and the instructor never set a date in Canvas. Where the class states a deadline somewhere else, it is shown on the item. Check the syllabus for the rest.'),
      h('div', { class: 'list' }, nodateShown.map((i) => row(i, courseById.get(i.courseId), now)))));
  }

  if (marked.length && !pick) {
    out.push(h('section', {},
      h('h2', {}, 'Marked done by you', h('span', { class: 'count' }, String(marked.length))),
      h('p', { class: 'hint' }, 'Canvas still shows these as not submitted. They leave this list by themselves once Canvas agrees.'),
      h('div', { class: 'list' }, marked.map((i) => row(i, courseById.get(i.courseId), now, { withDate: true })))));
  }

  // Graded categories with nothing posted: the usual sign of an exam that lives only in the syllabus.
  const gaps = [];
  for (const c of data.courses) {
    if (!classIds.has(c.id) || !shown({ courseId: c.id }) || !c.weighted) continue;
    for (const g of c.groups || []) {
      const covered = data.items.some((i) => i.custom && i.courseId === c.id && i.name.toLowerCase().includes(g.name.toLowerCase()));
      if (g.weight > 0 && g.count === 0 && !covered) gaps.push({ c, g });
    }
  }
  if (gaps.length && !pick) {
    out.push(h('section', {},
      h('h2', {}, 'Not in Canvas yet'),
      h('p', { class: 'hint' }, 'These grade categories count toward your grade but have no assignment, so there is no date to show. Check the syllabus, then add the date.'),
      h('div', { class: 'list' }, gaps.map(({ c, g }) => h('div', { class: 'plain' },
        h('span', { class: 'lead' }, h('span', { class: 'cdot', style: `--c:${courseById.get(c.id).color}` })),
        h('div', { class: 'main' }, h('div', { class: 'title' }, g.name), h('div', { class: 'meta' }, h('span', { class: 'code' }, c.code), ` · ${g.weight}% of grade`)),
        h('a', { class: 'btn small', href: `${c.url}/assignments/syllabus`, target: '_blank', rel: 'noopener' }, 'Syllabus'),
        h('button', { class: 'btn small tint', type: 'button', 'aria-haspopup': 'dialog', 'aria-label': `Add a date for ${c.code} ${g.name}`, onclick: () => openAdd({ courseId: c.id, name: g.name }) }, 'Add date'))))));
  }

  const hid = m.hidden.filter((x) => shown(x.i)).sort((a, b) => byDue(a.i, b.i));
  if (hid.length && !pick) {
    const det = h('details', { class: 'more', ontoggle: (e) => store.set('cm.hiddenOpen', e.target.open) },
      h('summary', {}, icon('chevron', 'chev'), `Not shown above (${hid.length})`),
      h('div', { class: 'list' }, hid.map((x) => row(x.i, courseById.get(x.i.courseId), now, { reason: x.reason, withDate: true }))));
    det.open = store.get('cm.hiddenOpen', false);
    out.push(det);
  }

  out.push(h('footer', {}, h('div', { class: 'tagline' }, `Easel. ${SLOGAN}`), `Canvas is read when you open this page and when you press Refresh. Click an assignment for a quick summary of what to do, its Canvas link and its AI prompt. Click its circle, or Mark done, when you know it is finished. `,
    h('button', { class: 'linkish', type: 'button', onclick: () => startTour() }, 'Take the tour')));
  return out;
}

// ----- The grade Easel calculates itself, from the scores in Canvas and the breakdown in the syllabus. -----
// The syllabus is read once per class (a request each, when the Classes tab shows them); the number itself arrives with every refresh.
const calcTried = new Set(); // class ids already asked for since this page loaded
const calcErrors = new Map(); // class id -> why it could not be read
const calcReading = new Set(); // class ids being read right now, two at a time
const calcOf = (c) => c.calculated || { state: 'no-syllabus' };
const calcWaiting = (c) => calcReading.has(c.id) || (['none', 'stale'].includes(calcOf(c).state) && Boolean(data.chatReady) && !calcTried.has(c.id));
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
        if (!res.ok) throw new Error(res.status === 404 && body.error === 'not found' ? 'Restart Easel to turn on calculated grades.' : body.error || 'Easel refused it.');
        const now = data.courses.find((x) => x.id === c.id); // the data may have been refreshed while this ran
        if (now && body.calculated) now.calculated = body.calculated;
        if (body.error) calcErrors.set(c.id, body.error);
      } catch (err) {
        calcErrors.set(c.id, err instanceof TypeError ? 'Could not reach Easel.' : err.message);
      } finally {
        calcReading.delete(c.id);
        if (view === 'classes') render(); // shows it and starts the next class
      }
    })();
  }
}

const pct = (n) => `${Math.round(n * 10) / 10}%`;
const amount = (n) => Number(Number(n).toFixed(2)).toLocaleString();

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
  const error = calcErrors.get(c.id);
  if (hasCalc && c.score == null) {
    verdict = h('div', { class: 'verdict differs' }, icon('alert'), h('span', {}, 'Canvas shows no grade for this class. The number on the right is Easel’s own calculation, not a grade from Canvas.'));
  } else if (hasCalc) {
    const diff = Math.round((calc.percent - c.score) * 10) / 10;
    verdict = Math.abs(diff) < 0.5
      ? h('div', { class: 'verdict same' }, icon('check'), h('span', {}, 'Easel’s calculation matches the grade in Canvas.'))
      : h('div', { class: 'verdict differs' }, icon('alert'), h('span', {}, `Easel calculates ${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'point' : 'points'} ${diff > 0 ? 'higher' : 'lower'} than Canvas shows. Canvas may not be set up the way the syllabus describes.`));
  } else if (mine) {
    verdict = null;
  } else {
    const why = error ? `Could not calculate a grade: ${error}`
      : calc.state === 'ready' ? 'No calculated grade yet: nothing is graded in the categories the syllabus lists.'
      : calc.state === 'no-breakdown' ? 'No calculated grade: the syllabus does not say how the grade is built.'
      : calc.state === 'no-syllabus' ? 'No calculated grade: there is no syllabus text for this class to take the breakdown from.'
      : !data.chatReady ? 'No calculated grade: reading the syllabus breakdown needs Easel’s AI, set up under AI settings.'
      : 'No calculated grade.';
    verdict = h('div', { class: 'verdict' }, icon('info'), h('span', {}, why, error ? ' ' : null,
      error ? h('button', { class: 'linkish', type: 'button', onclick: () => { calcTried.delete(c.id); calcErrors.delete(c.id); render(); } }, 'Try again') : null));
  }

  let working = null;
  if (calc.categories && calc.categories.length) {
    const unit = (n) => calc.basis === 'points' ? `${amount(n)} pts` : `${amount(n)}%`;
    const result = (k) => k.state === 'missing' ? ['Not in Canvas', true] : k.state === 'waiting' ? ['Not graded yet', true] : k.state === 'unclear' ? ['Not counted', true]
      : k.extra ? [`+${amount(k.adds)}`, false] : [pct(k.percent), false];
    working = h('details', { class: 'calc', ontoggle: (e) => store.set('cm.calc.' + c.id, e.target.open), open: store.get('cm.calc.' + c.id, false) },
      h('summary', {}, icon('chevron', 'chev'), 'How Easel calculated it'),
      h('div', {}, 'Your graded scores from Canvas, weighted the way the syllabus says. ',
        calc.gradedWeight < calc.totalWeight ? `Only what has a score counts so far: ${unit(calc.gradedWeight)} of the ${unit(calc.totalWeight)}.` : 'Every category has scores.'),
      h('ul', { class: 'calc-rows' }, calc.categories.map((k) => {
        const [text, off] = result(k);
        const detail = [];
        if (k.state === 'graded') detail.push(`${amount(k.earned)} of ${amount(k.possible)} points${k.graded > 1 ? ` across ${k.graded} scores` : ''}`);
        if (k.dropped) detail.push(`lowest ${k.dropped} dropped`);
        if (k.state === 'unclear') detail.push('bonus points Easel cannot place in the grade');
        if (k.note) detail.push(k.note);
        return h('li', {},
          h('span', {}, k.name, k.extra ? h('span', { class: 'badge ec' }, 'Extra credit') : null),
          h('span', { class: 'w' }, k.weight ? unit(k.weight) : ''),
          h('span', { class: 'r' + (off ? ' off' : '') }, text),
          detail.length ? h('span', { class: 'd' }, detail.join(' · ')) : null);
      })),
      (calc.notes || []).length ? h('div', {}, 'Also in the syllabus, and not part of this number:') : null,
      (calc.notes || []).length ? h('ul', { class: 'keylines', style: 'color:inherit' }, calc.notes.map((n) => h('li', {}, n))) : null,
      h('div', { class: 'ai-note', style: 'margin-top:8px' }, icon('sparkle'), h('span', {},
        'Easel’s AI read the breakdown from the syllabus and matched it to your gradebook; the arithmetic is Easel’s. Check it against the syllabus before relying on it.',
        calc.state === 'stale' ? ' The syllabus or gradebook has changed since; it is being read again.' : '')));
  }
  return [h('div', { class: 'grades' }, canvas, mine), verdict, working];
}

// ----- What it takes: the scores needed on what is still ungraded to finish at a chosen grade. -----
const targets = new Map(Object.entries(store.get('cm.targets', {}))); // class id -> the percentage you are aiming for
// curve[n] is the final grade if everything left comes in at n percent.
function needFor(curve, target) {
  if (curve[0] >= target) return { secured: true };
  if (curve[100] < target) return { out: true };
  const n = curve.findIndex((v) => v >= target);
  const lo = curve[n - 1], hi = curve[n];
  return { need: Math.ceil((hi > lo ? n - 1 + (target - lo) / (hi - lo) : n) * 10) / 10 };
}
function needBlock(c, course) {
  const calc = calcOf(c);
  const ahead = calc.outlook;
  if (calc.percent == null || !ahead || !ahead.curve || !ahead.curve.length) return null;
  const { curve } = ahead;
  // The syllabus's own letter cutoffs when it gives them; otherwise plain percentages, not invented letters.
  const scale = (calc.scale || []).length ? calc.scale.map((x) => ({ label: x.letter, percent: x.min })) : [90, 80, 70].map((x) => ({ label: `${x}%`, percent: x, plain: true }));
  // From the top down to the first grade that is already safe; grades above what full marks can reach are left to one line.
  let rows = [];
  for (const t of scale) {
    const r = { ...t, ...needFor(curve, t.percent) };
    rows.push(r);
    if (r.secured) break;
  }
  const firstOpen = rows.findIndex((r) => !r.out);
  if (firstOpen > 1) rows = rows.slice(firstOpen - 1);
  rows = rows.slice(0, 6);

  const saved = Number(targets.get(String(c.id)));
  const fallback = (rows.find((r) => r.need != null) || rows[0]).percent;
  const aim = Number.isFinite(saved) && saved > 0 ? saved : fallback;
  const picked = rows.find((r) => r.percent === aim);
  const result = needFor(curve, aim);
  const name = picked && !picked.plain ? `${/^[AF]/.test(picked.label) ? 'an' : 'a'} ${picked.label} (${pct(aim)})` : pct(aim);
  const choose = (value) => {
    if (value == null) targets.delete(String(c.id)); else targets.set(String(c.id), value);
    store.set('cm.targets', Object.fromEntries(targets));
    render();
  };
  const other = h('input', { type: 'number', min: '1', max: '110', step: '0.5', inputmode: 'decimal', placeholder: '%', 'aria-label': `Other target for ${c.code}, in percent`,
    onchange: (e) => { const v = Number(e.target.value); choose(e.target.value !== '' && v > 0 && v <= 110 ? v : null); } });
  if (!picked) other.value = String(aim);

  const itemOf = new Map(data.items.map((i) => [String(i.id), i]));
  const left = ahead.remaining.map((r) => ({ ...r, item: itemOf.get(String(r.id)) }))
    .sort((a, b) => String((a.item && a.item.due) || '9').localeCompare(String((b.item && b.item.due) || '9')) || a.name.localeCompare(b.name));
  const points = (p) => result.need != null ? `${amount(Math.ceil(p * result.need) / 100)} of ${amount(p)}` : result.secured ? 'any score' : `over ${amount(p)}`;
  const count = left.length + ahead.unposted.length;
  const now = Date.now();
  return h('div', { class: 'need' },
    h('div', { class: 'cap' }, 'What you need'),
    h('div', { class: 'lede' }, 'The average you need on everything still ungraded to finish at each grade. Pick one to see it per assignment.'),
    h('ul', { class: 'targets' }, rows.map((r) => h('li', {}, h('button', { class: 'target', type: 'button', 'aria-pressed': String(r.percent === aim), onclick: () => choose(r.percent) },
      h('span', { class: 'l' }, r.label), h('span', { class: 'c' }, r.plain ? '' : pct(r.percent)),
      r.secured ? h('span', { class: 'r ok' }, 'Already secured') : r.out ? h('span', { class: 'r off' }, 'Out of reach') : h('span', { class: 'r' }, `${amount(r.need)}% average`))))),
    h('label', { class: 'other' }, 'Other target', other, '%'),
    h('p', { class: 'answer' },
      result.secured ? [h('b', {}, `You have ${name} secured.`), ` Zeros on everything left would still leave you at ${pct(curve[0])}.`]
        : result.out ? [h('b', {}, `${name[0].toUpperCase() + name.slice(1)} is out of reach.`), ` Full marks on everything left gets you to ${pct(curve[100])}.`]
        : count === 1
          // One thing left: say which, and in its own points.
          ? ['To finish with ', h('b', {}, name), ', you need ', h('b', {}, left.length ? `${points(left[0].points)} points` : `${amount(result.need)}%`), ` (${amount(result.need)}%) on `, h('b', {}, (left[0] || ahead.unposted[0]).name), '.']
          : ['To finish with ', h('b', {}, name), ', you need to average ', h('b', {}, `${amount(result.need)}%`), ` on the ${count} things left.`]),
    count ? h('details', { class: 'calc', ontoggle: (e) => store.set('cm.need.' + c.id, e.target.open), open: store.get('cm.need.' + c.id, false) },
      h('summary', {}, icon('chevron', 'chev'), `On each assignment (${count})`),
      h('ul', { class: 'calc-rows need-rows' },
        left.slice(0, 40).map((r) => {
          const i = r.item;
          const when = !i ? null : i.status === 'submitted' ? 'handed in, not graded yet' : i.due ? `due ${fmtShortTime.format(new Date(i.due))}${Date.parse(i.due) < now ? ' · past due' : ''}` : 'no date';
          const cells = [h('span', {}, r.name), h('span', { class: 'r' }, points(r.points)), h('span', { class: 'd' }, [r.category, when].filter(Boolean).join(' · '))];
          return h('li', {}, i ? h('button', { class: 'row-btn', type: 'button', title: 'What it is and what to do', 'aria-haspopup': 'dialog', onclick: () => openAssignment(i, course) }, cells) : cells);
        }),
        ahead.unposted.map((k) => h('li', {}, h('span', {}, k.name), h('span', { class: 'r' }, result.need != null ? `${amount(result.need)}%` : result.secured ? 'any score' : 'over 100%'),
          h('span', { class: 'd' }, `${calc.basis === 'points' ? `${amount(k.weight)} pts` : `${amount(k.weight)}%`} of the grade · not in Canvas yet`))))) : null,
    h('div', { class: 'ai-note' }, icon('sparkle'), h('span', {},
      `Built on Easel’s calculation above, not on Canvas’s grade. It assumes the same percentage on everything left, counts work that is handed in but not graded as left, and does not count on extra credit. Zeros on all of it: ${pct(curve[0])}. Full marks: ${pct(curve[100])}.`)));
}

function viewClasses(m) {
  const classes = data.courses.filter((c) => m.classIds.has(c.id));
  const out = [h('h2', { class: 'page-title' }, 'Classes'),
    h('p', { class: 'page-sub' }, 'The grade Canvas reports, next to the grade Easel calculates from your scores and the syllabus’s own breakdown.')];
  if (!classes.length) {
    out.push(emptyState('No classes yet', 'Classes appear here once Canvas lists something graded in them.', true));
    return out;
  }
  out.push(h('div', { class: 'cards' }, classes.map((c) => {
    const course = m.courseById.get(c.id);
    const groups = c.groups || [];
    const link = (path, label) => h('a', { class: 'btn small', href: `${c.url}/${path}`, target: '_blank', rel: 'noopener' }, label);
    return h('div', { class: 'card' },
      h('div', { style: 'min-width:0' },
        h('div', { class: 'code' }, h('span', { class: 'cdot', style: `--c:${course.color}` }), c.code, c.isNew && h('span', { class: 'badge new', style: 'margin:0' }, 'New')),
        h('div', { class: 'name' }, c.name)),
      gradeBlock(c),
      needBlock(c, course),
      groups.length ? h('div', { class: 'cap' }, 'Categories in Canvas') : null,
      groups.length ? h('ul', { class: 'weights' }, groups.map((g) => h('li', { class: g.weight > 0 && g.count === 0 ? 'gap' : '' },
        h('span', {}, g.name, g.dropLowest ? ` (lowest ${g.dropLowest} dropped)` : '', g.weight > 0 && g.count === 0 ? ' · nothing posted' : ''),
        h('span', { class: 'w' }, g.weight != null ? `${g.weight}%` : plural(g.count, 'item'))))) : null,
      !c.weighted && groups.length ? h('div', { class: 'name', style: 'margin-top:8px' }, 'Canvas shows no category weights for this class; see the syllabus.') : null,
      h('div', { class: 'links' }, link('assignments/syllabus', 'Syllabus'), link('grades', 'Grades'), link('announcements', 'Announcements'), link('modules', 'Modules')),
      syllabusBlock(c));
  })));
  wantCalculated(classes);
  return out;
}

function viewUpdates(m) {
  const { courseById, shown } = m;
  const out = [h('h2', { class: 'page-title' }, 'Updates'),
    h('p', { class: 'page-sub' }, 'Instructors often announce deadlines that never make it into the assignment list. Each one is summarized here; click it to read the full announcement in Canvas.'),
    h('div', { class: 'filters' }, courseChips(m))];

  const anns = (showAllAnnouncements ? data.announcements || [] : m.flagged).filter(shown).slice(0, showAllAnnouncements ? 60 : 12);
  const annTotal = (data.announcements || []).filter(shown).length;
  const pick = (all) => () => { showAllAnnouncements = all; store.set('cm.allAnnouncements', all); render(); };
  const toggle = h('div', { class: 'seg end', role: 'group', 'aria-label': 'Which announcements to show', style: `--n:2;--i:${showAllAnnouncements ? 1 : 0}` },
    h('span', { class: 'seg-thumb', 'aria-hidden': 'true' }),
    h('button', { type: 'button', 'aria-pressed': String(!showAllAnnouncements), onclick: pick(false) }, 'With dates'),
    h('button', { type: 'button', 'aria-pressed': String(showAllAnnouncements), onclick: pick(true) }, `All ${annTotal}`));
  out.push(h('section', {},
    h('h2', {}, 'Announcements', h('span', { class: 'count' }, showAllAnnouncements ? 'last 3 weeks, every course' : 'that mention a date'), annTotal ? toggle : null),
    anns.length
      ? h('div', { class: 'list' }, anns.map((a) => {
          const course = courseById.get(a.courseId);
          const summary = annSummaryOf(a);
          let body;
          if (summary) body = h('div', { class: 'note ai' }, icon('sparkle'), h('span', {}, summary));
          else if (annWaiting(a)) body = h('div', { class: 'note' }, h('span', { class: 'sr' }, 'Writing a summary…'), h('div', { class: 'sk-line', style: 'width:88%' }), h('div', { class: 'sk-line', style: 'width:56%' }));
          else {
            // No summary to show: quote the lines that mention a date, as before.
            const quoted = (a.mentions || []).filter((t) => t !== a.title);
            body = quoted.length ? quoted.map((t) => h('div', { class: 'note' }, `“${t}”`)) : a.snippet ? h('div', { class: 'note' }, a.snippet) : null;
          }
          return h('div', { class: 'row muted' },
            h('span', { class: 'lead' }, h('span', { class: 'cdot', style: `--c:${course.color}` })),
            h('a', { class: 'link', href: a.url, target: '_blank', rel: 'noopener', title: 'Read the full announcement in Canvas' },
              h('div', { class: 'main' },
                h('div', { class: 'title' }, a.title),
                h('div', { class: 'meta' }, h('span', { class: 'code' }, course.code), a.postedAt ? ` · ${ago(a.postedAt)}` : ''),
                body),
              icon('out', 'chev')));
        }))
      : emptyState('Nothing to flag', annTotal ? 'No recent announcement mentions a date.' : 'No announcements in the last 3 weeks.', true),
    anns.some(annSummaryOf) ? h('div', { class: 'ai-note' }, icon('sparkle'), 'Summaries are written by AI from the announcement text. Click one to read it in full.') : null));
  wantAnnSummaries(anns);

  const log = (data.activity || []).filter((a) => a.courseId == null || shown({ courseId: a.courseId }));
  if (log.length) {
    out.push(h('section', {},
      h('h2', {}, 'Activity'),
      h('p', { class: 'hint' }, 'New classes, and every syllabus read or changed. Syllabi are re-checked once a day.'),
      h('div', { class: 'list' }, log.slice(0, 15).map((a) => h('div', { class: 'logrow' },
        h('span', { class: 'at' }, fmtShortTime.format(new Date(a.at))), h('span', {}, a.message))))));
  }
  return out;
}

// ----- Announcement summaries: asked for a few at a time when the Updates tab shows them, then kept by the monitor. -----
const annSummaries = new Map(); // id -> summary written since this page loaded (the next data refresh carries them too)
const annTried = new Set(); // ids already asked for, so a failure is not asked again and again
let annBusy = false;
let annOff = false; // summaries cannot be written right now
const annSummaryOf = (a) => a.summary || annSummaries.get(String(a.id)) || null;
const annWaiting = (a) => !annSummaryOf(a) && Boolean(data.chatReady) && !annOff && !annTried.has(String(a.id));
async function wantAnnSummaries(list) {
  if (annBusy) return;
  const ids = list.filter(annWaiting).slice(0, 8).map((a) => String(a.id));
  if (!ids.length) return;
  annBusy = true;
  try {
    const res = await easelFetch('/api/summaries/announcements', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
    const body = await res.json();
    if (!res.ok || body.unavailable) annOff = true;
    for (const [id, text] of Object.entries(body.summaries || {})) annSummaries.set(id, text);
  } catch {
    annOff = true;
  } finally {
    for (const id of ids) annTried.add(id);
    annBusy = false;
    if (view === 'updates') render(); // shows what arrived and asks for the next few
  }
}

// How much of the class's modules and files Ask Easel can read.
function materialsLine(c) {
  const m = c.materials;
  if (!m) return h('div', {}, 'Modules and files for Ask Easel: not read in this version yet.');
  const files = m.readable ? `${m.read} of ${m.readable} documents read${m.pending ? `, ${m.pending} still downloading` : ''}` : 'no documents to read';
  return h('div', {}, h('b', {}, 'Modules for Ask Easel'), ` ${m.modules} ${m.modules === 1 ? 'module' : 'modules'} · ${files} · checked ${ago(m.checkedAt)}`);
}

function syllabusBlock(c) {
  const sy = c.syllabus;
  if (!sy) return h('div', { class: 'syl' }, h('div', {}, 'Syllabus not read yet. It is read right after a sync; press Refresh if it does not appear.'), materialsLine(c));
  const thin = sy.chars < 400;
  return h('div', { class: 'syl' + (thin ? ' warn' : '') },
    thin
      ? h('div', {}, 'Canvas has almost no syllabus text for this class. It may be handed out elsewhere or live in an outside tool.')
      : h('div', {}, h('b', {}, 'Syllabus logged'), ` ${fmtShortTime.format(new Date(sy.readAt))} · ${sy.chars.toLocaleString()} characters`),
    sy.sources.length ? h('div', {}, 'From: ' + sy.sources.join(', ')) : null,
    sy.problems.map((p) => h('div', { class: 'warn' }, `Could not read ${p}`)),
    h('div', {}, h('a', { href: `syllabus.html?id=${c.id}`, target: '_blank', rel: 'noopener' }, 'Read the logged text'),
      ` · checked ${ago(sy.checkedAt)}`),
    materialsLine(c),
    sy.highlights.length ? h('details', { ontoggle: (e) => store.set('cm.syl.' + c.id, e.target.open), open: store.get('cm.syl.' + c.id, false) },
      h('summary', {}, icon('chevron', 'chev'), `Dates and grading lines found (${sy.highlights.length})`),
      h('ul', { class: 'keylines' }, sy.highlights.map((line) => h('li', {}, line)))) : null);
}

// ----- Add something Canvas doesn't list. Built once so what you typed survives the periodic re-render. -----
let addSheet = null;
function openAdd(prefill = {}) {
  if (!addSheet) {
    const name = h('input', { id: 'add-name', name: 'name', placeholder: 'Final exam', required: true, maxlength: '200', autocomplete: 'off' });
    const course = h('select', { id: 'add-course', name: 'course' });
    const kind = h('select', { id: 'add-kind', name: 'kind' }, h('option', { value: 'graded' }, 'Graded'), h('option', { value: 'extra' }, 'Extra credit'));
    const when = h('input', { id: 'add-when', name: 'when', type: 'datetime-local', 'aria-describedby': 'add-when-help' });
    const error = h('div', { class: 'form-error', role: 'alert', hidden: true });
    const submit = h('button', { class: 'btn primary', type: 'submit' }, 'Add');
    const dialog = h('dialog', { class: 'sheet narrow', 'aria-labelledby': 'add-title' });
    const form = h('form', { class: 'form', onsubmit: async (e) => {
      e.preventDefault();
      submit.disabled = true; submit.textContent = 'Adding…';
      const ok = await post('/api/custom', {
        name: name.value, courseId: Number(course.value), kind: kind.value,
        due: when.value ? new Date(when.value).toISOString() : null,
      });
      submit.disabled = false; submit.textContent = 'Add';
      if (ok) { name.value = ''; when.value = ''; dialog.close(); return; }
      error.textContent = `Couldn’t add that: ${markError}`;
      error.hidden = false;
      markError = null; // shown here, next to the form, instead of behind the sheet
      render();
    } },
      h('div', { class: 'field' }, h('label', { for: 'add-name' }, 'What is it?'), name),
      h('div', { class: 'two' },
        h('div', { class: 'field' }, h('label', { for: 'add-course' }, 'Class'), course),
        h('div', { class: 'field' }, h('label', { for: 'add-kind' }, 'Type'), kind)),
      h('div', { class: 'field' }, h('label', { for: 'add-when' }, 'Due'), when,
        h('div', { class: 'help', id: 'add-when-help' }, 'Leave empty if there is no date yet.')),
      error,
      h('div', { class: 'form-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Cancel'), submit));
    dialog.append(
      h('div', { class: 'sheet-head' },
        h('div', { class: 'spacer' }, h('h2', { id: 'add-title' }, 'Add item'),
          h('p', { class: 'hint' }, 'For an exam or deadline that only exists in the syllabus or an announcement. It stays on your list until you remove it.'))),
      h('div', { class: 'sheet-body' }, form));
    document.body.append(dialog);
    addSheet = { dialog, name, course, error };
  }
  const { dialog, name, course, error } = addSheet;
  const keep = prefill.courseId != null ? String(prefill.courseId) : course.value;
  course.replaceChildren(...addCourses.map((c) => h('option', { value: String(c.id) }, c.code)));
  if (keep) course.value = keep;
  if (prefill.name) name.value = prefill.name;
  error.hidden = true;
  if (!dialog.open) dialog.showModal();
  name.focus();
  name.select();
}

// ----- First run: which Canvas? -----
// Nothing is known until the student says where their Canvas is. The address is checked
// for shape, Chrome is asked for permission to read that one site when it is not at
// instructure.com, and the site is asked whether it answers like Canvas, before it is kept.
let setupBusy = false;
const CANVAS_EXAMPLE = 'https://yourschool.instructure.com';
const HOW_TO_COPY = `Open Canvas in another tab, copy the link from the bar at the top of that tab, and paste it here. It looks like ${CANVAS_EXAMPLE}.`;
async function connectCanvas(input, say) {
  const typed = String(input || '').trim();
  // A login typed where the link goes. An email would otherwise pass as an address ("name@school.edu" reads as the site school.edu).
  if (typed.includes('@')) return say(`That looks like an email or a login. Easel never asks for your Canvas username or password: it only needs the link to your Canvas. ${HOW_TO_COPY}`);
  const canvas = canvasFromInput(typed);
  if (!canvas) return say(`That is not a link. Easel needs the link to your Canvas, not your username or password. ${HOW_TO_COPY}`);
  const origins = [canvas + '/*'];
  const host = new URL(canvas).host;
  // Chrome only asks in answer to a click, which this is.
  const allowed = (await chrome.permissions.contains({ origins }).catch(() => false)) || (await chrome.permissions.request({ origins }).catch(() => false));
  if (!allowed) return say(`Chrome did not allow Easel to read ${host}, so nothing was read. Press the button again to allow it.`);
  say(`Checking ${host}…`, true);
  const isCanvas = await looksLikeCanvas(canvas);
  if (isCanvas === null) return say(`Could not reach ${host}. This box needs the link to your Canvas, not a username. ${HOW_TO_COPY}`);
  if (!isCanvas) return say(`${host} is not Canvas. Go to the Canvas page that lists your classes, copy the link from the bar at the top of that tab, and paste it here.`);
  const res = await easelFetch('/api/canvas', { method: 'POST', body: JSON.stringify({ canvas }) });
  if (!res.ok) return say((await res.json()).error || 'Could not keep that address.');
  data = await res.json();
  render();
  load(true);
}

// ----- Marking done by hand, with a way back -----
let toastTimer = null;
function toast(text, actionLabel, action) {
  const old = document.querySelector('.toast');
  if (old) old.remove();
  clearTimeout(toastTimer);
  const el = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' }, h('span', {}, text),
    actionLabel ? h('button', { type: 'button', onclick: () => { el.remove(); action(); } }, actionLabel) : null);
  document.body.append(el);
  toastTimer = setTimeout(() => el.remove(), 6000);
}
async function markDone(i, done) {
  const ok = await setMark(i.id, done);
  if (ok) toast(done ? `Marked done: ${i.name}` : `Back on your list: ${i.name}`, done ? 'Undo' : null, () => markDone(i, false));
  return ok;
}

// ----- First time here: what Easel is, then a short walk around the page -----
const SLOGAN = 'The tool that holds up your Canvas.';
function welcome() {
  const point = (name, title, text) => h('div', { class: 'point' }, h('div', { class: 'orb' }, icon(name)), h('b', {}, title), h('span', {}, text));
  return h('div', { class: 'welcome' },
    h('span', { class: 'glyph', 'aria-hidden': 'true' }, icon('easel')),
    h('h2', {}, 'Welcome to Easel'),
    h('p', { class: 'tag' }, SLOGAN),
    h('p', { class: 'lede' }, 'Canvas spreads your work over modules, calendars, announcements and gradebooks. Easel clears away the clutter and shows you what really needs to get done.'),
    h('div', { class: 'points' },
      point('check', 'Only what counts', 'Graded and extra-credit work from every class, by day. Optional and 0-point items stay out of the way.'),
      point('calendar', 'The dates Canvas buries', 'Deadlines that only show up in a syllabus or an announcement are pointed out, and you can add your own.'),
      point('lock', 'Read-only and yours', 'Easel reads Canvas with the login you already have. It never changes anything there, and what it reads is kept on this computer.')));
}

const TOUR_STEPS = [
  { title: 'Welcome to Easel', text: `${SLOGAN} This page clears away the clutter of Canvas and shows what really needs to get done. A quick look at where things are:` },
  { at: () => document.querySelector('#app section .list'), title: 'Only what counts',
    text: 'Graded and extra-credit work from every class, sorted by day. Optional and 0-point items are kept out of the way under “Not shown above” at the bottom.' },
  { at: () => { const b = document.querySelector('#app button.check'); return b && b.closest('.row'); }, title: 'Done already? Mark it',
    text: 'If you know something is finished and Canvas has not caught up, click its circle or “Mark done”. It counts as done from then on, and one more click puts it back.' },
  { at: () => { const b = document.querySelector('#app .row button.link'); return b && b.closest('.row'); }, title: 'Open an assignment',
    text: 'Click one to see what it is, what it is worth, how to hand it in, and a link straight to it in Canvas.' },
  { at: () => document.getElementById('tabs'), fixed: true, title: 'Classes and Updates',
    text: 'Classes has your grade in each class and what you need on what is left to get an A. Updates picks out the announcements that mention deadlines.' },
  { at: () => [document.getElementById('add'), document.getElementById('ask')], fixed: true, title: 'Add and ask',
    text: 'Add item is for an exam or deadline Canvas does not list. Ask Easel answers questions about your classes. That is all: “Take the tour” at the foot of this page shows this again.' },
];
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
  ui.title.textContent = step.title;
  ui.text.textContent = step.text;
  ui.count.textContent = `${n + 1} of ${steps.length}`;
  ui.back.hidden = n === 0;
  ui.next.textContent = n === steps.length - 1 ? 'Done' : n === 0 ? 'Show me' : 'Next';
  const box = step.fixed ? null : tourBox(step);
  if (box && (box.top < 90 || box.bottom > window.innerHeight - 240)) window.scrollTo(0, Math.max(0, window.scrollY + box.top - 150));
  placeTour();
  // Once more when the top bar has finished changing shape.
  setTimeout(placeTour, 80);
  setTimeout(placeTour, 600);
  ui.next.focus();
}
function endTour() {
  if (!tour.open) return;
  tour.open = false;
  store.set('cm.toured', true);
  window.removeEventListener('scroll', placeTour);
  window.removeEventListener('resize', placeTour);
  tour.ui.root.remove();
  tour.ui = null;
  document.getElementById('tab-todo').focus();
}
function startTour() {
  if (tour.open || !data || data.needsSetup) return;
  tour.open = true;
  if (view !== 'todo') setView('todo');
  window.scrollTo(0, 0);
  // A step whose subject is not on the page (nothing to mark done, say) is left out.
  tour.steps = TOUR_STEPS.filter((s) => !s.at || tourBox(s));
  const ui = {};
  ui.title = h('h2', { id: 'tour-title' });
  ui.text = h('p', { id: 'tour-text' });
  ui.count = h('span', { class: 'count' });
  ui.skip = h('button', { class: 'linkish', type: 'button', onclick: endTour }, 'Skip');
  ui.back = h('button', { class: 'btn', type: 'button', onclick: () => showTourStep(tour.n - 1) }, 'Back');
  ui.next = h('button', { class: 'btn primary', type: 'button', onclick: () => (tour.n === tour.steps.length - 1 ? endTour() : showTourStep(tour.n + 1)) }, 'Next');
  ui.hole = h('div', { class: 'tour-hole', 'aria-hidden': 'true' });
  ui.card = h('div', { class: 'tour-card' }, ui.title, ui.text, h('div', { class: 'tour-foot' }, ui.count, ui.skip, ui.back, ui.next));
  ui.root = h('div', { class: 'tour', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tour-title', 'aria-describedby': 'tour-text',
    onkeydown: (e) => {
      if (e.key === 'Escape') return endTour();
      if (e.key === 'ArrowRight' && tour.n < tour.steps.length - 1) return showTourStep(tour.n + 1);
      if (e.key === 'ArrowLeft' && tour.n > 0) return showTourStep(tour.n - 1);
      if (e.key !== 'Tab') return;
      // The keyboard stays with the card while it is up.
      const stops = [ui.skip, ui.back, ui.next].filter((b) => !b.hidden);
      const here = stops.indexOf(document.activeElement);
      e.preventDefault();
      stops[(here + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
    } }, ui.hole, ui.card);
  tour.ui = ui;
  document.body.append(ui.root);
  window.addEventListener('scroll', placeTour, { passive: true });
  window.addEventListener('resize', placeTour);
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

function setupCard(title) {
  const input = h('input', { id: 'setup-canvas', name: 'canvas', type: 'text', inputmode: 'url', placeholder: CANVAS_EXAMPLE, autocomplete: 'off', spellcheck: 'false', required: true, 'aria-describedby': 'setup-help' });
  const note = h('div', { class: 'form-error', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn primary', type: 'submit' }, 'Read my Canvas');
  const say = (text, working) => {
    note.textContent = text;
    note.hidden = false;
    note.className = working ? 'help' : 'form-error';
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
    }
  };
  // Filled in when Canvas is found open in another tab, and again each time this tab is come back to.
  const found = h('div', { class: 'found', hidden: true });
  const card = h('div', { class: 'setup', id: 'setup' },
    h('h2', {}, title),
    h('p', { class: 'lede' }, 'Easel needs one thing from you: the link to your Canvas. It never asks for your Canvas username or password. It reads with the login this Chrome already has, never changes anything in Canvas, and keeps what it reads on this computer.'),
    found,
    h('ol', {},
      h('li', {}, h('b', {}, 'Open Canvas in another tab'), ' and sign in, the way you normally get to your classes.'),
      h('li', {}, h('b', {}, 'Copy the link'), ' from the bar at the top of that tab. It looks like ', h('code', {}, CANVAS_EXAMPLE), '.'),
      h('li', {}, h('b', {}, 'Paste it below'), ' and press Read my Canvas.')),
    h('form', { class: 'form', style: 'margin-top:20px', onsubmit: (e) => {
      e.preventDefault();
      connect(input.value);
    } },
      h('div', { class: 'field' }, h('label', { for: 'setup-canvas' }, 'Link to your Canvas'), input,
        h('div', { class: 'help', id: 'setup-help' }, 'The link, not your username or password. Any Canvas page works: your dashboard, a class, an assignment.')),
      note,
      h('div', { class: 'form-actions' }, submit)));
  const look = async () => {
    if (!card.isConnected) return window.removeEventListener('focus', look);
    const sites = await openCanvasTabs();
    found.replaceChildren(...(sites.length ? [
      h('span', {}, 'Canvas is open in another tab. No need to copy anything:'),
      ...sites.map((site) => h('button', { class: 'btn primary', type: 'button', onclick: () => { input.value = site; connect(site); } }, `Use ${new URL(site).host}`)),
    ] : []));
    found.hidden = !sites.length;
  };
  window.addEventListener('focus', look);
  setTimeout(look, 0);
  return card;
}

function renderSetup(app) {
  // The address is known and the first read is under way, or did not work (the banner above says why).
  if (data.baseUrl) {
    const host = new URL(data.baseUrl).host;
    app.replaceChildren(h('div', { class: 'setup' },
      h('h2', {}, data.error ? `Could not read ${host} yet` : `Reading ${host}…`),
      h('p', { class: 'lede' }, data.error
        ? 'Make sure this Chrome is signed in to Canvas, then press Refresh. What Easel reads is kept in this browser only.'
        : 'This takes a few seconds. The page fills in by itself.'),
      h('div', { class: 'status' }, data.error ? null : h('span', { class: 'pulse' }),
        h('button', { class: 'linkish', type: 'button', onclick: async () => {
          data = await (await easelFetch('/api/canvas', { method: 'POST', body: JSON.stringify({ canvas: null }) })).json();
          render();
        } }, 'Use a different Canvas address'))));
    return;
  }
  // Drawn once and then left alone, so a refresh of the page's data does not wipe what is being typed.
  if (app.querySelector('#setup')) return;
  app.replaceChildren(welcome(), setupCard('Connect Easel to your Canvas'));
  app.querySelector('#setup-canvas').focus();
}

// ----- Ask Easel: questions answered by the AI the student connected (Claude or ChatGPT), from the data on this page -----
const chat = { open: store.get('cm.chatOpen', false), sessionId: null, messages: [], busy: false, abort: null, ui: null };
{
  const saved = store.get('cm.chat', null);
  if (saved && Array.isArray(saved.messages)) {
    chat.sessionId = typeof saved.sessionId === 'string' ? saved.sessionId : null;
    chat.messages = saved.messages.filter((m) => m && typeof m.text === 'string' && (m.text || m.error)).slice(-60);
  }
}
const saveChat = () => store.set('cm.chat', {
  sessionId: chat.sessionId,
  messages: chat.messages.slice(-60).map(({ role, text, error, stopped }) => ({ role, text, error, stopped })),
});

// Answers arrive as light Markdown. Built as DOM nodes, never as HTML, and only Canvas links become links.
function mdLink(label, url) {
  if (!data || !data.baseUrl || !url.startsWith(data.baseUrl + '/')) return label === url ? url : `${label} (${url})`;
  return h('a', { href: url, target: '_blank', rel: 'noopener', title: 'Open in Canvas' }, label === url ? 'Open in Canvas' : label.replace(/[*`]/g, ''));
}
function mdInline(text) {
  const out = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>)\]]+)|(?<![\w*])\*([^*\s][^*]*?)\*(?![\w*])/g;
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
    out.push(h('p', {}, para.flatMap((line, i) => [i ? h('br', {}) : null, ...mdInline(line)])));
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

function fillAnswer(el, m) {
  const kids = mdBlocks(m.text);
  if (m.pending && m.status) kids.push(h('div', { class: 'status' }, h('span', { class: 'pulse' }), m.status + '…'));
  if (m.stopped) kids.push(h('div', { class: 'status' }, 'Stopped.'));
  if (m.error) kids.push(h('div', { class: 'err' }, m.error));
  el.replaceChildren(...kids);
}

function chatSuggestions() {
  return ['What’s due this week?', 'What should I work on first?', 'How are my grades, and what could still change them?', 'Is there any extra credit I can still do?'];
}

function buildChat() {
  const ui = {};
  ui.ask = document.getElementById('ask'); // lives in the top bar
  ui.ask.addEventListener('click', () => setChatOpen(!chat.open));
  ui.log = h('div', { class: 'chat-log', 'aria-live': 'polite' });
  ui.input = h('textarea', {
    rows: '1', placeholder: 'Ask about your classes…', 'aria-label': 'Your question', maxlength: '6000',
    oninput: () => { ui.input.style.height = 'auto'; ui.input.style.height = Math.min(ui.input.scrollHeight + 2, 140) + 'px'; },
    onkeydown: (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); ui.form.requestSubmit(); }
    },
  });
  ui.send = h('button', { class: 'btn primary send', type: 'submit', 'aria-label': 'Send' }, icon('arrowUp'));
  ui.form = h('form', { class: 'chat-form', onsubmit: (e) => {
    e.preventDefault();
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
  ui.panel = h('div', { class: 'chat', role: 'dialog', 'aria-label': 'Ask Easel about your classes', hidden: true,
    onkeydown: (e) => { if (e.key === 'Escape') setChatOpen(false); } },
    h('div', { class: 'chat-head' },
      h('div', { class: 't' }, 'Ask Easel', h('span', { class: 's' }, 'Answers from your Canvas data')),
      ui.fresh,
      h('button', { class: 'btn icon', type: 'button', 'aria-label': 'Close chat', title: 'Close', onclick: () => setChatOpen(false) }, icon('x'))),
    ui.log, ui.form,
    // Said wherever answers come out of the student's ChatGPT plan, with the way to its limits.
    ui.plan = h('div', { class: 'chat-plan', hidden: true }, 'Using ChatGPT plan · ', ui.usage = h('a', { target: '_blank', rel: 'noopener' }, 'Manage usage')));
  document.body.append(ui.panel);
  chat.ui = ui;
  renderChatLog();
}

function setChatOpen(open) {
  chat.open = open;
  store.set('cm.chatOpen', open);
  syncChat();
  if (open) {
    chat.ui.log.scrollTop = chat.ui.log.scrollHeight;
    chat.ui.input.focus();
  } else chat.ui.ask.focus();
}

// Show or hide the chat and reflect whether it can be used right now.
function syncChat() {
  if (!chat.ui) buildChat();
  const { ui } = chat;
  const usable = Boolean(data && !data.needsSetup);
  ui.panel.hidden = !(usable && chat.open);
  ui.ask.hidden = !usable;
  ui.ask.setAttribute('aria-expanded', String(usable && chat.open));
  const ready = Boolean(data && data.chatReady);
  ui.plan.hidden = !(ready && EASEL_CHATGPT_USAGE);
  if (EASEL_CHATGPT_USAGE) ui.usage.href = EASEL_CHATGPT_USAGE;
  ui.input.disabled = !ready;
  ui.send.disabled = !ready;
  if (ui.sendBusy !== chat.busy) {
    ui.sendBusy = chat.busy;
    ui.send.replaceChildren(icon(chat.busy ? 'stop' : 'arrowUp'));
    ui.send.setAttribute('aria-label', chat.busy ? 'Stop' : 'Send');
    ui.send.title = chat.busy ? 'Stop' : 'Send';
    ui.send.classList.toggle('primary', !chat.busy);
  }
  ui.fresh.hidden = !chat.messages.length;
  if (ui.ready !== ready && !chat.messages.length) renderChatLog();
}

function renderChatLog() {
  const { ui } = chat;
  ui.ready = Boolean(data && data.chatReady);
  ui.live = null;
  if (!chat.messages.length) {
    ui.log.replaceChildren(ui.ready || !data
      ? h('div', { class: 'chat-empty' },
          h('div', {}, h('b', {}, 'Ask anything about your classes.'), 'Ask Easel answers from what Easel has read in Canvas: assignments and their instructions, grades, announcements, each syllabus, and the modules with their study guides and lecture files. It can read, not change anything.'),
          h('div', { class: 'chat-suggest' }, chatSuggestions().map((q) => h('button', { type: 'button', onclick: () => askChat(q) }, q))))
      : h('div', { class: 'chat-empty' },
          h('div', {}, h('b', {}, 'Ask Easel is off.'), 'It runs on your own Claude or ChatGPT account. ', h('a', { href: 'ai.html' }, 'AI settings'), ' shows what is set up and turns it on.')));
  } else {
    ui.log.replaceChildren(...chat.messages.map((m) => {
      if (m.role === 'user') return h('div', { class: 'msg user' }, m.text);
      const el = h('div', { class: 'msg bot' });
      fillAnswer(el, m);
      if (m.pending) ui.live = el;
      return el;
    }));
  }
  ui.log.scrollTop = ui.log.scrollHeight;
  syncChat();
}

async function askChat(question) {
  const text = question.trim();
  if (!text || chat.busy || !data || !data.chatReady) return;
  const { ui } = chat;
  // Sent along so the conversation can be picked up again if the CLI no longer has it.
  const history = chat.messages.filter((m) => m.text).slice(-16).map((m) => ({ role: m.role, text: m.text }));
  const answer = { role: 'assistant', text: '', pending: true, status: 'Thinking' };
  chat.messages.push({ role: 'user', text }, answer);
  chat.busy = true;
  chat.abort = new AbortController();
  renderChatLog();

  let queued = false;
  const update = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (!ui.live || !chat.messages.includes(answer)) return;
      const pinned = ui.log.scrollHeight - ui.log.scrollTop - ui.log.clientHeight < 60;
      fillAnswer(ui.live, answer);
      if (pinned) ui.log.scrollTop = ui.log.scrollHeight;
    });
  };
  let finished = false;
  const onEvent = (e) => {
    if (e.type === 'text') { answer.text += e.text; answer.status = null; }
    else if (e.type === 'tool') { answer.text = ''; answer.status = e.text; } // drops any "let me check" before a lookup
    else if (e.type === 'session') chat.sessionId = e.id;
    else if (e.type === 'done') finished = true;
    else if (e.type === 'error') { answer.error = e.message; finished = true; }
    update();
  };
  try {
    await easelChat({ message: text, sessionId: chat.sessionId, history }, onEvent, chat.abort.signal);
    if (!finished) answer.error = 'The answer was cut off. Ask again.';
  } catch (err) {
    if (err.name === 'AbortError') answer.stopped = true;
    else answer.error = err.message;
  } finally {
    answer.pending = false;
    answer.text = answer.text.trim();
    chat.busy = false;
    chat.abort = null;
    saveChat();
    if (chat.messages.includes(answer)) renderChatLog();
    else syncChat();
  }
}

// A sync is a message to the background script, which reads Canvas and keeps what it read.
async function syncViaExtension() {
  try {
    return (await chrome.runtime.sendMessage({ type: 'sync' })) || { ok: false, error: 'The extension did not answer. Reload this page.' };
  } catch {
    return { ok: false, error: 'The extension was reloaded. Reload this page.' };
  }
}

// After a sync that worked, the syllabi that are due are read (new classes, and a daily re-check).
// It can take a while with PDFs, so nobody waits for it: the page looks again when it is through.
function readDueSyllabi() {
  chrome.runtime.sendMessage({ type: 'read-syllabi' }).then(() => load(false), () => {});
}

async function load(force) {
  const btn = document.getElementById('refresh');
  const setBusy = (busy) => {
    btn.disabled = busy;
    btn.classList.toggle('busy', busy);
    btn.querySelector('.lbl').textContent = busy ? 'Checking…' : 'Refresh';
  };
  try {
    if (force) {
      setBusy(true);
      syncError = null;
      const result = await syncViaExtension();
      if (!result.ok) syncError = result.error;
      else readDueSyllabi();
    }
    const res = await easelFetch('/api/data');
    data = await res.json();
    // A failed sync is already said by the banner for the last check; not twice.
    if (syncError && data.error) syncError = null;
  } catch (err) {
    document.getElementById('dot').className = 'dot bad';
    document.getElementById('syncText').textContent = 'Easel could not open its storage';
    if (!data) {
      const app = document.getElementById('app');
      app.setAttribute('aria-busy', 'false');
      app.replaceChildren(h('div', { class: 'empty', style: 'margin-top:28px' }, h('div', { class: 'orb neutral' }, icon('alert')),
        h('b', {}, 'Easel could not open what it keeps in this browser'),
        `${(err && err.message) || 'No reason given.'} Reload this page; if that does not help, reload the extension on chrome://extensions.`));
    }
    return;
  } finally {
    setBusy(false);
  }
  render();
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
  window.addEventListener('hashchange', () => setView(location.hash.slice(1)));
  document.getElementById('add').addEventListener('click', () => openAdd());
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

document.getElementById('refresh').addEventListener('click', () => load(true));
// What is on file is shown at once; then Canvas is read, as on every opening of this page.
load(false).then(() => { if (data && data.baseUrl) load(true); });
// Another tab, or the background script, changed something: show it. (Also keeps "checked 5 min ago" current.)
{
  let pending = null;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !Object.keys(changes).some((key) => key.startsWith('easel.'))) return;
    clearTimeout(pending);
    pending = setTimeout(() => load(false), 150);
  });
}
setInterval(() => load(false), 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(false); });
