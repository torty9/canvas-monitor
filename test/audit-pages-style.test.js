// The stylesheets of the pages: nothing in them that no page can use, so a rule that is read there is one that counts.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PAGES = path.join(__dirname, '..', 'extension-only', 'pages');
const read = (file) => fs.readFileSync(path.join(PAGES, file), 'utf8');
// What each page is made of, as its own HTML lists it: the stylesheets, and what can name a class or an id in them.
const PARTS = fs.readdirSync(PAGES).filter((f) => f.endsWith('.html')).map((page) => {
  const html = read(page);
  const own = (pattern) => [...html.matchAll(pattern)].map((m) => m[1]).filter((f) => !f.startsWith('../'));
  return { page, css: own(/<link rel="stylesheet" href="([^"]+)"/g), code: [html, ...own(/<script src="([^"]+)"/g).map(read)] };
});
const SHEETS = [...new Set(PARTS.flatMap((p) => p.css))];
const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\("[^"]*"\)/g, '');
// The words of the pages that load this stylesheet. A class put together in a script ('row' + ' late') is there word by word.
const wordsFor = (sheet) => new Set(PARTS.filter((p) => p.css.includes(sheet)).flatMap((p) => p.code)
  .map((text) => text.replace(/^\s*\/\/.*$/gm, '').replace(/<!--[\s\S]*?-->/g, '')).join('\n').split(/[^\w-]+/));

test('every class, id, and animation a stylesheet names is one its pages can have', () => {
  assert.deepEqual(SHEETS.sort(), ['dashboard.css', 'syllabus.css', 'todo.css']);
  for (const sheet of SHEETS) {
    const css = bare(read(sheet));
    const words = wordsFor(sheet);
    const selectors = [...css.matchAll(/([^{}]*)\{/g)].map((m) => m[1].split(';').pop().trim()).filter((s) => s && !s.startsWith('@'));
    assert.ok(selectors.length > 3, sheet);
    const named = new Set(selectors.flatMap((s) => [...s.matchAll(/[.#]([a-zA-Z][\w-]*)/g)].map((m) => m[1])));
    assert.deepEqual([...named].filter((name) => !words.has(name)), [], `${sheet}: named and never written by a page`);
    for (const [, name] of css.matchAll(/@keyframes ([\w-]+)/g)) assert.match(css, new RegExp(`animation(-name)?:[^;}]*(?<![\\w-])${name}(?![\\w-])`), `${sheet}: ${name}`);
  }
});

test('every token is used, and every token that is used is there', () => {
  const css = SHEETS.map((sheet) => bare(read(sheet))).join('\n');
  const code = PARTS.flatMap((p) => p.code).join('\n');
  const given = new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  const used = new Set([...(css + code).matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
  assert.ok(given.size > 40);
  assert.deepEqual([...given].filter((name) => !used.has(name)), [], 'given and never used');
  assert.deepEqual([...used].filter((name) => !given.has(name) && !code.includes(`${name}:`)), [], 'used and never given');
});

test('text follows the font size set in Chrome: every size is in rem, and nothing gives the page one of its own', () => {
  const inPixels = /(?:^|[{;\s])font(?:-size)?:[^;}]*?\d(?:px|pt)\b|(?:^|[{;\s])line-height:[^;}]*?\d(?:px|pt)\b/;
  for (const sheet of SHEETS) {
    const css = bare(read(sheet));
    for (const [, selector, body] of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
      assert.doesNotMatch(body, inPixels, `${sheet}: ${selector.trim()}`);
      if (/(^|,|\s)(html|:root)\s*(,|$)/.test(selector.trim())) assert.doesNotMatch(body, /(?:^|[;\s])font(?:-size)?:/, `${sheet}: ${selector.trim()}`);
    }
    assert.match(css, /font(?:-size)?: [\d.]+rem/, sheet);
  }
  for (const file of fs.readdirSync(PAGES).filter((f) => /\.(js|html)$/.test(f))) assert.doesNotMatch(read(file), /font-?size/i, file);
});

test('a message never lies on the field a question is typed in: above it where the chat covers the page, beside it where it does not', () => {
  const css = read('dashboard.css');
  const covering = /@media \(max-width: 1019\.98px\) \{\s*body:has\(\.chat:not\(\[hidden\]\)\) > \.toasts \{ bottom: calc\(24px \+ 6\.25rem\); \}/;
  const beside = /@media \(min-width: 1020px\) \{[^@]*body:has\(\.chat:not\(\[hidden\]\)\) > \.toasts \{ left: calc\(50% - 206px\);/;
  assert.match(css, covering);
  assert.match(css, beside);
  assert.ok(css.search(covering) > css.indexOf('.toasts { position: fixed;'), 'the later rule is the one that counts');
});
