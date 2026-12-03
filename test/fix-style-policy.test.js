// The pages' content security policy allows no inline style. Chrome then refuses every style
// attribute and every <style> block, silently: the element only loses its look. So no page may
// carry one, and no page script may set one as an attribute; a style set from script through the
// element's own style object is allowed, and that is how the pages set theirs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const store = require('../store/package');

const EXT = path.join(__dirname, '..', 'extension-only');
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');
const pagesOf = (ext) => fs.readdirSync(path.join(EXT, 'pages')).filter((f) => f.endsWith(ext)).map((f) => 'pages/' + f);

test('the pages\' policy allows styles from the extension\'s own files only', () => {
  const csp = JSON.parse(read('manifest.json')).content_security_policy.extension_pages;
  const directives = new Map(csp.split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([name, ...values]) => [name, values]));
  // style-src falls back to default-src; style-src-elem and -attr would widen it again.
  const style = directives.get('style-src') || directives.get('default-src');
  assert.deepEqual(style, ["'self'"], csp);
  for (const name of ['style-src-elem', 'style-src-attr']) assert.equal(directives.has(name), false, name);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-hashes|'nonce-|'sha(256|384|512)-/);
});

test('no page has a <style> block or a style attribute, and every stylesheet it links ships with it', () => {
  const shipped = new Set(store.files().map(([name]) => name));
  for (const page of pagesOf('.html')) {
    const html = read(page);
    assert.doesNotMatch(html, /<style[\s>]/i, page);
    assert.doesNotMatch(html.replace(/<!--[\s\S]*?-->/g, ''), /\sstyle\s*=/i, page);
    for (const m of html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"/g)) {
      assert.ok(!/^[a-z]+:|^\/\//i.test(m[1]), `${page} links ${m[1]}`);
      const file = path.posix.join('pages', m[1]);
      assert.ok(fs.existsSync(path.join(EXT, file)), `${page} links ${m[1]}, which is not in the folder`);
      assert.ok(shipped.has(file), `${page} links ${m[1]}, which is not in the store package`);
    }
  }
});

test('the dashboard\'s styles are a file in its head, in the place the <style> block had', () => {
  const html = read('pages/dashboard.html');
  const head = html.slice(0, html.indexOf('</head>'));
  // Before the body, so the page never draws unstyled; the only stylesheet, so nothing else comes before or after it.
  assert.deepEqual([...head.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]), ['dashboard.css']);
  assert.doesNotMatch(html.slice(html.indexOf('</head>')), /<link\b/);
  const css = read('pages/dashboard.css');
  assert.match(css, /^\s*:root \{/m);
  assert.match(css, /@media \(prefers-color-scheme: dark\)/);
  // An image in the stylesheet is one written into it, which the policy's img-src allows; nothing else is fetched.
  assert.doesNotMatch(css, /@import|url\((?!"data:image\/svg\+xml,)/);
  assert.doesNotMatch(css, /<\/?style/i);
});

test('no page script sets a style attribute, or adds a <style> element', () => {
  for (const file of [...pagesOf('.js'), ...fs.readdirSync(path.join(EXT, 'lib')).filter((f) => /\.m?js$/.test(f)).map((f) => 'lib/' + f)]) {
    const source = read(file);
    assert.doesNotMatch(source, /setAttribute(NS)?\(\s*(null\s*,\s*)?['"`]style['"`]/, file);
    assert.doesNotMatch(source, /createElement(NS)?\([^)]*['"`]style['"`]\)/, file);
    assert.doesNotMatch(source, /\.style\s*=(?!=)|innerHTML|outerHTML|insertAdjacentHTML|document\.write/, file);
    assert.doesNotMatch(source, /adoptedStyleSheets|insertRule/, file);
  }
  // Each page's own element maker hands a "style" to the element's style object, never to setAttribute.
  for (const file of ['pages/dashboard.js', 'pages/ai-page.js', 'pages/settings-page.js', 'pages/data-page.js', 'pages/syllabus-page.js']) {
    const source = read(file);
    const start = source.indexOf('function h(tag, attrs');
    assert.ok(start >= 0, file);
    const body = source.slice(start, source.indexOf('return el;', start));
    const routed = body.indexOf("if (k === 'style') el.style.cssText = v;");
    assert.ok(routed > 0, `${file}: style goes to cssText`);
    assert.ok(routed < body.lastIndexOf('el.setAttribute(k'), `${file}: before anything is set as an attribute`);
  }
});

test('the element makers really do keep a style off the attributes', () => {
  // Run each page's h() on a stand-in element that records how it was given its style.
  for (const file of ['pages/dashboard.js', 'pages/ai-page.js', 'pages/settings-page.js', 'pages/data-page.js', 'pages/syllabus-page.js']) {
    const source = read(file);
    const start = source.indexOf('function h(tag, attrs');
    let depth = 0, end = source.indexOf('{', start);
    for (let i = end; i < source.length; i++) {
      if (source[i] === '{') depth += 1;
      else if (source[i] === '}' && (depth -= 1) === 0) { end = i + 1; break; }
    }
    const attrs = new Map();
    const el = { style: { cssText: '' }, setAttribute: (k, v) => attrs.set(k, v), addEventListener() {}, append() {}, set className(v) { attrs.set('class', v); } };
    const h = new Function('document', 'data', `${source.slice(start, end)}; return h;`)({ createElement: () => el, createTextNode: (t) => t }, null);
    h('span', { class: 'cdot', style: '--c:#0a72e8;display:inline-block' });
    assert.equal(attrs.has('style'), false, file);
    assert.equal(el.style.cssText, '--c:#0a72e8;display:inline-block', file);
  }
});
