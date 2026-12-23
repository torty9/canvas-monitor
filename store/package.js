// Builds what is uploaded to the Chrome Web Store: a ZIP of extension-only/, with the name
// and summary of the listing in its manifest, after checking that it is fit to upload.
//
//   node store/package.js                 checks, and writes store/build/easel-<version>.zip
//   node store/package.js --out <folder>  the same, into another folder
//   node store/package.js --check         checks only
//
// What goes in is what git knows of in extension-only/, never a file .gitignore hides (a key,
// a log). So it needs a git clone: a copy without one (GitHub's "Download ZIP") cannot say
// which files those are. A package is only written from a folder with nothing uncommitted or untracked in it,
// so what is uploaded is exactly a commit.
//
// Nothing here changes extension-only/ itself: the folder you load unpacked stays "Easel
// (extension-only)", so it can be told apart from the Easel installed from the store.
// The same goes for the pages: a tab title that says "(extension-only)" in the folder says
// plain "Easel" in the package, and no page of the package may use a developer's word for
// the product (see problems()).
// No dependencies: the ZIP is written here, with Node's own compression.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SOURCE = path.join(ROOT, 'extension-only');
const LISTING = JSON.parse(fs.readFileSync(path.join(__dirname, 'listing.json'), 'utf8'));
// Not part of the extension: notes for people, not files Chrome needs, and the drawing that the
// PNG icons and the store pictures are made from.
const LEFT_OUT = [/(^|\/)README\.md$/, /(^|\/)\.[^/]+$/, /\.map$/, /^icons\/easel\.svg$/];

// A page as the store's users get it: its tab title without the folder's "(extension-only)".
// "Easel (extension-only)" becomes "Easel"; "Settings · Easel" stays as it is.
function storePage(html) {
  return html.replace(/<title>([^<]*)<\/title>/, (all, title) => `<title>${title.replace(/\s*\(extension-only\)/gi, '').trim() || 'Easel'}</title>`);
}

const git = (args) => execFileSync('git', args, { cwd: SOURCE, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

// Whether a git repository knows the folder's files. Not so in a downloaded ZIP of the project, even one
// unpacked inside some other repository, and not so on a computer without git.
function inRepository() {
  try {
    git(['ls-files', '--error-unmatch', 'manifest.json']);
    return true;
  } catch {
    return false;
  }
}
const NEEDS_REPOSITORY = 'The package is made of what git knows of in extension-only/, so this needs a git clone of Easel.';

// The folder's files that git knows of: committed, or new and not ignored. Links are left out.
function known() {
  return [...new Set(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '.']).split('\0').filter(Boolean))]
    .filter((name) => {
      try {
        return fs.lstatSync(path.join(SOURCE, name)).isFile();
      } catch {
        return false; // deleted, and not committed yet
      }
    });
}

// What in extension-only/ differs from the last commit: changed, new or deleted files. Empty when it is clean.
function uncommitted() {
  return git(['status', '--porcelain=v1', '--untracked-files=all', '--', '.']).split('\n').filter(Boolean);
}

// Every file that goes into the package, as [name with forward slashes, bytes], sorted.
function files() {
  return known().sort()
    .filter((name) => !LEFT_OUT.some((re) => re.test(name)))
    .map((name) => {
      if (name === 'manifest.json') return [name, Buffer.from(JSON.stringify(storeManifest(), null, 2) + '\n')];
      const bytes = fs.readFileSync(path.join(SOURCE, name));
      return [name, /^pages\/[^/]+\.html$/.test(name) ? Buffer.from(storePage(bytes.toString('utf8'))) : bytes];
    });
}

// What a person can read on a page: its title, its text, and the words held in attributes
// that are shown or read out. Comments, scripts and styles are not part of it.
function shownOnPage(html) {
  const bare = html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ');
  const said = [...bare.matchAll(/\s(?:title|alt|placeholder|aria-label|content|value)="([^"]*)"/gi)].map((m) => m[1]);
  return [bare.replace(/<[^>]+>/g, ' '), ...said].join(' ').replace(/\s+/g, ' ');
}
// The same for a page's script: everything but its comments. (A "//" inside a string is rare
// enough here, and cutting such a line short only hides words, so this errs toward silence
// on that one line and not toward a false alarm.)
function shownByScript(js) {
  return js.replace(/\/\*[\s\S]*?\*\//g, ' ').split('\n').map((line) => line.replace(/(^|\s)\/\/.*$/, '')).join('\n');
}
// Words for the two versions of Easel that mean something to its developers only.
const DEVELOPER_WORDS = /extension-only|localhost|Easel Sync/i;

// The privacy policy as it is published on the web, at the address the listing names: the
// page that ships in the extension, standing alone. Inside the extension it has Easel's
// header and stylesheet and links to Settings; published, there is nothing next to it to
// load and nowhere inside the extension to go. The words are the same, to the letter.
const POLICY_STYLE = `<style>
  body { margin: 0 auto; max-width: 68ch; padding: 32px 20px 64px; font: 16px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; }
  h1 { font-size: 28px; margin: 0 0 4px; }
  h2 { font-size: 19px; margin: 32px 0 8px; }
  p, li { margin: 8px 0; }
  .date { opacity: .7; margin: 0 0 24px; }
</style>
`;
function policyPage() {
  return fs.readFileSync(path.join(SOURCE, 'pages', 'privacy.html'), 'utf8')
    .replace(/<!--[\s\S]*?-->\n?/g, '')
    .replace(/<link\b[^>]*>\n?/g, '')
    .replace(/<header\b[\s\S]*?<\/header>\n?/, '')
    .replace(/<\/?main\b[^>]*>\n?/g, '')
    // A link to another page of the extension leads nowhere from the web: its words stay.
    .replace(/<a href="(?![a-z][a-z0-9+.-]*:)[^"]*">([\s\S]*?)<\/a>/g, '$1')
    .replace(/<title>[^<]*<\/title>/, '<title>Easel: privacy policy</title>')
    .replace('</head>', `${POLICY_STYLE}</head>`);
}

// The manifest as uploaded: the folder's own, under the listing's name and summary.
function storeManifest() {
  const manifest = JSON.parse(fs.readFileSync(path.join(SOURCE, 'manifest.json'), 'utf8'));
  return { ...manifest, name: LISTING.name, description: LISTING.summary, action: { ...manifest.action, default_title: LISTING.toolbarTitle } };
}

// Why the store's reviewer could not read a script, or null. The store rejected a package on 2026-12-23 for
// the minified files of pdf.js ("Red Titanium", obfuscated code), so nothing minified goes in: not by its
// name, and not by its lines, which hold hundreds of characters each when a tool has joined them. Nor does a
// script that puts the words "script" or "javascript:" together from pieces, which is what the store quoted.
function unreadable(name, text) {
  if (/\.min\.m?js$/.test(name)) return 'is a minified file';
  if (text.length / text.split('\n').length > 200) return 'has its lines joined, as in a minified file';
  if (/ActiveXObject|['"]java['"]\s*\+|['"]<['"]\s*\+/.test(text)) return 'puts "script" or "javascript:" together from pieces';
  return null;
}

// What would get an upload rejected, or would ship something it should not. An empty list means fit to upload.
function problems() {
  const out = [];
  const manifest = storeManifest();
  const all = files();
  const names = new Set(all.map(([name]) => name));
  if (manifest.manifest_version !== 3) out.push('The manifest is not version 3.');
  if ('key' in manifest) out.push('The manifest carries a "key": the store assigns the id and rejects an upload with one.');
  if (!/^\d+(\.\d+){0,3}$/.test(manifest.version)) out.push(`"${manifest.version}" is not a version the store accepts (up to four numbers with dots).`);
  if (!manifest.name || manifest.name.length > 75) out.push('The name is missing or longer than 75 characters.');
  if (!manifest.description || manifest.description.length > 132) out.push(`The summary is ${manifest.description.length} characters; the store allows 132.`);
  if (/canvas/i.test(manifest.name.split(/[:(]/)[0])) out.push('The name must not use "Canvas" as if it were the brand.');
  // Talking to the helper for Claude ("nativeMessaging") is asked of the student who sets up Claude, never at install (see store/listing.md).
  if (JSON.stringify(manifest.permissions) !== '["storage"]') out.push(`The only permission asked at install should be "storage", not ${JSON.stringify(manifest.permissions)}.`);
  if (JSON.stringify(manifest.optional_permissions) !== '["nativeMessaging"]') out.push(`The only permission asked for later should be "nativeMessaging", not ${JSON.stringify(manifest.optional_permissions)}.`);
  const hosts = [...(manifest.host_permissions || []), ...(manifest.optional_host_permissions || [])];
  // One address on this computer may be named, and only as something the student allows when they
  // connect ChatGPT: it is where OpenAI sends the browser back after its sign-in, and OpenAI takes
  // no other kind (extension-only/lib/chatgpt.js). Nothing is fetched from it, and nothing listens there.
  const loopback = (manifest.optional_host_permissions || []).filter((h) => h === 'http://127.0.0.1/*');
  if (hosts.some((h) => /localhost|127\.0\.0\.1/.test(h) && !loopback.includes(h)) || (manifest.host_permissions || []).some((h) => /127\.0\.0\.1/.test(h))) out.push('A host permission names this computer.');
  if (manifest.content_scripts) out.push('There is a content script; the extension-only Easel has none.');
  const csp = (manifest.content_security_policy || {}).extension_pages || '';
  if (!/script-src 'self'(;|$)/.test(csp) || /unsafe-eval|https?:\/\/[^ ;]+\.js|\*/.test(csp.replace("connect-src https:", ''))) out.push('The content security policy must allow scripts from the extension itself only.');
  for (const file of [manifest.background.service_worker, ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)]) {
    if (!names.has(file)) out.push(`The manifest names ${file}, which is not in the folder.`);
  }
  if (!names.has('icons/icon-128.png')) out.push('The 128-pixel icon is missing.');
  // The files of pdf.js as well: they are what the store looked at.
  for (const [name, bytes] of all.filter(([file]) => /\.m?js$/.test(file))) {
    const why = unreadable(name, bytes.toString('utf8'));
    if (why) out.push(`${name} ${why}: the store takes only code a person can read.`);
  }
  for (const [name, bytes] of all) {
    if (!/\.(m?js|json|html|css)$/.test(name) || name.startsWith('vendor/')) continue;
    const text = bytes.toString('utf8');
    // The address OpenAI's sign-in comes back to is named where it is asked for and where it is checked, and nowhere else.
    const local = name === 'manifest.json' || name === 'lib/chatgpt.js' ? /https?:\/\/localhost|:4747/ : /https?:\/\/localhost|127\.0\.0\.1|:4747/;
    if (local.test(text)) out.push(`${name} names the local dashboard.`);
    // Claude is reached through Claude Code, never directly; and no key of any service is in the package.
    if (/api\.anthropic\.com|x-api-key|sk-ant-|sk-proj-|OPENAI_API_KEY/i.test(text)) out.push(`${name} names an AI service or a key.`);
    // OpenAI is named only by the file that signs in with ChatGPT and asks its models.
    if (/openai\.com/.test(text) && !['lib/chatgpt.js', 'pages/privacy.html'].includes(name)) out.push(`${name} names OpenAI; only lib/chatgpt.js talks to it.`);
    // What the store's users read never calls Easel by a developer's name for it.
    if (name.endsWith('.html') && DEVELOPER_WORDS.test(shownOnPage(text))) out.push(`${name} shows a developer's word (extension-only, localhost or Easel Sync) to the student.`);
    if (/^(pages\/.+|worker)\.js$/.test(name) && DEVELOPER_WORDS.test(shownByScript(text))) out.push(`${name} uses a developer's word (extension-only, localhost or Easel Sync) outside its comments.`);
    // The store forbids code fetched from elsewhere: every script a page names must be in the package.
    if (name.endsWith('.html')) {
      if (/<script(?![^>]*\bsrc=)[^>]*>/.test(text)) out.push(`${name} has an inline script, which an extension page may not run.`);
      for (const m of text.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)) {
        if (/^[a-z]+:|^\/\//i.test(m[1])) out.push(`${name} loads a script from ${m[1]}.`);
        else if (!names.has(path.posix.join(path.posix.dirname(name), m[1]))) out.push(`${name} names ${m[1]}, which is not in the folder.`);
      }
    }
  }
  if (!names.has('pages/privacy.html')) out.push('The privacy policy page is missing.');
  else if (/<script|<link|<img|src=|@import|url\(/i.test(policyPage())) out.push('The privacy policy as published would not stand alone: it names another file.');
  for (const [field, max] of [['name', 75], ['summary', 132], ['description', 16000]]) {
    if (!LISTING[field] || LISTING[field].length > max) out.push(`store/listing.json: "${field}" is missing or longer than ${max} characters.`);
  }
  return out;
}

// A ZIP with every entry deflated, written without any tool but Node.
function zipOf(entries) {
  const local = [], central = [];
  let offset = 0;
  for (const [filename, content] of entries) {
    const name = Buffer.from(filename), data = zlib.deflateRawSync(content, { level: 9 });
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(0x800, 6); header.writeUInt16LE(8, 8);
    header.writeUInt16LE(33, 12); // 1980-01-01: the same bytes whenever it is built
    header.writeUInt32LE(zlib.crc32(content), 14); header.writeUInt32LE(data.length, 18); header.writeUInt32LE(content.length, 22);
    header.writeUInt16LE(name.length, 26);
    local.push(header, name, data);
    const index = Buffer.alloc(46);
    index.writeUInt32LE(0x02014b50, 0); index.writeUInt16LE(20, 4);
    header.copy(index, 6, 4, 30); index.writeUInt32LE(offset, 42);
    central.push(index, name);
    offset += header.length + name.length + data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}

// Writes the package and the page to publish as the privacy policy. Returns where they are.
function build(outDir = path.join(__dirname, 'build')) {
  const found = problems();
  if (found.length) throw new Error(`Not fit to upload:\n- ${found.join('\n- ')}`);
  fs.mkdirSync(outDir, { recursive: true });
  const all = files();
  const zipFile = path.join(outDir, `easel-${storeManifest().version}.zip`);
  fs.writeFileSync(zipFile, zipOf(all));
  // The policy the listing links to: the words of the page that ships inside the extension, standing alone.
  const policyFile = path.join(outDir, 'privacy-policy.html');
  fs.writeFileSync(policyFile, policyPage());
  // The long description as plain text, ready to paste into the dashboard (in listing.json it is one JSON string).
  const descriptionFile = path.join(outDir, 'description.txt');
  fs.writeFileSync(descriptionFile, LISTING.description + '\n');
  return { zipFile, policyFile, descriptionFile, count: all.length, bytes: fs.statSync(zipFile).size };
}

if (require.main === module) {
  if (!inRepository()) {
    console.error(NEEDS_REPOSITORY);
    process.exit(1);
  }
  const found = problems();
  if (found.length) {
    console.error(`Not fit to upload:\n- ${found.join('\n- ')}`);
    process.exit(1);
  }
  if (process.argv.includes('--check')) {
    console.log(`Fit to upload: "${storeManifest().name}" ${storeManifest().version}, ${files().length} files.`);
  } else {
    const changed = uncommitted();
    if (changed.length) {
      console.error(`Not packaged: extension-only/ has changes that are not committed. Commit them (or put them away), then run this again:\n  ${changed.join('\n  ')}`);
      process.exit(1);
    }
    const at = process.argv.indexOf('--out');
    const made = build(at > 0 && process.argv[at + 1] ? path.resolve(process.argv[at + 1]) : undefined);
    const shown = (file) => (path.relative(ROOT, file).startsWith('..') ? file : path.relative(ROOT, file));
    console.log(`Wrote ${shown(made.zipFile)}: ${made.count} files, ${(made.bytes / 1024).toFixed(0)} KB.`);
    console.log(`Wrote ${shown(made.policyFile)}: the page published as the privacy policy.`);
    console.log(`Wrote ${shown(made.descriptionFile)}: the listing's description, ready to paste.`);
  }
}

module.exports = { inRepository, NEEDS_REPOSITORY, files, uncommitted, storeManifest, problems, build, zipOf, policyPage, shownOnPage, shownByScript, unreadable, LISTING };
