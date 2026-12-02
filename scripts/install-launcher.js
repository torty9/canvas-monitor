// Registers (or with --remove, unregisters) the small helper that lets the
// Chrome extension start the dashboard server. Chrome only allows the Easel
// Sync extension to call it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { extensionId: readExtensionId } = require('../lib/extension');

const ROOT = path.join(__dirname, '..');
const NAME = 'com.easel.launcher';
const HOSTS_DIR = path.join(os.homedir(), 'Library', 'Application Support', 'Google', 'Chrome', 'NativeMessagingHosts');
const MANIFEST = path.join(HOSTS_DIR, `${NAME}.json`);
const WRAPPER = path.join(ROOT, 'host', 'easel-host');

// The project used to be called Canvas Monitor. Whatever that name registered is cleared
// on both install and remove, so no stale helper is left pointing at this folder.
fs.rmSync(path.join(HOSTS_DIR, 'com.canvas_monitor.launcher.json'), { force: true });
fs.rmSync(path.join(ROOT, 'host', 'canvas-monitor-host'), { force: true });

if (process.argv.includes('--remove')) {
  fs.rmSync(MANIFEST, { force: true });
  fs.rmSync(WRAPPER, { force: true });
  console.log(`Removed Easel's helper: ${MANIFEST}`);
  process.exit(0);
}

const extensionId = readExtensionId();

// Chrome starts helpers with a bare environment, so the path to node is written out in full.
fs.writeFileSync(WRAPPER, `#!/bin/bash\nexec "${process.execPath}" "${path.join(ROOT, 'host', 'host.js')}"\n`, { mode: 0o755 });
fs.chmodSync(WRAPPER, 0o755);

fs.mkdirSync(HOSTS_DIR, { recursive: true });
fs.writeFileSync(
  MANIFEST,
  JSON.stringify(
    {
      name: NAME,
      description: 'Starts the Easel dashboard server',
      path: WRAPPER,
      type: 'stdio',
      allowed_origins: [`chrome-extension://${extensionId}/`],
    },
    null,
    2
  ) + '\n'
);
console.log(`Registered Easel's helper with Chrome: ${MANIFEST}`);
console.log(`Helper:   ${WRAPPER}`);
console.log(`Allowed:  chrome-extension://${extensionId}/`);
