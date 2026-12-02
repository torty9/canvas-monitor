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
    const cc = status.claudeCode || { allowed: false, installed: false, claude: false };
    const tried = status.tried;
    const kids = [h('h1', {}, 'Claude Code on this computer')];
    if (!cc.allowed) {
      kids.push(
        h('p', {}, 'If you have Claude Code, Easel can use it for summaries and questions, on the Claude account you are already signed in to there. Many universities give students one. Nothing extra is billed by Easel.'),
        h('p', {}, 'Easel reaches Claude Code through a small helper program on this computer. Chrome asks you first whether Easel may talk to such a program; until you say yes, Easel cannot even look for it.'),
        h('form', { onsubmit: async (e) => {
          e.preventDefault();
          // Chrome only asks in answer to a click, which this is.
          const granted = await chrome.permissions.request({ permissions: ['nativeMessaging'] }).catch(() => false);
          if (granted) ask({ type: 'ai-status' }, 'allow');
          else { status = { ...status, ok: false, error: 'Chrome did not allow it, so nothing was looked for. Press the button again to allow it.' }; render(); }
        } },
          h('button', { class: 'btn primary', type: 'submit', id: 'allow', disabled: Boolean(busy) }, 'Look for Claude Code')),
        h('p', { id: 'cc-state' }, 'Easel has not looked for Claude Code on this computer.'));
    } else if (cc.restart) {
      kids.push(
        h('p', { id: 'cc-state' }, 'Chrome has allowed it. Easel has to start again once before it can use it.'),
        h('form', { onsubmit: (e) => { e.preventDefault(); chrome.runtime.reload(); } },
          h('button', { class: 'btn primary', type: 'submit', id: 'restart' }, 'Restart Easel')),
        h('p', {}, 'This closes Easel’s tabs. Open it again from the toolbar button; nothing you have is lost.'));
    } else if (!cc.installed) {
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
        h('p', { id: 'ai-switch' }, status.on
          ? 'AI is on: Easel asks Claude Code for summaries, for how a syllabus builds the grade, and for answers in Ask Easel. Each of these counts against your Claude plan, like anything else you ask Claude Code.'
          : 'AI is off: Easel asks Claude Code for nothing. Turn it on and the dashboard writes summaries, reads how each syllabus builds the grade, and switches Ask Easel on. Each of these counts against your Claude plan.'),
        h('form', { onsubmit: (e) => { e.preventDefault(); ask({ type: 'ai-set', on: !status.on }, 'switch'); } },
          h('button', { class: status.on ? 'btn' : 'btn primary', type: 'submit', id: 'switch', disabled: Boolean(busy) }, status.on ? 'Turn AI off' : 'Turn AI on')),
        h('p', {}, 'It is started with no tools for summaries, and for questions it may only read the copy of your Canvas data that Easel hands it. It cannot change Canvas or anything on this computer.'),
        h('form', { onsubmit: (e) => { e.preventDefault(); ask({ type: 'ai-try' }, 'try'); } },
          h('button', { class: 'btn', type: 'submit', id: 'try', disabled: Boolean(busy) }, busy === 'try' ? 'Asking Claude Code…' : 'Try it on a made-up announcement')),
        tried && tried.ok && h('p', { id: 'tried' }, 'Claude Code answered: ', h('b', {}, tried.text)),
        tried && !tried.ok && h('p', { class: 'why', role: 'alert' }, tried.error));
    }
    if (status.ok === false && !tried) kids.push(h('p', { class: 'why', role: 'alert' }, status.error));
    return h('div', { class: 'card' }, kids);
  }

  function render() {
    if (!status) return app.replaceChildren(h('div', { class: 'card' }, h('p', {}, 'Loading…')));
    const models = status.models || {};
    const found = Boolean(status.claudeCode && status.claudeCode.claude);
    const on = found && Boolean(status.on);
    app.replaceChildren(
      h('div', { class: 'hero' },
        h('p', { class: 'hero-title', id: 'state' }, on ? 'AI is on' : found ? 'AI is off, and ready to be turned on' : 'AI is off'),
        h('p', { class: 'hero-sub' }, 'Easel works without it. With it, Easel can also write short summaries of announcements and assignments, read how a syllabus says the grade is built, and answer questions about your classes. ',
          'It runs on Claude Code on this computer and nothing else: the text being summarized or asked about (announcements, assignment instructions, syllabus text, and for questions your grades and due dates) is handed to Claude Code, which sends it to Anthropic under your own Claude account, as it does with anything you ask it. Easel itself sends nothing anywhere, and nothing is handed over while AI is off.')),
      claudeCodeCard(),
      h('footer', {},
        `Summaries use the small model (${models.summary}); the grading scheme and questions the middle one (${models.chat}). `,
        'Looking at this page asks Claude Code for nothing. With AI on, a summary or a grading scheme is written once and kept, and written again only when its text changes in Canvas.'));
  }

  render();
  ask({ type: 'ai-status' });
})();
