// What is written down for whoever works on Easel matches what is here: the shared block of the
// stylesheets, and no pointer to a file that is gone.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

test('both stylesheets start with foundation.css, byte for byte', () => {
  const foundation = fs.readFileSync(path.join(ROOT, 'docs', 'liquid-glass', 'foundation.css'));
  for (const name of ['dashboard.css', 'todo.css']) {
    const css = fs.readFileSync(path.join(ROOT, 'extension-only', 'pages', name));
    assert.ok(css.subarray(0, foundation.length).equals(foundation), `${name} and docs/liquid-glass/foundation.css differ`);
  }
});

// Every file of the project that may name another, outside the files of other people.
function files(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const name = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) return ['.git', '.claude', 'vendor', 'build', 'social', 'node_modules', 'icon-options'].includes(entry.name) ? [] : files(name);
    return /\.(md|m?js|css|html|json|yml|sh)$/.test(entry.name) ? [name] : [];
  });
}

test('nothing names a document or a script of the docs that is not there', () => {
  // The names of the finished working papers that were removed, and of those they pointed at.
  const gone = /\b(RULINGS|SHOWCASE|MESSAGING|MOMENTS|DECISIONS|SPEC|REVIEW|PRIVACY-POLICY-PROPOSAL)\.md\b|extension-only-plan|\bshots\.js\b|\b0[1-4]-(apple|hig)-[a-z-]+\.md\b/;
  const named = files('.').filter((name) => name !== 'test/audit-tools-docs.test.js')
    .flatMap((name) => read(name).split('\n').filter((line) => gone.test(line)).map((line) => `${name}: ${line.trim().slice(0, 120)}`));
  assert.deepEqual(named, []);
});
