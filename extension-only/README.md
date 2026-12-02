# Easel (extension-only)

Easel as one Chrome extension with no local server, in progress. It is a separate
extension from **Easel Sync** in `../extension` and from the dashboard on localhost, and
is meant to be installed next to them, to compare the two.

- It has no `key` in its manifest, so Chrome gives it an id of its own. It cannot stand in
  for Easel Sync and cannot write to the current Easel's data.
- Nothing in this folder knows the address of the dashboard on localhost or the launcher.
- What it reads is kept in this browser, under this extension: the small things in
  `chrome.storage.local`, the last sync and the syllabi in IndexedDB. The `data/` folder
  of the current Easel is not read and not written.

## Load it next to the current one

1. Open `chrome://extensions` and turn on "Developer mode" (top right).
2. Click "Load unpacked" and choose this folder, `extension-only`. In the file picker,
   press ⌘⇧G to paste a path.
3. A second card appears, "Easel (extension-only)", beside "Easel Sync". Pin it if you
   like; its toolbar button opens its own dashboard.
4. On the first page, paste the link to your Canvas dashboard and press "Read my Canvas".
   Stay signed in to Canvas in the same Chrome.

Your current Easel keeps running as before: its toolbar button, its dashboard at
`http://localhost:4747`, its data. The two dashboards can be open in two tabs at once.
This one's tab is titled "Easel (extension-only)" and its address starts with
`chrome-extension://`.

To take it out again, click "Remove" on its card. Everything it kept goes with it.

## What works, and what does not yet

Works: the first-run page, reading Canvas when the dashboard is opened and on Refresh, the
To Do, Classes and Updates tabs, marking done by hand, hand-added items, the syllabus log
(PDF, `.docx`, web pages and text, re-checked daily), the assignment sheet with its
prompt, collected materials and ZIP package.

AI (summaries, the calculated grade, Ask Easel) is **off until you turn it on**, and runs
on the student's own account with either of two services, chosen at the top of "AI
settings": ChatGPT or Claude.

**ChatGPT** needs nothing installed. Press "Continue with ChatGPT": Chrome asks once
whether Easel may reach OpenAI, ChatGPT's own sign-in page opens in a new tab, and when
the student has signed in and allowed Easel to use their plan the page ends on "AI is on".
This is OpenAI's "Sign in with ChatGPT" for open-source apps
(developers.openai.com/siwc, "ChatGPT plan usage"), and all of it is in
`lib/chatgpt.js`: the sign-in, the token set (kept apart from Easel's other data, never
in an export, removed by "Sign out of ChatGPT" and by "Erase everything"), and the
requests to OpenAI's Responses API. Ask Easel on ChatGPT is `lib/chatgpt-chat.js`: the
model gets three tools that only look into Easel's export, held in memory. Which accounts
OpenAI lets use their plan this way is OpenAI's decision (and, on a school or work
account, the organization's); an account that may not gets a plain message saying so.

**Claude** runs on Claude Code on this computer, through the same helper the plan describes:

1. Open "AI settings" (the link is at the foot of the dashboard and in the Ask Easel box).
2. Press "Connect Claude". It copies one line and turns AI on.
3. Open Terminal, paste, press Return. The line installs Easel's helper into
   `~/.easel/helper`, a private copy of Node if the computer has none, and Claude Code if
   it is missing; then it opens Claude's own sign-in page if Claude Code is signed out.
   No administrator password, and no Easel folder or Node needed first.

The page watches by itself and ends on "AI is on". There is no question from Chrome and no
restart: Easel has the permission to talk to its helper from the start (it does nothing
until the helper is there). If Claude Code is signed out later, the page has a "Sign in
with Claude" button that opens the same sign-in.

The line is `helper/connect.sh`, and what it downloads is built by `node helper/build.js`
into `store/build/pages/`; both files there go on the project's web pages (the `gh-pages`
branch) next to the privacy policy. **Until they are published there, the line on the page
finds nothing to download.** Mac and Linux; on Windows the page still shows the developer
command, `node scripts/install-ai-helper.js --id <id>`, run in the Easel folder.

From then on the dashboard asks Claude Code, on your own Claude plan, for the same things
the current Easel asks it for. The switch on that page stops that at once. The page's
"Try it" button is one small real run.

On a computer where the helper and Claude Code are already there and signed in, there is
nothing to connect: "AI settings" shows one switch, AI on or off. It is off until the
student moves it; finding the helper does not turn AI on.

Not yet: reading a class's modules and files for Ask Easel (it answers from assignments,
grades, announcements and syllabi), and the log of what AI has used.

Old Word files (`.doc`) and `.rtf` syllabi are not read; the class card says so.

## Your data, and the store

"Your data" at the foot of the dashboard lists what Easel keeps in this browser, exports
it as a ZIP and erases it. "Privacy" is the privacy policy, the same page that is
published for the store listing.

`node store/package.js` (from the repository's folder) checks this folder and writes the
ZIP that is uploaded to the Chrome Web Store, under the listing's name instead of "Easel
(extension-only)". `../store/listing.md` goes through the developer dashboard field by
field.

## For whoever works on it

- `background.js` lists what the background script is made of (it is a module, for
  pdf.js); `worker.js` is what it does.
- `lib/` holds its own copies of the current Easel's rules, free of Node, plus the storage
  layer (`storage.js`, `state.js`), the syllabus reader and log, and `api.js`, which
  answers the dashboard page from storage under the names of the current server's routes.
- `pages/dashboard.html`, `dashboard.js` and `assignment-panel.js` are the current page
  and sheet with their requests pointed at `pages/bridge.js`.
- The tests are in `../test/extension-only-*.test.js` and run with `npm test`.
