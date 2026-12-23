// Connects an assignment to what the rest of its class says about it.
//
// Canvas spreads one piece of work over several places: the assignment itself may be an empty
// gradebook column, while what to do is in the syllabus, the deadline and the form to fill in
// are in an announcement from September, and the review sheet is a file in a module. This
// file finds those places for one assignment and brings them together:
//
//   courseSources(course)            everything a class holds, cut into passages
//   connect(item, siblings, sources) the passages about one assignment, the dates they give
//                                    for it, and the links they point to
//
// No AI here and nothing is asked of anyone: it is name matching, done carefully. A passage
// counts when it names the assignment, or enough of the words that tell it apart from the
// other assignments of the class ("Exam 3" needs the 3, "InQuizitive: Chapter 14" needs the
// 14 next to "IQ" or "chapter"). What is found is always shown with where it came from, and a
// date found this way is only ever used where Canvas itself gives none.
//
// Plain JavaScript with nothing from Node or from Chrome in it: it runs in Node, in the
// background script and in a page as it stands.
(function (root) {
const DAY = 24 * 3600 * 1000;

// Words that never tell one assignment from another.
const GENERIC = new Set(('a an and the of in on at to for from by or vs aka with your you our my this that these those into over about what how why are is be it its not any all ' +
  'assignment assignments homework class course points point bonus extra credit major fall spring summer winter due upload submit submission submissions complete completion ' +
  'overall score scores grade grades cumulative total attend opportunity').split(' '));
// Words that only count with their number: "Chapter 14", "Part 2".
const TYPE = new Set(['chapter', 'chapters', 'ch', 'part', 'week', 'unit', 'module', 'lesson', 'section', 'number', 'no']);
const SHORTER = { chapter: ['ch', 'chap'], homework: ['hw', 'hwk'], assignment: ['asgn', 'asgmt', 'assn'], quiz: ['quizzes'], week: ['wk'],
  project: ['proj'], discussion: ['disc'] };
// Words that say nothing alone, but with a number name one piece of work: "Homework 3", "HW 3".
const COUNTED = new Set(['homework', 'assignment']);
const ORDINAL = [null, ['first', '1st', 'one'], ['second', '2nd', 'two'], ['third', '3rd', 'three'], ['fourth', '4th', 'four'], ['fifth', '5th', 'five'],
  ['sixth', '6th', 'six'], ['seventh', '7th', 'seven'], ['eighth', '8th', 'eight'], ['ninth', '9th', 'nine'], ['tenth', '10th', 'ten']];

const text = (v) => (typeof v === 'string' ? v : '');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const squash = (s) => text(s).replace(/\s+/g, ' ').trim();
const wordsOf = (s) => text(s).toLowerCase().match(/[a-z0-9]+/g) || [];
const isYear = (w) => /^(19|20)\d{2}$/.test(w);
const isNumber = (w) => /^\d{1,3}$/.test(w);
// "2026-12-10" -> the start of that day where the reader is (ISO), or null. Canvas stamps an all-day
// event with midnight where the school is, which west of the school is still the evening before.
function dayStart(day) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(day));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getDate() === Number(m[3]) && d.getMonth() === Number(m[2]) - 1 ? d.toISOString() : null;
}
// The last moment of the reader's day that `ms` falls on, as todo.js counts it.
function dayEnd(ms) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - 1;
}

// ----- passages -----

const BULLET = /^\s*(?:[•◦▪●○■\-*–—]|\(?\d{1,2}[.)]|\(?[a-zA-Z][.)])\s+/;
// A line that reads as a heading: short, starts with a capital or a digit, and does not end a sentence.
const headingLike = (line) => line.length >= 3 && line.length <= 70 && /^[A-Z0-9]/.test(line) && !/[.!?;,]$/.test(line) && wordsOf(line).length <= 10;
// A line Easel's own syllabus log writes between the parts of a saved syllabus ("===== File: Syllabus.pdf =====").
// It parts two texts, and is nobody's words to quote.
const SEPARATOR = /^={3,}(?:\s.*\s={3,})?$/;
// The saved syllabus as the class wrote it: without the two lines the log puts above it, and without
// the line it writes where Canvas has no text (see syllabusLogged in syllabus-text.js).
const classWords = (body) => text(body).replace(/^[^\n]*\nSyllabus as logged [^\n]*\n/, '').replace('(Canvas has no syllabus text for this class.)', '');

// Cuts a text into passages. Text out of a PDF arrives with a line break at the end of every
// printed line, so lines are joined until a bullet, a heading or a gap starts something new.
function passagesOf(body) {
  const out = [];
  let now = null;
  const close = () => {
    if (now && now.text.trim()) out.push({ text: now.text.trim(), heading: now.heading });
    now = null;
  };
  let widest = 0;
  // "Unit 1 Exam ........ Sept 15": the dots of a printed list only join its two columns, and end no sentence.
  // Blanks are joined first: a long run of them is slow to look through for dots.
  const lines = text(body).split('\n').map((l) => l.replace(/\s+/g, ' ').replace(/ ?(?:[.…] ?){4,}/g, ' – ').trim());
  for (const l of lines) widest = Math.max(widest, Math.min(l.length, 200));
  let last = '';
  for (const line of lines) {
    if (!line || SEPARATOR.test(line)) { close(); last = ''; continue; }
    if (/^\d{1,3}$/.test(line)) continue; // a page number
    const bullet = BULLET.test(line);
    // The line before stopped short of the margin at a full stop: a paragraph ended there.
    const ended = last && /[.!?:]$/.test(last) && last.length < widest * 0.72;
    // Right under a heading, a line that runs to the margin is the first line of the text, not a second heading.
    const heading = !bullet && headingLike(line) && (!now || ended || (headingLike(last) && line.length < widest * 0.72) || /[.!?:]$/.test(last));
    // The rows of a table with bars between its columns stay apart.
    const row = line.includes(' | ') && last.includes(' | ');
    if (bullet || heading || ended || row || !now || now.heading) close();
    if (!now) now = { text: line, heading: heading && !bullet };
    else now.text += ' ' + line;
    last = line;
  }
  close();
  return out;
}

// Sources are linked from Easel's pages, so only an address on the connected Canvas is handed on, the
// way classify.js cleans the dashboard's links. Anything else becomes null.
function onCanvas(base) {
  let origin = null;
  try { origin = new URL(base).origin; } catch { /* no Canvas to compare with: no links */ }
  if (!/^https?:\/\//.test(origin || '')) origin = null;
  return (url) => {
    if (typeof url !== 'string' || !origin) return null;
    if (url.startsWith('/') && !url.startsWith('//')) return origin + url;
    return url.startsWith(origin + '/') ? url : null;
  };
}

// One class's sources, each cut into passages.
//   input: { base, syllabus: { text, url }, announcements: [{ id, title, postedAt, url, text }],
//            pages: [{ title, url, text, updatedAt }], files: [{ id, name, from, url, text }],
//            modules: [{ name, items: [{ type, title, url, due, fileId }] }],
//            events: [{ title, start, url, allDay, allDayDate }] }
//   allDayDate: the day an all-day event is on ("2026-12-10"), as Canvas gives it.
//   base: an address on the connected Canvas. Without one, where the syllabus is tells which Canvas it is.
// Returns [{ kind, title, url, at, order, passages: [{ text, low, heading }] }].
function courseSources(input = {}) {
  const out = [];
  const safe = onCanvas(input.base || (input.syllabus && input.syllabus.url));
  const add = (kind, title, url, at, body, extra = {}) => {
    const passages = passagesOf(body).map((p) => ({ ...p, low: p.text.toLowerCase() }));
    if (!passages.length && !extra.keepEmpty) return;
    out.push({ kind, title: squash(title).slice(0, 200), low: squash(title).toLowerCase(), url: safe(url), at: at || null, passages, order: slashOrder(`${text(title)}\n${text(body)}`), ...extra });
  };
  if (input.syllabus && classWords(input.syllabus.text).trim()) add('syllabus', 'Syllabus', input.syllabus.url, null, classWords(input.syllabus.text));
  for (const a of input.announcements || []) {
    if (a) add('announcement', a.title || 'Announcement', a.url || a.html_url, a.postedAt || a.posted_at, a.text, { keepEmpty: true, id: a.id });
  }
  for (const p of input.pages || []) if (p) add('page', p.title || 'Page', p.url, p.updatedAt, p.text);
  for (const f of input.files || []) {
    if (f) add('file', f.name || 'File', f.url, f.updatedAt, text(f.text).slice(0, 60000), { keepEmpty: true, from: f.from || null, id: f.id });
  }
  for (const m of input.modules || []) {
    for (const it of (m && m.items) || []) {
      if (!it || it.type === 'SubHeader' || it.type === 'File') continue; // files are sources of their own
      out.push({ kind: 'module', title: squash(it.title).slice(0, 200), low: squash(it.title).toLowerCase(), url: safe(it.url || it.link), at: null,
        passages: [], module: squash(m.name).slice(0, 200), itemType: it.type, due: it.due || null });
    }
  }
  for (const e of input.events || []) {
    if (e && e.title) out.push({ kind: 'event', title: squash(e.title).slice(0, 200), low: squash(e.title).toLowerCase(), url: safe(e.url), at: e.start || null, passages: [], start: e.start || null, allDay: Boolean(e.allDay), allDayDate: e.allDay ? dayStart(e.allDayDate) : null });
  }
  return out;
}

// How many passages of the class carry each word: what is said everywhere tells nothing apart.
const STATS = new WeakMap();
function statsOf(sources) {
  if (!sources || typeof sources !== 'object') return null;
  if (!STATS.has(sources)) {
    const df = new Map();
    let n = 0;
    const count = (low) => {
      n++;
      for (const w of new Set(low.match(/[a-z0-9]+/g) || [])) df.set(w, (df.get(w) || 0) + 1);
    };
    for (const source of sources) {
      count(source.low);
      for (const p of source.passages) count(p.low);
    }
    // How the class writes its dates in numbers, where its sources agree (see slashOrder).
    const orders = new Set(sources.map((source) => source.order).filter(Boolean));
    STATS.set(sources, { n, df, near: new Map(), order: orders.size === 1 ? [...orders][0] : null });
  }
  return STATS.get(sources);
}

// Does the class write this word, give or take a slip of the pen ("Annimtion" for "animation")?
function writtenNearly(stats, word) {
  if (word.length < 8) return false; // shorter, and one real word is too easily another ("session", "section")
  if (!stats.near.has(word)) {
    let found = false;
    for (const other of stats.df.keys()) {
      if (other[0] === word[0] && other.length >= 6 && edits(other, word) <= 2) { found = true; break; }
    }
    stats.near.set(word, found);
  }
  return stats.near.get(word);
}

// ----- what tells one assignment from the next -----
// A word that cannot stand for an assignment by itself, however rare it is in one class.
const NOT_ALONE = new Set(['final', 'exam', 'quiz', 'test', 'midterm', 'project', 'paper', 'essay', 'survey', 'discussion', 'reading', 'attendance', 'participation', 'lab', 'review', 'chat', 'poll', 'video', 'report', 'journal']);
// An everyday word that is some assignment's whole name ("Reflection", "Proposal"). It counts only where
// the text names it as a piece of work ("the reflection is due"), not in "on reflection, I will accept".
const EVERYDAY_NAME = new Set(['exam', 'final', 'midterm', 'project', 'paper', 'essay', 'report', 'reflection', 'proposal', 'portfolio', 'presentation', 'practice', 'introduction', 'introductions',
  'outline', 'draft', 'response', 'interview', 'workshop', 'poster', 'speech', 'analysis', 'summary', 'research', 'performance', 'activity', 'exercise', 'exercises', 'worksheet', 'conference', 'debate',
  'application', 'agreement', 'contract', 'experiment', 'observation', 'evaluation', 'feedback', 'notes', 'slides', 'orientation', 'syllabus', 'visit', 'story', 'letter', 'memo', 'plan',
  'design', 'demo', 'critique', 'argument', 'narrative', 'bibliography', 'abstract', 'revision', 'corrections', 'reflections', 'presentations', 'questions', 'checklist', 'topic']);
// Such a name as a piece of work: "the proposal is due", "submit your portfolio by", "Dec 4: Proposal due",
// a title or a line of its own, or all the words of a longer name together ("course evaluations").
function asWork(word, words) {
  const any = (w) => `(?:${w[0].toUpperCase()}${w.slice(1)}|${w}|${w.toUpperCase()})`;
  const capital = `(?:${word[0].toUpperCase()}${word.slice(1)}|${word.toUpperCase()})`;
  return new RegExp([
    `(?<=\\b(?:[Tt]he|[Yy]our|[Tt]his|[Oo]ur)\\s+)${any(word)}(?=\\s+(?:is|are|will|was|has|must|should|due|on|assignment|itself|deadline|closes|opens)\\b|\\s*[:(–—]|\\s*[.!]?$)`,
    `(?<=\\b(?:[Ss]ubmit|[Tt]urn in|[Hh]and in|[Uu]pload|[Ff]inish|[Cc]omplete|[Dd]ue(?: dates?)?(?: for| of|:)|[Dd]eadline(?: for| of|:))\\s+(?:(?:the|your|a|an|this|our)\\s+)?)${any(word)}(?=\\s+(?:by|before|on|in|at|no later|due|assignment)\\b|\\s*[.,:;(–—!]|\\s*$)`,
    `(?<=^|[.:;,|(–—]\\s*|-\\s+|\\d\\s+|(?:January|February|March|April|May|June|July|August|Septem\\w+|October|\\w+ember)\\s+)${capital}(?=\\s+(?:is\\s+)?(?:due|assignment|reminder|update|extension|extended|deadline)\\b|\\s*[:(–—]|\\s+-|\\s*$)`,
    ...(words.length > 1 ? [`\\b${words.map(any).join('[^A-Za-z0-9]+')}s?\\b`] : []),
  ].join('|'));
}

// The capitals of one word written in two parts ("InQuizitive" -> "IQ"), and of a run of words ("In Class Quizzes" -> "ICQ").
function initialisms(name) {
  const out = new Set();
  for (const word of text(name).match(/[A-Za-z]+/g) || []) {
    const caps = word.replace(/[^A-Z]/g, '');
    if (caps.length >= 2 && caps.length <= 4 && caps !== word && /^[A-Z]/.test(word)) out.add(caps);
  }
  const run = (text(name).match(/\b[A-Z][a-z]+(?:[ -]+(?:(?:of|for|the|and|in|to)[ -]+)?[A-Z][a-z]+){1,4}/g) || []);
  for (const r of run) {
    const caps = r.split(/[ -]+/).filter((w) => /^[A-Z]/.test(w)).map((w) => w[0]).join('');
    if (caps.length >= 2) out.add(caps);
  }
  return [...out];
}

// "Exam #3 (in-class)" -> { prefix: ['exam'], numbers: ['3'] }. Null when the name carries no small number.
function numbered(name) {
  const dated = /\b(\d{1,2})\/(\d{1,2})\b/.exec(text(name));
  const bare = text(name).replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ');
  const words = wordsOf(bare);
  const at = dated ? words.length : words.findIndex((w) => isNumber(w) && !isYear(w));
  if (at < 0 || (dated ? wordsOf(text(name).slice(0, dated.index)) : words.slice(0, at)).length === 0) return null;
  const before = dated ? wordsOf(text(name).slice(0, dated.index)) : words.slice(0, at);
  const prefix = before.filter((w) => (!GENERIC.has(w) || COUNTED.has(w)) && !isYear(w) && !/^\d+$/.test(w));
  if (!prefix.some((w) => !TYPE.has(w))) return null; // "Week 2 Reading": the week is not what it is
  // Its own number is the first one, with any joined to it ("Lab 5-6", "Quiz 3 & 4"). A number further
  // on belongs to something else: "Quiz 2 (Chapters 3-4)" is quiz 2, "Lab 4: Chapter 7" is lab 4.
  const own = /(?<![a-z0-9])\d{1,3}(?![a-z0-9])(?:(?:\s*(?:&|\+|and)\s*|[-–])\d{1,3}(?![a-z0-9]))*/.exec(bare.toLowerCase());
  const numbers = dated ? [`${Number(dated[1])}/${Number(dated[2])}`] : (own ? own[0].match(/\d+/g) : []).slice(0, 3);
  return { prefix, key: prefix.join(' '), numbers, dated: Boolean(dated) };
}

function edits(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}

// A name as it is looked for in a text: all of it and no more. "Homework 1" is not in "Homework 12",
// "Homework 1b" or "Homework 1.5", and "Exam I" is not in "Exam II". Between its words anything but a
// letter or a digit may stand. "Homework 1-3" still names it: a range begins with it.
function wholeName(flat) {
  const tail = /\d$/.test(flat) ? '(?!\\.\\d)' : '';
  return new RegExp(`(?<![a-z0-9])${flat.split(' ').map(esc).join('[^a-z0-9]+')}(?![a-z0-9])${tail}`);
}

// After "the exam I", a verb says the I is the writer ("the exam I will post"), not the number of "Exam I".
const PRONOUN_NEXT = /^(?:am|will(?!\s+be\b)|would|have|had|can|could|should|shall|may|might|must|do|did|don['’]t|didn['’]t|gave|give|got|get|post(?:ed)?|plan(?:ned)?|want(?:ed)?|need(?:ed)?|think|thought|hope|expect(?:ed)?|said|say|told|tell|wrote|write|made|make|mentioned|promised|grade[ds]?|asked|ask|know|knew|see|saw|let|just|also|still|already|always|never|really|only|usually|often)\b/i;
// What may follow a numeral when the word before it is not written as the name writes it ("the exam I is on…").
const NUMERAL_NEXT = /^(?:is|covers?|due|on|review|grades?|scores?|results?|and|or|retakes?|make-?up|study|guide|opens|closes|starts|begins|will\s+be|has\s+been)\b/i;

// A name that carries a roman numeral that is also a letter or a word ("Exam I", "Lab X"): found only
// where the text really writes that name, not in "the exam I will post" or "lab x-ray".
//   flat: the name as wholeName takes it   as: its words as the name writes them
function romanName(flat, as) {
  const plain = wholeName(flat);
  const every = new RegExp(plain.source, 'gi');
  const fits = (m, original) => {
    const said = m[0].split(/[^A-Za-z0-9]+/).filter(Boolean);
    const rest = original.slice(m.index + m[0].length, m.index + m[0].length + 40);
    for (let k = 0; k < as.length; k++) {
      const w = as[k];
      if (!/^[ivx]$/i.test(w)) continue;
      // A numeral the name writes in capitals is written so where the name is meant.
      if (w === w.toUpperCase() && said[k] !== said[k].toUpperCase()) return false;
      if (k < as.length - 1) continue; // inside the name, its own words stand around it
      if (/^-[a-z]/i.test(rest)) return false; // "X-ray", "V-neck"
      if (w.toLowerCase() !== 'i') continue;
      if (/^['’][a-z]/i.test(rest)) return false; // "the exam I'll post"
      const next = /^\s+([a-z][\s\S]*)/i.exec(rest);
      if (!next) continue; // "Exam I.", "Exam I: …", "Exam I (chapters 1-4)"
      if (PRONOUN_NEXT.test(next[1])) return false;
      // "the exam I …" where the name writes "Exam I": only where what follows speaks of an exam.
      if (k > 0 && /^[A-Z]/.test(as[k - 1]) && !/^[A-Z]/.test(said[k - 1]) && !NUMERAL_NEXT.test(next[1])) return false;
    }
    return true;
  };
  const places = (original) => [...original.matchAll(every)].filter((m) => fits(m, original)).map((m) => [m.index, m.index + m[0].length]);
  return {
    test: (low, original) => plain.test(low) && (typeof original !== 'string' || !original || places(original).length > 0),
    places: (low, original) => (plain.test(low) ? places(original) : []),
  };
}
// Any other name of several words.
function plainName(flat) {
  const plain = wholeName(flat);
  const every = new RegExp(plain.source, 'g');
  return { test: (low) => plain.test(low), places: (low) => [...low.matchAll(every)].map((m) => [m.index, m.index + m[0].length]) };
}

// A word as it may be written: itself, its plural, a shorter form.
function wordPattern(word) {
  // "Surveys" in a name is "survey" in a sentence.
  const stem = word.length > 4 && /[^s]s$/.test(word) ? word.slice(0, -1) : word;
  const forms = [stem, ...(SHORTER[word] || [])].map(esc);
  // Its number may be written right on it: "HW3".
  return new RegExp(`\\b(?:${forms.join('|')})(?:e?s|['’]s)?(?:\\b|(?=\\d))`);
}

// Everything needed to recognise one assignment in a passage.
//   item: { id, name, kind, group }   siblings: every assignment of the class (item among them)
//   aliases: other names the class uses for it (a syllabus's grade category, for one)
function profileOf(item, siblings = [], aliases = [], stats = null) {
  const name = text(item.name);
  const others = siblings.filter((s) => s && s.id !== item.id && text(s.name).trim().toLowerCase() !== name.trim().toLowerCase());
  const mine = numbered(name);
  const counted = mine ? others.map((s) => ({ name: s.name, ...numbered(s.name) })).filter((n) => n.key) : [];
  const family = counted.filter((n) => n.key === mine.key);
  // A name of several words is found as it stands; a single word goes through the rules below.
  const flatOf = (n) => squash(n).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const names = [name, ...aliases].map((n) => ({ flat: flatOf(n), as: squash(n).split(/[^A-Za-z0-9]+/).filter(Boolean) })).filter((n) => n.flat.length >= 6 && n.flat.includes(' '));
  const exact = names.map((n) => n.flat);
  // Another assignment whose name holds this one's and says more ("Essay 1 Draft" for "Essay 1"), or has
  // its kind and number and another word before them ("Grammar Quiz 4" for "Vocabulary Quiz 4"):
  // where the text writes that name, it speaks of that one.
  const cores = [flatOf(name), mine && !mine.dated && mine.numbers.length ? `${mine.prefix.join(' ')} ${mine.numbers[0]}` : ''].filter((c) => c.length >= 3);
  const lacks = (a, b) => a.some((w) => !b.includes(w));
  const twins = counted.filter((n) => !n.dated && n.numbers[0] === mine.numbers[0] && n.prefix[n.prefix.length - 1] === mine.prefix[mine.prefix.length - 1] &&
    lacks(n.prefix, mine.prefix) && lacks(mine.prefix, n.prefix)).map((n) => flatOf(n.name));
  const longer = [...new Set(others.map((s) => flatOf(s.name)))]
    .filter((o) => !cores.includes(o) && (twins.includes(o) || cores.some((c) => ` ${o} `.includes(` ${c} `))))
    .map((o) => new RegExp(wholeName(o).source, 'gi'));
  const seenIn = (w) => (stats ? (stats.df.get(w) || 0) + (stats.df.get(w + 's') || 0) + (w.length > 4 && /[^s]s$/.test(w) ? stats.df.get(w.slice(0, -1)) || 0 : 0) : 0);
  const rareBelow = stats ? Math.max(12, stats.n * 0.012) : Infinity;
  const caps = initialisms(name);
  const acronyms = (name.match(/\b[A-Z]{2,5}\b/g) || []).filter((w) => !GENERIC.has(w.toLowerCase()));

  // How many assignments of the class carry a word in their name.
  const carried = (w) => 1 + others.filter((s) => wordsOf(s.name).includes(w)).length;
  // A class's own code in a name ("Career Wayfinding COM302E") says nothing about the assignment.
  const courseCode = (w) => /^[a-z]{2,4}\d{2,4}[a-z]?$/.test(w) || /^\d{3}[a-z]$/.test(w);
  const nameSets = [name, ...aliases].map((n) => [...new Set(wordsOf(n).filter((w) => !GENERIC.has(w) && !TYPE.has(w) && !/^\d+$/.test(w) && !courseCode(w) &&
    (w.length >= 3 || acronyms.some((a) => a.toLowerCase() === w))))]);

  const named = names.map((n) => (/(?:^| )[ivx](?: |$)/.test(n.flat) ? romanName(n.flat, n.as) : plainName(n.flat)));
  const profile = { item, name, flat: flatOf(name), exact, named, longer, extra: item.kind === 'extra', family: null, sets: [], caps, acronyms };
  if (mine) {
    const identity = mine.prefix.filter((w) => !TYPE.has(w));
    const stems = [mine.prefix[mine.prefix.length - 1], ...mine.prefix.filter((w) => TYPE.has(w))];
    const stemForms = [...new Set(stems.flatMap((w) => [w, ...(SHORTER[w] || [])]))].map(esc).join('|');
    const pairs = [];
    const capPairs = [];
    for (const n of mine.numbers) {
      if (mine.dated) {
        const [m, d] = n.split('/');
        pairs.push(`\\b(?:${stemForms})(?:e?s)?[^a-z0-9]{0,8}0?${m}\\/0?${d}\\b`);
        continue;
      }
      pairs.push(`\\b(?:${stemForms})(?:e?s)?\\.?\\s*(?:#|no\\.?\\s*|number\\s*)?0*${n}\\b(?![\\/.:-]?\\d)`);
      const said = ORDINAL[Number(n)];
      if (said) pairs.push(`\\b(?:${said.slice(0, 2).join('|')})\\s+(?:${stemForms})\\b`, `\\b(?:${stemForms})\\s+${said[2]}\\b`);
      for (const c of caps) capPairs.push(`\\b${c}\\s*(?:#|no\\.?\\s*)?0*${n}\\b(?![\\/.:-]?\\d)`);
    }
    const byNumber = {
      identity: (identity.length ? identity : mine.prefix).map((w) => wordPattern(w)),
      caps: caps.map((c) => new RegExp(`\\b${c}s?\\b`)),
      pair: new RegExp(pairs.join('|')),
      every: new RegExp(pairs.join('|'), 'g'),
      capPair: capPairs.length ? new RegExp(capPairs.join('|')) : null,
      // Any one of the kind by its number ("Lab 7", "Lab 1b"): a line that names another one is not about them all.
      one: new RegExp(`\\b(?:${[stemForms, ...caps].join('|')})(?:e?s)?\\.?\\s*(?:#|no\\.?\\s*|number\\s*)?\\d{1,3}[a-z]?\\b`, 'i'),
      label: mine.prefix.join(' '),
      words: identity.length ? identity : mine.prefix,
      numbers: mine.numbers,
    };
    if (family.length) {
      profile.family = byNumber;
      return profile;
    }
    // The only one of its kind in Canvas so far is still found by its words, but not where the
    // kind is given another number: the syllabus's "Reading Quiz 11" is not "Reading Quiz 1".
    profile.number = byNumber;
  }
  for (const words of nameSets) {
    if (!words.length) continue;
    profile.sets.push(words.map((w) => ({
      word: w, pattern: wordPattern(w), shared: carried(w),
      // Worth more the fewer passages of the class carry it.
      weight: stats ? Math.log((stats.n + 1) / (seenIn(w) + 1)) + 0.2 : 1,
      alone: !NOT_ALONE.has(w) && !EVERYDAY_NAME.has(w) && seenIn(w) <= rareBelow,
      asWork: words.length === 1 && EVERYDAY_NAME.has(w) && carried(w) === 1 ? asWork(w, wordsOf(name)) : null,
      known: !stats || seenIn(w) > 0 || writtenNearly(stats, w),
      // An acronym also counts spelled out: "LBJ" as "Lyndon Baines Johnson".
      spelled: acronyms.some((a) => a.toLowerCase() === w) && w.length >= 3
        ? new RegExp(w.split('').map((c) => `\\b${c.toUpperCase()}[a-z]+`).join('(?:\\s+(?:of|for|the|and|in|to))?\\s+')) : null,
    })));
  }
  return profile;
}

const EXTRA_CUE = /\bextra[\s-]*credit\b|\bbonus\b|\boptional\b/;

// A text with blanks where it writes the name of another assignment that holds this one's (see `longer`).
const without = (longer, s) => (s ? longer.reduce((t, name) => t.replace(name, (m) => ' '.repeat(m.length)), s) : s);

// Is this passage about the assignment? Returns 'named' (it is named there), 'about' (enough of
// its words), 'family' (about the group of assignments it belongs to, not this one), or null.
function matchPassage(profile, low, original, titleLow = '') {
  const level = levelIn(profile, low, original, titleLow);
  // Most texts are not about it at all. Only in the others is it asked whose name that was.
  if (!level || !profile.longer.length) return level;
  return levelIn(profile, without(profile.longer, low), without(profile.longer, original), without(profile.longer, titleLow));
}
function levelIn(profile, low, original, titleLow) {
  if (profile.named.some((whole) => whole.test(low, original))) return 'named';
  const f = profile.family || profile.number;
  const who = () => f.identity.filter((p) => p.test(low) || p.test(titleLow)).length / f.identity.length >= 0.5 || f.caps.some((p) => p.test(original));
  if (f && f.capPair && f.capPair.test(original)) return 'named';
  // Its kind with its number ("HW 3" for "Homework 3"), also for the only one of its kind so far.
  if (f && f.pair.test(low) && who()) return 'named';
  if (profile.family) return f.identity.every((p) => p.test(low)) && !f.one.test(original) && who() ? 'family' : null;
  const n = profile.number;
  if (n && n.one.test(original) && !n.pair.test(low)) return null;
  for (const set of profile.sets) {
    if (!covers(set, low, original)) continue;
    if (set.length === 1) {
      if (!set[0].alone && !(set[0].asWork && set[0].asWork.test(original))) continue;
      // One word is thin: an extra-credit item's passage should also say it is extra credit.
      if (profile.extra && !EXTRA_CUE.test(low) && !EXTRA_CUE.test(titleLow)) continue;
      return 'about';
    }
    // A name is a phrase: in a long passage its words have to stand in one sentence, not scattered over ten.
    if (low.length <= 240) return 'about';
    const parts = sentencesOf(original);
    if (parts.some((part) => covers(set, part.toLowerCase(), part))) return 'about';
  }
  return null;
}

// Does a text carry enough of the words of one name?
function covers(set, low, original) {
  let hit = 0;
  let all = 0;
  let telling = false;
  const missed = [];
  const got = new Set();
  for (const w of set) {
    all += w.weight;
    if (w.pattern.test(low) || (w.spelled && w.spelled.test(original))) {
      hit += w.weight;
      got.add(w);
      if (w.shared <= 3) telling = true;
    } else missed.push(w);
  }
  // A misspelt name ("Annimtion") still finds its passage once the other words are there.
  if (hit && missed.length) {
    const there = low.match(/[a-z]{6,}/g) || [];
    for (const w of missed) {
      if (w.word.length >= 7 && there.some((t) => t[0] === w.word[0] && edits(t, w.word) <= 2)) { hit += w.weight; got.add(w); telling = telling || w.shared <= 3; }
    }
  }
  if (!hit || !telling) return false;
  if (set.length === 1) return true;
  // The words that say most have to be there: "plans" and "future" are not "Parallel Plans for
  // your Future", and "mock interview" is not which of three mock-interview assignments.
  // A word the class never writes cannot be asked for, and neither can "project" or "exam".
  // With a word of the name the class never writes left over, two of the others have to stand
  // together as they do in the name ("Disney College Program"), not merely fall in one sentence.
  if (set.some((w) => !w.known && !got.has(w))) {
    const said = (low.match(/[a-z0-9]+/g) || []).filter((t) => !GENERIC.has(t));
    const together = set.some((w, i) => i + 1 < set.length && got.has(w) && got.has(set[i + 1]) &&
      said.some((t, k) => k + 1 < said.length && w.pattern.test(t) && set[i + 1].pattern.test(said[k + 1])));
    if (!together) return false;
  }
  const able = set.filter((w) => w.known && !NOT_ALONE.has(w.word));
  const pool = able.length ? able : set;
  const top = Math.max(...pool.map((w) => w.weight));
  const most = pool.filter((w) => w.weight >= top * 0.9);
  const have = most.filter((w) => got.has(w)).length;
  // Without any of them, nearly the whole name has to be there.
  return hit / all >= (have === most.length ? 0.55 : have ? 0.66 : 0.8);
}

// Where a sentence names an assignment that it names (see matchPassage): [[from, to]], from left to right.
function placesOf(profile, low, original) {
  low = without(profile.longer, low);
  original = without(profile.longer, original);
  const out = [];
  const take = (from, to) => { if (to > from && !out.some((o) => from < o[1] && to > o[0])) out.push([from, to]); };
  for (const whole of profile.named) for (const [from, to] of whole.places(low, original)) take(from, to);
  const f = profile.family || profile.number;
  if (f && (out.length || f.identity.some((p) => p.test(low)) || f.caps.some((p) => p.test(original)))) {
    for (const m of low.matchAll(f.every)) {
      // "Written Homework 3": the words of the name right before its kind belong to it.
      let from = m.index;
      for (let before; (before = /([a-z0-9]+)[^a-z0-9]+$/.exec(low.slice(Math.max(0, from - 30), from))) && f.words.includes(before[1]);) from -= before[0].length;
      take(from, m.index + m[0].length);
    }
  }
  if (f && f.capPair) for (const m of original.matchAll(new RegExp(f.capPair.source, 'g'))) take(m.index, m.index + m[0].length);
  if (out.length || profile.family) return out.sort((a, b) => a[0] - b[0]);
  // Known by its words ("the selfie at the LBJ library"): where most of them stand together.
  let best = null;
  for (const set of profile.sets) {
    if (!covers(set, low, original)) continue;
    if (set[0].asWork) {
      const m = set[0].asWork.exec(original);
      if (m) return [[m.index, m.index + m[0].length]];
    }
    const spots = [];
    for (const w of set) for (const m of low.matchAll(new RegExp(w.pattern.source, 'g'))) spots.push({ from: m.index, to: m.index + m[0].length, w });
    spots.sort((a, b) => a.from - b.from);
    for (let i = 0; i < spots.length; i++) {
      const got = new Set([spots[i].w]);
      let to = spots[i].to;
      for (let k = i + 1; k < spots.length && spots[k].from - to <= 24; k++) { to = Math.max(to, spots[k].to); got.add(spots[k].w); }
      if (!best || got.size > best.size) best = { size: got.size, span: [spots[i].from, to] };
    }
  }
  return best ? [best.span] : [];
}

// ----- dates -----

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WEEKDAY_RE = '(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)';
// "December 4", "Fri, Dec. 4th, 2026". The number is not the day when it is the hour ("4 December 11:59 PM").
const HOUR_NEXT = '(?!\\d|\\s*(?::\\d|[ap]\\.?\\s?m\\b|o[\'’]clock))';
const DATE_A = new RegExp(`(?:\\b${WEEKDAY_RE}\\.?,?\\s+(?:the\\s+)?)?\\b${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?${HOUR_NEXT}(?![a-z])(?:,?\\s+(20\\d{2})\\b)?`, 'gi');
// "4 December", "Friday 4 December 2026", "the 4th of December", "4-6 December" (1: the weekday, 2: the first of several days).
const DATE_D = new RegExp(`(?:\\b${WEEKDAY_RE}\\.?,?\\s+(?:the\\s+)?)?(?<![\\d/.:#-])\\b(?:(\\d{1,2})(?:st|nd|rd|th)?\\s?[-–—]\\s?)?(\\d{1,2})(st|nd|rd|th)?\\s+(of\\s+)?${MONTH_RE}\\b\\.?(?:,?\\s+(20\\d{2})\\b)?`, 'gi');
// "2026-12-04", "2026/12/04": the year first is the same day everywhere. Not inside an address.
const DATE_E = /(?<![\w./-])(20\d{2})([-/.])(\d{1,2})\2(\d{1,2})(?!\d|[/-]|\.\d)/g;
const DATE_B = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b|(?<![\w./-])(\d{1,2})([-.])(\d{1,2})\5(20\d{2})(?![\w/-])/g;
// The three numbers of a match of DATE_B, however they are parted: "12/4", "12/4/26", "04.12.2026", "12-04-2026".
const numbersOf = (m) => (m[1] ? [Number(m[1]), Number(m[2]), m[3]] : [Number(m[4]), Number(m[6]), m[7]]);
const DATE_C = new RegExp(`\\b(?:(this|next|last)\\s+)?${WEEKDAY_RE}\\b|\\b(today|tonight|tomorrow)\\b`, 'gi');
// A weekday that is no one day ("every Friday", "a week from Friday"), or not this one ("the following Friday").
const OTHER_WEEK = /\b(?:next|last|following|previous|past|every|each|other|weeks?\s+(?:from|after))\s+(?:this\s+)?$/i;
const OTHER_WEEK_AFTER = /^\s+(?:after\s+(?:next|that|the|break|thanksgiving|spring)\b|week\b)/i;
// A word that names one piece of work or one part of a book by the number after it: "Homework 4 December 11".
const COUNTS = /(?:\b(?:home\s?works?|hwk?|quiz(?:zes)?|exams?|tests?|midterms?|labs?|essays?|papers?|projects?|assignments?|problem sets?|psets?|discussions?|readings?|reports?|journals?|chapters?|chap|ch|units?|weeks?|wk|modules?|parts?|sections?|lessons?|lectures?|class|day|pages?|questions?|problems?|steps?|versions?|rooms?|levels?|numbers?|no)\.?\s*(?:#|no\.?\s*)?|#\s*)$/i;
const MONTH_AT = new RegExp(`\\b${MONTH_RE}\\b`);
// In "Oct 8 November election" the 8 is October's.
const MONTH_BEFORE = new RegExp(`\\b(?!mar\\b)${MONTH_RE}\\.?\\s+$`, 'i');
// "mar. 6 oct.", "mar. 6 de octubre": a Tuesday, in French and in Spanish, and not in March.
const TUESDAY = /^mar\.?\s+\d{1,2}\s+(?:de\s+)?(?:jan|ene|f[eé][bv]|a[bv]r|mai\b|mayo|jui|jun|jul|ao|ago|sep|oct|nov|d[eéi]c)/i;
// The weekday behind a date, "December 4 (Friday)" or "12/2 Wed", unless it starts the next one ("Dec 4 Mon Dec 7").
const AFTER_DAY = new RegExp(`^(\\s*,?\\s*\\(?\\s*)${WEEKDAY_RE}\\b\\)?(?!['’]s)(?!\\.?,?\\s+(?:the\\s+)?(?:\\d{1,2}[/.]\\d|(?:\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?)?${MONTH_RE}\\b))`, 'i');
// Words after which a number starts a date: "due 4 December 11 pm", "on 4 December".
const DAY_LEAD = new RegExp(`(?:\\b(?:on|by|due|until|till|before|after|from|the|through|thru|${WEEKDAY_RE})\\.?,?|[:(–—])\\s*$`, 'i');

const TIME = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?![a-z])|\b(noon|midnight)\b/gi;
// "9:00-10:30 am": the hour it starts, which has no "am" of its own.
const TIME_SPAN = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:-|–|—|to|until|till)\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?![a-z])/gi;
// "23:59", "17:00", "09:00": an hour of the 24-hour clock. "5:00" and "11:59" could be either half of the day.
const TIME_24 = /(?<![\d:./])(\d{1,2}):([0-5]\d)(?!\d|:|\s*[ap]\.?m\b)(?:\s?[-–—]\s?(\d{1,2}):[0-5]\d(?!\d|:|\s*[ap]\.?m\b))?/gi;

// Two numbers with a stroke between them are not always a date: "1/3 of the points", "8/10 or better",
// "pages 3/4". What stands right before and right after tells.
const AFTER_FRACTION = /^\s*(?:of\b|points?\b|pts?\b|marks?\b|percent\b|credit\b|correct\b|or\s+(?:better|higher|above|more|less|lower|below)\b|stars?\b|majority\b|ratio\b|scale\b|on\s+(?:(?:the|your|this|that|a|an|my|each|every)\s+)?(?:quiz|quizzes|exam|test|midterm|final|homework|assignment|paper|essay|lab|project|rubric)\b)/;
const SCORE_BEFORE = /\b(?:scor(?:e|es|ed|ing)|grade of|mark of|earn(?:s|ed|ing)?|got|gets?|getting|receiv(?:e|es|ed|ing)|averag(?:e|es|ed|ing)|at least|minimum|need(?:s|ed)?|worth)\s+(?:(?:a|an|the|of|is|was|your|only|about|just|at least)\s+){0,3}$/;
const PENALTY_BEFORE = /\b(?:los(?:e|es|t|ing)|deduct(?:s|ed|ing|ion)?|penalt(?:y|ies)|minus|reduc(?:e|es|ed|tion)|lower(?:s|ed)?|cut|docked|ratio)\s+(?:(?:a|an|the|of|by|is|was|your|to|than|up to)\s+){0,3}$/;
// "The average on Quiz 3 was 9/10", "Quiz 3 average: 8/10", but "Essay 2 is half the grade and is due 12/4".
const MARK_BEFORE = /\b(?:averages?|(?:the|class)\s+mean|medians?|scores?|grades?)\b[^.;,)]{0,40}$/;
const REFERENCE_BEFORE = /(?:\b(?:pages?|pp?|chapters?|chap|ch|sections?|sec|units?|modules?|parts?|problems?|questions?|exercises?|ex|figures?|figs?|tables?|slides?|verses?|steps?|rooms?|rm|versions?|vol|volumes?|lessons?|weeks?|levels?|items?|numbers?)\.?|§)\s*$/;
const WEEKDAY_BEFORE = new RegExp(`\\b${WEEKDAY_RE}\\.?,?\\s*(?:the\\s+)?$`);
// The everyday fractions are dates only where the words around them say so: "due 3/4", "Exam 2: 3/4 at 9am".
const EVERYDAY = /^(?:1\/2|1\/3|2\/3|1\/4|3\/4)$/;
const DATE_WORD = /\b(?:due|on|before|until|till|deadline|dated?)\s*(?:the\s+)?$/;
const DAY_NEXT = /\b(?:due|deadline|on|by|before|until|till)\s*:?\s*(?:the\s+)?$/;
const DATE_LEAD = /(?:\b(?:by|from|through|thru)|[:(–—-])\s*(?:the\s+)?$/;
const DATE_TAIL = /^\s*(?:$|[.,;:)!?–—-]|\(|at\b|by\b|in\b|@|\d)/;
// m: a match of DATE_B in `sentence`.
function fractionLike(sentence, m) {
  if (m[3]) return false; // written with its year
  const before = sentence.slice(Math.max(0, m.index - 40), m.index).toLowerCase();
  const after = sentence.slice(m.index + m[0].length, m.index + m[0].length + 40).toLowerCase();
  if (/[\/.$#]$/.test(before) || /^(?:\/|[.,]\d|\s*%)/.test(after) || m[0] === '24/7') return true;
  if (WEEKDAY_BEFORE.test(before)) return false; // "Friday 9/10"
  if (AFTER_FRACTION.test(after) || SCORE_BEFORE.test(before) || PENALTY_BEFORE.test(before) || REFERENCE_BEFORE.test(before)) return true;
  if (MARK_BEFORE.test(before) && !DAY_NEXT.test(before)) return true;
  return EVERYDAY.test(m[0]) && !DATE_WORD.test(before) && !(DATE_LEAD.test(before) && DATE_TAIL.test(after));
}

// How a text writes its dates in numbers: 'md' when it shows the month first ("9/17" can only be
// September 17), 'dm' when it shows the day first ("17/9"), null when it shows neither or both.
function slashOrder(body) {
  let md = 0;
  let dm = 0;
  for (const m of text(body).matchAll(DATE_B)) {
    const [a, b] = numbersOf(m);
    if (m[1] && fractionLike(body, m)) continue;
    if (a >= 1 && a <= 12 && b > 12 && b <= 31) md++;
    else if (b >= 1 && b <= 12 && a > 12 && a <= 31) dm++;
  }
  return md && !dm ? 'md' : dm && !md ? 'dm' : null;
}

// The language the browser is set to, where there is a browser.
const browserLanguage = () => (typeof navigator === 'object' && navigator && typeof navigator.language === 'string' ? navigator.language : null);
// How a date in numbers is read where a language is spoken: the month first in the United States
// (and for English with no country given), the day first everywhere else. Null when no language is known.
function orderFor(language) {
  const parts = text(language).trim().split(/[-_]/);
  if (!/^[a-z]{2,3}$/i.test(parts[0])) return null;
  const region = parts.slice(1).find((part) => /^(?:[a-z]{2}|\d{3})$/i.test(part));
  return (region ? region.toUpperCase() === 'US' : parts[0].toLowerCase() === 'en') ? 'md' : 'dm';
}

// No sentence is read further than this. Text that runs on without an end (a table out of a PDF) is
// taken a stretch at a time, so a very long line costs no more than its length.
const LONGEST = 2000;
function stretches(s) {
  const out = [];
  let from = 0;
  while (s.length - from > LONGEST) {
    const space = s.lastIndexOf(' ', from + LONGEST);
    const to = space > from + LONGEST / 2 ? space : from + LONGEST;
    out.push(s.slice(from, to));
    from = s[to] === ' ' ? to + 1 : to;
  }
  if (from < s.length) out.push(s.slice(from));
  return out;
}

// The hours a sentence gives: [{ index, end, h, min, last }], `last` for the end of a stretch of time
// ("9:00-10:30 am"). `taken(from, to)` says whether a date stands there: in "December 4 - 5 pm" the 4
// is the day, not the hour something starts.
function timesIn(sentence, taken) {
  const out = [];
  const add = (index, end, h, min, last = null) => {
    if (h < 24 && min < 60 && !out.some((t) => index < t.end && end > t.index)) out.push({ index, end, h, min, last });
  };
  const half = (h, letter) => (h % 12) + (/^p/i.test(letter) ? 12 : 0);
  for (const m of sentence.matchAll(TIME_SPAN)) {
    if (taken(m.index, m.index + m[1].length)) continue;
    const [first, last] = [Number(m[1]), Number(m[4])];
    // "11-1 pm" starts in the morning.
    const letter = m[3] || (first % 12 > last % 12 ? 'a' : m[6]);
    if (first <= 12 && last <= 12) add(m.index, m.index + m[0].length, half(first, letter), Number(m[2] || 0), { h: half(last, m[6]), min: Number(m[5] || 0) });
  }
  for (const m of sentence.matchAll(TIME)) {
    if (m[4]) add(m.index, m.index + m[0].length, m[4].toLowerCase() === 'noon' ? 12 : 23, m[4].toLowerCase() === 'noon' ? 0 : 59);
    else if (!taken(m.index, m.index + m[1].length)) add(m.index, m.index + m[0].length, half(Number(m[1]), m[3]), Number(m[2] || 0));
  }
  for (const m of sentence.matchAll(TIME_24)) {
    const h = Number(m[1]);
    // "5:00" and "11:59" could be either half of the day, unless what follows says which clock it is ("10:00-13:00").
    if (h < 13 && !(h > 0 && m[1].length === 2 && m[1][0] === '0') && !(Number(m[3]) >= 13)) continue;
    // Beside a date, or after a word that leads to an hour: the 23:14 of a psalm is neither.
    if (!/(?:\b(?:at|by|before|until|till|from)|[@,–-])\s*$/i.test(sentence.slice(Math.max(0, m.index - 8), m.index)) && !taken(m.index - 2, m.index)) continue;
    add(m.index, m.index + m[0].length, h, Number(m[2]));
  }
  return out;
}

// The dates one sentence gives, in the order they stand. `posted` (ms) is when it was written, for
// "Thursday" and "tomorrow";
// `term` is { from, to } (ms), the stretch of the class, for a date written without its year, and
// for telling "12/4" in a fall class (December 4) from April 12;
// `order` is how its source writes dates in numbers ('md' or 'dm', see slashOrder), where that is known.
// `language` is the reader's own (as a browser names it: "en-US"), by default the browser's: the last
// thing to go by for "11/12". With none known, a date that nothing tells apart comes back as both
// readings, each marked shaky and `either`. So does "Monday" written on a Monday.
function datesIn(whole, { posted = null, term = null, now = Date.now(), order = null, language = browserLanguage() } = {}) {
  const sentence = text(whole).slice(0, LONGEST);
  // First where the dates stand, and which days they can be: [{ from, to, days: [[y, m, d]], ... }].
  // What one pattern has taken is not read again by the next.
  const spots = [];
  const overlaps = (from, to) => spots.some((s) => from < s.to && to > s.from);
  const real = (y, m, d) => { const day = new Date(y, m, d); return day.getMonth() === m && day.getDate() === d; };
  const weekdayOf = (name) => (name ? WEEKDAYS.indexOf(name.slice(0, 3).toLowerCase()) : null);
  // Without a year: the one that puts the date inside the class, or right after the text was written.
  // Before the class began counts three times as far: "AP Exam: May 20" is not last May.
  const yearFor = (m, d, weekday) => {
    const anchor = posted != null ? posted : term ? (term.from + term.to) / 2 : now;
    const base = new Date(anchor).getFullYear();
    let best = null;
    for (const y of [base - 1, base, base + 1]) {
      const at = new Date(y, m, d, 12).getTime();
      let cost = posted != null ? (at >= posted - 21 * DAY ? at - posted : (posted - at) * 4) : Math.abs(at - anchor) * (term && at < term.from ? 3 : 1);
      if (term && posted == null && (at < term.from - 45 * DAY || at > term.to + 45 * DAY)) cost += 400 * DAY;
      if (weekday != null && new Date(y, m, d).getDay() !== weekday) cost += 200 * DAY;
      if (!best || cost < best.cost) best = { y, cost };
    }
    return best.y;
  };
  // A weekday written behind the date belongs to it: "December 4 (Friday)", "12/2 Wed", but not the one that starts the next date.
  const behind = (to) => {
    const m = AFTER_DAY.exec(sentence.slice(to, to + 40));
    return m ? { weekday: weekdayOf(m[2]), to: to + m[0].length, loose: m[1].includes(',') && !m[1].includes('(') } : null;
  };
  const ahead = (from) => {
    const m = WEEKDAY_BEFORE.exec(sentence.slice(Math.max(0, from - 20), from).toLowerCase());
    return m ? { weekday: weekdayOf(m[1]), from: from - m[0].length } : { weekday: null, from };
  };
  // One date written out. `weekday` is the one written before it, if any.
  const written = (from, to, year, month, dayOf, weekday, first = null) => {
    if (dayOf < 1 || dayOf > 31) return;
    if (!year && /^,?\s+1[5-9]\d\d\b(?!\s*(?:words?|hrs?|hours?|characters?|points?|pts)\b)/i.test(sentence.slice(to, to + 24))) return; // "born before December 1, 1950"
    const after = weekday == null ? behind(to) : null;
    const said = weekday != null ? weekday : after ? after.weekday : null;
    const y = year || yearFor(month, dayOf, said);
    if (!real(y, month, dayOf)) return;
    const fits = said == null || new Date(y, month, dayOf).getDay() === said;
    const takes = after && (fits || !after.loose);
    const span = first && first < dayOf && real(y, month, first) ? { first: new Date(y, month, first), last: new Date(y, month, dayOf) } : null;
    spots.push({ from, to: takes ? after.to : to, raw: sentence.slice(from, takes ? after.to : to), days: [[y, month, span ? first : dayOf]], shaky: !fits && (weekday != null || Boolean(takes)), ...(span ? { span } : {}) });
  };
  for (const m of sentence.matchAll(DATE_E)) {
    const { weekday, from } = ahead(m.index);
    written(from, m.index + m[0].length, Number(m[1]), Number(m[3]) - 1, Number(m[4]), weekday);
  }
  // Month first and day first, side by side: "Homework 4 December 11" is December 11 and "due 4 December 11 pm" is
  // December 4. The number before belongs to what stands before it, unless a word there leads to a date.
  const monthFirst = [];
  for (const m of sentence.matchAll(DATE_A)) {
    // "May" is also a verb: only a date when a day number that reads as one comes right after it.
    if (Number(m[3]) >= 1 && Number(m[3]) <= 31 && !TUESDAY.test(sentence.slice(m.index, m.index + 24))) monthFirst.push({ m, month: MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()), at: m.index + m[0].toLowerCase().search(MONTH_AT) });
  }
  let k = 0;
  for (const m of sentence.matchAll(DATE_D)) {
    const from = m.index;
    const to = from + m[0].length;
    const month = MONTHS.indexOf(m[6].slice(0, 3).toLowerCase());
    const at = from + m[0].toLowerCase().search(MONTH_AT);
    const before = sentence.slice(Math.max(0, from - 24), from);
    while (k < monthFirst.length && monthFirst[k].at < at) k++;
    const rival = k < monthFirst.length && monthFirst[k].at === at;
    const sure = Boolean(m[1] || m[4] || m[5]);
    if (!sure && (COUNTS.test(before) || MONTH_BEFORE.test(before) || (rival && !DAY_LEAD.test(before)))) continue;
    if (month === 4 && !sure && !m[7] && !(/^\d{1,2}(?:\s?[-–—]\s?\d{1,2})?\s+M/.test(m[0]) && DAY_LEAD.test(before))) continue; // "Essay 2 may be late"
    written(from, to, m[7] ? Number(m[7]) : null, month, Number(m[3]), weekdayOf(m[1]), m[2] ? Number(m[2]) : null);
  }
  for (const { m, month } of monthFirst) {
    if (!overlaps(m.index, m.index + m[0].length)) written(m.index, m.index + m[0].length, m[4] ? Number(m[4]) : null, month, Number(m[3]), weekdayOf(m[1]));
  }
  // In numbers. The spots taken so far are walked once, so a long line costs no more than its length.
  const clear = (spans) => {
    spans.sort((a, b) => a.from - b.from);
    let n = 0;
    return (from, to) => {
      while (n < spans.length && spans[n].to <= from) n++;
      return n === spans.length || spans[n].from >= to;
    };
  };
  const notWritten = clear([...spots]);
  for (const m of sentence.matchAll(DATE_B)) {
    if (!notWritten(m.index, m.index + m[0].length) || (m[1] && fractionLike(sentence, m))) continue;
    const [a, b, year] = numbersOf(m);
    const { weekday: named, from } = ahead(m.index);
    const after = named == null ? behind(m.index + m[0].length) : null;
    const weekday = named != null ? named : after && !after.loose ? after.weekday : null;
    const to = m.index + m[0].length;
    const read = (month, dayOf) => {
      if (month < 0 || month > 11 || dayOf < 1 || dayOf > 31) return null;
      const y = year ? (year.length === 2 ? 2000 + Number(year) : Number(year)) : yearFor(month, dayOf, weekday);
      return real(y, month, dayOf) ? { day: [y, month, dayOf], at: new Date(y, month, dayOf, 12).getTime() } : null;
    };
    const month1 = read(a - 1, b);
    const day1 = a === b ? null : read(b - 1, a);
    if (!month1 && !day1) continue;
    const spot = (days, open) => spots.push({ from, to: after && !after.loose ? after.to : to, raw: m[0], days, shaky: open, ...(open ? { either: true } : {}) });
    if (!month1 || !day1) { spot([(month1 || day1).day], false); continue; }
    // Both readings are dates. A weekday written with it decides ("Friday 12/4"), then what the
    // source shows elsewhere; failing that, when it was written: a deadline falls soon after, not
    // months away or weeks before. Then the term: a deadline lies among the class's own dates. Last,
    // how the reader's own language writes dates. With no language known it stays open.
    const fits = (d) => weekday != null && new Date(d.at).getDay() === weekday;
    let pick = fits(month1) !== fits(day1) ? (fits(month1) ? 'md' : 'dm') : order;
    if (!pick && posted != null) {
      const soon = (d) => d.at - posted >= -3 * DAY && d.at - posted <= 60 * DAY;
      const far = (d) => d.at - posted < -21 * DAY || d.at - posted > 120 * DAY;
      pick = soon(month1) && far(day1) ? 'md' : soon(day1) && far(month1) ? 'dm' : null;
    }
    if (!pick && term) {
      // Inside: among the dates Canvas has for the class, with two weeks more for finals. The last of
      // those dates may be weeks before the class really ends, so a reading only counts as outside
      // when it is well past a term of four months from its first date.
      const inside = (d) => d.at >= term.from && d.at <= term.to + 14 * DAY;
      const outside = (d) => d.at < term.from - 21 * DAY || d.at > Math.max(term.to, term.from + 120 * DAY) + 45 * DAY;
      pick = inside(month1) && outside(day1) ? 'md' : inside(day1) && outside(month1) ? 'dm' : null;
    }
    if (!pick) pick = orderFor(language);
    if (pick) spot([(pick === 'dm' ? day1 : month1).day], false);
    else spot([month1.day, day1.day], true);
  }
  if (posted != null) {
    const free = clear([...spots]);
    const base = new Date(posted);
    for (const m of sentence.matchAll(DATE_C)) {
      const to = m.index + m[0].length;
      if (!free(m.index, to) || (m[1] && /next|last/i.test(m[1]))) continue;
      // "sat" and "wed" are words of their own.
      if (/^(?:sat|sun|wed)$/.test(m[0]) && !/\b(?:on|by|due|until|before)\s+$/i.test(sentence.slice(Math.max(0, m.index - 8), m.index))) continue;
      if (m[2] && (OTHER_WEEK.test(sentence.slice(Math.max(0, m.index - 24), m.index)) || OTHER_WEEK_AFTER.test(sentence.slice(to, to + 24)))) continue;
      // "This Friday (12/4)": one day said twice. The written one counts, and the weekday has to fit it.
      const same = spots.find((s) => s.from >= to && /^\s*[,(]\s*$/.test(sentence.slice(to, s.from)) && !s.relative);
      if (same) {
        same.from = m.index;
        if (m[2] && !same.days.some(([y, mo, d]) => new Date(y, mo, d).getDay() === weekdayOf(m[2]))) same.shaky = true;
        continue;
      }
      const add = m[3] ? (/tomorrow/i.test(m[3]) ? 1 : 0) : (weekdayOf(m[2]) - base.getDay() + 7) % 7;
      const on = (n) => { const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + n); return [d.getFullYear(), d.getMonth(), d.getDate()]; };
      // The weekday it was written on: that same day, or a week later. Nothing here tells.
      const open = Boolean(m[2]) && add === 0;
      spots.push({ from: m.index, to, raw: m[0], days: open ? [on(0), on(7)] : [on(add)], shaky: open, ...(open ? { either: true } : {}), relative: true });
    }
  }
  spots.sort((a, b) => a.from - b.from);
  // Each hour goes to the date nearest to it, so of two dates only the one it stands beside takes it.
  for (const t of timesIn(sentence, overlaps)) {
    let near = null;
    for (const s of spots) {
      const gap = t.index >= s.to ? t.index - s.to : s.from - t.end;
      if (gap < 0 || gap > 40 || (near && gap >= near.gap)) continue;
      const mid = t.index >= s.to ? sentence.slice(s.to, t.index) : sentence.slice(t.end, s.from);
      if (/;/.test(mid) || (t.index < s.from && /[^\s,(–-][^,]*,|\b(?:and|but|is|are|due)\b/i.test(mid))) continue;
      near = { s, gap };
    }
    if (near && (!near.s.time || near.gap < near.s.gap)) Object.assign(near.s, { time: t, gap: near.gap });
  }
  const found = [];
  for (const { from, to, raw, days, time, shaky, either, relative, span } of spots) {
    for (const [y, m, d] of days) {
      const at = time ? new Date(y, m, d, time.h, time.min) : new Date(y, m, d, 23, 59);
      found.push({ at, timed: Boolean(time), raw, index: from, end: to, shaky, ...(either ? { either } : {}), ...(relative ? { relative } : {}), ...(span ? { span } : {}),
        ...(time && time.last ? { last: new Date(y, m, d, time.last.h, time.last.min) } : {}) });
    }
  }
  return found;
}

// The full stop of "Fri. Dec. 4" and "Dr. Lee" ends no sentence.
const sentencesOf = (s) => text(s).split(/(?<=[.!?])(?<!\b(?:Mon|Tues?|Wed|Thu(?:rs?)?|Fri|Sat|Sun|Dr|Prof|Mrs?|Ms)\.)\s+(?=[A-Z(“"])|\n+/).map((x) => x.trim()).filter(Boolean).flatMap(stretches);

// ----- reading a sentence -----
//
// "Homework 5 is due December 4 and Homework 6 is due December 11" gives two assignments a day each,
// and "the study guide for Exam 3 will be posted by Wednesday" gives the exam none. So a sentence is
// read in four steps:
//   1. what it speaks of: the assignment asked about ("mine"), another one ("other"), or something
//      around the work, its study guide, its prompt, its grades ("side");
//   2. the dates in it, and beside which of these each one stands (pairUp);
//   3. what each day is for: due, moved to, no longer true, handed out, late work (dayRole);
//   4. how firmly it is said of this assignment (`tier`, `weight`), for when two places disagree.

// Things around a piece of work that have days of their own.
const SIDE_THINGS = '(?:study\\s?guides?|(?:peer |exam |test |course |class )?reviews?(?:[ -](?:sessions?|sheets?|guides?|packets?|questions?|problems|materials?|class|day|games?|slides|notes))?|' +
  'peer (?:responses?|edits?|editing|feedback|evaluations?|assessments?|comments?)|(?:help|prep|info|information|study|practice|tutoring|q ?& ?a) sessions?|prompts?|instructions?|guidelines?|rubrics?|templates?|handouts?|slides?|notes?|materials?|' +
  'topics?|grades?|grading|scores?|results?|marks|feedback|comments|solutions?|answer keys?|corrections?|regrades?|regrade requests?|make-?\\s?ups?(?: (?:exam|test|quiz)(?:zes)?)?|retakes?|resubmissions?|revisions?|rewrites?|' +
  '(?:rough |first |second |working )?drafts?|outlines?|proposals?|abstracts?|thesis statements?|(?:annotated )?bibliograph(?:y|ies)|workshops?|practice(?: (?:exams?|tests?|quiz(?:zes)?|problems?|questions?|sets?))?|mock exams?|' +
  'samples?|sign-?\\s?ups?(?: sheets?)?|(?:time )?slots?|conflicts?|questions?(?= (?:about|on|for|regarding|by|before|to me)\\b)|office hours|tutoring|extension requests?|accommodations?(?: requests?)?|excuses?|prep|overview|introduction|intro|' +
  'pre-?\\s?labs?|cover sheets?|q ?& ?a|work\\s?(?:day|time)s?|check-?ins?|conferences?|surveys?|polls?|preview|schedules?|groups?|teams?|partners?|milestones?|checkpoints?|prototypes?)';
const SIDE_ACTS = '(?:let me know|(?:tell|text|call|message|ask) (?:me|us)|contact (?:me|us)|reach out|(?:come )?see me|stop by|sign(?:ing)?[- ]?up|regist(?:er|ration)|rsvp|withdraw(?:al)?|(?:add\\/?)?drop (?:deadline|period|date|(?:the|this|a) (?:class|course))|vote|requests?|volunteer|' +
  '(?:meet|talk|speak|chat)(?:ing)? (?:with|to)|(?<!\\b(?:by|via|through|over|from|in|the|an|my) )e-?mail(?:s| me| us)?(?! (?:me |us )?(?:your|the|a|an|it|them|this)\\b))';
const SIDE = new RegExp(`\\b(?:${SIDE_THINGS}|${SIDE_ACTS})\\b`, 'g');
// The words of these that say what the thing is: with one of them in its own name, "Peer Review 2" is the work itself.
const PLAIN = new Set('session sessions sheet sheets guide guides packet questions question problems class day days time exam test course quiz lab key keys set sets request requests me us the this a of by come see up study first second'.split(' '));
// "Exam 3 review session", "Essay 2's prompt": the thing comes right after the name.
const SIDE_AFTER = new RegExp(`^(?:['’]s)?\\s*(?:\\([^)]{0,60}\\)\\s*)?(?:(?:optional|online|virtual|group|in-class|early|full|final (?=grade|score|review|exam))\\s*)*(${SIDE_THINGS}|extra[ -]credit|bonus)(?![a-z0-9])`);
// "The study guide for Exam 3", "a conflict with Exam 3", "review Exam 3", "register for Exam 3".
const SIDE_BEFORE = [
  new RegExp(`(?<!final )\\b(${SIDE_THINGS}|extra[ -]credit|bonus|data|info(?:rmation)?|details|material)(?:\\s+(?!(?:and|is|are|will|due|or)\\b)[\\w'’-]+){0,3}?\\s+(?:for|of|on|about|from|to|in|into|regarding|with|before|after|covering)\\s+(?:(?:the|your|our|my|an?|this|their|each|both)\\s+)?(?:[\\w'’-]+\\s+){0,2}$`),
  new RegExp(`\\b(${SIDE_ACTS})\\b[^.;,]{0,60}\\b(?:for|to|about|with|on|of|from|before|take)\\s+(?:(?:the|your|our|my|an?|this)\\s+)?(?:[\\w'’-]+\\s+){0,2}$`),
  /\b(graded|grading|help(?:ing)?(?:\s+you)?\s+(?:with|on))\s+(?:the\s+|your\s+)?$/,
  // "Your seat for Exam 3": what is for the work is not the work, but for the words of STILL_IT.
  /\b(?:the|your|our|my|an?|all|any)\s+(?:[\w'’-]+\s+){0,2}?([\w'’-]+)\s+for\s+(?:(?:the|your|our|this)\s+)?$/,
  // "Index cards for Exam 3 are due Friday."
  /(?:^|[.;:]\s*)(?:[\w'’-]+\s+){0,2}([\w'’-]{3,}s)\s+for\s+(?:(?:the|your|our|this)\s+)?$/,
  /\b((?:review|prep|prepare|study|practice|cram|reviewing|preparing|studying|practicing|workshop|outline|draft|(?:help|review|study|prep) sessions?|office hours|peer review)(?:\s+for)?|(?<!\b(?:i|we)(?:['’]ll|\s+(?:will|must|can|have to|need to))?\s)(?:schedule|book|reserve))\s*[:–—-]?\s*(?:the\s+|your\s+)?$/,
];
// "Your seat for" and "index cards for" take any noun: one from the assignment's own name proves nothing there ("your book for the book review").
const ANY_NOUN = new Set(SIDE_BEFORE.slice(3, 5));
// "Exam 3 rooms are posted", "Book Review books must be returned": a thing of its own, unless it is what is handed in.
const THINGS_AFTER = /^\s+(?!(?:always|this|has|was|is|does|as|us|students|submissions|answers|problems|questions|exercises|write-?ups|reports|uploads|papers|essays|responses|replies|posts|entries|files|deadlines|presentations|projects|parts|sections|assignments|quizzes|exams|tests|labs)\b)([a-z][\w'’-]+s)\s+(?:are|were|must|will|should|have|need|can)\b/;
// "The deadline for Exam 3", "the link for Essay 2": these are the work's own.
const STILL_IT = /^(?:reminders?|thanks|deadlines?|due|dates?|days?|times?|submissions?|drop\s?box|box|portal|link|window|folder|version|copy|drafts?|files?|assignments?|answers?|work|writing|project|report|essay|paper|extension|quiz|exam|test|homework|responses?|room|credit)$/;
// "Before Exam 3", "after Exam 2": the name only says when.
const IN_PASSING = /\b(?:before|after|until|since|during|between|than|following|prior to|unlike|by|as)\s+(?:(?:the|your|our|this)\s+)?$/;
// "Homework 5 for Lab 3": between a name and what it is about.
const ABOUT_IT = /^\s*(?:for|on|of|in|about|from|covering)\s+(?:the\s+|your\s+)?$/;
// "With your notes", "following the rubric", "the final draft": used for the work, or the work itself.
const USED_FOR_IT = /\b(?:(?:with|including|using|follows?|following|per|based on|attached)\s+(?:(?:the|your|a|an|all|this)\s+)*|final\s+)$/;
// "Follow the rubric and submit it by Friday": the sentence goes back to the work.
const GOES_BACK = /(?:,|\band\b|\bthen\b)\s+(?:is|are|it|its|then|must|will|should|due|submit|turn|hand|upload|complete|finish)\b/;
// "By Friday, send me your questions": a day that leads to what is asked for by then.
const ASKS_FOR = /^[\s,]*(?:please\s+)?(?:send|email|submit|post|bring|choose|pick|turn in|hand in|upload|have)\b[^.;]{0,24}$/i;
// "Essay 2: outline": what a row lists of the work.
const SIDE_LABEL = new RegExp(`^\\s*[:–—-]\\s*${SIDE_THINGS}\\b`);
// Between the two ends of a stretch of time.
const STRETCH = /^\s*(?:-|–|—|to|through|thru|until|till|and)\s*(?:on\s+)?(?:(?:the\s+following|next|this|the)\s+(?:\w+day,?\s*)?)?$/i;
// Work that is only begun by a day: "start Essay 2 by December 4".
const BEGUN = /\b(?:(?:start|begin)(?:ning|ing)?(?:\s+(?:work(?:ing)?\s+on|writing|reading|planning|drafting|thinking\s+about))?|work(?:ing)?\s+on|think(?:ing)?\s+about)\s+(?:the\s+|your\s+)?$/;
// What is done with a piece of work on a day that is not its deadline, before its name and after it ("Assign Essay 2", "Essay 2 assigned").
const HANDS_OUT = /\b(?:assign|hand out|hand back|start|begin|introduce|discuss|work on|return|go over|open|post|release|brainstorm|preview|catch up on|talk about|look at|continue|get|explain)(?:s|ing)?\s*(?:the\s+|your\s+)?[:–—-]?\s*$/;
const HANDED_OUT = /^\s*[,:(–—-]?\s*(?:(?:is|are|was|were|will be|gets?|has been|to be)\s+)?(?:assigned|handed out|given out|passed out|posted|released|available|introduced|returned|handed back|graded|opens?|opened|open|begins?|starts?|discussion|discussed|assignment posted|out)\b/;
const CANCELLED = /\b(?:cancell?ed|called off|postponed|scrapped|no longer (?:required|happening|taking place|being held|due))\b/;
// Between a name and "cancelled": then it is something else that is cancelled.
const OTHER_SUBJECT = /\b(?:though|although|because|since|but|and|if|so|when|while|as|class(?:es)?|lecture|session|meeting|review|hours)\b|;/;
const NOT_CANCELLED = /(?:\bnot|n['’]t|\bnever)\s+(?:been\s+|be\s+|being\s+)?(?:cancell?ed|called off|postponed|scrapped)\b/;

// Another numbered piece of work, listed in Canvas or not: "Exam 2", "HW 7".
const NUMBERED_WORK = /\b(?:home\s?work|hwk?|quiz(?:zes)?|exam|test|midterm|lab|essay|paper|project|assignment|problem set|pset|discussion|reading|journal|report|worksheet)s?\s*(?:#|no\.?\s*)?\d{1,3}[a-z]?\b/g;
// And one without a number: "the midterm", "your final paper".
const NAMED_WORK = /(?:\b(?:the|your|our|this)\s+(?:(?:take-home|final|term|research)\s+)?|(?<=(?:^|[.,;)\d])\s*(?:and\s+)?)(?=\w+(?:\s*:|\s+(?:is\s+)?due\b)))(exam|midterm|final|quiz|test|homework|problem set|lab|reading|paper|essay|report|project|presentation|discussion|assignment)\b(?!\s*(?:#|no\.?\s*)?\d)/g;
// The finished work after its earlier stages: "outline due Dec 2, final version due Dec 11".
const FINISHED = /\bfinal\s+(?:version|copy|draft|submission|paper|essay|report|project|product)\b|(?<=[,;:]\s*|\band\s+(?:the\s+)?)final(?=\s+(?:is\s+)?(?:due|by)\b)/g;
// Work that takes place on its day, where other work is handed in on it.
const TAKES_PLACE = /\b(?:exams?|midterms?|tests?|quiz(?:zes)?|presentations?|recital|performance)\b|^finals?$/;

const STAFF_VERB = '(?:posted|uploaded|published|released|graded|marked|scored|returned|handed (?:back|out)|given (?:back|out)|passed (?:back|out)|distributed|announced|sent|e-?mailed|shared|updated|finalized|discussed|covered|reviewed|introduced|assigned|opened|unlocked|available|ready(?!\\s+for\\b)|live|open|up|out|back)';
// "Essay 4 will be posted by Friday", "I will have it graded by Friday": the teacher's day, not the student's.
const STAFF_DOES = new RegExp(`(?:\\b(?:will|going to|is|are|was|were|has|have|had|been|be|get|we|i|hope to|plan to)\\b|['’](?:ll|re|m|ve))[^.;]{0,50}?\\b${STAFF_VERB}(?:\\s+(?!(?:until|till|through|due)\\b)[^\\s.;]+){0,3}$`);
const STUDENT_MUST = new RegExp(`\\b(?:must|should|needs?\\s+to|has\\s+to|have\\s+to|had\\s+to|can|may)\\s+be\\s+(?:\\w+\\s+){0,2}${STAFF_VERB}(?:\\s+\\S+){0,4}$`);
const WRITER_DOES = /\b(?:i|we)(?:['’](?:ll|m|re)|\s+(?:will|am|are|(?:plan|hope|expect|aim|intend|want|need)\s+to))\b(?!\s+(?:(?:also|now|still|be|to|going|only|not)\s+)*(?:accept|collect|tak|need|expect|extend|mov|push|postpon|reschedul|giv|allow|clos|lock|hav|hold|do\b|writ|stop))/;

const COVERS = /\b(?:cover(?:s|ed|ing)?|material|lectures?|content|pick(?:ed)?\s+(?:\w+\s+){0,3}up)\b/g;
const OLD_DAY = /(?:(?:\bnot|n['’]t|\bno longer|\bnever)(?:\s+(?:be|being|held|happening|taking place|scheduled|going to be|collected|accepted|turned in|handed in))*(?:\s+(?:due|by|for))*|\b(?:instead of|rather than|in place of|as opposed to)(?:\s+(?:due|by))*|\b(?:originally|previously|formerly|initially|earlier|used to be|the old (?:due date|deadline|date)(?:\s+(?:of|for|is|was))?)(?:\s+(?:due|by|set|scheduled|planned|for|was|is|were|announced|as))*)$/;
// "Quiz 3 does not open until Friday."
const SHUT_UNTIL = /(?:\bnot|n['’]t)\s+(?:be\s+|yet\s+)*(?:open|available|posted|released|assigned|published|unlock(?:ed)?|handed out|given out)\s+(?:until|till|before)$/;
// What another place says is told to be put right as often as to be followed ("The syllabus says Homework 6 is due
// October 9. Please ignore that."), and that place is read for itself.
const SAYS_ELSEWHERE = /(?<!\bas\s+(?:\w+\s+)?)\b(?:syllabus|schedule|calendar|canvas)\s+(?:\w+\s+)?(?:says?|said|shows?|showed|lists?|listed)\b[^:;]*$/;
const YOU_HAVE = /(?<!\bnow\s)\byou(?:['’]ll|\s+(?:all|will|still|each))*\s+have(?:\s+(?:an?|one|two|three|few|some|another|extra|more|additional|\d+|days?|weeks?|time))*,?\s+until$/;
const NOT_AFTER = /(?:\b(?:no|not|never|nothing|cannot)\b|n['’]t\b)[^.;]{0,60}\bafter$/;
const NOT_BEFORE = /(?:\b(?:not|never|cannot)\b|n['’]t\b)[^.;]{0,60}\bbefore$|\b(?:no|not) (?:earlier|sooner) than$/;
const MOVES = '(?:mov(?:ed?|es|ing)|chang(?:ed?|es|ing)|push(?:ed|es|ing)?|postpon(?:ed?|es|ing)|extend(?:ed|s|ing)?|extension|reschedul(?:ed?|es|ing)|delay(?:ed|s|ing)?|shift(?:ed|s|ing)?|bump(?:ed|s|ing)?|slid(?= (?:back|to)\\b)|brought|set back)';
const NEW_DAY = new RegExp(`\\b${MOVES}\\b[^.;]{0,60}?\\b(?:to|until|till|for|through)(?:\\s+(?:be|due|by|now))*$|\\bnow(?:\\s+(?:is|are|be|due|by|until|set|scheduled|for|will|have))*$|\\bnew\\s+(?:\\w+\\s+)?(?:due date|deadline|date|day)\\b[^.;]{0,50}$`);
const BUT_NOW = /\bbut\s+(?:it|that|this)(?:['’]s|\s+(?:is|will|has))\b(?![^;]*\b(?:until|till|through|late|accept(?:ed)?|open)\b)[^;]*$/;
const LATE_DAY = /\b(?:late|penalty|penalties)\b(?:\s+[^\s.;]+){0,6}$/;
const STARTS_ON = /\b(?:after|since|starting|beginning|as of|from|following|effective|between)$/;
const OPEN_CUE = /\b(?:posted|opens?|opening|opened|available|released|assigned|handed out|given out|passed out|distributed|introduced|unlocks?|unlocked|go(?:es)? (?:out|live|up)|published|uploaded|discussed|covered|returned|graded)$/;
const BEGINS = /\b(?:starts?|started|starting|begins?|began|beginning)$/;
const WEEK_OF = /\bweek\s+(?:of|beginning|starting|commencing)$/;
// "due to the weather" gives a reason, and "by visiting the museum" a way.
const DUE = /\b(?:due(?!\s+to\b)|deadline)\b/g;
const HAND_IN = /\b(?:submit|(?<=\bbe\s+)submitted|turn(?:ing)?\b[^.;,]{0,40}?\bin|(?<=\bbe\s+)turned\b[^.;,]{0,40}?\bin|hand(?:ing)?\b[^.;,]{0,40}?\bin|(?<=\bbe\s+)handed\b[^.;,]{0,40}?\bin|upload|closes?|closing|locks|ends|expires?|last (?:day|chance|opportunity)|collect(?:ed|ing)?|accept(?:ed|ing)?)\b/g;
const UNTIL = /\b(?:by(?!\s+\w+ing\b)|before|until|till|no later than|(?<=\b(?:open|available|accepted|runs?|accept)\b[^.;]{0,20})(?:through|thru))\b/g;
const CUE_BEHIND = /\b(?:due(?!\s+to\b)|deadline|closes?|last (?:day|chance|opportunity)|no later than)\b/;

const ERRAND = /(?:^|[.,;:]\s*|\b(?:please|and|to|must|should|also)\s+)(?:read|watch|study|bring|print|buy|review|book|reserve|schedule|install|download|register|sign|choose|pick|select|decide|form|join|visit|attend|observe|interview|meet|contact|reply|order|purchase|rent|borrow|practice|prepare|confirm|check)\b/g;
// Doing the work itself, by a day.
const DOES_IT = /\b(?:complet(?:e|ed)|finish(?:ed)?|done|do|take|write|answer|post|send|record|work)\b/i;
const WORK_VERB = /(?:\band|\bthen|,)\s+(?:write|submit|turn|hand|upload|post|complete|finish|answer|send|respond|record|make|create|solve)\b/;

const lastOf = (re, s) => { let end = -1; for (const m of s.matchAll(re)) end = m.index + m[0].length; return end; };
// What leads up to a date, without the hours and the small words between: "is due by 5 pm on the" -> "is due by".
const leadOf = (s) => s.toLowerCase().replace(TIME, ' ').replace(/\b\d{1,2}:\d{2}\b/g, ' ').replace(/\b(?:the\s+)?(?:start|beginning|end|close)\s+of\s+(?:the\s+)?(?:class|day|lecture|business|section)\b/g, ' ')
  .replace(/\s+/g, ' ').replace(/(?:[\s,:(–—-]|\bthe following\b|\b(?:on|the|this|coming|upcoming|at|class|or|and|sharp|midnight|noon)\b)+$/, '');

// What a day is for, from the words that lead to it (`lead`) and the few right behind it (`tail`).
// Returns 'due', 'strong' for a due said outright, 'new' (moved to it), 'old' (no longer it), 'was',
// 'late' (late work until then), 'open' (handed out, or not due yet), 'staff' (the teacher's own day),
// 'week' (a whole week), or null where nothing says.
function dayRole(lead, tail, takesPlace) {
  const s = leadOf(lead);
  if (WEEK_OF.test(s)) return 'week';
  if (SAYS_ELSEWHERE.test(s) || SHUT_UNTIL.test(s)) return 'open';
  if (YOU_HAVE.test(s)) return 'strong';
  if (NOT_AFTER.test(s)) return /\blate\b/.test(s) ? 'late' : 'strong';
  if (NOT_BEFORE.test(s)) return 'open';
  if (OLD_DAY.test(s) || /\b(?:accidentally|mistakenly|incorrectly|wrongly)\b/.test(s)) return 'old';
  if (/\bdated(?: (?:on|by|before|no later than))?$/.test(s)) return 'open'; // "a signature dated no later than"
  // "Submit it by Wednesday for a bonus point" is not the deadline.
  if (/^[^.;]{0,30}\b(?:bonus|extra\s+(?:credit|points?))\b/.test(tail) && lastOf(DUE, s) < 0) return 'open';
  if (NEW_DAY.test(s) || BUT_NOW.test(s)) return 'new';
  if (LATE_DAY.test(s) && /\b(?:until|till|through|by|before)$/.test(s)) return 'late';
  if (/\b(?:was|were|had been)(?:\s+(?:due|by))*$/.test(s)) return 'was';
  if (BEGINS.test(s)) return takesPlace ? null : 'open';
  if (STARTS_ON.test(s) || OPEN_CUE.test(s)) return 'open';
  const due = lastOf(DUE, s);
  const handIn = lastOf(HAND_IN, s);
  const strong = Math.max(due, handIn);
  const staff = STAFF_DOES.exec(s);
  if (staff && !STUDENT_MUST.test(s) && !/\b(?:until|till|through)$/.test(s) && strong < staff.index + 1) return 'staff';
  const writer = WRITER_DOES.exec(s);
  if (writer && strong < writer.index) return 'staff';
  // "Exam 3 covers the lectures from November 9 to December 2."
  if (lastOf(COVERS, s) > strong && !/\b(?:take place|takes place|is held|be held)$/.test(s)) return 'open';
  const near = (end, room) => end >= 0 && s.length - end <= room;
  if (near(due, 60) || near(handIn, 30)) return 'strong';
  if (near(lastOf(UNTIL, s), 30)) return 'due';
  return CUE_BEHIND.test(tail.slice(0, 32)) ? 'strong' : null;
}

// A sentence that names no work is taken to go on about the assignment, but not where it is something
// else that closes or ends then: "The writing center closes Friday."
const SUBJECT = /(?:^|[:;,.]\s*|\b(?:and|but|so|because|since)\s+)(?:the|an?|our|my|his|her|their)\s+((?:[\w'’-]+\s+){1,4}?)(?:is|are|will|closes?|opens?|ends?|runs?|stays?|meets?)\b/g;
const WORK_WORD = /\b(?:assignment|submissions?|work|drop\s?box|link|window|folder|portal|deadline|dates?|day|form|quiz|exam|test|essay|paper|project|report|homework|lab|final|midterm|task|post|entry|recording|video|presentation|upload)\b/;
function elsewhere(lead, own) {
  const s = lead.toLowerCase();
  if (/\b(?:due(?!\s+to\b)|deadline)\b/.test(s)) return false;
  let subject = null;
  for (const m of s.matchAll(SUBJECT)) subject = m[1];
  return Boolean(subject) && !WORK_WORD.test(subject) && !wordsOf(subject).some((w) => own.has(w));
}

// Between a name and a day that stand together with nothing said in between: "Exam 3: Wednesday, Dec 9",
// "Exam 3 will be held on Dec 9", "Dec 9 – Exam 3".
const JOINED = /^(?:[\s,:()–—|-]|\b(?:is|are|will|should|be|it|takes?|taking|place|held|happens?|happening|stays?|remains?|scheduled|set|planned|for|on|still|also|now|this|the|at|in|class|person|online|meets?|falls|starts?|begins?|room|next|week|(?:sun|mon|tues|wednes|thurs|fri|satur)day)\b)*$/i;
// "Exam 3 will take place in our regular classroom on December 9": work that takes place may say where first.
const TAKES = /^\s*(?:is|are|will|takes?|happens|meets|falls)\b(?![^]*\b(?:than|because|since|if|when|after|before|which|that|based|graded|about)\b)[^;]{0,80}(?:\bon|,|\()\s*(?:the\s+|this\s+)?$/i;
// The words between a name and its day, without what says how much it is worth ("(5%)") or when in the class it is.
const plainGap = (s) => s.replace(/\([^()]*\)|\b\d+(?:\s?%|\s+(?:points?|pts?)\b)/g, ' ').replace(TIME, ' ').replace(/\b(?:the\s+)?(?:start|beginning|end)\s+of\s+(?:the\s+)?(?:class|day|lecture|period|section)\b/gi, ' ');
const HANDS_IN = /\b(?:submit|hand in|turn in|upload|complete|finish)\s+(?:your\s+|the\s+)?$/i;
const WE_HAVE = /^(?:[\s,:|–—-]|\b(?:we|you|will|have|has|take|hold|do|write|is|are|be|the|our|your|a|an|also|there|comes|brings|in|class)\b|['’]ll)*$/i;
const VERBS = /\b(?:is|are|was|were|will|we|you|i|have|has|please|if|when|because)\b/i;
const AND = /^(?:[\s,&+/]|\b(?:and|or|plus|as well as|along with|with|both|also|then|the|your|a|an|our)\b)*$/i;
const NEW_CLAUSE = /^[\s,]*(?:and|but|so|or|while|then|because|if|where)\b/i;
const VAGUE = /\b(?:(?:next|the\s+following|the\s+next|the\s+same(?!\s+(?:day|week|time)\s+as)|later\s+(?:this|that|in\s+the))\s+(?:week|month|class|day|(?:sun|mon|tues|wednes|thurs|fri|satur)day)|(?:the|a)\s+week\s+(?:after|later)|week\s+after\s+next|(?:a|one|two|three|four|five|\d+|the)\s+(?:days?|weeks?)\s+(?:before|after|later)|tb[ad]|to\s+be\s+(?:announced|determined))\b/gi;

// "Next Monday (December 7)": the brackets only say which day that is.
const DAY_SAID = new RegExp(`\\b(?:${WEEKDAY_RE}|today|tonight|tomorrow|(?:next|this|following|coming)\\s+\\w+)\\s*$`);
// What may stand before the day in a row of a schedule: "Week 14", "14.", nothing.
const ROW_START = /^\W*(?:(?:week|wk|day|class|session|lecture|unit|module)\s*)?#?\d{0,2}\W*$/i;
const ROW_NUMBER = /(?:\b(?:week|wk|class|session|lecture)\s*#?\d{1,2}[\s|:,.(–—-]*)?$/i;
const LED_BY_DAY = new RegExp(`^\\W*(?:(?:week|wk|class|session|lecture)\\s*)?#?(?:\\d{1,2}\\W+)?(?:${WEEKDAY_RE}\\b|${MONTH_RE}\\b|\\d{1,2}[/.-]\\d{1,2}|20\\d{2}-)`, 'i');

// Step 1: what a sentence speaks of. Returns the names in it, from left to right, and its dates.
//   names: [{ from, to, is: 'mine' | 'other' | 'side', side, aside, begun }]
//     side: something around that work ("the Exam 3 study guide"); aside: named only in passing ("before Exam 3")
//   spots: [{ from, to, days: [dates], vague }], vague for "the following week", a day that is not named
function thingsIn(low, dates, { mine, others, own, takesPlace }, assumed) {
  // "Peer Review 2 is due": where its own name says review, the review is the work itself.
  const mineToo = (words) => (words.match(/[a-z]+/g) || []).some((w) => !PLAIN.has(w) && (own.has(w) || own.has(w.replace(/s$/, '')) || own.has(`${w}s`)));
  const names = [];
  const add = (from, to, is, more = {}) => names.push({ from, to, is, ...more });
  const place = ({ from, to, is }, last) => {
    const before = low.slice(Math.max(last ? last.to : 0, from - 90), from);
    const after = low.slice(to, to + 90);
    const isSide = (words) => !(is === 'mine' && mineToo(words));
    if (IN_PASSING.test(before) && !/^\s*(?:is|are)\s+due\b/.test(after)) return add(from, to, is, { aside: true }); // "until Essay 2 is due (December 11)" gives its day
    const things = THINGS_AFTER.exec(after);
    const behind = things || SIDE_AFTER.exec(after);
    if (behind && (things || isSide(behind[1]))) return add(from, to + behind[0].length, is, { side: true });
    for (const re of SIDE_BEFORE) {
      const m = re.exec(before);
      if (m && (ANY_NOUN.has(re) || isSide(m[1])) && !STILL_IT.test(m[1])) return add(from - before.length + m.index, to, is, { side: true, led: true });
    }
    // "The study guides for Exam 2 and Exam 3": what is said of the first goes for the second.
    if (last && last.led && /\S/.test(before) && AND.test(before) && !/^\s*(?:are|were)\s+due\b/.test(after)) return add(from, to, is, { side: true, led: true });
    return add(from, to, is, { begun: BEGUN.test(before) });
  };
  const written = [];
  const note = (from, to, is) => { if (!written.some((w) => from < w.to && to > w.from)) written.push({ from, to, is }); };
  for (const [from, to] of mine) note(from, to, 'mine');
  for (const [from, to] of others) note(from, to, 'other');
  for (const m of low.matchAll(NUMBERED_WORK)) note(m.index, m.index + m[0].length, 'other');
  for (const w of written.sort((a, b) => a.from - b.from)) place(w, names[names.length - 1]);
  const named = names.some((n) => n.is === 'mine');

  const spots = [];
  for (const d of dates) {
    const last = spots[spots.length - 1];
    if (last && last.from === d.index) last.days.push(d);
    else spots.push({ from: d.index, to: d.end, days: [d] });
  }
  const nextDay = (from) => spots.find((d) => d.from >= from);
  // What stands in brackets without a day of its own only describes: "Essay 2 (3/4 of the essay grade)".
  const described = [...low.matchAll(/\([^()]*\)/g)].map((m) => [m.index, m.index + m[0].length]).filter(([from, to]) => !spots.some((d) => d.from > from && d.to < to));
  // The words of a pattern that belong to nothing found so far.
  const free = (re) => [...low.matchAll(re)].map((m) => ({ from: m.index, to: m.index + m[0].length, words: m[0], kind: m[1] }))
    .filter(({ from, to }) => !names.some((n) => from < n.to && to > n.from) && !spots.some((d) => from < d.to && to > d.from) && !described.some((b) => from >= b[0] && to <= b[1]));
  for (const { from, to } of free(VAGUE)) {
    // "The following Friday, December 11" names it after all.
    const next = nextDay(to);
    if (!(next && /^[\s,(]*$/.test(low.slice(to, next.from)))) spots.push({ from, to, days: [], vague: true });
  }
  spots.sort((a, b) => a.from - b.from);
  if (named || assumed) for (const { from, to } of free(FINISHED)) add(from, to, 'mine');
  for (const { from, to, words } of free(SIDE)) {
    if (mineToo(words) || USED_FOR_IT.test(low.slice(0, from))) continue;
    // "Follow the rubric and submit it by Friday": the day is not the rubric's.
    const next = nextDay(to);
    if (!(next && GOES_BACK.test(low.slice(to, next.from)))) add(from, to, 'side', { side: true });
  }
  // "Read chapter 1 by Friday" is something else to do, also "for Essay 2". "Read the article and write 300 words by Friday" is not.
  if (named ? names.some((n) => n.is === 'mine' && /\bfor\s+(?:the\s+)?$/.test(low.slice(0, n.from))) : assumed) {
    for (const { from, to, words } of free(ERRAND)) {
      const next = nextDay(from);
      if (!mineToo(words) && !(next && WORK_VERB.test(low.slice(to, next.from)))) add(from, to, 'side', { side: true });
    }
  }
  names.sort((a, b) => a.from - b.from);
  for (const { from, to, kind } of free(NAMED_WORK)) {
    // "The exam" is Final Exam; "the reading" is not Reading Quiz 13.
    if (own.has(kind) && !(kind === 'reading' && [...own].some((w) => !/^(?:\d+|readings?)$/.test(w)))) { if (named || assumed) add(from, to, 'mine'); continue; }
    // "Essay 2, the last paper, is due Dec 9" is one thing; "Essay 2 is due Dec 4 and the midterm is Dec 9" is two.
    const before = names.filter((n) => n.to <= from && !n.aside).pop();
    if (before ? spots.some((d) => d.from >= before.to && d.to <= from) : !assumed || takesPlace || !/^(?:paper|essay|report|project|presentation|assignment)$/.test(kind)) add(from, to, 'other');
  }
  names.sort((a, b) => a.from - b.from);
  // "Exam 3 (covers Homework 5)": the brackets tell about the exam.
  const within = (n, [from, to]) => n.from > from && n.to < to;
  if (names.some((n) => !n.aside && n.is !== 'side' && !described.some((b) => within(n, b)))) {
    for (const b of described) if (!/\bdue\b/.test(low.slice(...b))) for (const n of names) if (within(n, b)) n.aside = true;
  }
  // "Homework 5 for Lab 3": the second is what the first is about.
  for (let k = 1; k < names.length; k++) {
    if (!names[k - 1].aside && ABOUT_IT.test(low.slice(names[k - 1].to, names[k].from))) names[k].aside = true;
  }
  return { names, spots };
}

// The clauses of a sentence: what a semicolon parts, and what stands in brackets with a day of its own.
// Returns [{ from, to, s, bracket, has }]: `s` is the sentence with those brackets blanked, `has` tells
// whether a name or a date stands in the clause.
function clausesOf(sentence, names, spots) {
  const inBrackets = [];
  for (const m of sentence.matchAll(/\([^()]*\)/g)) {
    const [from, to] = [m.index, m.index + m[0].length];
    if (spots.some((d) => d.from > from && d.to < to) && names.some((n) => n.to <= from || n.from >= to) && !DAY_SAID.test(sentence.slice(0, from).toLowerCase())) inBrackets.push([from, to]);
  }
  const bracket = (x) => inBrackets.findIndex(([from, to]) => x.from > from && x.to < to);
  let outer = sentence;
  for (const [from, to] of inBrackets) outer = outer.slice(0, from) + ' '.repeat(to - from) + outer.slice(to);
  // In the row of a schedule the day at its start is that of all it lists: "Dec 4 Meiosis; Homework 5 due".
  const row = spots.length > 0 && ROW_START.test(sentence.slice(0, spots[0].from));
  const cuts = [...outer.matchAll(/;/g)].map((m) => m.index).filter((at, k, all) => !row || spots.some((d) => d.from > at && d.from < (all[k + 1] || Infinity)));
  const out = [...cuts, sentence.length].map((to, k) => {
    const from = k ? cuts[k - 1] + 1 : 0;
    return { from, to, s: outer, bracket: false, has: (x) => x.from >= from && x.to <= to && bracket(x) < 0 };
  });
  return [...out, ...inBrackets.map(([from, to], n) => ({ from: from + 1, to: to - 1, s: sentence, bracket: true, has: (x) => bracket(x) === n }))];
}

// Names that share what is said of them: "Homework 5 and Homework 6 are due", "Homework 5 and the outline are due".
// "Exam 2, the makeup is …" speaks of the makeup alone.
function groupsOf(names, spots, s) {
  const groups = [];
  const joined = (a, b) => {
    const between = s.slice(a.to, b.from);
    if (!AND.test(between) || spots.some((d) => d.from >= a.to && d.to <= b.from)) return false;
    const after = s.slice(b.to, b.to + 12);
    // "Friday we have Quiz 3, and Homework 5 is due Monday": one is due, so it is not a list of two.
    if (/^\s*(?:is|was|has)\b/i.test(after) && spots.some((d) => d.to <= a.from)) return false;
    return Boolean(a.side) === Boolean(b.side) || (/\band\b|&/i.test(between) && /^\s*(?:are|were)\b/i.test(after));
  };
  for (const n of names) {
    const last = groups[groups.length - 1];
    if (last && joined(last, n)) { last.names.push(n); last.to = n.to; last.side = last.side && n.side; last.begun = last.begun || n.begun; } else groups.push({ from: n.from, to: n.to, names: [n], side: Boolean(n.side), begun: Boolean(n.begun), days: [] });
  }
  return groups;
}

// Step 2: which name each date stands with. seq: the groups of names and the dates of one clause, in order.
// Teachers write both ways round, "Homework 5 is due Dec 4" and "Dec 4: Homework 5": a date goes back to
// the name before it, unless that one has its day already, or the clause starts with a date and each one leads.
function pairUp(seq, s) {
  const gap = (a, b) => s.slice(a.to, b.from);
  const leads = (k) => seq[k + 1] && seq[k + 1].names && !NEW_CLAUSE.test(gap(seq[k], seq[k + 1]));
  const turns = !seq[0].names && Boolean(seq[seq.length - 1].names) && seq.filter((x) => !x.names).length > 1 && seq.every((x, k) => x.names || leads(k));
  const owns = (g) => g.days.some((d) => !d.empty);
  let prev = null;
  seq.forEach((d, k) => {
    if (d.names) { prev = d; return; }
    // In such a row the words before a date belong to the row above it ("Dec 2 Homework 5 assigned Dec 4 Exam 2"),
    // but for a clause that starts anew ("…, and by Dec 4 submit Exam 2").
    if (turns && k) d.role = dayRole((/(?:[,;:]|\b(?:and|but|then|so)\b)([^,;:]*)$/i.exec(s.slice(seq[k - 1].to, d.from)) || ['', ''])[1], '', false);
    const next = leads(k) ? seq[k + 1] : null;
    const label = Boolean(next) && /^\s*(?::|[–—|]|-\s)/.test(s.slice(d.to, d.to + 3)) && !(prev && !owns(prev) && /[:–—|-]\s*$/.test(gap(prev, d)));
    const asks = Boolean(next) && next.side && ASKS_FOR.test(gap(d, next)); // "by Friday send me your questions"
    const nextHasOwn = Boolean(next) && seq[k + 2] && !seq[k + 2].names;
    const goesOn = next && (turns || label || asks || !prev || ((prev.assumed || owns(prev)) && !nextHasOwn));
    if (goesOn) next.days.push({ d, ahead: true, row: turns || label, empty: d.vague });
    // A day that is not (or no longer) the deadline leaves the name free for another: "opens Dec 4 and closes Dec 11".
    else if (prev) prev.days.push({ d, empty: d.vague || ['open', 'old', 'was', 'staff'].includes(d.role) });
  });
  // "Week 15 12/7 Exam 3 12/9": the week starts on the first, and the second is the day of the exam.
  for (const g of seq) {
    if (!g.names || turns || !g.days.some((x) => x.ahead)) continue;
    const after = g.days.filter((x) => !x.ahead);
    if (after.length && /^(?:[\s:|(–—-]|\b(?:is|are|due|on|by)\b)*$/i.test(plainGap(gap(g, after[0].d)))) g.days = after;
  }
  // A row of a schedule gives its day to everything on it: "Dec 4: Homework 5 due, Lab 1 due".
  seq.forEach((d, k) => {
    if (d.names || !seq[k + 1] || !seq[k + 1].names) return;
    const first = seq[k + 1].days.find((x) => x.d === d);
    if (!first) return;
    const row = first.row || ROW_START.test(s.slice(0, d.from));
    for (let n = k + 2; n < seq.length && seq[n].names; n++) if (!seq[n].days.length && row && (first.row || !VERBS.test(gap(d, seq[n])))) seq[n].days.push({ d, ahead: true, row: true });
  });
}

// Step 3, for the dates of one clause: what each is for as far as the words before it tell, and which of
// them make a stretch of time ("Dec 7 - Dec 9", "from Dec 4 to Dec 11").
//   bare: the sentence with each name replaced by "it": "Exam I will be held" is not the writer's "I will"
function rolesOf(seq, c, bare, low, takesPlace) {
  const dates = seq.filter((x) => !x.names);
  // The first name behind each date, found from the end.
  let name = null;
  for (let k = seq.length - 1; k >= 0; k--) if (seq[k].names) name = seq[k]; else seq[k].before = name;
  let from = c.from;
  let past = null;
  for (const [k, d] of dates.entries()) {
    if (d.vague) continue;
    d.lead = bare.slice(from, d.from);
    // The words behind a date are its own only if they do not lead on to the next one ("opens Dec 4 and closes Dec 11").
    const next = dates[k + 1];
    const tail = next && !d.before ? '' : low.slice(d.to, Math.min(next ? next.from : c.to, d.before ? d.before.from : c.to));
    d.role = dayRole(d.lead, tail, takesPlace);
    // "Quiz 3 will be open Friday from 8 am until 11:59 pm": the end of that is what counts.
    if (d.role === 'open' && d.days[0].last && /\b(?:open|available)$/.test(leadOf(d.lead))) { d.role = 'strong'; d.days = d.days.map((x) => ({ ...x, at: x.last })); }
    if (past) {
      const between = c.s.slice(past.to, d.from);
      const start = STRETCH.test(between) ? leadOf(past.lead) : '';
      if (STRETCH.test(between) && (!/and/i.test(between) || /\bbetween$/.test(start))) {
        if (past.role === 'open' || /\b(?:from|between)$/.test(start)) {
          // The second is the one that counts: the day it closes, or the day it moved to.
          const moved = NEW_DAY.test(`${start} to`);
          past.role = moved ? 'old' : 'open';
          d.role = moved ? 'new' : lastOf(COVERS, start) >= 0 ? 'open' : 'strong';
        } else { past.until = d; d.since = past; d.role = past.role; }
      } else if (!d.role && !['open', 'old'].includes(past.role) && !/\S/.test(leadOf(between).replace(/^[\s,(&/-]+$/, ''))) d.role = past.role; // "tomorrow, December 1"
    }
    past = d;
    from = d.to;
  }
}

// Do the words behind a name say that it is only handed out, or worked on, then? An exam that starts on a day is on that day.
const handedOut = (after, takesPlace) => { const out = HANDED_OUT.exec(after); return Boolean(out) && !(takesPlace && /\b(?:starts?|begins?)$/.test(out[0])); };

// Is a day that stands before the name the day of the work? Returns what it is for ('plain' where
// nothing is said but the day), or null: "Dec 2: Essay 2 workshop", "Dec 14-18: Exam 3".
//   mid: the words between the two   behind: those after the names, up to the next date   after: those after this name
function leadingRole({ d, row }, c, { mid, behind, after }, { takesPlace, label, table }) {
  if (d.role && d.role !== 'due' && d.role !== 'strong') return null;
  if (HANDS_OUT.test(mid.toLowerCase()) || (SIDE_LABEL.test(after) && !/\bdue\b/.test(after.slice(0, 30)))) return null;
  if (handedOut(after, takesPlace)) return null;
  // Somewhere in that week, unless it is only a few days.
  const few = d.until && d.until.days[0].at - d.days[0].at < 4 * DAY;
  if (d.since || ((d.until || d.days[0].span || /^\s?[-–—]\s?\d{1,2}(?!\d|:\d|\/|\s*[ap]\.?m)/i.test(c.s.slice(d.to, d.to + 12))) && !few)) return null;
  // "Order your poster by December 4 to have it in time for the session": the day ends another thought.
  const lead = leadOf(d.lead || '');
  if (!label && !row && d.role !== 'strong' && !/\b(?:due|deadline)\b/.test(lead) && wordsOf(lead).filter((w) => w.length > 3).length > 1 && !/^\s*[:–—|]/.test(mid)) return null;
  if (d.role) return d.role;
  const rowDay = table && ROW_START.test(c.s.slice(c.from, d.from));
  if (HANDS_IN.test(mid) || (rowDay && table === 'due')) return 'due';
  if (/\b(?:due(?!\s+to\b)|deadline)\b/i.test(mid) || CUE_BEHIND.test(behind.slice(0, 40))) return 'strong';
  // An exam right behind the day is on it. Behind a topic, it may be what is handed out.
  if (rowDay && table === 'both' && !(takesPlace && !/[a-z]/i.test(mid))) return null;
  if (takesPlace) return label || row || WE_HAVE.test(mid) || (!VERBS.test(mid) && ROW_START.test(c.s.slice(c.from, d.from))) ? 'plain' : null;
  return label || ((row || WE_HAVE.test(mid)) && /^\s*[:–—|-]/.test(mid)) ? 'plain' : null;
}

// The same for a day that stands after the name.
//   first: nothing but a date stands before the name in its clause
function followingRole({ d }, g, c, { after, first }, { own, takesPlace, label }) {
  const { role } = d;
  if (['open', 'staff', 'week'].includes(role)) return null;
  if (g.late && (d.until || d.since || d.days[0].span)) return null; // "Week 15 (Nov 30 - Dec 4): Essay 2 due"
  if (d.since && (role || takesPlace)) return null; // a stretch counts once
  if (g.assumed && role && elsewhere(d.lead, own)) return null;
  // Where no work is named, "before" needs a word for doing it: "Ask before October 15" is no deadline.
  if (g.assumed && role === 'due' && /\bbefore$/.test(leadOf(d.lead)) && !DOES_IT.test(d.lead)) return null;
  if (g.begun && role !== 'new' && !/\b(?:due(?!\s+to\b)|deadline)\b/i.test(d.lead)) return null;
  // "Exam 3 covers chapters 9-12 and takes place Wednesday."
  if (takesPlace && !g.assumed && !role && /\b(?:takes? place|(?:is|be) held)\W*(?:on\W+)?$/i.test(c.s.slice(g.to, d.from))) return 'plain';
  if (role) return role;
  if (handedOut(after, takesPlace)) return null;
  // Work that is handed in is not due on every day its text speaks of: "On Monday, October 12 we will watch the film."
  if (g.assumed && !takesPlace && !label) return null;
  // "If you have Exam 3 on the same day", but "if you miss Exam 3 on December 9".
  const ifs = /\b(?:if|unless|in case)\b[^,;:]*$/i.exec(c.s.slice(c.from, g.from));
  if (ifs && !(takesPlace && /\bmiss(?:ed)?\s+(?:the\s+)?$/i.test(ifs[0]))) return null;
  // "Homework 5: Nov 30 - Dec 7" is handed out on the first day and due on the last; an exam can be taken from the first.
  if (d.until && !takesPlace) return null;
  if (d.from - g.to > 200) return null; // too far apart to be one phrase; without this, long lines take three times as long
  const gap = plainGap(c.s.slice(g.to, d.from));
  const bare = /^\s*(?:on\s+)?$/i.test(gap);
  // A bare day in a text about an exam is its day only where it stands alone: "December 9, 10:00 am, Room 120".
  if (g.assumed && /^\W*(?:the\s+|our\s+)?(?:class|room|week)\b/i.test(gap)) return null; // "Class on December 2 will be on Zoom."
  if (g.assumed && !label && !/\S/.test(gap) && wordsOf(plainGap(c.s.slice(d.to, c.to))).filter((w) => !/^\d/.test(w)).length > 2) return null;
  return label || (takesPlace && TAKES.test(gap)) || (JOINED.test(gap) && (takesPlace || !bare || first)) ? 'plain' : null;
}

// Step 4: how much a day is worth against another one for the same work.
// Said to be due beats "by": "Essay 2 needs three sources by December 4 and is due December 11."
const WEIGHT = { late: 0, was: 1, plain: 3, due: 4, strong: 5, new: 6 };

// One sentence read for one assignment.
//   who: { mine: [[from, to]], others: [[from, to]], own: the words of its name, takesPlace }
//   assumed: the sentences before were about it, so what names nothing else is taken to be about it
//   label: the sentence is of a short line like "Exam 3: December 3"
//   table: what the head of the table says of this row (see headOf), or 'deadline' where it says so of the one day in it
// Returns { days: [{ ...date, tier, weight }], about, around, off, struck }
//   tier: 2 said of the assignment itself, 1 taken to be about it, 0 the last day for late work
//   weight: see WEIGHT
//   about: is it about this assignment (true), about another (false), or does it name none (null)
//   around: it is about something around some work, which an "it" after it means
//   off: it says the assignment is cancelled; struck: the days it says are no longer true
function readSentence(sentence, dates, who, { assumed = false, label = false, table = null } = {}) {
  const low = sentence.toLowerCase();
  const { names, spots } = thingsIn(low, dates, who, assumed);
  const out = { days: [], about: null, around: false, off: cancelledIn(names, low), struck: [] };
  const main = names.filter((n) => !n.aside);
  if (main.length) {
    // With two names, only the one that is not an object of the other's counts.
    const subjects = main.filter((n, k) => k === 0 || !/\b(?:on|of|to|with|from|for|in|about|as)\s+(?:the\s+|your\s+)?$/.test(low.slice(0, n.from)));
    const others = subjects.some((n) => n.is === 'other');
    const mine = subjects.some((n) => n.is === 'mine' && !n.side);
    out.about = others ? false : mine ? true : null;
    out.around = !others && !mine && /^\W*(?:(?:the|your|our|my|an?|this|also|and|first|next|then|please)\W+)*$/.test(low.slice(0, main[0].from));
  } else if (names.length && names.some((n) => n.is === 'mine')) out.about = assumed;
  if (!spots.length) return out;

  // Named only in passing ("before Exam 2"), it is not what the sentence is about. But "It is due
  // December 4, and Homework 6 is due December 11" is, up to the other name.
  const known = names.find((n) => n.is === 'mine' || (n.is === 'other' && !n.aside));
  const supposed = assumed && (!known || (known.is === 'other' && GOES_ON.test(low) && spots[0].to <= known.from));
  let bare = sentence;
  for (const n of names) if (!n.side) bare = `${bare.slice(0, n.from)}${'it'.padEnd(n.to - n.from).slice(0, n.to - n.from)}${bare.slice(n.to)}`;
  const options = { ...who, label, table };

  let before = supposed ? { from: -1, to: 0, names: [{ is: 'mine', to: 0 }], side: false, begun: false, days: [], assumed: true } : null;
  const past = [];
  for (const c of clausesOf(sentence, names, spots)) {
    const groups = groupsOf(names.filter((n) => !n.aside && c.has(n)), spots, c.s);
    let days = spots.filter(c.has).map((d) => ({ ...d }));
    // A name said in passing keeps the day right behind it: "after Exam 2 on December 2, Essay 2 …".
    for (const n of names) {
      const d = n.aside && c.has(n) && days.find((x) => x.from >= n.to);
      if (!d) continue;
      const gap = c.s.slice(n.to, d.from);
      const which = /^\s*,?\s*which\s+(?:is|will\s+be|takes\s+place)\s+(?:on\s+)?$/i.test(gap);
      if (!which && !/^\s*(?:on\s+|\(\s*)?$/i.test(gap)) continue;
      days = days.filter((x) => x !== d);
      if (which && n.is === 'mine' && !n.side && who.takesPlace) out.days.push(...d.days.map((x) => ({ ...x, tier: 2, weight: WEIGHT.plain })));
    }
    // With no name of its own, a clause goes on about what the one before was about, and a bracket about what stands before it.
    const start = c.bracket ? past.filter((g) => g.to <= c.from).pop() || past.find((g) => g.from >= c.to) || before : before;
    const seq = [...groups, ...days].sort((a, b) => a.from - b.from);
    if (start && (groups.length ? start.assumed && !groups.some((g) => g.names.some((n) => n.is === 'other')) : true)) {
      seq.unshift({ ...start, from: c.from, to: c.from, days: [], late: c.bracket && start.from >= c.to });
    }
    if (days.length && seq.length > days.length) readClause(seq, c, { low, bare, spots, out }, options);
    past.push(...groups);
    if (!c.bracket && groups.length) before = groups[groups.length - 1];
  }
  // What a sentence moves is no longer on its old day, and "due" beats a plain day in the same sentence. The last day for late work stays.
  const best = Math.max(...out.days.filter((d) => !d.shaky).map((d) => d.weight));
  if (best >= WEIGHT.due) out.days = out.days.filter((d) => d.weight === best || (best < WEIGHT.new && d.weight === WEIGHT.late));
  return out;
}

// Does a sentence say that the assignment itself is cancelled, or put off with no new day?
function cancelledIn(names, low) {
  if (!CANCELLED.test(low)) return false;
  return names.some((n) => {
    if (n.is !== 'mine' || n.side || n.aside) return false;
    if (/\bcancell?ed[\s:–—-]+(?:the\s+)?$/.test(low.slice(0, n.from))) return true;
    // With "Exam 3 and Essay 2 are cancelled", what follows the last of them counts for both.
    let last = n;
    for (const x of names) if (x.from >= last.to && !x.aside && AND.test(low.slice(last.to, x.from))) last = x;
    const next = names.find((x) => x.from >= last.to);
    const rest = low.slice(last.to, Math.min(next ? next.from : low.length, last.to + 70));
    const off = CANCELLED.exec(rest);
    return Boolean(off) && !NOT_CANCELLED.test(rest) && !OTHER_SUBJECT.test(rest.slice(0, off.index));
  });
}

// Puts the days of one clause that belong to the assignment into `out`.
function readClause(seq, c, { low, bare, spots, out }, options) {
  rolesOf(seq, c, bare, low, options.takesPlace);
  pairUp(seq, c.s);
  seq.forEach((g, k) => {
    if (!g.names) return;
    const at = g.names.findIndex((n) => n.is === 'mine' && !n.side);
    if (at < 0) return;
    // "Homework 5 and Homework 6 are due December 4 and December 11, respectively."
    const days = g.names.length > 1 && g.days.length === g.names.length && /\brespectively\b/.test(low) ? [g.days[at]] : g.days;
    const next = seq[k + 1] ? seq[k + 1].from : c.to;
    // "Dec 2: Homework 5 (due Dec 9)": that "due" leads to a day of its own.
    const behind = spots.some((d) => d.from >= g.to && d.to <= next && !seq.some((x) => x.from === d.from)) ? '' : low.slice(g.to, next);
    const after = low.slice(g.assumed ? g.to : g.names[at].to, c.to);
    const first = !/\S/.test(c.s.slice(k ? seq[k - 1].to : c.from, g.from));
    // "Quiz 5 Oct 5 Oct 11" is the row of a table with two days, assigned and due, or opens and closes. Which is which
    // the row does not say, and the first of them taken for the deadline is the wrong one.
    const [one, two] = [seq[k + 1], seq[k + 2]];
    if (two && !one.names && !two.names && /^[\s|,]*$/.test(plainGap(c.s.slice(one.to, two.from))) &&
      (/^[\s|,\d%]*$/.test(plainGap(c.s.slice(g.to, one.from))) || (!one.role && !two.role))) return;
    for (const x of days) {
      const { d } = x;
      if (d.vague) continue;
      if (d.role === 'old') { out.struck.push(...d.days); continue; }
      const role = options.table === 'deadline' ? 'due' : x.ahead ? leadingRole(x, c, { mid: c.s.slice(d.to, g.from), behind, after }, options) : followingRole(x, g, c, { after, first }, options);
      if (!role) continue;
      const vaguely = g.assumed && (role === 'due' || (role === 'plain' && !JOINED.test(plainGap(c.s.slice(g.to, d.from)))));
      const tier = role === 'late' ? 0 : role === 'was' || vaguely ? 1 : 2;
      // "Extended to Monday", written on a Monday: a week later.
      const on = role === 'new' && d.days.length > 1 && d.days[0].relative ? [{ ...d.days[1], shaky: false, either: false }] : d.days;
      out.days.push(...on.map((day) => ({ ...day, tier, weight: WEIGHT[role] })));
    }
  });
}

// What is read of an assignment before a sentence is: which of its words are its own, and whether it
// takes place on its day (an exam) or is handed in by it (an essay).
function readerOf(profile) {
  const own = new Set();
  for (const w of wordsOf(profile.name)) for (const form of [w, ...(SHORTER[w] || [])]) own.add(form);
  return { own, takesPlace: TAKES_PLACE.test(profile.flat) && !new RegExp(SIDE.source).test(profile.flat) };
}

// Rows of a schedule run together into one line, each led by its day: "Dec 2 Cells Dec 4 Genetics; Homework 5
// due Dec 9 Exam 3". Returns [[from, to]], one for each row, or null where the line is anything else.
function rowsOf(s, dates) {
  // "Nov 30 - Dec 4" is the one day a row starts with, as far as rows go.
  const starts = [];
  for (const d of dates) {
    const last = starts[starts.length - 1];
    if (last && (last.index === d.index || /^\s*(?:-|–|—|to|through|thru)\s*$/i.test(s.slice(last.end, d.index)))) last.end = d.end;
    else starts.push({ index: d.index, end: d.end });
  }
  if (starts.length < 2 || !ROW_START.test(s.slice(0, starts[0].index))) return null;
  for (let k = 0; k < starts.length; k++) {
    const cell = s.slice(starts[k].end, k + 1 < starts.length ? starts[k + 1].index : s.length);
    if (!/[a-z]{3}/i.test(cell.replace(/\b(?:and|the|to|or|through|until|week|noon|midnight)\b/gi, ' '))) return null;
    if (k + 1 < starts.length && /(?:\b(?:not|and|or|to|by|until|till|on|from|before|after|of|for|is|was|than|the|through)|[,:(–—-])\s*$/i.test(cell)) return null;
  }
  // The number of the week stands before its day, not at the end of the row above it.
  const from = starts.map((d, k) => (k ? d.index - ROW_NUMBER.exec(s.slice(starts[k - 1].end, d.index))[0].length : 0));
  return from.map((at, k) => [at, k + 1 < from.length ? from[k + 1] : s.length]);
}

// The head of a table that has a column for what is due, and what it says of the rows under it:
//   'due'   "Date Topic Reading Due": what a row lists is due on its day, and needs no "due" of its own
//   'both'  "Date Topic Assigned Due": some of it is due then and some handed out, and which one a name stood in is lost
//   0 or 1  "Assignment Assigned Due": a row gives two days, and the deadline is the first or the second of them
const HAS_DAY = new RegExp(`\\b(?:${MONTH_RE}\\.?\\s+\\d|\\d{1,2}[/.-]\\d)`, 'i');
const DAY_COLUMN = /\b(?:assigned|given|(?:(?:given|handed|passed)\s+)?out|posted|released?|available|opens?|starts?|draft|returned|due|deadlines?|closes?|ends?)\b/gi;
function headOf(line) {
  if (line.length > 90 || /\d/.test(line)) return null;
  const columns = line.match(DAY_COLUMN) || [];
  const due = columns.findIndex((w) => /^(?:due|deadline|close|end)/i.test(w));
  if (due < 0) return null;
  const first = /^\W*(?:week|wk|date|day|class|session|meeting)\b\W*/i.exec(line);
  // "Date Assigned, Assignment, Date Due" has no column for the day of the class. "Essay 2 is given out Monday and due Friday" is no head.
  if (columns.length === 2 && !VERBS.test(line) && (!first || line.startsWith(columns[0], first[0].length))) return due;
  return first ? (columns.length > 1 ? 'both' : 'due') : null;
}
// Returns a Map from each row under such a head to what the head says of it.
function underHeads(passages) {
  const out = new Map();
  let head = null;
  for (const p of passages) {
    const next = headOf(p.text);
    if (next !== null) head = next;
    else if (head !== null && (typeof head === 'number' ? HAS_DAY : LED_BY_DAY).test(p.text)) out.set(p, head);
    else head = null;
  }
  return out;
}

// A passage that goes on about what the one before it named.
const GOES_ON = /^(?:it|this|that|these|those|they)\b/i;

// A deadline that says no more than that: "Reminder: due Friday", "The deadline is December 4."
const BARE_DUE = /^\W*(?:(?:a|an|the|just|quick|friendly|final|last|reminder|note|update|hi|hello|dear|all|everyone|class|students|it|this|is|that|new|now|next|assignment)\W+)*(?:due|deadline)\b/i;

// How many dated sentences a passage is followed for after it has named the assignment. This is there for the time it
// saves: a table that runs on for pages in one passage would be read to its end for every assignment it names.
const CARRIES = 40;

// A title that lists several things ("Week 13: office hours, review sheet for Exam 3 posted, more").
const digestTitle = (title) => /[,;&]|\band\b|\bweek\s*\d+\b/i.test(text(title).replace(DATE_A, ' '));

// ----- one assignment -----

// What the title of a calendar event may say beside the name of the work and still be the day of the work: where, how, for
// whom, and what it covers. There is no end to what a class does around its work ("Exam 2 pizza party", "Project 2
// kickoff", "Essay 2 drop-in hours"), so the words that may stand there are listed, and any other word speaks against it.
const EVENT_WORDS = new Set(('the and for our your with only today day date reminder version final submit turn hand collect take takes place held ' +
  'online person class lecture lab period room hall building section sections sec group groups part parts unit units chapter chapters chap covers covering ' +
  'exam exams test quiz midterm comprehensive cumulative open closed book notes mon tue wed thu fri sat sun').split(' '));
const KIND_ORDER = { syllabus: 0, announcement: 1, page: 2, file: 3, module: 4, event: 5 };
const LEVEL_ORDER = { named: 0, about: 1, family: 2 };
const URL_RE = /https?:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?]/g;

// How a source is called where it is quoted.
function sourceLabel(source) {
  const on = source.at ? new Date(source.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null;
  if (source.kind === 'syllabus') return 'the syllabus';
  if (source.kind === 'announcement') return `the announcement “${source.title}”${on ? ` (${on})` : ''}`;
  if (source.kind === 'page') return `the page “${source.title}”`;
  if (source.kind === 'file') return `the file “${source.title}”`;
  if (source.kind === 'event') return `the calendar event “${source.title}”`;
  return `“${source.title}” in the module “${source.module}”`;
}

// The assignments of one class share their kind's words ("homework", "lab 7"), and each of them asks
// the same texts for those words. With `memory` (see connect) a pattern is made once for the class
// and remembers what it answered for each of the class's own texts. The answers stay the same.
function sharing(profile, sources, memory, fullText) {
  const f = profile.family || profile.number;
  if (!memory || !f) return profile;
  if (!memory.has(sources)) {
    const texts = new Set(sources.flatMap((s) => [s.low, s.title, fullText(s), ...s.passages.flatMap((p) => [p.low, p.text])]));
    memory.set(sources, { texts, patterns: new Map() });
  }
  const { texts, patterns } = memory.get(sources);
  const once = (pattern) => {
    if (!(pattern instanceof RegExp) || pattern.global || pattern.sticky) return pattern;
    const name = String(pattern);
    if (!patterns.has(name)) {
      const said = new Map();
      const test = pattern.test.bind(pattern);
      pattern.test = (s) => {
        if (said.has(s)) return said.get(s);
        const is = test(s);
        if (texts.has(s)) said.set(s, is); // a text made up on the way is asked once and not kept
        return is;
      };
      patterns.set(name, pattern);
    }
    return patterns.get(name);
  };
  f.identity = f.identity.map(once);
  f.one = once(f.one);
  return profile;
}

// What the class says about one assignment.
//   options: { aliases, term: { from, to }, now, limit, language, memory }
//   language: the reader's own, for a date like "11/12" (see datesIn). Left out, it is the browser's.
//   memory: a WeakMap the caller keeps for one class, handed in again with the same siblings, sources
//     and aliases. What every assignment of the class needs is then worked out once, not once for each.
//     It changes how long this takes and nothing else. Left out, nothing is remembered.
// Returns { passages: [{ kind, title, url, at, level, quote, where }], dates: [...], due, links: [{ url, where }] }
//   due: the deadline the class states for it, newest word first:
//        { at (ISO), timed, where, url, quote, agree, others: [{ at, timed, where }] } or null
//   dates: every date found for it. One marked `shaky` is never the deadline: its weekday does not fit,
//        or (`either`) it is one of the two readings of a date like "5/12" that nothing settles,
//        not even the reader's language.
function connect(item, siblings, sources, options = {}) {
  const stats = statsOf(sources);
  // Other names the class uses: options.aliases(item) -> [names].
  const aliasesOf = (i) => (typeof options.aliases === 'function' ? options.aliases(i) || [] : []);
  const kept = (of, what, make) => {
    if (!options.memory) return make();
    if (!options.memory.has(of)) options.memory.set(of, {});
    const held = options.memory.get(of);
    if (!(what in held)) held[what] = make();
    return held[what];
  };
  const fullText = (source) => kept(source, 'text', () => (source.passages.length ? `${source.low}\n${source.passages.map((p) => p.low).join('\n')}` : source.low));
  const labelOf = (source) => kept(source, 'label', () => sourceLabel(source));
  const profiled = (i) => kept(i, 'profile', () => sharing(profileOf(i, siblings, aliasesOf(i), stats), sources, options.memory, fullText));
  const profile = profiled(item);
  const now = options.now == null ? Date.now() : options.now;
  if (!profile.family && !profile.sets.length && !profile.exact.length) return { passages: [], dates: [], due: null, links: [] };
  const rivals = siblings.filter((s) => s && s.id !== item.id).slice(0, 120).map(profiled);
  const rivalsIn = (low, original, among = rivals) => among.filter((r) => { const level = matchPassage(r, low, original, ''); return level === 'named' || level === 'about'; });
  const rivalsOf = new Map();
  // Which names of the class a passage holds is the same for each of its assignments.
  const namesIn = (p) => (siblings.length > 120 ? rivalsIn(p.low, p.text) : kept(p, 'names', () => rivalsIn(p.low, p.text, [profile, ...rivals])));
  const rivalsAt = (p) => { if (!rivalsOf.has(p)) rivalsOf.set(p, namesIn(p).filter((r) => r.item.id !== item.id)); return rivalsOf.get(p); };
  const namesRival = (p) => rivalsAt(p).length > 0;
  // Of two names with one number, one inside the other ("Homework 3", "Written Homework 3"), the one
  // the text gives all of takes "HW 3": the shorter where the text says no more, the longer where it does.
  const own = profile.family || profile.number;
  const nested = own ? rivals.filter((r) => {
    const o = r.family || r.number;
    if (!o || !o.numbers.some((n) => own.numbers.includes(n))) return false;
    const inside = (a, b) => a.every((w) => b.includes(w));
    return o.words.length !== own.words.length && (inside(o.words, own.words) || inside(own.words, o.words));
  }) : [];
  const said = (p, low) => p.identity.filter((w) => w.test(low)).length;
  const outdone = (low, original) => {
    const have = said(own, low);
    return nested.some((r) => {
      const o = r.family || r.number;
      const theirs = said(o, low);
      return theirs === o.identity.length && (have < own.identity.length || theirs > have) && matchPassage(r, low, original, '') === 'named';
    });
  };
  // And where the text names the shorter of two such names ("Essay 1 is due Friday; the draft is due
  // Wednesday"), it is not about the longer ("Essay 1 Draft") unless the longer's words stand together,
  // short forms allowed ("Essay 1 draft", "Written HW 3").
  const shorter = profile.flat.includes(' ') ? rivals.filter((r) => r.flat.includes(' ') && r.flat !== profile.flat && ` ${profile.flat} `.includes(` ${r.flat} `)) : [];
  const together = new RegExp(`(?<![a-z0-9])${profile.flat.split(' ').map((w) => (/^\d+$/.test(w) ? `0*${w}`
    : `(?:${[w, ...(SHORTER[w] || [])].map(esc).join('|')})(?:e?s)?`)).join('[^a-z0-9]*')}(?![a-z0-9])`);
  const levelOf = (low, original, titleLow) => {
    const level = matchPassage(profile, low, original, titleLow);
    if (level !== 'named') return level;
    if (nested.length && outdone(low, original)) return null;
    if (shorter.length && !together.test(low) && shorter.some((r) => matchPassage(r, low, original, '') === 'named')) return null;
    return level;
  };
  const mine = (low, original) => { const level = levelOf(low, original, ''); return level === 'named' || level === 'about'; };

  // One hit: a source, and the passages of it that are about this assignment.
  //   own: passages that count for links   read: passages read for dates   shown: what is quoted
  const hits = [];
  for (const source of sources) {
    // In a title, one word is enough when the text under it says the rest ("LBJ Selfie").
    const context = fullText(source);
    const titled = levelOf(source.low, source.title, context);
    const inTitle = titled === 'named' || titled === 'about';
    if (source.kind === 'module') {
      // The assignment's own line in the modules is not news about it.
      if (inTitle && !['Assignment', 'Quiz', 'Discussion'].includes(source.itemType)) hits.push({ source, level: titled, shown: [], own: [] });
      continue;
    }
    if (source.kind === 'event') {
      if (inTitle) hits.push({ source, level: titled, shown: [], own: [] });
      continue;
    }
    const matched = [];
    for (let n = 0; n < source.passages.length; n++) {
      const p = source.passages[n];
      const level = levelOf(p.low, p.text, '');
      if (!level) continue;
      // What is said of the whole group ("all quizzes are open book") is taken from the syllabus and the pages only.
      if (level === 'family' && source.kind !== 'syllabus' && source.kind !== 'page') continue;
      // Inside a file, only a line that carries a date (a schedule) is taken on its words alone.
      if (source.kind === 'file' && !inTitle && !sentencesOf(p.text).some((s) => datesIn(s, { term: options.term || null, now, language: options.language }).length)) continue;
      const got = [p];
      // A heading that names the assignment brings the section under it along.
      if (p.heading && level !== 'family' && !/:\s*\S/.test(p.text)) {
        let size = p.text.length;
        for (let k = n + 1; k < source.passages.length && size < 2400; k++) {
          const next = source.passages[k];
          if (next.heading && !/^\(?\d{1,2}[.)]\s|^\(?[A-Za-z][.)]\s/.test(next.text)) break;
          got.push(next);
          size += next.text.length;
        }
      }
      matched.push({ level, got });
    }
    const whole = inTitle && source.kind !== 'syllabus';
    if (whole && (!digestTitle(source.title) || !matched.length)) {
      // The whole thing is about this assignment. Under a title that lists several things,
      // only the paragraphs that name it count for a date.
      const single = !digestTitle(source.title);
      hits.push({ source, level: titled, shown: source.passages, whole: true,
        own: single ? source.passages.filter((p) => !namesRival(p)) : matched.flatMap((m) => m.got),
        read: single ? [source.passages] : matched.filter((m) => m.level !== 'family').map((m) => m.got), under: single });
      continue;
    }
    for (const m of matched) {
      hits.push({ source, level: m.level, shown: m.got, own: m.level === 'family' ? [] : m.got, read: m.level === 'family' ? [] : [m.got] });
    }
  }

  // What names the assignment first; the syllabus before announcements, those newest first; a whole section before a single line.
  const size = (h) => h.shown.reduce((n, p) => n + p.text.length, 0);
  hits.sort((a, b) => (LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]) || (KIND_ORDER[a.source.kind] - KIND_ORDER[b.source.kind]) ||
    String(b.source.at || '').localeCompare(String(a.source.at || '')) || (size(b) - size(a)));

  // What the sentences about this assignment say, one after the other. What one is about carries on into
  // the next ("Essay 2 asks for a close reading. It is due Friday."), and starts anew with each passage.
  const { own: ownWords, takesPlace } = readerOf(profile);
  const facts = [];
  const add = (h, base, said, whole) => {
    const quote = said.days.length ? squash(whole.slice(0, 600)).slice(0, 300) : ''; // the whole may be a table of pages in one line
    for (const d of said.days) facts.push({ ...base, h, at: d.at.toISOString(), timed: d.timed, quote, shaky: d.shaky, either: Boolean(d.either), tier: d.tier, weight: d.weight });
    if (said.off) facts.push({ ...base, h, off: true });
    for (const d of said.struck) if (!d.shaky) facts.push({ ...base, h, struck: d.at.toDateString() });
  };
  const readOne = (s, days, among, about, how) => {
    const low = s.toLowerCase();
    const named = mine(low, s);
    const places = named ? placesOf(profile, low, s) : [];
    return readSentence(s, days, { mine: places, others: rivalsIn(low, s, among).flatMap((r) => placesOf(r, low, s)), own: ownWords, takesPlace }, { assumed: about || (named && !places.length), ...how });
  };
  // The words of its name that are nobody else's: "visit the Harmon Museum" is already about the Harmon extra credit.
  const telling = new Set([...ownWords].filter((w) => w.length > 3 && ![GENERIC, TYPE, NOT_ALONE, EVERYDAY_NAME].some((set) => set.has(w))));
  const scheduleLine = (s) => s.length <= 90 && /:\s/.test(s);
  // Does the title of an event name the work and nothing that is only about it (see EVENT_WORDS)?
  const plainTitle = (title) => {
    if (CUE_BEHIND.test(title.toLowerCase())) return true; // "Essay 2 draft and paper deadline" says what the day is for
    let low = title.toLowerCase();
    let end = 0;
    for (const [from, to] of [profile, ...rivalsIn(low, title)].flatMap((r) => placesOf(r, low, title))) {
      low = low.slice(0, from) + ' '.repeat(to - from) + low.slice(to);
      end = Math.max(end, to);
    }
    // "BIO 101 Exam 2: Cell Division", "Exam 2 (Smith)": the class's code, and what the work is about.
    low = low.slice(0, end).replace(/\b[a-z]{2,5}\s?\d{3,4}[a-z]?\b/, ' ') + low.slice(end).replace(/^\s*(?::|[-–—]\s|\().*$/, '');
    return !wordsOf(low.replace(TIME, ' ')).some((w) => w.length > 2 && !/\d/.test(w) && !EVENT_WORDS.has(w));
  };
  for (const h of hits) {
    const base = { where: labelOf(h.source), url: h.source.url, kind: h.source.kind, sourceAt: h.source.at };
    if (h.source.kind === 'event') {
      if (!h.source.start) continue;
      if (!plainTitle(h.source.title)) continue;
      // Its title is read like the line of a schedule: "Exam 3 review session" is not the day of the exam.
      const s = `On: ${h.source.title}`;
      const said = readOne(s, [{ at: new Date(h.source.start), index: 0, end: 2, raw: 'On', shaky: false }], rivals, false, { label: true });
      // An all-day event is on the day Canvas names, not the day its midnight stamp falls on here.
      const at = (h.source.allDay && h.source.allDayDate) || new Date(h.source.start).toISOString();
      if (said.off) facts.push({ ...base, h, off: true });
      else if (said.days.length) facts.push({ ...base, h, at, timed: !h.source.allDay, quote: h.source.title, shaky: false, tier: said.days[0].tier, weight: said.days[0].weight });
      continue;
    }
    if (!h.read) continue;
    const posted = h.source.kind === 'announcement' ? Date.parse(h.source.at) || null : null; // one that can't be read is none
    const opts = { posted, term: options.term || null, now, order: h.source.order || (stats && stats.order) || null, language: options.language };
    if (h.whole) add(h, base, readOne(h.source.title, datesIn(h.source.title, opts), rivals, h.under, { label: scheduleLine(h.source.title) }), h.source.title);
    const heads = underHeads(h.source.passages);
    for (const group of h.read) {
      const under = h.under || !namesRival(group[0]);
      let met = h.under || group[0].heading; // has the assignment been named yet?
      let about = under;
      let around = false;
      group.forEach((p, n) => {
        if (!GOES_ON.test(p.text)) { about = under; around = false; }
        const sentences = sentencesOf(p.text);
        // Most passages carry no date, and need no reading.
        if (!sentences.some((s) => datesIn(s, opts).length) && !CANCELLED.test(p.low) && !(group[n + 1] && GOES_ON.test(group[n + 1].text))) return;
        const among = rivalsAt(p);
        let far = 0; // dated sentences since the last one that names the assignment
        for (const quote of sentences) {
          let s = quote;
          let table = heads.get(p);
          const here = mine(s.toLowerCase(), s);
          if (here || (!met && wordsOf(s).some((w) => telling.has(w)))) { far = 0; met = true; } else if (far >= CARRIES) continue;
          let days = datesIn(s, opts);
          if (typeof table === 'number' && days.length === 2) {
            // The head of the table says which of the two is the deadline. The other is not read.
            const other = days[1 - table];
            s = s.slice(0, other.index) + ' '.repeat(other.end - other.index) + s.slice(other.end);
            days = [days[table]];
            table = 'deadline';
          }
          if (days.length) far++;
          const rows = rowsOf(s, days);
          if (rows) {
            for (const [from, to] of rows) {
              const row = days.filter((d) => d.index >= from && d.index < to).map((d) => ({ ...d, index: d.index - from, end: d.end - from }));
              add(h, base, readOne(s.slice(from, to), row, among, about && met && !here, { label: scheduleLine(p.text), table }), quote);
            }
            continue;
          }
          // "The outline is due Friday. It should fill a page": "it" is the outline.
          // Before the assignment is named, only a bare "Due Friday" is taken for its deadline: "Reading for Thursday" is not.
          const said = readOne(s, days, among, about && !(around && GOES_ON.test(s)) && (met || BARE_DUE.test(s)), { label: scheduleLine(p.text), table });
          if (said.about !== null) about = said.about;
          around = said.around;
          add(h, base, said, quote);
        }
      });
    }
  }

  // The newest word wins: an announcement after the syllabus, a later announcement after an earlier one.
  const rank = (d) => (d.kind === 'announcement' ? Date.parse(d.sourceAt || 0) || 1 : d.kind === 'event' ? 2 : 0);
  const stated = facts.filter((d) => d.at);
  const movedIn = (source) => stated.some((d) => d.h.source === source && !d.shaky && d.weight === WEIGHT.new);
  // Three things take a day back: a source that also says where the deadline has moved to, a later word that
  // it is not that day ("not due December 4"), and a later word that the work is cancelled.
  const takenBack = (d) => d.weight !== WEIGHT.new && (movedIn(d.h.source) || facts.some((x) => rank(x) >= rank(d) &&
    ((x.off && !movedIn(x.h.source)) || x.struck === new Date(d.at).toDateString())));
  // Of two sentences of one source that give the same day, the one that says it best.
  const found = [];
  for (const d of stated) {
    const k = found.findIndex((x) => x.h === d.h && x.at === d.at);
    if (k < 0) found.push(d);
    else if ((d.tier - found[k].tier || d.weight - found[k].weight) > 0) found[k] = d;
  }
  let due = null;
  // Not from files: a slide deck carried over from another term states last year's dates as firmly as this year's.
  const usable = found.filter((d) => !d.shaky && d.kind !== 'file' && !takenBack(d));
  if (usable.length) {
    // What is said of the work itself goes before what only seems to be about it, wherever that stands.
    const best = [...usable].sort((a, b) => b.tier - a.tier || rank(b) - rank(a) || b.weight - a.weight || Number(b.timed) - Number(a.timed))[0];
    const others = [];
    for (const d of usable) {
      if (d === best || d.at === best.at || !d.tier) continue; // the last day for late work is no other deadline
      const sameDay = new Date(d.at).toDateString() === new Date(best.at).toDateString();
      if (sameDay && (!d.timed || !best.timed)) continue; // the same day without an hour is not a disagreement
      if (!others.some((o) => o.at === d.at && o.where === d.where)) others.push({ at: d.at, timed: d.timed, where: d.where, url: d.url || null });
    }
    const agree = usable.filter((d) => d.at === best.at).length;
    due = { at: best.at, timed: best.timed, where: best.where, kind: best.kind, url: best.url || null, quote: best.quote, agree, others: others.slice(0, 4) };
  }
  const dates = found.map(({ where, url, kind, sourceAt, at, timed, quote, shaky, either }) => ({ where, url, kind, sourceAt, at, timed, quote, shaky, either: Boolean(either) }));

  const limit = options.limit || 8;
  const passages = [];
  const perSource = new Map();
  for (const h of hits) {
    const count = perSource.get(h.source) || 0;
    if (count >= (h.source.kind === 'syllabus' ? 4 : 2)) continue; // a few passages of one source say enough; the link leads to the rest
    perSource.set(h.source, count + 1);
    const quote = h.shown.map((p) => p.text).join('\n');
    passages.push({
      kind: h.source.kind, title: h.source.title, url: h.source.url, at: h.source.at, level: h.level, where: labelOf(h.source),
      module: h.source.module || null, from: h.source.from || null,
      quote: quote.length > 1600 ? quote.slice(0, 1600).replace(/\s+\S*$/, '') + ' […]' : quote,
    });
    if (passages.length >= limit) break;
  }

  const links = [];
  for (const h of hits) {
    for (const p of h.own) {
      for (const m of p.text.matchAll(URL_RE)) {
        if (links.some((l) => l.url === m[0]) || links.length >= 6) continue;
        links.push({ url: m[0], where: labelOf(h.source) });
      }
    }
  }
  return { passages, dates, due, links };
}

// The stretch of time a class covers, from the dates it carries itself.
function termOf(items, announcements) {
  const stamps = [];
  for (const i of items || []) if (i && i.due) stamps.push(Date.parse(i.due));
  for (const a of announcements || []) if (a && (a.postedAt || a.posted_at)) stamps.push(Date.parse(a.postedAt || a.posted_at));
  const good = stamps.filter(Number.isFinite);
  return good.length ? { from: Math.min(...good), to: Math.max(...good) } : null;
}

// Other names a class uses for an assignment: a grade category of its syllabus that is that one
// column ("LBJ Library extra credit" for "LBJ (Extra credit)"). scheme: as lib/grades.js keeps it.
// Returns what connect() takes as options.aliases.
function schemeAliases(scheme) {
  const by = new Map();
  for (const c of (scheme && Array.isArray(scheme.categories) && scheme.categories) || []) {
    if (!c || !text(c.name).trim() || !Array.isArray(c.items) || c.items.length !== 1) continue;
    by.set(c.items[0], [...(by.get(c.items[0]) || []), text(c.name)]);
  }
  return (item) => by.get(item.name) || [];
}

// Every announcement of the term where the class's materials were read, and the ones the last
// sync brought (they can be newer than the materials). Both shapes Easel keeps are taken.
// With `base`, an address on the connected Canvas, only links that lead there are kept (see onCanvas).
function allAnnouncements(term, recent, base) {
  const out = new Map();
  const safe = base ? onCanvas(base) : (url) => url || null;
  for (const a of [...(term || []), ...(recent || [])]) {
    if (!a || a.id == null) continue;
    const one = { id: String(a.id), title: text(a.title), postedAt: a.postedAt || a.posted_at || null, url: safe(a.url || a.html_url), text: text(a.text) };
    const had = out.get(one.id);
    // Of two copies of one announcement, the fuller text: one of them is kept without its links.
    out.set(one.id, had && had.text.length > one.text.length ? { ...had, url: had.url || one.url } : one);
  }
  return [...out.values()];
}

// An item still to do with no date in Canvas, given the deadline its class states elsewhere
// (`found` is what connect() returned for it). Still ahead: the item takes that date, and is
// listed on that day. Already passed: it stays where it was, and carries what was found.
// A date without an hour lasts to the end of its day, as the To Do tab counts it.
function withFoundDate(item, found, now = Date.now()) {
  if (!item || item.custom || item.due || item.status !== 'todo' || item.reminderFor || !found || !found.due) return item;
  const at = Date.parse(found.due.at);
  const ahead = (found.due.timed ? at : dayEnd(at)) >= now;
  return { ...item, found: found.due, ...(ahead ? { due: found.due.at, allDay: !found.due.timed } : {}) };
}

// Does what was found say anything about this very assignment (not only about its kind)?
const tells = (found) => Boolean(found && (found.passages || []).some((p) => p.level !== 'family'));

const api = { courseSources, connect, passagesOf, profileOf, matchPassage, datesIn, termOf, sourceLabel, schemeAliases, allAnnouncements, withFoundDate, tells };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
