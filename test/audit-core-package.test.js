// The store package holds what Easel uses and nothing else (store/package.js), and "Your data" can
// still show and erase something an older Easel may have kept (extension-only/lib/your-data.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path').posix;
const store = require('../store/package.js');
const { dataInventory, eraseData } = require('../extension-only/lib/your-data');
const { memoryStorage } = require('./support/memory');

// What comes with pdf.js for whoever reads the package: its license, and which version it is.
const FOR_READERS = ['vendor/pdfjs/LICENSE', 'vendor/pdfjs/version.json'];
const CHROME_READS = ['manifest.json'];

test('every file in the store package is named by another one', { skip: !store.inRepository() && store.NEEDS_REPOSITORY }, () => {
  const all = store.files().map(([name, bytes]) => [name, /\.(m?js|json|html|css)$/.test(name) ? bytes.toString('utf8') : '']);
  const named = (name) => all.some(([other, text]) => other !== name && text.includes(path.basename(name)));
  assert.deepEqual(all.map(([name]) => name).filter((name) => !named(name) && ![...CHROME_READS, ...FOR_READERS].includes(name)), []);
});

test('your data: something kept under a name this Easel does not know is listed in plain words, and erased', async () => {
  const storage = memoryStorage({ kept: { usage: [{ kind: 'chat' }] }, cache: { 'something.10': 'old' } });
  assert.deepEqual((await dataInventory(storage)).map((x) => [x.key, x.what]).sort(), [['something.10', 'Kept by Easel'], ['usage', 'Kept by Easel']]);
  await eraseData(storage);
  assert.deepEqual([await storage.kept.keys(), await storage.cache.keys()], [[], []]);
});
