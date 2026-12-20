// Turns a raw Canvas snapshot into what the dashboard shows, and decides for
// each assignment whether it is graded, extra credit, or neither.
//
// Plain JavaScript with nothing from Node or from Chrome in it, so it runs in an extension
// page (as a <script>) and in the Node tests.

const EXTRA_CREDIT = /\bextra[\s-]*credit\b|\bbonus\b/i;
const NOTHING_TO_SUBMIT = new Set(['none', 'on_paper', 'not_graded']);

// Calendar events worth putting on the timeline next to assignments.
const KEY_EVENT = /\b(exam|final|midterm|test|quiz|due|deadline|presentation)\b/i;

// Announcement lines worth surfacing: a deadline-ish word plus something that looks like a date or time.
const DEADLINE_WORD =
  /\b(due|deadline|exams?|final|midterm|quiz(zes)?|opens?|closes?|extra credit|bonus|last (day|chance|opportunity)|no exceptions|submit)\b/i;
const DATE_WORD =
  /\b(\d{1,2}\/\d{1,2}|(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.? \d{1,2}|mon(day)?|tue(s|sday)?|wed(nesday)?|thu(r|rs|rsday)?|fri(day)?|sat(urday)?|sun(day)?|today|tomorrow|tonight|\d{1,2}(:\d{2})? ?(am|pm))\b/i;

const STEP_LABEL = { reply_to_topic: 'First post', reply_to_entry: 'Replies' };

// "Final Exam (no bonus questions)" says what it is not.
const isExtra = (name) => EXTRA_CREDIT.test(String(name || '').replace(/\b(no|not|without|non)[\s-]+(extra[\s-]*credit|bonus)\b/gi, ' '));

function kindOf(a, group, weightsActive) {
  const types = a.submission_types || [];
  if (isExtra(a.name) || isExtra(group && group.name)) {
    return { kind: 'extra' };
  }
  if (a.grading_type === 'not_graded' || types.includes('not_graded')) {
    return { kind: 'ungraded', why: 'Marked “not graded” in Canvas' };
  }
  if (a.omit_from_final_grade) {
    return { kind: 'ungraded', why: 'Doesn’t count toward the final grade' };
  }
  if (!a.points_possible) {
    return { kind: 'ungraded', why: 'Worth 0 points' };
  }
  if (weightsActive && group && !group.group_weight) {
    return { kind: 'ungraded', why: `Its category, “${group.name}”, is 0% of the grade` };
  }
  return { kind: 'graded' };
}

function subDone(s) {
  return Boolean(s && (s.submitted_at || s.workflow_state === 'submitted' || s.workflow_state === 'pending_review' ||
    (s.workflow_state === 'graded' && s.score != null)));
}

function statusOf(a) {
  const s = a.submission || {};
  if (s.excused) return 'excused';
  // Graded beats submitted: most graded work was also submitted, and Canvas keeps its submitted_at.
  if (s.workflow_state === 'graded' && s.score != null && !s.missing) return 'graded';
  if (s.submitted_at || s.workflow_state === 'submitted' || s.workflow_state === 'pending_review') {
    return 'submitted';
  }
  if (s.workflow_state === 'graded' && s.score != null && !s.missing) return 'graded';
  return 'todo';
}

// Discussions can have one deadline for the first post and another for replies.
// Canvas leaves the assignment itself undated in that case.
function stepsOf(a) {
  const checkpoints = Array.isArray(a.checkpoints) ? a.checkpoints : [];
  if (!checkpoints.length) return null;
  const subs = (a.submission && Array.isArray(a.submission.subs) && a.submission.subs) || [];
  return checkpoints
    .map((c) => ({
      label: STEP_LABEL[c.tag] || 'Step',
      due: c.due_at || null,
      points: c.points_possible || 0,
      done: subDone(subs.find((s) => s.tag === c.tag)),
    }))
    .sort((x, y) => String(x.due || '9').localeCompare(String(y.due || '9')));
}

// Some instructors leave the real assignment undated and post a separate
// 0-point "<Thing> 11 due" placeholder that carries the date. Pair them up so
// the real assignment shows the date and the placeholder disappears.
function linkReminders(assignments) {
  const links = new Map(); // reminder id -> target assignment
  for (const r of assignments) {
    if (r.points_possible || !r.due_at) continue;
    const m = /^(.+?)\s*#?(\d+)\s+due\s*$/i.exec((r.name || '').trim());
    if (!m) continue;
    const keyword = m[1].trim().toLowerCase();
    const num = new RegExp(`\\b${m[2]}\\b`);
    const targets = assignments.filter(
      (t) =>
        t.id !== r.id &&
        !t.due_at &&
        t.points_possible > 0 &&
        (t.name || '').toLowerCase().startsWith(keyword) &&
        num.test(t.name)
    );
    if (targets.length === 1) links.set(r.id, targets[0]);
  }
  return links;
}

function courseIdOf(contextCode) {
  const m = /^course_(\d+)$/.exec(String(contextCode || ''));
  return m ? Number(m[1]) : null;
}

function deadlineLines(text) {
  const out = [];
  for (const raw of String(text || '').split(/\n|(?<=[.!?])\s+(?=[A-Z(])/)) {
    const line = raw.trim();
    if (line.length < 8 || !DEADLINE_WORD.test(line) || !DATE_WORD.test(line)) continue;
    out.push(line.length > 240 ? line.slice(0, 237) + '…' : line);
    if (out.length === 4) break;
  }
  return out;
}

function buildItems(snapshot, baseUrl, extras = {}) {
  const courses = [];
  const items = [];
  const origin = baseUrl ? new URL(baseUrl).origin : null;
  // Links are opened from the dashboard, so only accept ones on the Canvas host.
  const safe = (url, fallback) => {
    if (typeof url !== 'string' || !origin) return fallback;
    if (url.startsWith('/') && !url.startsWith('//')) return origin + url;
    return url.startsWith(origin + '/') ? url : fallback;
  };
  const known = new Set();

  for (const { c, groups, as } of snapshot) {
    known.add(c.id);
    const groupById = new Map((groups || []).map((g) => [g.id, g]));
    const totalWeight = (groups || []).reduce((n, g) => n + (g.group_weight || 0), 0);
    const weightsActive = Boolean(c.apply_assignment_group_weights) && totalWeight > 0;
    const published = (as || []).filter((a) => a.published !== false);

    const links = linkReminders(published);
    const inferred = new Map(); // target id -> { due, from }
    for (const [reminderId, target] of links) {
      const r = published.find((a) => a.id === reminderId);
      inferred.set(target.id, { due: r.due_at, from: r.name.trim() });
    }

    const courseUrl = origin ? `${origin}/courses/${c.id}` : null;
    courses.push({
      id: c.id,
      code: String(c.course_code || c.name || 'Class'),
      name: String(c.name || ''),
      term: (c.term && c.term.name) || null,
      url: courseUrl,
      score: Number.isFinite(c.score) ? c.score : null,
      grade: typeof c.grade === 'string' ? c.grade : null,
      weighted: weightsActive,
      // How the grade is built, and which graded categories have nothing in Canvas yet.
      groups: (groups || [])
        .map((g) => ({
          name: String(g.name || ''),
          weight: weightsActive ? g.group_weight || 0 : null,
          count: published.filter((a) => a.assignment_group_id === g.id).length,
          dropLowest: (g.rules && g.rules.drop_lowest) || 0,
          dropHighest: (g.rules && g.rules.drop_highest) || 0,
        }))
        .filter((g) => (weightsActive ? g.weight > 0 : g.count > 0)),
    });

    for (const a of published) {
      const group = groupById.get(a.assignment_group_id) || null;
      const types = a.submission_types || [];
      const { kind, why } = kindOf(a, group, weightsActive);
      const guess = inferred.get(a.id);
      const reminderTarget = links.get(a.id);
      const s = a.submission || {};
      const steps = stepsOf(a);
      let status = statusOf(a);
      let stepDue = null;
      if (steps) {
        if (steps.every((x) => x.done)) status = status === 'todo' ? 'submitted' : status;
        // Canvas calls the discussion submitted after the first post; while it says a step is
        // still open, there is still something to do. Without step details its word stands.
        else if ((status === 'submitted' || status === 'graded') && ((s.subs && s.subs.length) || (s.sub_assignment_submissions && s.sub_assignment_submissions.length))) status = 'todo';
        const next = steps.find((x) => !x.done && x.due) || [...steps].reverse().find((x) => x.due);
        stepDue = next ? next.due : null;
      }

      items.push({
        id: a.id,
        courseId: c.id,
        name: String(a.name || '').trim(),
        url: safe(a.html_url, `${courseUrl}/assignments/${a.id}`),
        kind,
        why: why || null,
        status,
        score: s.score != null ? s.score : null,
        points: a.points_possible || 0,
        due: a.due_at || stepDue || (guess && guess.due) || null,
        dueFrom: !a.due_at && !stepDue && guess ? guess.from : null,
        steps,
        reminderFor: reminderTarget ? reminderTarget.name.trim() : null,
        lockAt: a.lock_at || null,
        unlockAt: a.unlock_at || null,
        locked: Boolean(a.locked_for_user),
        inPerson: types.length === 0 || types.every((t) => NOTHING_TO_SUBMIT.has(t)),
        isQuiz: types.includes('online_quiz'),
        group: group ? group.name : null,
        groupWeight: weightsActive && group ? group.group_weight || 0 : null,
      });
    }
  }

  const announcements = (Array.isArray(extras.announcements) ? extras.announcements : [])
    .map((a) => {
      const courseId = courseIdOf(a.context_code);
      if (!known.has(courseId)) return null;
      const text = String(a.text || '');
      return {
        id: a.id,
        courseId,
        title: String(a.title || '').trim().slice(0, 200),
        postedAt: a.posted_at || null,
        url: safe(a.html_url, `${origin}/courses/${courseId}/announcements`),
        mentions: deadlineLines(`${a.title || ''}\n${text}`),
        snippet: text.replace(/\s+/g, ' ').slice(0, 220),
      };
    })
    .filter(Boolean)
    .sort((x, y) => String(y.postedAt || '').localeCompare(String(x.postedAt || '')));

  const seen = new Set();
  const events = (Array.isArray(extras.events) ? extras.events : [])
    .map((e) => {
      const courseId = courseIdOf(e.context_code);
      const title = String(e.title || '').trim().slice(0, 200);
      if (!known.has(courseId) || !e.start_at) return null;
      const key = `${courseId}|${title}|${e.start_at}`;
      if (seen.has(key)) return null; // Canvas repeats the same event once per section
      seen.add(key);
      return {
        id: e.id,
        courseId,
        title,
        start: e.start_at,
        allDay: Boolean(e.all_day),
        // The day it is on, as the school counts it ("2026-12-10"); null for events kept before Easel read it.
        allDayDate: e.all_day && /^\d{4}-\d{2}-\d{2}$/.test(e.all_day_date || '') ? e.all_day_date : null,
        url: safe(e.html_url, `${origin}/calendar`),
        key: KEY_EVENT.test(title),
      };
    })
    .filter(Boolean);

  return { courses, items, announcements, events };
}

if (typeof module !== 'undefined') module.exports = { buildItems };
else Object.assign(globalThis, { buildItems }); // for the background script, which is a module
