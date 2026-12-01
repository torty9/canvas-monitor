// Asks Chrome, once, for permission to read a Canvas that is not at instructure.com.
// Chrome only shows that question in answer to a click on a page, which is why this page exists.
const DASHBOARD = 'http://localhost:4747';
const host = document.getElementById('host');
const allow = document.getElementById('allow');
const why = document.getElementById('why');

const openDashboard = () => {
  chrome.runtime.sendMessage({ type: 'sync' }, () => void chrome.runtime.lastError);
  location.replace(DASHBOARD + '/');
};

(async () => {
  // The address comes from the dashboard itself, never from this page's own address.
  let canvas = null;
  try {
    const url = new URL((await (await fetch(DASHBOARD + '/api/ping', { cache: 'no-store' })).json()).canvas);
    if (url.protocol === 'https:') canvas = url.origin;
  } catch {
    /* handled below */
  }
  if (!canvas) {
    host.textContent = 'unknown';
    why.textContent = 'Easel is not running, or did not say which Canvas to read. Click the Easel Sync button in the toolbar again.';
    return;
  }
  const origins = [canvas + '/*'];
  host.textContent = new URL(canvas).host;
  if (await chrome.permissions.contains({ origins })) return openDashboard();
  allow.textContent = `Allow ${new URL(canvas).host}`;
  allow.disabled = false;
  allow.addEventListener('click', async () => {
    const granted = await chrome.permissions.request({ origins }).catch(() => false);
    if (granted) return openDashboard();
    why.textContent = 'Not allowed, so Easel cannot read your classes yet. Click the button to try again.';
  });
})();
