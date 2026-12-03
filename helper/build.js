// Builds what the one-line "Connect Claude" setup downloads: the helper as one archive, and
// connect.sh with that archive's checksum written into it.
//
//   node helper/build.js            into store/build/pages/ (what goes on the project's web pages)
//   node helper/build.js <folder>   somewhere else
//
// The archive holds host/ai-host.js and exactly the files of lib/ it loads, nothing else. It is
// written here, byte for byte the same on every build of the same files (fixed times, owner
// and order), so the published helper can be compared with a fresh build of the source.
// What is published has no test switches: the lines between "# <tests>" and "# </tests>" in
// connect.sh, and between "// <tests>" and "// </tests>" in the helper, are left out unless a
// test asks for them, and the build stops if a switch's name is left anywhere.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const ENTRY = 'host/ai-host.js';
const MTIME = Date.UTC(2026, 0, 1) / 1000; // every file's time in the archive
const TESTS = /^[ \t]*(#|\/\/) <tests>.*\n[\s\S]*?^[ \t]*\1 <\/tests>\n/gm;
const SWITCH = /\bEASEL_[A-Z_]+\b|<\/?tests>/; // the tests' environment switches all start with EASEL_
const published = (name, text) => {
  const out = text.replace(TESTS, '');
  const left = out.match(SWITCH);
  if (left) throw new Error(`${name} would be published with the test switch ${left[0]}`);
  return out;
};

// The entry and every file of this repo it requires, directly or through another, however the name is quoted.
function helperFiles(root = ROOT, entry = ENTRY) {
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    for (const [, , name] of text.matchAll(/require\(\s*(['"`])(\.[^'"`]+)\1\s*\)/g)) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), name));
      visit(fs.existsSync(path.join(root, target)) && fs.statSync(path.join(root, target)).isFile() ? target : `${target}.js`);
    }
  };
  visit(entry);
  return [...seen].sort();
}

// A tar archive (ustar) of `files`, owned by nobody, all with the same time and mode.
function tarOf(files) {
  const blocks = [];
  for (const name of files) {
    const data = Buffer.from(published(name, fs.readFileSync(path.join(ROOT, name), 'utf8')));
    if (Buffer.byteLength(name) > 100) throw new Error(`${name} is too long a name for the archive`);
    const header = Buffer.alloc(512);
    const field = (at, length, value) => header.write(value, at, length, 'utf8');
    const octal = (at, length, n) => field(at, length, n.toString(8).padStart(length - 1, '0') + '\0');
    field(0, 100, name);
    octal(100, 8, 0o644);
    octal(108, 8, 0);
    octal(116, 8, 0);
    octal(124, 12, data.length);
    octal(136, 12, MTIME);
    field(148, 8, '        ');
    field(156, 1, '0');
    field(257, 6, 'ustar\0');
    field(263, 2, '00');
    let sum = 0;
    for (const byte of header) sum += byte;
    field(148, 8, sum.toString(8).padStart(6, '0') + '\0 ');
    blocks.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  const gz = zlib.gzipSync(Buffer.concat(blocks), { level: 9 });
  gz[9] = 3; // the system byte of the gzip header: always "Unix", whoever builds it
  return gz;
}

// options: { tests } keeps the test switches in connect.sh, for the tests that run it.
function build(out = path.join(ROOT, 'store', 'build', 'pages'), { tests = false } = {}) {
  fs.mkdirSync(out, { recursive: true });
  const files = helperFiles();
  const archive = path.join(out, 'easel-helper.tar.gz');
  fs.writeFileSync(archive, tarOf(files));
  const sha = crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
  let script = fs.readFileSync(path.join(__dirname, 'connect.sh'), 'utf8');
  if (script.split('@HELPER_SHA@').length !== 2) throw new Error('connect.sh should name the checksum once, as @HELPER_SHA@');
  if (!script.includes('\n# <tests>')) throw new Error('connect.sh should keep its test switches between "# <tests>" and "# </tests>"');
  if (!tests) script = published('connect.sh', script);
  const connect = path.join(out, 'connect.sh');
  fs.writeFileSync(connect, script.replace('@HELPER_SHA@', sha), { mode: 0o755 });
  return { out, archive, connect, sha, files };
}

if (require.main === module) {
  const made = build(process.argv[2] ? path.resolve(process.argv[2]) : undefined);
  console.log(`Helper:  ${made.archive}\n         ${made.files.join(', ')}\nScript:  ${made.connect}\nChecksum ${made.sha}`);
}

module.exports = { build, helperFiles, published };
