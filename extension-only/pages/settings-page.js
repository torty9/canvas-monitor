// Settings (settings.html): Canvas, AI, Your data, Help, on one page. This file draws the
// Canvas section and takes the page to the part a link names (settings.html#ai, #data, …).
// The AI section is ai-page.js and Your data is data-page.js; Help is plain links in the page,
// and one button that copies Easel's address in the Chrome Web Store.
(() => {
  const app = document.getElementById('canvas-app');
  const storage = easelStorage();
  const EXAMPLE = 'https://school.instructure.com';
  let canvas = null; // the Canvas link Easel reads, or null
  let changing = false; // the form is open
  let busy = false;
  let note = ''; // what went wrong, or what is being done right now
  let fine = false; // the note is no mistake: Easel already reads the Canvas that was typed
  let typed = '';
  let keep = ''; // the id of the control the keyboard was on

  // The control the keyboard was on is gone, and the student has not gone to another one since.
  const lost = () => !document.activeElement || document.activeElement === document.body;
  // The box for the link is a new one each time the section is drawn, and a new one is typed in from
  // the front: what is typed next goes on where the link ends.
  function focusOn(el) {
    el.focus();
    if (el.id === 'canvas-link') el.setSelectionRange(el.value.length, el.value.length);
  }

  // The same checks, in the same order, as the dashboard's first page: a link and never a
  // login, Chrome's permission for that site, and a look at whether Canvas answers there.
  // What was read from the Canvas before stays in this browser and is not shown under the new
  // one (see load() in lib/state.js); marks and added items stay as they are.
  async function connect(input) {
    const say = (text, { working = false, good = false } = {}) => {
      note = text;
      busy = working;
      fine = good;
      render();
      announce(text);
      if (working) return;
      const field = document.getElementById('canvas-link');
      // Back to the box, to fix what was typed, unless the student has gone on to another part of
      // Settings meanwhile.
      if (field && (lost() || app.contains(document.activeElement))) focusOn(field);
      tellLater(); // what waited for the check to be over
    };
    let text = String(input || '').trim();
    if (!text) return say(`Paste the link to your Canvas, like ${EXAMPLE}.`);
    if (text.includes('@')) return say(`That’s an email address. Paste the link to your Canvas instead, like ${EXAMPLE}.`);
    // Canvas is only read over https; a link typed with http:// means the same place.
    text = text.replace(/^http:\/\//i, 'https://');
    const address = /\s/.test(text) ? null : canvasFromInput(text);
    if (!address) return say(`That doesn’t look like a link. Paste the link to your Canvas, like ${EXAMPLE}.`);
    const host = new URL(address).host;
    const origins = [address + '/*'];
    const unreachable = `Couldn’t reach ${host}. Check the link and your internet connection, then try again.`;
    let allowed = await chrome.permissions.contains({ origins }).catch(() => false);
    // The same link, still allowed: nothing to do. Without Chrome's permission (taken back in
    // Chrome's settings) it is asked for again below, which is what the dashboard sends the student here for.
    if (address === canvas && allowed) return say(`Easel already reads ${host}.`, { good: true });
    if (!allowed) {
      // Nothing at that address: said before Chrome is asked, so no prompt names a site that does not exist.
      say(`Checking ${host}…`, { working: true });
      if ((await somethingAt(address)) === false) return say(unreachable);
      // Chrome only asks in answer to a click, which this still is.
      allowed = await chrome.permissions.request({ origins }).catch(() => false);
    }
    if (!allowed) return say(`Chrome didn’t allow Easel to read ${host}, so nothing was changed. Click Connect again and choose Allow.`);
    say(`Checking ${host}…`, { working: true });
    const isCanvas = await looksLikeCanvas(address);
    if (isCanvas === null) return say(unreachable);
    if (isCanvas === 'down') return say(`${host} isn’t responding right now. Try again in a few minutes.`);
    // Not Canvas: Chrome's permission for it is given back. (Not when the site was only down: it may well be Canvas.)
    if (!isCanvas) {
      await giveBack(address);
      return say(`${host} doesn’t look like Canvas. If it’s your school’s sign-in page, sign in, then copy the link from the page that lists your classes.`);
    }
    const before = canvas;
    try {
      await new EaselState(storage).setCanvas(address);
    } catch (err) {
      return say((err && err.message) || 'Couldn’t save the link. Try again.');
    }
    if (before && before !== address) await giveBack(before);
    // The dashboard reads the new Canvas as soon as it opens.
    location.href = 'dashboard.html';
  }

  function form() {
    const wrong = Boolean(note) && !busy && !fine;
    const input = h('input', { id: 'canvas-link', type: 'url', inputmode: 'url', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: EXAMPLE,
      value: typed, disabled: busy, 'aria-invalid': wrong && 'true', 'aria-describedby': 'canvas-help canvas-note', oninput: (e) => { typed = e.target.value; } });
    return h('form', { class: 'form', id: 'canvas-form', novalidate: true, onsubmit: (e) => {
      e.preventDefault();
      if (!busy) connect(input.value);
    } },
      h('div', { class: 'field' },
        h('label', { for: 'canvas-link' }, 'Canvas link'),
        input,
        h('div', { class: 'help', id: 'canvas-help' }, 'The link, not your username or password. Any Canvas page works: your Canvas dashboard, a class, or an assignment.')),
      h('p', { class: busy ? 'status-line' : fine ? 'fine' : 'form-error', id: 'canvas-note' }, busy && h('span', { class: 'pulse', 'aria-hidden': 'true' }), note),
      h('div', { class: 'actions' },
        h('button', { class: 'btn primary', type: 'submit', id: 'canvas-connect', disabled: busy }, busy ? 'Checking…' : 'Connect'),
        canvas && h('button', { class: 'btn', type: 'button', id: 'canvas-cancel', disabled: busy, onclick: () => {
          changing = false;
          note = '';
          typed = '';
          render();
          document.getElementById('canvas-change').focus();
        } }, 'Cancel')));
  }

  function render() {
    const host = canvas ? new URL(canvas).host : '';
    const open = changing || !canvas;
    // Drawn again whole: the keyboard stays on the control it was on, found again by its id,
    // also across the moment in which that control is switched off while Easel checks.
    if (app.contains(document.activeElement) && document.activeElement.id) keep = document.activeElement.id;
    app.replaceChildren(h('div', { class: 'card' },
      h('div', { class: 'set' },
        h('div', { class: 'set-text' },
          h('span', { class: 'set-name', id: 'canvas-host' }, host || 'Not connected'),
          h('span', { class: 'set-note' }, canvas
            ? 'Easel reads your classes here, using the login this browser already has. It never submits work, changes a grade, or posts in Canvas.'
            : 'Paste the link to your Canvas to start.')),
        canvas && !open && h('button', { class: 'btn', type: 'button', id: 'canvas-change', onclick: () => {
          changing = true;
          render();
          document.getElementById('canvas-link').focus();
        } }, 'Change')),
      open && canvas && h('p', {}, 'Your settings stay. What you marked done and added for ', h('b', {}, host), ' stays in this browser, and comes back if you connect it again. Everything else Easel read from ', h('b', {}, host), ' is replaced when the new Canvas is read, and its class files are removed. Its syllabi, and what AI wrote about its classes, stay until you erase them.'),
      open && form()));
    const again = keep && document.getElementById(keep);
    if (again && !again.disabled && lost()) focusOn(again);
    if (!busy) keep = '';
  }

  async function load() {
    try {
      canvas = (await new EaselState(storage).load()).canvas;
    } catch {
      canvas = null;
    }
    render();
    window.dispatchEvent(new Event('easel-drawn'));
  }

  // ----- Going to the part the link names -----
  // The sections below are drawn a moment after the page arrives, each when it has its
  // answer, so the place named by #ai or #data moves while they fill in. Until the student
  // touches the page, it is brought back into view each time a section has been drawn.
  let settled = false;
  const settle = () => { settled = true; };
  for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(type, settle, { once: true, passive: true });
  function goToPart() {
    const target = /^#[a-z]+$/.test(location.hash) && document.getElementById(location.hash.slice(1));
    if (target && target.tagName === 'SECTION') target.scrollIntoView();
  }
  window.addEventListener('easel-drawn', () => { if (!settled) goToPart(); });
  window.addEventListener('hashchange', goToPart);

  // ----- Help: the link to pass on -----
  // The same address the page's Rate Easel link leads to, without its last part. If Chrome will not
  // copy it, the address is put where it can be selected by hand.
  const share = document.getElementById('share');
  if (share) {
    const page = document.getElementById('rate').getAttribute('href').replace(/\/reviews$/, '');
    let back = 0;
    share.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(page);
        share.textContent = 'Copied';
        announce('Link copied.');
        clearTimeout(back);
        back = setTimeout(() => { share.textContent = 'Copy link'; }, 2000);
      } catch {
        document.getElementById('share-note').textContent = `Couldn’t copy the link. It’s ${page}`;
        announce('Couldn’t copy the link.');
      }
    });
  }

  // ----- Changed somewhere else -----
  // Another tab of Easel, or the background script, may change what these sections show: an erase,
  // another Canvas link, the AI switch, an item added. Each section is told what changed
  // ('easel-changed', with the names) and looks again. Not under a student who is typing here, has a
  // question open or is having a link checked, and not while Settings is behind another tab: the
  // sections are told when that is over. Several changes at once are told once.
  const changed = new Set();
  let telling = null;
  const inUse = () => {
    const field = document.getElementById('canvas-link');
    return busy || document.hidden || Boolean(document.querySelector('dialog[open]')) || Boolean(field && document.activeElement === field && document.hasFocus());
  };
  function tellLater() {
    clearTimeout(telling);
    if (!changed.size) return;
    telling = setTimeout(() => {
      if (inUse()) return;
      const names = [...changed];
      changed.clear();
      window.dispatchEvent(new CustomEvent('easel-changed', { detail: names }));
    }, 400);
  }
  const heard = (names) => {
    for (const name of names) changed.add(name);
    tellLater();
  };
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local') heard(Object.keys(changes)); });
  // What the dashboard keeps for itself is in localStorage, which tells the other tabs only.
  window.addEventListener('storage', (e) => heard([e.key || 'cm.']));
  // What was read from Canvas is kept where nothing tells of a change: looked at again on coming back.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) heard(['cache']); });
  document.addEventListener('focusout', tellLater); // the box was left
  document.addEventListener('close', tellLater, true); // a question was answered (heard on the way down: 'close' does not bubble)

  window.addEventListener('easel-changed', async (e) => {
    if (!e.detail.includes('easel.canvas')) return;
    let now = null;
    try {
      now = (await new EaselState(storage).load()).canvas;
    } catch {
      return; // the section stays as it is
    }
    if (now === canvas || busy) return;
    canvas = now;
    note = '';
    render();
  });

  // "Erase everything", further down the page, removes the Canvas link too.
  window.addEventListener('easel-erased', () => {
    changing = false;
    note = '';
    typed = '';
    load();
  });

  load();
})();
