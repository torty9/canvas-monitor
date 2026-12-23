// What the To Do tab shows, worked out from the classified items: which list every
// item belongs on right now, and the upcoming ones grouped by day.
//
// Plain JavaScript, like classify.js next to it, so an extension page can load it.

// Where one item belongs. Returns { list }, { hidden: reason }, or null when it is not shown at all.
// `marked` holds the ids the student marked done by hand.
function todoBucket(i, now, marked) {
  const due = i.due ? Date.parse(i.due) : null;
  // Something for a whole day is stamped with the start of that day, and is not over before the day is.
  const future = due != null && (i.allDay ? todoDayEnd(due) : due) >= now;
  const canvasDone = i.status !== 'todo';
  // Canvas also calls an assignment locked while a module asks for something else first, or its
  // opening date is still ahead. Only one whose closing date has passed is gone for good, and that needs
  // no word from Canvas: it can pass while this page is open, or while Canvas cannot be reached.
  const closed = Boolean(i.lockAt && Date.parse(i.lockAt) <= now);
  if (i.kind === 'event') {
    if (!future) return null;
    return i.key ? { list: 'upcoming' } : { hidden: 'Calendar event, not an assignment' };
  }
  if (i.reminderFor) return future ? { hidden: `A reminder for “${i.reminderFor}”, which has the date` } : null;
  if (i.kind === 'ungraded') {
    if (future || (due == null && !canvasDone && !i.inPerson && !closed)) return { hidden: i.why };
    return null;
  }
  if (future) return { list: 'upcoming' };
  if (canvasDone) return null;
  const byHand = marked.has(i.id);
  if (due != null) {
    if (i.inPerson || closed) return null;
    if (byHand) return { list: 'marked' };
    // Something the student added (an exam, say) is over once its time has passed. Canvas knows nothing of it,
    // so nobody can say that it is late: it has a list of its own until it is marked done or removed.
    if (i.custom) return { list: 'past' };
    // Optional work that was not done is not late work.
    return i.kind === 'extra' ? { hidden: 'Extra credit, and its date has passed' } : { list: 'overdue' };
  }
  if (i.inPerson) return { hidden: 'No date, and nothing to submit online' };
  return closed ? null : { list: byHand ? 'marked' : 'nodate' };
}

// The last moment of the local day that `ms` falls on.
function todoDayEnd(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - 1;
}

// An all-day event's day as Canvas names it ("2026-12-10") -> the start of that day here (ISO), or null.
// Its start time is midnight where the school is, which west of the school is still the day before.
function todoDayStart(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof day === 'string' ? day : '');
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getDate() === Number(m[3]) && d.getMonth() === Number(m[2]) - 1 ? d.toISOString() : null;
}

// data: what buildItems() returns. options: { now (ms), manualDone (ids marked done by hand) }.
// Returns { overdue, upcoming, days: [{ day, items }], past, nodate, marked, hidden: [{ item, reason }], left: { today, week, extra }, counts }.
// `past` is what the student added and has not marked done, once its time has passed: in no count.
// `days` is `upcoming` by day; `day` is local midnight in ms. Every list is sorted the way the dashboard shows it.
function todoView(data, options = {}) {
  const now = options.now == null ? Date.now() : options.now;
  const marked = new Set(options.manualDone || []);
  const lists = { overdue: [], upcoming: [], past: [], nodate: [], marked: [] };
  const hidden = [];
  const events = (data.events || []).map((e) => ({
    id: 'e-' + e.id, courseId: e.courseId, name: e.title, url: e.url, kind: 'event', key: e.key,
    status: 'todo', points: 0, due: (e.allDay && todoDayStart(e.allDayDate)) || e.start, allDay: e.allDay,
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
  lists.past.sort(byDue);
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
  const left = {
    today: todo.filter((i) => midnight(Date.parse(i.due)) === midnight(now)),
    week: todo.filter((i) => Date.parse(i.due) - now < 7 * 24 * 3600e3),
    extra: [...todo, ...lists.nodate].filter((i) => i.kind === 'extra'),
  };
  const counts = { overdue: lists.overdue.length, todo: todo.length, dueToday: left.today.length, dueWeek: left.week.length, extraCredit: left.extra.length };
  return { overdue: lists.overdue, upcoming: lists.upcoming, days, past: lists.past, nodate: lists.nodate, marked: lists.marked, hidden, left, counts };
}

if (typeof module !== 'undefined') module.exports = { todoBucket, todoView, todoDayEnd, todoDayStart };
else Object.assign(globalThis, { todoBucket, todoView, todoDayEnd, todoDayStart });
