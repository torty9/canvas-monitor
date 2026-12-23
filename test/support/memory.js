// Easel's storage with nothing behind it (see extension-only/lib/storage.js): the same five calls,
// answered from memory. Written like Easel's own files, so that a test can also run it inside the
// made-up page it loads them in (test/support/dashboard-page.js).
(function (root) {
// What comes out is never the object that went in, the way each of the two places copies:
// chrome.storage keeps what JSON can hold, IndexedDB bytes as well.
const asJson = (value) => (value === undefined ? null : JSON.parse(JSON.stringify(value)));
const asClone = (value) => (value === undefined ? null : structuredClone(value));

function memoryArea(initial = {}, copy = asJson) {
  const held = new Map(Object.entries(initial).map(([key, value]) => [key, copy(value)]));
  return {
    async get(key) {
      return held.has(key) ? copy(held.get(key)) : null;
    },
    async set(key, value) {
      held.set(String(key), copy(value));
    },
    async remove(key) {
      held.delete(key);
    },
    async keys() {
      return [...held.keys()];
    },
    async clear() {
      held.clear();
    },
  };
}

// The pair, as easelStorage() hands it out.
function memoryStorage(initial = {}) {
  return { kept: memoryArea(initial.kept), cache: memoryArea(initial.cache, asClone) };
}

const api = { memoryArea, memoryStorage };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
