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

// "5 min ago" for the status in the bar; spelled out ("5 minutes ago") inside a sentence.
function ago(iso, long) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return long ? `${plural(Math.floor(s / 60), 'minute')} ago` : `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${plural(Math.floor(s / 3600), 'hour')} ago`;
  return `${plural(Math.floor(s / 86400), 'day')} ago`;
}

// Said aloud by a screen reader, once. Emptied first, so the same words count as new the next time.
function announce(text, urgent) {
  const el = document.getElementById(urgent ? 'shout' : 'say');
  el.textContent = '';
  if (text) setTimeout(() => { el.textContent = text; }, 60);
}

const canvasDone = (i) => i.status !== 'todo';
const isManual = (i) => !canvasDone(i) && manualDone.has(i.id);
const isDone = (i) => canvasDone(i) || manualDone.has(i.id);

async function post(path, payload) {
  markError = null;
  try {
    const res = await easelFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Easel couldn’t do that.');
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
  // Until a Canvas is connected there is nothing to refresh and nothing to set: the bar is only the name.
  const connected = Boolean(data && data.baseUrl);
  for (const id of ['sync', 'refresh', 'settings']) document.getElementById(id).hidden = !connected;
  document.querySelector('.bar .rule').hidden = !connected;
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
  // Read out as "To Do, 5 to do" rather than "To Do 5".
  document.getElementById('tab-todo').setAttribute('aria-label', open ? `To Do, ${open} to do` : 'To Do');
  const seen = store.get('cm.updatesSeen', null) || new Date(m.now - 3 * DAY).toISOString();
  const fresh = view === 'updates' ? 0 : (data.announcements || []).filter((a) => m.classIds.has(a.courseId) && m.shown(a) && a.postedAt && a.postedAt > seen).length;
  const badge = document.getElementById('count-updates');
  badge.textContent = fresh || '';
  badge.classList.toggle('new', fresh > 0);
  document.getElementById('tab-updates').setAttribute('aria-label', fresh ? `Updates, ${fresh} new` : 'Updates');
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
  if (i.custom) metaBits.push('Added by you');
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
      title: manual ? 'Undo' : 'Mark done', 'aria-label': `Mark done: ${i.name}`,
      onclick: () => markDone(i, !manual),
    }, h('span', { class: 'tick' }, icon('check')));
  }
  const link = h(isEvent ? 'a' : 'button', isEvent
    ? { class: 'link', href: i.url, target: '_blank', rel: 'noopener', title: 'Open in Canvas' }
    : { class: 'link', type: 'button', 'aria-haspopup': 'dialog', onclick: () => openAssignment(i, course) },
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
  // The row carries the item's id, so the keyboard can be put back on it after its sheet closes.
  return h('div', { class: 'row' + (done ? ' done' : '') + (opts.reason ? ' muted' : ''), 'data-item': i.id }, lead, link, removeButton);
}

// A banner: what is wrong in a sentence, then its own buttons. A button is [label, what to do]: a function, or an address to open.
function banner(kind, text, acts = [], detail) {
  const say = h('div', {}, text);
  if (detail) say.append(h('details', {}, h('summary', {}, 'Details'), ' ', detail));
  return h('div', { class: 'banner ' + kind }, icon(kind === 'bad' ? 'alert' : 'info'), say,
    acts.length ? h('div', { class: 'acts' }, acts.map(([label, go]) => (typeof go === 'string'
      ? h('a', { class: 'btn small', href: go, target: '_blank', rel: 'noopener' }, label)
      : h('button', { class: 'btn small', type: 'button', onclick: go }, label)))) : null);
}

// What is wrong right now. Drawn again only when what the banners say changes, and said aloud once
// then; the "47 minutes ago" inside them is kept current without a word.
let bannerKey = '';
const listed = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
function showBanners(staleMs) {
  const box = document.getElementById('banners');
  const list = []; // [what it is about, kind, words, buttons, detail]
  const since = () => h('span', { class: 'since' });
  const showing = () => (data.fetchedAt ? [' Showing ', since(), '.'] : []);
  const again = ['Try again', () => load(true)];
  const stale = data.fetchedAt && Date.now() - Date.parse(data.fetchedAt) > staleMs;
  const answered = /Canvas answered (\d+)/.exec(data.error || '');
  if (data.signedOut) {
    list.push(['out', 'bad', [h('b', {}, 'You’re signed out of Canvas.'), ...showing()], [['Sign in to Canvas', data.baseUrl]]]);
  } else if (answered) {
    list.push(['down' + answered[1], 'bad', [h('b', {}, 'Canvas isn’t responding right now.'), ...showing()], [again], `Error ${answered[1]}`]);
  } else if (data.error && /signed out|reach Canvas|Failed to fetch/i.test(data.error)) {
    // The school's own sign-in page answered instead of Canvas, or nothing did: Easel cannot tell which.
    list.push(['reach', 'bad', [h('b', {}, 'Couldn’t reach Canvas.'), ' You may be signed out.', ...showing()], [['Open Canvas', data.baseUrl], again]]);
  } else if (data.error) {
    list.push(['error' + data.error, 'bad', [h('b', {}, 'Couldn’t update from Canvas.'), ...showing()], [again], data.error]);
  } else if (stale) {
    list.push(BANNER_STALE(since));
  }
  if (markError) list.push(['mark' + markError, 'warn', [`Couldn’t save that: ${markError}`]]);
  if (syncError) list.push(['sync' + syncError, 'warn', [`Couldn’t refresh: ${syncError}`]]);
  // Parts of Canvas that could not be read this time, as "<class code>: why", "Announcements: why" or "Calendar: why".
  const classes = [], whys = [];
  for (const w of data.warnings || []) {
    const [, part, why] = /^([^:]{1,60}):\s*(.*)$/.exec(w) || [null, 'a class', w];
    const status = /Canvas answered (\d+)/.exec(why);
    const detail = status ? `Error ${status[1]}` : why;
    if (part === 'Announcements') list.push(['w-announcements', 'warn', ['Couldn’t read announcements this time.'], [again], detail]);
    else if (part === 'Calendar') list.push(['w-calendar', 'warn', ['Couldn’t read the calendar this time.'], [again], detail]);
    else { classes.push(part); whys.push(`${part}: ${detail}`); }
  }
  if (classes.length) {
    list.push(['w-' + classes.join('|'), 'warn', [`Couldn’t read ${listed(classes)} this time. ${classes.length === 1 ? 'Its list' : 'Their lists'} may be out of date.`], [again], whys.join(' · ')]);
  }

  const key = JSON.stringify(list.map((b) => b[0]));
  const changed = key !== bannerKey;
  if (changed) box.replaceChildren(...list.map(([, kind, words, acts, detail]) => banner(kind, words, acts, detail)));
  for (const el of box.querySelectorAll('.since')) el.textContent = ago(data.fetchedAt, true);
  if (changed) {
    bannerKey = key;
    const words = [...box.querySelectorAll('.banner > div:first-of-type')].map((el) => { const copy = el.cloneNode(true); for (const d of copy.querySelectorAll('details')) d.remove(); return copy.textContent.trim(); });
    if (words.length) announce(words.join(' '), list.some((b) => b[1] === 'bad'));
  }
}

function emptyState(title, text, neutral, action) {
  return h('div', { class: 'empty' }, h('div', { class: 'orb' + (neutral ? ' neutral' : '') }, icon(neutral ? 'megaphone' : 'check')), h('b', {}, title), text, action ? h('div', {}, action) : null);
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

  // Keep the keyboard where it was across the periodic re-render, with the caret of a field being typed in.
  const FOCUSABLE = 'button, a[href], input, select, textarea, summary';
  const was = document.activeElement;
  const at = !viewChanged && app.contains(was) ? [...app.querySelectorAll(FOCUSABLE)].indexOf(was) : -1;
  const caret = at >= 0 && was.tagName === 'INPUT' && was.type === 'text' ? [was.selectionStart, was.selectionEnd] : null;
  app.replaceChildren(...out);
  if (at >= 0) {
    const el = app.querySelectorAll(FOCUSABLE)[at];
    if (el) {
      el.focus({ preventScroll: true });
      if (caret && el.tagName === 'INPUT' && el.type === 'text') el.setSelectionRange(caret[0], caret[1]);
    }
  }
  if (viewChanged) {
    viewChanged = false;
    app.classList.remove('enter');
    void app.offsetWidth; // restart the transition when views are switched quickly
    app.classList.add('enter');
  }
  if (tour.open) placeTour();
  else if ((wantTour || !store.get('cm.toured', false)) && !document.querySelector('dialog[open]')) startTour();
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
  // With nothing left to do the page goes quiet: no row of zeros and no empty headings, one card.
  const quiet = !overdue.length && !todo.length && !nodate.length;

  const out = [];
  // Greeting, with the one thing to look at next. It is also the heading of this page.
  const hour = today.getHours();
  const greeting = hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const next = todo[0];
  const sub = h('p', { class: 'hero-sub' });
  if (overdue.length) sub.append(h('b', {}, `${overdue.length} overdue. `));
  if (next) sub.append('Next up: ', h('b', {}, next.name), `, due ${relative(new Date(next.due), now)}.`);
  else sub.append(overdue.length ? 'Nothing else with a date is left to do.' : quiet ? 'You’re all caught up.' : 'Nothing with a date is left to do.');
  out.push(h('div', { class: 'hero' },
    h('div', { class: 'hero-text' },
      h('div', { class: 'eyebrow' }, fmtLong.format(today)),
      h('h1', { class: 'hero-title' }, greeting),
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
  if (!quiet) out.push(h('div', { class: 'stats' }, stat('overdue'), stat('today'), stat('week'), stat('extra')));
  const only = pick && new Set(pick.items);
  const inPick = (list) => (only ? list.filter((i) => only.has(i)) : list);
  const overdueShown = inPick(overdue);
  const upcomingShown = inPick(upcoming);
  const nodateShown = inPick(nodate);

  // Filters. On the quiet page they stay only while they have something to bring back: a class that is switched off, or finished work.
  const anyOff = data.courses.some((c) => m.active.has(c.id) && hiddenCourses.has(c.id));
  if (!quiet || anyOff || doneCount) {
    const doneBox = h('input', { type: 'checkbox', role: 'switch', onchange: (e) => { showDone = e.target.checked; store.set('cm.showDone', showDone); render(); } });
    doneBox.checked = showDone;
    out.push(h('div', { class: 'filters' }, courseChips(m), h('span', { class: 'spacer' }),
      pick
        ? h('span', { class: 'only' }, `Only showing: ${pick.label.toLowerCase()}`,
          h('button', { class: 'btn small', type: 'button', onclick: () => { statFilter = null; render(); } }, 'Show everything'))
        : h('label', { class: 'switch' }, doneBox, h('span', { class: 'track' }), `Show completed (${doneCount})`)));
  }

  if (overdueShown.length) {
    out.push(h('section', {},
      h('h2', { class: 'danger' }, 'Overdue', h('span', { class: 'count' }, 'not submitted, Canvas still accepts it')),
      h('div', { class: 'list' }, overdueShown.map((i) => row(i, courseById.get(i.courseId), now, { withDate: true })))));
  }

  if (quiet && !upcomingShown.length) {
    out.push(h('section', {}, emptyState('Nothing due', `${data.fetchedAt ? `Updated ${ago(data.fetchedAt, true)}. ` : ''}${NEW_WORK_NOTE}`, false,
      h('button', { class: 'btn tint', type: 'button', 'aria-haspopup': 'dialog', onclick: () => openAdd() }, icon('plus'), 'Add item'))));
  } else {
    const up = h('section', {}, pick
      ? h('h2', {}, pick.label, h('span', { class: 'count' }, `${upcomingShown.length} to do`))
      : h('h2', {}, 'Upcoming', h('span', { class: 'count' }, `${todo.length} to do`)));
    if (!upcomingShown.length) {
      up.append(upcomingAll.length
        ? emptyState('All done', 'Everything with a date is done.')
        : emptyState('Nothing coming up', 'Canvas lists nothing graded with a date ahead.'));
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
  }

  if (nodateShown.length) {
    out.push(h('section', {},
      h('h2', {}, 'No due date', h('span', { class: 'count' }, `${nodateShown.length} not submitted`)),
      h('p', { class: 'hint' }, 'Canvas has no date for these. Check the syllabus.'),
      h('div', { class: 'list' }, nodateShown.map((i) => row(i, courseById.get(i.courseId), now)))));
  }

  if (marked.length && !pick) {
    out.push(h('section', {},
      h('h2', {}, 'Marked done', h('span', { class: 'count' }, String(marked.length))),
      h('p', { class: 'hint' }, 'Done according to you, not yet according to Canvas.'),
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
      h('h2', {}, 'Not in Canvas'),
      h('p', { class: 'hint' }, 'Part of your grade, but nothing is posted yet. Add the date once you know it.'),
      h('div', { class: 'list' }, gaps.map(({ c, g }) => h('div', { class: 'plain' },
        h('span', { class: 'lead' }, h('span', { class: 'cdot', style: `--c:${courseById.get(c.id).color}` })),
        h('div', { class: 'main' }, h('div', { class: 'title' }, g.name), h('div', { class: 'meta' }, h('span', { class: 'code' }, c.code), ` · ${g.weight}% of grade`)),
        h('a', { class: 'btn small', href: `${c.url}/assignments/syllabus`, target: '_blank', rel: 'noopener' }, 'Syllabus'),
        h('button', { class: 'btn small tint', type: 'button', 'aria-haspopup': 'dialog', 'aria-label': `Add item: ${c.code} ${g.name}`, onclick: () => openAdd({ courseId: c.id, name: g.name }) }, 'Add item'))))));
  }

  const hid = m.hidden.filter((x) => shown(x.i)).sort((a, b) => byDue(a.i, b.i));
  if (hid.length && !pick) {
    const det = h('details', { class: 'more', ontoggle: (e) => store.set('cm.hiddenOpen', e.target.open) },
      h('summary', {}, icon('chevron', 'chev'), `Not shown above (${hid.length})`),
      h('div', { class: 'list' }, hid.map((x) => row(x.i, courseById.get(x.i.courseId), now, { reason: x.reason, withDate: true }))));
    det.open = store.get('cm.hiddenOpen', false);
    out.push(det);
  }

  out.push(pageFooter());
  return out;
}

// The foot of the page: the name, and the ways to the tour and the settings. No instructions.
function pageFooter() {
  const dot = () => h('span', { 'aria-hidden': 'true' }, '·');
  return h('footer', {}, h('div', { class: 'tagline' }, `Easel. ${SLOGAN}`),
    h('div', { class: 'nav' }, h('button', { class: 'linkish', type: 'button', onclick: () => startTour() }, 'Take the tour'), dot(), FOOTER_LINKS(dot)));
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
        if (!res.ok) throw new Error(body.error || 'Easel couldn’t do that.');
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
      : calc.state === 'no-syllabus' ? 'No calculated grade: Canvas has no syllabus text for this class.'
      : !data.chatReady ? ['Easel can work out this grade from the syllabus when AI is on. ', aiLink('Turn on AI')]
      : 'No calculated grade.';
    verdict = h('div', { class: 'verdict' }, icon('info'), h('span', {}, why, error ? ' ' : null,
      error ? h('button', { class: 'linkish', type: 'button', onclick: () => { calcTried.delete(c.id); calcErrors.delete(c.id); render(); } }, 'Try again') : null));
  }

  let working = null;
  if (calc.categories && calc.categories.length) {
    const unit = (n) => calc.basis === 'points' ? `${amount(n)} pts` : `${amount(n)}%`;
    const result = (k) => k.state === 'missing' ? ['Not in Canvas', true] : k.state === 'waiting' ? ['Not graded yet', true] : k.state === 'unclear' ? ['Not counted', true]
      : k.extra ? [`+${amount(k.adds)}`, false] : [pct(k.percent), false];
    working = [
      h('div', { class: 'cap' }, 'Calculated by Easel'),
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
      h('div', { class: 'fine' }, 'AI read the breakdown from the syllabus and matched it to your gradebook. The arithmetic is Easel’s. Check it against the syllabus before relying on it.',
        calc.state === 'stale' ? ' The syllabus or gradebook has changed since; it is being read again.' : '')];
  }
  return { tiles: h('div', { class: 'grades' }, canvas, mine), verdict, working };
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
// Which class has its list of grades open, and a target being typed: kept here so both survive the page drawing itself again.
let pickOpen = null;
const otherDraft = new Map();
function needBlock(c, course) {
  const calc = calcOf(c);
  const ahead = calc.outlook;
  if (calc.percent == null || !ahead || !ahead.curve || !ahead.curve.length) return null;
  const { curve } = ahead;
  const id = String(c.id);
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

  const saved = Number(targets.get(id));
  const fallback = (rows.find((r) => r.need != null) || rows[0]).percent;
  const aim = Number.isFinite(saved) && saved > 0 ? saved : fallback;
  const picked = rows.find((r) => r.percent === aim);
  const result = needFor(curve, aim);
  const label = picked && !picked.plain ? `${picked.label} (${pct(aim)})` : pct(aim);
  const open = pickOpen === id;
  const toPick = () => { const b = document.querySelector(`.pick[data-class="${id}"]`); if (b) b.focus(); };
  const choose = (value) => {
    if (value == null) targets.delete(id); else targets.set(id, value);
    store.set('cm.targets', Object.fromEntries(targets));
    otherDraft.delete(id);
    pickOpen = null;
    render();
    toPick();
  };
  // The grade aimed for sits in the sentence as a button; pressing it opens the grades to pick from.
  const pick = h('button', { class: 'pick', type: 'button', 'data-class': id, 'aria-expanded': String(open), 'aria-controls': 'targets-' + id,
    'aria-label': `Grade to aim for in ${c.code}: ${label}`, onclick: () => { pickOpen = open ? null : id; render(); toPick(); } }, label, icon('chevron'));
  // Any other percentage. What is typed is kept while the page redraws, and taken when the field is left or Return is pressed.
  const other = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: 'e.g. 85', 'aria-label': `Another target for ${c.code}, in percent`,
    oninput: (e) => otherDraft.set(id, e.target.value),
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
    onblur: (e) => {
      if (!e.target.isConnected || !otherDraft.has(id)) return;
      const text = otherDraft.get(id).trim().replace(',', '.').replace('%', '');
      const v = Number(text);
      if (text === '') { otherDraft.delete(id); if (!picked) choose(null); } else if (v > 0 && v <= 110) choose(v);
    } });
  other.value = otherDraft.has(id) ? otherDraft.get(id) : picked ? '' : String(aim);
  const menu = open ? h('ul', { class: 'targets', id: 'targets-' + id, onkeydown: (e) => { if (e.key === 'Escape') { pickOpen = null; otherDraft.delete(id); render(); toPick(); } } },
    rows.map((r) => h('li', {}, h('button', { class: 'target' + (r.out ? ' out' : ''), type: 'button', 'aria-pressed': String(r.percent === aim), onclick: () => choose(r.percent) },
      h('span', { class: 'l' }, r.label), h('span', { class: 'c' }, r.plain ? '' : pct(r.percent)),
      r.secured ? h('span', { class: 'r ok' }, 'already secured') : r.out ? h('span', { class: 'r off' }, 'out of reach') : h('span', { class: 'r' }, `${amount(r.need)}% average`)))),
    h('li', {}, h('label', { class: 'other' }, 'Other', other, '%'))) : null;

  const itemOf = new Map(data.items.map((i) => [String(i.id), i]));
  const left = ahead.remaining.map((r) => ({ ...r, item: itemOf.get(String(r.id)) }))
    .sort((a, b) => String((a.item && a.item.due) || '9').localeCompare(String((b.item && b.item.due) || '9')) || a.name.localeCompare(b.name));
  const points = (p) => result.need != null ? `${amount(Math.ceil(p * result.need) / 100)} of ${amount(p)}` : result.secured ? 'any score' : `over ${amount(p)}`;
  const count = left.length + ahead.unposted.length;
  const now = Date.now();
  const node = h('div', { class: 'need' },
    h('p', { class: 'answer' },
      result.secured ? ['For ', pick, ' you’re already there. Zeros on everything left would still leave you at ', h('b', {}, pct(curve[0])), '.']
        : result.out ? [pick, ' is out of reach. Full marks on everything left gets you to ', h('b', {}, pct(curve[100])), '.']
        : count === 1
          // One thing left: say which, and in its own points.
          ? ['For ', pick, ' you need ', h('b', {}, left.length ? `${points(left[0].points)} points` : `${amount(result.need)}%`), ` (${amount(result.need)}%) on `, h('b', {}, (left[0] || ahead.unposted[0]).name), '.']
          : ['For ', pick, ' you need to average ', h('b', {}, `${amount(result.need)}%`), ` on the ${count} things left.`]),
    menu,
    count ? h('details', { class: 'calc', ontoggle: (e) => store.set('cm.need.' + c.id, e.target.open), open: store.get('cm.need.' + c.id, false) },
      h('summary', {}, icon('chevron', 'chev'), 'See it per assignment'),
      h('ul', { class: 'calc-rows need-rows' },
        left.slice(0, 40).map((r) => {
          const i = r.item;
          const when = !i ? null : i.status === 'submitted' ? 'handed in, not graded yet' : i.due ? `due ${fmtShortTime.format(new Date(i.due))}${Date.parse(i.due) < now ? ' · past due' : ''}` : 'no date';
          const cells = [h('span', {}, r.name), h('span', { class: 'r' }, points(r.points)), h('span', { class: 'd' }, [r.category, when].filter(Boolean).join(' · '))];
          return h('li', { 'data-item': i ? i.id : null }, i ? h('button', { class: 'row-btn', type: 'button', 'aria-haspopup': 'dialog', onclick: () => openAssignment(i, course) }, cells) : cells);
        }),
        ahead.unposted.map((k) => h('li', {}, h('span', {}, k.name), h('span', { class: 'r' }, result.need != null ? `${amount(result.need)}%` : result.secured ? 'any score' : 'over 100%'),
          h('span', { class: 'd' }, `${calc.basis === 'points' ? `${amount(k.weight)} pts` : `${amount(k.weight)}%`} of the grade · not in Canvas yet`))))) : null);
  return { node, fine: `Assumes the same score on everything left and no extra credit. Range: ${pct(curve[0])} to ${pct(curve[100])}.` };
}

function viewClasses(m) {
  const classes = data.courses.filter((c) => m.classIds.has(c.id));
  const out = [h('h1', { class: 'page-title' }, 'Classes'),
    h('p', { class: 'page-sub' }, 'The grade Canvas reports, next to the grade Easel calculates from your scores and the syllabus’s own breakdown.')];
  if (!classes.length) {
    out.push(emptyState('No classes yet', 'Classes appear here once Canvas lists something graded in them.', true));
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
        h('span', { class: 'w' }, g.weight != null ? `${g.weight}%` : plural(g.count, 'item'))))) : null,
      !c.weighted && groups.length ? h('div', {}, 'Canvas shows no category weights for this class; see the syllabus.') : null,
      grade.working,
      need ? h('div', { class: 'fine' }, need.fine) : null,
    ].flat().filter(Boolean);
    return h('div', { class: 'card' },
      h('div', { style: 'min-width:0' },
        h('h2', { class: 'code' }, h('span', { class: 'cdot', style: `--c:${course.color}` }), c.code, c.isNew && h('span', { class: 'badge new', style: 'margin:0' }, 'New')),
        h('div', { class: 'name' }, c.name)),
      grade.tiles, grade.verdict,
      need ? need.node : null,
      built.length ? h('details', { class: 'calc', ontoggle: (e) => store.set('cm.built.' + c.id, e.target.open), open: store.get('cm.built.' + c.id, false) },
        h('summary', {}, icon('chevron', 'chev'), 'How this grade is built'), h('div', { class: 'inner' }, built)) : null,
      sy && sy.highlights.length ? h('details', { class: 'calc', ontoggle: (e) => store.set('cm.syl.' + c.id, e.target.open), open: store.get('cm.syl.' + c.id, false) },
        h('summary', {}, icon('chevron', 'chev'), `Dates and grading in the syllabus (${sy.highlights.length})`),
        h('ul', { class: 'keylines' }, sy.highlights.map((line) => h('li', {}, line)))) : null,
      classNotes(c),
      h('div', { class: 'links' },
        h('a', { class: 'btn small', href: `${c.url}/grades`, target: '_blank', rel: 'noopener' }, 'Grades in Canvas'),
        sy ? syllabusLink(c, 'Syllabus', 'btn small') : h('a', { class: 'btn small', href: `${c.url}/assignments/syllabus`, target: '_blank', rel: 'noopener' }, 'Syllabus')));
  })));
  wantCalculated(classes);
  return out;
}

// The log of what Easel did, read for what it means to the student: a changed syllabus, a new class,
// something that could not be read. Anything else is only in the reading log.
function whatChanged(a, m) {
  const c = a.courseId != null ? m.courseById.get(a.courseId) : null;
  const text = a.message || '';
  let got;
  if (a.type === 'syllabus-changed' && c) return [h('b', {}, `The ${c.code} syllabus changed.`), ...(c.syllabus ? [' ', syllabusLink(c, 'Open it', 'linkish')] : [])];
  if (a.type === 'class-added' && c) return /^New class/.test(text) ? [h('b', {}, `New class: ${c.code}`), ` (${c.name})`] : [`${c.code} is back in your classes.`];
  if (a.type === 'class-removed' && (got = /^(.+?) is no longer/.exec(text))) return [`${got[1]} is no longer one of your classes.`];
  if (a.type === 'syllabus-problem' && (got = /could not read “(.+)”/.exec(text))) return [`Couldn’t read “${got[1]}”${c ? ` in ${c.code}` : ''}.`];
  if ((got = /(\d+) could not be read/.exec(text)) && c) return [`${plural(Number(got[1]), 'file')} in ${c.code} couldn’t be read.`];
  return null;
}

function viewUpdates(m) {
  const { courseById, shown } = m;
  const out = [h('h1', { class: 'page-title' }, 'Updates'),
    h('p', { class: 'page-sub' }, 'Instructors often announce deadlines that never make it into the assignment list. Click one to read the full announcement in Canvas.'),
    h('div', { class: 'filters' }, courseChips(m))];

  const anns = (showAllAnnouncements ? data.announcements || [] : m.flagged).filter(shown).slice(0, showAllAnnouncements ? 60 : 12);
  const annTotal = (data.announcements || []).filter(shown).length;
  const pick = (all) => () => { showAllAnnouncements = all; store.set('cm.allAnnouncements', all); render(); };
  const toggle = h('div', { class: 'seg end', role: 'group', 'aria-label': 'Which announcements to show', style: `--n:2;--i:${showAllAnnouncements ? 1 : 0}` },
    h('span', { class: 'seg-thumb', 'aria-hidden': 'true' }),
    h('button', { type: 'button', 'aria-pressed': String(!showAllAnnouncements), onclick: pick(false) }, 'With dates'),
    h('button', { type: 'button', 'aria-pressed': String(showAllAnnouncements), onclick: pick(true) }, `All ${annTotal}`));
  out.push(h('section', {},
    h('h2', {}, 'Announcements', h('span', { class: 'count' }, showAllAnnouncements ? 'last 3 weeks, every class' : 'that mention a date'), annTotal ? toggle : null),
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
    const changes = log.map((a) => ({ a, say: whatChanged(a, m) })).filter((x) => x.say).slice(0, 12);
    out.push(h('section', {},
      h('h2', {}, 'What changed'),
      changes.length
        ? h('div', { class: 'list' }, changes.map(({ a, say }) => h('div', { class: 'logrow' }, h('span', { class: 'at' }, fmtShort.format(new Date(a.at))), h('span', {}, say))))
        : h('p', { class: 'hint' }, 'Nothing new in your classes.'),
      h('details', { class: 'more', ontoggle: (e) => store.set('cm.logOpen', e.target.open), open: store.get('cm.logOpen', false) },
        h('summary', {}, icon('chevron', 'chev'), `Reading log (${log.length})`),
        h('div', { class: 'list' }, log.map((a) => h('div', { class: 'logrow' },
          h('span', { class: 'at' }, fmtShortTime.format(new Date(a.at))), h('span', {}, a.message)))))));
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

// On the class card: only what could not be read, or is still being read. The rest of Easel's own reading is in the reading log under Updates.
function classNotes(c) {
  const sy = c.syllabus, mat = c.materials;
  const lines = [];
  if (sy && sy.chars < 400) lines.push(h('div', { class: 'warn' }, 'Canvas has almost no syllabus text for this class. It may be handed out somewhere else.'));
  for (const p of (sy && sy.problems) || []) lines.push(h('div', { class: 'warn' }, `Couldn’t read ${p}`));
  if (mat && mat.pending) lines.push(h('div', {}, `Still reading ${plural(mat.pending, 'file')} from this class’s modules.`));
  return lines.length ? h('div', { class: 'syl' }, lines) : null;
}

// A sheet with a title, a close button, a body and, if wanted, a foot that stays in view. The title
// takes the keyboard when it opens, and what had it gets it back on close.
function openSheet({ title, meta, body, foot, narrow }) {
  const from = document.activeElement;
  const id = 'sheet-' + Math.random().toString(36).slice(2, 8);
  const heading = h('h2', { id, tabindex: '-1' }, title);
  const dialog = h('dialog', { class: 'sheet' + (narrow ? ' narrow' : ''), 'aria-labelledby': id },
    h('div', { class: 'sheet-head' },
      h('div', { class: 'spacer' }, meta ? h('div', { class: 'meta' }, meta) : null, heading),
      h('button', { class: 'btn icon', type: 'button', 'aria-label': 'Close', title: 'Close', onclick: () => dialog.close() }, icon('x'))),
    h('div', { class: 'sheet-body' }, body),
    foot ? h('div', { class: 'sheet-foot' }, foot) : null);
  dialog.addEventListener('close', () => { dialog.remove(); if (from && from.isConnected) from.focus(); }, { once: true });
  // A click on the dimmed area around the sheet closes it.
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  dialog.showModal();
  heading.focus();
  return dialog;
}

// The copy of a syllabus that Easel saved has a page of its own.
function syllabusLink(c, label, cls) {
  return h('a', { class: cls, href: `syllabus.html?id=${c.id}` }, label);
}

// Settings has a page of its own in this version; every mention of turning AI on leads to its AI part.
const aiLink = (label) => h('a', { href: 'settings.html#ai' }, label);
const aiButton = (label) => h('a', { class: 'btn primary', href: 'settings.html#ai' }, label);

// What differs between this page and the one the Easel app serves, in one place.
const STALE_AFTER = () => STALE_MS;
const NEW_WORK_NOTE = 'New work shows up when you open Easel or press Refresh.';
const FOOTER_LINKS = (dot) => [h('a', { href: 'settings.html' }, 'Settings'), dot(), h('a', { href: 'privacy.html' }, 'Privacy')];
const CHAT_OFF_NOTE = 'It answers questions about your classes using your own Claude or ChatGPT account.';
// No word from Canvas for a while: this page reads Canvas itself, so Refresh is always there.
const BANNER_STALE = (since) => ['stale', 'warn', ['Last updated ', since(), '.'], [['Refresh', () => load(true)]]];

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
          h('p', { class: 'hint' }, 'For an exam or deadline Canvas doesn’t list.'))),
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
  const unreachable = `Couldn’t reach ${host}. Check the address and your internet connection, then try again.`;
  let allowed = await chrome.permissions.contains({ origins }).catch(() => false);
  if (!allowed) {
    say(`Checking ${host}…`, true);
    if ((await somethingAt(canvas)) === false) return say(unreachable);
    // Chrome only asks in answer to a click, which this still is.
    allowed = await chrome.permissions.request({ origins }).catch(() => false);
  }
  if (!allowed) return say(`Chrome didn’t allow Easel to read ${host}, so nothing was read. Press Connect again to allow it.`);
  say(`Checking ${host}…`, true);
  const isCanvas = await looksLikeCanvas(canvas);
  if (isCanvas === null) return say(unreachable);
  if (!isCanvas) return say(`${host} isn’t Canvas. If it’s your school’s sign-in page, sign in first, then copy the link from the page that lists your classes.`);
  const res = await easelFetch('/api/canvas', { method: 'POST', body: JSON.stringify({ canvas }) });
  if (!res.ok) return say((await res.json()).error || 'Easel couldn’t keep that link.');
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
  // Inside the sheet when one is open: anything behind a sheet cannot be reached.
  (document.querySelector('dialog[open]') || document.body).append(el);
  toastTimer = setTimeout(() => el.remove(), 6000);
}
async function markDone(i, done) {
  const ok = await setMark(i.id, done);
  if (ok) toast(done ? `Marked done: ${i.name}` : `Back on your list: ${i.name}`, done ? 'Undo' : null, () => markDone(i, false));
  return ok;
}

// ----- First time here: what Easel is, then a short walk around the page -----
const SLOGAN = 'The tool that holds up your Canvas.';
function welcomePoints() {
  const point = (name, title, text) => h('div', { class: 'point' }, h('div', { class: 'orb' }, icon(name)), h('b', {}, title), h('span', {}, text));
  return h('div', { class: 'points' },
    point('check', 'Only what counts', 'Graded work from every class, by day.'),
    point('calendar', 'The dates Canvas buries', 'Deadlines that only appear in a syllabus or announcement.'),
    point('lock', 'Read-only and yours', 'Nothing changes in Canvas.'));
}
function welcome() {
  return h('div', { class: 'welcome' },
    h('span', { class: 'glyph', 'aria-hidden': 'true' }, icon('easel')),
    h('h1', {}, 'Welcome to Easel'),
    h('p', { class: 'tag' }, SLOGAN),
    h('p', { class: 'lede' }, 'Canvas spreads your work over modules, calendars, announcements and gradebooks. Easel shows what needs to get done.'),
    welcomePoints());
}

// Three steps, each pointing at something else. Ask Easel is only mentioned while it can answer.
const TOUR_STEPS = [
  { at: () => document.querySelector('#app section .list') || document.querySelector('#app .empty'), title: 'Your work, by day',
    text: () => 'Everything graded, from every class. Click a row for details. Click its circle when it’s done.' },
  { at: () => document.getElementById('tabs'), fixed: true, title: 'Grades and announcements',
    text: () => 'Classes shows where each grade stands. Updates shows announcements that mention a date.' },
  { at: () => [document.getElementById('add'), data.chatReady ? document.getElementById('ask') : null], fixed: true, title: 'Missing something?',
    text: () => 'Add an exam or deadline that Canvas doesn’t list.' + (data.chatReady ? ' Ask Easel answers questions about your classes.' : '') },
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
function endTour() {
  if (!tour.open) return;
  tour.open = false;
  window.removeEventListener('scroll', placeTour);
  window.removeEventListener('resize', placeTour);
  tour.ui.root.remove();
  tour.ui = null;
  document.getElementById('tab-todo').focus();
}
function startTour() {
  wantTour = false;
  if (tour.open || !data || data.needsSetup) return;
  tour.open = true;
  // Seen from the moment it starts, so reloading the page halfway does not start it over.
  store.set('cm.toured', true);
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
  ui.root = h('div', { class: 'tour', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tour-title',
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

// The first screen: one field and one button. How to find the link is one click away, and a Canvas
// that is already open in another tab is offered by name.
function setupCard() {
  const input = h('input', { id: 'setup-canvas', name: 'canvas', type: 'text', inputmode: 'url', placeholder: CANVAS_EXAMPLE, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', required: true, 'aria-describedby': 'setup-note setup-promise' });
  const label = h('label', { for: 'setup-canvas', class: 'sr' }, 'Link to your Canvas');
  const note = h('div', { class: 'form-error', id: 'setup-note', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn primary', type: 'submit' }, 'Connect');
  const say = (text, working) => {
    note.textContent = text;
    note.hidden = false;
    note.className = working ? 'help' : 'form-error';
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
    }
  };
  // Filled in when Canvas is found open in another tab, and again each time this tab is come back to.
  const found = h('div', { class: 'found', hidden: true });
  const lede = h('p', { class: 'lede' }, 'Paste the link to your school’s Canvas. Easel reads it with the login this browser already has.');
  const card = h('div', { class: 'setup first', id: 'setup' },
    h('h1', {}, 'Connect your Canvas'),
    lede,
    found,
    h('form', { class: 'connect', novalidate: '', onsubmit: (e) => {
      e.preventDefault();
      connect(input.value);
    } }, label, input, submit),
    note,
    h('p', { class: 'promise' }, h('span', { id: 'setup-promise' }, 'Read-only · Kept on this computer · No password needed'), ' · ', h('a', { href: 'privacy.html' }, 'Privacy')),
    h('details', { class: 'more' },
      h('summary', {}, icon('chevron', 'chev'), 'Where do I find the link?'),
      h('ol', {},
        h('li', {}, 'Open Canvas in another tab and sign in, the way you normally get to your classes.'),
        h('li', {}, 'Copy the link from the bar at the top of that tab. It looks like ', h('code', {}, CANVAS_EXAMPLE), '.'),
        h('li', {}, 'Paste it here. Any Canvas page works: your dashboard, a class, an assignment.'))));
  const look = async () => {
    if (!card.isConnected) return window.removeEventListener('focus', look);
    const sites = await openCanvasTabs();
    found.replaceChildren(...(sites.length ? [
      h('span', {}, 'Canvas is open in another tab.'),
      ...sites.map((site) => h('button', { class: 'btn primary', type: 'button', onclick: () => { input.value = site; connect(site); } }, `Use ${new URL(site).host}`)),
    ] : []));
    found.hidden = !sites.length;
    lede.textContent = sites.length ? 'Or paste a different link. Easel reads Canvas with the login this browser already has.' : 'Paste the link to your school’s Canvas. Easel reads it with the login this browser already has.';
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
    app.replaceChildren(h('div', { class: 'setup' },
      h('h1', {}, data.error ? `Couldn’t read ${host} yet` : 'Reading your Canvas…'),
      h('p', { class: 'lede' }, data.error
        ? ['Make sure this browser is ', h('a', { href: data.baseUrl, target: '_blank', rel: 'noopener' }, 'signed in to Canvas'), ', then press Refresh.']
        : `${host}. This takes a few seconds.`),
      h('div', { class: 'status' }, data.error ? null : h('span', { class: 'pulse' }),
        h('button', { class: 'linkish', type: 'button', onclick: async () => {
          data = await (await easelFetch('/api/canvas', { method: 'POST', body: JSON.stringify({ canvas: null }) })).json();
          render();
        } }, 'Use a different Canvas link'))));
    return;
  }
  // Drawn once and then left alone, so a refresh of the page's data does not wipe what is being typed.
  if (app.querySelector('#setup')) return;
  app.replaceChildren(setupCard(), welcomePoints());
  app.querySelector('#setup-canvas').focus({ preventScroll: true });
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
  ui.panel = h('div', { class: 'chat', role: 'dialog', 'aria-label': 'Ask Easel', hidden: true,
    onkeydown: (e) => {
      if (e.key === 'Escape') return setChatOpen(false);
      // Filling the screen of a phone, the chat keeps the keyboard to itself like any other dialog.
      if (e.key !== 'Tab' || !narrow.matches) return;
      const stops = [...ui.panel.querySelectorAll('button, a[href], textarea')].filter((el) => !el.disabled && !el.hidden && el.getClientRects().length);
      const here = stops.indexOf(document.activeElement);
      if (!stops.length) return;
      e.preventDefault();
      stops[(here + (e.shiftKey ? -1 : 1) + stops.length) % stops.length].focus();
    } },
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
const narrow = window.matchMedia('(max-width: 560px)');
narrow.addEventListener('change', () => { if (chat.ui) syncChat(); });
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
  // The one solid blue button in the bar only while it has something to offer.
  ui.ask.classList.toggle('primary', ready);
  // On a phone the open chat covers the page, so the page behind it is out of reach until it closes.
  const modal = usable && chat.open && narrow.matches;
  for (const el of document.querySelectorAll('.bar, .wrap')) el.inert = modal;
  ui.panel.setAttribute('aria-modal', String(modal));
  ui.form.hidden = !ready;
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
          h('div', {}, h('b', {}, 'Ask anything about your classes.'), 'Ask Easel answers from what Easel has read in Canvas: assignments and their instructions, grades, announcements and each syllabus. It can read, not change anything.'),
          h('div', { class: 'chat-suggest' }, chatSuggestions().map((q) => h('button', { type: 'button', onclick: () => askChat(q) }, q))))
      : h('div', { class: 'chat-empty' },
          h('div', {}, h('b', {}, 'Ask Easel is off.'), CHAT_OFF_NOTE),
          aiButton('Turn on AI')));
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
    return (await chrome.runtime.sendMessage({ type: 'sync' })) || { ok: false, error: 'Easel didn’t answer. Reload this page.' };
  } catch {
    return { ok: false, error: 'Easel was updated. Reload this page.' };
  }
}

// After a sync that worked, the syllabi that are due are read (new classes, and a daily re-check).
// It can take a while with PDFs, so nobody waits for it: the page looks again when it is through.
// Then what each class holds beyond its assignments: its modules, pages and files. That is far
// more to read, so it is asked for a stretch at a time, for as long as this page is open and
// something is still coming in.
let readingMaterials = false;
function readDueSyllabi() {
  chrome.runtime.sendMessage({ type: 'read-syllabi' }).then(() => load(false), () => {}).then(readDueMaterials);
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
    // Easel was updated or the browser is closing: the next opening of this page goes on.
  } finally {
    readingMaterials = false;
  }
}

async function load(force) {
  const btn = document.getElementById('refresh');
  const setBusy = (busy) => {
    btn.disabled = busy;
    btn.classList.toggle('busy', busy);
    btn.querySelector('.lbl').textContent = busy ? 'Refreshing…' : 'Refresh';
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
    document.getElementById('syncText').textContent = 'Easel couldn’t open its storage';
    if (!data) {
      const app = document.getElementById('app');
      app.setAttribute('aria-busy', 'false');
      app.replaceChildren(h('div', { class: 'empty', style: 'margin-top:28px' }, h('div', { class: 'orb neutral' }, icon('alert')),
        h('h1', {}, 'Easel couldn’t open what it keeps in this browser'),
        `${(err && err.message) || 'No reason given.'} Reload this page. If it keeps happening, restart Chrome.`));
    }
    return;
  } finally {
    setBusy(false);
  }
  render();
  if (force && !syncError && !data.error) announce('Updated.');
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
  // "Skip to your list": past the bar, straight to the page.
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

document.getElementById('refresh').addEventListener('click', () => load(true));
// What is on file is shown at once; then Canvas is read, as on every opening of this page.
load(false).then(() => { if (data && data.baseUrl) load(true); });
// Another tab, or the background script, changed something: show it. (Also keeps "Updated 5 min ago" current.)
{
  let pending = null;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !Object.keys(changes).some((key) => key.startsWith('easel.'))) return;
    // Everything was erased in Settings: start over, so nothing this tab still remembers is written back.
    if (changes['easel.canvas'] && changes['easel.canvas'].newValue === undefined && data && data.baseUrl) return location.reload();
    clearTimeout(pending);
    pending = setTimeout(() => load(false), 150);
  });
}
setInterval(() => load(false), 60e3);
// Coming back to this tab after signing in to Canvas (or after Canvas was down) reads Canvas again, so nobody has to press Refresh.
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(Boolean(data && data.baseUrl && (data.signedOut || data.error))); });
