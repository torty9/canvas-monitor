// Each page of Easel loads the libraries it needs, in the order they need each other, and no others:
// what only the background script does (reading Canvas, opening files) is not loaded into a page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const EXT = path.join(__dirname, '..', 'extension-only');
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');
const code = (file) => read(file).split('\n').filter((line) => !line.trimStart().startsWith('//')).join('\n');
const uses = (source, name) => new RegExp(`(?<![\\w$.'-])${name.replace(/\$/g, '\\$')}(?![\\w$'-])`).test(source);

// The names every library hands out.
const LIBS = fs.readdirSync(path.join(EXT, 'lib')).filter((f) => f.endsWith('.js'));
const HANDS = new Map(LIBS.map((f) => [`lib/${f}`, Object.keys(require(path.join(EXT, 'lib', f)))]));
// What a library of a page takes from another only for the work it does in the background script.
const BACKGROUND_ONLY = {
  'lib/syllabus-store.js': ['fileText', 'decodeEntities'], // saving a syllabus: its files are read
  'lib/materials-store.js': ['fileText', 'fileGivenUp'], // saving a list of files, and a file
};
const listOf = (page) => [...read(`pages/${page}.html`).matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => path.posix.join('pages', m[1]));

for (const page of ['dashboard', 'syllabus', 'settings']) {
  test(`${page}.html loads what its scripts use, in order, and nothing else`, () => {
    const files = listOf(page);
    const libs = files.filter((f) => f.startsWith('lib/'));
    const own = files.filter((f) => f.startsWith('pages/'));
    assert.equal(new Set(files).size, files.length, 'no file twice');
    assert.deepEqual([...libs, ...own], files, 'the libraries first');

    const context = vm.createContext({ URL, TextEncoder, TextDecoder, Blob, Response, DecompressionStream, AbortSignal, atob, btoa, crypto, structuredClone, console, setTimeout });
    for (const file of libs) {
      // A library takes what it needs from the page while it loads, so that has to be there already.
      for (const m of read(file).matchAll(/^const \{([^}]+)\} = typeof module !== 'undefined' \? require\('\.\/([\w-]+)'\) : root;/gm)) {
        for (const name of m[1].split(',').map((part) => part.split(':')[0].trim())) {
          if ((BACKGROUND_ONLY[file] || []).includes(name)) continue;
          assert.ok(name in context, `${file} needs ${name}: load lib/${m[2]}.js before it on ${page}.html, or name it in BACKGROUND_ONLY if no page comes to use it`);
        }
      }
      vm.runInContext(read(file), context, { filename: file });
    }
    // The page's own scripts find every name of a library they use.
    const pages = own.map(code).join('\n');
    for (const [file, names] of HANDS) {
      for (const name of names) {
        if (libs.includes(file) || name in context || !new RegExp(`(?<![\\w$.])(?:new )?${name}\\(`).test(pages) || new RegExp(`(?:function|const|let) ${name}\\b`).test(pages)) continue;
        assert.fail(`${page}.html uses ${name}() and does not load ${file}`);
      }
    }
    // And each library is there for a reason: something else on the page uses it.
    for (const file of libs) {
      const rest = files.filter((f) => f !== file).map(code).join('\n');
      assert.ok(HANDS.get(file).some((name) => uses(rest, name)), `nothing on ${page}.html uses ${file}`);
    }
  });
}

test('no page loads what reads Canvas and opens files, and Settings loads next to nothing', () => {
  for (const page of ['dashboard', 'syllabus', 'settings']) {
    for (const lib of ['unzip', 'docx-text', 'pptx-text', 'file-text', 'chat-context', 'chatgpt', 'chatgpt-chat']) assert.ok(!listOf(page).includes(`lib/${lib}.js`), `${page}.html: ${lib}`);
  }
  const libs = listOf('settings').filter((f) => f.startsWith('lib/'));
  for (const lib of ['api', 'connections', 'grades', 'summaries', 'assignment-prompt', 'syllabus-store', 'materials-store']) assert.ok(!libs.includes(`lib/${lib}.js`), lib);
  // The background script does both, and still has every reader.
  for (const lib of ['canvas', 'unzip', 'docx-text', 'pptx-text', 'file-text']) assert.ok(read('background.js').includes(`import './lib/${lib}.js';`), lib);
});
