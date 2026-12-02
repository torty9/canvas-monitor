// What the To Do tab shows, worked out from the classified items: which list every
// item belongs on right now, and the upcoming ones grouped by day.
//
// Plain JavaScript, like classify.js next to it. The same decisions are made inline in
// public/index.html (bucket() and viewTodo()); this is the copy an extension page can load.

// Where one item belongs. Returns { list }, { hidden: reason }, or null when it is not shown at all.
// `marked` holds the ids the student marked done by hand.
function todoBucket(i, now, marked) {
  const due = i.due ? Date.parse(i.due) : null;
  const future = due != null && due >= now;
  const canvasDone = i.status !== 'todo';
  if (i.kind === 'event') {
    if (!future) return null;
    return i.key ? { list: 'upcoming' } : { hidden: 'Calendar event, not an assignment' };
  }
  if (i.reminderFor) return future ? { hidden: `Date placeholder; the date is shown on “${i.reminderFor}”` } : null;
  if (i.kind === 'ungraded') {
    if (future || (due == null && !canvasDone && !i.inPerson && !i.locked)) return { hidden: i.why };
    return null;
  }
  if (future) return { list: 'upcoming' };
  if (canvasDone) return null;
  const byHand = marked.has(i.id);
  if (due != null) return !i.inPerson && !i.locked ? { list: byHand ? 'marked' : 'overdue' } : null;
  if (i.inPerson) return { hidden: 'Gradebook column with no date and nothing to submit online' };
  return i.locked ? null : { list: byHand ? 'marked' : 'nodate' };
}

// data: what buildItems() returns. options: { now (ms), manualDone (ids marked done by hand) }.
// Returns { overdue, days: [{ day, items }], nodate, marked, hidden: [{ item, reason }], counts }.
// `day` is local midnight in ms; every list is sorted the way the dashboard shows it.
function todoView(data, options = {}) {
  const now = options.now == null ? Date.now() : options.now;
  const marked = new Set(options.manualDone || []);
  const lists = { overdue: [], upcoming: [], nodate: [], marked: [] };
  const hidden = [];
  const events = (data.events || []).map((e) => ({
    id: 'e-' + e.id, courseId: e.courseId, name: e.title, url: e.url, kind: 'event', key: e.key,
    status: 'todo', points: 0, due: e.start, allDay: e.allDay,
  }));
  for (const i of [...(data.items || []), ...events]) {
    const b = todoBucket(i, now, marked);
    if (!b) continue;
    if (b.hidden) hidden.push({ item: i, reason: b.hidden });
    else lists[b.list].push(i);
  }
  const byDue = (a, b) => String(a.due || '').localeCompare(String(b.due || '')) || a.name.localeCompare(b.name);
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });
  lists.overdue.sort(byDue);
  lists.upcoming.sort(byDue);
  lists.marked.sort(byDue);
  lists.nodate.sort(byName);
  hidden.sort((a, b) => byDue(a.item, b.item));

  const midnight = (ms) => {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const days = [];
  for (const i of lists.upcoming) {
    const day = midnight(Date.parse(i.due));
    if (!days.length || days[days.length - 1].day !== day) days.push({ day, items: [] });
    days[days.length - 1].items.push(i);
  }

  const done = (i) => i.status !== 'todo' || marked.has(i.id);
  // Counts are of what is still left to do; a calendar event is not something to hand in.
  const todo = lists.upcoming.filter((i) => !done(i) && i.kind !== 'event');
  const counts = {
    overdue: lists.overdue.length,
    todo: todo.length,
    dueToday: todo.filter((i) => midnight(Date.parse(i.due)) === midnight(now)).length,
    dueWeek: todo.filter((i) => Date.parse(i.due) - now < 7 * 24 * 3600e3).length,
    extraCredit: [...todo, ...lists.nodate].filter((i) => i.kind === 'extra').length,
  };
  return { overdue: lists.overdue, days, nodate: lists.nodate, marked: lists.marked, hidden, counts };
}

if (typeof module !== 'undefined') module.exports = { todoBucket, todoView };
else Object.assign(globalThis, { todoBucket, todoView });
