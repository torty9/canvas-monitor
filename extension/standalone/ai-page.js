// The settings screen for AI with the student's own Anthropic API key. AI is off until a
// key is set; the key goes to the background script once and is never shown again.
(() => {
  const app = document.getElementById('app');
  let status = null;
  let busy = false;

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const link = (url, text) => h('a', { href: url, target: '_blank', rel: 'noopener' }, text);

  async function ask(message) {
    busy = true;
    render();
    const silent = { ...status, ok: false, error: 'The extension did not answer. Reload this page.' };
    try {
      status = (await chrome.runtime.sendMessage(message)) || silent;
    } catch {
      status = silent;
    }
    busy = false;
    render();
  }

  async function save(key) {
    // Where the manifest lets Chrome ask, the student sees which site Easel will talk to.
    await chrome.permissions.request({ origins: ['https://api.anthropic.com/*'] }).catch(() => false);
    await ask({ type: 'standalone-ai-set-key', key });
  }

  function render() {
    if (!status) return app.replaceChildren(h('div', { class: 'card' }, h('p', {}, 'Loading…')));
    const problem = h('p', { class: 'why', role: 'alert' }, status.ok === false ? status.error : '');
    const models = status.models || {};
    const out = [];
    if (status.hasKey) {
      const used = status.usage || { runs: 0, cost: 0 };
      out.push(h('div', { class: 'card' },
        h('h1', {}, 'AI is on'),
        h('p', {}, 'Easel uses your Anthropic API key ', h('b', { id: 'hint' }, status.hint), '. It is kept in this browser on this computer and sent only to Anthropic.'),
        h('p', {}, `Used so far through Easel: about $${used.cost.toFixed(2)} in ${used.runs} requests, estimated from list prices. `,
          'What you are billed is on the ', link('https://console.anthropic.com/settings/usage', 'usage page of the Anthropic Console'), ', where you can also set a monthly limit.'),
        h('form', { onsubmit: (e) => { e.preventDefault(); ask({ type: 'standalone-ai-forget-key' }); } },
          h('button', { class: 'btn', type: 'submit', id: 'forget', disabled: busy }, 'Take the key out and turn AI off')),
        problem));
    } else {
      const input = h('input', { type: 'password', name: 'key', 'aria-label': 'Anthropic API key', placeholder: 'sk-ant-…', autocomplete: 'off', spellcheck: 'false' });
      out.push(h('div', { class: 'card' },
        h('h1', {}, 'AI is off'),
        h('p', {}, 'Easel works without it. With your own Anthropic API key it can also write short summaries of announcements and assignments, read how a syllabus says the grade is built, and answer questions about your classes.'),
        h('p', {}, 'You pay Anthropic for what it uses: around a cent for a batch of summaries, about ten cents to read one syllabus, and from a few cents to ten or so for a chat question. A Claude subscription does not include this; a key comes from the ',
          link('https://console.anthropic.com/settings/keys', 'Anthropic Console'), ' and needs credit there.'),
        h('p', {}, 'With a key set, the text being summarized or asked about (announcements, assignment instructions, syllabus text, and for the chat your grades and due dates) is sent to Anthropic. Nothing is sent anywhere else, and nothing is sent while AI is off.'),
        h('form', { onsubmit: (e) => { e.preventDefault(); save(input.value); } }, input,
          h('button', { class: 'btn primary', type: 'submit', id: 'save', disabled: busy }, busy ? 'Checking the key…' : 'Check and save')),
        problem));
    }
    out.push(h('footer', {},
      `Summaries would use ${models.summary}; the grading scheme and the chat ${models.chat}. `,
      'This preview only keeps and checks the key (checking is free). It makes no paid request: the summaries, the calculated grade and the chat are still the dashboard’s.'));
    app.replaceChildren(...out);
  }

  render();
  ask({ type: 'standalone-ai-status' });
})();
