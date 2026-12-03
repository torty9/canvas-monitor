// helper/connect.sh after the December 3 audit, run for real in made-up home folders: --remove
// takes the copy of the class data too and says what it removed, a second run over a damaged
// note does not stop without a word, every run lists the extensions that may start the helper,
// and an odd home path, an id with a second line or a run as root are refused in plain words.
// Nothing is downloaded and the real Claude CLI is never started.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { build } = require('../helper/build');

const skip = process.platform === 'win32' ? 'the setup command is for Mac and Linux' : false;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-fix-connect-'));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

const ID = 'abcdefghijklmnopabcdefghijklmnop';
const OTHER = 'ponmlkjihgfedcbaponmlkjihgfedcba';
const made = skip ? null : build(path.join(dir, 'pages'), { tests: true });
const hostsDir = (home) => (process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support', 'Google', 'Chrome', 'NativeMessagingHosts') : path.join(home, '.config', 'google-chrome', 'NativeMessagingHosts'));
const manifestFile = (home) => path.join(hostsDir(home), 'com.easel.ai.json');

const fakeClaude = `#!/bin/bash
if [ "$1 $2" = "auth status" ]; then echo '{ "loggedIn": true, "subscriptionType": "pro" }'; else exit 1; fi
`;
function home(name) {
  const at = path.join(dir, name);
  fs.mkdirSync(path.join(at, '.local', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(at, '.local', 'bin', 'claude'), fakeClaude, { mode: 0o755 });
  return at;
}
function connect(at, args, env = {}) {
  const run = spawnSync('bash', [made.connect, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { HOME: at, PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, TMPDIR: os.tmpdir(), EASEL_HELPER_BASE: `file://${made.out}`, EASEL_NODE_DIST: 'file:///nowhere', EASEL_CLAUDE_INSTALL: 'file:///nowhere', ...env } });
  return { code: run.status, out: run.stdout + run.stderr };
}

test('fix-helper connect: --remove also deletes the copy of the class data, and says what it removed and what it left', { skip }, () => {
  const at = home('remove');
  assert.equal(connect(at, [ID]).code, 0);
  // What the helper wrote while it was used.
  fs.mkdirSync(path.join(at, '.easel', 'ai', 'chat', 'courses'), { recursive: true });
  fs.writeFileSync(path.join(at, '.easel', 'ai', 'chat', 'courses', 'BIO-101.md'), 'Grade: 91%');
  const removed = connect(at, ['--remove']);
  assert.equal(removed.code, 0, removed.out);
  assert.ok(!fs.existsSync(path.join(at, '.easel')), 'nothing of Easel\'s is left in the home folder');
  assert.ok(!fs.existsSync(manifestFile(at)));
  assert.ok(fs.existsSync(path.join(at, '.local', 'bin', 'claude')), 'Claude Code is left alone');
  assert.ok(removed.out.includes(`Removed from this computer:\n  - Easel's helper, in ${path.join(at, '.easel', 'helper')}\n  - the copy of your class data the helper kept for Claude, in ${path.join(at, '.easel', 'ai')}\n  - the browser's note that let Easel start the helper\n`), removed.out);
  assert.match(removed.out, /Claude Code itself is left as it is\. It keeps its own history of your conversations\nwith Ask Easel, in its own folder \(~\/\.claude\); Easel does not touch that\.\n$/);
  assert.doesNotMatch(removed.out, /is removed from this computer/);
  // Nothing there: said as that.
  const again = connect(at, ['--remove']);
  assert.equal(again.code, 0);
  assert.match(again.out, /^Easel's helper was not on this computer\. Nothing was removed\.\n/);
});

test('fix-helper connect: every run lists the extensions that may start the helper, also over a note that names none', { skip }, () => {
  const at = home('ids');
  const first = connect(at, [ID]);
  assert.equal(first.code, 0, first.out);
  assert.ok(first.out.includes(`\nExtensions that may start Easel's helper:\n  ${ID}\n\nDone. Go back to Easel.\n`), first.out);
  const second = connect(at, [OTHER]);
  assert.ok(second.out.includes(`\nExtensions that may start Easel's helper:\n  ${ID}\n  ${OTHER}\nTo allow only one, run the setup command with --remove, then again with that one's id.\n`), second.out);
  // A note emptied or damaged by hand: written afresh, and the run goes on to the end.
  fs.writeFileSync(manifestFile(at), '{ "name": "com.easel.ai", "allowed_origins": [] }\n');
  const damaged = connect(at, [ID]);
  assert.equal(damaged.code, 0, damaged.out);
  assert.match(damaged.out, /Connected to Chrome\.[\s\S]*\nDone\. Go back to Easel\.\n$/);
  assert.deepEqual(JSON.parse(fs.readFileSync(manifestFile(at), 'utf8')).allowed_origins, [`chrome-extension://${ID}/`]);
});

test('fix-helper connect: an id with a second line is refused', { skip }, () => {
  const at = home('two-lines');
  const run = connect(at, [`${ID}\nx", "chrome-extension://${OTHER}/`]);
  assert.notEqual(run.code, 0);
  assert.match(run.out, /is not Easel's id/);
  assert.ok(!fs.existsSync(manifestFile(at)));
});

test('fix-helper connect: a home folder whose path the launcher could not hold is refused before anything is written', { skip }, () => {
  for (const name of ['o"dd', 'cost $(touch HACKED) x', 'back`tick`', 'back\\slash']) {
    const at = home(name);
    const run = connect(at, [ID]);
    assert.notEqual(run.code, 0, name);
    assert.match(run.out, /the path of your home folder .* has a quote, a dollar sign, a backtick, a backslash or a control character in it/, name);
    assert.ok(!fs.existsSync(path.join(at, '.easel')) && !fs.existsSync(hostsDir(at)), name);
  }
  assert.ok(!fs.existsSync(path.join(process.cwd(), 'HACKED')) && !fs.existsSync(path.join(dir, 'HACKED')));
  // Spaces are fine, as before.
  const spaced = home('Sam Smith');
  assert.equal(connect(spaced, [ID]).code, 0);
});

test('fix-helper connect: run as root, it says so and does nothing', { skip }, () => {
  const at = home('root');
  const bin = path.join(dir, 'as-root');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'id'), '#!/bin/bash\nif [ "$1" = "-u" ]; then echo 0; else /usr/bin/id "$@"; fi\n', { mode: 0o755 });
  for (const args of [[ID], ['--remove']]) {
    const run = connect(at, args, { PATH: `${bin}:${path.dirname(process.execPath)}:/usr/bin:/bin` });
    assert.notEqual(run.code, 0);
    assert.match(run.out, /run the setup command as yourself, not as the administrator \(root\)\./);
  }
  assert.ok(!fs.existsSync(path.join(at, '.easel')));
});
