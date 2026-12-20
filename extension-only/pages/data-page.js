// The "Your data" section of Settings (settings.html#data): what Easel keeps in this
// browser, a way to take all of it away as a ZIP, and a way to erase all of it. Everything
// is on this computer; this page sends nothing anywhere. Erasing is asked of the background
// script, which also holds some of it (see the 'erase' message in worker.js).
(() => {
  const app = document.getElementById('data-app');
  const storage = easelStorage();
  // What the dashboard page keeps for itself (the Ask Easel conversation, the grade aimed for,
  // how the page was left) is in this extension's localStorage, which this page shares with it.
  const page = (() => {
    try {
      return window.localStorage;
    } catch {
      return null; // the browser will not hand it out: then there is nothing of the kind to list
    }
  })();
  let note = null;
  let listOpen = false; // "What is kept", open or not, across redraws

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
  const size = (bytes) => (bytes < 1024 ? `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024).toLocaleString()} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);
  let erasing = false;
  let keep = ''; // the id of the button the keyboard was on, found again after a redraw

  // Said once by a screen reader, from the page's one status line (#say): the section is drawn
  // again whole, so it is not a live region itself.
  function announce(text) {
    const line = document.getElementById('say');
    if (!line || !text) return;
    line.textContent = '';
    setTimeout(() => { line.textContent = text; }, 60);
  }
  function tell(text) {
    note = text;
    announce(text);
    return render();
  }

  async function exportAll() {
    try {
      const { bytes, filename, count } = await exportData(storage, Date.now(), page);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
      const anchor = h('a', { href: url, download: filename });
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      await tell(`Exported ${filename} to your downloads.`);
    } catch (err) {
      await tell(`Couldn’t make the export.${reasonOf(err)} Try again.`);
    }
  }

  // Why something failed, as a sentence of its own with a space in front: capital first, stopped at the end. Nothing when there is no reason.
  function reasonOf(err) {
    const text = String((err && err.message) || '').trim();
    if (!text) return '';
    return ` ${text[0].toUpperCase()}${text.slice(1)}${/[.!?]$/.test(text) ? '' : '.'}`;
  }

  // Asked in a sheet of Easel's own, not the browser's box. Resolves true for a yes.
  function askToErase() {
    return new Promise((resolve) => {
      const box = h('dialog', { id: 'erase-ask', role: 'alertdialog', 'aria-labelledby': 'erase-ask-title', 'aria-describedby': 'erase-ask-text erase-ask-more' },
        h('h2', { id: 'erase-ask-title' }, 'Erase everything?'),
        h('p', { id: 'erase-ask-text' }, 'This erases everything Easel keeps in this browser: your Canvas link, what you marked done, the items you added, your Ask Easel conversation, and what AI wrote. You’ll need to connect your Canvas again. This can’t be undone. Nothing in Canvas is erased.'),
        h('p', { id: 'erase-ask-more' }, 'If ChatGPT is connected, Easel signs out of it. If you use Claude, Easel asks its helper to delete the copy of your class data kept for Claude Code, and tells you if it couldn’t. What was already sent to Claude or ChatGPT isn’t erased.'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', id: 'erase-no', onclick: () => box.close('no') }, 'Cancel'),
          h('button', { class: 'btn danger', type: 'button', id: 'erase-yes', onclick: () => box.close('yes') }, 'Erase everything')));
      // Closed with a button or with Escape; anything but the yes changes nothing.
      box.addEventListener('close', () => {
        box.remove();
        resolve(box.returnValue === 'yes');
      });
      document.body.append(box);
      box.showModal();
      document.getElementById('erase-no').focus();
    });
  }

  const NOT_TOLD = 'Easel couldn’t tell ChatGPT just now. To be sure, remove Easel in your ChatGPT settings.';
  // The page's own keys (the Ask Easel conversation, the grade aimed for, how the page was left),
  // which the background script cannot reach: the cm.* entries that eraseData() in lib/your-data.js removes.
  function erasePageKeys() {
    const keys = [];
    for (let i = 0; page && i < page.length; i++) if (/^cm\./.test(String(page.key(i)))) keys.push(page.key(i));
    for (const key of keys) page.removeItem(key);
  }
  // With no answer from the background script, the ChatGPT sign-in is removed here: OpenAI is not told.
  async function eraseChatgptHere() {
    const all = await chrome.storage.local.get(null);
    const keys = Object.keys(all || {}).filter((key) => key.startsWith('easel-chatgpt.'));
    if (keys.length) await chrome.storage.local.remove(keys);
    return keys.length > 0;
  }

  async function eraseAll() {
    if (erasing) return;
    const yes = await askToErase();
    document.getElementById('erase')?.focus();
    if (!yes) return;
    erasing = true;
    await tell('Erasing…');
    // What Easel's pages keep by themselves (the Ask Easel conversation, the grades aimed for) goes
    // first: the rest can take a while, and none of it is left behind if this tab is closed meanwhile.
    try { erasePageKeys(); } catch { /* erased again below, with the rest */ }
    // The background script erases what it keeps and holds, signs out of ChatGPT, has the Claude
    // helper forget its copy, and gives back the sites Chrome allowed.
    let reply = null;
    try {
      reply = await chrome.runtime.sendMessage({ type: 'erase' });
    } catch {
      reply = null;
    }
    const said = [];
    try {
      if (reply && reply.ok === true) {
        erasePageKeys();
        said.push('Everything is erased. Easel starts from its first page again.');
        if (reply.chatgpt && reply.chatgpt.revoked === false) said.push(`Signed out of ChatGPT here. ${NOT_TOLD}`);
        // The helper did not delete its copy: it would not, it is too old to know how, or it could not be asked.
        const why = { refused: 'because Easel’s helper wouldn’t delete it', old: 'because the helper on this computer is an older one that can’t delete it', 'not-reached': 'because Easel couldn’t reach its helper' }[reply.helper];
        if (reply.claude && why) said.push(`The copy of your class data kept for Claude Code is still in the .easel folder in your home folder, ${why}. Delete that folder to remove it.`);
      } else {
        await eraseData(storage, page);
        const signedOut = await eraseChatgptHere();
        said.push('Everything Easel keeps in this browser is erased. Easel couldn’t finish the rest.');
        if (signedOut) said.push('The ChatGPT sign-in was removed here, but ChatGPT wasn’t told. To be sure, remove Easel in your ChatGPT settings.');
        said.push('If you used Claude, a copy of your class data may remain in the .easel folder in your home folder. Delete that folder to remove it.');
      }
    } catch (err) {
      said.push(`Couldn’t erase everything.${reasonOf(err)} Try again.`);
    }
    erasing = false;
    await tell(said.join(' '));
    // The sections above show what is gone: no Canvas link, AI off.
    window.dispatchEvent(new Event('easel-erased'));
  }

  let drawn = false;
  async function render() {
    let list;
    try {
      list = await dataInventory(storage, page);
    } catch (err) {
      const why = `Couldn’t open your Easel data.${reasonOf(err)} Reload this page.`;
      announce(why);
      return app.replaceChildren(h('div', { class: 'card' }, h('p', { class: 'why' }, why)));
    }
    const total = list.reduce((sum, x) => sum + x.bytes, 0);
    if (app.contains(document.activeElement) && document.activeElement.id) keep = document.activeElement.id;
    app.replaceChildren(
      h('div', { class: 'card' },
        h('div', { class: 'set' },
          h('div', { class: 'set-text' },
            h('span', { class: 'set-name', id: 'state' }, list.length ? `${size(total)} kept in this browser` : 'Nothing is kept in this browser yet'),
            h('span', { class: 'set-note' }, 'On this computer only. The makers of Easel never receive any of it.')),
          h('div', { class: 'actions' },
            h('button', { class: 'btn', type: 'button', id: 'export', onclick: exportAll, disabled: erasing }, 'Export'),
            h('button', { class: 'btn danger', type: 'button', id: 'erase', onclick: eraseAll, disabled: erasing || !list.length }, erasing ? 'Erasing…' : 'Erase everything'))),
        note && h('p', { id: 'note' }, note),
        h('p', {}, 'What Easel reads from your Canvas stays in this browser. There’s no Easel account, and nothing is sent anywhere unless you turn on AI. ',
          h('a', { href: 'privacy.html' }, 'The privacy policy'), ' says this in full.'),
        h('p', {}, 'The export is a ZIP with one readable file per thing kept. Erasing removes all of it. Removing Easel from Chrome also removes everything it kept in this browser.'),
        h('p', {}, 'If you use Claude, Easel’s helper keeps a copy of your class data for Claude Code in the .easel folder in your home folder. Erasing asks the helper to delete that copy, and tells you if it couldn’t. Removing Easel from Chrome doesn’t delete it. To remove it, delete the .easel folder yourself. Claude Code keeps its own record of each conversation, as it does for anything you ask it.'),
        h('p', {}, 'If you connected ChatGPT, the sign-in Easel holds for it is kept apart from this list. It is never in the export, and erasing signs Easel out of ChatGPT.'),
        list.length ? h('details', { class: 'more', id: 'kept', open: listOpen, ontoggle: (e) => { listOpen = e.target.open; } },
          h('summary', {}, `What is kept (${list.length})`),
          h('div', { class: 'inner' }, h('ul', { id: 'inventory' }, list.map((x) => h('li', {}, `${x.what} · ${size(x.bytes)}`))))) : null));
    // The keyboard stays on the button it pressed; once Erase has nothing left to erase, on Export.
    const again = keep && document.getElementById(keep);
    if (again && !again.disabled) again.focus();
    else if (again && !erasing) document.getElementById('export').focus();
    if (!erasing) keep = '';
    if (!drawn) {
      drawn = true;
      window.dispatchEvent(new Event('easel-drawn'));
    }
  }

  render();
})();
