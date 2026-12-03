// Builds what Easel's setup command for Claude downloads: the helper as one archive, and
// connect.sh with that archive's checksum written into it.
//
//   node helper/build.js            into store/build/pages/ (what goes on the project's web pages)
//   node helper/build.js <folder>   somewhere else
//
// The pair is written twice. Once into a folder named after the build, h/<the first 12
// characters of the checksum of connect.sh as it is written at the top, which holds the
// archive's checksum>/: that copy of connect.sh downloads the archive from its own folder, and
// once published neither file is ever changed or removed (this build refuses to write over a
// folder that holds other bytes). Easel carries the folder's name and the script's checksum
// (extension-only/lib/helper-setup.js), and its setup command checks the script before running
// it, so what a student runs is what was built here.
// And once at the top, where the Easel versions before that fetch connect.sh unchecked: that
// copy is replaced by every new build.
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
  const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
  const files = helperFiles();
  const packed = tarOf(files);
  const sha = sha256(packed);
  let script = fs.readFileSync(path.join(__dirname, 'connect.sh'), 'utf8');
  if (script.split('@HELPER_SHA@').length !== 2) throw new Error('connect.sh should name the checksum once, as @HELPER_SHA@');
  if (!script.includes('\n# <tests>')) throw new Error('connect.sh should keep its test switches between "# <tests>" and "# </tests>"');
  if (!tests) script = published('connect.sh', script);
  script = script.replace('@HELPER_SHA@', sha);

  // The copy that stays as it is: in a folder of its own, fetching the archive from there. The
  // folder is named after the script as it is written at the top, which has the archive's
  // checksum in it: a change to the script or to the helper gives another folder.
  const base = script.match(/^BASE="(https:\/\/[^"\s]+)"$/gm) || [];
  if (base.length !== 1) throw new Error('connect.sh should say once where it downloads from, as BASE="https://..."');
  const name = sha256(script).slice(0, 12);
  const folder = path.join(out, 'h', name);
  const kept = script.replace(base[0], `${base[0].slice(0, -1)}/h/${name}"`);
  const pinned = { name, folder, connect: path.join(folder, 'connect.sh'), archive: path.join(folder, 'easel-helper.tar.gz'),
    url: `${base[0].slice(6, -1)}/h/${name}/connect.sh`, sha256: sha256(kept) };
  // A folder under h/ is what some Easel's setup command checks against. One that is there with
  // other bytes is never written over: looked at before anything is written anywhere.
  for (const [file, bytes] of [[pinned.connect, Buffer.from(kept)], [pinned.archive, packed]]) {
    if (fs.existsSync(file) && !fs.readFileSync(file).equals(bytes)) {
      throw new Error(`${file} is already there and is not what this build would write. Nothing under h/ is ever changed: the Easel that names this folder would refuse the script. Nothing was written. Build into an empty folder to see what differs.`);
    }
  }

  fs.mkdirSync(folder, { recursive: true });
  const archive = path.join(out, 'easel-helper.tar.gz');
  fs.writeFileSync(archive, packed);
  const connect = path.join(out, 'connect.sh');
  fs.writeFileSync(connect, script, { mode: 0o755 });
  fs.writeFileSync(pinned.archive, packed);
  fs.writeFileSync(pinned.connect, kept, { mode: 0o755 });
  return { out, archive, connect, sha, files, pinned };
}

if (require.main === module) {
  const made = build(process.argv[2] ? path.resolve(process.argv[2]) : undefined);
  console.log(`Helper:  ${made.archive}\n         ${made.files.join(', ')}\nScript:  ${made.connect}\nChecksum ${made.sha}`);
  console.log(`\nFor Easel's setup command (never changed once published):\n         ${made.pinned.connect}\n         ${made.pinned.archive}\nIn extension-only/lib/helper-setup.js:\n         HELPER_BUILD = '${made.pinned.name}'\n         HELPER_SCRIPT_SHA256 = '${made.pinned.sha256}'`);
}

module.exports = { build, helperFiles, published };
