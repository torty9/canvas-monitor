// Registers (or with --remove, unregisters) host/ai-host.js with Chrome, so the Easel
// extension can have Claude Code on this computer write summaries and answer questions.
// Chrome only lets the Easel extension call it.
//
//   node scripts/install-ai-helper.js --id <id>       allow this extension (the id on Easel's card on chrome://extensions)
//   node scripts/install-ai-helper.js --remove
//
// For whoever runs Easel from this folder; students get the same helper from helper/connect.sh.
// Tried on macOS; the Linux and Windows registrations follow Chrome's documentation and have
// not been run.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const NAME = 'com.easel.ai';
const ROOT = path.join(__dirname, '..');

// Everything that would be written, worked out without touching the computer.
// options: { platform, home, node, root, ids, appData }
function registration({ platform, home, node, root, ids, appData }) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const hostsDir = platform === 'darwin' ? p.join(home, 'Library', 'Application Support', 'Google', 'Chrome', 'NativeMessagingHosts')
    : platform === 'win32' ? p.join(appData || p.join(home, 'AppData', 'Local'), 'Easel')
    : p.join(home, '.config', 'google-chrome', 'NativeMessagingHosts');
  const script = p.join(root, 'host', 'ai-host.js');
  // Chrome starts helpers with a bare environment, so the path to node is written out in full.
  const wrapperPath = p.join(root, 'host', platform === 'win32' ? 'easel-ai-host.bat' : 'easel-ai-host');
  const wrapperText = platform === 'win32' ? `@echo off\r\n"${node}" "${script}"\r\n` : `#!/bin/bash\nexec "${node}" "${script}"\n`;
  const manifestPath = p.join(hostsDir, `${NAME}.json`);
  const manifest = {
    name: NAME,
    description: 'Lets the Easel extension use Claude Code on this computer',
    path: wrapperPath,
    type: 'stdio',
    allowed_origins: ids.map((id) => `chrome-extension://${id}/`),
  };
  // Windows finds the manifest through the registry instead of a folder.
  const registryKey = platform === 'win32' ? `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${NAME}` : null;
  return { manifestPath, manifest, wrapperPath, wrapperText, registryKey };
}

const validId = (id) => /^[a-p]{32}$/.test(String(id));
// A path goes into the launcher as it is, between quotes: nothing in it may read as more than a letter there.
const plainPath = (p, platform) => !(platform === 'win32' ? /["%\x00-\x1f]/ : /["$`\\\x00-\x1f]/).test(String(p));

if (require.main === module) {
  const ids = [];
  process.argv.forEach((arg, i) => arg === '--id' && ids.push(process.argv[i + 1]));
  const reg = registration({ platform: process.platform, home: os.homedir(), node: process.execPath, root: ROOT, ids: [...new Set(ids)], appData: process.env.LOCALAPPDATA });

  if (process.argv.includes('--remove')) {
    fs.rmSync(reg.manifestPath, { force: true });
    fs.rmSync(reg.wrapperPath, { force: true });
    if (reg.registryKey) {
      try {
        execFileSync('reg', ['delete', reg.registryKey, '/f'], { stdio: 'ignore' });
      } catch {
        /* was not registered */
      }
    }
    console.log(`Removed ${reg.manifestPath}`);
    process.exit(0);
  }
  const bad = ids.filter((id) => !validId(id));
  if (!ids.length || bad.length) {
    console.error(bad.length ? `Not an extension id: ${bad.join(', ')}. It is the 32 letters shown for Easel on chrome://extensions.` : 'No extension id to allow. Give one with --id <id>.');
    process.exit(1);
  }
  const odd = [process.execPath, ROOT].filter((p) => !plainPath(p, process.platform));
  if (odd.length) {
    console.error(`Not installed: ${odd.join(' and ')} has a character the helper's launcher cannot hold (${process.platform === 'win32' ? 'a quote or %' : 'a quote, $, a backtick or a backslash'}). Move it to a plainer folder and run this again.`);
    process.exit(1);
  }
  fs.writeFileSync(reg.wrapperPath, reg.wrapperText, { mode: 0o755 });
  if (process.platform !== 'win32') fs.chmodSync(reg.wrapperPath, 0o755);
  fs.mkdirSync(path.dirname(reg.manifestPath), { recursive: true });
  fs.writeFileSync(reg.manifestPath, JSON.stringify(reg.manifest, null, 2) + '\n');
  if (reg.registryKey) execFileSync('reg', ['add', reg.registryKey, '/ve', '/t', 'REG_SZ', '/d', reg.manifestPath, '/f'], { stdio: 'ignore' });
  console.log(`Installed ${reg.manifestPath}`);
  console.log(`Helper:   ${reg.wrapperPath}`);
  console.log(`Allowed:  ${reg.manifest.allowed_origins.join(', ')}`);
  // The other half is Chrome's: Easel may talk to a helper only once the student has said yes to Chrome.
  console.log(process.platform === 'win32'
    ? 'Next:     on Easel\'s Settings page, open the developer tools\' console and run chrome.permissions.request({ permissions: [\'nativeMessaging\'] }), then reload the page.'
    : 'Next:     under AI in Easel\'s Settings, press "Set up Claude" and choose Allow when Chrome asks.');
}

module.exports = { NAME, registration, validId, plainPath };
