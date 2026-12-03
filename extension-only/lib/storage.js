// Where Easel keeps things, all of it in this browser (see docs/extension-only-plan.md, "State").
//
// Two places behind one interface:
//   kept   chrome.storage.local. What the student typed and what an AI run wrote. Small
//          (10 MB in all), and not cleared when the disk fills up.
//   cache  IndexedDB. What can be read from Canvas again: the last sync, the syllabus text.
//          Roomier, but the browser may clear it under storage pressure; that costs one sync.
//
// Each is an "area" with the same five calls, all answering with a promise:
//   get(key) -> the value, or null     set(key, value)     remove(key)     keys()     clear()
// Values are plain data, the kind JSON can hold; the cache also takes bytes (a Uint8Array),
// for an attachment. memoryArea() is the same thing with nothing behind it, for tests and
// for running the logic in Node.
(function (root) {
// What comes out is never the object that went in: a caller changing one cannot change the other.
const copyOf = (value) => (value === undefined ? null : JSON.parse(JSON.stringify(value)));
// The same for the cache, the way IndexedDB itself copies: bytes stay bytes.
const cloneOf = (value) => (value === undefined ? null : structuredClone(value));

// copy: how a value is taken in and handed out. The default is what chrome.storage does.
function memoryArea(initial = {}, copy = copyOf) {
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

// chrome.storage.local (or .session), under a prefix of Easel's own so that clear() and
// keys() leave alone whatever else the extension keeps there.
function chromeArea(area, prefix = 'easel.') {
  const mine = async () => Object.keys(await area.get(null)).filter((key) => key.startsWith(prefix));
  return {
    async get(key) {
      const found = await area.get(prefix + key);
      return found[prefix + key] === undefined ? null : found[prefix + key];
    },
    async set(key, value) {
      await area.set({ [prefix + key]: copyOf(value) });
    },
    async remove(key) {
      await area.remove(prefix + key);
    },
    async keys() {
      return (await mine()).map((key) => key.slice(prefix.length));
    },
    async clear() {
      const all = await mine();
      if (all.length) await area.remove(all);
    },
  };
}

// One IndexedDB database with one table of key -> value. `factory` is the browser's
// indexedDB; it is opened on first use and again if the browser closed it in between.
function indexedArea(name = 'easel', factory = root.indexedDB) {
  const STORE = 'values';
  let opening = null;
  const open = () => {
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        if (!factory) return reject(new Error('This browser has no IndexedDB.'));
        const request = factory.open(name, 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
        };
        request.onsuccess = () => {
          const db = request.result;
          // Another page wants to change or delete the database, or the browser shut it: let go, and open again on the next call.
          db.onversionchange = () => { db.close(); opening = null; };
          db.onclose = () => { opening = null; };
          resolve(db);
        };
        request.onerror = () => reject(request.error || new Error('Could not open the browser\'s storage.'));
        request.onblocked = () => reject(new Error('The browser\'s storage is in use by an older copy of Easel. Close its other tabs.'));
      }).catch((err) => {
        opening = null;
        throw err;
      });
    }
    return opening;
  };
  // Runs one request in a transaction of its own and resolves once that transaction is through.
  const run = async (mode, work) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      let tx;
      try {
        tx = db.transaction(STORE, mode);
      } catch (err) {
        opening = null; // the connection was closed under us
        return reject(err);
      }
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error || request.error || new Error('The browser\'s storage refused the request.'));
    });
  };
  return {
    async get(key) {
      const value = await run('readonly', (store) => store.get(key));
      return value === undefined ? null : value;
    },
    async set(key, value) {
      await run('readwrite', (store) => store.put(value === undefined ? null : value, String(key))); // IndexedDB makes its own copy
    },
    async remove(key) {
      await run('readwrite', (store) => store.delete(key));
    },
    async keys() {
      return (await run('readonly', (store) => store.getAllKeys())).map(String);
    },
    async clear() {
      await run('readwrite', (store) => store.clear());
    },
  };
}

// The two areas as the extension has them. env: where chrome and indexedDB are found.
function easelStorage(env = root) {
  return { kept: chromeArea(env.chrome.storage.local), cache: indexedArea('easel', env.indexedDB) };
}

// The same pair with nothing behind it.
function memoryStorage(initial = {}) {
  return { kept: memoryArea(initial.kept), cache: memoryArea(initial.cache, cloneOf) };
}

// Grades, Summaries and Usage read what they keep when they are made and write it back
// whole, both without waiting: load(name, fallback) and save(name, value), as they would
// with files. This reads the named values from an area once and hands out that
// pair. save() answers at once and writes behind; written() resolves when all of it is through.
async function keptFiles(area, names) {
  const held = new Map();
  for (const name of names) held.set(name, await area.get(name));
  let writing = Promise.resolve();
  let failed = null;
  return {
    load: (name, fallback) => (held.get(name) == null ? fallback : held.get(name)),
    save(name, value) {
      held.set(name, value);
      const snapshot = copyOf(value); // as it is now, not as it is when the write gets its turn
      writing = writing.then(() => area.set(name, snapshot)).catch((err) => { failed = err; });
    },
    // A failed write is told once, to whoever asks next, and the next save tries again.
    async written() {
      await writing;
      const err = failed;
      failed = null;
      if (err) throw err;
    },
  };
}

const api = { memoryArea, chromeArea, indexedArea, easelStorage, memoryStorage, keptFiles };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
