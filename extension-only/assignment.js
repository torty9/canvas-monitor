// On-demand assignment reader. GET-only, using the existing Canvas login.
// Also loaded by the Node tests; no browser globals are needed until called.
// Every tag ends in ">", so nothing after the last ">" can be markup. Keeping the tag patterns
// off that tail stops them rescanning it once per "<" when the markup is cut off or broken.
function splitMarkup(html) {
  const s = String(html || '');
  const cut = s.lastIndexOf('>') + 1;
  return [s.slice(0, cut), s.slice(cut)];
}

// More markup than this is never read: the text kept of any of it is far shorter.
const HTML_MAX = 1000000;

// Script and style blocks left out, found with one pass instead of a pattern that searches the
// rest of the text again from every "<style". A block that is never closed stays, as before.
function dropScripts(s) {
  const open = /<(script|style)\b[^<>]*>/gi;
  const unclosed = new Set();
  let out = '', at = 0, m;
  while ((m = open.exec(s))) {
    const name = m[1].toLowerCase();
    if (unclosed.has(name)) continue;
    const close = new RegExp(`</${name}>`, 'gi');
    close.lastIndex = open.lastIndex;
    if (!close.exec(s)) { unclosed.add(name); continue; }
    out += s.slice(at, m.index);
    at = open.lastIndex = close.lastIndex;
  }
  return out + s.slice(at);
}

function assignmentText(html, base) {
  const decode = (s) => String(s || '').replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n) => {
    const code = n[0].toLowerCase() === 'x' ? parseInt(n.slice(1), 16) : Number(n);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  }).replace(/&(amp|quot|apos|nbsp|lt|gt|rsquo|lsquo|rdquo|ldquo);/g,
    (_, n) => ({ amp: '&', quot: '"', apos: "'", nbsp: ' ', lt: '<', gt: '>', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' })[n]);
  // Far more markup than any instructions need is cut before the patterns run.
  let [s, tail] = splitMarkup(String(html || '').slice(0, HTML_MAX));
  s = dropScripts(s);
  // A link's text runs to its "</a>" and never across the start of another link. No tag pattern
  // here reaches past the next "<", so each looks at a stretch once and the time stays linear.
  s = s.replace(/<a\b[^<>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)')[^<>]*>((?:(?!<a\b)[\s\S])*?)<\/a>/gi, (_, dq, sq, label) => {
    try {
      const url = new URL(decode(dq ?? sq), base);
      return /^https?:$/.test(url.protocol) ? `${label} (${url.href})` : label;
    } catch { return label; }
  });
  s = s.replace(/<img\b[^<>]*>/gi, (tag) => {
    const src = /\bsrc\s*=\s*(["'])(.*?)\1/i.exec(tag);
    const alt = /\balt\s*=\s*(["'])(.*?)\1/i.exec(tag);
    try {
      const url = new URL(decode(src?.[2] || ''), base);
      return src && /^https?:$/.test(url.protocol) ? `\nImage: ${alt?.[2] || 'See attached image'} (${url.href})\n` : '';
    } catch { return ''; }
  });
  return decode(s.replace(/<(br|\/p|\/li|\/div|\/tr|\/h\d)\b[^<>]*>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' | ').replace(/<[^<>]+>/g, ' ') + tail)
    .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
}

// What something set into the instructions is called in the list of files, by its tag.
const EMBEDDED = { img: 'Embedded image', iframe: 'Embedded page', source: 'Embedded recording', video: 'Embedded recording', audio: 'Embedded recording' };

function assignmentLinks(html, base) {
  const links = new Map();
  const re = /<(a|img|iframe|source|video|audio)\b[^<>]*?\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')[^<>]*>/gi;
  const [markup] = splitMarkup(String(html || '').slice(0, HTML_MAX));
  for (const m of markup.matchAll(re)) {
    try {
      const href = (m[2] ?? m[3]).replace(/&amp;/g, '&');
      if (href.startsWith('#')) continue;
      const url = new URL(href, base);
      if (!/^https?:$/.test(url.protocol)) continue;
      let label = EMBEDDED[m[1].toLowerCase()] || '';
      if (m[1].toLowerCase() === 'a') {
        // Look for the end of the link nearby, not through the whole rest of the page for every link.
        const after = markup.slice(m.index + m[0].length, m.index + m[0].length + 5000);
        const close = after.search(/<\/a>/i);
        label = close < 0 ? '' : assignmentText(after.slice(0, close), base);
      }
      links.set(url.href, { url: url.href, name: label || url.pathname.split('/').pop() || 'Link' });
    } catch { /* not a web resource */ }
  }
  return [...links.values()];
}

// options.before(ms): asked before every request, as in lib/canvas.js.
async function collectAssignment(base, courseId, assignmentId, options = {}) {
  if (![courseId, assignmentId].every((n) => Number.isSafeInteger(n) && n > 0)) throw new Error('Invalid assignment.');
  const started = Date.now();
  const before = options.before || ((ms) => AbortSignal.timeout(ms));
  const signal = () => before(Math.max(1, Math.min(20000, 110000 - (Date.now() - started))));
  const get = async (pathname) => {
    const res = await fetch(base + pathname, { credentials: 'include', headers: { Accept: 'application/json' }, signal: await signal() });
    if (!res.ok || (res.url && new URL(res.url).origin !== base)) throw new Error(`Canvas didn’t send this (${res.status}). Check that you’re signed in to Canvas and can open it there.`);
    return res.json();
  };
  const a = await get(`/api/v1/courses/${courseId}/assignments/${assignmentId}?include[]=submission&include[]=checkpoints`);
  if (a.id !== assignmentId) throw new Error('Canvas sent a different assignment.');
  const warnings = [];
  const capText = (text, label) => {
    if (text.length > 200000) warnings.push(`${label}: only the first 200,000 characters were kept. Open it in Canvas for the rest.`);
    return text.slice(0, 200000);
  };
  const rawSources = [a.description || ''];
  const assignment = {
    id: a.id, name: a.name, due_at: a.due_at, unlock_at: a.unlock_at, lock_at: a.lock_at,
    locked_for_user: a.locked_for_user, lock_explanation: a.lock_explanation,
    points_possible: a.points_possible, submission_types: a.submission_types,
    allowed_extensions: a.allowed_extensions, allowed_attempts: a.allowed_attempts,
    checkpoints: a.checkpoints, peer_reviews: a.peer_reviews, group_category_id: a.group_category_id,
    description: capText(assignmentText(a.description, base), 'Assignment instructions'),
    rubric: (a.rubric || []).map((r) => {
      rawSources.push(r.long_description || '');
      return { ...r, long_description: assignmentText(r.long_description, base),
        ratings: (r.ratings || []).map((x) => {
          rawSources.push(x.long_description || '');
          return { ...x, long_description: assignmentText(x.long_description, base) };
        }) };
    }),
  };
  if (a.discussion_topic?.message) {
    rawSources.push(a.discussion_topic.message);
    assignment.discussion = capText(assignmentText(a.discussion_topic.message, base), 'Discussion instructions');
  }
  const queue = rawSources.flatMap((s) => assignmentLinks(s, base).map((x) => ({ ...x, depth: 0 })));
  if (a.external_tool_tag_attributes?.url) {
    try {
      const url = new URL(a.external_tool_tag_attributes.url, base);
      if (/^https?:$/.test(url.protocol)) queue.push({ url: url.href, name: 'Outside tool', depth: 0 });
    } catch { warnings.push('The link to the outside tool couldn’t be read. Open the assignment in Canvas.'); }
  }
  if (Number.isSafeInteger(a.annotatable_attachment_id)) queue.push({ url: `${base}/files/${a.annotatable_attachment_id}`, name: 'Document to annotate', depth: 0, named: true });
  // Include the student's own previous work, when Canvas exposes it.
  for (const file of a.submission?.attachments || []) {
    if (Number.isSafeInteger(file.id)) queue.push({ url: `${base}/files/${file.id}`, name: `Previous submission: ${file.display_name || file.filename}`, depth: 0, named: true });
  }
  const resources = [], pages = [], seen = new Set();
  let total = 0, fileCount = 0;
  for (const link of queue) {
    if (resources.length >= 100) { warnings.push('The instructions have more than 100 links. Only the first 100 were collected. Check the rest in Canvas.'); break; }
    const url = new URL(link.url);
    const file = url.origin === base && /\/(?:files)\/(\d+)(?:\/|$)/.exec(url.pathname);
    const page = url.origin === base && /^\/(?:api\/v1\/)?courses\/(\d+)\/pages\/([^/]+)\/?$/.exec(url.pathname);
    const key = file ? `file:${file[1]}` : page ? `page:${page[1]}:${page[2]}` : url.href;
    if (seen.has(key)) continue;
    seen.add(key);
    const resource = { name: link.name, url: link.url, status: 'missing' };
    resources.push(resource);
    if (Date.now() - started > 105000) { resource.error = 'Time ran out before this one was collected. Download it yourself.'; continue; }
    if (file) {
      if (++fileCount > 20) { resource.error = 'More than 20 files are linked, and only 20 are collected. Download this one yourself.'; continue; }
      try {
        // A link in the text is asked for through this class, as the course materials reader does, so it
        // cannot reach another class's files. Files Canvas itself names for this assignment (the student's
        // own earlier submission among them) are not the class's, and are asked for as they are.
        const meta = await get(link.named ? `/api/v1/files/${file[1]}` : `/api/v1/courses/${courseId}/files/${file[1]}`);
        resource.name = meta.display_name || meta.filename || link.name;
        resource.id = file[1];
        if (meta.locked_for_user || meta.hidden_for_user) throw new Error('This file is locked, or your account can’t open it.');
        if (meta.size > 15 * 1024 * 1024 || total + meta.size > 30 * 1024 * 1024) throw new Error('Too large to attach. The limit is 15 MB a file and 30 MB in all. Download it yourself.');
        const download = new URL(meta.url);
        if (download.protocol !== 'https:' || !(download.origin === base || download.hostname.endsWith('.inscloudgate.net'))) throw new Error('This file is stored outside Canvas, so Easel doesn’t collect it. Download it yourself.');
        const res = await fetch(download.href, { credentials: 'include', signal: await signal() });
        if (!res.ok || /text\/html/i.test(res.headers.get('content-type') || '') && !/\.html?$/i.test(resource.name)) throw new Error('Canvas sent an error or a sign-in page instead of the file.');
        const reader = res.body.getReader(), chunks = [];
        let size = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 15 * 1024 * 1024 || total + size > 30 * 1024 * 1024) { await reader.cancel(); throw new Error('Too large to attach. Download it yourself.'); }
          chunks.push(value);
        }
        const bytes = new Uint8Array(size);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        resource.data = btoa(bin);
        resource.status = 'included';
        resource.size = size;
        total += size;
      } catch (e) { resource.error = e.message; }
    } else if (page) {
      if (pages.length >= 12 || link.depth >= 3) { resource.error = 'Easel follows up to 12 linked pages, 3 links deep. Open this one yourself.'; continue; }
      if (page[1] !== String(courseId)) { resource.error = 'This page belongs to another class. Open it in Canvas.'; continue; }
      try {
        const p = await get(`/api/v1/courses/${courseId}/pages/${page[2]}`);
        if (p.locked_for_user || !p.body) throw new Error('This page is locked or has no readable content.');
        resource.status = 'context';
        resource.name = p.title || link.name;
        pages.push({ title: resource.name, url: link.url, text: capText(assignmentText(p.body, base), resource.name) });
        queue.push(...assignmentLinks(p.body, base).map((x) => ({ ...x, depth: link.depth + 1 })));
      } catch (e) { resource.error = e.message; }
    } else {
      resource.error = url.origin === base ? 'Open it in Canvas and attach what you need yourself.' : 'Outside Canvas. Open it and attach any document, data, or transcript you need yourself.';
    }
  }
  return { courseId, assignmentId, collectedAt: new Date().toISOString(), assignment, resources, pages, warnings };
}

if (typeof module !== 'undefined') module.exports = { collectAssignment, assignmentText, assignmentLinks };
else Object.assign(globalThis, { collectAssignment, assignmentText, assignmentLinks }); // for the background script, which is a module
