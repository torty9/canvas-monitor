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
// Plain JavaScript with nothing from Node or from Chrome in it: it runs in Node and in a page
// as it stands. Both versions of Easel carry this file, letter for letter (a test holds them alike).
(function (root) {
const DAY = 24 * 3600 * 1000;

// Words that never tell one assignment from another.
const GENERIC = new Set(('a an and the of in on at to for from by or vs aka with your you our my this that these those into over about what how why are is be it its not any all ' +
  'assignment assignments homework class course points point bonus extra credit major fall spring summer winter due upload submit submission submissions complete completion ' +
  'overall score scores grade grades cumulative total attend opportunity').split(' '));
// Words that only count with their number: "Chapter 14", "Part 2".
const TYPE = new Set(['chapter', 'chapters', 'ch', 'part', 'week', 'unit', 'module', 'lesson', 'section', 'number', 'no']);
const SHORTER = { chapter: ['ch', 'chap'], homework: ['hw'], assignment: ['asgn'], quiz: ['quizzes'], week: ['wk'] };
const ORDINAL = [null, ['first', '1st', 'one'], ['second', '2nd', 'two'], ['third', '3rd', 'three'], ['fourth', '4th', 'four'], ['fifth', '5th', 'five'],
  ['sixth', '6th', 'six'], ['seventh', '7th', 'seven'], ['eighth', '8th', 'eight'], ['ninth', '9th', 'nine'], ['tenth', '10th', 'ten']];

const text = (v) => (typeof v === 'string' ? v : '');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const squash = (s) => text(s).replace(/\s+/g, ' ').trim();
const wordsOf = (s) => text(s).toLowerCase().match(/[a-z0-9]+/g) || [];
const isYear = (w) => /^(19|20)\d{2}$/.test(w);
const isNumber = (w) => /^\d{1,3}$/.test(w);

// ----- passages -----

const BULLET = /^\s*(?:[•◦▪●○■\-*–—]|\(?\d{1,2}[.)]|\(?[a-zA-Z][.)])\s+/;
// A line that reads as a heading: short, starts with a capital or a digit, and does not end a sentence.
const headingLike = (line) => line.length >= 3 && line.length <= 70 && /^[A-Z0-9]/.test(line) && !/[.!?;,]$/.test(line) && wordsOf(line).length <= 10;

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
  const lines = text(body).split('\n').map((l) => l.replace(/\s+/g, ' ').trim());
  for (const l of lines) widest = Math.max(widest, Math.min(l.length, 200));
  let last = '';
  for (const line of lines) {
    if (!line) { close(); last = ''; continue; }
    if (/^\d{1,3}$/.test(line)) continue; // a page number
    const bullet = BULLET.test(line);
    // The line before stopped short of the margin at a full stop: a paragraph ended there.
    const ended = last && /[.!?:]$/.test(last) && last.length < widest * 0.72;
    // Right under a heading, a line that runs to the margin is the first line of the text, not a second heading.
    const heading = !bullet && headingLike(line) && (!now || ended || (headingLike(last) && line.length < widest * 0.72) || /[.!?:]$/.test(last));
    if (bullet || heading || ended || !now || now.heading) close();
    if (!now) now = { text: line, heading: heading && !bullet };
    else now.text += ' ' + line;
    last = line;
  }
  close();
  return out;
}

// One class's sources, each cut into passages.
//   input: { syllabus: { text, url }, announcements: [{ id, title, postedAt, url, text }],
//            pages: [{ title, url, text, updatedAt }], files: [{ id, name, from, url, text }],
//            modules: [{ name, items: [{ type, title, url, due, fileId }] }], events: [{ title, start, url }] }
// Returns [{ kind, title, url, at, passages: [{ text, low, heading }] }].
function courseSources(input = {}) {
  const out = [];
  const add = (kind, title, url, at, body, extra = {}) => {
    const passages = passagesOf(body).map((p) => ({ ...p, low: p.text.toLowerCase() }));
    if (!passages.length && !extra.keepEmpty) return;
    out.push({ kind, title: squash(title).slice(0, 200), low: squash(title).toLowerCase(), url: url || null, at: at || null, passages, ...extra });
  };
  if (input.syllabus && text(input.syllabus.text).trim()) add('syllabus', 'Syllabus', input.syllabus.url, null, input.syllabus.text);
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
      out.push({ kind: 'module', title: squash(it.title).slice(0, 200), low: squash(it.title).toLowerCase(), url: it.url || it.link || null, at: null,
        passages: [], module: squash(m.name).slice(0, 200), itemType: it.type, due: it.due || null });
    }
  }
  for (const e of input.events || []) {
    if (e && e.title) out.push({ kind: 'event', title: squash(e.title).slice(0, 200), low: squash(e.title).toLowerCase(), url: e.url || null, at: e.start || null, passages: [], start: e.start || null, allDay: Boolean(e.allDay) });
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
    STATS.set(sources, { n, df, near: new Map() });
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
  const words = wordsOf(text(name).replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' '));
  const at = dated ? words.length : words.findIndex((w) => isNumber(w) && !isYear(w));
  if (at < 0 || (dated ? wordsOf(text(name).slice(0, dated.index)) : words.slice(0, at)).length === 0) return null;
  const before = dated ? wordsOf(text(name).slice(0, dated.index)) : words.slice(0, at);
  const prefix = before.filter((w) => !GENERIC.has(w) && !isYear(w) && !/^\d+$/.test(w));
  if (!prefix.some((w) => !TYPE.has(w))) return null; // "Week 2 Reading": the week is not what it is
  const numbers = dated ? [`${Number(dated[1])}/${Number(dated[2])}`] : words.slice(at).filter(isNumber).slice(0, 3);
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

// A word as it may be written: itself, its plural, a shorter form.
function wordPattern(word) {
  // "Surveys" in a name is "survey" in a sentence.
  const stem = word.length > 4 && /[^s]s$/.test(word) ? word.slice(0, -1) : word;
  const forms = [stem, ...(SHORTER[word] || [])].map(esc);
  return new RegExp(`\\b(?:${forms.join('|')})(?:e?s|['’]s)?\\b`);
}

// Everything needed to recognise one assignment in a passage.
//   item: { id, name, kind, group }   siblings: every assignment of the class (item among them)
//   aliases: other names the class uses for it (a syllabus's grade category, for one)
function profileOf(item, siblings = [], aliases = [], stats = null) {
  const name = text(item.name);
  const others = siblings.filter((s) => s && s.id !== item.id && text(s.name).trim().toLowerCase() !== name.trim().toLowerCase());
  const mine = numbered(name);
  const family = mine ? others.filter((s) => { const n = numbered(s.name); return n && n.key === mine.key; }) : [];
  // A name of several words is found as it stands; a single word goes through the rules below.
  const exact = [name, ...aliases].map((n) => squash(n).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()).filter((n) => n.length >= 6 && n.includes(' '));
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

  const profile = { item, name, exact, extra: item.kind === 'extra', family: null, sets: [], caps, acronyms };
  if (mine && family.length) {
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
    profile.family = {
      identity: (identity.length ? identity : mine.prefix).map((w) => wordPattern(w)),
      caps: caps.map((c) => new RegExp(`\\b${c}s?\\b`)),
      pair: new RegExp(pairs.join('|')),
      capPair: capPairs.length ? new RegExp(capPairs.join('|')) : null,
      // Any one of the kind by its number: a line that names another one is not about them all.
      one: new RegExp(`\\b(?:${[stemForms, ...caps].join('|')})(?:e?s)?\\.?\\s*(?:#|no\\.?\\s*|number\\s*)?\\d{1,3}\\b`, 'i'),
      label: mine.prefix.join(' '),
    };
    return profile;
  }
  for (const words of nameSets) {
    if (!words.length) continue;
    profile.sets.push(words.map((w) => ({
      word: w, pattern: wordPattern(w), shared: carried(w),
      // Worth more the fewer passages of the class carry it.
      weight: stats ? Math.log((stats.n + 1) / (seenIn(w) + 1)) + 0.2 : 1,
      alone: !NOT_ALONE.has(w) && seenIn(w) <= rareBelow,
      known: !stats || seenIn(w) > 0 || writtenNearly(stats, w),
      // An acronym also counts spelled out: "LBJ" as "Lyndon Baines Johnson".
      spelled: acronyms.some((a) => a.toLowerCase() === w) && w.length >= 3
        ? new RegExp(w.split('').map((c) => `\\b${c.toUpperCase()}[a-z]+`).join('(?:\\s+(?:of|for|the|and|in|to))?\\s+')) : null,
    })));
  }
  return profile;
}

const EXTRA_CUE = /\bextra[\s-]*credit\b|\bbonus\b|\boptional\b/;

// Is this passage about the assignment? Returns 'named' (it is named there), 'about' (enough of
// its words), 'family' (about the group of assignments it belongs to, not this one), or null.
function matchPassage(profile, low, original, titleLow = '') {
  const flat = low.replace(/[^a-z0-9]+/g, ' ');
  if (profile.exact.some((n) => flat.includes(n))) return 'named';
  const f = profile.family;
  if (f) {
    const who = f.identity.filter((p) => p.test(low) || p.test(titleLow)).length / f.identity.length >= 0.5 || f.caps.some((p) => p.test(original));
    if (f.capPair && f.capPair.test(original)) return 'named';
    if (who && f.pair.test(low)) return 'named';
    return who && f.identity.every((p) => p.test(low)) && !f.one.test(original) ? 'family' : null;
  }
  for (const set of profile.sets) {
    if (!covers(set, low, original)) continue;
    if (set.length === 1) {
      if (!set[0].alone) continue;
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

// ----- dates -----

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WEEKDAY_RE = '(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)';
const DATE_A = new RegExp(`(?:\\b${WEEKDAY_RE}\\.?,?\\s+)?\\b${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(20\\d{2}))?`, 'gi');
const DATE_B = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g;
const DATE_C = new RegExp(`\\b(?:(this|next|last)\\s+)?${WEEKDAY_RE}\\b|\\b(today|tonight|tomorrow)\\b`, 'gi');
const TIME = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?![a-z])|\b(noon|midnight)\b/gi;
const DUE_CUE = /\b(due|deadline|by|before|until|no later than|closes?|submit(?:ted)?|turn(?:ed)? in|last (?:day|chance|opportunity))\b/i;

// The dates one sentence gives. `posted` (ms) is when it was written, for "Thursday" and "tomorrow";
// `term` is { from, to } (ms), the stretch of the class, for a date written without its year.
function datesIn(sentence, { posted = null, term = null, now = Date.now() } = {}) {
  const found = [];
  const taken = [];
  const free = (i, n) => !taken.some(([a, b]) => i < b && i + n > a);
  const times = [...sentence.matchAll(TIME)].map((m) => {
    if (m[4]) return { index: m.index, h: m[4].toLowerCase() === 'noon' ? 12 : 23, min: m[4].toLowerCase() === 'noon' ? 0 : 59 };
    let h = Number(m[1]) % 12;
    if (/^p/i.test(m[3])) h += 12;
    return { index: m.index, h, min: Number(m[2] || 0) };
  }).filter((t) => t.h < 24 && t.min < 60);
  const timeNear = (index, length) => {
    let best = null;
    for (const t of times) {
      const gap = t.index >= index ? t.index - (index + length) : index - t.index;
      if (gap <= 40 && (!best || gap < best.gap)) best = { ...t, gap };
    }
    return best;
  };
  const build = (y, m, d, index, length) => {
    const t = timeNear(index, length);
    const date = t ? new Date(y, m, d, t.h, t.min) : new Date(y, m, d, 23, 59);
    return date.getMonth() === m && date.getDate() === d ? { at: date, timed: Boolean(t) } : null;
  };
  // Without a year: the one that puts the date inside the class, or right after the text was written.
  const yearFor = (m, d, weekday) => {
    const anchor = posted != null ? posted : term ? (term.from + term.to) / 2 : now;
    const base = new Date(anchor).getFullYear();
    let best = null;
    for (const y of [base - 1, base, base + 1]) {
      const at = new Date(y, m, d, 12).getTime();
      let cost = posted != null ? (at >= posted - 21 * DAY ? at - posted : (posted - at) * 4) : Math.abs(at - anchor);
      if (term && posted == null && (at < term.from - 45 * DAY || at > term.to + 45 * DAY)) cost += 400 * DAY;
      if (weekday != null && new Date(y, m, d).getDay() !== weekday) cost += 200 * DAY;
      if (!best || cost < best.cost) best = { y, cost };
    }
    return best.y;
  };
  for (const m of sentence.matchAll(DATE_A)) {
    const month = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    const dayOf = Number(m[3]);
    if (dayOf < 1 || dayOf > 31) continue;
    // "May" is also a verb: only a date when a weekday or a day number that reads as one comes with it.
    if (month === 4 && !m[1] && !/^may\s+\d{1,2}(?:st|nd|rd|th)?\b/i.test(m[0].replace(/^\S+,?\s+(?=may)/i, ''))) continue;
    const weekday = m[1] ? WEEKDAYS.indexOf(m[1].slice(0, 3).toLowerCase()) : null;
    const y = m[4] ? Number(m[4]) : yearFor(month, dayOf, weekday);
    const hit = build(y, month, dayOf, m.index, m[0].length);
    if (!hit) continue;
    taken.push([m.index, m.index + m[0].length]);
    found.push({ ...hit, raw: m[0], index: m.index, shaky: weekday != null && hit.at.getDay() !== weekday });
  }
  for (const m of sentence.matchAll(DATE_B)) {
    const month = Number(m[1]) - 1;
    const dayOf = Number(m[2]);
    if (month < 0 || month > 11 || dayOf < 1 || dayOf > 31 || !free(m.index, m[0].length)) continue;
    const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : yearFor(month, dayOf, null);
    const hit = build(y, month, dayOf, m.index, m[0].length);
    if (!hit) continue;
    taken.push([m.index, m.index + m[0].length]);
    found.push({ ...hit, raw: m[0], index: m.index, shaky: false });
  }
  if (posted != null) {
    for (const m of sentence.matchAll(DATE_C)) {
      if (!free(m.index, m[0].length) || (m[1] && /next|last/i.test(m[1]))) continue;
      const from = new Date(posted);
      let add;
      if (m[3]) add = /tomorrow/i.test(m[3]) ? 1 : 0;
      else add = (WEEKDAYS.indexOf(m[2].slice(0, 3).toLowerCase()) - from.getDay() + 7) % 7;
      const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + add);
      const hit = build(day.getFullYear(), day.getMonth(), day.getDate(), m.index, m[0].length);
      if (hit) found.push({ ...hit, raw: m[0], index: m.index, shaky: false, relative: true });
    }
  }
  return found;
}

const sentencesOf = (s) => text(s).split(/(?<=[.!?])\s+(?=[A-Z(“"])|\n+/).map((x) => x.trim()).filter(Boolean);

// Is one of these dates what the sentence calls due? The word has to sit right before the date
// ("due by this Thursday", "deadline is September 17th") or right after it ("Nov 19: project due").
function dueDates(sentence, options) {
  const cues = [...sentence.matchAll(new RegExp(DUE_CUE.source, 'gi'))].map((m) => [m.index, m.index + m[0].length]);
  if (!cues.length) return [];
  return datesIn(sentence, options).filter((d) => cues.some(([from, to]) => (d.index >= to && d.index - to <= 30) || (from >= d.index + d.raw.length && from - (d.index + d.raw.length) <= 20)));
}

// The deadlines a passage about an assignment states.
function deadlinesIn(passage, options) {
  const out = [];
  const seen = new Set();
  // A line of a schedule ("Exam 3: December 3") is a date without saying "due".
  const scheduleLine = passage.length <= 90 && /:\s/.test(passage);
  for (const s of sentencesOf(passage)) {
    for (const d of scheduleLine ? datesIn(s, options) : dueDates(s, options)) {
      const key = d.at.getTime();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...d, quote: squash(s).slice(0, 300) });
    }
  }
  return out;
}

// A title that lists several things ("Week 13: office hours, review sheet for Exam 3 posted, more").
const digestTitle = (title) => /[,;&]|\band\b|\bweek\s*\d+\b/i.test(text(title).replace(DATE_A, ' '));

// ----- one assignment -----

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

// What the class says about one assignment.
//   options: { aliases, term: { from, to }, now, limit }
// Returns { passages: [{ kind, title, url, at, level, quote, where }], dates: [...], due, links: [{ url, where }] }
//   due: the deadline the class states for it, newest word first:
//        { at (ISO), timed, where, url, quote, agree, others: [{ at, timed, where }] } or null
function connect(item, siblings, sources, options = {}) {
  const stats = statsOf(sources);
  // Other names the class uses: options.aliases(item) -> [names].
  const aliasesOf = (i) => (typeof options.aliases === 'function' ? options.aliases(i) || [] : []);
  const profile = profileOf(item, siblings, aliasesOf(item), stats);
  const now = options.now == null ? Date.now() : options.now;
  if (!profile.family && !profile.sets.length && !profile.exact.length) return { passages: [], dates: [], due: null, links: [] };
  const rivals = siblings.filter((s) => s && s.id !== item.id).slice(0, 120).map((s) => profileOf(s, siblings, aliasesOf(s), stats));
  const rivalIn = (low, original) => rivals.some((r) => { const level = matchPassage(r, low, original, ''); return level === 'named' || level === 'about'; });
  const namesRival = (p) => rivalIn(p.low, p.text);
  const mine = (low, original) => { const level = matchPassage(profile, low, original, ''); return level === 'named' || level === 'about'; };

  // One hit: a source, and the passages of it that are about this assignment.
  //   own: passages that count for dates and links   shown: what is quoted
  const hits = [];
  for (const source of sources) {
    // In a title, one word is enough when the text under it says the rest ("LBJ Selfie").
    const context = source.passages.length ? `${source.low}\n${source.passages.map((p) => p.low).join('\n')}` : source.low;
    const titled = matchPassage(profile, source.low, source.title, context);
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
      const level = matchPassage(profile, p.low, p.text, '');
      if (!level) continue;
      // What is said of the whole group ("all quizzes are open book") is taken from the syllabus and the pages only.
      if (level === 'family' && source.kind !== 'syllabus' && source.kind !== 'page') continue;
      // Inside a file, only a line that carries a date (a schedule) is taken on its words alone.
      if (source.kind === 'file' && !inTitle && !datesIn(p.text, { term: options.term || null, now }).length) continue;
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
        titleCounts: single, allMine: single });
      continue;
    }
    for (const m of matched) {
      hits.push({ source, level: m.level, shown: m.got, own: m.level === 'family' ? [] : m.got,
        // With no other assignment in it, everything the passage says is about this one.
        allMine: m.level !== 'family' && !m.got.some(namesRival) });
    }
  }

  // What names the assignment first; the syllabus before announcements, those newest first; a whole section before a single line.
  const size = (h) => h.shown.reduce((n, p) => n + p.text.length, 0);
  hits.sort((a, b) => (LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]) || (KIND_ORDER[a.source.kind] - KIND_ORDER[b.source.kind]) ||
    String(b.source.at || '').localeCompare(String(a.source.at || '')) || (size(b) - size(a)));

  const dates = [];
  for (const h of hits) {
    const base = { where: sourceLabel(h.source), url: h.source.url, kind: h.source.kind, sourceAt: h.source.at };
    if (h.source.kind === 'event' && h.source.start) {
      dates.push({ ...base, at: new Date(h.source.start).toISOString(), timed: !h.source.allDay, quote: h.source.title, shaky: false });
      continue;
    }
    const posted = h.source.kind === 'announcement' && h.source.at ? Date.parse(h.source.at) : null;
    const opts = { posted, term: options.term || null, now };
    const found = [];
    if (h.titleCounts) for (const d of dueDates(h.source.title, opts)) found.push({ ...d, quote: h.source.title });
    // A date counts when its own sentence names the assignment, or nothing else is talked about around it.
    for (const p of h.own) found.push(...deadlinesIn(p.text, opts).filter((d) => h.allMine || mine(d.quote.toLowerCase(), d.quote)));
    const seen = new Set();
    for (const d of found) {
      if (seen.has(d.at.getTime())) continue;
      seen.add(d.at.getTime());
      dates.push({ ...base, at: d.at.toISOString(), timed: d.timed, quote: d.quote, shaky: d.shaky });
    }
  }

  // The newest word wins: an announcement after the syllabus, a later announcement after an earlier one.
  let due = null;
  // Not from files: a slide deck carried over from another term states last year's dates as firmly as this year's.
  const usable = dates.filter((d) => !d.shaky && d.kind !== 'file');
  if (usable.length) {
    const rank = (d) => (d.kind === 'announcement' ? Date.parse(d.sourceAt || 0) || 1 : d.kind === 'event' ? 2 : 0);
    const best = [...usable].sort((a, b) => rank(b) - rank(a) || Number(b.timed) - Number(a.timed))[0];
    const others = [];
    for (const d of usable) {
      if (d === best || d.at === best.at) continue;
      const sameDay = new Date(d.at).toDateString() === new Date(best.at).toDateString();
      if (sameDay && (!d.timed || !best.timed)) continue; // the same day without an hour is not a disagreement
      if (!others.some((o) => o.at === d.at && o.where === d.where)) others.push({ at: d.at, timed: d.timed, where: d.where, url: d.url || null });
    }
    const agree = usable.filter((d) => d.at === best.at).length;
    due = { at: best.at, timed: best.timed, where: best.where, kind: best.kind, url: best.url || null, quote: best.quote, agree, others: others.slice(0, 4) };
  }

  const limit = options.limit || 8;
  const passages = [];
  const perSource = new Map();
  for (const h of hits) {
    const count = perSource.get(h.source) || 0;
    if (count >= (h.source.kind === 'syllabus' ? 4 : 2)) continue; // a few passages of one source say enough; the link leads to the rest
    perSource.set(h.source, count + 1);
    const quote = h.shown.map((p) => p.text).join('\n');
    passages.push({
      kind: h.source.kind, title: h.source.title, url: h.source.url, at: h.source.at, level: h.level, where: sourceLabel(h.source),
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
        links.push({ url: m[0], where: sourceLabel(h.source) });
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
function allAnnouncements(term, recent) {
  const out = new Map();
  for (const a of [...(term || []), ...(recent || [])]) {
    if (!a || a.id == null) continue;
    const one = { id: String(a.id), title: text(a.title), postedAt: a.postedAt || a.posted_at || null, url: a.url || a.html_url || null, text: text(a.text) };
    const had = out.get(one.id);
    // Of two copies of one announcement, the fuller text: one of them is kept without its links.
    out.set(one.id, had && had.text.length > one.text.length ? { ...had, url: had.url || one.url } : one);
  }
  return [...out.values()];
}

// An item still to do with no date in Canvas, given the deadline its class states elsewhere
// (`found` is what connect() returned for it). Still ahead: the item takes that date, and is
// listed on that day. Already passed: it stays where it was, and carries what was found.
function withFoundDate(item, found, now = Date.now()) {
  if (!item || item.custom || item.due || item.status !== 'todo' || item.reminderFor || !found || !found.due) return item;
  const ahead = Date.parse(found.due.at) >= now;
  return { ...item, found: found.due, ...(ahead ? { due: found.due.at, allDay: !found.due.timed } : {}) };
}

// Does what was found say anything about this very assignment (not only about its kind)?
const tells = (found) => Boolean(found && (found.passages || []).some((p) => p.level !== 'family'));

const api = { courseSources, connect, passagesOf, profileOf, matchPassage, datesIn, termOf, sourceLabel, schemeAliases, allAnnouncements, withFoundDate, tells };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
