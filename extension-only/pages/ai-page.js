// The settings screen for AI. Off until the student connects the one thing it runs on:
// Claude Code on this computer, on their own Claude account, reached through the helper.
// Connecting is one button, "Connect Claude": it copies one line and turns AI on. The student
// pastes the line into Terminal (it installs the helper, and Claude Code if it is missing,
// and opens Claude's sign-in if needed); the page watches for the rest itself.
// If Claude Code is signed out, the student signs in from here: the helper has Claude Code
// open Claude's own sign-in page. Without it Easel works as it does when AI is off; nothing
// here asks for a key or a password.
// On a computer where all of it is already there (the helper, Claude Code, signed in) there is
// nothing to connect, and the page is one switch: AI on or off. Off until the student moves it.
(() => {
  const app = document.getElementById('app');
  let status = null;
  let busy = null; // which button is working
  let wanted = false; // where the switch was just moved to, shown until the background script has answered

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) {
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
    // The page was drawn again, so the switch that was just moved is a new one: the keyboard stays on it.
    if (button === 'switch' && document.getElementById('switch')) document.getElementById('switch').focus();
    watchFor(10);
  }

  // While the student is busy somewhere else (pasting the line into Terminal, or on Claude's
  // sign-in page), ask the background script now and then how far things are, so this page
  // carries on without a button. It gives up after a while: a tab left open should not keep
  // asking for ever, and "Check again" is still there.
  let watching = null;
  let watchUntil = 0;
  const waiting = () => {
    const cc = status && status.claudeCode;
    if (!cc) return false;
    // Before "Connect Claude" has been pressed there is nothing to wait for.
    return Boolean(status.signingIn) || (status.on && !cc.installed) || (cc.installed && (!cc.claude || cc.signedIn === false));
  };
  function watchFor(minutes) {
    watchUntil = Date.now() + minutes * 60000;
    watch();
  }
  function watch() {
    clearTimeout(watching);
    watching = null;
    if (!waiting() || Date.now() > watchUntil) return;
    watching = setTimeout(async () => {
      const before = JSON.stringify(status);
      try {
        status = (await chrome.runtime.sendMessage({ type: 'ai-status' })) || status;
      } catch {
        /* the next round asks again */
      }
      // Drawn again only when something changed, so a line being selected stays selected.
      if (!busy && JSON.stringify(status) !== before) render();
      watch();
    }, status.signingIn ? 1500 : 3000);
  }

  // The three things AI needs, each with whether it is there: the same list a student would
  // otherwise have to work out from an error.
  function checks(cc) {
    const known = typeof cc.signedIn === 'boolean';
    const rows = [
      ['Easel’s helper is on this computer', cc.installed],
      ['Claude Code is installed', cc.claude],
      ['Signed in to Claude', cc.claude && (known ? cc.signedIn : null), cc.plan ? `${cc.plan.charAt(0).toUpperCase()}${cc.plan.slice(1)} plan, no API key needed` : ''],
    ];
    return h('ul', { class: 'checks', id: 'checks' }, rows.map(([label, ok, note]) =>
      h('li', { class: ok ? 'ok' : ok === null ? 'unknown' : 'todo' },
        h('span', { class: 'mark', 'aria-hidden': 'true' }, ok ? '✓' : ok === null ? '?' : '○'),
        h('span', {}, label, h('span', { class: 'sr' }, ok ? ': yes' : ok === null ? ': not checked' : ': not yet'), note ? h('span', { class: 'note' }, ` (${note})`) : null))));
  }

  const INTRO = 'Easel uses Claude Code on this computer, signed in to your own Claude account. There is no API key, and Easel never sees your password: you sign in on Claude’s own page. Many universities give students a Claude account. Nothing extra is billed by Easel.';

  // The one line that sets everything up (helper/connect.sh in Easel's repository, served from
  // the project's web pages). It ends with this extension's id, so the helper answers Easel only.
  // A browser lets no extension install or start a program, so this one step is the student's.
  const CONNECT = 'https://torty9.github.io/canvas-monitor/connect.sh';
  const LINE = `curl -fsSL ${CONNECT} | bash -s -- ${chrome.runtime.id}`;
  const SYSTEM = /CrOS/.test(navigator.userAgent) ? 'chromebook' : /Win/i.test(navigator.platform) ? 'windows' : /Mac/i.test(navigator.platform) ? 'mac' : 'linux';
  const HAS_LINE = SYSTEM === 'mac' || SYSTEM === 'linux';
  let copied = null; // true just after the line was copied, false when the browser would not copy it
  async function copy() {
    try {
      await navigator.clipboard.writeText(LINE);
      copied = true;
    } catch {
      copied = false;
    }
    if (!busy) render();
    // Not allowed to copy: select the line, so one keystroke copies it.
    if (copied === false && document.getElementById('connect-line')) getSelection().selectAllChildren(document.getElementById('connect-line'));
  }
  const lineBox = () => h('div', { class: 'cmd' },
    h('code', { id: 'connect-line' }, LINE),
    h('button', { class: 'btn', type: 'button', id: 'copy', onclick: copy }, copied ? 'Copied' : 'Copy'));
  // What is left to do, in Terminal.
  function inTerminal() {
    return h('ol', { class: 'steps' },
      h('li', {}, SYSTEM === 'mac' ? 'Open Terminal: press ⌘ and Space, type Terminal, press Return.' : 'Open a terminal.'),
      h('li', {}, h('p', {}, SYSTEM === 'mac' ? 'Paste with ⌘V and press Return.' : 'Paste with Ctrl+Shift+V and press Return.'), lineBox()));
  }
  // A computer the line is not for.
  function noLine() {
    if (SYSTEM === 'chromebook') return [h('p', { id: 'no-system' }, 'A Chromebook cannot run Claude Code, so Easel’s AI is not available on it. Everything else in Easel works here.')];
    return [
      h('p', { id: 'no-system' }, 'The one-step setup is for Mac and Linux so far. On Windows, with Node and Claude Code installed, run this in the Easel folder, then press the button:'),
      h('p', {}, h('code', {}, `node scripts/install-ai-helper.js --id ${chrome.runtime.id}`))];
  }

  function claudeCodeCard() {
    const cc = status.claudeCode || { installed: false, claude: false };
    const tried = status.tried;
    // Nothing left to set up: the card is the switch.
    const ready = cc.installed && cc.claude && !status.signingIn && cc.signedIn !== false;
    const kids = [h('h1', {}, ready ? 'Easel’s AI' : 'Connect Claude')];
    const again = () => h('button', { class: 'btn', type: 'submit', id: 'again', disabled: Boolean(busy) }, busy === 'again' ? 'Checking…' : 'Check again');
    const checkAgain = (...more) => h('form', { onsubmit: (e) => { e.preventDefault(); ask({ type: 'ai-status' }, 'again'); } }, again(), more);
    if (!cc.installed && !status.on) {
      // The start: one button. It copies the line and is the yes to AI.
      kids.push(h('p', {}, INTRO));
      if (HAS_LINE) {
        kids.push(
          h('form', { onsubmit: (e) => {
            e.preventDefault();
            copy(); // in answer to the click, which is when a browser allows copying
            // Connecting is the yes to AI: it is on from here, and "Not now" or the switch takes it back.
            ask({ type: 'ai-set', on: true }, 'connect');
          } },
            h('button', { class: 'btn primary big', type: 'submit', id: 'connect', disabled: Boolean(busy) }, 'Connect Claude')),
          h('p', { class: 'fine' }, 'This copies one line for you to paste into Terminal, and turns Easel’s AI on. The line sets up Easel’s small helper on this computer and, if it is missing, Claude Code. Nothing needs the computer’s password.'));
      } else {
        kids.push(noLine(), SYSTEM === 'windows' ? checkAgain() : null);
      }
      kids.push(h('p', { id: 'cc-state' }, 'Not connected.'));
    } else if (!cc.installed) {
      kids.push(
        checks(cc),
        h('p', { id: 'cc-state' }, !HAS_LINE ? 'Easel’s helper is not on this computer yet.' : copied ? 'The line is copied. Two things left, both in Terminal:' : 'Two things left, both in Terminal:'),
        HAS_LINE ? [inTerminal(), h('p', { id: 'waiting' }, 'This page finishes by itself. If Claude Code is not signed in, Claude’s sign-in page opens in your browser on the way.')] : noLine(),
        h('form', { onsubmit: (e) => { e.preventDefault(); ask({ type: 'ai-status' }, 'again'); } },
          again(),
          h('button', { class: 'btn', type: 'button', id: 'not-now', disabled: Boolean(busy), onclick: () => ask({ type: 'ai-set', on: false }, 'not-now') }, 'Not now')));
    } else if (!cc.claude) {
      kids.push(
        checks(cc),
        h('p', { id: 'cc-state' }, 'Claude Code is not on this computer yet.'),
        HAS_LINE
          ? [h('p', {}, 'The line installs it. Run it once more:'), lineBox(), h('p', { id: 'waiting' }, 'This page finishes by itself.')]
          : h('p', {}, h('a', { href: 'https://claude.com/claude-code', target: '_blank', rel: 'noopener' }, 'Install Claude Code'), ', then press the button.'),
        checkAgain());
    } else if (status.signingIn) {
      kids.push(
        checks(cc),
        h('p', { id: 'cc-state' }, 'Claude’s sign-in page has opened in your browser. Sign in there with your Claude account; this page carries on by itself when you are done.'),
        h('form', { onsubmit: (e) => { e.preventDefault(); ask({ type: 'ai-sign-in', stop: true }, 'stop'); } },
          h('button', { class: 'btn', type: 'submit', id: 'stop-sign-in', disabled: Boolean(busy) }, 'Cancel')));
    } else if (cc.signedIn === false) {
      kids.push(
        checks(cc),
        h('p', { id: 'cc-state' }, 'Claude Code is on this computer, but it is not signed in.'),
        h('p', {}, 'Sign in with the Claude account you want Easel to use, your school’s if it gave you one. The page that opens is Claude’s own, and Claude Code keeps the sign-in; Easel is only told that it worked.'),
        h('form', { onsubmit: (e) => { e.preventDefault(); ask({ type: 'ai-sign-in' }, 'sign-in'); } },
          h('button', { class: 'btn primary', type: 'submit', id: 'sign-in', disabled: Boolean(busy) }, busy === 'sign-in' ? 'Opening Claude…' : 'Sign in with Claude')),
        status.signIn && !status.signIn.ok && h('p', { class: 'why', role: 'alert', id: 'sign-in-why' }, status.signIn.error));
    } else {
      // Everything is there, so there is nothing to connect: one switch, off until the student moves it.
      const on = busy === 'switch' ? wanted : Boolean(status.on);
      const plan = cc.plan ? ` (${cc.plan.charAt(0).toUpperCase()}${cc.plan.slice(1)} plan, no API key needed)` : '';
      kids.push(
        h('label', { class: 'switch', id: 'ai-switch' },
          h('input', { type: 'checkbox', role: 'switch', id: 'switch', checked: on, disabled: Boolean(busy),
            onchange: (e) => { wanted = e.target.checked; ask({ type: 'ai-set', on: wanted }, 'switch'); } }),
          h('span', { class: 'track', 'aria-hidden': 'true' }),
          h('span', { id: 'switch-text' }, on ? 'AI is on' : 'AI is off')),
        h('p', { id: 'ai-what' }, on
          ? 'Easel asks Claude Code for summaries, for how a syllabus builds the grade, and for answers in Ask Easel. Each of these counts against your Claude plan, like anything else you ask Claude Code.'
          : 'Easel asks Claude Code for nothing. Switch it on and the dashboard writes summaries, reads how each syllabus builds the grade, and switches Ask Easel on. Each of these counts against your Claude plan.'),
        h('p', { id: 'cc-state' }, cc.signedIn ? `Claude Code is on this computer and signed in to your Claude account${plan}.` : 'Easel found Claude Code on this computer.'),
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
    const found = Boolean(status.claudeCode && status.claudeCode.claude && status.claudeCode.signedIn !== false);
    const on = found && Boolean(status.on);
    app.replaceChildren(
      h('div', { class: 'hero' },
        h('p', { class: 'hero-title', id: 'state' }, on ? 'AI is on' : found ? 'AI is off, and ready to be switched on' : 'AI is off'),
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
