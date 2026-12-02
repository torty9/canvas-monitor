// The "Your data" section of Settings (settings.html#data): what Easel keeps in this
// browser, a way to take all of it away as a ZIP, and a way to erase all of it. Everything
// is on this computer; this page sends nothing anywhere.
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
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const size = (bytes) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024).toLocaleString()} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

  async function exportAll() {
    const { bytes, filename, count } = await exportData(storage, Date.now(), page);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
    const anchor = h('a', { href: url, download: filename });
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    note = `Saved ${filename} with ${count} ${count === 1 ? 'file' : 'files'} to your downloads.`;
    render();
  }

  async function eraseAll() {
    if (!confirm('Erase everything Easel keeps in this browser? Your marks, the items you added, your Ask Easel conversation and what the AI wrote cannot be brought back. If ChatGPT is connected, Easel signs out of it. Nothing in Canvas is touched.')) return;
    // The sign-in for ChatGPT is kept apart from the rest (see lib/chatgpt.js): the background script signs out and removes it.
    await chrome.runtime.sendMessage({ type: 'chatgpt-sign-out', everything: true }).catch(() => null);
    await eraseData(storage, page);
    note = 'Everything is erased. Easel starts from its first page again.';
    render();
    // The sections above show what is gone: no Canvas link, AI off.
    window.dispatchEvent(new Event('easel-erased'));
  }

  let drawn = false;
  async function render() {
    let list;
    try {
      list = await dataInventory(storage, page);
    } catch (err) {
      return app.replaceChildren(h('div', { class: 'card' }, h('p', { class: 'why', role: 'alert' }, `Could not open what Easel keeps: ${(err && err.message) || 'no reason given.'}`)));
    }
    const total = list.reduce((sum, x) => sum + x.bytes, 0);
    app.replaceChildren(
      h('div', { class: 'card' },
        h('div', { class: 'set' },
          h('div', { class: 'set-text' },
            h('span', { class: 'set-name', id: 'state' }, list.length ? `${size(total)} kept in this browser` : 'Nothing is kept in this browser yet'),
            h('span', { class: 'set-note' }, 'On this computer only. The makers of Easel receive nothing.')),
          h('div', { class: 'actions' },
            h('button', { class: 'btn', type: 'button', id: 'export', onclick: exportAll }, 'Export my data'),
            h('button', { class: 'btn', type: 'button', id: 'erase', onclick: eraseAll, disabled: !list.length }, 'Erase everything'))),
        note && h('p', { id: 'note', role: 'status' }, note),
        h('p', {}, 'What Easel reads from your Canvas stays in this browser, under this extension. There is no account and nothing is uploaded. ',
          h('a', { href: 'privacy.html' }, 'Privacy'), ' says the same at more length.'),
        h('p', {}, 'The export is a ZIP with one readable file per thing kept. Erasing removes all of it. Removing the extension in Chrome does the same.'),
        h('p', {}, 'If you connected ChatGPT, the sign-in Easel holds for it is kept apart from this list: it is never in the export, and erasing signs Easel out of ChatGPT.'),
        list.length ? h('details', { class: 'more', id: 'kept', open: listOpen, ontoggle: (e) => { listOpen = e.target.open; } },
          h('summary', {}, `What is kept (${list.length})`),
          h('div', { class: 'inner' }, h('ul', { id: 'inventory' }, list.map((x) => h('li', {}, `${x.what} · ${size(x.bytes)}`))))) : null));
    if (!drawn) {
      drawn = true;
      window.dispatchEvent(new Event('easel-drawn'));
    }
  }

  render();
})();
