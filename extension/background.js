// Easel Sync: reads Canvas with the browser's existing login (GET only)
// and posts a trimmed snapshot to the dashboard running on this computer.
// The readers themselves are in lib/canvas.js (the snapshot and the syllabus),
// assignment.js and materials.js; this file decides when they run and where the result goes.
importScripts('lib/canvas.js', 'assignment.js', 'materials.js');

const DASHBOARD = 'http://localhost:4747';
const PERIOD_MINUTES = 5;
const LAUNCHER = 'com.easel.launcher'; // registered by `npm run install-launcher`

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// What the dashboard answers while it is running ({ ok, app, canvas }), or null when it is off.
async function ping() {
  try {
    const res = await fetch(DASHBOARD + '/api/ping', { cache: 'no-store' });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

// An https address reduced to its origin, or null for anything else.
function canvasOrigin(address) {
  try {
    const url = new URL(address);
    return url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

// Which Canvas to read. The school's address is set in one place, the dashboard's .env,
// and the dashboard hands it over with every ping. `up` is what ping() answered.
async function canvasAddress(up) {
  if (up && up.canvas) return canvasOrigin(up.canvas);
  // A dashboard started before an update does not say it in the ping yet, but does in its data.
  try {
    return canvasOrigin((await (await fetch(DASHBOARD + '/api/data', { cache: 'no-store' })).json()).baseUrl);
  } catch {
    return null;
  }
}

// Addresses ending in instructure.com are allowed from the start (see manifest.json). A school
// with an address of its own (canvas.school.edu) is allowed once, from connect.html.
async function mayRead(canvas) {
  try {
    return await chrome.permissions.contains({ origins: [canvas + '/*'] });
  } catch {
    return false;
  }
}

// Why nothing can be read yet, as the error a sync reports; null when Canvas can be read.
async function notReadable(canvas) {
  if (!canvas) return { error: 'no_address', message: 'Easel did not say which Canvas to read. Restart Easel.' };
  if (await mayRead(canvas)) return null;
  return { error: 'no_access', message: `Chrome has not allowed Easel Sync to read ${new URL(canvas).host} yet. Click the Easel Sync button in Chrome's toolbar to allow it.` };
}

// Starts the dashboard server through the launcher if it is not already running.
async function ensureServer() {
  if (await ping()) return { ok: true };
  let answer;
  try {
    answer = await chrome.runtime.sendNativeMessage(LAUNCHER, { cmd: 'start' });
  } catch (err) {
    return { ok: false, error: `The launcher is not set up (${(err && err.message) || 'no answer'}).` };
  }
  if (!answer || !answer.ok) return { ok: false, error: (answer && answer.error) || 'The launcher could not start Easel.' };
  for (let i = 0; i < 40; i++) {
    if (await ping()) return { ok: true };
    await sleep(250);
  }
  return { ok: false, error: 'Easel did not come up. See data/server.log in the project folder.' };
}

let inFlight = null;

function sync() {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    // Easel only runs while its dashboard is open; when it is off there is nothing to do.
    const up = await ping();
    if (!up) {
      chrome.action.setBadgeText({ text: '' });
      chrome.action.setTitle({ title: 'Easel is off. Click to start it and open the dashboard.' });
      return { ok: false, off: true, error: 'Easel is off.' };
    }
    const canvas = await canvasAddress(up);
    let body = await notReadable(canvas);
    if (!body) {
      try {
        body = await collectSnapshot(canvas);
      } catch (err) {
        body = { error: err.code || 'failed', message: err.message };
      }
    }
    body.extensionVersion = chrome.runtime.getManifest().version;
    let result;
    try {
      const res = await fetch(DASHBOARD + '/api/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (body.error) result = { ok: false, error: body.message };
      else if (!res.ok) result = { ok: false, error: `The dashboard answered ${res.status}.` };
      else result = { ok: true, error: null };
      // The files on disk are newer than what Chrome has loaded: pick them up.
      const reply = await res.json().catch(() => null);
      if (res.ok && reply && reply.extensionVersion && reply.extensionVersion !== chrome.runtime.getManifest().version) {
        setTimeout(() => chrome.runtime.reload(), 500);
      } else if (res.ok && reply && Array.isArray(reply.needSyllabus)) {
        // New classes, and a daily re-check of the ones already logged.
        for (const want of reply.needSyllabus.slice(0, 4)) {
          const syllabus = await collectSyllabus(canvas, want).catch(() => null);
          if (!syllabus) continue;
          await fetch(DASHBOARD + '/api/syllabus', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(syllabus),
          }).catch(() => {});
        }
      }
      // Course materials (modules, pages, files) take minutes the first time, so they are read
      // after this sync has answered, not as part of it.
      const current = !(reply && reply.extensionVersion && reply.extensionVersion !== chrome.runtime.getManifest().version);
      if (res.ok && current && reply && Array.isArray(reply.needMaterials) && reply.needMaterials.length) readMaterials(canvas, reply.needMaterials);
    } catch {
      result = { ok: false, error: 'Easel stopped answering.' };
    }
    result.at = Date.now();
    await chrome.storage.local.set({ lastSync: result });
    chrome.action.setBadgeBackgroundColor({ color: '#c0392b' });
    chrome.action.setBadgeText({ text: result.ok ? '' : '!' });
    chrome.action.setTitle({
      title: result.ok ? 'Easel is on and synced. Click to open the dashboard.' : `Easel: ${result.error}`,
    });
    return result;
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

// Reads what the dashboard asked for, one class after another, and hands each file over as soon
// as it is downloaded. Stops after four minutes; the next sync picks up where this one left off.
let materialsRun = null;
function readMaterials(canvas, wants) {
  if (materialsRun) return materialsRun;
  materialsRun = (async () => {
    const deadline = Date.now() + 4 * 60 * 1000;
    const post = async (path, body) => {
      const res = await fetch(DASHBOARD + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return res.ok ? res.json() : null;
    };
    for (const want of wants.slice(0, 20)) {
      if (Date.now() > deadline) break;
      // Either a list of files still missing, or the whole class from the top.
      let need = Array.isArray(want.files) ? want.files : null;
      if (!need) {
        const outline = await collectMaterials(canvas, want).catch(() => null);
        if (!outline) continue;
        const reply = await post('/api/materials', outline).catch(() => null);
        need = (reply && Array.isArray(reply.need) && reply.need) || [];
      }
      for (const id of need.slice(0, 200)) {
        if (Date.now() > deadline) break;
        const answer = await post('/api/material-file', await fetchCourseFile(canvas, want.courseId, id)).catch(() => null);
        if (!answer) break; // Easel was closed; stop reading
        await chrome.storage.local.set({ materialsAt: Date.now() }); // also tells Chrome this worker is still busy
      }
    }
  })().catch(() => {}).finally(() => {
    materialsRun = null;
  });
  return materialsRun;
}

function schedule() {
  chrome.alarms.create('sync', { periodInMinutes: PERIOD_MINUTES });
}

chrome.runtime.onInstalled.addListener(() => {
  schedule();
  sync();
});
chrome.runtime.onStartup.addListener(() => {
  schedule();
  sync();
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'sync') sync();
});
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id === chrome.runtime.id && msg?.type === 'assignment-materials') {
    // Only our localhost content script can request a collection. URLs are never supplied by the page.
    if (!sender.url || !['http://localhost:4747', 'http://127.0.0.1:4747'].includes(new URL(sender.url).origin)) return;
    (async () => {
      try {
        const canvas = await canvasAddress(await ping());
        const blocked = await notReadable(canvas);
        if (blocked) throw new Error(blocked.message);
        const packet = await collectAssignment(canvas, msg.courseId, msg.assignmentId);
        const res = await fetch(DASHBOARD + '/api/assignment-materials', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(packet), signal: AbortSignal.timeout(20000),
        });
        const answer = await res.json();
        if (!res.ok) throw new Error(answer.error || 'Could not save the assignment materials.');
        sendResponse({ ok: true });
      } catch (e) { sendResponse({ ok: false, error: e.message }); }
    })();
    return true;
  }
  if (sender.id !== chrome.runtime.id || !msg || msg.type !== 'sync') return;
  sync().then(sendResponse);
  return true; // answer asynchronously
});
chrome.action.onClicked.addListener(async () => {
  const up = await ensureServer();
  if (!up.ok) {
    chrome.tabs.create({ url: chrome.runtime.getURL('offline.html') + '#' + encodeURIComponent(up.error) });
    return;
  }
  // A school whose Canvas is not at instructure.com has to be allowed once. Chrome only asks
  // from a click on a page, so that happens on connect.html, which then opens the dashboard.
  const canvas = await canvasAddress(await ping());
  if (canvas && !(await mayRead(canvas))) {
    chrome.tabs.create({ url: chrome.runtime.getURL('connect.html') });
    return;
  }
  // Reuse a dashboard tab that is already open (it may be showing an error from when Easel was off).
  const open = await chrome.tabs.query({ url: [DASHBOARD + '/*', 'http://127.0.0.1:4747/*'] }).catch(() => []);
  if (open.length) {
    await chrome.tabs.update(open[0].id, { active: true, url: DASHBOARD + '/' });
    chrome.windows.update(open[0].windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url: DASHBOARD + '/' });
  }
  sync();
});

// The preview of Easel without the local server (see standalone/worker.js). Not used by anything above.
importScripts('standalone/worker.js');
