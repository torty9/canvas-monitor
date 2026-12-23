// Rules of pages/dashboard.css that a picture showed to be missing: long class codes and addresses that ran out of
// their card, numbers and times that were not on one line, words too close to an edge, and an example text too faint.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { read } = require('./support/dashboard-page');

const css = read('pages/dashboard.css').replace(/\/\*[\s\S]*?\*\//g, '');
// Everything the rules for exactly this selector declare, wherever they stand (also in a list of selectors).
const rule = (selector) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(([, who]) => who.split(/,(?![^(]*\))/).some((s) => s.trim() === selector)).map(([, , what]) => what.trim()).join(' ');

test('a class code or an address of any length breaks inside its card, and is cut short on its button', () => {
  for (const s of ['.card h2.code', '.setup h1', '.setup .lede', '.setup .form-error', '.setup .help']) assert.match(rule(s), /overflow-wrap: anywhere/, s);
  assert.match(rule('.chip-code'), /max-width: 20ch.*text-overflow: ellipsis/);
  // The dot of the class is not squeezed away by the words beside it.
  assert.match(rule('.card h2.code .cdot'), /flex: none/);
  assert.match(rule('.chip .sw'), /flex: none/);
});

test('what is compared stands on one line: two grades, the times of a list, the scores needed', () => {
  assert.match(rule('.gtile'), /grid-row: span 3; grid-template-rows: subgrid/);
  assert.match(rule('.row .side'), /position: absolute/);
  assert.match(rule('.row:has(> .side) .chev'), /visibility: hidden/);
  assert.match(rule('.need-rows li > .r'), /grid-column: 2 \/ -1/);
  assert.match(rule('.plain .lead'), /margin-right: -12px/);
});

test('a banner keeps its distance on every tab, and a message without a button has room at its end', () => {
  assert.match(rule('#banners:not(:empty)'), /padding-bottom: 12px/);
  assert.match(rule('.toast:not(:has(button))'), /padding-right: 18px/);
});

test('the example text in the small sheet can be read in light and dark', () => {
  const share = Number(/color-mix\(in srgb, var\(--text-2\) (\d+)%, var\(--text\)\)/.exec(rule('.sheet .field input::placeholder'))[1]) / 100;
  const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  const light = (c) => { const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  // The two sets of colors, light first; the grounds are the field on the glass of the sheet, read off a picture.
  const colors = (name) => [...css.matchAll(new RegExp(`--${name}: (#[0-9a-f]{6});`, 'g'))].map((m) => rgb(m[1]));
  [[234, 234, 236], [60, 60, 67]].forEach((ground, i) => {
    const mixed = colors('text-2')[i].map((v, k) => v * share + colors('text')[i][k] * (1 - share));
    assert.ok(ratio(mixed, ground) >= 4.5, `${i ? 'dark' : 'light'}: ${ratio(mixed, ground).toFixed(2)}`);
  });
});
