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
  let typed = '';
  let keep = ''; // the id of the control the keyboard was on

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      // The pages' policy refuses a style attribute; a style set from script is allowed.
      else if (k === 'style') el.style.cssText = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  // Said once by a screen reader, from the page's one status line (#say): the section is drawn
  // again whole, so it is not a live region itself.
  function announce(text) {
    const line = document.getElementById('say');
    if (!line || !text) return;
    line.textContent = '';
    setTimeout(() => { line.textContent = text; }, 60);
  }

  // Chrome's permission for a site Easel no longer reads is given back, unless the manifest
  // grants that site to every install anyway (then it cannot be given back). A failure changes nothing.
  function covered(origin) {
    const host = new URL(origin).host;
    return ((chrome.runtime.getManifest && chrome.runtime.getManifest().host_permissions) || []).some((pattern) => {
      const m = /^https:\/\/(\*\.)?([^/]+)\//.exec(pattern);
      return Boolean(m) && (host === m[2] || (Boolean(m[1]) && host.endsWith('.' + m[2])));
    });
  }
  async function giveBack(origin) {
    if (!origin || covered(origin)) return;
    try {
      await chrome.permissions.remove({ origins: [origin + '/*'] });
    } catch {
      /* kept: Chrome still lists it under the extension's site access */
    }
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
      announce(text);
      // Something went wrong: back to the box, to fix what was typed.
      if (!working && document.getElementById('canvas-link')) document.getElementById('canvas-link').focus();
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
    if (address === canvas && allowed) return say(`Easel already reads ${host}.`);
    if (!allowed) {
      // Nothing at that address: said before Chrome is asked, so no prompt names a site that does not exist.
      say(`Checking ${host}…`, true);
      if ((await somethingAt(address)) === false) return say(unreachable);
      // Chrome only asks in answer to a click, which this still is.
      allowed = await chrome.permissions.request({ origins }).catch(() => false);
    }
    if (!allowed) return say(`Chrome didn’t allow Easel to read ${host}, so nothing was changed. Click Connect again and choose Allow.`);
    say(`Checking ${host}…`, true);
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
    const input = h('input', { id: 'canvas-link', type: 'url', inputmode: 'url', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: EXAMPLE,
      value: typed, disabled: busy, 'aria-describedby': 'canvas-help canvas-note', oninput: (e) => { typed = e.target.value; } });
    return h('form', { class: 'form', id: 'canvas-form', novalidate: true, onsubmit: (e) => {
      e.preventDefault();
      if (!busy) connect(input.value);
    } },
      h('div', { class: 'field' },
        h('label', { for: 'canvas-link' }, 'Canvas link'),
        input,
        h('div', { class: 'help', id: 'canvas-help' }, 'The link, not your username or password. Any Canvas page works: your Canvas dashboard, a class, or an assignment.')),
      h('p', { class: busy ? 'status-line' : 'form-error', id: 'canvas-note' }, busy && h('span', { class: 'pulse', 'aria-hidden': 'true' }), note),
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
    if (again && !again.disabled && document.activeElement !== again) again.focus();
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

  // "Erase everything", further down the page, removes the Canvas link too.
  window.addEventListener('easel-erased', () => {
    changing = false;
    note = '';
    typed = '';
    load();
  });

  load();
})();
