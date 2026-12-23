// The project's own tools: they work in a plain copy of the project, leave the final logo alone,
// and the notes beside them say what the screens say.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

const scratch = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-tools-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('in a copy without git, the packaging tests are skipped with a reason, and the packaging says what it needs', (t) => {
  const copy = scratch(t);
  for (const name of ['extension-only', 'store', 'test', 'package.json']) fs.cpSync(path.join(ROOT, name), path.join(copy, name), { recursive: true });
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; // or the inner run reports to this one instead of printing
  const out = execFileSync(process.execPath, ['--test', '--test-reporter=tap', 'test/extension-only-store.test.js', 'test/fix-style-policy.test.js'], { cwd: copy, env, encoding: 'utf8' });
  assert.match(out, /^# fail 0$/m);
  assert.match(out, /^# skipped 2$/m);
  assert.match(out, /# SKIP .*needs a git clone/);
  assert.throws(() => execFileSync(process.execPath, ['store/package.js', '--check'], { cwd: copy, encoding: 'utf8', stdio: 'pipe' }),
    (e) => /needs a git clone/.test(e.stderr) && !/\n\s+at /.test(e.stderr));
});

test('make-icons writes the PNG sizes and leaves the logo’s SVG alone', (t) => {
  const out = scratch(t);
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'make-icons.js'), out]);
  assert.deepEqual(fs.readdirSync(out).sort(), ['icon-128.png', 'icon-16.png', 'icon-32.png']);
});

test('the extension’s README quotes what the setup screen says when it stops checking', () => {
  const said = /'(Easel stopped checking for now[^']*)'/.exec(read('extension-only', 'pages', 'ai-page.js'));
  assert.ok(said, 'the sentence on the AI page');
  assert.ok(read('extension-only', 'README.md').replace(/\s+/g, ' ').includes(`"${said[1]}"`), said[1]);
});

test('a store picture that shows what only AI gives says so in its caption', () => {
  const script = read('store', 'screenshots.js');
  for (const name of ['3-ask-easel.png', '4-classes.png']) {
    const caption = new RegExp(`'${name}': \\['[^']*', '([^']*)'\\]`).exec(script);
    assert.match(caption[1], /^With AI on, /, name);
  }
});

test('the website’s pictures are taken by the same driver as the store’s', () => {
  for (const file of [['store', 'screenshots.js'], ['site', 'pictures.js']]) {
    const script = read(...file);
    assert.match(script, /require\('(\.\.\/store|\.)\/browser'\)/, file.join('/'));
    assert.doesNotMatch(script, /new Function|remote-debugging-port/, file.join('/'));
  }
});

test('the upload guide says what is in the store, and keeps the dated record in a file of its own', () => {
  const guide = read('store', 'listing.md');
  assert.doesNotMatch(guide, /Nothing here has been submitted/);
  assert.match(guide, /`1\.1\.1` never went live/);
  assert.match(guide, /\[`HISTORY\.md`\]\(HISTORY\.md\)/);
  assert.doesNotMatch(guide, /an assignment's summary/);
  assert.match(read('store', 'HISTORY.md'), /`1\.2\.0` has not been uploaded/);
});
