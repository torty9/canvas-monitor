// The Canvas readers: what the student's classes hold right now (the snapshot), and one
// class's syllabus. GET only, with the login the browser already has; no access token.
//
// The extension-only Easel's own copy of these three functions from extension/background.js
// in the current Easel, which is left as it is. They use nothing but fetch: nothing of the
// extension's own and no address of any dashboard, so the background script, a page and
// the Node tests all run this same file. assignment.js and materials.js read one
// assignment's and one class's materials the same way.

// With `linkBase`, links are kept as "label (address)" so instructions can still point at a file or page.
function htmlToText(html, linkBase) {
  // Every tag ends in ">", so nothing after the last ">" can be markup. Keeping the tag patterns
  // off that tail stops them rescanning it once per "<" when the markup is cut off or broken.
  const all = String(html || '');
  const cut = all.lastIndexOf('>') + 1;
  let source = all.slice(0, cut).replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ');
  if (linkBase) {
    source = source.replace(/<a\b[^>]*?href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (all, href, inner) => {
      const url = href.startsWith('/') && !href.startsWith('//') ? linkBase + href : href;
      const label = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (!/^https?:\/\//i.test(url)) return label;
      return label && label !== url ? `${label} (${url})` : url;
    });
  }
  return (source.replace(/<(br|\/p|\/li|\/div|\/tr|\/h\d)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ') + all.slice(cut))
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

// These readers use nothing but fetch, so they can be exercised outside the extension.
async function collectSnapshot(base) {
  const getAll = async (path) => {
    let url = base + path;
    const out = [];
    while (url) {
      if (new URL(url).origin !== base) break;
      let res;
      try {
        res = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } });
      } catch {
        // A redirect to the login provider is blocked for us and surfaces here.
        const err = new Error('Could not reach Canvas, or Chrome is signed out of it.');
        err.code = 'unreachable';
        throw err;
      }
      if (res.status === 401 || (res.redirected && new URL(res.url).origin !== base)) {
        const err = new Error('Chrome is signed out of Canvas.');
        err.code = 'signed_out';
        throw err;
      }
      if (!res.ok) {
        const err = new Error(`Canvas answered ${res.status} for ${path.split('?')[0]}`);
        err.code = 'http_' + res.status;
        throw err;
      }
      out.push(...(await res.json()));
      const next = (res.headers.get('link') || '').split(',').find((p) => p.includes('rel="next"'));
      url = next ? next.match(/<([^>]+)>/)[1] : null;
    }
    return out;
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
      description: htmlToText(a.description, base).slice(0, 12000),
      allowed_attempts: a.allowed_attempts,
      rubric: (Array.isArray(a.rubric) ? a.rubric : []).slice(0, 20).map((r) => ({
        description: String(r.description || '').slice(0, 300),
        long_description: htmlToText(r.long_description).slice(0, 1500),
        points: r.points,
        ratings: (Array.isArray(r.ratings) ? r.ratings : []).slice(0, 8).map((x) => ({
          description: String(x.description || '').slice(0, 300),
          long_description: htmlToText(x.long_description).slice(0, 600),
          points: x.points,
        })),
      })),
      // Discussions with separate "first post" and "replies" deadlines.
      checkpoints: (a.checkpoints || []).map((c) => ({ tag: c.tag, due_at: c.due_at, points_possible: c.points_possible })),
      submission: {
        excused: s.excused,
        submitted_at: s.submitted_at,
        workflow_state: s.workflow_state,
        score: s.score,
        missing: s.missing,
        subs: (s.sub_assignment_submissions || []).map((x) => ({
          tag: x.sub_assignment_tag,
          submitted_at: x.submitted_at,
          workflow_state: x.workflow_state,
          score: x.score,
        })),
      },
    };
  };

  const courses = await getAll('/api/v1/courses?enrollment_state=active&include[]=term&include[]=total_scores&per_page=100');
  const mine = courses.filter(
    (c) => !c.access_restricted_by_date && (c.enrollments || []).some((e) => e.type === 'student')
  );
  const warnings = [];
  const failed = []; // classes Canvas would not open this time; the dashboard keeps what it had
  const snapshot = [];
  await Promise.all(
    mine.map(async (c) => {
      try {
        const [groups, as] = await Promise.all([
          getAll(`/api/v1/courses/${c.id}/assignment_groups?per_page=100`),
          getAll(`/api/v1/courses/${c.id}/assignments?include[]=submission&include[]=checkpoints&per_page=100`),
        ]);
        snapshot.push({ c: slimCourse(c), groups: groups.map(slimGroup), as: as.map(slimAssignment) });
      } catch (err) {
        if (err.code === 'signed_out' || err.code === 'unreachable') throw err;
        warnings.push(`${c.course_code || c.name}: ${err.message}`);
        failed.push(c.id);
      }
    })
  );
  snapshot.sort((a, b) => mine.findIndex((c) => c.id === a.c.id) - mine.findIndex((c) => c.id === b.c.id));

  // Beyond the assignment list: what instructors announced, and what is on the
  // course calendars. Canvas takes at most 10 courses per request.
  const day = 24 * 3600 * 1000;
  const iso = (ms) => new Date(ms).toISOString();
  const announcements = [];
  const events = [];
  for (let i = 0; i < mine.length; i += 10) {
    const codes = mine.slice(i, i + 10).map((c) => `context_codes[]=course_${c.id}`).join('&');
    try {
      const list = await getAll(
        `/api/v1/announcements?${codes}&start_date=${iso(Date.now() - 21 * day)}&end_date=${iso(Date.now() + day)}&active_only=true&per_page=50`
      );
      for (const a of list) {
        announcements.push({
          id: a.id,
          context_code: a.context_code,
          title: a.title,
          posted_at: a.posted_at || a.created_at,
          html_url: a.html_url,
          text: htmlToText(a.message).slice(0, 6000),
        });
      }
    } catch (err) {
      if (err.code === 'signed_out' || err.code === 'unreachable') throw err;
      warnings.push(`Announcements: ${err.message}`);
    }
    try {
      const list = await getAll(
        `/api/v1/calendar_events?type=event&${codes}&start_date=${iso(Date.now() - day)}&end_date=${iso(Date.now() + 180 * day)}&per_page=100`
      );
      for (const e of list) {
        events.push({
          id: e.id,
          context_code: e.context_code,
          title: e.title,
          start_at: e.start_at,
          all_day: e.all_day,
          html_url: e.html_url,
        });
      }
    } catch (err) {
      if (err.code === 'signed_out' || err.code === 'unreachable') throw err;
      warnings.push(`Calendar: ${err.message}`);
    }
  }
  return { snapshot, announcements, events, warnings, failed };
}

// Reads one class's syllabus: the Canvas syllabus page, any page called
// "syllabus" in the modules, and the files those link to (PDF, Word, ...).
// `want.have` maps file id -> the version the dashboard already holds, so an
// unchanged file is not downloaded again. A downloaded file comes back as base64 in
// `data`, as the current Easel posts it to its server; with options.bytes it comes back as it is, in
// `bytes`, for a reader in the same place.
async function collectSyllabus(base, want, options = {}) {
  const getJson = async (path) => {
    try {
      const res = await fetch(base + path, { credentials: 'include', headers: { Accept: 'application/json' } });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  };
  const cid = want.courseId;
  const have = want.have || {};
  const candidates = new Map(); // file id -> label
  const linksIn = (html, mustMentionSyllabus) => {
    const re = /<a\b[^>]*href="([^"]*\/files\/(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
    const all = String(html || '');
    const markup = all.slice(0, all.lastIndexOf('>') + 1); // nothing after the last ">" can be a link
    let m;
    while ((m = re.exec(markup))) {
      const label = htmlToText(m[3]);
      if (mustMentionSyllabus && !/syllabus/i.test(label + ' ' + m[1])) continue;
      if (!candidates.has(m[2])) candidates.set(m[2], label);
    }
  };

  const course = await getJson(`/api/v1/courses/${cid}?include[]=syllabus_body`);
  if (!course) return null;
  linksIn(course.syllabus_body, false);
  const front = await getJson(`/api/v1/courses/${cid}/front_page`);
  if (front) linksIn(front.body, true);

  const pages = [];
  const modules = (await getJson(`/api/v1/courses/${cid}/modules?include[]=items&per_page=50`)) || [];
  for (const mod of Array.isArray(modules) ? modules : []) {
    for (const item of mod.items || []) {
      if (!/syllabus/i.test(item.title || '')) continue;
      if (item.type === 'File' && item.content_id) candidates.set(String(item.content_id), item.title);
      if (item.type === 'Page' && item.page_url && pages.length < 3) {
        const page = await getJson(`/api/v1/courses/${cid}/pages/${encodeURIComponent(item.page_url)}`);
        if (page) {
          pages.push({ title: String(page.title || item.title), text: htmlToText(page.body).slice(0, 200000) });
          linksIn(page.body, false);
        }
      }
    }
  }

  const READABLE = /\.(pdf|docx?|rtf|txt|html?)$/i;
  const files = [];
  for (const [fid, label] of [...candidates].slice(0, 5)) {
    const meta = await getJson(`/api/v1/courses/${cid}/files/${fid}`);
    if (!meta) {
      files.push({ id: fid, name: label || 'file', error: 'Canvas would not open this file.' });
      continue;
    }
    const entry = { id: fid, name: String(meta.display_name || label || 'file'), size: meta.size, updatedAt: meta.updated_at };
    if (have[fid] === meta.updated_at) {
      files.push(entry); // unchanged; the dashboard keeps the text it already has
      continue;
    }
    if (!READABLE.test(entry.name)) entry.error = 'Not a document type this can read.';
    else if (meta.size > 15 * 1024 * 1024) entry.error = 'File is larger than 15 MB.';
    else {
      try {
        // Same rule as for assignment files: only Canvas itself or its file servers.
        const download = new URL(meta.url);
        if (download.protocol !== 'https:' || !(download.origin === base || download.hostname.endsWith('.inscloudgate.net'))) throw new Error('outside Canvas');
        const res = await fetch(download.href, { credentials: 'include' });
        if (!res.ok) throw new Error(String(res.status));
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (options.bytes) entry.bytes = bytes;
        else {
          let bin = '';
          for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
          entry.data = btoa(bin);
        }
      } catch {
        entry.error = 'Could not download the file.';
      }
    }
    files.push(entry);
  }

  return { courseId: cid, bodyText: htmlToText(course.syllabus_body).slice(0, 200000), pages, files };
}

if (typeof module !== 'undefined') module.exports = { htmlToText, collectSnapshot, collectSyllabus };
else Object.assign(globalThis, { htmlToText, collectSnapshot, collectSyllabus }); // for the background script, which is a module
