// What Easel's pages have in common: making an element, a reason put into a sentence, saying something to a
// screen reader, and giving Chrome's permission for a site back. Each page loads it before its own scripts.

// An element with its attributes (`onclick` and the like are what it answers to) and what is in it: elements, words, and
// lists of them. An attribute or a part that is null or false is left out.
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    // The pages' policy refuses a style attribute; a style set from script is allowed.
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  // What a page wants done with every link it makes: the dashboard has something to say about those into Canvas.
  if (tag === 'a' && h.link) h.link(el);
  return el;
}

// A reason after the sentence it explains is a sentence of its own: a capital first and a full stop last, where it has
// none. With no reason the opening stands alone. ("Couldn’t save that. The browser refused the request.")
function withReason(opening, reason) {
  const why = String(reason || '').trim();
  return why ? `${opening}. ${why.charAt(0).toUpperCase()}${why.slice(1)}${/[.!?…][”’"')]?$/.test(why) ? '' : '.'}` : `${opening}.`;
}

// Said aloud by a screen reader, once, from a line of the page that is there for it: what is drawn again whole is not a
// live region itself. Emptied first, so the same words count as new the next time.
function announce(text, urgent) {
  // While a sheet is open, everything outside it is left out of what a screen reader can reach: its own line is used.
  const sheet = document.querySelector('dialog[open]');
  const el = (sheet && (sheet.querySelector(urgent ? '[data-shout]' : '[data-say]') || sheet.querySelector('[data-say]'))) || document.getElementById(urgent ? 'shout' : 'say');
  if (!el || !text) return;
  el.textContent = '';
  setTimeout(() => { el.textContent = text; }, 60);
}

// Chrome's permission for a site that Easel has nothing to read from is given back, unless the manifest grants that
// site to every install (then it cannot be given back). A failure changes nothing.
async function giveBack(origin) {
  const host = new URL(origin).host;
  const always = ((chrome.runtime.getManifest && chrome.runtime.getManifest().host_permissions) || []).some((pattern) => {
    const m = /^https:\/\/(\*\.)?([^/]+)\//.exec(pattern);
    return Boolean(m) && (host === m[2] || (Boolean(m[1]) && host.endsWith('.' + m[2])));
  });
  if (always) return;
  try {
    await chrome.permissions.remove({ origins: [origin + '/*'] });
  } catch {
    // Kept: Chrome still lists it under the extension's site access.
  }
}
