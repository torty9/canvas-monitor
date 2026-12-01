// The To Do view as a page of the extension itself: no dashboard on localhost, no Node.
//
// The background script reads Canvas (collectSnapshot) and keeps the result in
// chrome.storage.local. This page classifies it with lib/classify.js, sorts it into
// lists with lib/todo.js, and draws them. Marks made by hand live in the same storage.
(() => {
  const RAW = 'standalone.raw';
  const STATUS = 'standalone.status';
  const DONE = 'standalone.done'; // { id: when } for items marked done by hand
  const CANVAS = 'standalone.canvas'; // the school's Canvas address, as typed on this page

  // Course colours: the same ones the dashboard uses.
  const COLORS = ['#0a72e8', '#e8730c', '#1f9d55', '#a550d8', '#e8365d', '#1a98ad', '#5e5ce6', '#b8860b'];
  const HOUR = 3600e3, DAY = 24 * HOUR;
  const SVG = 'http://www.w3.org/2000/svg';
  const ICONS = {
    check: ['M20 6 9 17l-5-5'],
    calendar: ['M8 2v4', 'M16 2v4', 'M3 10h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'],
  };

  const app = document.getElementById('app');
  const banners = document.getElementById('banners');
  const statusText = document.getElementById('status');
  const refresh = document.getElementById('refresh');
  let state = { raw: null, status: null, done: {}, canvas: null, bytes: 0 };
  let busy = false;
  let problem = null; // why the last click on this page did not work
  let hiddenOpen = false; // "Not shown above" stays open across the page redrawing itself

  // Course text is only ever placed as text, never as markup.
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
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
  function icon(name) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'ic');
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

  // A link to Canvas opens as a normal Chrome tab. (The server's /go hop exists for the same
  // reason: a plain click can be handed to an installed "Canvas" web app instead.)
  function canvasLink(url, attrs, ...kids) {
    return h('a', { ...attrs, href: url, target: '_blank', rel: 'noopener', onclick: (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      chrome.tabs.create({ url });
    } }, ...kids);
  }

  async function load() {
    const got = await chrome.storage.local.get([RAW, STATUS, DONE, CANVAS]);
    state = {
      raw: got[RAW] || null,
      status: got[STATUS] || null,
      done: got[DONE] || {},
      canvas: got[CANVAS] || (got[RAW] && got[RAW].canvas) || null,
      bytes: await chrome.storage.local.getBytesInUse(null).catch(() => 0),
    };
    render();
  }

  // Chrome has to have allowed the extension to read this address. Addresses the manifest
  // lists are allowed from the start; any other is asked for here, on the click.
  async function allowed(canvas) {
    const origins = [canvas + '/*'];
    if (await chrome.permissions.contains({ origins }).catch(() => false)) return true;
    return chrome.permissions.request({ origins }).catch(() => false);
  }

  async function sync(address) {
    if (busy) return;
    const canvas = canvasFromInput(address);
    if (!canvas) {
      problem = 'That does not look like a Canvas address. It is what your browser shows when Canvas is open, for example school.instructure.com.';
      return render();
    }
    busy = true;
    problem = null;
    render();
    try {
      if (!(await allowed(canvas))) {
        problem = `Chrome has not allowed Easel Sync to read ${new URL(canvas).host}, so nothing was read.`;
        return;
      }
      await chrome.storage.local.set({ [CANVAS]: canvas });
      const answer = await chrome.runtime.sendMessage({ type: 'standalone-sync', canvas });
      if (!answer) problem = 'The extension did not answer. Reload this page.';
    } catch (err) {
      problem = `The extension did not answer (${(err && err.message) || 'no reply'}). Reload this page.`;
    } finally {
      busy = false;
      await load();
    }
  }

  async function setMark(id, done) {
    const marks = { ...state.done };
    if (done) marks[id] = new Date().toISOString();
    else delete marks[id];
    await chrome.storage.local.set({ [DONE]: marks });
    await load();
  }

  function setup() {
    const input = h('input', { type: 'text', name: 'canvas', 'aria-label': 'Canvas address', placeholder: 'https://school.instructure.com/', autocomplete: 'off', spellcheck: 'false', value: state.canvas || '' });
    const go = h('button', { class: 'btn primary', type: 'submit', disabled: busy }, busy ? 'Reading Canvas…' : 'Read my Canvas');
    return h('div', { class: 'card' },
      h('h1', {}, 'Where is your Canvas?'),
      h('p', {}, 'Paste the link to your Canvas dashboard, or type its address. Easel reads it with the login Chrome already has, never changes anything there, and keeps what it reads in this browser.'),
      h('form', { onsubmit: (e) => { e.preventDefault(); sync(input.value); } }, input, go),
      h('p', { class: 'why', role: 'alert' }, problem));
  }

  function row(i, course, now, marked, opts = {}) {
    const due = i.due ? new Date(i.due) : null;
    const canvasDone = i.status !== 'todo';
    const manual = !canvasDone && marked.has(i.id);
    const done = canvasDone || manual;
    const isEvent = i.kind === 'event';
    const meta = [];
    if (i.group) meta.push(i.group + (i.groupWeight ? ` (${i.groupWeight}% of grade)` : ''));
    if (i.points) meta.push(`${i.points} pts`);
    else if (i.kind === 'extra') meta.push('bonus points');
    const notes = [];
    if (opts.reason) notes.push(opts.reason);
    for (const st of i.steps || []) {
      notes.push(`${st.label}: ${st.due ? fmtShortTime.format(new Date(st.due)) : 'no date'} · ${plural(st.points, 'pt')}${st.done ? ' · done' : ''}`);
    }
    if (i.dueFrom) notes.push(`No date on this item in Canvas. Date taken from “${i.dueFrom}”.`);
    if (i.unlockAt && Date.parse(i.unlockAt) > now) notes.push(`Opens ${fmtShortTime.format(new Date(i.unlockAt))}`);
    if (i.lockAt && due && Date.parse(i.lockAt) - due > HOUR && Date.parse(i.lockAt) > now) notes.push(`Still accepted until ${fmtShortTime.format(new Date(i.lockAt))}`);

    let when;
    if (!due) when = h('div', { class: 'when' }, h('div', { class: 'r' }, 'No date'));
    else {
      const ms = due - now;
      when = h('div', { class: 'when' },
        h('div', { class: 't' }, i.allDay ? (opts.withDate ? fmtShort.format(due) : 'All day') : opts.withDate ? fmtShortTime.format(due) : fmtTime.format(due)),
        h('div', { class: 'r ' + (ms < 0 ? 'late' : ms < DAY && !done ? 'soon' : '') }, relative(due, now)));
    }

    // The circle is the manual "done" mark. It is only a button where Canvas itself says "not done".
    let lead;
    if (opts.reason) lead = h('span', { class: 'lead' }, h('span', { class: 'cdot', style: `--c:${course.color}` }));
    else if (isEvent) lead = h('span', { class: 'lead', style: `color:${course.color}` }, icon('calendar'));
    else if (canvasDone) lead = h('span', { class: 'lead' }, h('span', { class: 'tick canvas' }, icon('check')));
    else {
      lead = h('button', {
        class: 'lead check' + (manual ? ' on' : ''), type: 'button', style: `--c:${course.color}`, 'aria-pressed': String(manual),
        title: manual ? 'Canvas still shows this as not submitted. Click to put it back on your list.' : 'Canvas is wrong? Mark it as done yourself.',
        'aria-label': `${manual ? 'Undo mark done' : 'Mark done'}: ${i.name}`,
        onclick: () => setMark(i.id, !manual),
      }, h('span', { class: 'tick' }, icon('check')));
    }
    const doneLabel = manual ? 'Marked done by you' : { submitted: 'Submitted', graded: 'Graded', excused: 'Excused' }[i.status];
    return h('div', { class: 'row' + (done ? ' done' : '') + (opts.reason ? ' muted' : '') }, lead,
      canvasLink(i.url, { class: 'link', title: 'Open in Canvas' },
        h('div', { class: 'main' },
          h('div', { class: 'title' }, i.name,
            i.kind === 'extra' && h('span', { class: 'badge ec' }, 'Extra credit'),
            i.inPerson && !isEvent && !opts.reason && h('span', { class: 'badge' }, 'No online submission'),
            isEvent && !opts.reason && h('span', { class: 'badge' }, 'Calendar event'),
            done && h('span', { class: 'badge done' }, doneLabel)),
          h('div', { class: 'meta' }, h('span', { class: 'code' }, course.code), meta.length ? ' · ' + meta.join(' · ') : ''),
          notes.map((n) => h('div', { class: 'note' }, n))),
        when));
  }

  function render() {
    const { raw, status } = state;
    banners.replaceChildren();
    refresh.hidden = !raw;
    refresh.disabled = busy;
    refresh.textContent = busy ? 'Reading Canvas…' : 'Refresh';
    statusText.textContent = raw ? `Canvas checked ${ago(raw.fetchedAt)}` : '';
    if (!raw) {
      if (status && !status.ok && !problem) problem = status.signedOut ? 'Chrome is signed out of Canvas. Sign in to Canvas in another tab, then try again.' : `Canvas could not be read: ${status.error}`;
      return app.replaceChildren(setup());
    }

    const banner = (kind, ...kids) => banners.append(h('div', { class: 'banner ' + kind, role: kind === 'bad' ? 'alert' : 'status' }, ...kids));
    // Only a failure newer than the data on screen is news.
    if (status && !status.ok && status.at > raw.fetchedAt) {
      if (status.signedOut) banner('bad', 'Chrome is signed out of Canvas. ', canvasLink(raw.canvas + '/', {}, 'Sign in to Canvas'), ` and press Refresh. Showing what Canvas said ${ago(raw.fetchedAt)}.`);
      else banner('bad', `The last Canvas check failed: ${status.error} Showing what Canvas said ${ago(raw.fetchedAt)}.`);
    }
    if (problem) banner('warn', problem);
    for (const w of raw.warnings || []) banner('warn', `Skipped a course: ${w}`);

    const now = Date.now();
    const today = new Date(now);
    const data = buildItems(raw.snapshot, raw.canvas, raw);
    const marked = new Set(Object.keys(state.done).map((k) => (/^\d+$/.test(k) ? Number(k) : k)));
    const view = todoView(data, { now, manualDone: marked });

    // Only classes that have something on the page get a colour.
    const active = new Set([...view.overdue, ...view.days.flatMap((d) => d.items), ...view.nodate, ...view.marked, ...view.hidden.map((x) => x.item)].map((i) => i.courseId));
    const courseById = new Map();
    let n = 0;
    for (const c of data.courses) courseById.set(c.id, { ...c, color: active.has(c.id) ? COLORS[n++ % COLORS.length] : '#8e8e93' });
    const rows = (items, opts) => h('div', { class: 'list' }, items.map((i) => row(i, courseById.get(i.courseId), now, marked, opts)));

    const out = [];
    const upcoming = view.days.flatMap((d) => d.items);
    const next = upcoming.find((i) => i.status === 'todo' && !marked.has(i.id) && i.kind !== 'event');
    const hour = today.getHours();
    const sub = h('p', { class: 'hero-sub' });
    if (view.counts.overdue) sub.append(h('b', {}, `${view.counts.overdue} overdue. `));
    if (next) sub.append('Next up: ', h('b', {}, next.name), `, due ${relative(new Date(next.due), now)}.`);
    else sub.append(view.counts.overdue ? 'Nothing else with a date is left to do.' : 'You’re all caught up. Nothing with a date is left to do.');
    out.push(h('div', { class: 'hero' },
      h('div', { class: 'eyebrow' }, fmtLong.format(today)),
      h('p', { class: 'hero-title' }, hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'),
      sub));

    const stat = (value, label, cls) => h('div', { class: 'stat' + (value ? ' ' + (cls || '') : ' zero') }, h('div', { class: 'n' }, value), h('div', { class: 'l' }, label));
    out.push(h('div', { class: 'stats' },
      stat(view.counts.overdue, 'Overdue', 'alert'), stat(view.counts.dueToday, 'Due today'), stat(view.counts.dueWeek, 'Next 7 days'), stat(view.counts.extraCredit, 'Extra credit', 'ec')));

    if (view.overdue.length) {
      out.push(h('section', {},
        h('h2', { class: 'danger' }, 'Overdue', h('span', { class: 'count' }, 'not submitted, Canvas still accepts it')),
        rows(view.overdue, { withDate: true })));
    }

    const up = h('section', {}, h('h2', {}, 'Upcoming', h('span', { class: 'count' }, `${view.counts.todo} to do`)));
    if (!view.days.length) up.append(h('div', { class: 'empty' }, 'Nothing graded is coming up in Canvas.'));
    for (const { day, items } of view.days) {
      const diff = dayDiff(new Date(day), today);
      const tag = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : null;
      up.append(
        h('h3', {}, tag ? [h('span', { class: 'tag' }, tag), h('span', { class: 'sub' }, fmtDay.format(new Date(day)))]
          : [fmtDay.format(new Date(day)), h('span', { class: 'sub' }, `in ${plural(diff, 'day')}`)]),
        rows(items));
    }
    out.push(up);

    if (view.nodate.length) {
      out.push(h('section', {},
        h('h2', {}, 'No due date', h('span', { class: 'count' }, `${view.nodate.length} not submitted`)),
        h('p', { class: 'hint' }, 'Graded or extra credit, not submitted yet, and the instructor never set a date in Canvas. Check the syllabus for these.'),
        rows(view.nodate)));
    }
    if (view.marked.length) {
      out.push(h('section', {},
        h('h2', {}, 'Marked done by you', h('span', { class: 'count' }, String(view.marked.length))),
        h('p', { class: 'hint' }, 'Canvas still shows these as not submitted.'),
        rows(view.marked, { withDate: true })));
    }
    if (view.hidden.length) {
      const more = h('details', { class: 'more', ontoggle: (e) => { hiddenOpen = e.target.open; } },
        h('summary', {}, `Not shown above (${view.hidden.length})`),
        h('div', { class: 'list' }, view.hidden.map((x) => row(x.item, courseById.get(x.item.courseId), now, marked, { reason: x.reason, withDate: true }))));
      more.open = hiddenOpen;
      out.push(more);
    }

    const assignments = raw.snapshot.reduce((sum, x) => sum + x.as.length, 0);
    out.push(h('footer', {},
      `Read from ${new URL(raw.canvas).host} by the extension itself: ${raw.snapshot.length} ${raw.snapshot.length === 1 ? 'class' : 'classes'}, ${plural(assignments, 'assignment')}. `,
      `Kept in Chrome’s own storage for this extension (${Math.max(1, Math.round(state.bytes / 1024)).toLocaleString()} KB of the 10 MB it allows). `,
      'The Easel dashboard on localhost was not involved. This preview shows the To Do list only; classes, updates, summaries and the chat are still in the dashboard.'));
    app.replaceChildren(...out);
  }

  refresh.addEventListener('click', () => sync(state.canvas));
  // Another tab, or the background script, changed something: show it.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && !busy && [RAW, STATUS, DONE].some((k) => k in changes)) load();
  });
  setInterval(() => !busy && state.raw && render(), 60e3); // keep "in 3 hours" honest
  // Canvas is read when the page is opened and when Refresh is pressed, and at no other time.
  load().then(() => state.canvas && sync(state.canvas));
})();
