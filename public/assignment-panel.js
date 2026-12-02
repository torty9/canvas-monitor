function collectAssignmentViaExtension(item) {
  return new Promise((resolve) => {
    const requestId = crypto.randomUUID();
    const done = (result) => { window.removeEventListener('message', receive); clearTimeout(timer); resolve(result); };
    const receive = (e) => {
      if (e.source === window && e.origin === location.origin && e.data?.type === 'cm-assignment-materials-result' && e.data.requestId === requestId) done(e.data);
    };
    const timer = setTimeout(() => done({ ok: false, error: 'Collecting took too long. Check that Chrome is signed in to Canvas, then press Refresh files.' }), 140000);
    window.addEventListener('message', receive);
    window.postMessage({ type: 'cm-assignment-materials', requestId, courseId: item.courseId, assignmentId: item.id }, location.origin);
  });
}

// How Canvas names the ways to hand something in.
const SUBMISSION_LABELS = {
  online_upload: 'File upload', online_text_entry: 'Text entry', online_url: 'Website link', online_quiz: 'Quiz',
  discussion_topic: 'Discussion post', external_tool: 'Outside tool', media_recording: 'Recording', student_annotation: 'Annotated file',
  on_paper: 'On paper', none: 'Nothing online', not_graded: 'Not graded', wiki_page: 'Page',
};

// The sheet behind an assignment row: what it is and what to do first, then, each one click further, the smaller
// details, what a score would do to the grade, and the prompt for the student's own AI. The way to Canvas and the
// done mark sit in a foot that stays in view.
async function openAssignment(item, course) {
  let packet = null, busy = false, summaryShown = false;
  const titleId = 'assignment-title-' + item.id;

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
    const due = item.due ? new Date(item.due) : null;
    const points = f.points ?? item.points;
    const manual = isManual(item);
    const status = manual ? 'Marked done' : { submitted: 'Submitted', graded: 'Graded', excused: 'Excused' }[item.status]
      || (item.inPerson ? 'Nothing to submit online' : due && due < now ? 'Overdue' : 'Not submitted');
    const types = (f.submission || []).map((t) => SUBMISSION_LABELS[t] || t.replace(/_/g, ' ')).join(', ');
    const tile = (label, value, sub, cls) => h('div', { class: 'fact' }, h('div', { class: 'k' }, label), h('div', { class: 'v ' + (cls || '') }, value), sub ? h('div', { class: 's' }, sub) : null);
    facts.replaceChildren(
      // With no date in Canvas, a deadline the class stated elsewhere that has already passed.
      tile('Due', due ? fmtShortTime.format(due) : item.found ? (item.found.timed ? fmtShortTime : fmtShort).format(new Date(item.found.at)) : 'No date',
        due ? relative(due, now) : item.found ? 'Has passed · not a Canvas date' : 'Check the syllabus', due && due < now && !isDone(item) ? 'late' : ''),
      tile('Points', points != null && points !== '' && Number(points) !== 0 ? String(points) : item.kind === 'extra' ? 'Bonus' : '0',
        item.kind === 'extra' ? 'Extra credit' : item.group ? `${item.group}${item.groupWeight ? ` · ${item.groupWeight}% of grade` : ''}` : ''),
      tile('Submit as', packet ? types || (item.custom ? 'Not in Canvas' : 'Not stated') : '…', (f.extensions || []).length ? f.extensions.map((e) => '.' + e).join(' ') : ''),
      tile('Status', status, '', isDone(item) ? 'ok' : ''));
    const lines = [];
    for (const st of item.steps || []) lines.push(`${st.label}: ${st.due ? fmtShortTime.format(new Date(st.due)) : 'no date'} · ${plural(st.points, 'pt')}${st.done ? ' · done' : ''}`);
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
    more.replaceChildren(...lines.map((line) => h('div', {}, line)));
    moreBox.hidden = !lines.length;
  }

  // ----- What a score would do to the grade -----
  // Type a score and see where the grade of the class would land with it: the grade Canvas shows
  // and, where the syllabus has been read, Easel's own calculation. For work that is graded the
  // number takes the place of the real score. Nothing is saved, and nothing goes to Canvas.
  const whatIf = h('div', { class: 'whatif' });
  const whatIfBox = disclosure('cm.sheet.whatIf', 'calendar', 'What would a score do to my grade?', null, whatIf);
  async function askWhatIf(score) {
    const res = await fetch(`/api/assignments/${encodeURIComponent(item.id)}/what-if`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ score }) });
    const body = await res.json();
    if (!res.ok) throw new Error(res.status === 404 && body.error === 'not found' ? 'restart' : body.error || 'Easel couldn’t do that.');
    return body.whatIf;
  }
  async function loadWhatIf() {
    if (item.custom) return; // added by the student: not a column of the gradebook
    let base;
    try { base = await askWhatIf(null); }
    catch (e) {
      if (e.message === 'restart' && dialog.open) { whatIf.replaceChildren(h('p', { class: 'hint' }, 'Restart Easel to turn this on.')); whatIfBox.hidden = false; }
      return;
    }
    if (!base || !dialog.open) return;
    whatIfBox.hidden = false;
    const full = base.points;
    const percent = (n) => `${amount(n)}%`;
    const points = (n) => (full > 0 ? `${amount(n)} of ${amount(full)} ${full === 1 ? 'point' : 'points'}` : `${amount(n)} bonus ${n === 1 ? 'point' : 'points'}`);
    if (!base.counts) {
      return whatIf.replaceChildren(h('p', { class: 'hint' }, 'No score on this one would move your grade in ', h('b', {}, course.code),
        ' right now: it is not counted, or it would be dropped as one of the lowest scores.'));
    }
    // The grades to show: Canvas's (or, where Canvas shows none, its scores added up the way Canvas does), then Easel's own.
    const grades = [
      [base.canvas.shown ? 'Canvas grade' : 'Your Canvas scores, added up', base.canvas, null],
      ['Calculated by Easel', base.calculated, (r) => [r.letterNow, r.letterThen]],
    ].filter(([, g]) => g && (g.now != null || g.low != null));

    const out = h('div', { class: 'wi-out', 'aria-live': 'polite' });
    // "42", "42.5", "85%" or "17/20", always turned into this column's own points.
    const read = (text) => {
      const t = text.trim().replace(',', '.');
      if (!t) return { empty: true };
      const pc = /^(\d*\.?\d+)\s*%$/.exec(t);
      if (pc) return full > 0 ? { score: (full * Number(pc[1])) / 100 } : { error: 'This one has no point total, so type the score in points.' };
      const of = /^(\d*\.?\d+)\s*\/\s*(\d*\.?\d+)$/.exec(t);
      if (of) return Number(of[2]) > 0 ? { score: full > 0 ? (full * Number(of[1])) / Number(of[2]) : Number(of[1]) } : { error: 'Type a number of points, or a percentage like 90%.' };
      if (/^\d*\.?\d+$/.test(t)) return { score: Number(t), bare: true };
      return { error: 'Type a number of points, or a percentage like 90%.' };
    };
    const note = (...kids) => h('p', { class: 'wi-note' }, ...kids);
    const estimate = () => (base.canvas.shown && !base.canvas.exact
      ? note('Canvas’s grade is not simply the scores it lists (some may be hidden, or it counts by grading period), so its line is an estimate.') : null);
    // Before a score is typed: how far this one piece of work can move each grade.
    function showRange() {
      out.replaceChildren(...[
        h('ul', { class: 'wi-rows' }, grades.map(([label, g]) => h('li', {},
          h('span', { class: 'k' }, label),
          h('span', { class: 'v' }, h('b', {}, g.now != null ? percent(g.now) : 'No grade yet')),
          h('span', { class: 'r' }, [g.low != null ? `${percent(g.low)} with a zero` : null, g.high != null ? `${percent(g.high)} with full marks` : null].filter(Boolean).join(' · '))))),
        base.graded ? note(`Graded at ${points(base.score)} now. Type another score to see your grade with that in its place.`) : null,
        estimate()].filter(Boolean));
    }
    function showResult(score, then, typed) {
      const rows = grades.map(([label, , letters]) => {
        const g = label === 'Calculated by Easel' ? then.calculated : then.canvas;
        const [was, will] = letters ? letters(g) : [];
        const d = g.now != null && g.then != null ? Math.round((g.then - g.now) * 100) / 100 : null;
        const change = d == null ? '' : !d ? 'no change' : `${d > 0 ? '+' : '−'}${amount(Math.abs(d))}`;
        return h('li', {},
          h('span', { class: 'k' }, label),
          h('span', { class: 'v' }, g.now != null ? `${percent(g.now)}${was ? ` (${was})` : ''}` : 'No grade yet', ' → ', h('b', {}, g.then != null ? `${percent(g.then)}${will ? ` (${will})` : ''}` : '–')),
          h('span', { class: 'd' + (d > 0 ? ' up' : d < 0 ? ' down' : '') }, change));
      });
      out.replaceChildren(...[
        h('ul', { class: 'wi-rows' }, rows),
        note(full > 0 ? `${points(score)} is ${percent((score / full) * 100)}.` : `${points(score)}.`,
          base.graded ? ` It is graded at ${amount(base.score)} now; this is your grade with your number in its place.` : ''),
        typed.bare && full > 0 && score > full * 1.5 ? note(`That is more than the ${amount(full)} ${full === 1 ? 'point' : 'points'} this is worth. For a percentage, type it with the sign, like ${amount(Math.min(score, 100))}%.`) : null,
        estimate()].filter(Boolean));
    }
    let turn = 0;
    async function update() {
      const mine = turn += 1;
      const typed = read(input.value);
      if (typed.empty) return showRange();
      if (typed.error) return out.replaceChildren(note(typed.error));
      try {
        const then = await askWhatIf(typed.score);
        if (mine === turn && then && dialog.open) showResult(typed.score, then, typed);
      } catch (e) {
        if (mine === turn) out.replaceChildren(note(`Couldn’t work that out: ${e.message}`));
      }
    }
    let timer;
    const input = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', placeholder: base.graded ? amount(base.score) : 'Score',
      'aria-label': `A score for ${item.name}, in points or as a percentage`, oninput: () => { clearTimeout(timer); timer = setTimeout(update, 160); } });
    const quick = (label, value) => h('button', { class: 'btn small', type: 'button', onclick: () => { input.value = value; clearTimeout(timer); update(); } }, label);
    whatIf.replaceChildren(
      h('p', { class: 'hint' }, base.graded ? 'See what a different score here would have meant for your grade in ' : 'Try a score to see where it would put your grade in ', h('b', {}, course.code), '. Nothing is saved or sent to Canvas.'),
      h('div', { class: 'wi-in' }, input, h('span', { class: 'unit' }, full > 0 ? `of ${amount(full)} ${full === 1 ? 'point' : 'points'}, or a %` : 'bonus points'),
        full > 0 ? [quick('100%', '100%'), quick('90%', '90%'), quick('80%', '80%'), quick('70%', '70%'), quick('0', '0')] : null),
      out);
    showRange();
  }

  // ----- What you need to do -----
  const todo = h('div', { class: 'todo', 'aria-live': 'polite' });
  const waiting = (label) => todo.replaceChildren(
    h('div', { class: 'sr' }, label), h('div', { class: 'sk-line', style: 'width:92%' }), h('div', { class: 'sk-line', style: 'width:78%' }),
    h('div', { class: 'sk-line', style: 'width:60%;margin-top:18px' }), h('div', { class: 'sk-line', style: 'width:70%' }), h('div', { class: 'sk-line', style: 'width:52%' }));
  // ----- Found elsewhere in Canvas -----
  // What the syllabus, the announcements, the pages and the files of the class say about this
  // assignment: often the only place that says what to do, by when, and where to hand it in.
  const elsewhere = h('div', {});
  function showElsewhere() {
    const c = packet?.connections;
    const passages = c?.passages || [];
    if (!passages.length) return elsewhere.replaceChildren();
    // replaceChildren() would write the word "null" for a part that is not there.
    elsewhere.replaceChildren(...[
      h('h3', {}, 'Found elsewhere in Canvas'),
      h('p', { class: 'hint' }, c.own ? 'Other places in this class that mention this assignment.'
        : 'The assignment itself is empty in Canvas. This is what the class says about it in other places.'),
      h('div', { class: 'found-list' }, passages.map((p) => {
        const long = p.quote.length > 420;
        const quote = h('p', { class: 'found-quote' }, long ? p.quote.slice(0, 420).replace(/\s+\S*$/, '') + ' …' : p.quote);
        const from = capital(p.where) + (p.level === 'family' ? ' · about all of its kind' : '');
        return h('div', { class: 'found' },
          h('div', { class: 'found-src' }, p.url ? h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer' }, from, icon('out')) : from),
          quote,
          long ? h('button', { class: 'linkish', type: 'button', onclick: (e) => { quote.textContent = p.quote; e.currentTarget.remove(); } }, 'Show all of it') : null);
      })),
      c.links?.length ? h('div', { class: 'found-links' },
        h('div', { class: 'k' }, 'Links those passages point to'),
        h('ul', {}, c.links.map((l) => h('li', {}, h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer' }, l.url), h('span', { class: 'meta' }, ` · ${l.where}`))))) : null,
    ].filter(Boolean));
  }

  // Without a summary, the instructions themselves are the next best thing.
  function showPlain(why, retry) {
    const text = packet?.facts?.instructions;
    const told = packet?.connections?.passages.length;
    // replaceChildren() would write the word "null" for a part that is not there.
    todo.replaceChildren(...[
      text ? h('p', { class: 'plain-text' }, text.length >= 1500 ? text + ' …' : text)
        : h('p', { class: 'hint' }, item.custom ? 'You added this item, so Canvas has no instructions for it.'
          : told ? 'The assignment itself has no instructions in Canvas. What the class says about it elsewhere is below.'
            : 'Canvas has no instructions for this one. Open it in Canvas to check for an outside tool or locked content.'),
      why ? h('div', { class: 'ai-note' }, icon('info'), h('span', {}, why, retry ? ' ' : null, retry ? h('button', { class: 'linkish', type: 'button', onclick: () => loadSummary() }, 'Try again') : null)) : null].filter(Boolean));
  }
  async function loadSummary() {
    if (!dialog.open) return;
    if (item.custom) return showPlain();
    if (!summaryShown) waiting('Reading the assignment…');
    let s;
    try {
      const res = await fetch(`/api/assignments/${encodeURIComponent(item.id)}/summary`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      s = await res.json();
      if (!res.ok) s = { error: res.status === 404 && s.error === 'not found' ? 'restart' : s.error || 'Easel couldn’t do that.' };
    } catch { s = { error: 'Could not reach Easel.' }; }
    if (!dialog.open) return;
    if (s.summary) {
      summaryShown = true;
      todo.replaceChildren(...[
        h('p', { class: 'todo-summary' }, s.summary),
        s.steps?.length ? h('ol', { class: 'steps' }, s.steps.map((step) => h('li', {}, step))) : null,
        s.headsUp ? h('div', { class: 'callout' }, icon('alert'), h('div', {}, s.headsUp)) : null,
        h('div', { class: 'ai-note' }, icon('sparkle'), packet?.connections?.used
          ? (packet.connections.own ? 'Summary written by AI from the Canvas instructions and from what the class says elsewhere, listed below. Open Canvas for the full wording.'
            : 'Summary written by AI from what the class says about this assignment elsewhere, listed below. The assignment itself is empty in Canvas.')
          : 'Summary written by AI from the Canvas instructions. Open Canvas for the full wording.'),
      ].filter(Boolean));
    } else if (summaryShown) {
      // Keep the summary that is already up rather than replacing it with an error.
    } else if (s.empty) showPlain();
    else if (s.unavailable) showPlain(aiLink('Turn on AI for a short summary'));
    else if (s.error === 'restart') showPlain('Restart Easel to turn on summaries. Showing the instructions as they are.');
    else showPlain(`Couldn’t write a summary: ${s.error || 'no answer.'}`, true);
  }

  // ----- Prompt for your own AI (opened on request): the assignment handed to an AI tool of the student's choice -----
  const status = h('div', { class: 'sheet-status', role: 'status', 'aria-live': 'polite' }, 'Loading assignment…');
  const warnings = h('div', {});
  const materials = h('div', {});
  const prompt = h('textarea', { class: 'prompt', readonly: true, 'aria-label': 'Prompt for your own AI', spellcheck: 'false' });
  const copy = h('button', { class: 'btn primary', type: 'button', disabled: true, onclick: async () => {
    try { await navigator.clipboard.writeText(prompt.value); status.textContent = 'Copied. Paste it into your AI and attach the files below.'; }
    catch { prompt.focus(); prompt.select(); status.textContent = 'Couldn’t copy it for you. The prompt is selected: press ⌘C or Ctrl+C.'; }
  } }, icon('copy'), 'Copy prompt');
  const download = h('button', { class: 'btn', type: 'button', disabled: true, title: 'Prompt and collected files as a .zip', onclick: async () => {
    download.disabled = true;
    try {
      const res = await fetch(`/api/assignments/${encodeURIComponent(item.id)}/package`);
      if (!res.ok) throw new Error((await res.json()).error || 'Couldn’t download the .zip.');
      const url = URL.createObjectURL(await res.blob());
      const anchor = h('a', { href: url, download: packet.filename });
      document.body.append(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      status.textContent = 'Downloaded. Unzip it, open the folder in your AI tool, and ask it to follow PROMPT.md.';
    } catch (e) { status.textContent = e.message; }
    finally { download.disabled = busy || !packet; }
  } }, icon('download'), 'Download .zip');
  const refresh = h('button', { class: 'btn', type: 'button', onclick: () => refreshMaterials() }, icon('refresh'), 'Refresh files');
  // Not Easel's own AI, so not its sparkle: this hands the assignment to whatever AI the student uses.
  const promptBox = disclosure('cm.sheet.prompt', 'copy', 'Prompt for your own AI', 'A prompt to paste, with the assignment’s files.', [
    h('div', { class: 'sheet-actions' }, copy, download, refresh),
    status, warnings, h('h3', {}, 'Files'), materials,
    h('h3', {}, 'The prompt'), prompt]);
  promptBox.hidden = false;

  // Marking done by hand, offered where Canvas itself still says "not done".
  const markBtn = canvasDone(item) ? null : h('button', { class: 'btn', type: 'button', onclick: async () => {
    markBtn.disabled = true;
    await markDone(item, !isManual(item));
    markBtn.disabled = false;
    showMark();
    showFacts();
  } });
  const showMark = () => { if (markBtn) markBtn.replaceChildren(...(isManual(item) ? ['Undo'] : [icon('check'), 'Mark done'])); };
  showMark();

  const meta = [h('span', { class: 'cdot', style: `--c:${course.color};display:inline-block;margin-right:7px` }), h('span', { class: 'code' }, course.code)];
  if (item.kind === 'extra') meta.push(' · Extra credit');
  // The title takes the keyboard when the sheet opens (no ring: it is not a control), so Tab goes on to the first one.
  const title = h('h2', { id: titleId, tabindex: '-1' }, item.name);
  const dialog = h('dialog', { class: 'sheet', 'aria-labelledby': titleId },
    h('div', { class: 'sheet-head' },
      h('div', { class: 'spacer' }, h('div', { class: 'meta' }, meta), title),
      // The way to Canvas is at the top, in view the moment the sheet opens.
      item.url ? h('a', { class: 'btn primary open', href: item.url, target: '_blank', rel: 'noopener' }, 'Open in Canvas', icon('out')) : null,
      h('button', { class: 'btn icon', type: 'button', 'aria-label': 'Close', title: 'Close', onclick: () => dialog.close() }, icon('x'))),
    h('div', { class: 'sheet-body' },
      facts,
      h('h3', {}, 'What you need to do'), todo,
      elsewhere,
      h('div', { class: 'more-parts' }, moreBox, whatIfBox, promptBox)),
    markBtn ? h('div', { class: 'sheet-foot' }, markBtn) : null);
  dialog.addEventListener('close', () => {
    dialog.remove();
    // Back to the row this came from. The page may have drawn itself again meanwhile, so the row is found by the item's id.
    const row = [...document.querySelectorAll('[data-item]')].find((el) => el.dataset.item === String(item.id));
    const back = row && row.querySelector('.link, .row-btn');
    (back || document.getElementById('tab-' + view) || document.body).focus();
  }, { once: true });
  // A click on the dimmed area around the sheet closes it.
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  showFacts();
  waiting('Reading the assignment…');
  document.body.append(dialog);
  dialog.showModal();
  title.focus();

  function showPacket() {
    prompt.value = packet.prompt;
    showFacts();
    showElsewhere();
    warnings.replaceChildren(...(packet.warnings.length ? [h('details', { class: 'checks' },
      h('summary', {}, icon('alert'), `${packet.warnings.length} ${packet.warnings.length === 1 ? 'thing' : 'things'} to check first`),
      h('ul', {}, packet.warnings.map((w) => h('li', {}, w))))] : []));
    const included = packet.resources.filter((r) => r.status === 'included').length;
    const inCanvas = (url) => Boolean(data && data.baseUrl && String(url || '').startsWith(data.baseUrl));
    materials.replaceChildren(
      h('p', { class: 'hint' }, `${plural(included, 'file')} attached. ${packet.missingCount ? `${plural(packet.missingCount, 'link')} to open yourself. ` : ''}The .zip also holds the syllabus and recent announcements.`),
      packet.resources.length ? h('ul', { class: 'files' }, packet.resources.map((r) => {
        const missing = r.status === 'missing';
        return h('li', {},
          h('span', { class: 'st' + (missing ? ' missing' : '') }, icon(missing ? 'alert' : 'check')),
          h('div', { class: 'body' },
            h('div', { class: 'name' }, r.name),
            h('div', { class: 'meta', title: missing ? r.error || null : null }, missing ? `Not attached. Open it${inCanvas(r.url) ? ' in Canvas' : ''}.`
              : `${r.status === 'context' ? 'Its text is in the prompt' : 'Attached'}${r.size ? ` · ${Math.ceil(r.size / 1024)} KB` : ''}`)),
          h('a', { class: 'open', href: r.url, target: '_blank', rel: 'noopener noreferrer' }, inCanvas(r.url) ? 'Open in Canvas' : 'Open link'));
      }))
        : h('p', { class: 'meta', style: 'margin-top:8px' }, 'No files were linked. Check the instructions for anything you have to supply yourself.'));
    copy.disabled = download.disabled = busy;
  }
  async function loadPacket() {
    const res = await fetch(`/api/assignments/${encodeURIComponent(item.id)}/prompt`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Couldn’t load this assignment.');
    if (!dialog.open) return;
    packet = body;
    showPacket();
  }
  async function refreshMaterials() {
    if (busy || !dialog.open) return;
    if (item.custom) { status.textContent = 'You added this item, so Canvas has no files for it. Add the instructions and files yourself.'; return; }
    if (!document.documentElement.dataset.cmAssignmentMaterials) {
      status.textContent = 'Collecting files needs a newer Easel Sync. Press Refresh, then reload this page.';
      return;
    }
    busy = true;
    refresh.disabled = copy.disabled = download.disabled = true;
    refresh.classList.add('busy');
    status.textContent = 'Collecting the instructions, the rubric and the linked files…';
    try {
      const result = await collectAssignmentViaExtension(item);
      if (!dialog.open) return;
      if (!result.ok) throw new Error(result.error || 'no answer.');
      await loadPacket();
      status.textContent = `Files collected ${fmtShortTime.format(new Date(packet.collectedAt))}.${packet.missingCount ? ' Some could not be attached: see below.' : ''}`;
      // The full instructions may say more than the snapshot did; this answers from the file when they do not.
      loadSummary();
    } catch (e) {
      if (dialog.open) status.textContent = `Couldn’t collect the files: ${e.message}${packet ? ' The prompt still uses what was collected before.' : ''}`;
    } finally {
      busy = false;
      refresh.disabled = false;
      refresh.classList.remove('busy');
      copy.disabled = download.disabled = !packet;
    }
  }
  loadWhatIf();
  try {
    await loadPacket();
    if (!dialog.open) return;
    status.textContent = '';
    loadSummary();
    await refreshMaterials();
  } catch (e) {
    status.textContent = e.message;
    showPlain(e.message);
  }
}
