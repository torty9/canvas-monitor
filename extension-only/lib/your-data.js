// Everything Easel keeps in this browser, as something the student can take away or throw
// away: the "Export my data" and "Erase everything" of its "Your data" page. In the current
// Easel the same things are plain files in data/; here this is how they are looked at.
//
// Plain JavaScript with nothing from Node and nothing of chrome.*: the storage is handed in.
(function (root) {
const { zip } = typeof module !== 'undefined' ? require('./zip') : root;

const WHAT = {
  canvas: 'The address of your school’s Canvas',
  classes: 'Every class Easel has seen, so a new one can be recognised',
  activity: 'The log shown under Updates',
  custom: 'Items you added by hand',
  overrides: 'Assignments you marked done by hand',
  status: 'How the last look at Canvas went',
  ai: 'Whether you turned AI on, and whether it runs on Claude or ChatGPT',
  'grade-schemes': 'How each syllabus builds the grade, as the AI read it',
  summaries: 'Summaries the AI wrote',
  usage: 'What the AI features have used',
  raw: 'The last thing Canvas said: your classes, assignments, scores, announcements, calendar',
};
const describe = (key) => WHAT[key] || (/^syllabus\.\d+$/.test(key) ? 'One class’s syllabus, as logged' : /^packet\./.test(key) ? 'One assignment’s collected instructions and files' : 'Kept by Easel');

// What is kept, one line per thing: [{ place, key, what, bytes }], largest first.
async function dataInventory(storage) {
  const out = [];
  for (const [place, area] of [['kept', storage.kept], ['cache', storage.cache]]) {
    for (const key of await area.keys()) {
      out.push({ place, key, what: describe(key), bytes: new TextEncoder().encode(JSON.stringify(await area.get(key))).length });
    }
  }
  return out.sort((a, b) => b.bytes - a.bytes);
}

// Everything, as files in a ZIP: one JSON file per thing kept, and a note saying what each is.
// Resolves { bytes, filename, count }.
async function exportData(storage, now = Date.now()) {
  const files = new Map();
  const list = await dataInventory(storage);
  const lines = ['Easel: everything it keeps in this browser', `Exported ${new Date(now).toISOString()}`, '',
    'Each file is one thing Easel keeps, as JSON. Nothing here was ever sent to the makers of Easel;', 'it was read from your Canvas with your own login and kept on this computer.', ''];
  for (const { place, key, what, bytes } of [...list].sort((a, b) => `${a.place}/${a.key}`.localeCompare(`${b.place}/${b.key}`))) {
    const area = place === 'kept' ? storage.kept : storage.cache;
    // The name is made here from Easel's own key, never from anything in the data.
    const name = `${place}/${String(key).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^\.+/, '') || 'value'}.json`;
    files.set(name, JSON.stringify(await area.get(key), null, 1) + '\n');
    lines.push(`${name}  (${bytes.toLocaleString('en-US')} bytes)  ${what}`);
  }
  if (!list.length) lines.push('Nothing is kept yet.');
  files.set('README.txt', lines.join('\n') + '\n');
  // Named by the day on this computer's own calendar.
  const day = new Date(now);
  const two = (n) => String(n).padStart(2, '0');
  return { bytes: zip(files), filename: `easel-data-${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}.zip`, count: list.length };
}

// Everything Easel keeps is removed: back to the first page. What other extensions or this
// extension's older previews keep under other names is not Easel's to remove.
async function eraseData(storage) {
  await storage.cache.clear();
  await storage.kept.clear();
}

const api = { dataInventory, exportData, eraseData };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
