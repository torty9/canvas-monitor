# Easel (extension-only)

Easel is this folder: one Chrome extension, with no server. Loaded from here it is called
"Easel (extension-only)," which tells it apart from the Easel installed from the Chrome Web
Store ([the listing](https://chromewebstore.google.com/detail/ifibpaanljflbcnfpdohkpmcmoaofpek)). The package for the store is built from this folder under the listing's name.

- It has no `key` in its manifest, so Chrome gives a copy loaded from here an id of its
  own. It cannot stand in for the Easel from the store and cannot write to its data.
- What it reads is kept in this browser, under this extension: the small things in
  `chrome.storage.local`, and the last read of Canvas and each class's syllabus in IndexedDB.

## Load it

1. Open `chrome://extensions` and turn on "Developer mode" (top right).
2. Click "Load unpacked" and choose this folder, `extension-only`. In the file picker on a
   Mac, press Command-Shift-G to enter a path.
3. A card named "Easel (extension-only)" appears, and its dashboard opens once
   automatically. Pin it if you like. Its toolbar button opens the dashboard again.
4. On the first page, paste the link to your Canvas. Stay signed in to Canvas in the same
   browser.

Its tab is titled "Easel" and its address starts with `chrome-extension://`.

To take it out again, click Remove on its card. Everything it kept goes with it, except what Easel's helper keeps in `.easel` in your home folder (see "Your data" in the [main README](../README.md#your-data)).

## What works, and what does not yet

Works: the first-run page, reading Canvas when the dashboard is opened and on Refresh, the
To Do, Classes, and Updates tabs, marking done by hand, hand-added items (one whose date
has passed moves to "Past" until it is marked done or removed), the syllabus log
(PDF, `.docx`, web pages, and text, re-checked daily), and the assignment sheet with its
prompt, collected materials, and ZIP package.

Each class's modules are read too: what is listed in them, the pages in them, every
announcement of the term, and the text of the documents they link to (PDF, `.docx`,
`.pptx`, web pages, and text; not recordings, not files larger than 25 MB, at most 200
files a class). `materials.js` reads them from Canvas, `lib/materials-store.js` keeps the outline
and each file's text in IndexedDB (the files themselves are let go), and they are
re-checked every half day. This is far more to read than the rest of Canvas, so the dashboard asks
for it a stretch at a time (`read-materials`, 40 seconds each) after each class's syllabus,
for as long as it is open. Nothing is read after it is closed. What was read is searched for
"Found elsewhere in Canvas" on the assignment sheet, with no AI, and is part of what Ask
Easel answers from.

AI (summaries, the calculated grade, Ask Easel) is **off until you turn it on**, and runs
on the student's own account with either of two services, chosen under AI in Settings
(`pages/settings.html#ai`): Claude or ChatGPT.

**ChatGPT** needs nothing installed. Click "Continue with ChatGPT." Chrome asks once
whether Easel may reach OpenAI, OpenAI's own sign-in page opens in a new tab, and after
the student has signed in and allowed Easel to use their plan, the AI switch is on. The
background script finishes the sign-in, so Settings can be closed meanwhile.
This is OpenAI's "Sign in with ChatGPT" for open-source apps
(developers.openai.com/siwc, "ChatGPT plan usage"), and all of it is in
`lib/chatgpt.js`: the sign-in, the token set (kept apart from Easel's other data, never
in an export, removed by "Sign out of ChatGPT" and by "Erase everything"), and the
requests to OpenAI's Responses API. Ask Easel on ChatGPT is `lib/chatgpt-chat.js`: the
model gets three tools that only look into Easel's export, held in memory. Which accounts
OpenAI lets use their plan this way is OpenAI's decision (and, on a school or work
account, the organization's); an account that may not gets a plain message saying so.

**Claude** runs on Claude Code on this computer, through Easel's helper:

1. Open Settings and go to AI.
2. Click "Set up Claude." It copies the setup command, Chrome asks once whether Easel may
   talk to a program on this computer, and the page shows the two steps. The page says
   "Waiting for Terminal…" and AI is not on yet.
3. Open Terminal, paste, and press Return. The setup command installs Easel's helper into
   `~/.easel/helper`, a private copy of Node if the computer has none, and Claude Code if
   it is missing. Then it opens the Claude sign-in page if Claude Code is signed out.
   It needs no administrator password, and no Easel folder or Node first.

The page keeps checking, and AI turns on when all of it is there: the helper, Claude
Code, and its sign-in. If Settings was closed meanwhile, AI stays off and the switch is
there to turn on. After 10 minutes it stops asking and says "Easel stopped
checking for now. Click “Check again” after the command finishes in Terminal." "Not now" calls the setup off. What Chrome asks
for is the optional `nativeMessaging` permission: Easel does not have it until the student
says yes here, and gives it back when they switch to ChatGPT or erase everything. If
Chrome hands the permission only to a background script started after the yes, the page
says that Easel has to start again once and offers "Restart Easel." If Claude Code is
signed out later, the page has a "Sign in with Claude" button that opens the same sign-in.

The setup command downloads `helper/connect.sh`, checks it against the checksum Easel
carries (`lib/helper-setup.js`), and runs it. What it downloads is built by
`node helper/build.js` into `store/build/pages/`; everything there goes on the project's web
pages (the `gh-pages` branch) next to the privacy policy. **Until the build is published
there, the setup command finds nothing to download**, and a change to the helper or to
`helper/connect.sh` reaches students only when it is built and published again and Easel
carries the new checksum (`store/listing.md`, "When the helper changes"). In Terminal it says
"Connected to Chrome." for each browser it set up; add `--verbose` before the id to see
where each browser's note was written. It ends with "Done. Go back to Easel." only when
Claude Code is signed in, and with "Almost done." otherwise.

The setup command is for Mac and Linux. On a Chromebook or on Windows the page says so in
one sentence and offers ChatGPT, which works there. **Claude on Windows**, for whoever has
this repository: with Node and Claude Code installed, run
`node scripts/install-ai-helper.js --id <id>` in the Easel folder (the id is on the
extension's card on `chrome://extensions`). The page has no button for the
`nativeMessaging` permission on Windows, so ask for it by hand once: in Settings, open the
console in the developer tools, run
`chrome.permissions.request({ permissions: ['nativeMessaging'] })`, choose Allow, and
reload the page.

From then on the dashboard asks Claude Code, on your own Claude plan, for summaries, how
each grade is built, and the answers in Ask Easel. The AI switch stops that at once.
"Test AI" is one small real run.

On a computer where the helper and Claude Code are already there and signed in, and Chrome
has been told yes before, there is nothing to set up: AI in Settings shows one switch, on
or off. It is off until the student turns it on. Finding the helper does not turn AI on.

Not yet: a page that lists a class's modules (they are read and searched, not shown as a
list), and the log of what AI has used.

Old Word files (`.doc`) and `.rtf` files are not read. The class card says so.

## Your data, and the store

Settings (`pages/settings.html`) is one page with four parts, each with an address of its
own: Canvas (`#canvas`: the Canvas link, and Change, which connects a different one
without erasing anything), AI (`#ai`), Your data (`#data`), and Help (`#help`: the tour,
the privacy policy, "Rate Easel," and "Copy link"). The old `pages/ai.html` and
`pages/data.html` only lead there.

"Your data" lists what Easel keeps in this browser, exports it as a ZIP, and erases it. That
includes what the dashboard page keeps for itself (the Ask Easel conversation, the grade
aimed for in each class, the tab it was left on, and whether the tour was seen). "Erase
everything" removes those too, so Easel really starts over. "Read the policy" opens the
privacy policy. Its words are the ones published for the store listing.

`node store/package.js` (from the repository's folder) checks this folder and writes the
ZIP that is uploaded to the Chrome Web Store, under the listing's name instead of "Easel
(extension-only)": in the manifest, and in the tab titles of the pages. It refuses a
package in which a page shows a developer's word ("extension-only", "localhost") to the
student. It also writes the privacy policy as it is published, standing alone.
`../store/listing.md` goes through the developer dashboard field by field.

## For whoever works on it

- `background.js` lists what the background script is made of (it is a module, for
  pdf.js); `worker.js` is what it does.
- `lib/` holds Easel's rules, free of Node, plus the storage layer (`storage.js`,
  `state.js`), the syllabus reader and log, and `api.js`, which answers the dashboard page
  from storage (the page asks by method and path, as it would ask a server). A page loads
  only the files its scripts use; `test/audit-speed-scripts.test.js` checks that.
  `canvas-reach.js` is what Settings needs of it: whether a link leads to a Canvas.
- `pages/dashboard.html`, `dashboard.js`, and `assignment-panel.js` are the dashboard and
  the assignment sheet. Their requests go through `pages/bridge.js`.
- `pages/ui.js` is what the dashboard, Settings, and the syllabus page share: making elements,
  saying something to a screen reader, and giving a site's permission back.
- `../host/` and `../lib/` are Easel's helper, which `../helper/build.js`
  packs for the setup command. `summaries.js` exists in both places: the one here runs in
  the browser, the one there in Node on the student's computer. `chat-context.js` here
  builds the export Ask Easel answers from; the one in `../lib/` only writes it to disk.
- `pages/settings.html` is drawn by `settings-page.js` (Canvas), `ai-page.js` (AI), and
  `data-page.js` (Your data). `pages/todo.css` is the stylesheet of every page but the
  dashboard, with the dashboard's colors and controls; `syllabus.html` shows one class's
  saved syllabus (`syllabus.html?id=<course id>`).
- The tests are in `../test/` and run with `npm test`.
