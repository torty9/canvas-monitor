// "Your data": what Easel keeps in this browser, a way to take all of it away as a ZIP, and
// a way to erase all of it. Everything is on this computer; this page sends nothing anywhere.
(() => {
  const app = document.getElementById('app');
  const storage = easelStorage();
  let note = null;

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
    const { bytes, filename, count } = await exportData(storage);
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
    if (!confirm('Erase everything Easel keeps in this browser? Your marks, the items you added and what the AI wrote cannot be brought back. If ChatGPT is connected, Easel signs out of it. Nothing in Canvas is touched.')) return;
    // The sign-in for ChatGPT is kept apart from the rest (see lib/chatgpt.js): the background script signs out and removes it.
    await chrome.runtime.sendMessage({ type: 'chatgpt-sign-out', everything: true }).catch(() => null);
    await eraseData(storage);
    note = 'Everything is erased. Easel starts from its first page again.';
    render();
  }

  async function render() {
    let list;
    try {
      list = await dataInventory(storage);
    } catch (err) {
      return app.replaceChildren(h('div', { class: 'card' }, h('p', { class: 'why', role: 'alert' }, `Could not open what Easel keeps: ${(err && err.message) || 'no reason given.'}`)));
    }
    const total = list.reduce((sum, x) => sum + x.bytes, 0);
    app.replaceChildren(
      h('div', { class: 'hero' },
        h('p', { class: 'hero-title', id: 'state' }, list.length ? `Easel keeps ${size(total)} in this browser` : 'Easel keeps nothing in this browser yet'),
        h('p', { class: 'hero-sub' }, 'What Easel reads from your Canvas stays on this computer, in this browser, under this extension. The makers of Easel receive nothing: there is no account and nothing is uploaded. ',
          h('a', { href: 'privacy.html' }, 'Privacy'), ' says the same at more length.')),
      h('div', { class: 'card' },
        h('h1', {}, 'Take it with you, or erase it'),
        h('p', {}, 'The export is a ZIP with one readable file per thing listed below. Erasing removes all of it; removing the extension in Chrome does the same.'),
        h('p', {}, 'If you connected ChatGPT, the sign-in Easel holds for it is kept apart from this list: it is never in the export, and erasing signs Easel out of ChatGPT.'),
        h('p', {},
          h('button', { class: 'btn primary', type: 'button', id: 'export', onclick: exportAll }, 'Export my data'), ' ',
          h('button', { class: 'btn', type: 'button', id: 'erase', onclick: eraseAll, disabled: !list.length }, 'Erase everything')),
        note && h('p', { id: 'note', role: 'status' }, note)),
      list.length ? h('div', { class: 'card' },
        h('h1', {}, 'What is kept'),
        h('ul', { id: 'inventory' }, list.map((x) => h('li', {}, `${x.what} · ${size(x.bytes)}`)))) : null);
  }

  render();
})();
