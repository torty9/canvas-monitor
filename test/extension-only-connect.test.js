// The one line a student pastes to connect Claude (helper/connect.sh, as helper/build.js
// makes it), run for real in a made-up home folder. Nothing is downloaded from the internet:
// the helper comes from the build, and nodejs.org and Anthropic's installer are stand-ins.
// The real Claude CLI is never started.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync, execFileSync } = require('node:child_process');
const { build, helperFiles } = require('../helper/build');

const skip = process.platform === 'win32' ? 'the line is for Mac and Linux' : false;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-connect-'));
const started = [];
after(() => {
  for (const child of started) if (child.exitCode == null) child.kill('SIGKILL');
  fs.rmSync(dir, { recursive: true, force: true });
});

const ID = 'abcdefghijklmnopabcdefghijklmnop';
const OTHER = 'ponmlkjihgfedcbaponmlkjihgfedcba';
// Built with the test switches, which the published script leaves out (test/fix-helper-build.test.js).
const made = skip ? null : build(path.join(dir, 'pages'), { tests: true });
const hostsDir = (home) => (process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support', 'Google', 'Chrome', 'NativeMessagingHosts') : path.join(home, '.config', 'google-chrome', 'NativeMessagingHosts'));
const manifestOf = (home) => JSON.parse(fs.readFileSync(path.join(hostsDir(home), 'com.easel.ai.json'), 'utf8'));

// A stand-in for Claude Code: its sign-in is a file in the home folder that says "in" or "out".
const fakeClaude = `#!/bin/bash
auth="$HOME/.fake-claude-auth"
if [ "$1 $2" = "auth status" ]; then
  if grep -q in "$auth" 2>/dev/null; then echo '{ "loggedIn": true, "authMethod": "claude.ai", "subscriptionType": "max" }'; else echo '{ "loggedIn": false, "authMethod": "none" }'; exit 1; fi
elif [ "$1 $2" = "auth login" ]; then echo "login" >> "$auth.log"; echo in > "$auth"
else exit 1; fi
`;
function home(name, { claude = 'in' } = {}) {
  const at = path.join(dir, name);
  fs.mkdirSync(at, { recursive: true });
  if (claude) {
    fs.mkdirSync(path.join(at, '.local', 'bin'), { recursive: true });
    fs.writeFileSync(path.join(at, '.local', 'bin', 'claude'), fakeClaude, { mode: 0o755 });
    fs.writeFileSync(path.join(at, '.fake-claude-auth'), claude);
  }
  return at;
}
const withNode = `${path.dirname(process.execPath)}:/usr/bin:/bin`;
function connect(at, args, env = {}) {
  const run = spawnSync('bash', [made.connect, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { HOME: at, PATH: withNode, TMPDIR: os.tmpdir(), EASEL_HELPER_BASE: `file://${made.out}`, EASEL_NODE_DIST: 'file:///nowhere', EASEL_CLAUDE_INSTALL: 'file:///nowhere', ...env } });
  return { code: run.status, out: run.stdout + run.stderr };
}
// Starts the installed helper the way the browser does and asks it one thing.
function askHelper(at, message) {
  return new Promise((resolve, reject) => {
    const child = spawn(manifestOf(at).path, [], { env: { HOME: at, PATH: '/usr/bin:/bin' }, stdio: ['pipe', 'pipe', 'inherit'] });
    started.push(child);
    let buffered = Buffer.alloc(0);
    child.stdout.on('data', (chunk) => {
      buffered = Buffer.concat([buffered, chunk]);
      if (buffered.length < 4 || buffered.length < 4 + buffered.readUInt32LE(0)) return;
      resolve(JSON.parse(buffered.subarray(4, 4 + buffered.readUInt32LE(0)).toString('utf8')));
      child.stdin.end();
    });
    child.on('exit', (code) => reject(new Error(`the helper stopped (${code}) without answering`)));
    const body = Buffer.from(JSON.stringify(message));
    const header = Buffer.alloc(4);
    header.writeUInt32LE(body.length, 0);
    child.stdin.write(Buffer.concat([header, body]));
  });
}

test('the build: the helper and exactly the files it loads, and the line checks what it downloads', { skip }, () => {
  assert.deepEqual(helperFiles().filter((f) => !f.startsWith('lib/')), ['host/ai-host.js']);
  assert.deepEqual(execFileSync('tar', ['-tzf', made.archive], { encoding: 'utf8' }).trim().split('\n').sort(), made.files);
  const script = fs.readFileSync(made.connect, 'utf8');
  assert.ok(script.includes(`HELPER_SHA="${made.sha}"`));
  assert.equal(made.sha, crypto.createHash('sha256').update(fs.readFileSync(made.archive)).digest('hex'));
  // Everything runs inside one function called on the last line, so half a download does nothing.
  assert.match(script, /\nmain "\$@"\n$/);
  // It asks for no administrator rights and downloads from three named places only.
  assert.doesNotMatch(script, /\bsudo\b/);
  assert.deepEqual([...new Set(script.match(/https:\/\/[a-z0-9.-]+/g))].sort(), ['https://claude.ai', 'https://claude.com', 'https://nodejs.org', 'https://torty9.github.io']);
});

test('one line: the helper is installed, the browser is told, and it answers Easel and no one else', { skip }, async () => {
  const at = home('signed-in');
  const run = connect(at, [ID]);
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /using the one on this computer[\s\S]*Claude Code\n {2}already on this computer[\s\S]*Connected to Chrome\.[\s\S]*Claude Code is signed in[\s\S]*\nDone\. Go back to Easel\.\n$/);
  // What the student reads has no path of the browser's in it; --verbose adds them.
  assert.doesNotMatch(run.out, /NativeMessagingHosts|Almost done/);
  const verbose = connect(at, ['--verbose', ID]);
  assert.equal(verbose.code, 0, verbose.out);
  assert.ok(verbose.out.includes(`  Connected to Chrome.\n    ${path.join(hostsDir(at), 'com.easel.ai.json')}\n`), verbose.out);
  const manifest = manifestOf(at);
  assert.deepEqual({ ...manifest, path: null }, { name: 'com.easel.ai', description: 'Lets the Easel extension use Claude Code on this computer', path: null, type: 'stdio', allowed_origins: [`chrome-extension://${ID}/`] });
  assert.equal(manifest.path, path.join(at, '.easel', 'helper', 'easel-ai-host'));
  assert.ok(fs.statSync(manifest.path).mode & 0o100, 'the browser can start it');
  assert.ok(!fs.existsSync(path.join(at, '.easel', 'helper', 'node')), 'no second Node when the computer has one');
  assert.ok(!fs.existsSync(path.join(at, '.fake-claude-auth.log')), 'signed in already: no sign-in is started');
  // Started the way the browser starts it, with the bare environment the browser gives it.
  assert.deepEqual(await askHelper(at, { id: 1, cmd: 'status' }), { id: 1, ok: true, helper: 3, claude: true, signedIn: true, plan: 'max' });

  // Run again for another copy of Easel: both may use it. Nothing is asked twice.
  assert.equal(connect(at, [OTHER]).code, 0);
  assert.deepEqual(manifestOf(at).allowed_origins, [`chrome-extension://${ID}/`, `chrome-extension://${OTHER}/`]);

  // Taken away again, on request. Claude Code is left alone.
  const removed = connect(at, ['--remove']);
  assert.equal(removed.code, 0, removed.out);
  assert.deepEqual([fs.existsSync(path.join(hostsDir(at), 'com.easel.ai.json')), fs.existsSync(path.join(at, '.easel', 'helper')), fs.existsSync(path.join(at, '.local', 'bin', 'claude'))], [false, false, true]);
});

test('one line, on a computer with nothing: Node and Claude Code are fetched, and the sign-in is opened', { skip }, async () => {
  const at = home('bare', { claude: null });
  // nodejs.org, as a folder: an archive laid out like theirs, whose "node" is the one running this test.
  const version = fs.readFileSync(made.connect, 'utf8').match(/NODE_VERSION="(v[\d.]+)"/)[1];
  const platform = `${process.platform}-${process.arch === 'arm64' ? 'arm64' : 'x64'}`;
  const name = `node-${version}-${platform}`;
  const dist = path.join(dir, 'dist', version);
  fs.mkdirSync(path.join(dir, 'unpacked', name, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'unpacked', name, 'bin', 'node'), `#!/bin/bash\nif [ "$1" = "--version" ]; then echo ${version}; exit 0; fi\nexec "${process.execPath}" "$@"\n`, { mode: 0o755 });
  fs.mkdirSync(dist, { recursive: true });
  execFileSync('tar', ['-czf', path.join(dist, `${name}.tar.gz`), '-C', path.join(dir, 'unpacked'), name]);
  const nodeSha = crypto.createHash('sha256').update(fs.readFileSync(path.join(dist, `${name}.tar.gz`))).digest('hex');
  // Anthropic's installer, as a script that puts a signed-out Claude Code where the real one goes.
  const installer = path.join(dir, 'install-claude.sh');
  fs.writeFileSync(installer, `mkdir -p "$HOME/.local/bin"\ncat > "$HOME/.local/bin/claude" <<'CLAUDE'\n${fakeClaude}CLAUDE\nchmod 755 "$HOME/.local/bin/claude"\necho out > "$HOME/.fake-claude-auth"\n`);
  const bare = { PATH: '/usr/bin:/bin', EASEL_NODE_DIST: `file://${path.join(dir, 'dist')}`, EASEL_CLAUDE_INSTALL: `file://${installer}` };

  // A download that is not what nodejs.org published: refused, and the browser is told nothing.
  const tampered = connect(at, [ID], { ...bare, EASEL_NODE_SHA: 'f'.repeat(64) });
  assert.notEqual(tampered.code, 0);
  assert.match(tampered.out, /does not match what nodejs\.org published\. Nothing was installed\./);
  assert.ok(!fs.existsSync(path.join(hostsDir(at), 'com.easel.ai.json')) && !fs.existsSync(path.join(at, '.easel', 'helper', 'node')) && !fs.existsSync(path.join(at, '.local', 'bin', 'claude')));

  const run = connect(at, [ID], { ...bare, EASEL_NODE_SHA: nodeSha });
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /downloading a private copy from nodejs\.org[\s\S]*not here yet: running Anthropic's installer[\s\S]*Its sign-in page is opening in your browser[\s\S]*\nDone\. Go back to Easel\.\n/);
  assert.equal(fs.readFileSync(path.join(at, '.fake-claude-auth.log'), 'utf8'), 'login\n', 'Claude Code\'s own sign-in, once');
  // The helper runs on the private copy, finds Claude Code where the installer put it, and sees it signed in.
  assert.match(fs.readFileSync(manifestOf(at).path, 'utf8'), new RegExp(`for node in "${path.join(at, '.easel', 'helper', 'node', 'bin', 'node').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
  assert.deepEqual(await askHelper(at, { id: 1, cmd: 'status' }), { id: 1, ok: true, helper: 3, claude: true, signedIn: true, plan: 'max' });

  // Run again: what is there is kept. Nothing is downloaded twice (nodejs.org is unreachable here) and nothing is asked.
  const again = connect(at, [ID], { PATH: '/usr/bin:/bin' });
  assert.equal(again.code, 0, again.out);
  assert.match(again.out, /Easel's own copy is already here[\s\S]*already on this computer[\s\S]*Claude Code is signed in/);
});

test('one line: a wrong id, a missing id or a damaged download installs nothing', { skip }, () => {
  const at = home('refused');
  for (const [args, said] of [[[], /missing Easel's id/], [['not-an-id'], /is not Easel's id/], [[ID, '; rm -rf ~'], /is not Easel's id/], [[ID.toUpperCase()], /is not Easel's id/]]) {
    const run = connect(at, args);
    assert.notEqual(run.code, 0);
    assert.match(run.out, said);
  }
  const damaged = connect(at, [ID], { EASEL_HELPER_SHA: '0'.repeat(64) });
  assert.notEqual(damaged.code, 0);
  assert.match(damaged.out, /is not the one the setup command expects\. Nothing was installed\./);
  assert.ok(!fs.existsSync(path.join(at, '.easel', 'helper', 'app')) && !fs.existsSync(hostsDir(at)));
  // A sign-in the student does not finish is not a failure: the settings page has the button.
  const out = home('signed-out', { claude: 'out' });
  fs.writeFileSync(path.join(out, '.local', 'bin', 'claude'), fakeClaude.replace('echo in > "$auth"', 'true'), { mode: 0o755 });
  const unfinished = connect(out, [ID]);
  assert.equal(unfinished.code, 0, unfinished.out);
  assert.match(unfinished.out, /The sign-in was not finished\. That is fine[\s\S]*"Sign in with Claude"[\s\S]*\nAlmost done\. Finish signing in under AI in Easel's Settings\.\n$/);
  // Only a setup with nothing left to do says "Done."
  assert.doesNotMatch(unfinished.out, /Done\./);
  // No wording of the script calls the command "the line".
  assert.doesNotMatch(fs.readFileSync(made.connect, 'utf8').split('\n').filter((line) => !line.startsWith('#')).join('\n'), /\b(this|the|whole) line\b|AI settings/);
});
