// Says why the toolbar button could not start Easel, with the fix for that reason, and tries again.
// background.js opens this page with a short reason code after the "#".
const fix = document.getElementById('fix');
const retry = document.getElementById('retry');
const why = document.getElementById('why');

// Text between backticks is shown as a command.
const REASONS = {
  helper: "Easel's helper isn't set up. In Terminal, in the Easel folder, run `npm run setup`.",
  // A missing Canvas link looks the same from here: Easel stops right after it starts.
  start: "Easel didn't start. Run `npm start` in the Easel folder to see why. If you have not run `npm run setup` yet, do that first.",
  canvas: "Easel doesn't know your Canvas yet. Run `npm run setup`.",
};

function show(reason) {
  const text = Object.hasOwn(REASONS, reason) ? REASONS[reason] : REASONS.start;
  fix.replaceChildren(
    ...text.split('`').map((part, i) => {
      if (i % 2 === 0) return part;
      const code = document.createElement('code');
      code.textContent = part;
      return code;
    })
  );
}

show(location.hash.slice(1));

// Does what the toolbar button does. When Easel comes up, background.js takes this tab to the dashboard.
retry.addEventListener('click', () => {
  retry.disabled = true;
  retry.textContent = 'Starting…';
  why.textContent = '';
  const failed = (reason) => {
    show(reason);
    history.replaceState(null, '', '#' + (Object.hasOwn(REASONS, reason) ? reason : 'start'));
    why.textContent = "Easel still didn't start.";
    retry.textContent = 'Try again';
    retry.disabled = false;
  };
  try {
    chrome.runtime.sendMessage({ type: 'start' }, (answer) => {
      if (chrome.runtime.lastError || !answer) return failed('start');
      if (!answer.ok) failed(answer.reason);
    });
  } catch {
    failed('start');
  }
});
