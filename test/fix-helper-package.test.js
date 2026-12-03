// store/package.js after the December 3 audit: what goes into the store package is what git
// knows of, never a file .gitignore hides, and no package is written from a folder with
// changes that are not committed. Run on a copy of the project in its own git repository.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-fix-package-'));
after(() => fs.rmSync(copy, { recursive: true, force: true }));

const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
const git = (...args) => execFileSync('git', ['-c', 'user.name=Easel test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: copy, env, stdio: 'pipe' });
const pack = (...args) => spawnSync(process.execPath, [path.join(copy, 'store', 'package.js'), ...args], { cwd: copy, env, encoding: 'utf8' });
const zipNames = (file) => execFileSync('/usr/bin/unzip', ['-Z1', file], { encoding: 'utf8' }).trim().split('\n');

fs.cpSync(path.join(ROOT, 'extension-only'), path.join(copy, 'extension-only'), { recursive: true });
fs.mkdirSync(path.join(copy, 'store'));
for (const file of ['package.js', 'listing.json']) fs.copyFileSync(path.join(ROOT, 'store', file), path.join(copy, 'store', file));
fs.copyFileSync(path.join(ROOT, '.gitignore'), path.join(copy, '.gitignore'));
git('init', '-q');
git('add', '-A');
git('commit', '-qm', 'copy');

test('fix-helper package: a file .gitignore hides never ships, nor does a link', { skip: process.platform === 'win32' }, () => {
  fs.writeFileSync(path.join(copy, 'extension-only', 'signing.pem'), '-----BEGIN PRIVATE KEY-----');
  fs.writeFileSync(path.join(copy, 'extension-only', 'lib', 'debug.log'), 'token=secret');
  const out = path.join(copy, 'out');
  const run = pack('--out', out);
  assert.equal(run.status, 0, run.stderr);
  const names = zipNames(path.join(out, fs.readdirSync(out).find((f) => f.endsWith('.zip'))));
  assert.ok(names.includes('worker.js') && names.includes('manifest.json'));
  assert.ok(!names.some((name) => /\.pem$|\.log$/.test(name)), names.join(' '));
  // A link inside the folder is left out even by the check, whatever it points to.
  fs.symlinkSync(path.join(ROOT, 'package.json'), path.join(copy, 'extension-only', 'linked.json'));
  const { files } = require(path.join(copy, 'store', 'package.js'));
  assert.ok(!files().some(([name]) => name === 'linked.json'));
  fs.rmSync(path.join(copy, 'extension-only', 'linked.json'));
});

test('fix-helper package: nothing is packaged from a folder with changes that are not committed, and it says which', { skip: process.platform === 'win32' }, () => {
  fs.appendFileSync(path.join(copy, 'extension-only', 'worker.js'), '\n// changed\n');
  fs.writeFileSync(path.join(copy, 'extension-only', 'notes.txt'), 'a note');
  const out = path.join(copy, 'dirty');
  const run = pack('--out', out);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /^Not packaged: extension-only\/ has changes that are not committed\./);
  assert.match(run.stderr, /M extension-only\/worker\.js/);
  assert.match(run.stderr, /\?\? extension-only\/notes\.txt/);
  assert.ok(!fs.existsSync(out));
  // Checking alone still works while the work goes on.
  assert.equal(pack('--check').status, 0);
  // Committed: packaged, and the new file with it.
  git('add', '-A');
  git('commit', '-qm', 'more');
  assert.equal(pack('--out', out).status, 0);
  assert.ok(zipNames(path.join(out, fs.readdirSync(out).find((f) => f.endsWith('.zip')))).includes('notes.txt'));
});
