// One class's syllabus as Easel saved it: syllabus.html?id=<course id>. Everything shown is
// built from the record in this browser's storage and is put on the page as text, never as markup.
(async () => {
  const main = document.getElementById('syllabus');
  const id = new URLSearchParams(location.search).get('id') || '';

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      // The pages' policy refuses a style attribute; a style set from script is allowed.
      if (k === 'style') el.style.cssText = v;
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  // The one heading of the page, and one line under it, when there is no syllabus to show.
  const only = (line) => main.replaceChildren(h('h1', {}, 'Syllabus'), h('p', { class: 'syllabus-empty' }, line));

  // The saved text is the syllabus page, then each page and file it links to, each under a
  // line of its own ("===== File: Syllabus.pdf ====="; see syllabusJoined in lib/syllabus-text.js).
  // Here each of them is a part with a heading.
  function parts(text) {
    const out = [];
    for (const line of String(text || '').split('\n')) {
      const head = /^===== (.+) =====$/.exec(line);
      if (head) out.push({ title: head[1], lines: [] });
      else if (out.length) out.at(-1).lines.push(line);
      else if (line.trim()) out.push({ title: '', lines: [line] });
    }
    return out.map((part) => ({ title: part.title, text: part.lines.join('\n').trim() })).filter((part) => part.text);
  }

  try {
    const res = await easelFetch(`/syllabus/${/^\d{1,20}$/.test(id) ? id : 0}`);
    const body = await res.json();
    if (!res.ok) return only(res.status === 404 ? 'No syllabus saved for this class yet.' : body.error);
    const saved = new Date(body.savedAt);
    const found = parts(body.body);
    main.replaceChildren(...[
      body.code && body.code !== body.name ? h('p', { class: 'eyebrow' }, body.code) : null,
      h('h1', {}, body.name || body.code || 'Syllabus'),
      // When it was saved only above something saved: not above "no syllabus text".
      Number.isNaN(saved.getTime()) || !found.length ? null : h('p', { class: 'sub' }, 'Saved ', h('time', { datetime: body.savedAt }, saved.toLocaleDateString(undefined, { dateStyle: 'long' }))),
      found.length
        ? found.map((part) => h('section', { class: 'syllabus-part' }, part.title ? h('h2', {}, part.title) : null, h('div', { class: 'syllabus-text' }, part.text)))
        : h('p', { class: 'syllabus-empty' }, 'Canvas has no syllabus text for this class.'),
    ].flat().filter(Boolean));
  } catch (err) {
    // The reason is a sentence of its own: a capital, and a stop where it has none. With none, the opening stands alone.
    const why = String((err && err.message) || '').trim();
    only(why ? `Couldn’t open the syllabus. ${why.charAt(0).toUpperCase()}${why.slice(1)}${/[.!?…][”’"')]?$/.test(why) ? '' : '.'}` : 'Couldn’t open the syllabus.');
  }
})();
