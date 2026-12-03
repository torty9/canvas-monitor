// The setup command for Claude checks what it downloads. Easel carries the SHA-256 of one build
// of the setup script (extension-only/lib/helper-setup.js); helper/build.js publishes that build
// in a folder of its own, which is never changed. These tests hold the two together: whoever
// changes the helper or connect.sh is told what the extension's next version has to carry.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { build } = require('../helper/build');
const { HELPER_PAGES, HELPER_BUILD, HELPER_SCRIPT_SHA256, setupCommand } = require('../extension-only/lib/helper-setup');

const ROOT = path.join(__dirname, '..');
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const ID = 'abcdefghijklmnopabcdefghijklmnop';
const scratch = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-fix-setup-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
// What the developer is told when the extension's two values are not the ones this source builds.
const wanted = (pinned) => `The helper or helper/connect.sh has changed, so the setup command would check for a script that is no longer built.
In extension-only/lib/helper-setup.js set
  HELPER_BUILD = '${pinned.name}'
  HELPER_SCRIPT_SHA256 = '${pinned.sha256}'
and publish the new build before the Easel that carries these (store/listing.md, "When the helper changes").`;

test('fix-setup: the build also writes the script and the helper into a folder named after the build, which fetches from itself', (t) => {
  const dir = scratch(t);
  const made = build(path.join(dir, 'one'));
  // At the top, as before: what the earlier versions of Easel fetch.
  assert.deepEqual(fs.readdirSync(made.out).sort(), ['connect.sh', 'easel-helper.tar.gz', 'h']);
  const top = fs.readFileSync(made.connect, 'utf8');
  assert.match(top, /^BASE="https:\/\/torty9\.github\.io\/canvas-monitor"$/m);
  // The folder is named after the script at the top, which has the helper's checksum in it: either changing gives another folder.
  assert.equal(made.pinned.name, sha256(made.connect).slice(0, 12));
  assert.ok(top.includes(`HELPER_SHA="${made.sha}"`));
  assert.deepEqual(fs.readdirSync(path.join(made.out, 'h')), [made.pinned.name]);
  assert.deepEqual(fs.readdirSync(made.pinned.folder).sort(), ['connect.sh', 'easel-helper.tar.gz']);
  assert.ok(fs.readFileSync(made.pinned.archive).equals(fs.readFileSync(made.archive)));
  // Its script differs from the one at the top in one line: where it downloads the helper from.
  const kept = fs.readFileSync(made.pinned.connect, 'utf8');
  const differing = kept.split('\n').filter((line, n) => line !== top.split('\n')[n]);
  assert.deepEqual(differing, [`BASE="https://torty9.github.io/canvas-monitor/h/${made.pinned.name}"`]);
  assert.ok(kept.includes(`HELPER_SHA="${made.sha}"`));
  assert.ok(fs.statSync(made.pinned.connect).mode & 0o100);
  assert.doesNotMatch(kept, /EASEL_|<tests>|file:\/\//);
  assert.deepEqual([made.pinned.sha256, made.pinned.url], [sha256(made.pinned.connect), `https://torty9.github.io/canvas-monitor/h/${made.pinned.name}/connect.sh`]);
  // The same source gives the same folder and the same bytes: what is published can be checked against a fresh build.
  const again = build(path.join(dir, 'two'));
  assert.deepEqual([again.pinned.name, again.pinned.sha256, sha256(again.connect)], [made.pinned.name, made.pinned.sha256, sha256(made.connect)]);
  // The copy the tests run (with their switches) is another script, so it has a folder of another name.
  assert.notEqual(build(path.join(dir, 'tests'), { tests: true }).pinned.name, made.pinned.name);
  // A build into a folder that holds earlier builds leaves them as they are, and the same build twice is fine.
  fs.mkdirSync(path.join(made.out, 'h', 'aaaaaaaaaaaa'));
  fs.writeFileSync(path.join(made.out, 'h', 'aaaaaaaaaaaa', 'connect.sh'), 'an earlier build');
  build(made.out);
  assert.equal(fs.readFileSync(path.join(made.out, 'h', 'aaaaaaaaaaaa', 'connect.sh'), 'utf8'), 'an earlier build');
  assert.equal(sha256(made.pinned.connect), made.pinned.sha256);
});

test('fix-setup: a folder under h/ that holds other bytes is never written over, and then nothing is written at all', (t) => {
  const dir = scratch(t);
  const made = build(path.join(dir, 'pages'));
  for (const file of [made.pinned.connect, made.pinned.archive]) {
    const out = path.join(dir, path.basename(file));
    fs.cpSync(made.out, out, { recursive: true });
    const inFolder = path.join(out, 'h', made.pinned.name, path.basename(file));
    // As it would be on the web pages after someone changed it, or after a build of something else under this name.
    fs.appendFileSync(inFolder, '\n# changed\n');
    const before = sha256(inFolder);
    fs.rmSync(path.join(out, 'connect.sh'));
    assert.throws(() => build(out), (err) => err.message.includes(inFolder) && /is already there and is not what this build would write\. Nothing under h\/ is ever changed/.test(err.message));
    assert.equal(sha256(inFolder), before, 'left as it was');
    assert.ok(!fs.existsSync(path.join(out, 'connect.sh')), 'and the files at the top were not written either');
  }
});

test('fix-setup: a change to connect.sh alone gives another folder and another checksum, and the developer is told both', (t) => {
  const dir = scratch(t);
  const now = build(path.join(dir, 'now')).pinned;
  // The source of the helper, copied, with one line of connect.sh changed and nothing else.
  const copy = path.join(dir, 'copy');
  for (const folder of ['helper', 'host', 'lib']) fs.cpSync(path.join(ROOT, folder), path.join(copy, folder), { recursive: true });
  const script = path.join(copy, 'helper', 'connect.sh');
  const source = fs.readFileSync(script, 'utf8');
  assert.match(source, /^NODE_VERSION="v[\d.]+"$/m);
  fs.writeFileSync(script, source.replace(/^NODE_VERSION="v[\d.]+"$/m, 'NODE_VERSION="v99.0.0"'));
  const changed = require(path.join(copy, 'helper', 'build.js')).build(path.join(dir, 'changed'));
  assert.equal(changed.sha, build(path.join(dir, 'again')).sha, 'the helper itself is the same');
  assert.notEqual(changed.pinned.name, now.name, 'another folder: the published one is not written over');
  assert.notEqual(changed.pinned.sha256, now.sha256);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'changed', 'h')), [changed.pinned.name]);
  // What the test below would say: both values, and both new.
  const told = wanted(changed.pinned);
  assert.notEqual(told, wanted(now));
  assert.ok(told.includes(`HELPER_BUILD = '${changed.pinned.name}'`) && !told.includes(now.name) && !told.includes(now.sha256));
  // Published next to the build that is there already, each keeps its folder.
  fs.cpSync(path.join(dir, 'now', 'h'), path.join(dir, 'changed', 'h'), { recursive: true });
  assert.deepEqual(fs.readdirSync(path.join(dir, 'changed', 'h')).sort(), [changed.pinned.name, now.name].sort());
  assert.equal(sha256(path.join(dir, 'changed', 'h', now.name, 'connect.sh')), now.sha256);
});

test('fix-setup: the extension carries the folder and the checksum of the setup script this source builds', (t) => {
  const { pinned } = build(scratch(t));
  assert.deepEqual({ HELPER_BUILD, HELPER_SCRIPT_SHA256 }, { HELPER_BUILD: pinned.name, HELPER_SCRIPT_SHA256: pinned.sha256 }, wanted(pinned));
  assert.equal(`${HELPER_PAGES}/h/${HELPER_BUILD}/connect.sh`, pinned.url);
});

test('fix-setup: the command downloads to a file, checks it, and only then runs it', () => {
  const command = setupCommand(ID);
  // One line, so pasting it runs it as one command.
  assert.doesNotMatch(command, /\n/);
  // Nothing that was downloaded reaches a shell before it has been checked.
  assert.doesNotMatch(command, /\|\s*(ba|z)?sh\b|\bsh -c|\beval\b|<\(/);
  const steps = command.split(' && ');
  assert.equal(steps[0], '(f=$(mktemp)');
  assert.equal(steps[1], `curl --proto '=https' --tlsv1.2 -fsSL https://torty9.github.io/canvas-monitor/h/${HELPER_BUILD}/connect.sh -o "$f"`);
  assert.equal(steps[2], `case "$( (shasum -a 256 "$f" || sha256sum "$f") 2>/dev/null)" in "${HELPER_SCRIPT_SHA256} "*) bash "$f" ${ID};; `
    + '"") echo "Easel: the setup script could not be checked, because this computer has neither shasum nor sha256sum. Nothing was run.";; '
    + '*) echo "Easel: the setup script that was downloaded is not the one Easel expects. Nothing was run.";; esac; rm -f "$f")');
  assert.equal(steps.length, 3);
  // bash runs the file in one place only: behind the whole checksum.
  assert.equal(command.match(/\bbash\b/g).length, 1);
  assert.match(HELPER_BUILD, /^[0-9a-f]{12}$/);
  assert.match(HELPER_SCRIPT_SHA256, /^[0-9a-f]{64}$/);
  // Nothing in it that an interactive shell would take for more than text.
  assert.doesNotMatch(command, /[!`]/);
});
