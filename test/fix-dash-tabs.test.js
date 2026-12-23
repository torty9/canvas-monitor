// The dashboard's three tabs, drawn by the real page scripts from a term's worth of Canvas
// (test/support/dashboard-page.js), and the ways a tab used to end up blank or wrong.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dashboardPage, opened, term, course, iso, plain, DAY, HOUR } = require('./support/dashboard-page');

// A Thursday morning, by the clock of whoever runs this.
const NOW = new Date(2026, 11, 3, 10, 20).getTime();
const hw = (id, days, extra = {}) => ({ id, name: 'Homework ' + id, due_at: iso(NOW + days * DAY), ...extra });
const quiet = { announcements: [], events: [], warnings: [] };
// The rows under the heading that starts with these words, as their titles.
const under = (page, heading) => {
  const part = page.$('app').querySelectorAll('section, details').find((s) => (page.text(s.querySelector('h2, summary')) || '').startsWith(heading));
  return part ? part.querySelectorAll('.row, .plain').map((r) => page.text(r.querySelector('.title'))) : null;
};
const rowOf = (page, title) => page.$('app').querySelectorAll('.row').find((r) => page.text(r.querySelector('.title')).startsWith(title));
const show = async (page, tab) => { page.$('tab-' + tab).click(); await page.settle(); };

test('the three tabs draw from a term of Canvas, each with its way to Settings', async () => {
  const page = await opened(term(NOW), { now: NOW });
  const app = page.$('app');
  assert.equal(app.getAttribute('aria-busy'), 'false');
  assert.equal(page.$('tabs').hidden, false);

  // ----- To Do -----
  assert.match(page.text(app), /^Thursday, December 3Good morning1 overdue\. Next up: Problem set 5, due in 24 hours\./);
  assert.equal(page.text(app.querySelector('.stats')), '1Overdue0Due today3Next 7 days0Extra credit');
  assert.deepEqual(under(page, 'Overdue'), ['Problem set 4']);
  assert.deepEqual(under(page, 'Upcoming'), ['Exam 2Calendar event', 'Problem set 5', 'Lab reportSubmitted', 'Essay 2', 'Midterm examCalendar event', 'Draft 1']);
  assert.deepEqual(under(page, 'No due date'), ['Final project', 'Reading journal']);
  assert.deepEqual(under(page, 'Nothing posted yet'), ['Exams']);
  assert.deepEqual(under(page, 'Not shown above (2)'), ['Museum visit (extra credit)Extra credit', 'Office hours']);
  assert.equal(page.text(page.$('count-todo')), '4');
  assert.equal(page.$('tab-todo').getAttribute('aria-label'), 'To Do, 4 left');
  // An exam for the whole of today is on today's list all day, and is not called late.
  const exam = rowOf(page, 'Exam 2');
  assert.equal(page.text(exam.querySelector('.when')), 'All daytoday');
  assert.doesNotMatch(exam.querySelector('.when .r').className, /late/);
  assert.equal(page.text(app.querySelectorAll('h3')[0]), 'TodayThursday, Dec 3');
  // Optional work that went by is not in the red count, and says why it is where it is.
  assert.match(page.text(rowOf(page, 'Museum visit')), /Extra credit, and its date has passed/);
  // Locked by a module, not closed: listed, and said.
  assert.match(page.text(rowOf(page, 'Final project')), /Locked in Canvas for now/);
  // A class shows its chip once it has something to show; one with nothing in Canvas has none yet.
  assert.deepEqual(app.querySelectorAll('.chip').map((c) => page.text(c)), ['BIO 110C', 'ENG 150', 'HIS 315K']);

  // ----- Classes -----
  await show(page, 'classes');
  const cards = app.querySelectorAll('.card');
  assert.deepEqual(cards.map((c) => page.text(c.querySelector('h2'))), ['BIO 110C', 'ENG 150', 'HIS 315K']);
  assert.match(page.text(cards[0]), /In Canvas88\.5%B\+/);
  assert.match(page.text(cards[0]), /Homework40%Exams · nothing posted60%/);
  assert.match(page.text(cards[2]), /In Canvas–No grade shown/);

  // ----- Updates -----
  await show(page, 'updates');
  assert.deepEqual(app.querySelectorAll('.row .title').map((t) => page.text(t)), ['Problem set 5']);
  assert.match(page.text(app), /“Problem set 5 is due Friday at 5pm\.”/);

  // On every tab: the foot of the page, with Settings and Privacy (a narrow window has no gear in the bar),
  // the way to rate Easel in the Chrome Web Store, in a tab of its own,
  // and when Canvas was last read (a narrow window has only a coloured dot for it).
  for (const tab of ['todo', 'classes', 'updates']) {
    await show(page, tab);
    const foot = app.querySelector('footer');
    assert.ok(foot, tab);
    assert.deepEqual(foot.querySelectorAll('a').map((a) => a.href), ['settings.html', 'privacy.html', 'https://chromewebstore.google.com/detail/ifibpaanljflbcnfpdohkpmcmoaofpek/reviews'], tab);
    const rate = foot.querySelectorAll('a')[2];
    assert.deepEqual([page.text(rate), rate.getAttribute('target'), rate.getAttribute('rel')], ['Rate Easel', '_blank', 'noopener'], tab);
    assert.equal(page.text(foot.querySelector('.read')), 'Updated just now', tab);
  }
});

test('sparse and odd answers from Canvas: every tab and every sheet still draws', async () => {
  const snapshot = [
    { c: { id: 1, course_code: null, name: null, score: 91.234, grade: 'A-', apply_assignment_group_weights: true },
      groups: [{ id: 10, name: 'Exams', group_weight: 60 }, { id: 11, name: null, group_weight: 40 }, { id: 12, name: 'Empty', group_weight: 0 }],
      as: [
        { id: 101, name: null, due_at: null, points_possible: null, assignment_group_id: 10 },
        { id: 102, name: '  ', due_at: iso(NOW - 3 * DAY), points_possible: 5, assignment_group_id: 11, submission_types: ['online_upload'], submission: null },
        { id: 103, name: 'Same time A', due_at: iso(NOW + DAY), points_possible: 5, assignment_group_id: 11, submission_types: ['online_quiz'] },
        { id: 104, name: 'Same time A', due_at: iso(NOW + DAY), points_possible: 5, assignment_group_id: 11, submission_types: ['online_quiz'], submission: { workflow_state: 'graded', score: 4 } },
        { id: 105, name: 'Extra credit thing', due_at: null, points_possible: 0, assignment_group_id: 999, submission_types: ['online_upload'] },
        { id: 106, name: 'Discussion', due_at: null, points_possible: 10, assignment_group_id: 11, submission_types: ['discussion_topic'], checkpoints: [{ tag: 'reply_to_topic', due_at: iso(NOW + 2 * DAY), points_possible: 5 }, { tag: 'reply_to_entry', due_at: null, points_possible: null }] },
        { id: 107, name: 'Locked', due_at: iso(NOW + 40 * DAY), unlock_at: iso(NOW + 30 * DAY), lock_at: iso(NOW + 45 * DAY), locked_for_user: true, points_possible: 20, assignment_group_id: 10, submission_types: ['on_paper'] },
      ] },
    course(2, 'HIS 315K', []),
  ];
  const announcements = [
    { id: 1, context_code: 'course_1', title: null, posted_at: null, text: null },
    { id: 2, context_code: 'course_1', title: 'Exam due Friday 5pm', posted_at: iso(NOW - DAY), text: 'The exam is due Friday at 5pm. No exceptions.' },
    { id: 3, context_code: 'course_9', title: 'Other class', posted_at: iso(NOW - DAY), text: 'x' },
  ];
  const events = [{ id: 5, context_code: 'course_1', title: null, start_at: iso(NOW + DAY), all_day: false }, { id: 6, context_code: 'course_1', title: 'Midterm exam', start_at: iso(NOW + 2 * DAY) }, { id: 7, context_code: 'user_3', title: 'Mine', start_at: iso(NOW + DAY) }];
  const page = await opened({ snapshot, announcements, events, warnings: ['BIO: Canvas answered 500', 'Announcements: Canvas answered 403', 'odd warning without a colon'] },
    { now: NOW, toured: false, before: (p) => p.localStorage.setItem('cm.allAnnouncements', 'true') });
  // The tour starts by itself on a first visit, and ends.
  assert.ok(page.doc.querySelector('.tour'));
  page.run('endTour()');
  let sheets = 0;
  for (const link of page.$('app').querySelectorAll('button.link')) {
    link.click();
    await page.settle();
    const sheet = page.sheet();
    if (sheet) { sheets += 1; sheet.close(); }
  }
  assert.equal(sheets, 6);
  for (const tab of ['classes', 'updates', 'todo']) {
    await show(page, tab);
    assert.doesNotMatch(page.text(page.$('app')), /couldn’t draw|can’t be shown|undefined|\bnull\b|NaN/, tab);
    assert.ok(page.$('app').querySelector('footer'), tab);
  }
  assert.equal(page.text(page.$('banners')), 'Couldn’t read announcements this time.Details Error 403Try againCouldn’t read BIO this time, so its work isn’t shown yet.Details BIO: Error 500Try againCouldn’t read a class this time. What’s shown for it may be out of date.Details a class: odd warning without a colonTry again');
});

test('a graded category with an event of its name on the class calendar is not listed again under Nothing posted yet', async () => {
  const groups = [{ id: 10, name: 'Problem sets', group_weight: 70 }, { id: 11, name: 'Final exam', group_weight: 30 }];
  const school = 'https://school.instructure.com';
  const withEvent = (events) => ({ ...quiet, snapshot: [course(1, 'MATH 201', [hw(11, 2)], { weighted: true, groups })], events });
  const exam = { id: 9, context_code: 'course_1', title: 'Final exam', start_at: iso(NOW + 9 * DAY), all_day: false, html_url: `${school}/calendar?event_id=9` };
  // Nothing on the calendar: the category is the only sign of the exam, and is listed.
  let page = await opened(withEvent([]), { now: NOW });
  assert.deepEqual(under(page, 'Nothing posted yet'), ['Final exam']);
  // The calendar has it: the event is on the list with its date, once, and the category is not listed again.
  page = await opened(withEvent([exam]), { now: NOW });
  assert.equal(under(page, 'Nothing posted yet'), null);
  assert.deepEqual(under(page, 'Upcoming').filter((t) => /Final exam/.test(t)), ['Final examCalendar event']);
});

test('Classes lists each class’s finished work, newest first, with its score, and each one opens its sheet', async () => {
  const page = await opened(term(NOW), { now: NOW });
  await show(page, 'classes');
  const cards = page.$('app').querySelectorAll('.card');
  const finished = (card) => card.querySelectorAll('details.finished');
  // BIO has one graded and one submitted; ENG and HIS have nothing finished, and no empty list is drawn.
  assert.deepEqual(cards.map((c) => finished(c).length), [1, 0, 0]);
  const box = finished(cards[0])[0];
  assert.equal(page.text(box.querySelector('summary')), 'Done in Canvas (2)');
  assert.deepEqual(box.querySelectorAll('.row .title').map((t) => page.text(t)), ['Lab reportSubmitted', 'Problem set 3Graded']);
  assert.match(page.text(box.querySelectorAll('.row')[1].querySelector('.meta')), /9 of 10 pts/);
  // Nothing in it can be marked done by hand: Canvas already counts it as done.
  assert.equal(box.querySelectorAll('button.check').length, 0);
  box.querySelectorAll('.row')[1].querySelector('button.link').click();
  await page.settle();
  assert.match(page.text(page.sheet()), /Problem set 3/);
  page.sheet().close();
});

test('a hand-added item whose class has left Canvas: To Do still draws, the item sits under a stand-in class and can be removed', async () => {
  const two = { snapshot: [course(1, 'BIO 110C', [hw(11, 2)]), course(2, 'HIS 315K', [hw(21, 3)])], ...quiet };
  let page = await opened(two, { now: NOW });
  for (const [name, due] of [['Final exam', iso(NOW + 5 * DAY)], ['Term paper', null]]) {
    const res = await page.run(`easelFetch('/api/custom', { method: 'POST', body: ${JSON.stringify(JSON.stringify({ name, courseId: 2, kind: 'graded', due }))} })`);
    assert.equal(res.ok, true);
  }
  // The term ends, or the class is dropped: Canvas lists one class less. Then the dashboard is opened again.
  await page.accept({ snapshot: [course(1, 'BIO 110C', [hw(11, 2)])], ...quiet });
  const kept = page.storage;
  page = await opened(null, { now: NOW, before: (p) => { p.storage = kept; } });

  assert.deepEqual(page.rows(), ['Homework 11', 'Final exam', 'Term paper']);
  const row = rowOf(page, 'Final exam');
  assert.equal(page.text(row.querySelector('.meta')), 'No longer in Canvas · Added by you');
  assert.equal(page.text(page.$('syncText')), 'Updated just now');
  // Canvas was read on opening, as on every opening.
  assert.ok(page.sent.some((m) => m.type === 'sync'));
  // Its sheet opens too.
  row.querySelector('button.link').click();
  await page.settle();
  assert.match(page.text(page.sheet()), /No longer in CanvasFinal exam/);
  page.sheet().close();

  // Removing it: off file at once, and no box from the browser to answer. It could not be added again
  // (its class is gone), so the page says it was removed and offers no Undo that could not work.
  const remove = rowOf(page, 'Final exam').querySelector('.side button');
  assert.equal(remove.getAttribute('aria-label'), 'Remove: Final exam');
  remove.click();
  await page.settle();
  assert.deepEqual(page.rows(), ['Homework 11', 'Term paper']);
  assert.deepEqual((await page.data()).items.filter((i) => i.custom).map((i) => i.name), ['Term paper']);
  assert.equal(page.text(page.doc.querySelector('.toast')), 'Removed: Final exam');
  assert.equal(page.doc.querySelector('.toast button'), null);
  await page.advance(6100);
  assert.equal(page.doc.querySelector('.toast'), null);
  assert.deepEqual(page.rows(), ['Homework 11', 'Term paper']);
  // The other tabs were never in question.
  await show(page, 'classes');
  assert.match(page.text(page.$('app')), /^ClassesThe grade in Canvas, beside/);
  await show(page, 'todo');
  assert.deepEqual(page.rows(), ['Homework 11', 'Term paper']);
});

test('after another Canvas is connected, items added by hand for the first one do not stop the page', async () => {
  let page = await opened({ snapshot: [course(1, 'BIO 110C', [hw(11, 2)])], ...quiet }, { now: NOW });
  await page.run(`easelFetch('/api/custom', { method: 'POST', body: ${JSON.stringify(JSON.stringify({ name: 'Final exam', courseId: 1, kind: 'graded', due: iso(NOW + 5 * DAY) }))} })`);
  const kept = page.storage;
  // Settings > Canvas > Change, then the dashboard opens and reads the other school.
  await page.setCanvas('https://other.instructure.com');
  page = dashboardPage({ now: NOW });
  page.storage = kept;
  page.worker = async (m) => {
    if (m.type === 'sync') { await page.accept({ snapshot: [course(77, 'CHEM 301', [hw(771, 2)])], ...quiet }); return { ok: true, error: null }; }
    return m.type === 'ai-status' ? { on: false } : { ok: false };
  };
  assert.deepEqual(page.start(), []);
  await page.settle(60);
  // What was added for the first school stays with it: it is not shown under the other one,
  // and it is there again when the first is connected again.
  assert.deepEqual(page.rows(), ['Homework 771']);
  await page.setCanvas('https://school.instructure.com');
  const back = dashboardPage({ now: NOW });
  back.storage = kept;
  back.worker = async (m) => {
    if (m.type === 'sync') { await back.accept({ snapshot: [course(1, 'BIO 110C', [hw(11, 2)])], ...quiet }); return { ok: true, error: null }; }
    return m.type === 'ai-status' ? { on: false } : { ok: false };
  };
  assert.deepEqual(back.start(), []);
  await back.settle(60);
  assert.ok(back.rows().some((r) => r.startsWith('Final exam')), back.rows().join(' | '));
});

test('one tab that cannot be drawn says so and leaves the others working; the first read of Canvas runs even if the first draw fails', async () => {
  const page = await opened(term(NOW), { now: NOW });
  page.run('viewClasses = () => { throw new Error("boom"); }');
  await show(page, 'classes');
  assert.match(page.text(page.$('app')), /^This tab can’t be shown right nowThe other tabs still work\..*boom$/);
  assert.equal(page.$('app').getAttribute('aria-busy'), 'false');
  await show(page, 'updates');
  assert.match(page.text(page.$('app')), /^Updates/);
  await show(page, 'todo');
  assert.deepEqual(under(page, 'Overdue'), ['Problem set 4']);

  // The page's first draw throws somewhere else: Canvas is read all the same, and the next draw shows the page.
  const again = dashboardPage({ now: NOW });
  await again.setCanvas('https://school.instructure.com');
  await again.accept(term(NOW));
  again.worker = async (m) => (m.type === 'sync' ? { ok: true, error: null } : m.type === 'ai-status' ? { on: false } : { ok: false });
  assert.deepEqual(again.start(), []);
  again.run('{ const real = syncCounts; let first = true; syncCounts = (m) => { if (first) { first = false; throw new Error("boom"); } return real(m); }; }');
  await again.settle();
  assert.ok(again.sent.some((m) => m.type === 'sync'));
  assert.deepEqual(under(again, 'Overdue'), ['Problem set 4']);
});

test('Add item offers every class, also one with nothing graded in Canvas; with no classes at all the page says so', async () => {
  const page = await opened(term(NOW), { now: NOW });
  assert.equal(page.$('add').hidden, false);
  page.$('add').click();
  await page.settle();
  const sheet = page.sheet();
  assert.deepEqual(sheet.querySelector('#add-course').children.map((o) => page.text(o)), ['BIO 110C', 'ENG 150', 'HIS 315K', 'M 408D']);
  // With no name, the sheet says so in its own words, beside the field, and nothing is added.
  sheet.querySelector('button[type=submit]').click();
  await page.settle();
  assert.ok(page.sheet(), 'still open');
  assert.match(page.text(sheet), /Enter a name for the item\./);
  assert.equal(sheet.querySelector('#add-name').getAttribute('aria-invalid'), 'true');
  sheet.querySelector('#add-name').value = 'Final exam';
  sheet.querySelector('#add-course').value = '1303';
  sheet.querySelector('button[type=submit]').click();
  await page.settle();
  assert.equal(page.sheet(), null, 'added, and the sheet closed');
  assert.deepEqual(under(page, 'No due date'), ['Final exam', 'Final project', 'Reading journal']);
  assert.match(page.text(rowOf(page, 'Final exam')), /M 408D · Added by you/);
  assert.ok(page.$('app').querySelectorAll('.chip').some((c) => page.text(c) === 'M 408D'));

  // Start of term: classes, and nothing posted in any of them. All of them are offered.
  const early = await opened({ snapshot: [course(1, 'BIO 110C', []), course(2, 'HIS 315K', [])], ...quiet }, { now: NOW });
  early.$('add').click();
  await early.settle();
  assert.deepEqual(early.sheet().querySelector('#add-course').children.map((o) => early.text(o)), ['BIO 110C', 'HIS 315K']);

  // Canvas lists no classes at all (the wrong account, or between terms): not "all caught up", and nothing to add to.
  const none = await opened({ snapshot: [], ...quiet }, { now: NOW });
  assert.equal(none.$('add').hidden, true);
  const text = none.text(none.$('app'));
  assert.match(text, /Canvas lists no classes for you right now\.No classes right nowCanvas lists no current classes for this account\./);
  assert.doesNotMatch(text, /all caught up|Nothing due/);
  assert.equal(none.$('app').querySelector('.empty a').href, 'settings.html#canvas');
});

test('the number on Updates counts what the tab lists, and "All" says how many it shows and offers the rest', async () => {
  const ann = (id, hoursAgo, title, text) => ({ id, context_code: 'course_1', title, posted_at: iso(NOW - hoursAgo * HOUR), text, html_url: 'https://school.instructure.com/courses/1/discussion_topics/' + id });
  const collected = { snapshot: [course(1, 'BIO 110C', [hw(11, 2)])], events: [], warnings: [],
    announcements: [ann(501, 5, 'Office hours moved', 'I will be in room 2.224 from now on.'), ann(502, 20, 'Slides posted', 'The slides from lecture are in Files.')] };
  // Two new announcements, neither with a date: the tab opens on "With dates" and would show neither, so it counts neither.
  let page = await opened(collected, { now: NOW });
  assert.equal(page.text(page.$('count-updates')), '');
  assert.equal(page.$('tab-updates').getAttribute('aria-label'), 'Updates');
  // A third one that names a date: counted, and there when the tab is opened.
  collected.announcements.push(ann(503, 2, 'Quiz moved', 'The quiz is due Friday at 5pm now.'));
  page = await opened(collected, { now: NOW });
  assert.equal(page.text(page.$('count-updates')), '1');
  assert.equal(page.$('tab-updates').getAttribute('aria-label'), 'Updates, 1 new');
  await show(page, 'updates');
  assert.deepEqual(page.$('app').querySelectorAll('.row .title').map((t) => page.text(t)), ['Quiz moved']);
  // The switch is beside the heading, not part of it.
  assert.equal(page.text(page.$('app').querySelector('section h2')), 'Announcementsthat mention a date');
  assert.equal(page.$('app').querySelector('h2 button'), null);
  assert.equal(page.text(page.$('app').querySelector('.head .seg')), 'With datesAll 3');
  // With "All" chosen, all three count as new, and all three are listed.
  page = await opened(collected, { now: NOW, before: (p) => p.localStorage.setItem('cm.allAnnouncements', 'true') });
  assert.equal(page.text(page.$('count-updates')), '3');
  await show(page, 'updates');
  assert.deepEqual(page.$('app').querySelectorAll('.row .title').map((t) => page.text(t)), ['Quiz moved', 'Office hours moved', 'Slides posted']);
  await show(page, 'todo');
  assert.equal(page.text(page.$('count-updates')), '', 'seen');

  // Seventy announcements: sixty are listed, the page says so, and the rest is one press away.
  const many = { ...collected, announcements: Array.from({ length: 70 }, (_, n) => ann(600 + n, n + 1, `Note ${n + 1}`, 'Nothing with a date.')) };
  page = await opened(many, { now: NOW, before: (p) => p.localStorage.setItem('cm.allAnnouncements', 'true') });
  await show(page, 'updates');
  assert.equal(page.$('app').querySelectorAll('section .row').length, 60);
  const more = page.find(page.$('app'), 'p.hint', 'Showing the newest');
  assert.equal(page.text(more), 'Showing the newest 60 of 70. Show all 70');
  more.querySelector('button').click();
  await page.settle();
  assert.equal(page.$('app').querySelectorAll('section .row').length, 70);
  assert.equal(page.find(page.$('app'), 'p.hint', 'Showing the newest'), null);
});

test('what was sound stays sound: marks, hidden classes, finished work and the boxes that filter', async () => {
  const page = await opened(term(NOW), { now: NOW });
  const marks = [];
  page.doc.addEventListener('easel-marks', (e) => marks.push(plain(e.detail)));
  // Mark done from the row's circle: kept, shown, and told to whoever listens (the open assignment sheet does).
  rowOf(page, 'Problem set 4').querySelector('button.check').click();
  await page.settle();
  assert.deepEqual((await page.data()).manualDone, [2]);
  assert.deepEqual(under(page, 'Marked done'), ['Problem set 4Marked done']);
  assert.equal(under(page, 'Overdue'), null);
  assert.equal(page.text(page.doc.querySelector('.toast')), 'Marked done: Problem set 4Undo');
  // The toast is read out from the page's status line, once.
  await page.advance(100);
  assert.equal(page.text(page.$('say')), 'Marked done: Problem set 4. To undo, press Ctrl+Z.');
  assert.equal(page.doc.querySelector('.toast').getAttribute('role'), null);
  // Undo from the toast.
  page.doc.querySelector('.toast button').click();
  await page.settle();
  assert.deepEqual((await page.data()).manualDone, []);
  assert.deepEqual(under(page, 'Overdue'), ['Problem set 4']);
  assert.deepEqual(marks, [{ id: 2, error: null }, { id: 2, error: null }]);
  // A mark that cannot be kept: the same word goes out, with the sentence the student is shown.
  await page.run('setMark(999, true)');
  await page.settle();
  assert.deepEqual(marks[2], { id: 999, error: 'Couldn’t mark that done. Unknown assignment.' });
  assert.match(page.text(page.$('banners')), /Couldn’t mark that done\. Unknown assignment\./);

  // Hide a class: its rows go, the choice is kept.
  page.find(page.$('app'), '.chip', 'HIS 315K').click();
  await page.settle();
  assert.deepEqual(under(page, 'Upcoming'), ['Exam 2Calendar event', 'Problem set 5', 'Lab reportSubmitted', 'Midterm examCalendar event', 'Draft 1']);
  assert.equal(under(page, 'No due date'), null);
  assert.deepEqual(JSON.parse(page.localStorage.getItem('cm.hiddenCourses')), [1202]);
  // Finished work can be put away.
  assert.match(page.text(page.$('app').querySelector('.switch')), /^Show done \(1\)$/);
  const box = page.$('app').querySelector('.switch input');
  box.checked = false;
  box.fire('change');
  await page.settle();
  assert.deepEqual(under(page, 'Upcoming'), ['Exam 2Calendar event', 'Problem set 5', 'Midterm examCalendar event', 'Draft 1']);
  // A box filters to what it counts.
  page.find(page.$('app'), 'button.stat', 'Overdue').click();
  await page.settle();
  assert.deepEqual(page.rows(), ['Problem set 4']);
  assert.match(page.text(page.$('app')), /Only showing: overdue/);
  // A box and a row are buttons: they hold words, not blocks.
  assert.equal(page.$('app').querySelectorAll('button div').length, 0);
});

test('"Show done (N)" counts every done item on the page: an overdue item marked done too, the same with the switch on or off, and not the classes switched off', async () => {
  const two = { snapshot: [
    course(1, 'BIO 110C', [hw(11, -2), hw(12, 2)]),
    course(2, 'HIS 315K', [hw(21, 3), hw(22, 4, { submission: { workflow_state: 'submitted', submitted_at: iso(NOW - HOUR) } })]),
  ], ...quiet };
  const page = await opened(two, { now: NOW });
  const label = () => page.text(page.$('app').querySelector('.switch'));
  const flip = async (on) => { const box = page.$('app').querySelector('.switch input'); box.checked = on; box.fire('change'); await page.settle(); };
  // Only the item handed in so far.
  assert.equal(label(), 'Show done (1)');
  // An overdue item marked done leaves Upcoming alone and goes to Marked done: it is counted all the same.
  rowOf(page, 'Homework 11').querySelector('button.check').click();
  await page.settle();
  assert.deepEqual(under(page, 'Marked done'), ['Homework 11Marked done']);
  assert.equal(label(), 'Show done (2)');
  // One in Upcoming marked by hand: counted once, wherever the switch puts it.
  rowOf(page, 'Homework 12').querySelector('button.check').click();
  await page.settle();
  assert.equal(label(), 'Show done (3)');
  await flip(false);
  assert.deepEqual(under(page, 'Marked done'), ['Homework 11Marked done', 'Homework 12Marked done']);
  assert.equal(label(), 'Show done (3)');
  await flip(true);
  assert.equal(label(), 'Show done (3)');
  // A class switched off takes its done items out of the number.
  page.find(page.$('app'), '.chip', 'BIO 110C').click();
  await page.settle();
  assert.equal(label(), 'Show done (1)');
  page.find(page.$('app'), '.chip', 'HIS 315K').click();
  page.find(page.$('app'), '.chip', 'BIO 110C').click();
  await page.settle();
  // Only BIO is shown, and all of it is done: the page is quiet, and says which class is left out. The switch has nothing
  // to do there; the item gone late is under Marked done, and the one ahead under the quiet page's own Done list.
  assert.equal(label(), null);
  assert.match(page.text(page.$('app').querySelector('.empty')), /^HIS 315K is hidden/);
  assert.deepEqual(under(page, 'Marked done'), ['Homework 11Marked done']);
  assert.deepEqual(under(page, 'Done (1)'), ['Homework 12Marked done']);
});

test('an overdue item marked done is the only done thing on the page: the switch reads "Show done (1)", switch on or off', async () => {
  const one = { snapshot: [course(1, 'BIO 110C', [hw(11, -2), hw(12, 2)])], ...quiet };
  const page = await opened(one, { now: NOW });
  const label = () => page.text(page.$('app').querySelector('.switch'));
  assert.equal(label(), 'Show done');
  rowOf(page, 'Homework 11').querySelector('button.check').click();
  await page.settle();
  assert.equal(label(), 'Show done (1)');
  const box = page.$('app').querySelector('.switch input');
  box.checked = false;
  box.fire('change');
  await page.settle();
  assert.equal(label(), 'Show done (1)');
});

test('the bin takes a hand-added item off file at once, and Undo puts it back as it was', async () => {
  let page = await opened(term(NOW), { now: NOW });
  const due = iso(NOW + 8 * DAY);
  await page.run(`easelFetch('/api/custom', { method: 'POST', body: ${JSON.stringify(JSON.stringify({ name: 'Bonus reflection', courseId: 1404, kind: 'extra', due, note: 'One page' }))} })`);
  await page.changed(['easel.custom']);
  const mine = async (p) => (await p.data()).items.filter((i) => i.custom);
  const [first] = await mine(page);
  // Marked done by hand, so there is a mark to bring back too.
  rowOf(page, 'Bonus reflection').querySelector('button.check').click();
  await page.settle();
  assert.deepEqual((await page.data()).manualDone, [first.id]);

  rowOf(page, 'Bonus reflection').querySelector('.side button').click();
  await page.settle();
  assert.equal(rowOf(page, 'Bonus reflection'), undefined);
  assert.equal(page.text(page.doc.querySelector('.toast')), 'Removed: Bonus reflectionUndo');
  // Off file already, with its mark: nothing waits for the toast.
  assert.deepEqual(await mine(page), []);
  assert.deepEqual((await page.data()).manualDone, []);
  // A reload a second later (or a walk to Settings and back) finds it gone.
  await page.advance(1000);
  const kept = page.storage;
  const reloaded = await opened(null, { now: NOW + 1000, before: (p) => { p.storage = kept; } });
  assert.equal(rowOf(reloaded, 'Bonus reflection'), undefined);
  assert.deepEqual(await mine(reloaded), []);

  // Undo, on the page that was left open: the same item again, done mark and all.
  page.doc.querySelector('.toast button').click();
  await page.settle();
  const [again] = await mine(page);
  const fields = ({ name, courseId, kind, due: when, note, url }) => ({ name, courseId, kind, due: when, note, url });
  assert.deepEqual(fields(again), fields(first));
  assert.deepEqual(fields(again), { name: 'Bonus reflection', courseId: 1404, kind: 'extra', due: new Date(due).toISOString(), note: 'One page', url: 'https://school.instructure.com/courses/1404' });
  assert.deepEqual((await page.data()).manualDone, [again.id]);
  assert.match(page.text(rowOf(page, 'Bonus reflection')), /Marked done/);
  // One that was not marked comes back unmarked.
  rowOf(page, 'Bonus reflection').querySelector('button.check').click();
  await page.settle();
  rowOf(page, 'Bonus reflection').querySelector('.side button').click();
  await page.settle();
  page.doc.querySelector('.toast button').click();
  await page.settle();
  assert.equal((await mine(page)).length, 1);
  assert.deepEqual((await page.data()).manualDone, []);
});

test('a mark that could not be kept is said once: the banner goes with the next look at storage that works', async () => {
  const page = await opened(term(NOW), { now: NOW });
  await page.run('setMark(999, true)');
  await page.settle();
  assert.match(page.text(page.$('banners')), /Couldn’t mark that done\. Unknown assignment\./);
  // Still there when the page only draws itself again.
  page.$('tab-classes').click();
  await page.settle();
  assert.match(page.text(page.$('banners')), /Couldn’t mark that done\. Unknown assignment\./);
  // Gone after the page's next look at what is kept, and after a Refresh.
  await page.minute();
  assert.equal(page.text(page.$('banners')), '');
  await page.run('setMark(999, true)');
  await page.settle();
  page.$('refresh').click();
  await page.settle();
  assert.equal(page.text(page.$('banners')), '');
});

test('a toast with Undo stays long enough to reach, never goes while it holds the keyboard, and Ctrl+Z undoes it', async () => {
  const page = await opened(term(NOW), { now: NOW });
  rowOf(page, 'Problem set 4').querySelector('button.check').click();
  await page.settle();
  // Past the 6 seconds of a toast with nothing to do, it is still there; after 15 it is gone.
  await page.advance(6100);
  assert.ok(page.doc.querySelector('.toast'));
  await page.advance(9000);
  assert.equal(page.doc.querySelector('.toast'), null);
  // Marked again: while the keyboard is on the toast, it stays.
  rowOf(page, 'Problem set 4').querySelector('button.check').click();
  await page.settle();
  rowOf(page, 'Problem set 4').querySelector('button.check').click();
  await page.settle();
  assert.deepEqual((await page.data()).manualDone, [2]);
  page.doc.querySelector('.toast').fire('focusin');
  await page.advance(20000);
  assert.ok(page.doc.querySelector('.toast'));
  // The key does what Undo does: the toast gives way to the one that says the item is back.
  page.doc.dispatchEvent({ type: 'keydown', key: 'z', ctrlKey: true, target: page.doc.body, preventDefault() {} });
  await page.settle();
  assert.deepEqual((await page.data()).manualDone, []);
  assert.equal(page.text(page.doc.querySelector('.toast')), 'Back on your list: Problem set 4');
});

test('with everything done, To Do is the all-clear, and what was done waits behind one click', async () => {
  const one = { snapshot: [course(1, 'BIO 110C', [hw(11, 2), hw(12, 3)]), course(2, 'HIS 315K', [hw(21, 4)])], ...quiet };
  const page = await opened(one, { now: NOW });
  for (const title of ['Homework 11', 'Homework 12', 'Homework 21']) { rowOf(page, title).querySelector('button.check').click(); await page.settle(); }
  const app = page.$('app');
  assert.match(page.text(app.querySelector('.empty')), /^Nothing due/);
  const done = app.querySelectorAll('details.more').find((d) => page.text(d.querySelector('summary')).startsWith('Done ('));
  assert.equal(page.text(done.querySelector('summary')), 'Done (3)');
  assert.equal(done.open, false);
  // A done item's time is never in red.
  assert.equal(done.querySelectorAll('.when .r').filter((r) => /late|soon/.test(r.className)).length, 0);
});

test('after the page draws itself again, the keyboard is on the same control: the same card, the same row, never one in a closed list', async () => {
  const page = await opened(term(NOW), { now: NOW });
  await show(page, 'classes');
  const cardOf = (el) => { let n = el; while (n && !(n.getAttribute && n.getAttribute('data-key') && /^class-/.test(n.getAttribute('data-key')))) n = n.parentNode; return n && n.getAttribute('data-key'); };
  // The second card's "How this grade is built": every card has one with the same words.
  const cards = page.$('app').querySelectorAll('.card');
  const summaries = cards.map((c) => c.querySelectorAll('summary').find((s) => page.text(s) === 'How this grade is built')).filter(Boolean);
  if (summaries.length >= 2) {
    summaries[1].focus();
    const was = cardOf(page.doc.activeElement);
    await page.run('render()');
    await page.settle();
    assert.equal(page.text(page.doc.activeElement), 'How this grade is built');
    assert.equal(cardOf(page.doc.activeElement), was);
  }
  // On To Do, a row's link, while an hour passes and its words change ("in 5 hours" to "in 4 hours").
  await show(page, 'todo');
  rowOf(page, 'Essay 2').querySelector('button.link').focus();
  await page.advance(3600e3);
  await page.run('render()');
  await page.settle();
  assert.match(page.text(page.doc.activeElement), /^Essay 2/);
});

test('Ctrl+Z undoes only while its toast is on screen and in reach: not from a sheet in front of it, not after it is gone', async () => {
  const page = await opened(term(NOW), { now: NOW });
  const ctrlZ = async (target) => { page.doc.dispatchEvent({ type: 'keydown', key: 'z', ctrlKey: true, target: target || page.doc.body, preventDefault() {} }); await page.settle(); };
  rowOf(page, 'Problem set 4').querySelector('button.check').click();
  await page.settle();
  // The Add item sheet opens in front of the toast: the key does nothing there.
  await page.run('openAdd()');
  await page.settle();
  await ctrlZ();
  assert.deepEqual((await page.data()).manualDone, [2]);
  page.sheet().close();
  await page.settle();
  // The toast goes: the key does nothing any more.
  await page.advance(16000);
  assert.equal(page.doc.querySelector('.toast'), null);
  await ctrlZ();
  assert.deepEqual((await page.data()).manualDone, [2]);
  // A key with no name (autofill sends those) throws nothing.
  page.doc.dispatchEvent({ type: 'keydown', ctrlKey: true, target: page.doc.body, preventDefault() {} });
});
