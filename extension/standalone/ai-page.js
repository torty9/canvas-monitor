// The settings screen for AI. Off until the student turns one of two things on:
// Claude Code on this computer (their own Claude account, through the helper), or their
// own Anthropic API key (sent to the background script once and never shown again).
(() => {
  const app = document.getElementById('app');
  let status = null;
  let busy = null; // which button is working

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
  const link = (url, text) => h('a', { href: url, target: '_blank', rel: 'noopener' }, text);

  async function ask(message, button) {
    busy = button || 'status';
    render();
    const silent = { ...status, ok: false, error: 'The extension did not answer. Reload this page.' };
    try {
      status = (await chrome.runtime.sendMessage(message)) || silent;
    } catch {
      status = silent;
    }
    busy = null;
    render();
  }

  async function save(key) {
    // Where the manifest lets Chrome ask, the student sees which site Easel will talk to.
    await chrome.permissions.request({ origins: ['https://api.anthropic.com/*'] }).catch(() => false);
    await ask({ type: 'standalone-ai-set-key', key }, 'save');
  }

  function claudeCodeCard() {
    const cc = status.claudeCode || { installed: false, claude: false };
    const tried = status.tried;
    const kids = [h('h1', {}, 'Claude Code on this computer')];
    if (!cc.installed) {
      kids.push(
        h('p', {}, 'If you have Claude Code, Easel can use it for summaries and questions, on the Claude account you are already signed in to there. Many universities give students one. Nothing extra is billed by Easel.'),
        h('p', {}, 'A Chrome extension cannot start a program by itself, so this needs a small helper, set up once. In the Easel folder, run:'),
        h('p', {}, h('code', {}, 'node scripts/install-ai-helper.js')),
        h('p', { id: 'cc-state' }, 'The helper is not set up on this computer.'));
    } else if (!cc.claude) {
      kids.push(h('p', { id: 'cc-state' }, 'The helper is set up, but it did not find Claude Code. Install Claude Code, run “claude” once in a terminal to sign in, then reload this page.'));
    } else {
      kids.push(
        h('p', { id: 'cc-state' }, 'The helper is set up and found Claude Code.'),
        h('p', {}, 'It is started with no tools for summaries, and for questions it may only read the copy of your Canvas data that Easel hands it. It cannot change Canvas or anything on this computer.'),
        h('form', { onsubmit: (e) => { e.preventDefault(); ask({ type: 'standalone-ai-try-claude-code' }, 'try'); } },
          h('button', { class: 'btn primary', type: 'submit', id: 'try', disabled: Boolean(busy) }, busy === 'try' ? 'Asking Claude Code…' : 'Try it on a made-up announcement')),
        tried && tried.ok && h('p', { id: 'tried' }, 'Claude Code answered: ', h('b', {}, tried.text)),
        tried && !tried.ok && h('p', { class: 'why', role: 'alert' }, tried.error));
    }
    return h('div', { class: 'card' }, kids);
  }

  function keyCard() {
    const problem = h('p', { class: 'why', id: 'key-problem', role: 'alert' }, status.ok === false && !status.tried ? status.error : '');
    if (status.hasKey) {
      const used = status.usage || { runs: 0, cost: 0 };
      return h('div', { class: 'card' },
        h('h1', {}, 'Your Anthropic API key is set'),
        h('p', {}, 'Easel has your key ', h('b', { id: 'hint' }, status.hint), '. It is kept in this browser on this computer and sent only to Anthropic.'),
        h('p', {}, `Used so far through Easel: about $${used.cost.toFixed(2)} in ${used.runs} requests, estimated from list prices. `,
          'What you are billed is on the ', link('https://console.anthropic.com/settings/usage', 'usage page of the Anthropic Console'), ', where you can also set a monthly limit.'),
        h('form', { onsubmit: (e) => { e.preventDefault(); ask({ type: 'standalone-ai-forget-key' }, 'forget'); } },
          h('button', { class: 'btn', type: 'submit', id: 'forget', disabled: Boolean(busy) }, 'Take the key out')),
        problem);
    }
    const input = h('input', { type: 'password', name: 'key', 'aria-label': 'Anthropic API key', placeholder: 'sk-ant-…', autocomplete: 'off', spellcheck: 'false' });
    return h('div', { class: 'card' },
      h('h1', {}, 'Or: your own Anthropic API key'),
      h('p', {}, 'Works on any computer with nothing to install, but you pay Anthropic for what it uses: around a cent for a batch of summaries, about ten cents to read one syllabus, and from a few cents to ten or so for a question. A Claude subscription or a university account does not include this; a key comes from the ',
        link('https://console.anthropic.com/settings/keys', 'Anthropic Console'), ' and needs credit there.'),
      h('form', { onsubmit: (e) => { e.preventDefault(); save(input.value); } }, input,
        h('button', { class: 'btn primary', type: 'submit', id: 'save', disabled: Boolean(busy) }, busy === 'save' ? 'Checking the key…' : 'Check and save')),
      problem);
  }

  function render() {
    if (!status) return app.replaceChildren(h('div', { class: 'card' }, h('p', {}, 'Loading…')));
    const models = status.models || {};
    const on = status.hasKey || (status.claudeCode && status.claudeCode.claude);
    app.replaceChildren(
      h('div', { class: 'hero' },
        h('p', { class: 'hero-title', id: 'state' }, on ? 'AI is ready' : 'AI is off'),
        h('p', { class: 'hero-sub' }, 'Easel works without it. With it, Easel can also write short summaries of announcements and assignments, read how a syllabus says the grade is built, and answer questions about your classes. ',
          'Either way the text being summarized or asked about (announcements, assignment instructions, syllabus text, and for questions your grades and due dates) goes to Anthropic, under your own account, and nowhere else. Nothing is sent while AI is off.')),
      claudeCodeCard(),
      keyCard(),
      h('footer', {},
        `Summaries use the small model (${models.summary}); the grading scheme and questions the middle one (${models.chat}). `,
        'This is a preview of the settings only. It checks the helper and the key, and can try Claude Code once when you ask. The dashboard’s own summaries, calculated grade and chat are not connected to it yet.'));
  }

  render();
  ask({ type: 'standalone-ai-status' });
})();
