// Course materials reader: a class's modules, the pages and files in them, and every
// announcement of the term. GET-only, with the existing Canvas login. Loaded after
// assignment.js (it uses assignmentText and assignmentLinks), and by the Node tests.
// What it brings is kept by lib/materials-store.js.
const MATERIALS = { modules: 200, items: 2000, pages: 40, files: 200, announcements: 200, fileBytes: 25 * 1024 * 1024 };

// Canvas file ids linked from a piece of course HTML.
function materialFileLinks(html, base) {
  const out = [];
  for (const link of assignmentLinks(html, base)) {
    const url = new URL(link.url);
    const m = url.origin === base && /\/files\/(\d+)(?:\/|$)/.exec(url.pathname);
    if (m) out.push({ id: m[1], name: link.name });
  }
  return out;
}

// Whether an answer is Canvas saying no or "nothing there" to this one thing: a 404, a 403 that is
// not a rate limit, and a 401 that does not say the browser is signed out. Canvas answers 401 also
// to a signed-in student who may not open one page or file. Reads the body only for a 401 or 403.
async function canvasSaysNo(res) {
  if (res.status === 404) return true;
  if (res.status !== 401 && res.status !== 403) return false;
  let body = '';
  try {
    body = typeof res.text === 'function' ? await res.text() : JSON.stringify(await res.json());
  } catch { /* no body: decided by the status alone */ }
  if (res.status === 401) return !/unauthenticated|authorization required/i.test(body);
  const left = parseFloat(res.headers && res.headers.get ? res.headers.get('x-rate-limit-remaining') : '');
  return !/rate limit/i.test(body) && !(left <= 0);
}

// Everything in one class except the files' contents, which fetchCourseFile() brings one at a time.
// `want.linked` lists files that assignment instructions link to: [{ id, from }].
// What comes back says what Canvas could not be asked about this time (a failed request, a
// timeout, a list cut off part-way), so that only that is kept from the last look:
//   failed       whole lists: 'modules', 'announcements'
//   unreadPages  the slugs of single pages ('' for the front page)
//   a file's `unreachable`, for one file.
// What Canvas answered with "no" or "nothing" is not in any of them.
// options.before(ms): asked before every request, as in lib/canvas.js.
async function collectMaterials(base, want, options = {}) {
  const before = options.before || ((ms) => AbortSignal.timeout(ms));
  const cid = Number(want.courseId);
  if (!Number.isSafeInteger(cid) || cid <= 0) throw new Error('Invalid class.');
  const warnings = [];
  const failed = new Set();
  // Resolves { body, link }; { body: null } when Canvas says there is nothing there for the
  // student; null when it could not be asked.
  const ask = async (url) => {
    try {
      if (new URL(url).origin !== base) return null;
      const res = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' }, signal: await before(20000) });
      if (await canvasSaysNo(res)) return { body: null, link: '' };
      if (!res.ok || (res.url && new URL(res.url).origin !== base)) return null;
      return { body: await res.json(), link: res.headers.get('link') || '' };
    } catch {
      return null;
    }
  };
  // A list that stops part-way through its pages counts as not read; what came is handed on.
  const getAll = async (path, max, part) => {
    const out = [];
    let url = base + path;
    while (url && out.length < max) {
      const r = await ask(url);
      if (!r || (r.body != null && !Array.isArray(r.body)) || (r.body == null && out.length)) { failed.add(part); return out; }
      if (r.body == null) return null;
      out.push(...r.body);
      const next = r.link.split(',').find((p) => p.includes('rel="next"'));
      const to = next && /<([^>]+)>/.exec(next);
      url = to ? to[1] : null;
    }
    return out.slice(0, max);
  };
  const short = (v, n) => String(v == null ? '' : v).slice(0, n);

  const candidates = new Map(); // file id -> where it was found
  const addFile = (id, from) => { if (/^\d{1,20}$/.test(String(id)) && !candidates.has(String(id))) candidates.set(String(id), short(from, 200)); };

  // ----- modules, in Canvas order -----
  const modules = [];
  const pageSlugs = new Map(); // slug -> title
  const rawModules = await getAll(`/api/v1/courses/${cid}/modules?include[]=items&include[]=content_details&per_page=50`, MATERIALS.modules, 'modules');
  if (!rawModules || failed.has('modules')) warnings.push('Couldn’t read the modules of this class.');
  let itemCount = 0;
  for (const mod of rawModules || []) {
    // Canvas leaves the items out of long modules; ask for them separately.
    const rawItems = Array.isArray(mod.items) ? mod.items
      : (await getAll(`/api/v1/courses/${cid}/modules/${mod.id}/items?include[]=content_details&per_page=100`, 300, 'modules')) || [];
    const items = [];
    for (const it of rawItems) {
      if (++itemCount > MATERIALS.items) break;
      const d = it.content_details || {};
      const item = { type: short(it.type, 30), title: short(it.title, 300), indent: Number(it.indent) || 0, url: short(it.html_url, 500) || null };
      if (d.due_at) item.due = d.due_at;
      if (Number.isFinite(d.points_possible)) item.points = d.points_possible;
      if (d.locked_for_user) item.locked = true;
      if (d.unlock_at) item.unlockAt = d.unlock_at;
      if (it.type === 'File' && it.content_id) { item.fileId = String(it.content_id); addFile(it.content_id, `module “${short(mod.name, 120)}”`); }
      if (it.type === 'Page' && it.page_url) { item.page = short(it.page_url, 200); pageSlugs.set(item.page, item.title); }
      if (it.type === 'ExternalUrl' && it.external_url) item.link = short(it.external_url, 500);
      items.push(item);
    }
    modules.push({ id: mod.id, name: short(mod.name, 300), unlockAt: mod.unlock_at || null, locked: mod.state === 'locked', items });
  }

  // ----- pages: the front page and every page that is a module item -----
  const pages = [];
  const unreadPages = [];
  const readPage = async (path, slug) => {
    const r = await ask(base + path);
    if (!r) { unreadPages.push(slug || ''); return; }
    const p = r.body;
    if (!p || p.locked_for_user || !p.body) return;
    pages.push({ slug: short(slug || p.url, 200), title: short(p.title, 300), updatedAt: p.updated_at || null, url: short(p.html_url, 500) || null,
      text: assignmentText(p.body, base).slice(0, 100000), ...(slug ? {} : { front: true }) });
    for (const f of materialFileLinks(p.body, base)) addFile(f.id, `page “${short(p.title, 120)}”`);
  };
  await readPage(`/api/v1/courses/${cid}/front_page`, null);
  for (const slug of [...pageSlugs.keys()].slice(0, MATERIALS.pages)) {
    if (pages.some((p) => p.slug === slug)) continue;
    await readPage(`/api/v1/courses/${cid}/pages/${encodeURIComponent(slug)}`, slug);
  }
  if (unreadPages.length) warnings.push('Couldn’t read some pages of this class.');
  if (pageSlugs.size > MATERIALS.pages) warnings.push(`Only the first ${MATERIALS.pages} of ${pageSlugs.size} pages were read.`);

  // ----- every announcement since the term began (the regular sync only keeps three weeks) -----
  const day = 24 * 3600 * 1000;
  const iso = (ms) => new Date(ms).toISOString();
  const announcements = [];
  const anns = await getAll(
    `/api/v1/announcements?context_codes[]=course_${cid}&start_date=${iso(Date.now() - 200 * day)}&end_date=${iso(Date.now() + day)}&active_only=true&per_page=50`,
    MATERIALS.announcements, 'announcements');
  if (!anns || failed.has('announcements')) warnings.push('Couldn’t read the announcements of this class.');
  for (const a of anns || []) {
    announcements.push({ id: a.id, title: short(a.title, 300), postedAt: a.posted_at || a.created_at || null, url: short(a.html_url, 500) || null,
      text: assignmentText(a.message, base).slice(0, 12000) });
    for (const f of materialFileLinks(a.message, base)) addFile(f.id, `announcement “${short(a.title, 120)}”`);
  }

  for (const f of (Array.isArray(want.linked) ? want.linked : []).slice(0, 100)) addFile(f.id, f.from);

  // ----- what each file is (its contents come later, only for the ones worth reading) -----
  const ids = [...candidates.keys()].slice(0, MATERIALS.files);
  if (candidates.size > MATERIALS.files) warnings.push(`Only the first ${MATERIALS.files} of ${candidates.size} files were looked at.`);
  const files = [];
  for (let i = 0; i < ids.length; i += 6) {
    files.push(...await Promise.all(ids.slice(i, i + 6).map(async (id) => {
      const asked = await ask(`${base}/api/v1/courses/${cid}/files/${id}`);
      const meta = asked && asked.body;
      // unreachable: Canvas could not be asked, so what was known of the file stays as it was.
      if (!meta) return { id, name: 'file', from: candidates.get(id), error: 'Couldn’t open this file in Canvas.', ...(asked ? {} : { unreachable: true }) };
      // The type Canvas states, for a file whose name has lost its extension.
      return { id, name: short(meta.display_name || meta.filename || 'file', 300), size: Number(meta.size) || 0, updatedAt: meta.updated_at || null,
        locked: Boolean(meta.locked_for_user || meta.hidden_for_user), from: candidates.get(id), type: short(meta['content-type'], 120) || null };
    })));
  }
  if (files.some((f) => f.unreachable)) warnings.push('Couldn’t open some files of this class in Canvas.');

  return { courseId: cid, collectedAt: new Date().toISOString(), modules, pages, announcements, files, warnings, failed: [...failed], unreadPages };
}

// One course file's bytes, base64 in `data`; with
// options.bytes they come back as they are, in `bytes`, for a reader in the same place.
// Only from Canvas itself or its file servers.
async function fetchCourseFile(base, courseId, fileId, options = {}) {
  const cid = Number(courseId);
  const id = String(fileId);
  const out = { courseId: cid, id };
  // What Canvas says about the file (locked, too large, not there) is an answer. Anything else
  // (signed out, down, too slow) is marked `unreachable`: that try does not count against the
  // file once Canvas is back.
  const answer = (message) => Object.assign(new Error(message), { answer: true });
  const before = options.before || ((ms) => AbortSignal.timeout(ms));
  try {
    if (!Number.isSafeInteger(cid) || !/^\d{1,20}$/.test(id)) throw answer('Invalid file.');
    const metaRes = await fetch(`${base}/api/v1/courses/${cid}/files/${id}`, { credentials: 'include', headers: { Accept: 'application/json' }, signal: await before(20000) });
    if (!metaRes.ok) throw (await canvasSaysNo(metaRes) ? answer : Error)('Couldn’t open this file in Canvas.');
    const meta = await metaRes.json();
    out.name = String(meta.display_name || meta.filename || 'file').slice(0, 300);
    out.size = Number(meta.size) || 0;
    out.updatedAt = meta.updated_at || null;
    out.type = String(meta['content-type'] || '').slice(0, 120) || null;
    if (meta.locked_for_user || meta.hidden_for_user) throw answer('The file is locked in Canvas.');
    if (out.size > MATERIALS.fileBytes) throw answer('The file is larger than 25 MB.');
    const download = new URL(meta.url);
    if (download.protocol !== 'https:' || !(download.origin === base || download.hostname.endsWith('.inscloudgate.net'))) throw answer('The file is stored outside Canvas.');
    const res = await fetch(download.href, { credentials: 'include', signal: await before(60000) });
    if (!res.ok || (/text\/html/i.test(res.headers.get('content-type') || '') && !/\.html?$/i.test(out.name))) {
      throw (await canvasSaysNo(res) ? answer : Error)('Canvas sent an error or a sign-in page instead of the file.');
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MATERIALS.fileBytes) throw answer('The file is larger than 25 MB.');
    if (options.bytes) out.bytes = bytes;
    else {
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      out.data = btoa(bin);
    }
  } catch (err) {
    out.error = String((err && err.message) || 'Couldn’t download the file.').slice(0, 200);
    if (!(err && err.answer)) out.unreachable = true;
  }
  return out;
}

if (typeof module !== 'undefined') module.exports = { collectMaterials, fetchCourseFile, materialFileLinks };
else Object.assign(globalThis, { collectMaterials, fetchCourseFile, materialFileLinks });
