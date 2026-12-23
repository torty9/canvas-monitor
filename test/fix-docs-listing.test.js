// The listing and the README tell the truth about reading, the versions agree, and the
// files that tell people what to run describe the extension that is here.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');

test('the listing and the README say Easel reads while its page is open, not "never in the background"', () => {
  const { description } = JSON.parse(read('store', 'listing.json'));
  assert.doesNotMatch(description, /never reads in the background/);
  assert.match(description, /reads only while Easel is open, never when it's closed/);
  const readme = read('README.md').replace(/\s+/g, ' ');
  assert.doesNotMatch(readme, /never in the background/);
  assert.match(readme, /reads only while its page is open, never when it is closed/);
});

test('the reviewer note and the permission texts match what the first page and the sign-in do', () => {
  const guide = read('store', 'listing.md');
  assert.doesNotMatch(guide, /requests nothing from that address|Nothing is requested from it/);
  assert.match(guide, /sign-in tab itself loads that address[^|]*the extension fetches nothing from it/);
  const text = guide.replace(/\n> /g, ' ');
  assert.match(text, /reads no class data until one is given/);
  // Both boxes say that the first page looks at up to three open Canvas tabs, and stay inside their limits.
  const box = /Test instructions[^\n]*takes (\d+) characters\. Paste this \((\d+)\):\n\n> ([^\n]+)/.exec(guide);
  assert.ok(box, 'the reviewer box');
  assert.match(box[3], /up to three open instructure\.com tabs/);
  assert.equal(box[3].length, Number(box[2]), 'the stated length is the real one');
  assert.ok(box[3].length <= Number(box[1]));
  const perms = /one box for all host permissions \(([\d,]+) characters\)\. Paste this \((\d+)\):\n\n```\n([\s\S]*?)\n```/.exec(guide);
  assert.ok(perms, 'the host permission box');
  assert.equal(perms[3].length, Number(perms[2]), 'the stated length is the real one');
  assert.ok(perms[3].length <= Number(perms[1].replace(',', '')));
  assert.match(perms[3], /fetches nothing from it/);
});

test('the manifest, package.json and the listing guide agree on the version', () => {
  const version = JSON.parse(read('extension-only', 'manifest.json')).version;
  assert.equal(JSON.parse(read('package.json')).version, version);
  const guide = read('store', 'listing.md');
  // The guide's own paragraph on versions ends with the newest one.
  const paragraph = guide.slice(guide.indexOf('- **The version.**')).split('\n\n')[0];
  const named = [...paragraph.matchAll(/`(\d+\.\d+\.\d+)`/g)].map((m) => m[1]);
  assert.equal(named.at(-1), version, 'store/listing.md names the manifest\'s version last');
});

test('package.json names the license of the LICENSE file', () => {
  assert.match(read('LICENSE'), /^MIT License/);
  assert.equal(JSON.parse(read('package.json')).license, 'MIT');
  assert.match(read('README.md'), /MIT license/);
});

test('the test helper lives where the runner does not run it as a test', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'test', 'support', 'fake-openai.js')));
  assert.ok(!fs.existsSync(path.join(ROOT, 'test', 'fake-openai.js')));
});

test('the notes describe the extension that is here, not the removed server', () => {
  assert.doesNotMatch(read('extension-only', 'vendor', 'pdfjs', 'README.md'), /`extension\/lib\//);
  assert.doesNotMatch(read('.gitignore'), /\.env\.example/);
  const inner = read('extension-only', 'README.md').replace(/\s+/g, ' ');
  assert.doesNotMatch(inner, /Its tab is titled "Easel \(extension-only\)"/);
  assert.doesNotMatch(inner, /`summaries\.js` and `chat-context\.js` exist in both places/);
});

test('the GitHub check runs what exists, on two Node lines and two time zones', (t) => {
  // The check is a file GitHub only takes from a sign-in that may create workflows, so a
  // copy of the repository can be without it.
  if (!fs.existsSync(path.join(ROOT, '.github', 'workflows', 'test.yml'))) return t.skip('no .github/workflows/test.yml in this copy');
  const flow = read('.github', 'workflows', 'test.yml');
  assert.match(flow, /tz: \[UTC, Europe\/Berlin\]/);
  assert.match(flow, /node: \[22, 24\]/);
  for (const command of ['npm test', 'node store/package.js --check', 'node scripts/vendor-pdfjs.js --check']) assert.ok(flow.includes(`run: ${command}`), command);
  // The commands it names are in this repository, with that argument.
  assert.match(read('store', 'package.js'), /process\.argv\.includes\('--check'\)/);
  assert.match(read('scripts', 'vendor-pdfjs.js'), /process\.argv\.includes\('--check'\)/);
  // The actions by name only: a newer version of one is a needed edit, not a broken promise.
  const uses = [...flow.matchAll(/uses: (\S+?)@v\d+\b/g)].map((m) => m[1]);
  assert.equal(uses.length, (flow.match(/uses:/g) || []).length, 'every action is pinned to a major version');
  assert.deepEqual(uses.sort(), ['actions/checkout', 'actions/setup-node']);
});
