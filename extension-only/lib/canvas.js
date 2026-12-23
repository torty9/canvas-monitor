// The Canvas readers: what the student's classes hold right now (the snapshot), and one
// class's syllabus. GET only, with the login the browser already has; no access token.
//
// These functions use nothing but fetch and nothing of the extension's own, so the
// background script, a page and the Node tests all run this same file. assignment.js and
// materials.js read one assignment's and one class's materials the same way.

// Every pattern below takes time in step with the length of the text, whatever the text holds:
// a teacher's page full of odd spaces or broken tags must not hold up the whole sync.

// The one decoder for character codes, in one pass, so "&amp;lt;" becomes "&lt;" and never "<".
// The names are those a page or a Word file saved as a web page uses in running text. In most of
// them upper and lower case are two different letters (&Eacute; and &eacute;); the first few are
// also met in capitals.
const PLAIN_CODES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: "'" };
const NAMED_CODES = {
  lsquo: "'", ldquo: '“', rdquo: '”', sbquo: '‚', bdquo: '„', laquo: '«', raquo: '»', ndash: '–', mdash: '—', hellip: '…', bull: '•', middot: '·',
  ensp: ' ', emsp: ' ', thinsp: ' ', shy: '', deg: '°', frac12: '½', frac14: '¼', frac34: '¾', times: '×', divide: '÷', plusmn: '±', minus: '−',
  ne: '≠', le: '≤', ge: '≥', asymp: '≈', micro: 'µ', sup2: '²', sup3: '³', larr: '←', rarr: '→', sect: '§', para: '¶', copy: '©', reg: '®', trade: '™',
  euro: '€', pound: '£', yen: '¥', cent: '¢', iexcl: '¡', iquest: '¿', ordf: 'ª', ordm: 'º', szlig: 'ß', oelig: 'œ', OElig: 'Œ',
  scaron: 'š', Scaron: 'Š', yuml: 'ÿ',
};
// &Agrave; to &thorn;, in the order of the letters' own numbers (192 to 254).
('Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml - ' +
  'Oslash Ugrave Uacute Ucirc Uuml Yacute THORN - agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml ' +
  'eth ntilde ograve oacute ocirc otilde ouml - oslash ugrave uacute ucirc uuml yacute thorn').split(' ')
  .forEach((name, n) => { if (name !== '-') NAMED_CODES[name] = String.fromCharCode(192 + n); });
// `other`: characters to use for some of the names instead.
function decodeEntities(text, other = {}) {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,6}[1-4]{0,2});/gi, (all, name) => {
    if (name[0] !== '#') return other[name] ?? NAMED_CODES[name] ?? PLAIN_CODES[name.toLowerCase()] ?? all;
    const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

// Tags out of a piece of markup. Nothing after the last ">" can be a tag, so the pattern never
// looks for an end that is not there.
function stripTags(markup, by) {
  const cut = markup.lastIndexOf('>') + 1;
  return markup.slice(0, cut).replace(/<[^>]+>/g, by) + markup.slice(cut);
}

// Each link with an address and an end: visit({ start, end, href, inner }). Each step moves on
// past what it has looked at, and a link that never closes ends the search.
function htmlLinks(markup, visit) {
  const open = /<a\b/gi;
  const close = /<\/a\s*>/gi;
  let m;
  while ((m = open.exec(markup))) {
    const tagEnd = markup.indexOf('>', m.index);
    if (tagEnd < 0) break;
    open.lastIndex = tagEnd + 1;
    const href = /\bhref="([^"]*)"/i.exec(markup.slice(m.index, tagEnd + 1));
    if (!href) continue;
    close.lastIndex = tagEnd + 1;
    const end = close.exec(markup);
    if (!end) break;
    visit({ start: m.index, end: end.index + end[0].length, href: href[1], inner: markup.slice(tagEnd + 1, end.index) });
    open.lastIndex = end.index + end[0].length;
  }
}

// <style> and <script> blocks out, each with what is inside it. One without an end is left to the
// tag stripping, and no later one of that kind is looked for.
function withoutBlocks(markup) {
  const open = /<(style|script)\b/gi;
  const ends = { style: /<\/style\s*>/gi, script: /<\/script\s*>/gi };
  const looking = new Set(['style', 'script']);
  let out = '';
  let from = 0;
  let m;
  while (looking.size && (m = open.exec(markup))) {
    const kind = m[1].toLowerCase();
    if (!looking.has(kind)) continue;
    ends[kind].lastIndex = open.lastIndex;
    const end = ends[kind].exec(markup);
    if (!end) {
      looking.delete(kind);
      continue;
    }
    out += markup.slice(from, m.index) + ' ';
    from = open.lastIndex = end.index + end[0].length;
  }
  return out + markup.slice(from);
}

// With `linkBase`, links are kept as "label (address)" so instructions can still point at a file or page.
// With `max`, at most that many characters come back, and the markup is cut first to a length
// that cannot hold more text than that (markup is rarely more than ten times its text).
function htmlToText(html, linkBase, max) {
  let all = String(html || '');
  if (max) all = all.slice(0, max * 20);
  // Every tag ends in ">", so nothing after the last ">" can be markup.
  const cut = all.lastIndexOf('>') + 1;
  let source = withoutBlocks(all.slice(0, cut));
  if (linkBase) {
    let out = '';
    let from = 0;
    htmlLinks(source, ({ start, end, href, inner }) => {
      const url = href.startsWith('/') && !href.startsWith('//') ? linkBase + href : href;
      const label = stripTags(inner, ' ').replace(/\s+/g, ' ').trim();
      out += source.slice(from, start) + (!/^https?:\/\//i.test(url) ? label : label && label !== url ? `${label} (${url})` : url);
      from = end;
    });
    source = out + source.slice(from);
  }
  const text = decodeEntities(source.replace(/<(br|\/p|\/li|\/div|\/tr|\/h\d)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ') + all.slice(cut))
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n\s*/g, '\n')
    .trim();
  return max ? text.slice(0, max) : text;
}

// The text of instructions as kept: when there was more, a last line says the rest is in Canvas,
// so that nobody reading it, the student or an AI, takes the start for the whole.
const INSTRUCTIONS_GO_ON = '[The instructions go on in Canvas. Easel kept only this much of them.]';
function keptInstructions(html, linkBase, max) {
  const text = htmlToText(html, linkBase, max + 1);
  if (text.length <= max && String(html || '').length <= (max + 1) * 20) return text;
  return text.slice(0, max) + '\n\n' + INSTRUCTIONS_GO_ON;
}

// JSON from Canvas. A number too long for JavaScript to keep exactly, as the ids of a Canvas shared
// by several schools can be, is kept as the text Canvas wrote; every other one stays a number.
function parseCanvas(text) {
  if (!/[:[,]\s*\d{16}/.test(text)) return JSON.parse(text);
  return JSON.parse(text, (key, value, from) => (typeof value === 'number' && !Number.isSafeInteger(value) && from && /^\d+$/.test(from.source) ? from.source : value));
}
// The same for an answer whose body has not been read yet.
const canvasJson = async (res) => (typeof res.text === 'function' ? parseCanvas(await res.text()) : res.json());

const isJson = (text) => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};
// Whether an answer is Canvas saying no, or that there is nothing there, for this one thing: a 404, a
// 403 that is not about the rate, a 401 that does not say the browser is signed out (Canvas answers 401
// also to a signed-in student who may not open one page or file). Anything else that is not the thing
// itself is "not now".
// `api`: asked of Canvas's API, which says no in JSON too. A web page or nothing at all with such a status
// is from something in front of Canvas (a firewall, a school's portal), and says nothing about the class.
async function canvasSaysNo(res, api = false) {
  if (![401, 403, 404].includes(res.status)) return false;
  if (res.status === 404 && !api) return true;
  let body = '';
  try {
    body = typeof res.text === 'function' ? await res.text() : JSON.stringify(await res.json());
  } catch { /* no body: decided by the status alone, or by there being none */ }
  if (api && !isJson(body)) return false;
  if (res.status === 401) return !/unauthenticated|authorization required/i.test(body);
  if (res.status === 403) return !/rate limit/i.test(body) && !(parseFloat(res.headers && res.headers.get ? res.headers.get('x-rate-limit-remaining') : '') <= 0);
  return true;
}

// Where a list goes on, from the Link header of an answer: the address as Canvas wrote it, or null
// on the last page. Whether it is still on Canvas is for whoever asks for it to check.
const nextPage = (link) => (/<([^>]+)>/.exec(String(link || '').split(',').find((p) => p.includes('rel="next"')) || '') || [])[1] || null;

// Asks Canvas for the parts of a class, for the readers that go through one after the other: the
// syllabus and the class materials both want its front page and its modules.
//   get(url, before, keep)   resolves { body, link }; { body: null, link: '' } when Canvas says there
//                            is nothing there for this student; null when it could not be asked.
//                            keep: the answer is held for the next one who asks, and given once.
// A failure is not held. One of these is made for each run and thrown away with it, so that no
// later run is ever given an old answer (see worker.js).
function canvasReader(base) {
  const held = new Map();
  return {
    async get(url, before = canvasWait, keep = false) {
      let answer = held.get(url) || null;
      if (!keep) held.delete(url);
      if (answer) return answer;
      try {
        if (new URL(url).origin !== base) return null;
        const res = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' }, signal: await before(CANVAS_WAIT_MS) });
        if (await canvasSaysNo(res, true)) answer = { body: null, link: '' };
        else if (res.ok && !(res.url && new URL(res.url).origin !== base)) answer = { body: await canvasJson(res), link: (res.headers && res.headers.get('link')) || '' };
      } catch {
        return null;
      }
      if (keep && answer) held.set(url, answer);
      return answer;
    },
  };
}

// How long one Canvas request may take before Easel gives up on it.
const CANVAS_WAIT_MS = 20 * 1000;
// Once an address has answered with a server error a few times, Chrome holds back an extension's
// requests to it for a while, a little longer each time and for a quarter of an hour at most
// (https://dev.chromium.org/throttling). A request held back fails like a lost connection does.
const HELD_BACK_MS = 15 * 60 * 1000;

// These readers use nothing but fetch, so they can be exercised outside the extension.
// options: { wait (ms per request), pause(ms) -> promise }, for tests.
// options.before(ms), here and in the other readers: asked before every request to Canvas. It
// resolves the signal that ends the request (after ms at the latest), or throws when nothing
// more may be asked (an error that is `stopped`). The background script uses it to stop reading
// once Easel is closed, or its Canvas link is changed.
// options.down: which addresses answered with a server error lately, { path: { status, at } }, as the
// last look left it. Brought up to date in place, for whoever asks to keep for the next look.
const canvasWait = (ms) => AbortSignal.timeout(ms);
async function collectSnapshot(base, options = {}) {
  const wait = options.wait || CANVAS_WAIT_MS;
  const before = options.before || canvasWait;
  const pause = options.pause || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const failure = (code, message, more) => Object.assign(new Error(message), { code }, more);
  const down = options.down || {};
  for (const [place, error] of Object.entries(down)) if (!(Math.abs(Date.now() - Date.parse(error && error.at)) < HELD_BACK_MS)) delete down[place];
  const answered = (status, place, more) => failure('http_' + status, `Canvas answered ${status} for ${place}`, more);
  // A redirect to the login provider is blocked for us and surfaces as a failed fetch; a sign-in
  // page or a portal answered in place of data comes as a page that is not JSON.
  const unreachable = () => failure('unreachable', 'Couldn’t reach Canvas, or Chrome is signed out of it.');
  const signedOut = () => failure('signed_out', 'Chrome is signed out of Canvas.');
  // `first`: the list of classes. Canvas answers 401 both to a browser that is signed out and to a
  // student who may not open one part of one class, so only there, or when Canvas says so, is a
  // 401 "signed out". Anywhere else it is that class's or that request's failure alone.
  // The same for a request that runs out of time, is dropped twice, or brings a page in place of
  // data: only the list of classes failing so ends the sync.
  // A list whose next page Canvas sends from another address comes back with what was read, and
  // `cut` set to say so.
  const getAll = async (path, first) => {
    const place = path.split('?')[0];
    const unexpected = () => (first ? unreachable() : failure('http_bad', `Canvas sent something unexpected for ${place}`));
    // Where the last look ended in an error, one try is enough: more of them only have Chrome hold
    // back the requests for longer than Canvas is down.
    const tries = down[place] ? 1 : 3;
    let url = base + path;
    const out = [];
    while (url) {
      let res;
      let body;
      let busy;
      let dropped = false;
      for (let attempt = 1; ; ) {
        try {
          // After a dropped request, a redirect is not followed but looked at: one that leads to a
          // sign-in page elsewhere is what a request that never arrives often was.
          res = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' }, signal: await before(wait), ...(dropped ? { redirect: 'manual' } : {}) });
          body = await res.text();
        } catch (err) {
          if (err && err.stopped) throw err;
          if (err && err.name === 'TimeoutError') {
            throw failure('timeout', first ? 'Canvas did not answer in time.' : `Canvas did not answer in time for ${place}`);
          }
          // Canvas answered with an error a moment ago, so this is Chrome holding the request back.
          if (down[place]) throw answered(down[place].status, place);
          if (dropped) throw first ? unreachable() : failure('dropped', `The connection was lost while reading ${place}`);
          dropped = true;
          await pause(1000);
          continue;
        }
        if (res.type === 'opaqueredirect') throw signedOut();
        if (res.status >= 500) down[place] = { status: res.status, at: new Date().toISOString() };
        else delete down[place];
        // Canvas asks a busy client to slow down with a 403 or 429; a 5xx is often over a moment later.
        const left = parseFloat(res.headers.get('x-rate-limit-remaining'));
        busy = res.status === 429 || res.status >= 500 || (res.status === 403 && (/rate limit/i.test(body) || left <= 0));
        if (!busy || attempt >= tries) break;
        await pause(1000 * (attempt * 2 - 1));
        attempt++;
      }
      if (res.redirected && new URL(res.url).origin !== base) throw signedOut();
      if (res.status === 401) {
        if (first || /unauthenticated/i.test(body)) throw signedOut();
      }
      // `refused`: Canvas said no, as opposed to not now, and Canvas itself did (see canvasSaysNo).
      if (!res.ok) throw answered(res.status, place, { refused: !busy && isJson(body) });
      if (!/json/i.test(res.headers.get('content-type') || 'json')) throw unexpected();
      let list;
      try {
        list = parseCanvas(body.replace(/^while\(1\);/, ''));
      } catch {
        throw unexpected();
      }
      if (!Array.isArray(list)) throw failure('http_bad', `Canvas sent something unexpected for ${place}`);
      for (const x of list) out.push(x);
      const next = nextPage(res.headers.get('link'));
      url = next ? new URL(next, base).href : null;
      // Easel reads this one address only; a list it cannot finish is kept as far as it was read,
      // and said, not cut short quietly.
      if (url && new URL(url).origin !== base) {
        out.cut = `Canvas sent the rest of ${place} from another address, so only the first part of it could be read`;
        break;
      }
    }
    return out;
  };
  const cutWarnings = (who, ...lists) => {
    for (const list of lists) if (list.cut) warnings.push(`${who}: ${list.cut}`);
  };

  // Keep only the fields the dashboard uses.
  const slimCourse = (c) => {
    const e = (c.enrollments || []).find((x) => x.type === 'student') || {};
    return {
      id: c.id,
      name: c.name,
      course_code: c.course_code,
      term: c.term ? { name: c.term.name } : null,
      apply_assignment_group_weights: c.apply_assignment_group_weights,
      score: e.computed_current_score,
      grade: e.computed_current_grade,
    };
  };
  const slimGroup = (g) => ({ id: g.id, name: g.name, group_weight: g.group_weight, rules: g.rules });
  const slimAssignment = (a) => {
    const s = a.submission || {};
    return {
      id: a.id,
      name: a.name,
      html_url: a.html_url,
      due_at: a.due_at,
      lock_at: a.lock_at,
      unlock_at: a.unlock_at,
      points_possible: a.points_possible,
      grading_type: a.grading_type,
      submission_types: a.submission_types,
      omit_from_final_grade: a.omit_from_final_grade,
      assignment_group_id: a.assignment_group_id,
      locked_for_user: a.locked_for_user,
      published: a.published,
      // The instructions and rubric, so the dashboard's chat can answer what an assignment asks for.
      // Canvas leaves the instructions out while an assignment is locked.
      description: keptInstructions(a.description, base, 12000),
      allowed_attempts: a.allowed_attempts,
      rubric: slimRubric(a.rubric),
      // Discussions with separate "first post" and "replies" deadlines. Which of the two is done is in
      // `subs` below: Canvas sends that part only when it is asked for by name.
      checkpoints: (a.checkpoints || []).map((c) => ({ tag: c.tag, due_at: c.due_at, points_possible: c.points_possible })),
      submission: {
        excused: s.excused,
        submitted_at: s.submitted_at,
        workflow_state: s.workflow_state,
        score: s.score,
        missing: s.missing,
        redo_request: s.redo_request,
        subs: (s.sub_assignment_submissions || []).map((x) => ({
          tag: x.sub_assignment_tag,
          submitted_at: x.submitted_at,
          workflow_state: x.workflow_state,
          score: x.score,
          excused: x.excused,
          missing: x.missing,
        })),
      },
    };
  };

  // A rubric that goes on past what is kept ends with a line that says so, like the instructions.
  const slimRubric = (rubric) => {
    const all = Array.isArray(rubric) ? rubric : [];
    const kept = all.slice(0, 20).map((r) => ({
      description: String(r.description || '').slice(0, 300),
      long_description: htmlToText(r.long_description, null, 1500),
      points: r.points,
      ratings: (Array.isArray(r.ratings) ? r.ratings : []).slice(0, 8).map((x) => ({
        description: String(x.description || '').slice(0, 300),
        long_description: htmlToText(x.long_description, null, 600),
        points: x.points,
      })),
    }));
    if (all.length > kept.length) {
      kept.push({ description: `The rubric goes on in Canvas. Easel kept only its first ${kept.length} of ${all.length} criteria.`, long_description: '', points: null, ratings: [] });
    }
    return kept;
  };

  const courses = await getAll('/api/v1/courses?enrollment_state=active&include[]=term&include[]=total_scores&per_page=100', true);
  const mine = courses.filter(
    (c) => !c.access_restricted_by_date && (c.enrollments || []).some((e) => e.type === 'student')
  );
  const warnings = [];
  cutWarnings('Classes', courses);
  const failed = []; // classes Canvas would not open this time; the dashboard keeps what it had
  const failedClasses = []; // the same, by name, so a class is not taken for new or gone because of it
  const snapshot = [];
  const ends = (err) => err.code === 'signed_out' || err.stopped; // nothing more is asked then
  // A few classes at a time: all of them at once can be more than Canvas lets one browser ask.
  let next = 0;
  let dropped = 0;
  let stopped = false;
  const reader = async () => {
    while (!stopped && next < mine.length) {
      const c = mine[next++];
      try {
        const [groups, as] = await Promise.all([
          getAll(`/api/v1/courses/${c.id}/assignment_groups?per_page=100`),
          getAll(`/api/v1/courses/${c.id}/assignments?include[]=submission&include[]=checkpoints&include[]=sub_assignment_submissions&per_page=100`),
        ]);
        cutWarnings(c.course_code || c.name, groups, as);
        snapshot.push({ c: slimCourse(c), groups: groups.map(slimGroup), as: as.map(slimAssignment) });
      } catch (err) {
        if (ends(err)) {
          stopped = true;
          throw err;
        }
        if (err.code === 'dropped') dropped++;
        warnings.push(`${c.course_code || c.name}: ${err.message}`);
        failed.push(c.id);
        failedClasses.push({ id: c.id, code: c.course_code || c.name, name: c.name });
      }
    }
  };
  await Promise.all([reader(), reader(), reader()]);
  // Not one class came through: the connection went, and nothing was read that could be called up to date.
  if (dropped && dropped === mine.length) throw unreachable();
  snapshot.sort((a, b) => mine.findIndex((c) => c.id === a.c.id) - mine.findIndex((c) => c.id === b.c.id));

  // Beyond the assignment list: what instructors announced, and what is on the
  // course calendars. Canvas takes at most 10 courses per request.
  const day = 24 * 3600 * 1000;
  const iso = (ms) => new Date(ms).toISOString();
  const announcements = [];
  const events = [];
  // The classes whose announcements or calendar could not be read: they keep what the last sync had.
  const failedAnnouncements = [];
  const failedEvents = [];
  // One list for a group of classes: path(codes) is its address, take(entry) keeps what came.
  // Resolves the classes that could not be read. Where Canvas refuses the whole group, because of one
  // class in it that keeps the list to itself, the classes are asked one by one, and one that is
  // refused by itself simply has nothing to show.
  const readGroup = async (what, group, path, take) => {
    // Resolves null once read, or what went wrong.
    const read = async (ids) => {
      try {
        const list = await getAll(path(ids.map((id) => `context_codes[]=course_${id}`).join('&')));
        cutWarnings(what, list);
        list.forEach(take);
        return null;
      } catch (err) {
        if (ends(err)) throw err;
        return err;
      }
    };
    const whole = await read(group);
    if (!whole || (whole.refused && group.length === 1)) return [];
    if (whole.refused) {
      const alone = [];
      for (const id of group) alone.push({ id, err: await read([id]) });
      if (alone.some(({ err }) => !err || !err.refused)) {
        const lost = alone.filter(({ err }) => err && !err.refused);
        if (lost.length) warnings.push(`${what}: ${lost[0].err.message}`);
        return lost.map(({ id }) => id);
      }
    }
    warnings.push(`${what}: ${whole.message}`);
    return group;
  };
  for (let i = 0; i < mine.length; i += 10) {
    const group = mine.slice(i, i + 10).map((c) => c.id);
    failedAnnouncements.push(...await readGroup('Announcements', group,
      (codes) => `/api/v1/announcements?${codes}&start_date=${iso(Date.now() - 21 * day)}&end_date=${iso(Date.now() + day)}&active_only=true&per_page=50`,
      (a) => announcements.push({
        id: a.id,
        context_code: a.context_code,
        title: a.title,
        posted_at: a.posted_at || a.created_at,
        html_url: a.html_url,
        text: htmlToText(a.message, null, 6000),
      })));
    failedEvents.push(...await readGroup('Calendar', group,
      (codes) => `/api/v1/calendar_events?type=event&${codes}&start_date=${iso(Date.now() - day)}&end_date=${iso(Date.now() + 180 * day)}&per_page=100`,
      (e) => events.push({
        id: e.id,
        context_code: e.context_code,
        title: e.title,
        start_at: e.start_at,
        all_day: e.all_day,
        all_day_date: e.all_day_date,
        html_url: e.html_url,
      })));
  }
  // `canvas` says where this was read, so it is never kept under an address changed meanwhile.
  // `cut`: the list of classes broke off, so a class that is missing from it may still be one.
  return { canvas: base, snapshot, announcements, events, warnings, cut: Boolean(courses.cut), failed, failedClasses, failedAnnouncements, failedEvents };
}

// Reads one class's syllabus: the Canvas syllabus page, any page called
// "syllabus" in the modules, and the files those link to (PDF, Word, ...).
// `want.have` maps file id -> the version the dashboard already holds, so an
// unchanged file is not downloaded again. A downloaded file comes back as it is, in `bytes`.
// What comes back tells "not there" from "could not be asked": `unread` is true when the front page,
// the modules or a page did not answer this time, so that nothing held of them is taken for gone.
// When the class itself did not answer nothing else is asked, and `bodyText` is null.
// options.reader: a canvasReader() to share with the materials reader that follows.
async function collectSyllabus(base, want, options = {}) {
  const before = options.before || canvasWait;
  const reader = options.reader || canvasReader(base);
  const getJson = async (path) => {
    const answer = await reader.get(base + path, before);
    return answer && answer.body;
  };
  let unread = false;
  // One of the parts a syllabus can be in.
  const getPart = async (url) => {
    const answer = await reader.get(url, before, true);
    if (!answer) unread = true;
    return answer || { body: null, link: '' };
  };
  const cid = want.courseId;
  const have = want.have || {};
  const candidates = new Map(); // file id -> { label, named: whether it says "syllabus" }
  const linksIn = (html, mustMentionSyllabus) => {
    const all = String(html || '');
    htmlLinks(all.slice(0, all.lastIndexOf('>') + 1), ({ href, inner }) => {
      const file = /\/files\/(\d+)/.exec(href);
      if (!file) return;
      const label = htmlToText(inner, null, 300);
      const named = /syllabus/i.test(label + ' ' + href);
      if (mustMentionSyllabus && !named) return;
      if (!candidates.has(file[1])) candidates.set(file[1], { label, named });
    });
  };

  const course = await getJson(`/api/v1/courses/${cid}?include[]=syllabus_body`);
  if (!course) return { courseId: cid, bodyText: null, pages: [], files: [], unread: true };
  linksIn(course.syllabus_body, false);
  const { body: front } = await getPart(`${base}/api/v1/courses/${cid}/front_page`);
  if (front) linksIn(front.body, true);

  const pages = [];
  // The modules, up to 200 of them, as the materials reader goes, and asked for in its words: it is
  // given the same answer.
  const modules = [];
  for (let url = `${base}/api/v1/courses/${cid}/modules?include[]=items&include[]=content_details&per_page=50`, n = 0; url && n < 4; n++) {
    const { body: list, link } = await getPart(url);
    // A list that breaks off after its first page was not read to its end.
    if (!Array.isArray(list)) {
      if (list || n) unread = true;
      break;
    }
    modules.push(...list);
    const next = nextPage(link);
    url = next && new URL(next, base).origin === base ? new URL(next, base).href : null;
  }
  for (const mod of modules) {
    for (const item of mod.items || []) {
      if (!/syllabus/i.test(item.title || '')) continue;
      if (item.type === 'File' && item.content_id) candidates.set(String(item.content_id), { label: item.title, named: true });
      if (item.type === 'Page' && item.page_url && pages.length < 3) {
        const { body: page } = await getPart(`${base}/api/v1/courses/${cid}/pages/${encodeURIComponent(item.page_url)}`);
        if (page) {
          pages.push({ slug: String(item.page_url), title: String(page.title || item.title), text: htmlToText(page.body, base, 200000) });
          linksIn(page.body, false);
        }
      }
    }
  }

  const READABLE = /\.(pdf|docx?|rtf|txt|html?)$/i;
  const MAX_BYTES = 15 * 1024 * 1024;
  const files = [];
  // Five files at most. Where there are more links than that, those that say "syllabus" go first,
  // so a syllabus file in the modules is not crowded out by other links on the syllabus page.
  let tried = [...candidates];
  if (tried.length > 5) {
    const chosen = new Set([...tried.filter(([, c]) => c.named), ...tried.filter(([, c]) => !c.named)].slice(0, 5).map(([fid]) => fid));
    tried = tried.filter(([fid]) => chosen.has(fid));
  }
  const NO_ADDRESS = 'Canvas gave no link for it';
  // One file from one address, as bytes. Throws with `why` in a few words, or `tooLarge`.
  const download = async (address, name) => {
    const fail = (why, more) => Object.assign(new Error(why), { why }, more);
    if (!address) throw fail(NO_ADDRESS);
    // Same rule as for assignment files: only Canvas itself or its file servers.
    const from = new URL(address, base);
    if (from.protocol !== 'https:' || !(from.origin === base || from.hostname.endsWith('.inscloudgate.net'))) throw fail('it’s stored outside Canvas');
    // A whole file may take longer than one answer of Canvas.
    const res = await fetch(from.href, { credentials: 'include', signal: await before(3 * CANVAS_WAIT_MS) });
    if (!res.ok) throw fail(`Canvas answered ${res.status}`);
    // Counted as it arrives: the size Canvas states is not taken on trust.
    const parts = [];
    let size = 0;
    const stream = res.body && res.body.getReader ? res.body.getReader() : null;
    for (;;) {
      const { done, value } = stream ? await stream.read() : { done: parts.length > 0, value: new Uint8Array(await res.arrayBuffer()) };
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) {
        if (stream) stream.cancel().catch(() => {});
        throw fail('too large', { tooLarge: true });
      }
      parts.push(value);
      if (!stream) break;
    }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const part of parts) {
      bytes.set(part, at);
      at += part.length;
    }
    // A sign-in page or an error sent in place of the file is not the file: a PDF or a Word file
    // has to begin like one, and nothing but a web page may be one. A Word file with a password
    // begins like the old formats (D0 CF 11 E0): it is the file, and file-text.js says what is wrong with it.
    const head = String.fromCharCode.apply(null, bytes.subarray(0, 1024));
    const first = bytes.find((b) => b > 32);
    const page = /text\/html/i.test(res.headers.get('content-type') || '') || first === 0x3c;
    const wrong = /\.pdf$/i.test(name) ? !head.includes('%PDF') : /\.docx$/i.test(name) ? !/^(PK|\xd0\xcf\x11\xe0)/.test(head) : !/\.(html?|txt)$/i.test(name) && page;
    if (wrong) throw fail(page ? 'Canvas sent a web page in its place' : 'Canvas sent something else in its place');
    return bytes;
  };
  for (const [fid, { label }] of tried) {
    const meta = await getJson(`/api/v1/courses/${cid}/files/${fid}`);
    if (!meta) {
      files.push({ id: fid, name: label || 'file', error: 'Couldn’t open this file in Canvas.', retry: true });
      continue;
    }
    const entry = { id: fid, name: String(meta.display_name || label || 'file'), size: meta.size, updatedAt: meta.updated_at };
    if (have[fid] === meta.updated_at) {
      files.push(entry); // unchanged; the dashboard keeps the text it already has
      continue;
    }
    if (!READABLE.test(entry.name)) entry.error = 'Not a document type Easel can read.';
    else if (meta.size > MAX_BYTES) entry.error = 'The file is larger than 15 MB.';
    // Locked for this student in Canvas (by a date, or until a module is done): no address is given for it.
    else if (meta.locked_for_user && !meta.url) entry.error = 'The file is locked in Canvas.';
    else {
      // Three ways to the same file, tried in turn until one hands it over: the address Canvas gives
      // with the file, the one behind Canvas's own Download button, and the one it makes for previews.
      const routes = [
        async () => meta.url,
        async () => `${base}/courses/${cid}/files/${fid}/download?download_frd=1`,
        async () => (await getJson(`/api/v1/files/${fid}/public_url`) || {}).public_url,
      ];
      const whys = [];
      for (const route of routes) {
        try {
          entry.bytes = await download(await route(), entry.name);
          break;
        } catch (err) {
          const why = err && err.why ? err.why : err && err.name === 'TimeoutError' ? 'it took too long' : 'the connection failed';
          if (!whys.includes(why)) whys.push(why);
          // No other way makes the file smaller, and one that ran out of time is not waited for twice more.
          if ((err && err.tooLarge) || why === 'it took too long') break;
        }
      }
      if (!entry.bytes) {
        if (whys.includes('too large')) entry.error = 'The file is larger than 15 MB.';
        else {
          // Why, in a few words, so a file that will not come can be told from one that is not there.
          // The reason is a sentence of its own, after the opening.
          const why = whys.find((w) => w !== NO_ADDRESS) || NO_ADDRESS;
          entry.error = `Couldn’t download the file. ${why.charAt(0).toUpperCase()}${why.slice(1)}.`;
          entry.retry = true; // tried again soon, not only with the daily check (see syllabusWanted)
        }
      }
    }
    files.push(entry);
  }

  // Links keep their address: a syllabus page is often only "The syllabus is here", with a link.
  const bodyText = htmlToText(course.syllabus_body, base, 200000);
  return { courseId: cid, bodyText, pages, files, unread };
}

if (typeof module !== 'undefined') module.exports = { htmlToText, collectSnapshot, collectSyllabus, canvasJson, canvasReader, canvasSaysNo, decodeEntities, nextPage };
else Object.assign(globalThis, { htmlToText, collectSnapshot, collectSyllabus, canvasJson, canvasReader, canvasSaysNo, decodeEntities, nextPage }); // for the background script, which is a module
