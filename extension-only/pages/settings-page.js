// Settings (settings.html): Canvas, AI, Your data, Help, on one page. This file draws the
// Canvas section and takes the page to the part a link names (settings.html#ai, #data, …).
// The AI section is ai-page.js and Your data is data-page.js; Help is plain links in the page.
(() => {
  const app = document.getElementById('canvas-app');
  const storage = easelStorage();
  const EXAMPLE = 'https://school.instructure.com';
  let canvas = null; // the Canvas link Easel reads, or null
  let changing = false; // the form is open
  let busy = false;
  let note = ''; // what went wrong, or what is being done right now
  let typed = '';

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  // The same checks, in the same order, as the dashboard's first page: a link and never a
  // login, Chrome's permission for that site, and a look at whether Canvas answers there.
  // What was read from the Canvas before stays in this browser and is not shown under the new
  // one (see load() in lib/state.js); marks and added items stay as they are.
  async function connect(input) {
    const say = (text, working = false) => {
      note = text;
      busy = working;
      render();
    };
    let text = String(input || '').trim();
    if (!text) return say(`Paste the link to your Canvas, like ${EXAMPLE}.`);
    if (text.includes('@')) return say(`That’s an email address. Paste the link to your Canvas instead, like ${EXAMPLE}.`);
    // Canvas is only read over https; a link typed with http:// means the same place.
    text = text.replace(/^http:\/\//i, 'https://');
    const address = /\s/.test(text) ? null : canvasFromInput(text);
    if (!address) return say(`That doesn’t look like a link. Paste the link to your Canvas, like ${EXAMPLE}.`);
    const host = new URL(address).host;
    if (address === canvas) return say(`Easel already reads ${host}.`);
    const origins = [address + '/*'];
    const unreachable = `Couldn’t reach ${host}. Check the address and your internet connection, then try again.`;
    let allowed = await chrome.permissions.contains({ origins }).catch(() => false);
    if (!allowed) {
      // Nothing at that address: said before Chrome is asked, so no prompt names a site that does not exist.
      say(`Checking ${host}…`, true);
      if ((await somethingAt(address)) === false) return say(unreachable);
      // Chrome only asks in answer to a click, which this still is.
      allowed = await chrome.permissions.request({ origins }).catch(() => false);
    }
    if (!allowed) return say(`Chrome didn’t allow Easel to read ${host}, so nothing was changed. Press Connect again to allow it.`);
    say(`Checking ${host}…`, true);
    const isCanvas = await looksLikeCanvas(address);
    if (isCanvas === null) return say(unreachable);
    if (!isCanvas) return say(`${host} isn’t Canvas. If it’s your school’s sign-in page, sign in first, then copy the link from the page that lists your classes.`);
    try {
      await new EaselState(storage).setCanvas(address);
    } catch (err) {
      return say((err && err.message) || 'Could not keep that link.');
    }
    // The dashboard reads the new Canvas as soon as it opens.
    location.href = 'dashboard.html';
  }

  function form() {
    const input = h('input', { id: 'canvas-link', type: 'url', inputmode: 'url', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: EXAMPLE,
      value: typed, disabled: busy, 'aria-describedby': 'canvas-help canvas-note', oninput: (e) => { typed = e.target.value; } });
    return h('form', { class: 'form', id: 'canvas-form', novalidate: true, onsubmit: (e) => {
      e.preventDefault();
      if (!busy) connect(input.value);
    } },
      h('div', { class: 'field' },
        h('label', { for: 'canvas-link' }, 'Canvas link'),
        input,
        h('div', { class: 'help', id: 'canvas-help' }, 'The link, not your username or password. Any Canvas page works: your dashboard, a class, an assignment.')),
      h('p', { class: busy ? 'status-line' : 'form-error', id: 'canvas-note', role: busy ? 'status' : 'alert' }, busy && h('span', { class: 'pulse', 'aria-hidden': 'true' }), note),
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
    // Drawn again whole: the keyboard stays in the box it was typing in.
    const typing = document.activeElement && document.activeElement.id === 'canvas-link';
    app.replaceChildren(h('div', { class: 'card' },
      h('div', { class: 'set' },
        h('div', { class: 'set-text' },
          h('span', { class: 'set-name', id: 'canvas-host' }, host || 'Not connected'),
          h('span', { class: 'set-note' }, canvas
            ? 'Easel reads your classes here, with the login this Chrome already has. It never changes anything in Canvas.'
            : 'Paste the link to your Canvas to start.')),
        canvas && !open && h('button', { class: 'btn', type: 'button', id: 'canvas-change', onclick: () => {
          changing = true;
          render();
          document.getElementById('canvas-link').focus();
        } }, 'Change')),
      open && canvas && h('p', {}, 'Connect a different Canvas link. Your marks, the items you added and your settings stay. What Easel read from ', h('b', {}, host), ' is kept in this browser and comes back if you connect it again.'),
      open && form()));
    if (typing && document.getElementById('canvas-link') && !busy) document.getElementById('canvas-link').focus();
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

  // "Erase everything", further down the page, removes the Canvas link too.
  window.addEventListener('easel-erased', () => {
    changing = false;
    note = '';
    typed = '';
    load();
  });

  load();
})();
