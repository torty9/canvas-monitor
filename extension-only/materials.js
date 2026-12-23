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

// A class's number for an address, or null. One too long for a number is text (see lib/raw.js).
const classNumber = (id) => {
  const n = Number(id);
  if (Number.isSafeInteger(n)) return n > 0 ? n : null;
  return typeof id === 'string' && /^\d{16,20}$/.test(id) ? id : null;
};

// What Canvas says a file is, as this reader hands it on. The type is for a file whose name has
// lost its extension.
function fileAbout(meta) {
  return { name: String(meta.display_name || meta.filename || 'file').slice(0, 300), size: Number(meta.size) || 0, updatedAt: meta.updated_at || null,
    locked: Boolean(meta.locked_for_user || meta.hidden_for_user), type: String(meta['content-type'] || '').slice(0, 120) || null,
    url: typeof meta.url === 'string' ? meta.url : null };
}

// Everything in one class except the files' contents, which fetchCourseFile() brings one at a time.
// `want.linked` lists files that assignment instructions link to: [{ id, from }].
// `want.held` is what was kept of the class's pages last time (the record's `pages`): a page that
// has not changed in Canvas since is handed on as it was, and not asked for again.
// What comes back says what Canvas could not be asked about this time (a failed request, a
// timeout, a list cut off part-way), so that only that is kept from the last look:
//   failed       whole lists: 'modules', 'announcements'
//   unreadPages  the slugs of single pages ('' for the front page)
//   a file's `unreachable`, for one file.
// What Canvas answered with "no" or "nothing" is not in any of them.
// A file's `url` is where it can be downloaded for the next few minutes: for fetchCourseFile(), not to be kept.
// options.before(ms): asked before every request, as in lib/canvas.js.
async function collectMaterials(base, want, options = {}) {
  const before = options.before || ((ms) => AbortSignal.timeout(ms));
  const cid = classNumber(want.courseId);
  if (!cid) throw new Error('Invalid class.');
  const warnings = [];
  const failed = new Set();
  // Resolves { body, link }; { body: null } when Canvas says there is nothing there for the
  // student; null when it could not be asked.
  // options.reader (canvasReader in lib/canvas.js) answers the same way, and holds what the syllabus reader was just told.
  const { canvasSaysNo, nextPage } = typeof module !== 'undefined' ? require('./lib/canvas') : globalThis;
  const ask = options.reader ? (url) => options.reader.get(url, before) : async (url) => {
    try {
      if (new URL(url).origin !== base) return null;
      const res = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' }, signal: await before(20000) });
      if (await canvasSaysNo(res, true)) return { body: null, link: '' };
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
      url = nextPage(r.link);
    }
    return out.slice(0, max);
  };
  // The class's own list of its files or pages tells of a hundred in one answer, with the time each
  // last changed. Resolves Map(id -> entry) for those of `ids` that were found in it. Schools may hide these
  // lists from students (Canvas says no), and a list leaves out what a student only reaches by its
  // link: whoever asks here asks for the missing ones by themselves. The list is not opened for one or
  // two, and a long one is not read to its end for the last few.
  const lookUp = async (path, idOf, ids) => {
    const found = new Map();
    const open = new Set(ids);
    let url = base + path;
    for (let n = 0; url && open.size > 2 + 6 * n; n++) {
      const r = await ask(url);
      if (!r || !Array.isArray(r.body)) break;
      for (const entry of r.body) {
        const id = entry && idOf(entry);
        if (open.delete(id)) found.set(id, entry);
      }
      url = nextPage(r.link);
    }
    return found;
  };
  const short = (v, n) => String(v == null ? '' : v).slice(0, n);

  const candidates = new Map(); // file id -> where it was found
  const addFile = (id, from) => { if (/^\d{1,20}$/.test(String(id)) && !candidates.has(String(id))) candidates.set(String(id), short(from, 200)); };

  // ----- modules, in Canvas order -----
  const modules = [];
  const pageSlugs = new Map(); // slug -> title
  const lockedItems = new Set(); // 'page rules', 'file 7': what the modules say is locked for the student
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
      if (item.locked || mod.state === 'locked') lockedItems.add(item.fileId ? `file ${item.fileId}` : `page ${item.page}`);
      if (it.type === 'ExternalUrl' && it.external_url) item.link = short(it.external_url, 500);
      items.push(item);
    }
    modules.push({ id: mod.id, name: short(mod.name, 300), unlockAt: mod.unlock_at || null, locked: mod.state === 'locked', items });
  }

  // ----- pages: the front page and every page that is a module item -----
  const pages = [];
  const unreadPages = [];
  const slugs = [...pageSlugs.keys()].slice(0, MATERIALS.pages);
  // The files a page links to are kept with it (`files`), because an unchanged page is not opened to
  // find them again. A page kept without them, by an older Easel, is read once more.
  const held = new Map((Array.isArray(want.held) ? want.held : []).filter((p) => p && p.updatedAt && Array.isArray(p.files)).map((p) => [p.slug, p]));
  const heldFront = [...held.values()].find((p) => p.front);
  const pageList = held.size ? await lookUp(`/api/v1/courses/${cid}/pages?per_page=100`, (p) => short(p.url, 200), [...slugs, ...(heldFront ? [heldFront.slug] : [])]) : new Map();
  const addPage = (page) => {
    pages.push(page);
    for (const id of page.files) addFile(id, `page “${short(page.title, 120)}”`);
  };
  // Whether the list settles this page: as it was last time, or locked for the student, if the
  // modules say so too. One that only the list calls locked is asked for, and so is a file below:
  // that costs a request, and taking it at its word could cost a page the student can open.
  const settled = (slug, front) => {
    const now = pageList.get(slug);
    if (!now) return false;
    if (now.locked_for_user) return lockedItems.has(`page ${slug}`);
    const was = held.get(slug);
    if (!was || was.updatedAt !== now.updated_at) return false;
    const page = { ...was, title: short(now.title || was.title, 300) };
    if (front) page.front = true;
    else delete page.front;
    addPage(page);
    return true;
  };
  const readPage = async (path, slug) => {
    const r = await ask(base + path);
    if (!r) { unreadPages.push(slug || ''); return; }
    const p = r.body;
    if (!p || p.locked_for_user || !p.body) return;
    addPage({ slug: short(slug || p.url, 200), title: short(p.title, 300), updatedAt: p.updated_at || null, url: short(p.html_url, 500) || null,
      text: assignmentText(p.body, base).slice(0, 100000), files: [...new Set(materialFileLinks(p.body, base).map((f) => f.id))], ...(slug ? {} : { front: true }) });
  };
  // Which page is the front page can change without the page changing: the list says that too.
  const frontNow = heldFront && pageList.get(heldFront.slug);
  if (!(frontNow && frontNow.front_page === true && settled(heldFront.slug, true))) await readPage(`/api/v1/courses/${cid}/front_page`, null);
  for (const slug of slugs) {
    if (pages.some((p) => p.slug === slug) || settled(slug)) continue;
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
  const told = new Map();
  for (const [id, meta] of await lookUp(`/api/v1/courses/${cid}/files?per_page=100`, (f) => String(f.id), ids)) {
    if (!fileAbout(meta).locked || lockedItems.has(`file ${id}`)) told.set(id, { body: meta });
  }
  // Whatever the list did not tell of is asked for by itself.
  const alone = ids.filter((id) => !told.has(id));
  for (let i = 0; i < alone.length; i += 6) {
    await Promise.all(alone.slice(i, i + 6).map(async (id) => told.set(id, await ask(`${base}/api/v1/courses/${cid}/files/${id}`))));
  }
  const files = ids.map((id) => {
    const asked = told.get(id);
    // unreachable: Canvas could not be asked, so what was known of the file stays as it was.
    if (!asked || !asked.body) return { id, name: 'file', from: candidates.get(id), error: 'Couldn’t open this file in Canvas.', ...(asked ? {} : { unreachable: true }) };
    return { id, from: candidates.get(id), ...fileAbout(asked.body) };
  });
  if (files.some((f) => f.unreachable)) warnings.push('Couldn’t open some files of this class in Canvas.');

  return { courseId: cid, collectedAt: new Date().toISOString(), modules, pages, announcements, files, warnings, failed: [...failed], unreadPages };
}

// A file's bytes, counted as they arrive: the size Canvas states is not taken on trust. null when
// there are more than `most`.
async function bytesUpTo(res, most) {
  const stream = res.body && res.body.getReader ? res.body.getReader() : null;
  if (!stream) {
    const whole = new Uint8Array(await res.arrayBuffer());
    return whole.length > most ? null : whole;
  }
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await stream.read();
    if (done) break;
    size += value.length;
    if (size > most) {
      stream.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

// One course file, its contents as they are in `bytes`.
// options.known: the file as collectMaterials() has just described it. Its download address is
// used while it lasts, and Canvas is asked about the file again only when that fails.
// Only from Canvas itself or its file servers.
async function fetchCourseFile(base, courseId, fileId, options = {}) {
  const cid = classNumber(courseId);
  const id = String(fileId);
  const out = { courseId: cid, id };
  // What Canvas says about the file (locked, too large, not there) is an answer. Anything else
  // (signed out, down, too slow) is marked `unreachable`: that try does not count against the
  // file once Canvas is back.
  const answer = (message, more) => Object.assign(new Error(message), { answer: true }, more);
  const before = options.before || ((ms) => AbortSignal.timeout(ms));
  const { canvasSaysNo } = typeof module !== 'undefined' ? require('./lib/canvas') : globalThis;
  const describe = async () => {
    const res = await fetch(`${base}/api/v1/courses/${cid}/files/${id}`, { credentials: 'include', headers: { Accept: 'application/json' }, signal: await before(20000) });
    if (!res.ok) throw (await canvasSaysNo(res, true) ? answer : Error)('Couldn’t open this file in Canvas.');
    return fileAbout(await res.json());
  };
  // `final`: about the file itself, so a new address would not change it.
  const final = { final: true };
  const download = async (about) => {
    Object.assign(out, { name: about.name, size: about.size, updatedAt: about.updatedAt, type: about.type });
    if (about.locked) throw answer('The file is locked in Canvas.', final);
    if (about.size > MATERIALS.fileBytes) throw answer('The file is larger than 25 MB.', final);
    if (!about.url) throw new Error('Couldn’t open this file in Canvas.');
    const from = new URL(about.url);
    if (from.protocol !== 'https:' || !(from.origin === base || from.hostname.endsWith('.inscloudgate.net'))) throw answer('The file is stored outside Canvas.', final);
    const res = await fetch(from.href, { credentials: 'include', signal: await before(60000) });
    if (!res.ok || (/text\/html/i.test(res.headers.get('content-type') || '') && !/\.html?$/i.test(about.name))) {
      throw (await canvasSaysNo(res) ? answer : Error)('Canvas sent an error or a sign-in page instead of the file.');
    }
    const bytes = await bytesUpTo(res, MATERIALS.fileBytes);
    if (!bytes) throw answer('The file is larger than 25 MB.', final);
    return bytes;
  };
  try {
    if (!cid || !/^\d{1,20}$/.test(id)) throw answer('Invalid file.');
    let bytes = null;
    if (options.known && options.known.url) {
      try {
        bytes = await download(options.known);
      } catch (err) {
        // The address may have run out: asked for a new one below. A download that took too long is not waited for twice.
        if (err && (err.final || err.name === 'TimeoutError')) throw err;
      }
    }
    out.bytes = bytes || await download(await describe());
  } catch (err) {
    out.error = String((err && err.message) || 'Couldn’t download the file.').slice(0, 200);
    if (!(err && err.answer)) out.unreachable = true;
  }
  return out;
}

if (typeof module !== 'undefined') module.exports = { collectMaterials, fetchCourseFile, materialFileLinks };
else Object.assign(globalThis, { collectMaterials, fetchCourseFile, materialFileLinks });
