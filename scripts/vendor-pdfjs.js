// Fetches pdf.js into extension-only/vendor/pdfjs, or with --check only compares what is there
// with the checksums in extension-only/vendor/pdfjs/version.json.
//
// Easel has no dependencies to install. pdf.js is the exception that is checked in as
// files (see extension-only/vendor/pdfjs/README.md); this script is how those files can be
// shown to be exactly what Mozilla published.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const DIR = path.join(__dirname, '..', 'extension-only', 'vendor', 'pdfjs');
const recorded = JSON.parse(fs.readFileSync(path.join(DIR, 'version.json'), 'utf8'));
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

// The files as they are now, against what is recorded. Returns the names that differ.
function check() {
  return Object.entries(recorded.files).filter(([name, file]) => {
    try {
      return sha256(fs.readFileSync(path.join(DIR, name))) !== file.sha256;
    } catch {
      return true;
    }
  }).map(([name]) => name);
}

function fetch() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'easel-pdfjs-'));
  try {
    const spec = `${recorded.package}@${recorded.version}`;
    const tarball = execFileSync('npm', ['pack', spec, '--silent'], { cwd: tmp, encoding: 'utf8' }).trim().split('\n').pop();
    const bytes = fs.readFileSync(path.join(tmp, tarball));
    const integrity = 'sha512-' + crypto.createHash('sha512').update(bytes).digest('base64');
    if (integrity !== recorded.integrity) {
      console.log(`The package npm delivered for ${spec} has checksum\n  ${integrity}\nbut version.json records\n  ${recorded.integrity}`);
      console.log('If you changed the version on purpose, compare with "npm view ' + spec + ' dist.integrity" and record the new value. Nothing was copied.');
      return 1;
    }
    execFileSync('tar', ['-xzf', tarball], { cwd: tmp });
    const changed = [];
    for (const [name, file] of Object.entries(recorded.files)) {
      const content = fs.readFileSync(path.join(tmp, 'package', file.from));
      if (sha256(content) !== file.sha256) changed.push(`  "${name}": "${sha256(content)}"`);
      fs.writeFileSync(path.join(DIR, name), content);
    }
    if (changed.length) {
      console.log(`Copied ${spec}. These files differ from the checksums in version.json; record the new ones once you have looked at the change:\n${changed.join('\n')}`);
      return 1;
    }
    console.log(`Copied ${spec}: every file matches version.json.`);
    return 0;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (require.main === module) {
  if (process.argv.includes('--check')) {
    const differ = check();
    console.log(differ.length ? `Differs from version.json: ${differ.join(', ')}` : `pdf.js ${recorded.version}: every file matches version.json.`);
    process.exit(differ.length ? 1 : 0);
  }
  process.exit(fetch());
}

module.exports = { check, recorded };
