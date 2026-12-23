// The AI section of Settings (settings.html#ai). AI is off until the student connects what
// it runs on, which is theirs to choose: Claude or ChatGPT, each on the student's own account.
//
// ChatGPT is one button, "Continue with ChatGPT": OpenAI's sign-in page opens in a new tab, the
// student signs in there and allows Easel to use their plan, and the background script sees the
// tab come back and carries on. Nothing is installed. (How that works is in lib/chatgpt.js.)
//
// Claude is Claude Code on this computer, reached through the helper. Setting it up is one
// button, "Set up Claude": it copies the setup command, has Chrome ask the student whether
// Easel may talk to a program on this computer, and shows the two steps in Terminal.
// The student pastes the command there (it installs the helper, and Claude Code if it is
// missing, and opens Claude's sign-in if needed); the page watches for the rest itself, and
// AI turns on when all of it is there, not before.
// If Claude Code is signed out, the student signs in from here: the helper has Claude Code
// open Claude's own sign-in page. Without it Easel works as it does when AI is off; nothing
// here asks for a key or a password.
// On a computer where all of it is already there (the helper, Claude Code, signed in, and
// Chrome's yes from before) there is nothing to set up, and the card is one switch: AI on or
// off. Off until the student moves it.
(() => {
  const app = document.getElementById('ai-app');
  let status = null;
  let busy = null; // which button is working
  let wanted = false; // where the switch was just moved to, shown until the background script has answered
  let timedOut = false; // the page has stopped asking how the Terminal step is going
  const opened = {}; // which "more" lines are open, so drawing the section again does not close them

  // The section is drawn again whole each time. The keyboard stays on the control it was on,
  // found again by its id, also across the moment in which that control is switched off
  // while its request is under way. When the card has changed and that control is gone, the
  // keyboard goes on to what the new card is for: its switch, its main button or the command to
  // copy, and with none of these (a sign-in under way) its heading, so that the next Tab goes on
  // from here and not from the top of the page. A student who has gone on to another part of
  // Settings meanwhile is left there.
  const lost = () => !document.activeElement || document.activeElement === document.body;
  const MAIN = ['switch', 'allow', 'restart', 'connect', 'sign-in', 'gpt-connect', 'gpt-allow', 'use-chatgpt', 'copy', 'provider-title'];
  let keep = '';
  function draw(kids) {
    if (app.contains(document.activeElement)) keep = document.activeElement.id || 'provider-title';
    app.replaceChildren(...kids);
    if (keep && lost()) {
      const usable = (id) => { const el = document.getElementById(id); return el && !el.disabled ? el : null; };
      const to = usable(keep) || (busy ? null : MAIN.map(usable).find(Boolean));
      if (to) to.focus({ preventScroll: true });
    }
    if (!busy) keep = '';
  }

  // What a screen reader is told (announce() in ui.js) is the state and the reasons on the card, when
  // they change, and always after a press.
  const SAID = ['cc-missing', 'cc-state', 'cc-old', 'gpt-expired', 'gpt-state', 'tried', 'sign-in-why', 'cc-why', 'gpt-why', 'ai-why'];
  let spoken = '';
  let quiet = false; // drawn after "Erase everything": what that did is being said, and nothing talks over it
  // A card that is connected holds none of these: that it has just become so is a sentence of its own.
  let connected = ''; // the one whose card is the switch, as last drawn: 'claude', 'chatgpt' or ''
  let held = ''; // what is said when the ChatGPT welcome is closed: nothing behind an open dialog is read out

  // Asking how things are. A page that shows a setup under way is waiting for its end, and the
  // background script then turns AI on. A page that has only been opened, or follows another tab,
  // says so: a setup begun earlier and left turns nothing on.
  const look = () => ({ type: 'ai-status', ...(status && status.settingUp ? {} : { opened: true }) });

  async function ask(message, button) {
    busy = button || 'status';
    timedOut = false;
    render();
    const silent = { ok: false, error: 'Easel isn’t responding. Reload this page.' };
    let answer;
    try {
      answer = (await chrome.runtime.sendMessage(message)) || silent;
    } catch {
      answer = silent;
    }
    // A failed answer carries only its reason: what was known before (the choice made, the
    // accounts) stays, so the card the student chose stays in view with the reason on it.
    status = answer.ok === false ? { ...status, ...answer } : answer;
    busy = null;
    spoken = null; // the outcome of a press is said, even in the same words as before
    render();
    // "Set up Claude" has given way to the steps: the keyboard goes on to the command it copied.
    if (button === 'connect' && lost() && document.getElementById('copy')) document.getElementById('copy').focus({ preventScroll: true });
    watchFor(10);
    if (behind) follow();
  }

  // AI was switched, set up or erased in another tab, or the ChatGPT sign-in changed there
  // (settings-page.js says so). What this browser keeps is looked at first: the helper is asked
  // only when the choice is not the one shown here, and asking about ChatGPT starts nothing.
  let behind = false; // something changed while this page was busy itself
  async function follow() {
    behind = Boolean(busy || flow);
    if (behind) return;
    const kept = await easelStorage().kept.get('ai').catch(() => null); // nothing kept: it was just erased
    if (busy || flow || !status) return;
    const provider = kept && kept.provider === 'chatgpt' ? 'chatgpt' : 'claude';
    const same = kept && provider === (status.provider === 'chatgpt' ? 'chatgpt' : 'claude') && Boolean(kept.on) === Boolean(status.on)
      && (kept.on || Boolean(kept.settingUp) === Boolean(status.settingUp));
    if (same && provider === 'claude') return;
    const now = await tell(look());
    if (!now || now.ok === false || busy || flow) return;
    // Only what the card shows: the result of "Test AI" stays when nothing else has changed.
    const facts = (s) => JSON.stringify([s.provider, s.on, s.connected, s.settingUp, s.signingIn, s.claudeCode, s.chatgpt]);
    if (facts(now) === facts(status)) return;
    status = now;
    render();
    watchFor(10);
  }
  window.addEventListener('easel-changed', (e) => { if (e.detail.some((name) => name === 'easel.ai' || name.startsWith('easel-chatgpt.'))) follow(); });

  // While the student is busy somewhere else (pasting the setup command into Terminal, or on
  // Claude's sign-in page), ask the background script now and then how far things are, so this
  // page carries on without a button. After ten minutes it stops and says so: a tab left open
  // should not keep asking for ever, and "Check again" starts it over.
  let watching = null;
  let watchUntil = 0;
  const waiting = () => {
    const cc = status && status.provider !== 'chatgpt' && status.claudeCode;
    // While Chrome keeps Easel from the helper, the next step is a button on this page.
    if (!cc || cc.allowed === false || cc.restart) return false;
    // Before "Set up Claude" has been pressed there is nothing to wait for.
    return Boolean(status.signingIn) || (Boolean(status.settingUp) && HAS_COMMAND && !cc.installed) || (cc.installed && (!cc.claude || cc.signedIn === false));
  };
  function watchFor(minutes) {
    watchUntil = Date.now() + minutes * 60000;
    watch();
  }
  function watch() {
    clearTimeout(watching);
    watching = null;
    if (!waiting()) return;
    if (Date.now() > watchUntil) {
      if (!timedOut) {
        timedOut = true;
        if (!busy) render();
      }
      return;
    }
    watching = setTimeout(async () => {
      const before = JSON.stringify(status);
      try {
        status = (await chrome.runtime.sendMessage(look())) || status;
      } catch {
        /* the next round asks again */
      }
      // Drawn again only when something changed, so a command being selected stays selected.
      if (!busy && JSON.stringify(status) !== before) render();
      watch();
    }, status.signingIn ? 1500 : 3000);
  }

  // A line that opens to say more. Which ones are open is remembered across redraws.
  const more = (key, title, ...kids) => h('details', { class: 'more', id: `more-${key}`, open: Boolean(opened[key]), ontoggle: (e) => { opened[key] = e.target.open; } },
    h('summary', { id: `more-${key}-title` }, title),
    h('div', { class: 'inner' }, kids));

  // The card's heading. The keyboard can be put on it (see draw), and Tab passes it by.
  const title = (text) => h('h3', { id: 'provider-title', tabindex: '-1' }, text);

  // The one row a connected card is: AI on or off, with what it runs on as the small line.
  const switchRow = (on, note) => h('div', { class: 'set', id: 'ai-switch' },
    h('div', { class: 'set-text' },
      h('label', { class: 'set-name', for: 'switch' }, 'AI'),
      h('span', { class: 'set-note', id: 'ai-note' }, note)),
    h('label', { class: 'switch' },
      h('input', { type: 'checkbox', role: 'switch', id: 'switch', checked: on, disabled: Boolean(busy), 'aria-describedby': 'ai-note',
        onchange: (e) => { wanted = e.target.checked; ask({ type: 'ai-set', on: wanted }, 'switch'); } }),
      h('span', { class: 'track', 'aria-hidden': 'true' })));
  // One small real run, asked for by a click: a made-up announcement, summarized. Only while AI
  // is on: with AI off nothing is asked of Claude or ChatGPT, so the button is dimmed.
  const testIt = (on) => h('button', { class: 'btn', type: 'button', id: 'try', disabled: Boolean(busy) || !on, title: on ? null : 'Turn on AI to test it', onclick: () => ask({ type: 'ai-try' }, 'try') }, busy === 'try' ? 'Asking…' : 'Test AI');
  const tested = (who) => {
    const tried = status.tried;
    if (!tried) return null;
    return tried.ok
      ? h('p', { id: 'tried' }, `${who} summarized a made-up announcement: `, h('b', {}, tried.text))
      : h('p', { class: 'why', id: 'tried' }, tried.error);
  };
  const useChatGPT = () => h('button', { class: 'btn primary', type: 'button', id: 'use-chatgpt', disabled: Boolean(busy), onclick: () => { gptNote = ''; ask({ type: 'ai-provider', provider: 'chatgpt' }, 'provider'); } }, 'Use ChatGPT');

  // Why the last request failed, on whichever card is shown.
  const failed = () => status.ok === false && !status.tried && h('p', { class: 'why', id: 'ai-why' }, status.error);

  // ----- Claude: Claude Code on this computer, through Easel's helper -----

  const planOf = (cc) => (cc.plan ? `${cc.plan.charAt(0).toUpperCase()}${cc.plan.slice(1)} plan` : '');

  // The three things Claude needs, each with whether it is there: the same list a student
  // would otherwise have to work out from an error.
  function checks(cc) {
    const known = typeof cc.signedIn === 'boolean';
    const rows = [
      ['Easel’s helper installed', cc.installed],
      ['Claude Code installed', cc.claude],
      ['Signed in to Claude', cc.claude && (known ? cc.signedIn : null), planOf(cc)],
    ];
    return h('ul', { class: 'checks', id: 'checks' }, rows.map(([label, ok, note]) =>
      h('li', { class: ok ? 'ok' : ok === null ? 'unknown' : 'todo' },
        h('span', { class: 'mark', 'aria-hidden': 'true' }, ok ? '✓' : ok === null ? '?' : '○'),
        h('span', {}, label, h('span', { class: 'sr' }, ok ? ': yes' : ok === null ? ': not checked' : ': not yet'), note ? h('span', { class: 'sub' }, ` (${note})`) : null))));
  }

  // The setup command (lib/helper-setup.js): it downloads Easel's setup script, checks that it
  // is the one this version of Easel carries the checksum of, and runs it. It ends with this
  // extension's id, so the helper answers Easel only. A browser lets no extension install or
  // start a program, so this one step is the student's.
  const COMMAND = setupCommand(chrome.runtime.id);
  const SYSTEM = /CrOS/.test(navigator.userAgent) ? 'chromebook' : /Win/i.test(navigator.platform) ? 'windows' : /Mac/i.test(navigator.platform) ? 'mac' : 'linux';
  const HAS_COMMAND = SYSTEM === 'mac' || SYSTEM === 'linux';
  let copied = null; // true just after the command was copied, false when the browser would not copy it
  let back = 0;
  // The button says "Copied" for two seconds. Only its label goes back, so a command being selected stays selected.
  function justCopied() {
    copied = true;
    clearTimeout(back);
    back = setTimeout(() => {
      copied = null;
      if (document.getElementById('copy')) document.getElementById('copy').textContent = 'Copy';
    }, 2000);
  }
  async function copy() {
    let done = true;
    try {
      await navigator.clipboard.writeText(COMMAND);
      justCopied();
    } catch {
      clearTimeout(back);
      copied = done = false;
    }
    if (!busy) render();
    announce(done ? 'Copied.' : refused());
    return done;
  }
  const refused = () => `Couldn’t copy the command. It’s selected. Press ${SYSTEM === 'mac' ? 'Command-C' : 'Ctrl+C'}.`;
  const commandBox = () => [
    h('div', { class: 'cmd' },
      h('code', { id: 'setup-command' }, COMMAND),
      h('button', { class: 'btn', type: 'button', id: 'copy', onclick: copy }, copied ? 'Copied' : 'Copy')),
    copied === false && h('p', { class: 'fine', id: 'copy-why' }, refused()),
    more('does', 'What this command does', h('p', {}, 'It downloads Easel’s setup script, checks that it’s the one this version of Easel expects, then runs it. The script installs Easel’s helper and, if it’s missing, Claude Code. It never asks for your computer’s password.'))];
  // What is left to do, in Terminal.
  const inTerminal = () => h('ol', { class: 'steps' },
    h('li', {}, SYSTEM === 'mac' ? 'Open Terminal. Press Command-Space, type Terminal, then press Return.' : 'Open a terminal.'),
    h('li', {}, h('p', {}, SYSTEM === 'mac' ? 'Paste the setup command with Command-V and press Return.' : 'Paste the setup command with Ctrl+Shift+V and press Return.'), commandBox()));
  // Where the Terminal step stands, as far as this page can tell.
  const terminalState = () => (timedOut
    ? h('p', { class: 'status-line', id: 'cc-state' }, 'Easel stopped checking for now. Click “Check again” after the command finishes in Terminal.')
    : h('p', { class: 'status-line', id: 'cc-state' }, h('span', { class: 'pulse', 'aria-hidden': 'true' }), 'Waiting for Terminal…'));
  const again = () => h('button', { class: 'btn', type: 'button', id: 'again', disabled: Boolean(busy), onclick: () => ask({ type: 'ai-status' }, 'again') }, busy === 'again' ? 'Checking…' : 'Check again');
  // A computer the setup command is not for: say so, and point at what does work here.
  const otherSystem = () => [
    h('p', { id: 'no-system' }, SYSTEM === 'chromebook'
      ? 'Claude needs a Mac or Linux computer. ChatGPT works on this Chromebook.'
      : 'Claude needs a Mac or Linux computer. ChatGPT works on Windows.'),
    h('div', { class: 'actions' }, useChatGPT(), status.on && notNow())];

  // Chrome's own question: may Easel talk to a program on this computer? Only a page can ask
  // it, and Chrome shows it only in answer to a click. Asked again after a yes, it is not shown.
  let chromeSaidNo = false;
  async function allowHelper() {
    try {
      chromeSaidNo = !(await chrome.permissions.request({ permissions: ['nativeMessaging'] }));
    } catch {
      chromeSaidNo = true;
    }
    return !chromeSaidNo;
  }
  // Said under whichever button was pressed: the start of setup, or the Allow that asks again.
  const notAllowed = (again) => chromeSaidNo && h('p', { class: 'why', id: 'cc-why' }, again
    ? 'Easel still isn’t allowed to reach Claude Code. Click Allow, then choose Allow when Chrome asks.'
    : 'Chrome didn’t allow Easel to reach Claude Code, so nothing was set up. Click “Set up Claude” again and choose Allow.');
  const notNow = () => h('button', { class: 'btn', type: 'button', id: 'not-now', disabled: Boolean(busy), onclick: () => {
    chromeSaidNo = false;
    // While AI is on this is its switch: turned off as the switch does it, which also has the helper forget its copy.
    ask(status.on ? { type: 'ai-set', on: false } : { type: 'ai-setup', start: false }, 'not-now');
  } }, 'Not now');
  // On a card that has something to finish, once the student has begun it, or while AI is on and cannot run.
  const wayOut = () => (status.on || status.settingUp ? notNow() : null);

  function claudeCard() {
    const cc = status.claudeCode || { installed: false, claude: false };
    // Nothing left to set up: the card is the switch.
    const ready = cc.installed && cc.claude && !status.signingIn && cc.signedIn !== false;
    // Claude was set up here, or is being set up, and Chrome does not let Easel talk to its helper
    // (after an update of Easel it may ask again). Nothing is known about this computer until it does.
    const shut = cc.allowed === false && Boolean(status.on || status.settingUp);
    // (On a computer the setup command is not for, there are no steps to show, whatever was pressed elsewhere.)
    const started = !shut && !cc.restart && (cc.installed || (Boolean(status.settingUp) && HAS_COMMAND));
    const kids = [title(!ready && started && status.settingUp && !status.on ? 'Setting up Claude' : 'Claude')];
    // (After "Not now" the card is the start again, as it is for a permission Chrome does not give.)
    const stale = Boolean(cc.restart) && Boolean(status.on || status.settingUp);
    if (stale && cc.restarted) {
      // Easel has been started again once and still cannot reach the helper: the button is not offered a second time.
      kids.push(
        h('p', { id: 'cc-state' }, 'Chrome has allowed Easel to reach Claude Code, but restarting Easel wasn’t enough. Quit Chrome and open it again, then come back to this page.'),
        h('div', { class: 'actions' }, notNow()));
    } else if (stale) {
      // Chrome said yes while Easel's background part was already running, and gives the yes only to one started after it.
      kids.push(
        h('p', { id: 'cc-state' }, 'Chrome has allowed Easel to reach Claude Code. Easel has to restart once for that to take effect.'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn primary', type: 'button', id: 'restart', disabled: Boolean(busy), onclick: () => ask({ type: 'ai-restart' }, 'restart') }, 'Restart Easel'), notNow()),
        h('p', { class: 'fine' }, 'This page closes and comes back automatically. If it doesn’t, click the Easel icon in the toolbar.'));
    } else if (shut) {
      kids.push(
        h('p', { id: 'cc-state' }, 'Easel isn’t allowed to reach Claude Code on this computer, so AI can’t run on Claude. Click Allow, then choose Allow when Chrome asks.'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn primary', type: 'button', id: 'allow', disabled: Boolean(busy), onclick: async () => {
            if (await allowHelper()) ask({ type: 'ai-status' }, 'allow');
            else render();
          } }, 'Allow'),
          notNow()),
        notAllowed(true));
    } else if (!started) {
      // The start: one button. It copies the setup command, has Chrome ask its question, and shows the steps.
      if (HAS_COMMAND) {
        kids.push(
          h('p', {}, 'Uses Claude Code on this computer, with your own Claude account.'),
          h('div', { class: 'actions' },
            h('button', { class: 'btn primary big', type: 'button', id: 'connect', disabled: Boolean(busy), onclick: async () => {
              const copying = copy(); // in answer to the click, which is when a browser allows copying
              if (!(await allowHelper())) return render();
              if (await copying) justCopied(); // said on the steps, however long Chrome's question was open
              // Setup has begun, and that is all: AI turns on when the helper, Claude Code and the sign-in are all there.
              ask({ type: 'ai-setup', start: true }, 'connect');
            } }, 'Set up Claude')),
          notAllowed());
      } else {
        kids.push(otherSystem());
      }
      kids.push(h('p', { id: 'cc-state' }, 'Not connected.'));
    } else if (!cc.installed) {
      kids.push(
        inTerminal(),
        terminalState(),
        h('p', { class: 'fine' }, 'This page continues automatically. If Claude Code isn’t signed in, the Claude sign-in page opens in your browser along the way.'),
        h('div', { class: 'actions' },
          timedOut ? again() : null,
          notNow()));
    } else if (!cc.claude) {
      kids.push(
        checks(cc),
        h('p', { id: 'cc-missing' }, status.on ? 'Claude Code wasn’t found on this computer.' : 'Claude Code isn’t on this computer yet.'),
        HAS_COMMAND
          ? [h('p', {}, 'The setup command installs it. Run it once more in Terminal:'), commandBox(), terminalState()]
          : h('p', { id: 'cc-state' }, h('a', { href: 'https://claude.com/claude-code', target: '_blank', rel: 'noopener' }, 'Install Claude Code'), ', then click “Check again” on this page.'),
        h('div', { class: 'actions' }, again(), wayOut()));
    } else if (status.signingIn) {
      kids.push(
        checks(cc),
        h('p', { id: 'cc-state' }, 'The Claude sign-in page has opened in your browser. Sign in there with your Claude account. This page continues automatically when you’re done.'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', id: 'stop-sign-in', disabled: Boolean(busy), onclick: () => ask({ type: 'ai-sign-in', stop: true }, 'stop') }, 'Cancel')));
    } else if (cc.signedIn === false) {
      kids.push(
        checks(cc),
        h('p', { id: 'cc-state' }, 'Claude Code is on this computer, but it isn’t signed in.'),
        h('p', {}, 'Sign in with the Claude account you want Easel to use, your school’s if it gave you one. The page that opens is from Anthropic, the maker of Claude, and Claude Code keeps the sign-in. Easel is only told that it worked.'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn primary', type: 'button', id: 'sign-in', disabled: Boolean(busy), onclick: () => ask({ type: 'ai-sign-in' }, 'sign-in') }, busy === 'sign-in' ? 'Opening Claude…' : 'Sign in with Claude'), wayOut()),
        status.signIn && !status.signIn.ok && h('p', { class: 'why', id: 'sign-in-why' }, status.signIn.error));
    } else {
      // Everything is there, so there is nothing to set up: one switch, off until the student moves it.
      const on = busy === 'switch' ? wanted : Boolean(status.on);
      kids.push(
        switchRow(on, ['Claude Code', planOf(cc)].filter(Boolean).join(' · ')),
        h('div', { class: 'actions' }, testIt(on)),
        tested('Claude'),
        more('can', 'What it can and can’t do',
          h('p', {}, 'With AI off, Easel asks Claude Code for nothing but whether it’s signed in. With AI on, Easel asks it for summaries, for calculated grades, and for answers in Ask Easel. Each of these counts toward the limits of your Claude plan, like anything else you ask Claude Code.'),
          h('p', {}, 'For summaries, Claude Code is started with no tools. For questions, it may only read the copy of your class data that Easel hands it. It can’t change anything in Canvas or on this computer. Summaries and answers may contain mistakes. Check anything important in Canvas.')));
    }
    // An older helper goes on working; the same command brings the current one. Said here and nowhere else.
    if (cc.installed && cc.old && HAS_COMMAND) kids.push(h('p', { id: 'cc-old' }, 'The helper on this computer is an older one. Running the setup command again updates it.'), cc.claude ? commandBox() : null);
    kids.push(failed());
    return h('div', { class: 'card', id: 'provider-card' }, kids);
  }

  // ----- ChatGPT: the student's own plan, with nothing installed -----

  // 'open' while ChatGPT's sign-in page is open in its tab, 'finishing' once that has come back. The
  // sign-in is the background script's (see worker.js): it goes on when this page is reloaded or left.
  let flow = null;
  let gptNote = ''; // why a sign-in could not start, or what a sign-out could not do
  const tell = async (message) => {
    try {
      return (await chrome.runtime.sendMessage(message)) || null;
    } catch {
      return null;
    }
  };

  // In answer to the button. Chrome is asked first, while it still counts as the student's click:
  // may Easel reach OpenAI's sign-in and its models, and see the sign-in come back.
  async function connectChatGPT(options = {}) {
    gptNote = '';
    let allowed = false;
    try {
      allowed = await chrome.permissions.request({ origins: status.chatgpt.origins });
    } catch {
      allowed = false;
    }
    if (!allowed) {
      gptNote = 'Chrome didn’t allow Easel to reach OpenAI, so nothing was connected. Click “Continue with ChatGPT” again and choose Allow.';
      return render();
    }
    busy = 'gpt-connect';
    render();
    const begun = await tell({ type: 'chatgpt-begin', ...options });
    busy = null;
    if (!begun || !begun.ok) gptNote = (begun && begun.error) || 'Easel isn’t responding. Reload this page.';
    await followSignIn();
  }
  // How far the sign-in is, looked at again each time the background script notes it down.
  async function followSignIn() {
    const now = await tell({ type: 'ai-status' });
    if (now && now.chatgpt) status = now;
    render();
  }
  chrome.storage.onChanged.addListener((changes) => { if (changes['easel-chatgpt-open.tab']) followSignIn(); });
  async function signOutChatGPT() {
    await ask({ type: 'chatgpt-sign-out' }, 'gpt-sign-out');
    const out = status && status.chatgptSignedOut;
    gptNote = out && out.revoked === false ? 'Signed out here. Easel couldn’t tell ChatGPT just now. To be sure, remove Easel in your ChatGPT settings.' : '';
    render();
  }

  function chatgptCard() {
    const g = status.chatgpt || {};
    const who = g.email ? ` as ${g.email}` : '';
    const why = gptNote || (status.chatgptSignIn && status.chatgptSignIn.error);
    const note = () => [why && h('p', { class: 'why', id: 'gpt-why' }, why), failed()];
    const signOut = () => h('button', { class: 'btn', type: 'button', id: 'gpt-sign-out', disabled: Boolean(busy), onclick: signOutChatGPT }, busy === 'gpt-sign-out' ? 'Signing out…' : 'Sign out of ChatGPT');
    const card = (...kids) => h('div', { class: 'card', id: 'provider-card' }, title('ChatGPT'), kids);
    if (flow) {
      return card(
        h('p', { class: 'status-line', id: 'gpt-state' }, h('span', { class: 'pulse', 'aria-hidden': 'true' }),
          flow === 'finishing' ? 'Finishing the sign-in…' : 'The ChatGPT sign-in page is open in another tab. Sign in there and allow Easel to use your plan. This page continues automatically when you’re done.'),
        flow === 'open' && h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', id: 'gpt-cancel', disabled: Boolean(busy), onclick: () => ask({ type: 'chatgpt-cancel' }, 'gpt-cancel') }, 'Cancel')));
    }
    if (!g.signedIn) {
      return card(
        // Signing out turns AI off. So a known account that is signed out while AI is on was not signed out by the student.
        status.on && g.known && h('p', { class: 'why', id: 'gpt-expired' }, 'Your ChatGPT sign-in expired. Sign in again.'),
        h('p', {}, 'Sign in on OpenAI’s own page and allow Easel to use your plan. Nothing to install.'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn primary big gpt', type: 'button', id: 'gpt-connect', disabled: Boolean(busy), onclick: () => connectChatGPT() }, 'Continue with ChatGPT'), status.on && notNow()),
        h('p', { class: 'fine' }, 'Chrome asks once whether Easel may reach OpenAI, for the sign-in and for what AI writes. Then the ChatGPT sign-in page opens in a new tab, and this page continues automatically.'),
        g.known && h('p', { class: 'fine' }, h('button', { class: 'linkish', type: 'button', id: 'gpt-other', disabled: Boolean(busy), onclick: () => connectChatGPT({ fresh: true }) }, 'Use a different ChatGPT account')),
        h('p', { id: 'gpt-state' }, g.known && g.email ? `Not connected. Last connected as ${g.email}.` : 'Not connected.'),
        note());
    }
    if (!g.planUse) {
      return card(
        h('p', { id: 'gpt-state' }, `You’re signed in to ChatGPT${who}, but Easel wasn’t allowed to use your plan, so AI can’t run on it yet.`),
        h('div', { class: 'actions' },
          h('button', { class: 'btn primary', type: 'button', id: 'gpt-allow', disabled: Boolean(busy), onclick: () => connectChatGPT({ consent: true }) }, 'Continue with ChatGPT'), status.on && notNow(), signOut()),
        h('p', { class: 'fine' }, 'The ChatGPT page asks again whether Easel may use your plan. If it doesn’t offer that, your account or your school’s settings may not allow it.'),
        note());
    }
    // Connected: one switch, as with Claude.
    const on = busy === 'switch' ? wanted : Boolean(status.on);
    return card(
      switchRow(on, [g.email ? `ChatGPT plan · ${g.email} · ` : 'ChatGPT plan · ', h('a', { href: g.usagePage, target: '_blank', rel: 'noopener', id: 'gpt-usage' }, 'Manage usage')]),
      h('div', { class: 'actions' }, testIt(on), signOut()),
      tested('ChatGPT'),
      note(),
      more('can', 'What it can and can’t do',
        h('p', {}, 'With AI off, Easel asks ChatGPT for nothing. With AI on, Easel asks it for summaries, for calculated grades, and for answers in Ask Easel. Each of these counts toward the limits of your ChatGPT plan.'),
        h('p', {}, 'For a summary, Easel sends ChatGPT the text, and it can only respond. For a question, it may look things up in the copy of your class data that Easel holds, and in nothing else. It can’t change anything in Canvas, and it reaches nothing on this computer. Summaries and answers may contain mistakes. Check anything important in Canvas.')));
  }

  // Shown once, the first time Easel may use the student's plan (OpenAI asks apps to say so).
  function welcome() {
    const g = status.chatgpt || {};
    const open = document.getElementById('gpt-welcome');
    if (status.provider !== 'chatgpt' || !g.planUse || g.welcomed) {
      if (open) open.remove();
      return;
    }
    if (open) return;
    const box = h('dialog', { id: 'gpt-welcome', 'aria-labelledby': 'gpt-welcome-title' },
      h('h2', { id: 'gpt-welcome-title' }, 'Easel now uses your ChatGPT plan'),
      h('p', {}, 'Summaries, calculated grades, and Ask Easel use what’s included in your ChatGPT plan. You can see what Easel has used, and set a limit for it, in the ChatGPT settings.'),
      h('form', { method: 'dialog', class: 'actions' }, h('button', { class: 'btn primary', type: 'submit', id: 'gpt-got-it', autofocus: true }, 'OK')));
    // Closed with the button or with Escape: either way it has been seen.
    box.addEventListener('close', () => {
      box.remove();
      status = { ...status, chatgpt: { ...status.chatgpt, welcomed: true } };
      tell({ type: 'chatgpt-welcomed' });
      announce(held);
      held = '';
    });
    document.body.append(box);
    box.showModal();
  }

  // Claude or ChatGPT: which of the student's own accounts AI runs on. Two radio buttons:
  // Tab reaches the chosen one, the arrow keys move between them, Space or Return chooses.
  function picker(provider) {
    const ids = ['claude', 'chatgpt'];
    const option = (id, name, how) => h('button', { class: 'pick', type: 'button', role: 'radio', id: `pick-${id}`, 'aria-checked': String(provider === id), tabindex: provider === id ? '0' : '-1',
      disabled: Boolean(busy) || Boolean(flow), onclick: () => { if (provider !== id) { gptNote = ''; ask({ type: 'ai-provider', provider: id }, 'provider'); } } },
      h('span', { class: 'pick-name' }, name), h('span', { class: 'pick-how' }, how));
    return h('div', { class: 'picker', role: 'radiogroup', 'aria-label': 'Which AI Easel uses', onkeydown: (e) => {
      const at = ids.indexOf((e.target.id || '').replace('pick-', ''));
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (at < 0 || !step) return;
      e.preventDefault();
      const next = document.getElementById(`pick-${ids[(at + step + ids.length) % ids.length]}`);
      if (next && !next.disabled) next.focus();
    } },
      option('claude', 'Claude', 'One setup step in Terminal. Mac or Linux.'),
      option('chatgpt', 'ChatGPT', 'Sign in. Nothing to install.'));
  }

  // The whole of what is handed over, for the one chosen: said in full, one click away.
  const sent = (provider) => [
    h('p', {}, provider === 'chatgpt'
      ? 'With ChatGPT, nothing is sent while AI is off. When AI is on, Easel sends what it asks about straight to OpenAI, under your own ChatGPT account, and to no one else:'
      : 'With Claude, nothing is handed over while AI is off. When AI is on, it runs on Claude Code on this computer and nothing else. Easel hands what it asks about to Claude Code, which sends it to Anthropic under your own Claude account, as it does with anything you ask it:'),
    h('ul', { class: 'sent' },
      h('li', {}, 'For a summary: an announcement with its class and date, or an assignment’s instructions and rubric, its class, dates, and points, the pages it links to, and what the class says about it elsewhere'),
      h('li', {}, 'For a calculated grade: the class’s name, its syllabus, and the names, point values, categories, weights, and drop rules in its gradebook, but not your scores'),
      h('li', {}, provider === 'chatgpt'
        ? 'For a question: the question, the conversation so far, an overview of every class with your grade and what’s due, and whatever else the AI reads from your class data to answer it, such as your scores, announcements, syllabi, and the text of your class pages and files'
        : 'For a question: the question, the conversation so far, an overview of every class with your grade and what’s due, and whatever else Claude Code reads from its copy of your class data to answer it, such as your scores, announcements, syllabi, and the text of your class pages and files')),
    h('p', {}, provider === 'chatgpt'
      ? 'OpenAI’s privacy policy covers what OpenAI does with it.'
      : 'Easel itself sends none of it to Anthropic. Anthropic’s privacy policy covers what Anthropic does with it.'),
    h('p', {}, provider === 'chatgpt'
      ? 'Easel never sees your password. You sign in on OpenAI’s own page and allow Easel to use your plan. What Easel asks counts toward the limits of your ChatGPT plan, and Easel charges nothing.'
      : 'Easel never sees your password. You sign in on Anthropic’s own page. Your school may give you a Claude account. Easel charges nothing.'),
    h('p', {}, 'Easel works without AI. Looking at this page asks AI for nothing. With AI on, a summary or a calculated grade is written once and kept, and written again only when what it was written from changes in Canvas. ',
      h('a', { href: 'privacy.html' }, 'The privacy policy'), ' says this in full.')];

  // Why AI cannot run although it is on, as the end of a sentence; '' when it can, or is off.
  function until(provider) {
    if (!status.on || status.connected) return '';
    const cc = status.claudeCode || {};
    if (provider === 'chatgpt') return status.chatgpt && status.chatgpt.signedIn ? 'you allow Easel to use your ChatGPT plan' : 'you sign in to ChatGPT again';
    if (cc.restart) return cc.restarted ? 'you quit Chrome and open it again' : 'Easel restarts';
    if (cc.allowed === false) return 'you allow Easel to reach Claude Code again';
    return cc.installed && cc.claude ? 'you sign in to Claude again' : 'you set up Claude again';
  }

  let drawn = false;
  function render() {
    if (!status) return draw([h('div', { class: 'card' }, h('p', {}, 'Checking AI…'))]);
    const provider = status.provider === 'chatgpt' ? 'chatgpt' : 'claude';
    flow = status.chatgptTab || null;
    const stuck = until(provider);
    draw([
      h('p', { class: 'lede' }, `${stuck ? `AI is on, but it can’t run until ${stuck}.` : status.on ? 'AI is on.' : 'AI is off until you turn it on.'} It summarizes, calculates grades, and answers your questions on your own Claude or ChatGPT account, and Anthropic or OpenAI get what it works with, your grades included. Summaries and answers may contain mistakes.`),
      more('sent', 'What gets sent, and where', sent(provider)),
      picker(provider),
      provider === 'chatgpt' ? chatgptCard() : claudeCard()]);
    // Not allowed to copy: select the command, so one keystroke copies it.
    if (copied === false && document.getElementById('setup-command')) getSelection().selectAllChildren(document.getElementById('setup-command'));
    welcome();
    const now = SAID.map((id) => document.getElementById(id)).filter(Boolean).map((el) => el.textContent.trim()).filter(Boolean).join(' ');
    const ready = document.getElementById('switch') ? provider : '';
    const came = ready && ready !== connected ? `${provider === 'chatgpt' ? 'ChatGPT' : 'Claude'} is connected. AI is ${status.on ? 'on' : 'off'}.` : '';
    connected = ready;
    if (drawn && !quiet && (came || now !== spoken)) {
      const line = [came, now].filter(Boolean).join(' ');
      if (document.getElementById('gpt-welcome')) held = line;
      else announce(line);
    }
    spoken = now;
    // The section has its full height now: Settings can go to the part the link named.
    if (!drawn) {
      drawn = true;
      window.dispatchEvent(new Event('easel-drawn'));
    }
  }

  // "Erase everything", further down the page, also signs out of ChatGPT and forgets the choice made here.
  window.addEventListener('easel-erased', async () => {
    quiet = true;
    await ask(look());
    quiet = false;
  });
  // Back from Terminal, where the setup command was run again: an older helper may be the current one now.
  window.addEventListener('focus', async () => {
    if (busy || !status || !status.claudeCode || !status.claudeCode.old) return;
    const now = await tell(look());
    if (now && now.claudeCode && !busy) {
      status = now;
      render();
    }
  });

  render();
  ask(look());
})();
