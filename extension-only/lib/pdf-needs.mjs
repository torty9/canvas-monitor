// What pdf.js (../vendor/pdfjs) takes for granted and an older Chrome does not have yet, from
// Chrome 120 on, the oldest that Easel runs in. pdf-text.mjs imports this file before pdf.js.
//
// Each of these is part of JavaScript or of the browser today. Only what is missing is added, so in a
// current Chrome this file does nothing. The number after each one is the first Chrome that has it.
const add = (owner, name, value) => {
  if (!(name in owner)) Object.defineProperty(owner, name, { value, writable: true, configurable: true });
};

// 128
add(Promise, 'try', function (run, ...args) {
  return new this((resolve) => resolve(run(...args)));
});

// 126
add(URL, 'parse', (url, base) => {
  try {
    return new URL(url, base);
  } catch {
    return null;
  }
});

// 145. The value kept under a key; when there is none, the one given (or made) here, which is then kept.
for (const Kind of [Map, WeakMap]) {
  add(Kind.prototype, 'getOrInsert', function (key, value) {
    if (!this.has(key)) this.set(key, value);
    return this.get(key);
  });
  add(Kind.prototype, 'getOrInsertComputed', function (key, make) {
    if (!this.has(key)) this.set(key, make(key));
    return this.get(key);
  });
}

// 147. pdf.js adds up lengths and widths with it, for which adding one after the other is exact enough.
add(Math, 'sumPrecise', (numbers) => {
  let sum = -0; // the sum of nothing, as the real one gives it
  for (const n of numbers) sum += n;
  return sum;
});

// 140
add(Uint8Array.prototype, 'toHex', function () {
  return Array.from(this, (byte) => byte.toString(16).padStart(2, '0')).join('');
});

// 122
add(Set.prototype, 'intersection', function (other) {
  return new Set([...this].filter((value) => other.has(value)));
});

// 122. The methods of an iterator, such as map.values().find(…). What they hand on is an iterator again.
const iterators = Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]()));
if (!('Iterator' in globalThis)) {
  function Iterator() {}
  Iterator.prototype = iterators;
  add(globalThis, 'Iterator', Iterator);
}
add(iterators, 'map', function* (change) {
  let n = 0;
  for (const value of this) yield change(value, n++);
});
add(iterators, 'filter', function* (keep) {
  let n = 0;
  for (const value of this) if (keep(value, n++)) yield value;
});
add(iterators, 'some', function (test) {
  let n = 0;
  for (const value of this) if (test(value, n++)) return true;
  return false;
});
add(iterators, 'every', function (test) {
  let n = 0;
  for (const value of this) if (!test(value, n++)) return false;
  return true;
});
add(iterators, 'find', function (test) {
  let n = 0;
  for (const value of this) if (test(value, n++)) return value;
  return undefined;
});
add(iterators, 'forEach', function (run) {
  let n = 0;
  for (const value of this) run(value, n++);
});
add(iterators, 'toArray', function () {
  return [...this];
});
