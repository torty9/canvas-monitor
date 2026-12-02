// Builds what the one-line "Connect Claude" setup downloads: the helper as one archive, and
// connect.sh with that archive's checksum written into it.
//
//   node helper/build.js            into store/build/pages/ (what goes on the project's web pages)
//   node helper/build.js <folder>   somewhere else
//
// The archive holds host/ai-host.js and exactly the files of lib/ it loads, nothing else.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ENTRY = 'host/ai-host.js';

// The entry and every file of this repo it requires, directly or through another.
function helperFiles() {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const [, name] of text.matchAll(/require\(\s*'(\.[^']+)'\s*\)/g)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), name));
      visit(fs.existsSync(path.join(ROOT, target)) ? target : `${target}.js`);
    }
  };
  visit(ENTRY);
  return [...seen].sort();
}

function build(out = path.join(ROOT, 'store', 'build', 'pages')) {
  fs.mkdirSync(out, { recursive: true });
  const files = helperFiles();
  const archive = path.join(out, 'easel-helper.tar.gz');
  // The archive is public, so it must not carry the name of whoever built it: tar records
  // each file's owner unless told otherwise. macOS's tar and GNU tar spell that differently.
  const bsd = /bsdtar/.test(execFileSync('tar', ['--version'], { encoding: 'utf8' }));
  const nobody = bsd ? ['--uid', '0', '--gid', '0', '--uname', '', '--gname', ''] : ['--owner=0', '--group=0', '--numeric-owner'];
  // COPYFILE_DISABLE keeps macOS from adding its own "._" files to the archive.
  execFileSync('tar', ['-czf', archive, ...nobody, '-C', ROOT, ...files], { env: { ...process.env, COPYFILE_DISABLE: '1' } });
  const sha = crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
  const script = fs.readFileSync(path.join(__dirname, 'connect.sh'), 'utf8');
  if (script.split('@HELPER_SHA@').length !== 2) throw new Error('connect.sh should name the checksum once, as @HELPER_SHA@');
  const connect = path.join(out, 'connect.sh');
  fs.writeFileSync(connect, script.replace('@HELPER_SHA@', sha), { mode: 0o755 });
  return { out, archive, connect, sha, files };
}

if (require.main === module) {
  const made = build(process.argv[2] ? path.resolve(process.argv[2]) : undefined);
  console.log(`Helper:  ${made.archive}\n         ${made.files.join(', ')}\nScript:  ${made.connect}\nChecksum ${made.sha}`);
}

module.exports = { build, helperFiles };
