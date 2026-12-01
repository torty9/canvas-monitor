// Runs on the local dashboard page only. Tells the page the extension is
// installed and lets its Refresh button ask for an immediate Canvas sync.
document.documentElement.dataset.cmExtension = chrome.runtime.getManifest().version;
document.documentElement.dataset.cmAssignmentMaterials = '1';

window.addEventListener('message', (event) => {
  if (event.source !== window || event.origin !== location.origin || event.data?.type !== 'cm-assignment-materials') return;
  const { requestId, courseId, assignmentId } = event.data;
  if (typeof requestId !== 'string' || requestId.length > 100 || ![courseId, assignmentId].every((n) => Number.isSafeInteger(n) && n > 0)) return;
  const reply = (result) => window.postMessage({ type: 'cm-assignment-materials-result', requestId, ...result }, location.origin);
  try {
    chrome.runtime.sendMessage({ type: 'assignment-materials', courseId, assignmentId }, (result) => {
      if (chrome.runtime.lastError || !result) reply({ ok: false, error: 'The extension did not answer. Reload the dashboard and try again.' });
      else reply(result);
    });
  } catch { reply({ ok: false, error: 'The extension updated. Reload this dashboard to collect materials.' }); }
});

window.addEventListener('message', (event) => {
  if (event.source !== window || !event.data || event.data.type !== 'cm-sync') return;
  const reply = (result) => window.postMessage({ type: 'cm-sync-result', ...result }, location.origin);
  try {
    chrome.runtime.sendMessage({ type: 'sync' }, (res) => {
      if (chrome.runtime.lastError || !res) reply({ ok: false, error: 'The extension did not answer. Reload this page.' });
      else reply({ ok: res.ok, error: res.error });
    });
  } catch {
    reply({ ok: false, error: 'The extension was reloaded. Reload this page.' });
  }
});
