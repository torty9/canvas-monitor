// The assignment sheet: its requests are answered from this browser's storage (easelFetch),
// and the collecting of materials is asked of the background script by message.
async function collectAssignmentViaExtension(item) {
  const timeout = new Promise((resolve) => setTimeout(() => resolve({ ok: false, error: 'It took too long. Check that you’re signed in to Canvas, then click “Refresh files” to try again.' }), 140000));
  const asked = chrome.runtime.sendMessage({ type: 'assignment-materials', courseId: item.courseId, assignmentId: item.id })
    .then((result) => result || { ok: false, error: 'Easel isn’t responding. Reload this page and try again.' },
      // Only a page left over from before an update is cut off from the extension for good.
      (err) => ({ ok: false, error: /context invalidated/i.test(String(err && err.message))
        ? 'Easel was updated. Reload this page, then click “Refresh files” to try again.'
        : 'Easel isn’t responding. Click “Refresh files” to try again.' }));
  return Promise.race([asked, timeout]);
}

// Collections under way, by assignment: a sheet opened again while one runs waits for that one.
const collecting = new Map();
// Files collected longer ago than this are collected again when the sheet opens.
const COLLECTED_FRESH_MS = 24 * 3600e3;

// Is this address on the student's own Canvas? The same test as every other link on the
// dashboard: the very same origin, so a look-alike host never passes. Gives the full address, or null.
function onOwnCanvas(url) {
  if (!data || !data.baseUrl || typeof url !== 'string') return null;
  try {
    const origin = new URL(data.baseUrl).origin;
    if (url.startsWith('/') && !url.startsWith('//')) return origin + url;
    return new URL(url).origin === origin ? url : null;
  } catch {
    return null;
  }
}

// How Canvas names the ways to hand something in.
const SUBMISSION_LABELS = {
  online_upload: 'File upload', online_text_entry: 'Text entry', online_url: 'Website link', online_quiz: 'Quiz',
  discussion_topic: 'Discussion post', external_tool: 'Outside tool', media_recording: 'Recording', student_annotation: 'Annotated file',
  on_paper: 'On paper', none: 'Nothing online', not_graded: 'Not graded', wiki_page: 'Page',
};

// A score as it is typed: "42", "42.5", "85%", "17/20" or "1,000", always turned into the points of its own column, which
// is worth `full`: { score }, with `bare` for a plain number, { empty } or { error }.
// "9." is read as 9 while "9.5" is still being typed; a lone comma is a decimal point ("9,5").
function readScore(text, full) {
  const t = text.trim().replace(/\b([1-9]\d{0,2})((?:,\d{3})+)(?![\d,])/g, (m, lead, rest) => lead + rest.replace(/,/g, '')).replace(',', '.');
  if (!t) return { empty: true };
  const N = '(\\d+\\.?\\d*|\\.\\d+)';
  const sane = (score) => (Number.isFinite(score) && score <= 1e6 ? { score } : { error: 'That number is too large. Enter a number of points, or a percentage like 90%.' });
  const pc = new RegExp(`^${N}\\s*%$`).exec(t);
  if (pc) return full > 0 ? sane((full * Number(pc[1])) / 100) : { error: 'This one has no point total, so enter the score in points.' };
  const of = new RegExp(`^${N}\\s*\\/\\s*${N}$`).exec(t);
  if (of) return Number(of[2]) > 0 ? sane(full > 0 ? (full * Number(of[1])) / Number(of[2]) : Number(of[1])) : { error: 'Enter a number of points, or a percentage like 90%.' };
  if (new RegExp(`^${N}$`).test(t)) { const r = sane(Number(t)); return r.error ? r : { ...r, bare: true }; }
  return { error: 'Enter a number of points, or a percentage like 90%.' };
}

// What the syllabus, the announcements, the pages and the files of the class say about an assignment: often the only
// place that says what to do, by when, and where to hand it in.
function foundElsewhere(c) {
  return [
    h('h3', {}, 'Found elsewhere in Canvas'),
    h('p', { class: 'hint' }, c.own ? 'Other places in this class that mention this assignment.'
      : 'The assignment itself has no instructions in Canvas. This is what the class says about it in other places.'),
    h('div', { class: 'found-list' }, c.passages.map((p) => {
      const long = p.quote.length > 420;
      const quote = h('p', { class: 'found-quote', tabindex: long ? '-1' : null }, long ? p.quote.slice(0, 420).replace(/\s+\S*$/, '') + ' …' : p.quote);
      const from = capital(p.where) + (p.level === 'family' ? ' · about work like this' : '');
      // A link only to a place on the student's own Canvas, like every other link to Canvas here.
      const url = onOwnCanvas(p.url);
      return h('div', { class: 'found' },
        h('div', { class: 'found-src' }, url ? h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, from, icon('out')) : from),
        quote,
        long ? h('button', { class: 'linkish', type: 'button', onclick: (e) => { quote.textContent = p.quote; quote.focus(); e.currentTarget.remove(); } }, 'Show all') : null);
    })),
    c.links?.length ? h('div', { class: 'found-links' },
      h('div', { class: 'k' }, 'Links in these passages'),
      h('ul', {}, c.links.map((l) => h('li', {}, h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer' }, l.url), h('span', { class: 'meta' }, ` · ${l.where}`))))) : null,
  ].filter(Boolean);
}

// The files that go with the prompt: how many, then each with what became of it.
function filesOf({ resources, missingCount }) {
  const included = resources.filter((r) => r.status === 'included').length;
  const inCanvas = (url) => Boolean(onOwnCanvas(url));
  return [
    h('p', { class: 'hint' }, `${included ? plural(included, 'file') : 'No files'} attached. ${missingCount ? `${plural(missingCount, 'link')} to open yourself. ` : ''}The .zip also holds the syllabus and recent announcements.`),
    resources.length ? h('ul', { class: 'files' }, resources.map((r) => {
      const missing = r.status === 'missing';
      return h('li', {},
        h('span', { class: 'st' + (missing ? ' missing' : '') }, icon(missing ? 'alert' : 'check')),
        h('div', { class: 'body' },
          h('div', { class: 'name' }, r.name),
          h('div', { class: 'meta', title: missing ? r.error || null : null }, missing ? `Not attached. Open it${inCanvas(r.url) ? ' in Canvas' : ''}.`
            : `${r.status === 'context' ? 'Its text is in the prompt' : 'Attached'}${r.size ? ` · ${Math.ceil(r.size / 1024)} KB` : ''}`)),
        h('a', { class: 'open', href: r.url, target: '_blank', rel: 'noopener noreferrer' }, inCanvas(r.url) ? 'Open in Canvas' : 'Open link'));
    }))
      : h('p', { class: 'meta', style: 'margin-top:8px' }, 'No files were linked. Check the instructions for anything you have to supply yourself.'),
  ];
}

// The sheet behind an assignment row: what it is and what to do first, then, each one click further, the smaller
// details, what a score would do to the grade, and the prompt for the student's own AI. The way to Canvas and the
// done mark sit in a foot that stays in view.
//
// The sheet stays open while Canvas is read again, so the item is not the one it was opened with for good: `item` and
// `course` are what Easel knows now (see follow()), and every part is drawn from them, again only when it has changed.
async function openAssignment(item, course) {
  const opener = document.activeElement; // the keyboard goes back here when the sheet closes
  let packet = null, busy = false, summaryShown = false;
  let gone = false; // no longer among what Easel read
  // An item the student added to a class that has since left Canvas: there is nothing to read for it, here or there.
  const classGone = () => Boolean(item.custom && course.gone);
  // Draws a part again only when what it shows (`what`) has changed: text being selected in it, or read out, is left alone.
  const drawnAs = new Map();
  const changed = (box, what) => {
    const key = JSON.stringify(what);
    if (drawnAs.get(box) === key) return false;
    drawnAs.set(box, key);
    return true;
  };
  // A button at work, or with nothing to work on yet. Not switched off with `disabled`, which would take the keyboard from it.
  const hold = (btn, on) => (on ? btn.setAttribute('aria-disabled', 'true') : btn.removeAttribute('aria-disabled'));
  const held = (btn) => btn.getAttribute('aria-disabled') === 'true';
  // Shows a control only while it has something to do. One that goes away with the keyboard in it leaves that to the title.
  const offer = (el, yes) => {
    const had = !yes && document.activeElement === el;
    el.hidden = !yes;
    if (had) title.focus();
  };
  const titleId = 'assignment-title-' + item.id;
  // Said once by a screen reader, from the sheet's one status line: the parts below are drawn
  // again whole, so they are not live regions themselves. The same words are not said twice in a row.
  const said = h('div', { class: 'sr', role: 'status', 'data-say': '' });
  let lastSaid = '';
  const say = (text) => {
    if (!text || text === lastSaid) return;
    lastSaid = text;
    said.textContent = '';
    setTimeout(() => { said.textContent = text; }, 60);
  };

  // ----- At a glance -----
  const facts = h('div', { class: 'facts' });
  const more = h('div', { class: 'facts-more' });
  // A part that opens on a click and is found the way it was left the next time a sheet is opened.
  const disclosure = (key, name, title, sub, inner) => h('details', { class: 'disclose', hidden: true, ontoggle: (e) => store.set(key, e.target.open), open: store.get(key, false) },
    h('summary', {}, h('span', { class: 'orb' }, icon(name)), h('span', { class: 'spacer' }, h('span', { class: 'ttl' }, title), sub ? h('span', { class: 'sub' }, sub) : null), icon('chevron', 'chev')),
    h('div', { class: 'inner' }, inner));
  const moreBox = disclosure('cm.sheet.more', 'info', 'More details', null, more);
  function showFacts() {
    const f = packet?.facts || {};
    const now = Date.now();
    // A date for a whole day (one the class states without an hour) runs to the end of that day, as on the To Do tab.
    const due = item.due ? new Date(item.allDay ? todoDayEnd(Date.parse(item.due)) : item.due) : null;
    const points = f.points ?? item.points;
    const manual = isManual(item);
    const status = manual ? 'Marked done' : { submitted: 'Submitted', graded: 'Graded', excused: 'Excused' }[item.status]
      || (item.redo ? 'Sent back to redo' : item.inPerson ? 'No online submission' : due && due < now ? 'Overdue' : 'Not submitted');
    const types = (f.submission || []).map((t) => SUBMISSION_LABELS[t] || t.replace(/_/g, ' ')).join(', ');
    const tile = ([label, value, sub, cls]) => h('div', { class: 'fact' }, h('div', { class: 'k' }, label), h('div', { class: 'v ' + (cls || '') }, value), sub ? h('div', { class: 's' }, sub) : null);
    const hasPoints = points != null && points !== '' && Number(points) !== 0;
    // An item the student added is not in Canvas: no points or submission to speak of, only whether it is done. Once
    // its time is over it is in the past, as on the To Do tab, and not late: nobody can say that it is.
    const over = Boolean(due && due < now);
    const tiles = [
      // With no date in Canvas, a deadline the class stated elsewhere that has already passed.
      ['Due', due ? fmtShortTime.format(due) : item.found ? (item.found.timed ? fmtShortTime : fmtShort).format(new Date(item.found.at)) : 'No date',
        due ? relative(due, now) : item.found ? 'Has passed · not a Canvas date' : 'Check the syllabus', over && !item.custom && !isDone(item) ? 'late' : ''],
      item.custom && !hasPoints ? null : ['Points', hasPoints ? String(points) : item.kind === 'extra' ? 'Bonus' : '0',
        item.kind === 'extra' ? 'Extra credit' : item.group ? `${item.group}${item.groupWeight ? ` · ${item.groupWeight}% of the grade` : ''}` : ''],
      item.custom ? null : ['Submit as', packet ? types || 'Not stated' : '…', (f.extensions || []).length ? f.extensions.map((e) => '.' + e).join(' ') : ''],
      ['Status', item.custom ? (manual ? 'Marked done' : over ? 'Past' : 'Not done yet') : status, '', isDone(item) ? 'ok' : '']].filter(Boolean);
    if (changed(facts, tiles)) facts.replaceChildren(...tiles.map(tile));
    const lines = [];
    lines.push(...stepLines(item));
    const bits = [];
    if (f.attempts != null) bits.push(f.attempts === -1 ? 'Unlimited attempts' : plural(f.attempts, 'attempt'));
    if (f.rubric) bits.push(`Rubric with ${plural(f.rubric, 'criterion').replace('criterions', 'criteria')}`);
    if (f.peerReview) bits.push('Peer review required');
    if (f.group) bits.push('Group assignment');
    if (item.unlockAt && Date.parse(item.unlockAt) > now) bits.push(`Opens ${fmtShortTime.format(new Date(item.unlockAt))}`);
    if (item.lockAt && due && Date.parse(item.lockAt) - due > 3600e3 && Date.parse(item.lockAt) > now) bits.push(`Still accepted until ${fmtShortTime.format(new Date(item.lockAt))}`);
    if (bits.length) lines.push(bits.join(' · '));
    if (item.dueFrom) lines.push(`No date on this item in Canvas. Date taken from “${item.dueFrom}”.`);
    if (item.found) lines.push(foundNote(item, now));
    if (item.note) lines.push(item.note);
    if (changed(more, lines)) more.replaceChildren(...lines.map((line) => h('div', {}, line)));
    moreBox.hidden = !lines.length;
  }

  // ----- What a score would do to the grade -----
  // Type a score and see where the grade of the class would land with it: the grade Canvas shows
  // and, where the syllabus has been read, Easel's own calculation. For work that is graded the
  // number takes the place of the real score. Nothing is saved, and nothing goes to Canvas.
  const whatIf = h('div', { class: 'whatif' });
  const whatIfBox = disclosure('cm.sheet.whatIf', 'chart', 'Try a score', `See what it would do to your grade in ${course.code}.`, whatIf);
  async function askWhatIf(score) {
    const res = await easelFetch(`/api/assignments/${encodeURIComponent(item.id)}/what-if`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ score }) });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || '');
    return body.whatIf;
  }
  let scoreField = null; // where a score is typed
  async function loadWhatIf() {
    if (item.custom) return; // added by the student: not a column of the gradebook
    let base;
    try { base = await askWhatIf(null); }
    catch { return; }
    if (!base || !dialog.open) return;
    whatIfBox.hidden = gone;
    if (!changed(whatIf, [base, item.name, course.code])) return;
    // Drawn again because the grade behind it changed: a score being tried, and the keyboard in it, are carried over.
    const before = scoreField;
    const at = before && document.activeElement === before ? [before.selectionStart, before.selectionEnd] : null;
    scoreField = null;
    const full = base.points;
    const points = (n) => (full > 0 ? `${amount(n)} of ${amount(full)} ${full === 1 ? 'point' : 'points'}` : `${amount(n)} bonus ${n === 1 ? 'point' : 'points'}`);
    if (!base.counts) {
      return whatIf.replaceChildren(h('p', { class: 'hint' }, 'No score on this one would move your grade in ', h('b', {}, course.code),
        ' right now. It isn’t counted, or it would be dropped as one of the lowest scores.'));
    }
    // The grades to show: Canvas's (or, where Canvas shows none, its scores added up the way Canvas does), then Easel's own.
    const grades = [
      [base.canvas.shown ? 'Canvas grade' : 'Your Canvas scores, added up', base.canvas, null],
      ['Calculated by Easel', base.calculated, (r) => [r.letterNow, r.letterThen]],
    ].filter(([, g]) => g && (g.now != null || g.low != null));

    const out = h('div', { class: 'wi-out' });
    const note = (...kids) => h('p', { class: 'wi-note' }, ...kids);
    const estimate = () => (base.canvas.shown && !base.canvas.exact
      ? note('The Canvas grade here is an estimate. Canvas may count scores it doesn’t list, or count by grading period.') : null);
    // Before a score is typed: how far this one piece of work can move each grade.
    function showRange() {
      out.replaceChildren(...[
        h('ul', { class: 'wi-rows' }, grades.map(([label, g]) => h('li', {},
          h('span', { class: 'k' }, label),
          h('span', { class: 'v' }, h('b', {}, g.now != null ? pct(g.now) : 'No grade yet')),
          h('span', { class: 'r' }, [g.low != null ? `${pct(g.low)} with a zero` : null, g.high != null ? `${pct(g.high)} with a perfect score` : null].filter(Boolean).join(' · '))))),
        base.graded ? note(`Graded at ${points(base.score)} now. Enter another score to see your grade with that in its place.`) : null,
        estimate()].filter(Boolean));
    }
    function showResult(score, then, typed) {
      const spoken = [];
      const rows = grades.map(([label, , letters]) => {
        const g = label === 'Calculated by Easel' ? then.calculated : then.canvas;
        const [was, will] = letters ? letters(g) : [];
        const d = g.now != null && g.then != null ? Math.round((g.then - g.now) * 100) / 100 : null;
        const change = d == null ? '' : !d ? 'no change' : `${d > 0 ? '+' : '−'}${amount(Math.abs(d))}`;
        spoken.push(`${label}: ${g.then != null ? `${pct(g.then)}${will ? ` (${will})` : ''}` : 'no grade'}${change ? `, ${change}` : ''}.`);
        return h('li', {},
          h('span', { class: 'k' }, label),
          h('span', { class: 'v' }, g.now != null ? `${pct(g.now)}${was ? ` (${was})` : ''}` : 'No grade yet', ' → ', h('b', {}, g.then != null ? `${pct(g.then)}${will ? ` (${will})` : ''}` : '–')),
          h('span', { class: 'd' + (d > 0 ? ' up' : d < 0 ? ' down' : '') }, change));
      });
      out.replaceChildren(...[
        h('ul', { class: 'wi-rows' }, rows),
        note(full > 0 ? `${points(score)} is ${pct((score / full) * 100)}.` : `${points(score)}.`,
          base.graded ? ` It’s graded at ${amount(base.score)} now. The grades shown use your score in its place.` : ''),
        typed.bare && full > 0 && score > full * 1.5 ? note(`That’s more than the ${amount(full)} ${full === 1 ? 'point' : 'points'} this is worth. For a percentage, enter it with a % sign, like ${amount(Math.min(score, 100))}%.`) : null,
        estimate()].filter(Boolean));
      clearTimeout(sayTimer);
      sayTimer = setTimeout(() => say(spoken.join(' ')), 900);
    }
    let turn = 0;
    let sayTimer = null;
    async function update() {
      const mine = turn += 1;
      const typed = readScore(input.value, full);
      input.setAttribute('aria-invalid', String(Boolean(typed.error)));
      if (typed.empty || typed.error) clearTimeout(sayTimer); // a result still waiting to be said is not said over this
      if (typed.empty) return showRange();
      if (typed.error) { say(typed.error); return out.replaceChildren(note(typed.error)); }
      try {
        const then = await askWhatIf(typed.score);
        if (mine === turn && then && dialog.open) showResult(typed.score, then, typed);
      } catch (e) {
        if (mine === turn) { const why = withReason('Couldn’t calculate that', e.message); say(why); out.replaceChildren(note(why)); }
      }
    }
    let timer;
    const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', placeholder: base.graded ? amount(base.score) : 'Score',
      'aria-label': `A score for ${item.name}, in points${full > 0 ? ' or as a percentage' : ''}`, oninput: () => { clearTimeout(timer); timer = setTimeout(update, 160); } });
    const quick = (label, value) => h('button', { class: 'btn small', type: 'button', 'aria-label': `Try ${label === '0' ? 'a score of 0' : label}`, onclick: () => { input.value = value; clearTimeout(timer); update(); } }, label);
    whatIf.replaceChildren(
      h('p', { class: 'hint' }, `${full > 0 ? 'Enter a score in points or as a percentage.' : 'Enter a score in points.'} Nothing is saved or sent to Canvas.`),
      h('div', { class: 'wi-in' }, input, h('span', { class: 'unit' }, full > 0 ? `of ${amount(full)} ${full === 1 ? 'point' : 'points'}` : 'bonus points'),
        full > 0 ? [quick('100%', '100%'), quick('90%', '90%'), quick('80%', '80%'), quick('70%', '70%'), quick('0', '0')] : null),
      out);
    scoreField = input;
    if (before) input.value = before.value;
    if (at) { input.focus(); input.setSelectionRange(...at); }
    if (input.value) update(); else showRange();
  }

  // ----- What you need to do -----
  // An added item has one line here, so it does not keep the room a summary is waited for in.
  const todo = h('div', { class: 'todo', tabindex: '-1', style: item.custom ? 'min-height:0' : null });
  const waiting = (label) => todo.replaceChildren(
    h('div', { class: 'sr' }, label), h('div', { class: 'sk-line', style: 'width:92%' }), h('div', { class: 'sk-line', style: 'width:78%' }),
    h('div', { class: 'sk-line', style: 'width:60%;margin-top:18px' }), h('div', { class: 'sk-line', style: 'width:70%' }), h('div', { class: 'sk-line', style: 'width:52%' }));
  // ----- Found elsewhere in Canvas -----
  const elsewhere = h('div', {});
  function showElsewhere() {
    const c = packet?.connections;
    if (changed(elsewhere, c || null)) elsewhere.replaceChildren(...(c?.passages?.length ? foundElsewhere(c) : []));
  }

  // Under a summary: what it was written from, and the way to the instructions for as long as there are any in Canvas.
  const smallPrint = h('span', {});
  let written = '', wording = false;
  function showSmallPrint() {
    const text = wording && !gone ? `${written} Open Canvas for the full wording.` : written;
    if (changed(smallPrint, text)) smallPrint.textContent = text;
  }
  // Without a summary, the instructions themselves are the next best thing.
  function showPlain(why, retry) {
    const text = packet?.facts?.instructions;
    const told = packet?.connections?.passages.length;
    // replaceChildren() would write the word "null" for a part that is not there.
    todo.replaceChildren(...[
      text ? h('p', { class: 'plain-text' }, text.length >= 1500 ? text + ' …' : text)
        // Nothing is said of Canvas when the assignment could not be opened here in the first place.
        : !packet && !item.custom ? null
        : h('p', { class: 'hint' }, classGone() ? 'You added this item. Its class is no longer in Canvas.'
          : item.custom ? 'You added this item, so there are no instructions for it.'
          : told ? 'The assignment itself has no instructions in Canvas. What the class says about it elsewhere is below.'
            : 'Canvas has no instructions for this assignment. Open it in Canvas to check for locked content or an outside tool.'),
      why ? h('div', { class: 'ai-note' }, icon('info'), h('span', {}, why, retry ? ' ' : null, retry ? h('button', { class: 'linkish', type: 'button', onclick: () => { todo.focus(); loadSummary(); } }, 'Try again') : null)) : null].filter(Boolean));
  }
  async function loadSummary() {
    if (!dialog.open) return;
    if (item.custom || gone) return showPlain();
    if (!summaryShown) waiting('Reading the assignment…');
    let s;
    try {
      const res = await easelFetch(`/api/assignments/${encodeURIComponent(item.id)}/summary`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      s = await res.json();
      if (!res.ok) s = { error: s.error || '' };
    } catch { s = { error: 'Easel isn’t responding. Reload this page.' }; }
    if (!dialog.open) return;
    if (s.summary) {
      summaryShown = true;
      say('The summary is ready, under “What you need to do.”');
      const used = packet?.connections?.used ? packet.connections : null;
      written = !used ? 'Summary written by AI from the Canvas instructions. It may contain mistakes.'
        : used.own ? 'Summary written by AI from the Canvas instructions and from what the class says elsewhere, listed below. It may contain mistakes.'
          : 'Summary written by AI from what the class says about this assignment elsewhere, listed below. It may contain mistakes. The assignment itself has no instructions in Canvas.';
      wording = !used || used.own;
      showSmallPrint();
      todo.replaceChildren(...[
        h('p', { class: 'todo-summary' }, s.summary),
        s.steps?.length ? h('ol', { class: 'steps' }, s.steps.map((step) => h('li', {}, step))) : null,
        s.headsUp ? h('div', { class: 'callout' }, icon('alert'), h('div', {}, s.headsUp)) : null,
        h('div', { class: 'ai-note' }, icon('sparkle'), smallPrint),
      ].filter(Boolean));
    } else if (summaryShown) {
      // Keep the summary that is already up rather than replacing it with an error.
    } else if (s.empty) showPlain();
    else if (s.unavailable) {
      showPlain(aiUnreachable() ? [`Easel can’t reach ${aiName} right now, so there’s no summary. `, aiLink('Check AI in Settings')] : aiLink('Turn on AI for a short summary'));
    }
    else {
      const why = withReason('Couldn’t write a summary', s.error);
      say(why);
      showPlain(why, true);
      // It was asked again from here, and there is something to press again.
      if (document.activeElement === todo) todo.querySelector('.ai-note .linkish')?.focus();
    }
  }

  // ----- Prompt for your own AI (opened on request): the assignment handed to an AI tool of the student's choice -----
  const status = h('div', { class: 'sheet-status', role: 'status', 'aria-live': 'polite' }, 'Reading the assignment…');
  const warnings = h('div', {});
  const materials = h('div', {});
  const prompt = h('textarea', { class: 'prompt', readonly: true, 'aria-label': 'Prompt for your own AI', spellcheck: 'false' });
  const copy = h('button', { class: 'btn primary', type: 'button', disabled: true, onclick: async () => {
    try { await navigator.clipboard.writeText(prompt.value); status.textContent = 'Copied. Paste it into your own AI and attach the files listed here.'; }
    catch { prompt.focus(); prompt.select(); status.textContent = 'Couldn’t copy the prompt. It’s selected. Press Command-C or Ctrl+C.'; }
  } }, icon('copy'), 'Copy prompt');
  const download = h('button', { class: 'btn', type: 'button', 'aria-disabled': 'true', title: 'Save the prompt and the collected files as a .zip', onclick: async () => {
    if (held(download)) return;
    hold(download, true);
    try {
      const res = await easelFetch(`/api/assignments/${encodeURIComponent(item.id)}/package`);
      if (!res.ok) throw new Error((await res.json()).error || 'Couldn’t download the .zip.');
      const url = URL.createObjectURL(await res.blob());
      const anchor = h('a', { href: url, download: packet.filename });
      document.body.append(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      status.textContent = 'Downloaded. Unzip it, open the folder in your own AI tool, and ask it to follow PROMPT.md.';
    } catch (e) { status.textContent = e.message; }
    finally { hold(download, busy || !packet); }
  } }, icon('download'), 'Download .zip');
  const refresh = h('button', { class: 'btn', type: 'button', onclick: () => refreshMaterials() }, icon('refresh'), 'Refresh files');
  // Not Easel's own AI, so not its sparkle: this hands the assignment to whatever AI the student uses.
  const promptBox = disclosure('cm.sheet.prompt', 'copy', 'Prompt for your own AI', 'A prompt to paste, with the assignment’s files.', [
    h('div', { class: 'sheet-actions' }, copy, download, refresh),
    status, warnings, h('h3', {}, 'Files'), materials,
    h('h3', {}, 'The prompt'), prompt]);

  // ----- The foot -----
  // Marking done by hand, offered where Canvas itself still says "not done". The button does
  // what its label says, and the label is drawn again after every mark of this item, from
  // wherever it came (the toast's Undo included).
  let labelSaysUndo = false;
  const markNote = h('p', { class: 'form-error', role: 'alert', hidden: true, style: 'flex:1 1 auto;align-self:center;margin:0' });
  const markBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
    if (held(markBtn)) return;
    hold(markBtn, true);
    await markDone(item, !labelSaysUndo);
    hold(markBtn, false);
    showFoot();
    showFacts();
  } });
  // Closed first: the item's row is then there to give the keyboard back to, and the page finds the next one when it goes.
  const removeBtn = h('button', { class: 'btn', type: 'button', onclick: async () => { dialog.close(); await removeItem(item); clearOfToasts(); } }, icon('trash'), 'Remove');
  const foot = h('div', { class: 'sheet-foot' }, markNote, removeBtn, markBtn);
  function showFoot() {
    labelSaysUndo = isManual(item);
    if (changed(markBtn, labelSaysUndo)) markBtn.replaceChildren(...(labelSaysUndo ? ['Mark not done'] : [icon('check'), 'Mark done']));
    offer(markBtn, !gone && !canvasDone(item));
    offer(removeBtn, !gone && classGone());
    foot.hidden = markBtn.hidden && removeBtn.hidden && markNote.hidden;
  }
  // The dashboard says when a mark has been saved or has failed (see markDone() in dashboard.js).
  const onMarks = (e) => {
    const { id, error } = (e && e.detail) || {};
    if (String(id) !== String(item.id)) return;
    markNote.textContent = error || ''; // already the whole sentence, as the banner says it
    markNote.hidden = !error;
    showFoot();
    showFacts();
  };
  document.addEventListener('easel-marks', onMarks);

  // ----- The head -----
  const meta = h('div', { class: 'meta' });
  // The title takes the keyboard when the sheet opens (no ring: it is not a control), so Tab goes on to the first one.
  const title = h('h2', { id: titleId, tabindex: '-1' });
  // The way to Canvas is at the top, in view the moment the sheet opens. An added item is
  // not in Canvas: its link is only to the class, and says so.
  const canvasLink = item.url ? h('a', { class: item.custom ? 'btn open' : 'btn primary open', href: item.url, target: '_blank', rel: 'noopener' }, item.custom ? 'Class in Canvas' : 'Open in Canvas', icon('out')) : null;
  const goneNote = h('div', { class: 'callout', role: 'status', hidden: true });
  function showHead() {
    if (changed(title, item.name)) title.textContent = item.name;
    if (changed(meta, [course.color, course.code, item.kind])) {
      meta.replaceChildren(h('span', { class: 'cdot', style: `--c:${course.color};display:inline-block;margin-right:7px` }), h('span', { class: 'code' }, course.code),
        ...(item.kind === 'extra' ? [' · Extra credit'] : []));
    }
    if (changed(goneNote, gone)) {
      goneNote.hidden = !gone;
      goneNote.replaceChildren(...(!gone ? [] : [icon('alert'), h('div', {}, item.custom ? 'This item was removed.'
        : 'This assignment is no longer in Canvas. The details here are from the last time Easel read it.')]));
    }
    // What leads to Canvas, or asks for more than the sheet already holds.
    if (canvasLink) offer(canvasLink, !gone && !classGone());
    showSmallPrint();
    offer(refresh, !gone);
    promptBox.hidden = classGone();
    if (gone && scoreField && document.activeElement === scoreField) title.focus();
    whatIfBox.hidden = gone || !drawnAs.has(whatIf);
  }
  // The sheet scrolls as a whole, and Chrome makes a scrolling box a stop for the Tab key: it is not one.
  const dialog = h('dialog', { class: 'sheet', tabindex: '-1', 'aria-labelledby': titleId },
    h('div', { class: 'sheet-head' },
      // The status line sits in the head: anywhere in the body, its 1-pixel box at the end of a long
      // body would make the sheet itself scroll.
      h('div', { class: 'spacer' }, meta, title, said),
      canvasLink,
      h('button', { class: 'btn icon', type: 'button', 'aria-label': 'Close', title: 'Close', onclick: () => dialog.close() }, icon('x'))),
    h('div', { class: 'sheet-body' },
      goneNote,
      facts,
      h('h3', {}, 'What you need to do'), todo,
      elsewhere,
      h('div', { class: 'more-parts' }, moreBox, whatIfBox, promptBox)),
    foot);
  dialog.addEventListener('close', () => {
    document.removeEventListener('easel-marks', onMarks);
    document.removeEventListener('easel-drawn', follow);
    dialog.remove();
    // Back to the row this came from. The page may have drawn itself again meanwhile, so the row is found by the item's id.
    // What opened it, if it is still there; else the item's row, never one inside a closed disclosure.
    const shut = (el) => { const d = el.closest('details'); return d && !d.open; };
    const rows = [...document.querySelectorAll('[data-item]')].filter((el) => el.dataset.item === String(item.id));
    const back = (opener && opener.isConnected && !shut(opener) && opener !== document.body ? opener : null)
      || rows.map((r) => r.querySelector('.link, .row-btn')).find((b) => b && !shut(b));
    (back || document.getElementById('tab-' + view) || document.body).focus();
  }, { once: true });
  // A click on the dimmed area around the sheet closes it: one that also began there, so
  // selecting text in the sheet and letting go outside it does not.
  let pressedOutside = false;
  dialog.addEventListener('pointerdown', (e) => { pressedOutside = e.target === dialog; });
  dialog.addEventListener('click', (e) => { if (e.target === dialog && pressedOutside) dialog.close(); });
  showHead();
  showFacts();
  showFoot();
  waiting('Reading the assignment…');
  document.body.append(dialog);
  dialog.showModal();
  // Held while the sheet is open, so that the files collected for it are not let go under it (tidyPackets in lib/api.js).
  navigator.locks?.request(`packet.${item.courseId}-${item.id}`, { mode: 'shared' }, () => new Promise((resolve) => { dialog.addEventListener('close', resolve, { once: true }); })).catch(() => {});
  // The header and footer stay in view as the sheet scrolls. A control the keyboard moves to is kept clear of both,
  // however tall a long title or a narrow window makes them.
  if (typeof ResizeObserver === 'function') {
    const head = dialog.querySelector('.sheet-head');
    const room = () => {
      const stuck = (el) => el && getComputedStyle(el).position === 'sticky';
      dialog.style.scrollPaddingTop = `${(stuck(head) ? head.offsetHeight : 0) + 12}px`;
      dialog.style.scrollPaddingBottom = `${(stuck(foot) ? foot.offsetHeight : 0) + 16}px`;
    };
    const watch = new ResizeObserver(room);
    for (const part of [head, foot]) watch.observe(part);
    dialog.addEventListener('close', () => watch.disconnect(), { once: true });
  }
  title.focus();

  function showPacket() {
    if (prompt.value !== packet.prompt) prompt.value = packet.prompt;
    showFacts();
    showElsewhere();
    copy.disabled = busy;
    hold(download, busy);
    if (!changed(materials, [packet.warnings, packet.resources, packet.missingCount])) return;
    warnings.replaceChildren(...(packet.warnings.length ? [h('details', { class: 'checks' },
      h('summary', {}, icon('alert'), `${packet.warnings.length} ${packet.warnings.length === 1 ? 'thing' : 'things'} to check first`),
      h('ul', {}, packet.warnings.map((w) => h('li', {}, w))))] : []));
    materials.replaceChildren(...filesOf(packet));
  }
  async function loadPacket() {
    const res = await easelFetch(`/api/assignments/${encodeURIComponent(item.id)}/prompt`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Couldn’t open this assignment.');
    if (!dialog.open) return;
    packet = body;
    showPacket();
  }
  async function refreshMaterials() {
    if (busy || !dialog.open) return;
    if (item.custom) { status.textContent = 'You added this item, so there are no files for it. Add the instructions and files yourself.'; return; }
    busy = true;
    copy.disabled = true;
    hold(download, true);
    hold(refresh, true);
    refresh.classList.add('busy');
    status.textContent = 'Collecting the instructions, the rubric, and the linked files…';
    try {
      // One collection per assignment at a time: a second sheet joins the one under way.
      const key = `${item.courseId}/${item.id}`;
      let run = collecting.get(key);
      if (!run) {
        run = collectAssignmentViaExtension(item).finally(() => collecting.delete(key));
        collecting.set(key, run);
      }
      const result = await run;
      if (!dialog.open) return;
      if (!result.ok) throw new Error(result.error || '');
      await loadPacket();
      status.textContent = `Files collected ${fmtShortTime.format(new Date(packet.collectedAt))}.`;
      // The full instructions may say more than the snapshot did; this answers from the file when they do not.
      loadSummary();
    } catch (e) {
      if (dialog.open) status.textContent = `${withReason('Couldn’t collect the files', e.message)}${packet ? ' The prompt still uses what was collected before.' : ''}`;
    } finally {
      busy = false;
      hold(refresh, false);
      refresh.classList.remove('busy');
      copy.disabled = !packet;
      hold(download, !packet);
    }
  }
  // The page has drawn itself again, after a read of Canvas or a change in another tab: the item is looked up again and
  // what is different is drawn again. Whatever the student is in the middle of here stays as it is.
  const known = () => JSON.stringify([item, course.score, course.grade, course.calculated]);
  let knew = known();
  async function follow({ detail }) {
    if (!data || !data.items) return;
    const now = data.items.find((i) => String(i.id) === String(item.id));
    const hadClass = !classGone();
    gone = !now;
    if (now) {
      item = now;
      course = detail.classOf(item.courseId);
    }
    showHead();
    showFacts();
    showFoot();
    if (item.custom && hadClass === classGone()) showPlain();
    if (gone || classGone() || known() === knew) return;
    knew = known();
    loadWhatIf();
    // While files are being collected, or before the sheet has read anything, that reading brings what is new.
    if (busy || !packet) return;
    const said = (p) => JSON.stringify([p.facts.instructions, p.connections]);
    const had = said(packet);
    try { await loadPacket(); } catch { return; } // what is shown stays
    if (dialog.open && said(packet) !== had) loadSummary();
  }
  document.addEventListener('easel-drawn', follow);

  if (classGone()) return showPlain();
  loadWhatIf();
  try {
    await loadPacket();
    if (!dialog.open) return;
    status.textContent = '';
    loadSummary();
    // What is on file is shown at once and can be used. Canvas is asked again only when nothing
    // is on file, when it is more than a day old, or when a collection is already under way.
    const collected = Date.parse(packet.collectedAt);
    if (!Number.isFinite(collected) || Date.now() - collected > COLLECTED_FRESH_MS || collecting.has(`${item.courseId}/${item.id}`)) await refreshMaterials();
    else status.textContent = `Files collected ${fmtShortTime.format(new Date(collected))}. Click “Refresh files” to collect them again.`;
  } catch (e) {
    status.textContent = e.message;
    if (!promptBox.open) say(e.message); // the line there is read out by itself
    showPlain(e.message);
  }
}
