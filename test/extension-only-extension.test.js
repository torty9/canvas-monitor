// The extension-only Easel as an extension (extension-only/): a separate one from Easel Sync
// in extension/, with an identity of its own, no address of the local dashboard, and no key
// for any AI service. Its background script is loaded here the way Chrome loads it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const EXT = path.join(ROOT, 'extension-only');
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');
// Everything Easel ships in the folder except the checked-in pdf.js.
const shipped = () => fs.readdirSync(EXT, { recursive: true }).map(String).filter((f) => !f.startsWith('vendor') && /\.(m?js|json|html|css)$/.test(f));

test('a separate extension: its own name and id, and nothing that reaches the current Easel', () => {
  const manifest = JSON.parse(read('manifest.json'));
  const current = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8'));
  // No key: Chrome gives it an id of its own, so it cannot stand in for Easel Sync or write over its data.
  assert.equal(manifest.key, undefined);
  assert.ok(current.key, 'the current extension keeps its key and its id');
  assert.equal(manifest.name, 'Easel (extension-only)');
  assert.notEqual(manifest.name, current.name);
  // Nothing in it knows the dashboard on localhost, the launcher, or any page outside Canvas.
  const hosts = [...manifest.host_permissions, ...(manifest.optional_host_permissions || [])];
  assert.deepEqual(manifest.host_permissions, ['https://*.instructure.com/*', 'https://*.inscloudgate.net/*']);
  assert.ok(!hosts.some((h) => /localhost|127\.0\.0\.1|anthropic|claude/i.test(h)), hosts.join(' '));
  assert.equal(manifest.content_scripts, undefined);
  assert.ok(!manifest.permissions.includes('alarms') && !manifest.permissions.includes('tabs'));
  for (const file of shipped()) {
    const source = read(file);
    assert.doesNotMatch(source, /:4747|127\.0\.0\.1|com\.easel\.launcher/, file);
    assert.doesNotMatch(source, /https?:\/\/localhost/, file);
    // No API key and no AI service to send to: AI is Claude Code on this computer, through the helper.
    assert.doesNotMatch(source, /api\.anthropic\.com|x-api-key|sk-ant-|anthropic-version/i, file);
  }
  // Every file the manifest and the pages name is in the folder.
  for (const file of [manifest.background.service_worker, ...Object.values(manifest.icons)]) assert.ok(fs.existsSync(path.join(EXT, file)), file);
  for (const page of shipped().filter((f) => f.endsWith('.html'))) {
    for (const m of read(page).matchAll(/(?:src|href)="([^"#:]+)"/g)) assert.ok(fs.existsSync(path.join(EXT, path.dirname(page), m[1])), `${page} names ${m[1]}`);
  }
  // pdf.js is the same checked copy the current extension carries.
  for (const file of fs.readdirSync(path.join(ROOT, 'extension', 'vendor', 'pdfjs'))) {
    assert.ok(fs.readFileSync(path.join(EXT, 'vendor', 'pdfjs', file)).equals(fs.readFileSync(path.join(ROOT, 'extension', 'vendor', 'pdfjs', file))), file);
  }
});
