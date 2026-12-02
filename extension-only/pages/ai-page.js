// The settings screen for AI. Off until the student sets up the one thing it runs on:
// Claude Code on this computer, on their own Claude account, reached through the helper.
// Without it Easel works as it does when AI is off; nothing here asks for a key.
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

  function claudeCodeCard() {
    const cc = status.claudeCode || { installed: false, claude: false };
    const tried = status.tried;
    const kids = [h('h1', {}, 'Claude Code on this computer')];
    if (!cc.installed) {
      kids.push(
        h('p', {}, 'If you have Claude Code, Easel can use it for summaries and questions, on the Claude account you are already signed in to there. Many universities give students one. Nothing extra is billed by Easel.'),
        h('p', {}, 'A Chrome extension cannot start a program by itself, so this needs a small helper, set up once. The helper only answers the extensions it was set up for, so the command names this one. In the Easel folder, run:'),
        h('p', {}, h('code', {}, `node scripts/install-ai-helper.js --id ${chrome.runtime.id}`)),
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
    if (status.ok === false && !tried) kids.push(h('p', { class: 'why', role: 'alert' }, status.error));
    return h('div', { class: 'card' }, kids);
  }

  function render() {
    if (!status) return app.replaceChildren(h('div', { class: 'card' }, h('p', {}, 'Loading…')));
    const models = status.models || {};
    const on = Boolean(status.claudeCode && status.claudeCode.claude);
    app.replaceChildren(
      h('div', { class: 'hero' },
        h('p', { class: 'hero-title', id: 'state' }, on ? 'AI is ready' : 'AI is off'),
        h('p', { class: 'hero-sub' }, 'Easel works without it. With it, Easel can also write short summaries of announcements and assignments, read how a syllabus says the grade is built, and answer questions about your classes. ',
          'It runs on Claude Code on this computer and nothing else: the text being summarized or asked about (announcements, assignment instructions, syllabus text, and for questions your grades and due dates) is handed to Claude Code, which sends it to Anthropic under your own Claude account, as it does with anything you ask it. Easel itself sends nothing anywhere, and nothing is handed over while AI is off.')),
      claudeCodeCard(),
      h('footer', {},
        `Summaries use the small model (${models.summary}); the grading scheme and questions the middle one (${models.chat}). `,
        'This is a preview of the settings only. It checks the helper, and can try Claude Code once when you ask. The dashboard’s own summaries, calculated grade and chat are not connected to it yet.'));
  }

  render();
  ask({ type: 'standalone-ai-status' });
})();
