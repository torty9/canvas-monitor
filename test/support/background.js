// The background script of the extension, with a browser around it that a test can move: requests
// that wait until the test lets them go on (and end when they are stopped, as real ones do), tabs
// that open, arrive somewhere, and close, storage that tells who listens what changed, and a
// helper that answers over a connection of its own. For the tests in audit-worker-*.test.js. Its parts are
// also those of whole-background.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { chromeArea, indexedArea } = require('../../extension-only/lib/storage');
const { EaselApi } = require('../../extension-only/lib/api');

const EXT = path.join(__dirname, '..', '..', 'extension-only');
const read = (file) => fs.readFileSync(path.join(EXT, file), 'utf8');
const plain = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Waits for something to be so, for two seconds at most.
const until = async (so, what) => { for (let i = 0; i < 400 && !so(); i++) await wait(5); assert.ok(so(), what); };

// The files background.js names, in its order. It is a module, and so is each file it imports: here each
// runs in a scope of its own too, and finds of the others only what they hand out.
const backgroundFiles = () => [...read('background.js').matchAll(/^import '\.\/([^']+)';$/gm)].map((m) => m[1]);
const asModule = (file) => `(() => { 'use strict'; ${read(file)}\n})();`;

// The timers the script is given: a time limit nobody ran into does not keep the test file waiting.
const timer = (run, ms, ...rest) => { const t = setTimeout(run, ms, ...rest); if (ms >= 5000) t.unref(); return t; };

// Something to listen to, as Chrome has it: a listener is there once however often it is added.
function event() {
  const heard = new Set();
  return { heard, addListener: (fn) => heard.add(fn), removeListener: (fn) => heard.delete(fn), hasListener: (fn) => heard.has(fn), fire: (...args) => [...heard].map((fn) => fn(...args)) };
}

// chrome.storage.local and .session: values are kept as JSON, and each change is told.
function fakeStorage(changed, name, held = new Map()) {
  const list = (keys) => (keys == null ? [...held.keys()] : [].concat(keys));
  const tell = (keys, change) => {
    const before = keys.map((k) => [k, held.get(k)]);
    change();
    const changes = {};
    for (const [k, was] of before) {
      const is = held.get(k);
      if (is !== was) changes[k] = { ...(was === undefined ? {} : { oldValue: JSON.parse(was) }), ...(is === undefined ? {} : { newValue: JSON.parse(is) }) };
    }
    if (Object.keys(changes).length) setImmediate(() => changed.fire(changes, name));
  };
  return {
    held,
    get: async (keys) => Object.fromEntries(list(keys).filter((k) => held.has(k)).map((k) => [k, JSON.parse(held.get(k))])),
    set: async (values) => tell(Object.keys(values), () => { for (const [k, v] of Object.entries(values)) held.set(k, JSON.stringify(v)); }),
    remove: async (keys) => tell(list(keys), () => { for (const k of list(keys)) held.delete(k); }),
  };
}

// IndexedDB, as far as the storage layer uses it. `broken()` makes every use of it fail.
function fakeIndexedDB() {
  const stores = new Map();
  const later = (fn) => setImmediate(fn);
  const db = {
    broken: false,
    open() {
      const request = {};
      later(() => {
        if (db.broken) {
          request.error = new Error('Internal error opening backing store for indexedDB.open.');
          return request.onerror();
        }
        const fresh = !stores.size;
        request.result = {
          objectStoreNames: { contains: (s) => stores.has(s) },
          createObjectStore: (s) => { stores.set(s, new Map()); },
          close() {},
          transaction(store) {
            if (db.broken) throw new Error('The database connection is closing.');
            const data = stores.get(store);
            const tx = {};
            const op = (work) => { const req = {}; later(() => { req.result = work(); later(() => tx.oncomplete && tx.oncomplete()); }); return req; };
            tx.objectStore = () => ({
              get: (key) => op(() => (data.has(key) ? structuredClone(data.get(key)) : undefined)),
              put: (value, key) => { const copy = structuredClone(value); return op(() => { data.set(key, copy); }); },
              delete: (key) => op(() => { data.delete(key); }),
              getAllKeys: () => op(() => [...data.keys()]),
              clear: () => op(() => { data.clear(); }),
            });
            return tx;
          },
        };
        if (fresh) request.onupgradeneeded();
        request.onsuccess();
      });
      return request;
    },
  };
  return db;
}

// Requests by address: `answer(url, init)` says what comes back (a value, a Response, or a promise of one).
// A gate holds every request whose address contains its text until it is opened, or until the request is stopped.
function network(answer) {
  const net = { sent: [], gates: [] };
  net.gate = (part) => {
    const gate = { part, arrived: 0, stopped: 0 };
    gate.opened = new Promise((resolve) => { gate.open = () => { net.gates = net.gates.filter((g) => g !== gate); resolve(); }; });
    // Resolves once a request is waiting here.
    gate.reached = () => until(() => gate.arrived, `nothing was asked of ${part}`);
    net.gates.push(gate);
    return gate;
  };
  net.fetch = async (url, init = {}) => {
    net.sent.push(url);
    const { signal } = init;
    if (signal && signal.aborted) throw signal.reason;
    const reply = (async () => {
      const gate = net.gates.find((g) => url.includes(g.part));
      if (gate) {
        gate.arrived += 1;
        if (signal) signal.addEventListener('abort', () => { gate.stopped += 1; }, { once: true });
        await gate.opened;
      }
      const got = await answer(url, init);
      return got instanceof Response ? got : new Response(JSON.stringify(got), { headers: { 'Content-Type': 'application/json' } });
    })();
    if (!signal) return reply;
    reply.catch(() => {});
    return Promise.race([reply, new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(signal.reason), { once: true }); })]);
  };
  return net;
}

// options: { answer(url, init)  what the net says (nothing is there unless a test says so)
//            helper(message)    what the helper for Claude answers; without it there is none
//            local, session     what was in the browser's storage before (a Map of JSON, as `held` has it),
//            indexedDB          and in its database: to start the script a second time in the same browser }
async function background({ answer = () => new Response('not found', { status: 404 }), helper = null, local: before, session: open, indexedDB = fakeIndexedDB() } = {}) {
  const changed = event();
  const local = fakeStorage(changed, 'local', before);
  const session = fakeStorage(changed, 'session', open);
  const net = network(answer);
  const events = { message: event(), connect: event(), clicked: event(), installed: event(), updated: event(), removed: event() };
  const makePort = (extra) => {
    const port = { posted: [], disconnected: false, onMessage: event(), onDisconnect: event(), ...extra };
    port.postMessage = (m) => { if (port.disconnected) throw new Error('Attempting to use a disconnected port object'); port.posted.push(plain(m)); };
    port.disconnect = () => { port.disconnected = true; };
    return port;
  };
  const tabs = { open: new Map(), next: 1, log: [] };
  const ext = { net, local, session, indexedDB, tabs, events, changed, helperPorts: [], asked: [], granted: helper ? ['nativeMessaging'] : [], origins: [], pages: [{ contextType: 'TAB' }] };
  const helperPort = (name) => {
    if (!ext.granted.includes('nativeMessaging')) throw new Error('Access to native messaging was withdrawn.');
    const port = makePort({ name });
    const post = port.postMessage;
    port.postMessage = (m) => {
      post(m);
      ext.asked.push(m);
      Promise.resolve().then(() => (helper ? helper(m) : Promise.reject(new Error('not there')))).then((a) => { if (!port.disconnected) port.onMessage.fire(a); }, () => { if (!port.disconnected) port.onDisconnect.fire(); });
    };
    ext.helperPorts.push(port);
    return port;
  };
  const chrome = {
    runtime: {
      id: 'easel', getURL: (p) => `chrome-extension://easel/${p}`, getManifest: () => JSON.parse(read('manifest.json')), reload() {},
      onMessage: events.message, onConnect: events.connect, onInstalled: events.installed,
      getContexts: async () => ext.pages,
      connectNative: helperPort,
      sendNativeMessage: async (name, m) => {
        if (!ext.granted.includes('nativeMessaging')) throw new Error('Access to native messaging was withdrawn.');
        ext.asked.push(m);
        if (!helper) throw new Error('Specified native messaging host not found.');
        return helper(m);
      },
    },
    action: { onClicked: events.clicked },
    permissions: {
      contains: async (what) => (what.permissions || []).every((p) => ext.granted.includes(p)),
      getAll: async () => ({ permissions: [...ext.granted], origins: [...ext.origins] }),
      remove: async (what) => {
        ext.granted = ext.granted.filter((p) => !(what.permissions || []).includes(p));
        ext.origins = ext.origins.filter((o) => !(what.origins || []).includes(o));
        return true;
      },
    },
    storage: { local, session, onChanged: changed },
    tabs: {
      onUpdated: events.updated, onRemoved: events.removed,
      query: async () => [],
      create: async (what) => { const tab = { id: tabs.next++, windowId: 1, url: what.url }; tabs.open.set(tab.id, tab); tabs.log.push(['create', what.url]); return tab; },
      update: async (id, what) => { if (!tabs.open.has(id)) throw new Error(`No tab with id: ${id}.`); Object.assign(tabs.open.get(id), what); tabs.log.push(['update', id, what]); return tabs.open.get(id); },
      remove: async (id) => { if (!tabs.open.delete(id)) throw new Error(`No tab with id: ${id}.`); tabs.log.push(['remove', id]); setImmediate(() => events.removed.fire(id, { isWindowClosing: false })); },
    },
    windows: { update: async (id, what) => { tabs.log.push(['window', id, what]); } },
  };
  const context = vm.createContext({ chrome, indexedDB, fetch: net.fetch, pdfText: async () => '', URL, URLSearchParams, AbortController, AbortSignal, Response, Blob, TextEncoder, TextDecoder, DecompressionStream, crypto, atob, btoa, structuredClone, console, setTimeout: timer, clearTimeout });
  for (const file of backgroundFiles()) vm.runInContext(asModule(file), context, { filename: file });

  const settings = { id: 'easel', url: 'chrome-extension://easel/pages/settings.html' };
  // What a page asks. Resolves with the answer, or with undefined when no listener took the message.
  ext.send = (msg, sender = settings) => new Promise((resolve) => {
    if (!events.message.fire(msg, sender, (reply) => resolve(plain(reply))).some((took) => took === true)) resolve(undefined);
  });
  // A question for Ask Easel: its port, with what was posted to the page.
  ext.chat = (message = 'What is due?') => {
    const port = makePort({ name: 'chat', sender: settings });
    events.connect.fire(port);
    port.onMessage.fire({ message, history: [] });
    return port;
  };
  // The tab with OpenAI's sign-in page, that tab going to an address, and a sign-in the student says yes to.
  ext.signInPage = () => [...tabs.open.values()].find((t) => t.url.startsWith('https://auth.openai.com/'));
  ext.arrive = (url, tab = ext.signInPage()) => { tab.url = url; events.updated.fire(tab.id, { status: 'loading', url }, tab); };
  ext.signedIn = async (ai) => {
    ext.arrive(ai.approve(ext.signInPage().url));
    let status;
    for (let i = 0; i < 100; i++) {
      status = await ext.send({ type: 'ai-status' });
      if (!status.chatgptTab) return status;
      await wait(5);
    }
    return status;
  };
  ext.storage = { kept: chromeArea(local), cache: indexedArea('easel', indexedDB) };
  ext.api = () => new EaselApi(ext.storage);
  ext.keys = () => [...local.held.keys(), ...session.held.keys()].sort();
  await wait(5); // what the script looks up as it starts
  return ext;
}

module.exports = { background, event, fakeStorage, fakeIndexedDB, backgroundFiles, asModule, timer, plain, wait, until };
