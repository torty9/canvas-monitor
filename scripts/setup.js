// One-time setup: asks for the link to your school's Canvas, writes .env, registers the helper
// that lets the toolbar button start Easel, and says what is left to do in Chrome.
//
//   npm run setup                                  asks for the link
//   npm run setup -- --canvas school.instructure.com   does not ask
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline/promises');
const { spawnSync } = require('child_process');
const { canvasAddress, whyNotCanvas, looksLikeCanvas, withCanvas, canvasIn } = require('../lib/setup');
const { findClaude } = require('../lib/chat');
const { EXTENSION_DIR } = require('../lib/extension');

const ROOT = path.join(__dirname, '..');
const ENV_FILE = path.join(ROOT, '.env');
const EXAMPLE_FILE = path.join(ROOT, '.env.example');

const say = (text = '') => console.log(text);
const done = (text) => say(`  ✓ ${text}`);
const note = (text) => say(`  ! ${text}`);

async function main() {
  say('\nEasel setup\n');

  // 1. What this computer needs.
  const node = Number(process.versions.node.split('.')[0]);
  if (node < 22) {
    note(`Easel needs Node 22 or newer; this is Node ${process.versions.node}. Install a current Node from https://nodejs.org and run setup again.`);
    process.exit(1);
  }
  const mac = process.platform === 'darwin';
  if (!mac) note('Easel is built for macOS. Elsewhere the dashboard runs, but syllabus PDFs cannot be read and the toolbar button cannot start it; use "npm start".');
  const chrome = ['/Applications/Google Chrome.app', path.join(os.homedir(), 'Applications', 'Google Chrome.app')].some((p) => fs.existsSync(p));
  if (mac && !chrome) note('Google Chrome was not found. Easel reads Canvas through Chrome; install it from https://www.google.com/chrome and run setup again.');

  // 2. Which Canvas.
  const envText = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : fs.existsSync(EXAMPLE_FILE) ? fs.readFileSync(EXAMPLE_FILE, 'utf8') : '';
  const current = fs.existsSync(ENV_FILE) ? canvasIn(envText) : null;
  const flag = process.argv.indexOf('--canvas');
  const given = flag >= 0 ? process.argv[flag + 1] : (process.argv.find((a) => a.startsWith('--canvas=')) || '').slice(9) || null;
  let address = null;
  if (given) {
    const why = whyNotCanvas(given);
    if (why) {
      note(why);
      process.exit(1);
    }
    address = canvasAddress(given);
    if ((await looksLikeCanvas(address)) === false) note(`${address} did not answer like Canvas. Using it anyway; change it by running setup again.`);
  } else if (!process.stdin.isTTY) {
    address = current;
    if (!address) {
      note('No Canvas link yet. Run: npm run setup -- --canvas <the link to your school\'s Canvas>');
      process.exit(1);
    }
  } else {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    say('Which Canvas does your school use? Open Canvas in Chrome and copy the link from the bar at the top,');
    say('for example https://school.instructure.com or https://canvas.school.edu.');
    while (!address) {
      const typed = (await rl.question(current ? `\nCanvas link [${current}]: ` : '\nCanvas link: ')).trim();
      const why = typed || !current ? whyNotCanvas(typed) : null;
      if (why) {
        note(why);
        continue;
      }
      const candidate = typed ? canvasAddress(typed) : current;
      const found = await looksLikeCanvas(candidate);
      if (found) address = candidate;
      else {
        note(found === false ? `${candidate} answered, but not like Canvas does.` : `Couldn't reach ${candidate}. Check the link and your internet connection.`);
        if (/^y/i.test(await rl.question('  Use it anyway? [y/N] '))) address = candidate;
      }
    }
    rl.close();
  }
  fs.writeFileSync(ENV_FILE, withCanvas(envText, address));
  done(`Canvas: ${address} (saved in .env)`);

  // 3. The helper that lets the toolbar button start the dashboard.
  if (mac) {
    const run = spawnSync(process.execPath, [path.join(__dirname, 'install-launcher.js')], { encoding: 'utf8' });
    if (run.status === 0) done('Toolbar button can start Easel (helper registered with Chrome)');
    else note(`Could not register the helper that starts Easel from the toolbar: ${(run.stderr || run.stdout || '').trim().split('\n').pop()}`);
  }

  // 4. The optional AI features.
  const claude = findClaude(process.env.CLAUDE_BIN || (/^\s*CLAUDE_BIN\s*=\s*(.*?)\s*$/m.exec(envText) || [])[1] || null);
  if (claude) {
    // Found is all that was checked: whether it is signed in only shows when it is first asked something.
    done(`Claude Code found (${claude}). If you have never used it, run "claude" once to sign in; summaries and Ask Easel work after that.`);
  } else {
    note('Claude Code not found: summaries, the calculated grade and Ask Easel stay off. Everything else works.');
    say('    To turn them on, install Claude Code (https://claude.com/claude-code), run "claude" once to sign in');
    say('    (it needs a paid Claude plan), then start Easel again.');
  }

  // 5. What is left, which only you can do in Chrome.
  say('\nTwo steps left, both in Chrome:\n');
  say('  1. Add the extension. Open chrome://extensions, turn on "Developer mode" (top right),');
  say('     click "Load unpacked" and choose this folder:');
  say(`       ${EXTENSION_DIR}`);
  if (mac) say('     In the file picker, press ⌘⇧G and paste the path.');
  say(`  2. Sign in to Canvas in Chrome (${address}), then click the Easel Sync button in the toolbar`);
  say('     (the puzzle-piece menu lists it; pin it there). It starts Easel and opens your dashboard.\n');
  if (!mac) say('  On this computer start Easel yourself: npm start, then open http://localhost:4747\n');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
