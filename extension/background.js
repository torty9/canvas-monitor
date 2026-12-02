// Easel Sync: reads Canvas with the browser's existing login (GET only)
// and posts a trimmed snapshot to the dashboard running on this computer.
importScripts('assignment.js', 'materials.js');

const DASHBOARD = 'http://localhost:4747';
const PERIOD_MINUTES = 5;
const LAUNCHER = 'com.easel.launcher'; // the helper, registered with Chrome by `npm run setup`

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
// unchanged file is not downloaded again.
async function collectSyllabus(base, want) {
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
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        entry.data = btoa(bin);
      } catch {
        entry.error = 'Could not download the file.';
      }
    }
    files.push(entry);
  }

  return { courseId: cid, bodyText: htmlToText(course.syllabus_body).slice(0, 200000), pages, files };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// What the dashboard answers while it is running ({ ok, app, canvas }), or null when it is off.
async function ping() {
  try {
    const res = await fetch(DASHBOARD + '/api/ping', { cache: 'no-store' });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// An https address reduced to its origin, or null for anything else.
function canvasOrigin(address) {
  try {
    const url = new URL(address);
    return url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

// Which Canvas to read. The school's address is set in one place, the dashboard's .env,
// and the dashboard hands it over with every ping. `up` is what ping() answered.
async function canvasAddress(up) {
  if (up && up.canvas) return canvasOrigin(up.canvas);
  // A dashboard started before an update does not say it in the ping yet, but does in its data.
  try {
    return canvasOrigin((await (await fetch(DASHBOARD + '/api/data', { cache: 'no-store' })).json()).baseUrl);
  } catch {
    return null;
  }
}

// Addresses ending in instructure.com are allowed from the start (see manifest.json). A school
// with an address of its own (canvas.school.edu) is allowed once, from connect.html.
async function mayRead(canvas) {
  try {
    return await chrome.permissions.contains({ origins: [canvas + '/*'] });
  } catch {
    return false;
  }
}

// Why nothing can be read yet, as the error a sync reports; null when Canvas can be read.
async function notReadable(canvas) {
  if (!canvas) return { error: 'no_address', message: "Easel didn't say which Canvas to read. Restart Easel." };
  if (await mayRead(canvas)) return null;
  return { error: 'no_access', message: `Chrome hasn't allowed Easel to read ${new URL(canvas).host} yet. Click Easel's button in Chrome's toolbar to allow it.` };
}

// Starts the dashboard server through the helper if it is not already running. When that fails,
// `reason` is the code offline.html turns into the fix: 'helper' (not registered with Chrome, or
// registered for a folder or a Node that has moved since), 'start' (the server did not come up) or
// 'canvas' (no Canvas link yet). The helper answers before the server has read .env, so today a
// missing link arrives here as 'start'; 'canvas' is passed on for a helper that can tell.
async function ensureServer() {
  if (await ping()) return { ok: true };
  let answer;
  try {
    answer = await chrome.runtime.sendNativeMessage(LAUNCHER, { cmd: 'start' });
  } catch {
    return { ok: false, reason: 'helper' };
  }
  if (!answer || !answer.ok) return { ok: false, reason: answer && answer.reason === 'canvas' ? 'canvas' : 'start' };
  for (let i = 0; i < 40; i++) {
    if (await ping()) return { ok: true };
    await sleep(250);
  }
  return { ok: false, reason: 'start' };
}

let inFlight = null;

function sync() {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    // Easel only runs while its dashboard is open; when it is off there is nothing to do.
    const up = await ping();
    if (!up) {
      chrome.action.setBadgeText({ text: '' });
      chrome.action.setTitle({ title: 'Easel is off. Click to start it and open the dashboard.' });
      return { ok: false, off: true, error: 'Easel is off.' };
    }
    const canvas = await canvasAddress(up);
    let body = await notReadable(canvas);
    if (!body) {
      try {
        body = await collectSnapshot(canvas);
      } catch (err) {
        body = { error: err.code || 'failed', message: err.message };
      }
    }
    body.extensionVersion = chrome.runtime.getManifest().version;
    let result;
    try {
      const res = await fetch(DASHBOARD + '/api/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (body.error) result = { ok: false, error: body.message };
      else if (!res.ok) result = { ok: false, error: `The dashboard answered ${res.status}.` };
      else result = { ok: true, error: null };
      // The files on disk are newer than what Chrome has loaded: pick them up.
      const reply = await res.json().catch(() => null);
      if (res.ok && reply && reply.extensionVersion && reply.extensionVersion !== chrome.runtime.getManifest().version) {
        setTimeout(() => chrome.runtime.reload(), 500);
      } else if (res.ok && reply && Array.isArray(reply.needSyllabus)) {
        // New classes, and a daily re-check of the ones already logged.
        for (const want of reply.needSyllabus.slice(0, 4)) {
          const syllabus = await collectSyllabus(canvas, want).catch(() => null);
          if (!syllabus) continue;
          await fetch(DASHBOARD + '/api/syllabus', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(syllabus),
          }).catch(() => {});
        }
      }
      // Course materials (modules, pages, files) take minutes the first time, so they are read
      // after this sync has answered, not as part of it.
      const current = !(reply && reply.extensionVersion && reply.extensionVersion !== chrome.runtime.getManifest().version);
      if (res.ok && current && reply && Array.isArray(reply.needMaterials) && reply.needMaterials.length) readMaterials(canvas, reply.needMaterials);
    } catch {
      result = { ok: false, error: 'Easel stopped answering.' };
    }
    result.at = Date.now();
    await chrome.storage.local.set({ lastSync: result });
    chrome.action.setBadgeBackgroundColor({ color: '#c0392b' });
    chrome.action.setBadgeText({ text: result.ok ? '' : '!' });
    chrome.action.setTitle({
      title: result.ok ? 'Easel is on and up to date. Click to open the dashboard.' : `Easel: ${result.error}`,
    });
    return result;
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

// Reads what the dashboard asked for, one class after another, and hands each file over as soon
// as it is downloaded. Stops after four minutes; the next sync picks up where this one left off.
let materialsRun = null;
function readMaterials(canvas, wants) {
  if (materialsRun) return materialsRun;
  materialsRun = (async () => {
    const deadline = Date.now() + 4 * 60 * 1000;
    const post = async (path, body) => {
      const res = await fetch(DASHBOARD + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return res.ok ? res.json() : null;
    };
    for (const want of wants.slice(0, 20)) {
      if (Date.now() > deadline) break;
      // Either a list of files still missing, or the whole class from the top.
      let need = Array.isArray(want.files) ? want.files : null;
      if (!need) {
        const outline = await collectMaterials(canvas, want).catch(() => null);
        if (!outline) continue;
        const reply = await post('/api/materials', outline).catch(() => null);
        need = (reply && Array.isArray(reply.need) && reply.need) || [];
      }
      for (const id of need.slice(0, 200)) {
        if (Date.now() > deadline) break;
        const answer = await post('/api/material-file', await fetchCourseFile(canvas, want.courseId, id)).catch(() => null);
        if (!answer) break; // Easel was closed; stop reading
        await chrome.storage.local.set({ materialsAt: Date.now() }); // also tells Chrome this worker is still busy
      }
    }
  })().catch(() => {}).finally(() => {
    materialsRun = null;
  });
  return materialsRun;
}

function schedule() {
  chrome.alarms.create('sync', { periodInMinutes: PERIOD_MINUTES });
}

chrome.runtime.onInstalled.addListener(() => {
  schedule();
  sync();
});
chrome.runtime.onStartup.addListener(() => {
  schedule();
  sync();
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'sync') sync();
});
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id === chrome.runtime.id && msg?.type === 'assignment-materials') {
    // Only our localhost content script can request a collection. URLs are never supplied by the page.
    if (!sender.url || !['http://localhost:4747', 'http://127.0.0.1:4747'].includes(new URL(sender.url).origin)) return;
    (async () => {
      try {
        const canvas = await canvasAddress(await ping());
        const blocked = await notReadable(canvas);
        if (blocked) throw new Error(blocked.message);
        const packet = await collectAssignment(canvas, msg.courseId, msg.assignmentId);
        const res = await fetch(DASHBOARD + '/api/assignment-materials', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(packet), signal: AbortSignal.timeout(20000),
        });
        const answer = await res.json();
        if (!res.ok) throw new Error(answer.error || "Couldn't save this assignment's files.");
        sendResponse({ ok: true });
      } catch (e) { sendResponse({ ok: false, error: e.message }); }
    })();
    return true;
  }
  if (sender.id === chrome.runtime.id && msg?.type === 'start') {
    // "Try again" on offline.html does what the toolbar button does. Only that page may ask.
    if (!sender.tab || !String(sender.url || '').startsWith(chrome.runtime.getURL('offline.html'))) return;
    startAndOpen(sender.tab.id).then(sendResponse);
    return true;
  }
  if (sender.id !== chrome.runtime.id || !msg || msg.type !== 'sync') return;
  sync().then(sendResponse);
  return true; // answer asynchronously
});

// What the toolbar button does: starts Easel if it is off, then shows the dashboard. `fromTab` is
// the tab of offline.html when its "Try again" asked; it is used instead of opening another tab,
// and that page shows the reason itself when Easel still does not start.
async function startAndOpen(fromTab) {
  const show = (url) => (fromTab ? chrome.tabs.update(fromTab, { url }) : chrome.tabs.create({ url }));
  const up = await ensureServer();
  if (!up.ok) {
    if (!fromTab) show(chrome.runtime.getURL('offline.html') + '#' + up.reason);
    return up;
  }
  // A school whose Canvas is not at instructure.com has to be allowed once. Chrome only asks
  // from a click on a page, so that happens on connect.html, which then opens the dashboard.
  const canvas = await canvasAddress(await ping());
  if (canvas && !(await mayRead(canvas))) {
    show(chrome.runtime.getURL('connect.html'));
    return up;
  }
  // Reuse a dashboard tab that is already open (it may be showing an error from when Easel was off).
  const open = await chrome.tabs.query({ url: [DASHBOARD + '/*', 'http://127.0.0.1:4747/*'] }).catch(() => []);
  if (open.length) {
    await chrome.tabs.update(open[0].id, { active: true, url: DASHBOARD + '/' });
    chrome.windows.update(open[0].windowId, { focused: true });
    if (fromTab) chrome.tabs.remove(fromTab);
  } else {
    await show(DASHBOARD + '/');
  }
  sync();
  return up;
}
chrome.action.onClicked.addListener(() => startAndOpen());

// The preview of Easel without the local server (see standalone/worker.js). Not used by anything above.
importScripts('standalone/worker.js');
