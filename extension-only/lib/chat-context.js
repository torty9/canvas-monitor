// Lays out everything Easel knows about Canvas as plain files that Ask Easel can read and
// search. Here they are built, in memory, as a Map of path -> text. With Claude, the helper
// for Claude Code writes them into the folder the CLI reads; with ChatGPT they stay in the
// background script's memory (chatgpt-chat.js):
//
//   overview.md          what is open right now, across all classes
//   courses/<class>.md   one class: grade, categories, every assignment, announcements
//   syllabus/<class>.txt the logged syllabus text
//   instructions/<class>/<assignment>.md   what one assignment asks for, and its rubric
//   materials/<class>/outline.md        the class's modules and what is in each
//   materials/<class>/files/<file>.txt  the text of one course file (slides, study guide, prompt)
//   materials/<class>/pages/<page>.md   one Canvas page
//   materials/<class>/announcements.md  every announcement of the term
//   log.md               Easel's own log (new classes, syllabus changes)
//
// Dates are written in this computer's local time so the assistant never has to convert.
//
// Plain JavaScript with nothing from Node, so a page of the extension loads it. The body
// is not indented inside its wrapper. (lib/chat-context.js outside this folder is the
// helper's: it only writes this export to disk for Claude Code.)
(function (root) {
const { materialSkipReason, materialNeed } = typeof module !== 'undefined' ? require('./material-rules') : root;
const { withFoundDate, tells } = typeof module !== 'undefined' ? require('./connections') : root;
const { todoBucket, todoDayEnd } = typeof module !== 'undefined' ? require('./todo') : root;

const DAY = 24 * 3600 * 1000;

const fmtFull = new Intl.DateTimeFormat('en-US', {
  weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
});
const fmtDate = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const when = (iso) => (iso ? fmtFull.format(new Date(iso)) : 'no date');
const day = (iso) => fmtDate.format(new Date(iso));
// An all-day event is on the day Canvas names, not the day its midnight stamp falls on here.
const onDay = (e) => (e.allDay && e.allDayDate ? `${e.allDayDate}T12:00` : e.start);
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

// Where an assignment stands, in the same terms the dashboard uses. `list` is the list of the overview it is on, and which
// one that is follows the To Do tab (todoBucket in todo.js): Easel does not say one thing there and another here.
function standing(i, now, manualDone) {
  const due = i.due ? Date.parse(i.due) : null;
  const ahead = due != null && (i.allDay ? todoDayEnd(due) : due) >= now;
  const marked = Boolean(manualDone[i.id]);
  const { list } = todoBucket(i, now, new Set(marked ? [i.id] : [])) || {};
  // Canvas knows nothing of what the student added: it was never submitted there, and is not overdue there.
  if (i.custom) {
    if (marked) return { done: true, marked: true, label: 'marked done by the student' };
    if (ahead) return { list: 'upcoming', label: 'added by the student, not marked done yet' };
    return { list: 'own', label: `added by the student, ${due != null ? 'its date has passed' : 'no date'}, not marked done` };
  }
  if (i.status !== 'todo') return { done: true, label: i.status };
  if (marked) return { done: true, marked: Boolean(list), label: 'marked done by the student (Canvas still shows it as not submitted)' };
  if (ahead) return { list, label: 'not submitted yet' };
  // Locked is not closed: a module asks for something else first, or it opens later.
  if (list === 'overdue') return { list, label: i.locked ? 'OVERDUE: not submitted, not closed, but locked in Canvas right now' : 'OVERDUE: not submitted, Canvas still accepts it' };
  const closed = Boolean(i.lockAt && Date.parse(i.lockAt) <= now);
  if (due != null) {
    return { label: i.inPerson || closed ? 'past its date, not submitted, and closed or nothing to submit online'
      : 'past its date, not submitted, not closed in Canvas, and not counted as overdue' };
  }
  if (i.inPerson) return { label: 'no due date, gradebook column with nothing to submit online' };
  return { list, label: closed ? 'no due date, closed' : 'not submitted, no due date in Canvas' };
}

// A deadline Canvas does not have on the assignment, found where the class states it (see connections.js).
function foundLabel(f, now) {
  const others = (f.others || []).map((o) => `; ${o.where} says ${when(o.at)} instead`).join('');
  return `Canvas has no date on it; ${f.where} states ${when(f.at)} (${away(f.at, now)})${f.timed ? '' : ', no hour given'}${others}`;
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
  if (i.redo) bits.push('the teacher sent it back to be done again');
  bits.push(i.due ? `due ${when(i.due)} (${away(i.due, now)})` : 'no due date');
  if (i.dueFrom) bits.push(`date taken from the placeholder “${i.dueFrom}”`);
  if (i.found) bits.push(foundLabel(i.found, now));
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

// No line of the export is longer than this. Claude Code's file reader may cut a longer line,
// and ChatGPT's reads a file in parts: wrapped here, both see all of a long paragraph.
const WRAP = 1500;
function wrapLines(text) {
  return text.split('\n').map((line) => {
    const out = [];
    let rest = line;
    while (rest.length > WRAP) {
      let cut = rest.lastIndexOf(' ', WRAP);
      if (cut < WRAP / 2) cut = WRAP; // no space near the end: cut where the limit is
      out.push(rest.slice(0, cut).trimEnd());
      rest = rest.slice(cut).trimStart();
    }
    out.push(rest);
    return out.join('\n');
  }).join('\n');
}

const slugify = (s, n = 50) => String(s).toLowerCase().replace(/\.[a-z0-9]{2,5}$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, n) || 'file';
// Material a student asks for before an exam.
const REVIEW = /study guide|review|practice|exam|midterm|final/i;

// One class's modules, pages, files and announcements as files the assistant can read.
// Returns { files, paths (file id -> exported text), note, review }. `store` holds the text read out of each file: text(courseId, fileId).
function materialFiles(c, rec, slug, store, now) {
  const files = new Map();
  const paths = new Map();
  const dir = `materials/${slug}`;
  const byId = new Map(rec.files.map((f) => [f.id, f]));
  const fileUrl = (id) => `${c.url}/files/${id}`;

  for (const f of rec.files) {
    // PDFs leave a placeholder character where a picture was; it says nothing.
    const text = f.chars > 0 ? String(store.text(c.id, f.id) || '').replace(/\uFFFC[ \t]*\n?/g, '') : null;
    if (!text) continue;
    const file = `${dir}/files/${slugify(f.name)}-${f.id}.txt`;
    paths.set(f.id, file);
    files.set(file, [`File: ${f.name}`, `Class: ${c.code}: ${c.name}`, `Found in: ${f.from || 'the class'}`, `Open in Canvas: ${fileUrl(f.id)}`,
      f.updatedAt ? `Last changed in Canvas: ${when(f.updatedAt)}` : null, '', '===== Text of the file =====', '', text].filter((x) => x != null).join('\n') + '\n');
  }
  // Where a file's text is, or why there is none.
  const status = (f) => {
    if (!f) return 'not looked at';
    if (paths.has(f.id)) return `text: ${paths.get(f.id)} (${f.chars.toLocaleString('en-US')} characters)`;
    const skipped = materialSkipReason(f);
    if (skipped) return `no text: ${skipped}`;
    if (f.heldVersion || (f.attempts || 0) >= 3) return `no text: ${f.error || 'could not be read'}`;
    return 'no text yet: Easel is still downloading this class\'s files';
  };

  const pagePaths = new Map();
  const taken = new Set();
  for (const p of rec.pages) {
    // Two long page names can share their first 80 characters; each still gets a file of its own.
    let name = slugify(p.slug, 80);
    for (let n = 2; taken.has(name); n++) name = `${slugify(p.slug, 80)}-${n}`;
    taken.add(name);
    const file = `${dir}/pages/${name}.md`;
    pagePaths.set(p.slug, file);
    files.set(file, [`# ${p.title}`, '', `Class: ${c.code}: ${c.name}`, p.url ? `Canvas page: ${p.url}` : null,
      p.updatedAt ? `Last changed in Canvas: ${when(p.updatedAt)}` : null, '', p.text].filter((x) => x != null).join('\n') + '\n');
  }

  const review = []; // lines for the class file: exam and review material
  const inModules = new Set();
  const label = { ExternalUrl: 'Link', ExternalTool: 'Outside tool', SubHeader: 'Heading' };
  const body = [];
  for (const m of rec.modules) {
    body.push('', `### ${m.name || 'Untitled module'}${m.locked ? ` (locked${m.unlockAt ? ` until ${when(m.unlockAt)}` : ''})` : ''}`, '');
    if (!m.items.length) body.push('(empty)');
    for (const it of m.items) {
      const bits = [];
      if (it.type === 'File' && it.fileId) {
        const f = byId.get(it.fileId);
        inModules.add(it.fileId);
        if (f && f.name && f.name !== it.title) bits.push(`file name: ${f.name}`);
        bits.push(status(f));
      }
      if (it.type === 'Page' && it.page) bits.push(pagePaths.has(it.page) ? `text: ${pagePaths.get(it.page)}` : 'no text: the page is locked or empty');
      if (it.due) bits.push(`due ${when(it.due)} (${away(it.due, now)})`);
      if (it.points != null) bits.push(`${num(it.points)} pts`);
      if (it.locked) bits.push('locked right now');
      if (it.link) bits.push(it.link);
      const url = it.type === 'File' && it.fileId ? fileUrl(it.fileId) : it.url;
      if (url) bits.push(url);
      const line = `- ${label[it.type] || it.type}: ${it.title}${bits.length ? ` | ${bits.join(' | ')}` : ''}`;
      body.push(line);
      if (it.type !== 'SubHeader' && REVIEW.test(`${it.title} ${m.name}`)) review.push(`${line} | in module “${m.name}”`);
    }
  }
  const others = rec.files.filter((f) => !inModules.has(f.id));
  if (others.length) {
    body.push('', '## Files linked from pages, announcements or assignment instructions', '');
    for (const f of others) {
      const line = `- File: ${f.name} | found in ${f.from || 'the class'} | ${status(f)} | ${fileUrl(f.id)}`;
      body.push(line);
      if (REVIEW.test(f.name)) review.push(line);
    }
  }
  const loose = rec.pages.filter((p) => !rec.modules.some((m) => m.items.some((it) => it.page === p.slug)));
  if (loose.length) {
    body.push('', '## Pages outside the modules', '');
    for (const p of loose) body.push(`- Page: ${p.title} | text: ${pagePaths.get(p.slug)}${p.url ? ` | ${p.url}` : ''}`);
  }

  const readable = rec.files.filter((f) => !materialSkipReason(f));
  const read = readable.filter((f) => paths.has(f.id)).length;
  const pending = materialNeed(rec).length;
  const count = `${read} of ${readable.length} readable files read${pending ? `, ${pending} still downloading` : ''}`;

  const anns = [...rec.announcements].sort((a, b) => String(b.postedAt || '').localeCompare(String(a.postedAt || '')));
  const annFile = `${dir}/announcements.md`;
  const annOut = [`# ${c.code}: every announcement this term (${anns.length}), newest first`];
  for (const a of anns) {
    annOut.push('', `## ${oneLine(a.title) || 'Untitled'}`, `Posted ${when(a.postedAt)}${a.postedAt ? ` (${away(a.postedAt, now)})` : ''} | ${a.url || `${c.url}/announcements`}`, '', a.text.trim() || '(no text)');
  }
  files.set(annFile, annOut.join('\n') + '\n');

  files.set(`${dir}/outline.md`, [
    `# ${c.code}: course materials in Canvas`, '',
    `Class: ${c.code}: ${c.name}`,
    `Read from Canvas: ${when(rec.checkedAt)}`,
    `Files: ${count}. Where a line says "text:", that path holds the full text of the file or page. Recordings and files over 25 MB are not read.`,
    `Every announcement this term: ${annFile} (${anns.length})`,
    ...rec.warnings.map((w) => `Warning: ${w}`),
    '', '## Modules, in Canvas order', ...body,
  ].join('\n') + '\n');

  const note = `Course materials: ${dir}/outline.md lists every module with its lecture files, study guides, pages and links (${count}). Every announcement this term: ${annFile}.`;
  return { files, paths, note, review };
}

// What one assignment asks for: the instructor's instructions and the rubric, as Canvas has them.
// `linked` lists the files the instructions link to: [{ name, where }].
// `found` is what the rest of the class says about it (connections.js), or null.
function instructionFile(i, detail, course, now, manualDone, linked = [], found = null) {
  const st = standing(i, now, manualDone);
  const out = [`# ${i.name}`, '', `Class: ${course.code}: ${course.name}`, `Canvas page: ${i.url}`];
  out.push(`Due: ${i.due ? `${when(i.due)} (${away(i.due, now)})` : 'no due date in Canvas'}`);
  if (i.found) out.push(`Deadline found elsewhere: ${foundLabel(i.found, now)}`);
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
  if (linked.length) {
    out.push('', '## Files these instructions link to', '');
    for (const f of linked) out.push(`- ${f.name} | ${f.where}`);
  }
  const passages = ((found && found.passages) || []).filter((p) => p.level !== 'family' || !tells(found));
  if (passages.length) {
    out.push('', '## What the rest of the class says about this assignment', '',
      'Found by its name in the syllabus, the announcements, the pages, the files and the modules of the class. This is often where what to do, the deadline or the form to fill in is stated when the assignment itself is empty. Each passage is quoted as written; where two disagree, the newer one usually holds, and say that they disagree.');
    let room = 5000;
    for (const p of passages) {
      if (room <= 0) break;
      const quote = p.quote.length > Math.min(1200, room) ? p.quote.slice(0, Math.min(1200, room)).replace(/\s+\S*$/, '') + ' […]' : p.quote;
      room -= quote.length;
      out.push('', `### From ${p.where}${p.level === 'family' ? ' (about all assignments of its kind)' : ''}`, ...(p.url ? [p.url] : []), '', quote);
    }
    if (found.links.length) out.push('', '### Links those passages point to', '', ...found.links.map((l) => `- ${l.url} (in ${l.where})`));
  }
  return out.join('\n') + '\n';
}

// What the last look at Canvas could not read, one line for each part: [{ courses, line }], with the classes a line is about.
// Without it, an old deadline reads like a current one. warnings: "<class code>: why", or "Announcements", "Calendar" or
// "Classes" in place of the class (collectSnapshot in canvas.js).
function unread(warnings, courses) {
  const out = new Map(); // by what a line says apart from the reason: Canvas is asked about announcements in several goes
  for (const w of Array.isArray(warnings) ? warnings : []) {
    const all = oneLine(w);
    // The longest code that fits: a code may have a colon in it, and another may begin like it.
    const known = courses.map((c) => oneLine(c.code)).filter((code) => code && all.startsWith(`${code}:`)).sort((a, b) => b.length - a.length)[0];
    const [, part, rest] = known ? [null, known, all.slice(known.length + 1)] : /^(.*?):\s+(.*)$/.exec(all) || [null, 'A class', all];
    const why = rest.trim().replace(/[.\s]+$/, '').slice(0, 240) || 'no reason given';
    const say = (who, what, then) => {
      if (!out.has(who + what + then)) out.set(who + what + then, { courses: courses.filter((c) => known && oneLine(c.code) === known).map((c) => c.id), line: `WARNING: ${who} could not ${what} this time (${why})${then}` });
    };
    if (!known && part === 'Announcements') say('the announcements', 'all be read', ', so new ones may be missing here.');
    else if (!known && part === 'Calendar') say('the calendar', 'be read in full', ', so its events may be missing here or out of date.');
    else if (!known && part === 'Classes') say('the list of classes', 'be read in full', ', so a class may be missing here.');
    else if (/first part of it could be read|left out/.test(why)) say(part, 'be read in full', ', so some of its work may be missing here.');
    else if (known) say(part, 'be read', '. Its assignments, dates and scores here are from an earlier look and may be out of date. Say so when an answer depends on them.');
    else say(part, 'be read', ', and nothing about it is here.');
  }
  return [...out.values()];
}

// input: { data, rawAnnouncements, details, custom, manualDone, syllabi, materials, activity, warnings, fetchedAt, error, signedOut }
function buildContext(input, now = Date.now()) {
  const { data, manualDone } = input;
  const files = new Map();
  const names = fileNames(data.courses);
  const courseById = new Map(data.courses.map((c) => [c.id, c]));
  // What the rest of each class says about an assignment, where whoever built the input can tell.
  const connectionsOf = (i) => (typeof input.connections === 'function' ? input.connections(i) : null);
  const canvasItems = data.items.map((i) => (i.due || i.status !== 'todo' ? i : withFoundDate(i, connectionsOf(i), now)));
  const items = [...canvasItems, ...input.custom];
  const byDue = (a, b) => String(a.due || '9').localeCompare(String(b.due || '9')) || a.name.localeCompare(b.name, 'en', { numeric: true });
  const code = (id) => (courseById.get(id) || {}).code || 'Unknown class';
  const unreadParts = unread(input.warnings, data.courses);

  // ----- course materials: modules, pages, files, every announcement of the term -----
  const material = new Map(); // course id -> { paths, note, review, rec }
  const notRead = 'Course materials (modules, lecture files, study guides, older announcements): NOT READ YET. Easel reads them after it updates from Canvas; until then, point to the class\'s Modules page in Canvas.';
  for (const c of data.courses) {
    const rec = input.materials ? input.materials.record(c.id) : null;
    if (!rec) continue;
    const built = materialFiles(c, rec, names.get(c.id), input.materials, now);
    for (const [file, content] of built.files) files.set(file, content);
    material.set(c.id, { ...built, rec });
  }
  // The files an assignment's instructions link to, with where their text is.
  const linkedFiles = (courseId, description) => {
    const m = material.get(courseId);
    const out = [];
    const seen = new Set();
    for (const hit of String(description || '').matchAll(/\/files\/(\d{1,20})\b/g)) {
      const f = m && m.rec.files.find((x) => x.id === hit[1]);
      if (!f || seen.has(f.id)) continue;
      seen.add(f.id);
      out.push({ name: f.name, where: m.paths.has(f.id) ? `text: ${m.paths.get(f.id)}` : `no text: ${materialSkipReason(f) || f.error || 'not downloaded yet'}` });
    }
    return out;
  };

  // ----- one file per assignment that has instructions or a rubric -----
  const details = input.details || new Map();
  const paths = new Map(); // assignment id -> file
  let instructionsRead = false;
  for (const i of canvasItems) {
    const detail = details.get(i.id);
    if (!detail) continue;
    if (detail.known) instructionsRead = true;
    const found = connectionsOf(i);
    // Empty in Canvas, but named elsewhere in the class: that is worth a file too.
    if (!detail.description.trim() && !detail.rubric.length && !tells(found)) continue;
    const slug = i.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'assignment';
    const file = `instructions/${names.get(i.courseId)}/${slug}-${i.id}.md`;
    paths.set(i.id, file);
    files.set(file, instructionFile(i, detail, courseById.get(i.courseId), now, manualDone, linkedFiles(i.courseId, detail.description), found));
  }
  const instructionsNote = instructionsRead
    ? 'Assignment instructions: one file per assignment under instructions/, named on that assignment\'s line as "instructions: <file>". Each file ends with what the syllabus, the announcements, the pages and the files of the class say about that assignment by name, which is often where the deadline or the form for an otherwise empty assignment is. An assignment without a file has no instruction text in Canvas and is not named anywhere else in the class (usual for outside tools, in-class work, and anything still locked).'
    : 'Assignment instructions: NOT READ YET. Easel reads them the next time it updates from Canvas; until then, point to the assignment\'s Canvas page.';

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
    for (const g of unreadParts) if (g.courses.includes(c.id)) out.push(g.line);
    out.push(`Current grade in Canvas: ${gradeLabel(c)}`);
    out.push(
      text && sy
        ? `Syllabus: full text in syllabus/${slug}.txt (${sy.chars.toLocaleString('en-US')} characters, from ${sy.sources.join(', ') || 'nothing readable'}; last changed ${when(sy.readAt)})`
        : 'Syllabus: not logged yet'
    );
    for (const p of (sy && sy.problems) || []) out.push(`Syllabus file that could not be read: ${p}`);
    out.push(instructionsNote);
    const mat = material.get(c.id);
    out.push(mat ? mat.note : notRead);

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
      for (const e of events) out.push(`- ${e.title} | ${e.allDay ? `${day(onDay(e))}, all day` : when(e.start)} (${away(onDay(e), now)}) | ${e.url}`);
    }

    const anns = input.rawAnnouncements
      .filter((a) => a.context_code === `course_${c.id}`)
      .sort((a, b) => String(b.posted_at || '').localeCompare(String(a.posted_at || '')));
    out.push('', `## Announcements from the last 3 weeks (${anns.length}), newest first`);
    for (const a of anns) {
      out.push('', `### ${oneLine(a.title) || 'Untitled'}`, `Posted ${when(a.posted_at)} (${a.posted_at ? away(a.posted_at, now) : 'unknown'}) | ${a.html_url || `${c.url}/announcements`}`, '');
      out.push(String(a.text || '').trim().slice(0, 8000) || '(no text)');
    }

    if (mat && mat.review.length) {
      out.push('', '## Exam, review and study-guide material in the modules', '');
      out.push(...mat.review.slice(0, 40));
    }

    if (sy && sy.highlights.length) {
      out.push('', '## Lines in the syllabus that mention dates or grading (read the full text for context)', '');
      for (const line of sy.highlights) out.push(`- ${line}`);
    }
    files.set(`courses/${slug}.md`, out.join('\n') + '\n');
  }

  // ----- overview: what is open right now -----
  const lists = { overdue: [], upcoming: [], nodate: [], own: [], marked: [] };
  for (const i of items) {
    if (i.kind === 'ungraded' || i.reminderFor) continue;
    const st = standing(i, now, manualDone);
    if (st.marked) lists.marked.push(i);
    else if (st.list) lists[st.list].push(i);
  }
  for (const list of Object.values(lists)) list.sort(byDue);
  // An exam that is in the calendar for a whole day is not over before the day is.
  const keyEvents = data.events.filter((e) => e.key && (e.allDay ? todoDayEnd(Date.parse(onDay(e))) : Date.parse(e.start)) >= now).sort((a, b) => a.start.localeCompare(b.start));
  const section = (title, list) => [
    '', `## ${title} (${list.length})`, '',
    ...(list.length ? list.map((i) => itemLine(i, now, manualDone, code(i.courseId), paths)) : ['Nothing.']),
  ];

  const ov = ['# Canvas overview', ''];
  ov.push(`Last updated from Canvas: ${input.fetchedAt ? when(input.fetchedAt) : 'never'}`);
  if (input.signedOut) ov.push('WARNING: Chrome is signed out of Canvas, so this data is not updating.');
  else if (input.error) ov.push(`WARNING: the most recent Canvas check failed (${oneLine(input.error)}), so this data may be out of date.`);
  for (const g of unreadParts) ov.push(g.line);
  ov.push(instructionsNote);
  ov.push(material.size
    ? 'Course materials: for each class below with "materials", that outline lists its modules, lecture files, study guides and pages, and says where the text of each is. Every announcement of the term sits next to it in announcements.md.'
    : notRead);
  ov.push('', '## Classes', '');
  for (const c of data.courses) {
    const open = items.filter((i) => i.courseId === c.id && i.kind !== 'ungraded').length;
    ov.push(`- ${c.code}: ${c.name} | grade: ${gradeLabel(c)} | file courses/${names.get(c.id)}.md` +
      (files.has(`syllabus/${names.get(c.id)}.txt`) ? ` | syllabus syllabus/${names.get(c.id)}.txt` : ' | no syllabus logged') +
      (material.has(c.id) ? ` | materials materials/${names.get(c.id)}/outline.md` : '') +
      (c.score == null && !open ? ' | no graded work (probably a resource or organization page, not a real class)' : ''));
  }
  ov.push(...section('Overdue: not submitted, and not closed in Canvas', lists.overdue));
  ov.push(...section('Upcoming, still to do (graded or extra credit), soonest first', lists.upcoming));
  ov.push('', `## Exam-like calendar events coming up (${keyEvents.length})`, '');
  ov.push(...(keyEvents.length
    ? keyEvents.map((e) => `- [${code(e.courseId)}] ${e.title} | ${e.allDay ? `${day(onDay(e))}, all day` : when(e.start)} (${away(onDay(e), now)}) | ${e.url}`)
    : ['None.']));
  ov.push(...section('Not submitted and no due date in Canvas', lists.nodate));
  if (lists.own.length) ov.push(...section('Added by the student and not marked done: the date has passed, or there is none. Not in Canvas, so not overdue there', lists.own));
  ov.push(...section('Marked done by the student', lists.marked));
  const gaps = [];
  for (const c of data.courses) {
    for (const g of c.weighted ? c.groups : []) if (g.weight > 0 && g.count === 0) gaps.push(`- [${c.code}] ${g.name}: ${g.weight}% of the grade, nothing posted in Canvas yet`);
  }
  ov.push('', `## Grade categories that count but have nothing posted in Canvas (${gaps.length})`, '', ...(gaps.length ? gaps : ['None.']));
  files.set('overview.md', ov.join('\n') + '\n');

  files.set('log.md', ['# Easel log (new classes, syllabus reads and changes), newest first', '',
    ...(input.activity.length ? input.activity.map((a) => `- ${when(a.at)}: ${a.message}`) : ['Nothing logged yet.'])].join('\n') + '\n');

  for (const [file, text] of files) files.set(file, wrapLines(text));
  return { files, overview: files.get('overview.md') };
}

const api = { buildContext };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
