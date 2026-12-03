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

// ----- the command Easel shows, as a student pastes it -----

// The build as it is published (no test switches), served by a stand-in for curl: the address
// of the project's web pages leads to a folder here, and anything else is not found. It notes
// how it was called.
const { setupCommand, HELPER_BUILD } = require('../extension-only/lib/helper-setup');
function pages(name) {
  const folder = path.join(dir, name);
  build(folder);
  const bin = path.join(dir, `${name}-bin`);
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'curl'), [
    '#!/bin/bash',
    `printf '%s\\n' "$*" >> "${bin}/calls"`,
    'out="" url=""',
    'while [ $# -gt 0 ]; do',
    '  case "$1" in',
    '    -o) out="$2"; shift 2 ;;',
    '    --proto) shift 2 ;;',
    '    -*) shift ;;',
    '    *) url="$1"; shift ;;',
    '  esac',
    'done',
    'file="${url#https://torty9.github.io/canvas-monitor/}"',
    `if [ "$file" = "$url" ] || [ ! -f "${folder}/$file" ]; then echo "curl: (22) The requested URL returned error: 404" >&2; exit 22; fi`,
    `if [ -n "$out" ]; then cp "${folder}/$file" "$out"; else cat "${folder}/$file"; fi`,
    ''].join('\n'), { mode: 0o755 });
  return { folder, bin, calls: () => (fs.existsSync(path.join(bin, 'calls')) ? fs.readFileSync(path.join(bin, 'calls'), 'utf8').trim().split('\n') : []) };
}
// Pasted into a shell: bash, and zsh where this computer has it (a Mac's Terminal starts zsh).
const shells = skip ? [] : ['bash', 'zsh'].filter((shell) => spawnSync(shell, ['-c', 'exit 0']).status === 0);
// saved: where the command had the script written, read from the stand-in's note of how it was called. That is
// the file mktemp made, wherever it made it: a Mac's mktemp puts it in a folder of the system's, whatever TMPDIR says.
// left: which of those files are still there afterwards.
function paste(shell, at, site, command, env = {}) {
  const tmp = path.join(at, 'tmp');
  fs.mkdirSync(tmp, { recursive: true });
  const before = site.calls().length;
  const run = spawnSync(shell, ['-c', command], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { HOME: at, PATH: `${site.bin}:${withNode}`, TMPDIR: tmp, ...env } });
  const saved = site.calls().slice(before).map((call) => (/\/connect\.sh -o (\S+)$/.exec(call) || [])[1]).filter(Boolean);
  return { code: run.status, out: run.stdout + run.stderr, saved, left: saved.filter((file) => fs.existsSync(file)) };
}
const untouched = ['.fake-claude-auth', '.local', 'tmp']; // a made-up home in which nothing was installed

test('the command Easel shows: the script is downloaded, checked against what Easel carries, and then sets everything up', { skip }, async () => {
  const site = pages('site');
  assert.ok(fs.existsSync(path.join(site.folder, 'h', HELPER_BUILD, 'connect.sh')), 'the build Easel names is not the one this source makes: see test/fix-setup-command.test.js');
  assert.ok(shells.includes('bash'));
  for (const shell of shells) {
    const at = home(`pasted-${shell}`);
    const run = paste(shell, at, site, setupCommand(ID));
    assert.equal(run.code, 0, run.out);
    assert.match(run.out, /^Connecting Easel to Claude on this computer\.[\s\S]*Connected to Chrome\.[\s\S]*Claude Code is signed in[\s\S]*\nDone\. Go back to Easel\.\n$/, shell);
    assert.doesNotMatch(run.out, /not the one|not found|No such file/);
    assert.deepEqual(manifestOf(at).allowed_origins, [`chrome-extension://${ID}/`]);
    assert.deepEqual(await askHelper(at, { id: 1, cmd: 'status' }), { id: 1, ok: true, helper: 3, claude: true, signedIn: true, plan: 'max' });
    assert.deepEqual([run.saved.length, run.left], [1, []], 'the downloaded script is removed again');
  }
  // Two downloads per run, both from the build's own folder, over HTTPS only.
  const calls = site.calls();
  assert.equal(calls.length, 2 * shells.length);
  assert.deepEqual([...new Set(calls.map((call) => call.replace(/ -o \S+$/, '')))].sort(), [
    `--proto =https --tlsv1.2 -fsSL https://torty9.github.io/canvas-monitor/h/${HELPER_BUILD}/connect.sh`,
    `--proto =https --tlsv1.2 -fsSL https://torty9.github.io/canvas-monitor/h/${HELPER_BUILD}/easel-helper.tar.gz`]);
});

test('the command Easel shows: a script with one byte changed is not run, and a changed helper is not installed', { skip }, () => {
  // Whoever can write to the project's web pages changes one byte of the script. The file is as long as it was.
  const site = pages('changed-script');
  const script = path.join(site.folder, 'h', HELPER_BUILD, 'connect.sh');
  const bytes = fs.readFileSync(script);
  bytes[bytes.indexOf('Connecting Easel')] = 'K'.charCodeAt(0);
  fs.writeFileSync(script, bytes);
  for (const shell of shells) {
    const at = home(`changed-${shell}`);
    const run = paste(shell, at, site, setupCommand(ID));
    assert.equal(run.out, 'Easel: the setup script that was downloaded is not the one Easel expects. Nothing was run.\n', shell);
    assert.deepEqual([fs.readdirSync(at).sort(), run.saved.length, run.left], [untouched, 1, []], 'nothing was installed, and the download is gone');
  }
  // (That look is at the right place: the same command without its last step leaves the file there.)
  const kept = paste('bash', home('changed-kept'), site, setupCommand(ID).replace('; rm -f "$f")', ')'));
  assert.deepEqual([kept.saved.length, kept.left], [1, kept.saved]);
  fs.rmSync(kept.left[0]);
  assert.ok(site.calls().every((call) => /connect\.sh -o /.test(call)), 'the helper was never asked for');

  // The script is the right one and the helper next to it is not: the script's own check stops it.
  const other = pages('changed-helper');
  fs.appendFileSync(path.join(other.folder, 'h', HELPER_BUILD, 'easel-helper.tar.gz'), 'x');
  const at = home('changed-helper-home');
  const run = paste('bash', at, other, setupCommand(ID));
  assert.match(run.out, /the helper that was downloaded is not the one the setup command expects\. Nothing was installed\./);
  assert.ok(!fs.existsSync(path.join(at, '.easel', 'helper', 'app')) && !fs.existsSync(hostsDir(at)));

  // The pages cannot be reached: the command says so in curl's words and runs nothing.
  const gone = pages('gone');
  fs.rmSync(path.join(gone.folder, 'h'), { recursive: true });
  const nowhere = home('gone-home');
  const failed = paste('bash', nowhere, gone, setupCommand(ID));
  assert.match(failed.out, /^curl: \(22\)/);
  assert.deepEqual([fs.readdirSync(nowhere).sort(), failed.saved.length, failed.left], [untouched, 1, []]);
});

test('the command Easel shows: on a computer with neither shasum nor sha256sum it says so, and runs nothing', { skip }, () => {
  const site = pages('no-tool');
  // A computer's programs, less the two that work out a checksum.
  const few = path.join(dir, 'few-bin');
  fs.mkdirSync(few);
  for (const tool of ['mktemp', 'rm', 'cp', 'cat']) fs.symlinkSync(['/usr/bin', '/bin'].map((bin) => path.join(bin, tool)).find((file) => fs.existsSync(file)), path.join(few, tool));
  for (const shell of shells) {
    const at = home(`no-tool-${shell}`);
    const where = ['/bin', '/usr/bin'].map((bin) => path.join(bin, shell)).find((file) => fs.existsSync(file));
    const run = paste(where, at, site, setupCommand(ID), { PATH: `${site.bin}:${few}` });
    assert.equal(run.out, 'Easel: the setup script could not be checked, because this computer has neither shasum nor sha256sum. Nothing was run.\n', shell);
    assert.deepEqual([fs.readdirSync(at).sort(), run.saved.length, run.left], [untouched, 1, []]);
  }
  assert.ok(site.calls().every((call) => /connect\.sh -o /.test(call)), 'the helper was never asked for');
});

test('the command of earlier versions of Easel still works: the script at the top, piped into bash', { skip }, () => {
  const site = pages('top');
  const at = home('piped');
  const run = paste('bash', at, site, `curl -fsSL https://torty9.github.io/canvas-monitor/connect.sh | bash -s -- ${ID}`);
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /Connected to Chrome\.[\s\S]*\nDone\. Go back to Easel\.\n$/);
  assert.deepEqual(manifestOf(at).allowed_origins, [`chrome-extension://${ID}/`]);
  // The helper came from the top as well.
  assert.ok(site.calls().some((call) => call.includes('https://torty9.github.io/canvas-monitor/easel-helper.tar.gz')));
});
