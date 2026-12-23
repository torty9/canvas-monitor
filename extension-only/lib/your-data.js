// Everything Easel keeps in this browser, as something the student can take away or throw
// away: the "Export" and "Erase everything" of "Your data" in Settings. (Erasing is
// the background script's job, so that nothing it is still reading comes back: see worker.js.)
//
// Two places are looked at. `storage` is where Easel keeps what it read and what the student
// marked and added (storage.js). `page` is what the dashboard page keeps for itself in the
// extension's localStorage, under names that start with "cm.": the Ask Easel conversation, the
// grade aimed for in each class, and how the page was left (the tab, hidden classes, what was
// open, whether the tour was seen). It is optional, so the logic also runs where there is none.
//
// Plain JavaScript with nothing from Node and nothing of chrome.*: both are handed in.
(function (root) {
const { zip } = typeof module !== 'undefined' ? require('./zip') : root;

const WHAT = {
  canvas: 'Your Canvas link',
  classes: 'Every class Easel has seen, so a new one can be recognized',
  activity: 'Easel activity, shown under Updates',
  custom: 'Items you added',
  overrides: 'Items you marked done',
  status: 'How the last Refresh went',
  ai: 'Whether you turned AI on, and whether it runs on Claude or ChatGPT',
  'grade-schemes': 'What AI read from each syllabus, for calculated grades',
  summaries: 'Summaries AI wrote',
  packets: 'How large each assignment’s collected files are, and when they were collected',
  raw: 'The last thing Canvas said: your classes, assignments, scores, announcements, and calendar',
};
const describe = (key) => WHAT[key] || (/^syllabus\.\d+$/.test(key) ? 'One class’s syllabus, as saved' : /^packet\./.test(key) ? 'One assignment’s collected instructions and files'
  : /^materials\.\d+$/.test(key) ? 'One class’s modules, pages, and announcements' : /^material-files\.\d+$/.test(key) ? 'The list of one class’s files, and which of them Easel has read' : /^material-text\./.test(key) ? 'The text read out of one class file' : 'Kept by Easel');
// The class a key belongs to, where Easel knows it: "syllabus.12", "materials.12", "packet.12-34", "material-files.12", "material-text.12.56".
const classOf = (key, classes) => {
  const id = (/^(?:syllabus|materials|packet|material-files|material-text)\.(\d+)/.exec(key) || [])[1];
  const known = id && classes && typeof classes === 'object' ? classes[id] : null;
  return known && typeof known.code === 'string' && known.code.trim() ? known.code.trim().slice(0, 60) : null;
};

const bytesOf = (text) => new TextEncoder().encode(text).length;

// What the dashboard page keeps for itself, as up to three things: [{ place: 'page', key, what, bytes, value }].
// The conversation and the grades aimed for each get a line of their own when there is something
// in them; everything else is small and is listed, and exported, as one.
const PAGE_KEY = /^cm\./;
function pageKeys(page) {
  const keys = [];
  for (let i = 0; page && i < page.length; i++) {
    const key = page.key(i);
    if (typeof key === 'string' && PAGE_KEY.test(key)) keys.push(key);
  }
  return keys.sort();
}
function pageInventory(page) {
  const out = [];
  const rest = {};
  let restBytes = 0;
  for (const key of pageKeys(page)) {
    const text = String(page.getItem(key));
    let value = text;
    try {
      value = JSON.parse(text);
    } catch {
      /* kept as the text it is */
    }
    const filled = value && typeof value === 'object' && (key === 'cm.chat' ? Array.isArray(value.messages) && value.messages.length > 0 : Object.keys(value).length > 0);
    if (key === 'cm.chat' && filled) out.push({ place: 'page', key: 'ask-easel-conversation', what: 'Your Ask Easel conversation', bytes: bytesOf(text), value });
    else if (key === 'cm.targets' && filled) out.push({ place: 'page', key: 'grade-targets', what: 'The grade you’re aiming for in each class', bytes: bytesOf(text), value });
    else {
      rest[key] = value;
      restBytes += bytesOf(text);
    }
  }
  if (restBytes) out.push({ place: 'page', key: 'dashboard-view', what: 'How you left Easel: the tab you were on, classes you hid, and what was open', bytes: restBytes, value: rest });
  return out;
}

// What is kept, one line per thing: [{ place, key, what, bytes }], largest first.
async function dataInventory(storage, page = null) {
  const out = [];
  const classes = await storage.kept.get('classes');
  // Collected files are large, so their size is noted when they are kept (savePacket in api.js) and not measured here.
  const noted = (await storage.cache.get('packets')) || {};
  for (const [place, area] of [['kept', storage.kept], ['cache', storage.cache]]) {
    for (const key of await area.keys()) {
      const klass = classOf(key, classes);
      out.push({ place, key, what: describe(key) + (klass ? `: ${klass}` : ''), bytes: (place === 'cache' && noted[key] && noted[key].bytes) || bytesOf(JSON.stringify(await area.get(key))) });
    }
  }
  for (const { value, ...line } of pageInventory(page)) out.push(line);
  return out.sort((a, b) => b.bytes - a.bytes);
}

// Everything, as files in a ZIP: one JSON file per thing kept, and a note saying what each is.
// Resolves { bytes, filename, count }: count is every file in the ZIP, README.txt included.
async function exportData(storage, now = Date.now(), page = null) {
  const files = new Map();
  const list = await dataInventory(storage, page);
  const ofPage = new Map(pageInventory(page).map((x) => [x.key, x.value]));
  const lines = ['Easel: everything it keeps in this browser', `Exported ${new Date(now).toISOString()}`, '',
    'Each file is one thing Easel keeps, as JSON. Nothing here was ever sent to the makers of Easel;', 'it was read from your Canvas with your own login and kept on this computer.', ''];
  for (const { place, key, what, bytes } of [...list].sort((a, b) => `${a.place}/${a.key}`.localeCompare(`${b.place}/${b.key}`))) {
    // The name is made here from Easel's own key, never from anything in the data.
    const name = `${place}/${String(key).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^\.+/, '') || 'value'}.json`;
    const value = place === 'page' ? ofPage.get(key) : await (place === 'kept' ? storage.kept : storage.cache).get(key);
    files.set(name, JSON.stringify(value, null, 1) + '\n');
    lines.push(`${name}  (${bytes.toLocaleString('en-US')} bytes)  ${what}`);
  }
  if (!list.length) lines.push('Nothing is kept yet.');
  files.set('README.txt', lines.join('\n') + '\n');
  // Named by the day on this computer's own calendar.
  const day = new Date(now);
  const two = (n) => String(n).padStart(2, '0');
  return { bytes: zip(files), filename: `easel-data-${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}.zip`, count: files.size };
}

// Everything Easel keeps is removed: back to the first page, with the tour not yet seen. What
// other extensions or this extension's older previews keep under other names is not Easel's to remove.
// One place that fails (a database Chrome cannot open) does not keep the others from being cleared.
// What went wrong with it is thrown at the end.
async function eraseData(storage, page = null) {
  const failed = [];
  for (const clear of [() => storage.cache.clear(), () => storage.kept.clear(), () => pageKeys(page).forEach((key) => page.removeItem(key))]) {
    try {
      await clear();
    } catch (err) {
      failed.push(err);
    }
  }
  if (failed.length) throw failed[0];
}

const api = { dataInventory, exportData, eraseData };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
