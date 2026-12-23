// With a very large minimum font size set in Chrome, nothing in the bar may push the page wider than the window.
// Only a browser can measure that; what is held here is what makes it so.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./support/dashboard-page');

const css = read('pages/dashboard.css').replace(/\/\*[\s\S]*?\*\//g, '');
// The declarations of the first rule with exactly this selector, outside any @media.
const rule = (selector) => {
  const at = css.split('\n').findIndex((line) => line.startsWith(`${selector} {`));
  assert.notEqual(at, -1, selector);
  return css.split('\n').slice(at).join('\n').split('}')[0];
};

test('the bar and its tabs take a second line, and may be narrower than their words, before the page grows wider', () => {
  for (const selector of ['.pill', '.tabs']) {
    assert.match(rule(selector), /flex-wrap: wrap;/, selector);
    assert.match(rule(selector), /min-width: 0;/, selector);
  }
});

test('in a narrow window the logo gives way before the gear, and the gear before the words of the tabs get less room', () => {
  const widest = (what) => Math.max(...[...css.matchAll(/@media \(max-width: (\d+)px\) \{([\s\S]*?)\n?\}\n(?=\S|$)/g)].filter(([, , body]) => what.test(body)).map(([, px]) => Number(px)));
  const logo = widest(/\.brand[^{}]*\{ display: none; \}/);
  const gear = widest(/#settings[^{}]*\{ display: none; \}/);
  const words = widest(/\.tabs button \{ padding: 0 \d+px; \}/);
  assert.ok(logo > gear && gear > words, `${logo}, ${gear}, ${words}`);
});
