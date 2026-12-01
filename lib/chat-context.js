// Writes everything Easel knows about Canvas into a folder of plain files
// that the chat assistant (the Claude CLI) can read and search:
//
//   data/chat/overview.md          what is open right now, across all classes
//   data/chat/courses/<class>.md   one class: grade, categories, every assignment, announcements
//   data/chat/syllabus/<class>.txt the logged syllabus text
//   data/chat/instructions/<class>/<assignment>.md   what one assignment asks for, and its rubric
//   data/chat/log.md               Easel's own log (new classes, syllabus changes)
//
// Dates are written in this computer's local time so the assistant never has to convert.
const fs = require('fs');
const path = require('path');

const DAY = 24 * 3600 * 1000;

const fmtFull = new Intl.DateTimeFormat('en-US', {
  weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
});
const fmtDate = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const when = (iso) => (iso ? fmtFull.format(new Date(iso)) : 'no date');
const day = (iso) => fmtDate.format(new Date(iso));
const num = (n) => String(Math.round(n * 100) / 100);
const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();

function away(iso, now) {
  const d = new Date(iso);
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(d) - start(new Date(now))) / DAY);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

// File names the assistant sees: "BIO 101" becomes "BIO-101".
function fileNames(courses) {
  const names = new Map();
  const used = new Set();
  for (const c of courses) {
    let slug = c.code.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'class';
    if (used.has(slug.toLowerCase())) slug += `-${c.id}`;
    used.add(slug.toLowerCase());
    names.set(c.id, slug);
  }
  return names;
}

// Where an assignment stands, in the same terms the dashboard uses.
function standing(i, now, manualDone) {
  const due = i.due ? Date.parse(i.due) : null;
  if (i.status !== 'todo') return { done: true, label: i.status };
  if (manualDone[i.id]) return { done: true, marked: true, label: 'marked done by the student (Canvas still shows it as not submitted)' };
  if (due != null && due >= now) return { list: 'upcoming', label: 'not submitted yet' };
  if (due != null) {
    return i.inPerson || i.locked
      ? { label: 'past its date, not submitted, and closed or nothing to submit online' }
      : { list: 'overdue', label: 'OVERDUE: not submitted, Canvas still accepts it' };
  }
  if (i.locked) return { label: 'no due date, locked' };
  if (i.inPerson) return { label: 'no due date, gradebook column with nothing to submit online' };
  return { list: 'nodate', label: 'not submitted, no due date in Canvas' };
}

function kindLabel(i) {
  if (i.custom) return i.kind === 'extra' ? 'extra credit, added by hand (not in Canvas)' : 'graded, added by hand (not in Canvas)';
  if (i.kind === 'extra') return 'extra credit';
  if (i.kind === 'ungraded') return `does not count toward the grade (${i.why || 'not graded'})`;
  return 'graded';
}

function scoreLabel(i) {
  if (i.score == null) return i.points ? `worth ${num(i.points)} pts` : null;
  if (!i.points) return `score ${num(i.score)}`;
  return `score ${num(i.score)}/${num(i.points)} (${num((i.score / i.points) * 100)}%)`;
}

// One assignment, everything known about it, on one line.
function itemLine(i, now, manualDone, courseCode, paths) {
  const st = standing(i, now, manualDone);
  const bits = [kindLabel(i), `status: ${st.label}`];
  const score = scoreLabel(i);
  if (score) bits.push(score);
  bits.push(i.due ? `due ${when(i.due)} (${away(i.due, now)})` : 'no due date');
  if (i.dueFrom) bits.push(`date taken from the placeholder “${i.dueFrom}”`);
  if (i.reminderFor) bits.push(`this is only a date placeholder for “${i.reminderFor}”`);
  for (const s of i.steps || []) bits.push(`${s.label}: ${when(s.due)}, ${num(s.points)} pts${s.done ? ', done' : ', not done'}`);
  if (i.unlockAt && Date.parse(i.unlockAt) > now) bits.push(`opens ${when(i.unlockAt)}`);
  if (i.lockAt) bits.push(`${Date.parse(i.lockAt) > now ? 'closes' : 'closed'} ${when(i.lockAt)}`);
  if (i.locked) bits.push('locked right now');
  if (i.isQuiz) bits.push('Canvas quiz');
  if (i.inPerson && !i.custom) bits.push('nothing to submit online');
  // In a class file the assignments already sit under their category heading.
  if (courseCode && i.group) bits.push(`category: ${i.group}${i.groupWeight ? ` (${i.groupWeight}% of grade)` : ''}`);
  if (i.note) bits.push(`note: ${oneLine(i.note)}`);
  if (paths && paths.has(i.id)) bits.push(`instructions: ${paths.get(i.id)}`);
  bits.push(i.url);
  return `- ${courseCode ? `[${courseCode}] ` : ''}${i.name} | ${bits.join(' | ')}`;
}

function gradeLabel(c) {
  return c.score != null ? `${num(c.score)}%${c.grade ? ` (${c.grade})` : ''}` : 'no grade in Canvas';
}

function groupLine(g) {
  const bits = [g.weight != null ? `${g.weight}% of the grade` : 'no weight set in Canvas', `${g.count} posted in Canvas`];
  if (g.dropLowest) bits.push(`lowest ${g.dropLowest} dropped`);
  if (g.dropHighest) bits.push(`highest ${g.dropHighest} dropped`);
  if (g.weight > 0 && g.count === 0) bits.push('NOTHING POSTED YET, so the date and details are probably only in the syllabus');
  return `- ${g.name}: ${bits.join(', ')}`;
}

// What one assignment asks for: the instructor's instructions and the rubric, as Canvas has them.
function instructionFile(i, detail, course, now, manualDone) {
  const st = standing(i, now, manualDone);
  const out = [`# ${i.name}`, '', `Class: ${course.code}: ${course.name}`, `Canvas page: ${i.url}`];
  out.push(`Due: ${i.due ? `${when(i.due)} (${away(i.due, now)})` : 'no due date in Canvas'}`);
  out.push(`Status: ${st.label}`);
  const score = scoreLabel(i);
  if (score) out.push(`Points: ${score}`);
  out.push(`Counts as: ${kindLabel(i)}${i.group ? `, category ${i.group}${i.groupWeight ? ` (${i.groupWeight}% of grade)` : ''}` : ''}`);
  if (detail.attempts != null) out.push(`Attempts allowed: ${detail.attempts < 0 ? 'unlimited' : detail.attempts}`);
  out.push('', '## Instructions, as the instructor wrote them in Canvas', '');
  out.push(detail.description.trim() || '(Canvas has no instruction text for this assignment.)');
  if (detail.rubric.length) {
    out.push('', '## Rubric', '');
    for (const r of detail.rubric) {
      const long = oneLine(r.long_description);
      out.push(`- ${oneLine(r.description) || 'Criterion'}${r.points != null ? ` (${num(r.points)} pts)` : ''}${long ? `: ${long}` : ''}`);
      for (const x of r.ratings || []) {
        const more = oneLine(x.long_description);
        out.push(`  - ${x.points != null ? `${num(x.points)} pts: ` : ''}${oneLine(x.description)}${more ? `. ${more}` : ''}`);
      }
    }
  }
  return out.join('\n') + '\n';
}

// input: { data, rawAnnouncements, details, custom, manualDone, syllabi, activity, fetchedAt, error, signedOut }
function buildContext(input, now = Date.now()) {
  const { data, manualDone } = input;
  const files = new Map();
  const names = fileNames(data.courses);
  const courseById = new Map(data.courses.map((c) => [c.id, c]));
  const items = [...data.items, ...input.custom];
  const byDue = (a, b) => String(a.due || '9').localeCompare(String(b.due || '9')) || a.name.localeCompare(b.name, 'en', { numeric: true });
  const code = (id) => (courseById.get(id) || {}).code || 'Unknown class';

  // ----- one file per assignment that has instructions or a rubric -----
  const details = input.details || new Map();
  const paths = new Map(); // assignment id -> file
  let instructionsRead = false;
  for (const i of data.items) {
    const detail = details.get(i.id);
    if (!detail) continue;
    if (detail.known) instructionsRead = true;
    if (!detail.description.trim() && !detail.rubric.length) continue;
    const slug = i.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'assignment';
    const file = `instructions/${names.get(i.courseId)}/${slug}-${i.id}.md`;
    paths.set(i.id, file);
    files.set(file, instructionFile(i, detail, courseById.get(i.courseId), now, manualDone));
  }
  const instructionsNote = instructionsRead
    ? 'Assignment instructions: one file per assignment under instructions/, named on that assignment\'s line as "instructions: <file>". An assignment without one has no instruction text in Canvas (usual for outside tools, in-class work, and anything still locked).'
    : 'Assignment instructions: NOT READ YET. The Chrome extension picks up an update on its next sync and then delivers them; until then, point to the assignment\'s Canvas page.';

  // ----- one file per class -----
  for (const c of data.courses) {
    const slug = names.get(c.id);
    const mine = items.filter((i) => i.courseId === c.id);
    const sy = input.syllabi.summary(c.id);
    const text = input.syllabi.text(c.id);
    if (text) files.set(`syllabus/${slug}.txt`, text);

    const out = [`# ${c.code}: ${c.name}`, ''];
    if (c.term) out.push(`Term: ${c.term}`);
    out.push(`Canvas page: ${c.url}`);
    out.push(`Current grade in Canvas: ${gradeLabel(c)}`);
    out.push(
      text && sy
        ? `Syllabus: full text in syllabus/${slug}.txt (${sy.chars.toLocaleString('en-US')} characters, from ${sy.sources.join(', ') || 'nothing readable'}; last changed ${when(sy.readAt)})`
        : 'Syllabus: not logged yet'
    );
    for (const p of (sy && sy.problems) || []) out.push(`Syllabus file that could not be read: ${p}`);
    out.push(instructionsNote);

    out.push('', '## How the grade is built', '');
    if (!c.groups.length) out.push('Canvas lists no grade categories for this class.');
    else if (!c.weighted) out.push('Canvas has no category weights for this class (points-based, or the weights are only in the syllabus).');
    for (const g of c.groups) out.push(groupLine(g));

    const groups = new Map();
    for (const i of mine.filter((x) => !x.custom).sort(byDue)) {
      const key = i.group || 'No category';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(i);
    }
    out.push('', `## Assignments in Canvas (${mine.filter((x) => !x.custom).length})`);
    for (const [name, list] of groups) {
      const weight = list[0].groupWeight;
      out.push('', `### ${name}${weight != null ? ` (${weight}% of grade)` : ''}`, '');
      for (const i of list) out.push(itemLine(i, now, manualDone, null, paths));
    }

    const added = mine.filter((x) => x.custom).sort(byDue);
    if (added.length) {
      out.push('', '## Added by hand on the dashboard (not in Canvas)', '');
      for (const i of added) out.push(itemLine(i, now, manualDone, null, paths));
    }

    const events = data.events.filter((e) => e.courseId === c.id).sort((a, b) => a.start.localeCompare(b.start));
    if (events.length) {
      out.push('', '## Course calendar events', '');
      for (const e of events) out.push(`- ${e.title} | ${e.allDay ? `${day(e.start)}, all day` : when(e.start)} (${away(e.start, now)}) | ${e.url}`);
    }

    const anns = input.rawAnnouncements
      .filter((a) => a.context_code === `course_${c.id}`)
      .sort((a, b) => String(b.posted_at || '').localeCompare(String(a.posted_at || '')));
    out.push('', `## Announcements from the last 3 weeks (${anns.length}), newest first`);
    for (const a of anns) {
      out.push('', `### ${oneLine(a.title) || 'Untitled'}`, `Posted ${when(a.posted_at)} (${a.posted_at ? away(a.posted_at, now) : 'unknown'}) | ${a.html_url || `${c.url}/announcements`}`, '');
      out.push(String(a.text || '').trim().slice(0, 8000) || '(no text)');
    }

    if (sy && sy.highlights.length) {
      out.push('', '## Lines in the syllabus that mention dates or grading (read the full text for context)', '');
      for (const line of sy.highlights) out.push(`- ${line}`);
    }
    files.set(`courses/${slug}.md`, out.join('\n') + '\n');
  }

  // ----- overview: what is open right now -----
  const lists = { overdue: [], upcoming: [], nodate: [], marked: [] };
  for (const i of items) {
    if (i.kind === 'ungraded' || i.reminderFor) continue;
    const st = standing(i, now, manualDone);
    if (st.marked) lists.marked.push(i);
    else if (st.list) lists[st.list].push(i);
  }
  for (const list of Object.values(lists)) list.sort(byDue);
  const keyEvents = data.events.filter((e) => e.key && Date.parse(e.start) >= now).sort((a, b) => a.start.localeCompare(b.start));
  const section = (title, list) => [
    '', `## ${title} (${list.length})`, '',
    ...(list.length ? list.map((i) => itemLine(i, now, manualDone, code(i.courseId), paths)) : ['Nothing.']),
  ];

  const ov = ['# Canvas overview', ''];
  ov.push(`Last successful Canvas sync: ${input.fetchedAt ? when(input.fetchedAt) : 'never'}`);
  if (input.signedOut) ov.push('WARNING: Chrome is signed out of Canvas, so this data is not updating.');
  else if (input.error) ov.push(`WARNING: the most recent Canvas check failed (${oneLine(input.error)}), so this data may be out of date.`);
  ov.push(instructionsNote);
  ov.push('', '## Classes', '');
  for (const c of data.courses) {
    const open = items.filter((i) => i.courseId === c.id && i.kind !== 'ungraded').length;
    ov.push(`- ${c.code}: ${c.name} | grade: ${gradeLabel(c)} | file courses/${names.get(c.id)}.md` +
      (files.has(`syllabus/${names.get(c.id)}.txt`) ? ` | syllabus syllabus/${names.get(c.id)}.txt` : ' | no syllabus logged') +
      (c.score == null && !open ? ' | no graded work (probably a resource or organization page, not a real class)' : ''));
  }
  ov.push(...section('Overdue: not submitted, Canvas still accepts it', lists.overdue));
  ov.push(...section('Upcoming, still to do (graded or extra credit), soonest first', lists.upcoming));
  ov.push('', `## Exam-like calendar events coming up (${keyEvents.length})`, '');
  ov.push(...(keyEvents.length
    ? keyEvents.map((e) => `- [${code(e.courseId)}] ${e.title} | ${e.allDay ? `${day(e.start)}, all day` : when(e.start)} (${away(e.start, now)}) | ${e.url}`)
    : ['None.']));
  ov.push(...section('Not submitted and no due date in Canvas', lists.nodate));
  ov.push(...section('Marked done by the student, though Canvas still shows not submitted', lists.marked));
  const gaps = [];
  for (const c of data.courses) {
    for (const g of c.weighted ? c.groups : []) if (g.weight > 0 && g.count === 0) gaps.push(`- [${c.code}] ${g.name}: ${g.weight}% of the grade, nothing posted in Canvas yet`);
  }
  ov.push('', `## Grade categories that count but have nothing posted in Canvas (${gaps.length})`, '', ...(gaps.length ? gaps : ['None.']));
  const overview = ov.join('\n') + '\n';
  files.set('overview.md', overview);

  files.set('log.md', ['# Easel log (new classes, syllabus reads and changes), newest first', '',
    ...(input.activity.length ? input.activity.map((a) => `- ${when(a.at)}: ${a.message}`) : ['Nothing logged yet.'])].join('\n') + '\n');

  return { files, overview };
}

// Bring the folder in line with `files`: write what changed, remove what is gone.
function writeContext(dir, files) {
  const keep = new Set();
  for (const [rel, content] of files) {
    const file = path.join(dir, rel);
    keep.add(file);
    let old = null;
    try {
      old = fs.readFileSync(file, 'utf8');
    } catch {
      /* new file */
    }
    if (old === content) continue;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  }
  // Everything else in the folder is from an earlier export: remove it.
  const sweep = (folder) => {
    let entries = [];
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const file = path.join(folder, e.name);
      if (e.isDirectory()) {
        sweep(file);
        try {
          fs.rmdirSync(file); // only succeeds once it is empty
        } catch {
          /* still in use */
        }
      } else if (e.isFile() && !keep.has(file)) fs.unlinkSync(file);
    }
  };
  sweep(dir);
}

module.exports = { buildContext, writeContext };
