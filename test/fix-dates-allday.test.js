// An all-day calendar event is on the day Canvas names (all_day_date), wherever the student's
// computer is: Canvas stamps it with midnight where the school is, which west of the school is
// the evening before. And a deadline found on one lasts until the end of its day.
// Meant to pass under any TZ: run it also with TZ=America/Los_Angeles, America/Chicago,
// Europe/Berlin and Pacific/Kiritimati.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { BASE, fakeCanvas, course: canvasCourse } = require('./support/fake-canvas');
const { opened, course, iso } = require('./support/dashboard-page');
const { collectSnapshot } = require('../extension-only/lib/canvas');
const { acceptSnapshot } = require('../extension-only/lib/raw');
const { buildItems } = require('../extension-only/lib/classify');
const { todoView } = require('../extension-only/lib/todo');
const { courseSources, connect, withFoundDate } = require('../extension-only/lib/connections');
const { buildContext } = require('../extension-only/lib/chat-context');

// A Thursday morning, by the clock of whoever runs this.
const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const FRIDAY = new Date(2026, 11, 4).getTime();
// Midnight starting Friday, December 4, where each school is.
const SCHOOLS = {
  Chicago: '2026-12-04T06:00:00Z',
  'Los Angeles': '2026-12-04T08:00:00Z',
  Berlin: '2026-12-03T23:00:00Z',
  Kiritimati: '2026-12-03T10:00:00Z',
};
const rawEvents = (day = '2026-12-04') => Object.entries(SCHOOLS).map(([school, start], k) => ({
  id: 900 + k, context_code: 'course_1', title: `Exam in ${school}`, start_at: start, all_day: true, all_day_date: day, html_url: `${BASE}/calendar?event_id=${900 + k}`,
}));

test('the reader keeps the day Canvas gives an all-day event, and the To Do lists put it on that day', async () => {
  const canvas = fakeCanvas([
    [/^\/api\/v1\/courses\?/, () => ({ body: [canvasCourse(1, 'BIO 101')] })],
    [/^\/api\/v1\/courses\/\d+\/(assignment_groups|assignments)\?/, () => ({ body: [] })],
    [/^\/api\/v1\/announcements\?/, () => ({ body: [] })],
    [/^\/api\/v1\/calendar_events\?/, () => ({ body: rawEvents() })],
  ]);
  let read;
  try { read = await collectSnapshot(BASE, { pause: async () => {} }); } finally { canvas.restore(); }
  const kept = acceptSnapshot(null, BASE, read, 't');
  assert.deepEqual(kept.events.map((e) => e.all_day_date), ['2026-12-04', '2026-12-04', '2026-12-04', '2026-12-04']);
  const data = buildItems(kept.snapshot, BASE, { events: kept.events });
  assert.deepEqual(data.events.map((e) => e.allDayDate), ['2026-12-04', '2026-12-04', '2026-12-04', '2026-12-04']);
  const view = todoView(data, { now: NOW });
  assert.deepEqual(view.days.map((d) => [d.day, d.items.length]), [[FRIDAY, 4]]);
  assert.equal(view.upcoming.every((i) => Date.parse(i.due) === FRIDAY), true);
});

test('an all-day event without a usable day keeps the start Canvas gave, as events kept before this did', () => {
  const events = [
    { id: 1, courseId: 1, title: 'Old exam', start: '2026-12-04T18:00:00Z', allDay: true, key: true },
    { id: 2, courseId: 1, title: 'Odd exam', start: '2026-12-04T18:00:00Z', allDay: true, allDayDate: '2026-02-31', key: true },
    { id: 3, courseId: 1, title: 'Timed exam', start: '2026-12-04T18:00:00Z', allDay: false, allDayDate: '2026-12-09', key: true },
  ];
  const view = todoView({ items: [], events }, { now: NOW });
  assert.deepEqual(view.upcoming.map((i) => i.due), ['2026-12-04T18:00:00Z', '2026-12-04T18:00:00Z', '2026-12-04T18:00:00Z']);
  const data = buildItems([], BASE, { events: [{ id: 4, context_code: 'course_1', title: 'Exam', start_at: '2026-12-04T18:00:00Z', all_day: true, all_day_date: 'soon' }] });
  assert.deepEqual(data.events, []); // no such class here; the shape is checked below
  const one = buildItems([{ c: { id: 1, name: 'Bio', course_code: 'BIO 101' }, groups: [], as: [] }], BASE,
    { events: [{ id: 4, context_code: 'course_1', title: 'Exam', start_at: '2026-12-04T18:00:00Z', all_day: true, all_day_date: 'soon' },
      { id: 5, context_code: 'course_1', title: 'Quiz', start_at: '2026-12-04T18:00:00Z', all_day: false, all_day_date: '2026-12-04' }] });
  assert.deepEqual(one.events.map((e) => e.allDayDate), [null, null]);
});

test('the dashboard puts an all-day exam under Tomorrow wherever the school is, never under Today', async () => {
  const page = await opened({ snapshot: [course(1, 'BIO 101', [])], announcements: [], events: rawEvents(), warnings: [] }, { now: NOW });
  const app = page.$('app');
  const parts = app.querySelectorAll('h3, .list');
  const heads = [];
  for (let k = 0; k < parts.length; k++) {
    if (parts[k].tagName !== 'H3') continue;
    heads.push([page.text(parts[k]), parts[k + 1].querySelectorAll('.row').map((r) => page.text(r.querySelector('.title')).replace('Calendar event', ''))]);
  }
  assert.deepEqual(heads, [['TomorrowFriday, Dec 4', ['Exam in Berlin', 'Exam in Chicago', 'Exam in Kiritimati', 'Exam in Los Angeles']]]);
});

test('a deadline found on an all-day event has not passed during its own day, on the dashboard and in Ask Easel', async () => {
  const item = { id: 1, courseId: 1, name: 'Poster project', kind: 'graded', status: 'todo', due: null };
  // Today, Thursday December 3, for a school in Chicago.
  const events = [{ title: 'Poster project due', start: '2026-12-03T06:00:00Z', allDay: true, allDayDate: '2026-12-03', url: `${BASE}/calendar` }];
  const found = connect(item, [item], courseSources({ base: BASE, events }), { now: NOW });
  assert.equal(Date.parse(found.due.at), new Date(2026, 11, 3).getTime());
  assert.equal(found.due.timed, false);
  const late = new Date(2026, 11, 3, 23, 30).getTime();
  assert.deepEqual([withFoundDate(item, found, late).due, withFoundDate(item, found, late).allDay], [found.due.at, true]);
  // Past its day it stays undated, and carries what was found.
  const after = withFoundDate(item, found, new Date(2026, 11, 4, 0, 30).getTime());
  assert.deepEqual([after.due, Boolean(after.found)], [null, true]);

  // The dashboard, with the calendar Canvas gave: on today's list, and not said to have passed.
  const page = await opened({
    snapshot: [course(1, 'BIO 101', [{ id: 1, name: 'Poster project', due_at: null }])], announcements: [], warnings: [],
    events: [{ id: 7, context_code: 'course_1', title: 'Poster project due', start_at: '2026-12-03T06:00:00Z', all_day: true, all_day_date: '2026-12-03', html_url: `${BASE}/calendar` }],
  }, { now: NOW });
  const row = page.$('app').querySelectorAll('.row').find((r) => page.text(r.querySelector('.title')) === 'Poster project');
  assert.ok(row, 'the poster project is listed');
  assert.match(page.text(row), /says Dec 3/);
  assert.doesNotMatch(page.text(row), /has passed/);
  assert.equal(page.text(page.$('app').querySelectorAll('h3')[0]), 'TodayThursday, Dec 3');

  // Ask Easel: upcoming, not overdue; and the calendar line names the school's day.
  const data = buildItems([{ c: { id: 1, name: 'Bio', course_code: 'BIO 101' }, groups: [], as: [{ id: 1, name: 'Poster project', points_possible: 10, published: true, submission_types: ['online_upload'] }] }], BASE,
    { events: [{ id: 8, context_code: 'course_1', title: 'Midterm exam', start_at: SCHOOLS.Chicago, all_day: true, all_day_date: '2026-12-04', html_url: `${BASE}/calendar` }] });
  const { overview, files } = buildContext({
    data, rawAnnouncements: [], details: new Map(), custom: [], manualDone: {}, syllabi: { summary: () => null, text: () => '' },
    activity: [], fetchedAt: iso(NOW), error: null, signedOut: false, connections: (i) => (i.id === 1 ? found : null),
  }, NOW);
  const section = (title) => overview.split(/\n## /).find((part) => part.startsWith(title)) || '';
  assert.match(section('Upcoming'), /Poster project/);
  assert.doesNotMatch(section('Overdue'), /Poster project/);
  assert.match(section('Exam-like calendar events'), /Midterm exam \| Fri, Dec 4, 2026, all day \(tomorrow\)/);
  const classFile = [...files.entries()].find(([name]) => name.startsWith('courses/'))[1];
  assert.match(classFile, /Midterm exam \| Fri, Dec 4, 2026, all day \(tomorrow\)/);
});
