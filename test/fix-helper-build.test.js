// helper/build.js after the December 3 audit: the same bytes on every build, every file the
// helper requires however the name is quoted, and no test switches in what is published.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { build, helperFiles, published } = require('../helper/build');

const skip = process.platform === 'win32' ? 'the archive is checked with tar' : false;

test('fix-helper build: two builds of the same files are the same bytes', { skip }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-fix-build-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const one = build(path.join(dir, 'one'));
  // Files touched in between: their times do not reach the archive.
  const entry = path.join(__dirname, '..', 'host', 'ai-host.js');
  const was = fs.statSync(entry);
  fs.utimesSync(entry, new Date(Date.now() + 60000), new Date(Date.now() + 60000));
  let two;
  try {
    two = build(path.join(dir, 'two'));
  } finally {
    fs.utimesSync(entry, was.atime, was.mtime);
  }
  assert.equal(one.sha, two.sha);
  assert.ok(fs.readFileSync(one.connect).equals(fs.readFileSync(two.connect)));
  // An archive tar reads, with the files in order, owned by nobody, all with the same time.
  const listing = execFileSync('tar', ['-tzvf', one.archive], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', LC_ALL: 'C', LANG: 'C' } }).trim().split('\n');
  assert.deepEqual(execFileSync('tar', ['-tzf', one.archive], { encoding: 'utf8' }).trim().split('\n'), one.files);
  // As the Mac's tar lists a file ("0 0  0  14575 Jan  1  2026"), or Linux's ("0/0  14575 2026-01-01 00:00").
  for (const line of listing) assert.match(line, /^-rw-r--r-- +(0 +0 +0 +\d+ +Jan {1,2}1 {1,2}2026|0\/0 +\d+ +2026-01-01 00:00) /, line);
  // What it unpacks to is the source byte for byte, less the tests' switches.
  const out = path.join(dir, 'unpacked');
  fs.mkdirSync(out);
  execFileSync('tar', ['-xzf', one.archive, '-C', out]);
  for (const file of one.files) {
    const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    assert.equal(fs.readFileSync(path.join(out, file), 'utf8'), published(file, source), file);
  }
  const host = fs.readFileSync(path.join(out, 'host', 'ai-host.js'), 'utf8');
  assert.doesNotMatch(host, /EASEL_|<tests>/);
  assert.match(host, /process\.env\.CLAUDE_BIN/); // a setting for students, not a test switch
  assert.equal(spawnSync(process.execPath, ['--check', path.join(out, 'host', 'ai-host.js')]).status, 0);
});

test('fix-helper build: every block of test switches is left out, and a switch left anywhere stops the build', () => {
  const two = 'a\n# <tests> one\nB="${EASEL_ONE:-x}"\n# </tests>\nb\n  // <tests> two\n  x = process.env.EASEL_TWO;\n  // </tests>\nc\n';
  assert.equal(published('x', two), 'a\nb\nc\n');
  assert.throws(() => published('connect.sh', 'a\nB="${EASEL_HELPER_BASE:-x}"\n'), /connect\.sh would be published with the test switch EASEL_HELPER_BASE/);
  assert.throws(() => published('host/ai-host.js', '// <tests>\nx\n'), /test switch <tests>/);
});

test('fix-helper build: a require is followed whether its name is in single, double or back quotes', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-fix-requires-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'host'));
  fs.mkdirSync(path.join(root, 'lib'));
  fs.writeFileSync(path.join(root, 'host', 'ai-host.js'), "require('../lib/a');\nrequire(\"../lib/b\");\nrequire( `../lib/c.js` );\nrequire('fs');\n");
  fs.writeFileSync(path.join(root, 'lib', 'a.js'), '');
  fs.writeFileSync(path.join(root, 'lib', 'b.js'), 'require("./d")');
  fs.writeFileSync(path.join(root, 'lib', 'c.js'), '');
  fs.writeFileSync(path.join(root, 'lib', 'd.js'), '');
  assert.deepEqual(helperFiles(root), ['host/ai-host.js', 'lib/a.js', 'lib/b.js', 'lib/c.js', 'lib/d.js']);
});

test('fix-helper build: the published connect.sh has no test switches, and downloads only over HTTPS', { skip }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-fix-publish-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const published = fs.readFileSync(build(dir).connect, 'utf8');
  assert.doesNotMatch(published, /EASEL_|<tests>|=https,file|file:\/\//);
  assert.equal(spawnSync('bash', ['-n', path.join(dir, 'connect.sh')]).status, 0);
  assert.match(published, /\nPROTO="=https"\n/);
  // Every download goes through the one function that sets the protocol and the TLS version.
  const code = published.split('\n').filter((line) => !/^\s*#/.test(line));
  assert.deepEqual(code.filter((line) => /\bcurl\b/.test(line)).map((line) => line.trim()), ['fetch() { curl --proto "$PROTO" --tlsv1.2 "$@"; }']);
  // Anthropic's installer is downloaded to a file first and never piped into bash.
  assert.doesNotMatch(code.join('\n'), /\|\s*bash/);
  assert.match(published, /fetch -fsSL "\$CLAUDE_INSTALL" -o "\$tmp\/install-claude\.sh" \|\| fail/);
  // The tests' copy keeps them.
  assert.match(fs.readFileSync(build(path.join(dir, 'tests'), { tests: true }).connect, 'utf8'), /EASEL_HELPER_BASE/);
});
