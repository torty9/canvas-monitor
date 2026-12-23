// One class's syllabus as Easel saved it: syllabus.html?id=<course id>. Everything shown is
// built from the record in this browser's storage and is put on the page as text, never as markup.
(async () => {
  const main = document.getElementById('syllabus');
  const id = new URLSearchParams(location.search).get('id') || '';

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

  // What could not be read, as the class card says it, and where to read it instead.
  const missing = (body) => (body.problems && body.problems.length ? [
    body.problems.map(({ file, why }) => h('p', { class: 'why' }, withReason(`Couldn’t read “${file}”`, why))),
    body.url ? h('p', {}, h('a', { href: body.url, target: '_blank', rel: 'noopener' }, 'Syllabus in Canvas')) : null,
  ].flat() : []);

  async function show() {
    try {
      const res = await easelFetch(`/syllabus/${/^\d{1,20}$/.test(id) ? id : 0}`);
      const body = await res.json();
      if (!res.ok) {
        document.title = TITLE;
        return only(res.status === 404 ? 'No syllabus saved for this class yet.' : body.error);
      }
      const saved = new Date(body.savedAt);
      const found = parts(body.body);
      const unread = missing(body);
      // Several open at once are told apart by the class, in the tabs as on the page.
      document.title = body.code || body.name ? `${body.code || body.name} syllabus · Easel` : TITLE;
      main.replaceChildren(...[
        body.code && body.code !== body.name ? h('p', { class: 'eyebrow' }, body.code) : null,
        h('h1', {}, body.name || body.code || 'Syllabus'),
        // When it was saved only above something saved: not above "no syllabus text".
        Number.isNaN(saved.getTime()) || !found.length ? null : h('p', { class: 'sub' }, 'Saved ', h('time', { datetime: body.savedAt }, saved.toLocaleDateString(undefined, { dateStyle: 'long' }))),
        unread.length ? h('div', { class: 'syllabus-unread' }, unread) : null,
        found.length
          ? found.map((part) => h('section', { class: 'syllabus-part' }, part.title ? h('h2', {}, part.title) : null, h('div', { class: 'syllabus-text' }, part.text)))
          : unread.length ? null : h('p', { class: 'syllabus-empty' }, 'Canvas has no syllabus text for this class.'),
      ].flat().filter(Boolean));
    } catch (err) {
      only(withReason('Couldn’t open the syllabus', err && err.message));
    }
  }
  const TITLE = document.title;
  await show();

  // Everything was erased in another tab: what is shown here is gone too.
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && 'easel.canvas' in changes) show(); });
})();
