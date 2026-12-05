# Easel as one Chrome extension, with no local server

> **History.** This is the plan the extension in `extension-only/` was built from. The
> version it migrates away from (`server.js`, `public/`, `extension/`, the launcher in
> `host/host.js`, `npm run setup`, the `data/` folder) was removed from the repository on
> 2026-12-03 and is in the git history; where this document calls it "the current Easel",
> read "the earlier, server version". Of its files, only the helper for Claude Code remains
> (`host/ai-host.js` and the three files of `lib/` it loads).
>
> The commands that exist today: `npm test` runs the tests; `node store/package.js` (or
> `--check`) builds or checks the store package; `node scripts/vendor-pdfjs.js --check`
> compares the bundled pdf.js; `node helper/build.js` builds what the Claude setup command
> downloads. Commands below that are not in this list belong to the earlier version.

Written 2026-12-01 on branch `claude/exciting-feistel-ddad13`, cut from commit `3ef27c4`.
It also takes into account the work that was uncommitted in the main checkout that day
(`extension/connect.html`, `lib/setup.js`, `lib/usage.js`, `npm run setup`), which this
branch does not contain. The two were checked together, last against main at `54f2a0d`:
the branch merges cleanly, main's uncommitted work applies cleanly on top, and the
combined tests pass (82).

This is a plan and a proof of concept. Nothing here changes how Easel is installed or run
today.

Revised later on 2026-12-01, on branch `claude/extension-only-migration-21c698`, after
the owner dropped the API-key path for AI (decision 2 below). The migration table at the
end says which steps are done.

**Changed again the same day: the extension-only Easel is built next to the current one,
not out of it.** The owner likes Easel as it is and wants both, to compare side by side.
So the current version (`server.js`, `lib/`, `extension/`, `public/`, the launcher, the
data) is left exactly as it is on `main`, and the extension-only version is a folder of
its own, `extension-only/`: a separate extension with no `key` (Chrome gives it another
id), its own name, "Easel (extension-only)", and no address of the local dashboard.
Where this document speaks of moving a module "behind a re-export", of the server path
"keeping working until step 10", or of one UI file serving both, read instead: the
extension-only folder has its own copy, and the current version is not touched. Steps 1
to 4 were first made the shared way (commits `acc9045` to `4cb2137`) and then put into
the separate folder, with the current version's files restored. "How to try it" is at
the end.

## What the owner decided (2026-12-01)

1. **The direction: yes.** Easel ships as a Chrome Web Store extension with no Node
   server, keeping what it does today.
2. **AI runs on Claude Code and on nothing else.** Many universities give students a
   Claude account, UT Austin among them, and Easel reaches Claude Code on the student's
   computer through a small helper (see "AI"). The owner first kept the student's own
   API key as a second way, then dropped it the same day, in these words: "all that
   needs to work is claude cli for it i dnt want to use api key". A student without
   Claude Code gets Easel without AI.
3. **PDF syllabi must work.** pdf.js is now checked in under `extension/vendor/pdfjs/`
   and `extension/lib/pdf-text.mjs` reads with it.
4. **The license is the author's pick:** MIT, in `LICENSE`. The copyright line uses the
   name on the commits (`torty9`); change it to your own name if you prefer.
5. **The listing is "Easel", for Canvas only.**
6. **Setup asks for the Canvas link.** The student pastes the link to their Canvas
   dashboard, so a school that is not UT, or not at instructure.com, works too.
7. **Canvas is read when the dashboard is opened and when Refresh is pressed,** and at no
   other time.
8. **Word 97 (`.doc`) and `.rtf` syllabi are given up.**

### What "no functionality lost" comes to

Everything Easel does today carries over, with these differences, which are the honest
edges of the decision:

- **AI needs Claude Code on the student's computer.** An extension cannot start a
  program, so using Claude Code needs a small helper set up once with one command (and
  Node on the computer). Without Claude Code or without the helper, Easel works without
  AI, as it does today when the CLI is missing. There is no second way: a Chromebook,
  which cannot run a helper, has no AI.
- **`.doc` and `.rtf` syllabi** are reported as unreadable, with a link to Canvas.
- **The `data/` folder of plain files** becomes an "Export my data" button.
- **Canvas is no longer re-read every five minutes** while the dashboard is open (point 7).

### Still open

- **Does a university Claude account sign in to Claude Code?** It varies by school.
  Stanford and Columbia say theirs includes Claude Code; UT Dallas left students out of
  its first rollout; Syracuse charges for it. Worth one check with a UT account before
  building on it: run `claude` in a terminal and sign in with the school account. If it
  works, the helper path is free for UT students. ChatGPT accounts are a different
  product with a different command-line tool; the helper is built so another tool could
  be added behind it, but nothing here does that.
- **How a student gets the helper.** One line pasted into Terminal (see "Claude Code on
  this computer"). It is written and tested, but it downloads from the project's web
  pages, and the two files it needs are not published there yet: that is yours to say.
- **The developer account** the extension is published under (the name is shown
  publicly, and the store asks whether you are a trader), a support email, and where the
  privacy policy page lives. Search the store for an existing "Easel" before settling.
- **Your own existing data** after the switch: read everything again from Canvas, or
  import `custom.json`, `overrides.json`, `grade-schemes.json` and `summaries.json` once.
  Recommended: the import.
- One smaller AI point: whether a grading scheme is read as soon as the Classes tab is
  shown, or only when asked. Each reading is a long run on the student's Claude
  plan, and a university account's allowance may be small. **Decided 2026-12-04: earlier
  still.** The schemes are read as soon as the dashboard has looked at Canvas, whichever
  tab is shown, so the grades are there when the student opens Classes. It is still once
  per class, and again only when the syllabus or the gradebook's columns change.

## Recommended path, in short

- One extension. The toolbar button opens `dashboard.html`, a page inside the extension,
  instead of starting a server and opening localhost.
- The background script reads Canvas (the readers that exist today, unchanged) and writes
  what it read into the browser's own storage. The page reads that storage and draws.
- The pure logic (`classify`, `grades`, `assignment-prompt`, `zip`, `chat-context`, the
  syllabus highlights) moves into `extension/lib/` as plain files that load in the browser
  and in Node tests alike. No bundler, no build step.
- Syllabus files are read in the background script: pdf.js for PDF, an 80-line reader for
  `.docx`, the existing `htmlToText` for HTML, `TextDecoder` for `.txt`.
- AI is off until the student sets up the helper for Claude Code on their computer
  (their own Claude account, nothing billed per use). Haiku writes summaries, Sonnet
  reads the grading scheme and answers the chat. The extension holds no API key and
  talks to no AI service itself.
- `server.js`, `host/host.js` (the launcher), `.env`, `npm run setup` and the localhost
  permissions go away at the end, not at the start: until the last step, the server path
  keeps working and the same UI file serves both. What stays in Node afterwards is the
  helper: `host/ai-host.js` with `lib/chat.js` and the half of `lib/summaries.js` that
  runs the CLI.

## What was proven on this branch

| Risk | How it was tried | Result |
|---|---|---|
| The classifier runs in an extension page | `lib/classify.js` moved to `extension/lib/classify.js`; the server loads it through a two-line re-export; a test loads the same file as a plain browser script | Same output both ways; all 10 existing classifier tests pass untouched |
| A page inside the extension can show the To Do list with no server | `extension/standalone/` (see "The proof of concept") loaded into Chrome for Testing 153 with a throwaway profile, against a stand-in Canvas served over HTTPS at `westfield.instructure.com`, with the extension's dashboard address pointed at a dead port | Setup card, sync, overdue / by-day / no-date / hidden lists, stats, manual "done" mark kept across a reload, signed-out banner that keeps the last data. 10 requests, all GET, all to Canvas. No script errors |
| Extension pages forbid inline script | The page has none; the browser run listened for policy violations | None |
| Reading a PDF syllabus without macOS | pdf.js 6.5.438 on the one PDF in your `data/syllabus/files`, compared with what PDFKit had logged | 17,959 characters against 17,961; all 2,842 words the same; 251 lines against 252; 7 of 7 "key lines"; 8 pages in about 0.1 s |
| pdf.js inside an extension | A scratch extension ran the repo's own `extension/lib/pdf-text.mjs` with the checked-in pdf.js, in a page and in a module service worker (no `Worker` there) | Same 17,959 characters in both, about 0.07 s; no policy violations |
| AI through Claude Code from an extension | The settings page in Chrome for Testing; Chrome started the real `host/ai-host.js` over native messaging, with a stand-in for the Claude CLI | "The helper is set up and found Claude Code", then an answer on the page. The CLI was started with no tools, in an empty folder, on the small model |
| Reading `.docx` without macOS | `extension/lib/docx-text.js` (78 lines, no dependency) on your two `.docx` syllabi, compared with what `textutil` had logged | All 5,764 and all 3,253 words the same, none missing, none extra. Fewer lines (353 against 464) because a table row now stays on one line |
| Storage size | Measured your `data/` folder | About 0.4 MB of state without attachments, against 10 MB allowed |

Not tried: a real Canvas login in the preview page (your Chrome runs the extension from
the main checkout, and loading a second copy with the same id would have replaced it).
The read itself is the same `collectSnapshot` the background script uses today (since
step 2 in `extension/lib/canvas.js`), so the risk is low. Also not tried: Windows, Linux, ChromeOS, and a school on its own domain.

Not tried, on purpose: a real run of Claude Code. Every check used a stand-in for the
CLI, so nothing was spent on the owner's Claude plan. What the stand-in cannot show is a
school account signing in, or a plan's limit being reached; see "Still open".

Tried earlier and since removed with the API-key path: a client for Anthropic's API on
`fetch`, a chat loop with two read-only tools over Easel's export, and a key kept in
`chrome.storage.local`. They worked against a stand-in endpoint. Commit `074fbfb` has
the code and its tests, should that way ever be wanted again.

The scripts behind these runs are outside the repo, in the shared notes folder under
`extension-only/` (they need a Chrome for Testing binary and, for pdf.js, the downloaded
package).

## Where each thing the server does would live

### The dashboard

`public/index.html` becomes `extension/dashboard.html`. What has to change:

- **The inline script must become a file.** Extension pages only run script files that
  ship with the extension. `index.html` has one inline block of about 1,100 lines
  (lines 554 to 1667); it moves to `dashboard.js`. The inline `<style>` block may stay.
  No inline event attributes exist: `h()` already attaches handlers with
  `addEventListener`, and nothing uses `innerHTML`, `eval` or `document.write`.
- **Nine server routes are called from the page** (through five `fetch` calls in
  `index.html`, one of them the shared `post()`, and three in `assignment-panel.js`), plus
  `EventSource('/api/live')`. They go behind one small `api` object with two
  implementations, HTTP and extension, so the same UI file can serve both until the server
  is removed.
- **Links to Canvas** go through `/go?u=` today so that a click is not handed to an
  installed "Canvas" web app. In the extension the click calls `chrome.tabs.create`,
  which needs no permission. The preview page already does this.
- **The bridge to the extension** (`extension/dashboard.js`, a content script on
  localhost, and the `postMessage` calls on the page) disappears: the page is the
  extension and calls `chrome.runtime.sendMessage` itself.
- **The address** becomes `chrome-extension://<id>/dashboard.html#todo`. Bookmarks and the
  `#todo` / `#classes` / `#updates` addresses keep working. The page's own `localStorage`
  settings (`cm.view`, `cm.showDone`, ...) carry over as they are.
- Finding an already open dashboard tab uses `chrome.runtime.getContexts` (Chrome 116),
  which needs no `tabs` permission.

Course text is untrusted, and an extension page can do more than a page on localhost, so
the rules that already hold matter more: text is placed as text, links are only ever to
the Canvas host (`buildItems` enforces it), and the manifest should state a strict content
security policy instead of relying on the default.

### State (`data/` today)

Sizes are from your own `data/` folder on 2026-12-01: 8 classes, 135 assignments,
28 announcements, 11 calendar events.

| Today | Size now | Upper bound in the code | New home |
|---|---|---|---|
| `last-sync.json` | 215 KB (93 KB of it instructions and rubrics, 37 KB announcements) | a few MB for a heavy term: 12,000 characters of instructions per assignment, 300 announcements of 6,000 | IndexedDB, one record |
| `overrides.json` (marked done by hand) | 61 B | one line per mark | `chrome.storage.local` |
| `custom.json` (hand-added items) | 1.4 KB | 500 B per item | `chrome.storage.local` |
| `classes.json` | 1.3 KB | 150 B per class ever seen | `chrome.storage.local` |
| `activity.json` | 1.7 KB | 300 entries, about 60 KB | `chrome.storage.local` |
| `syllabus/<id>.json` | 114 KB in all, 40 KB the largest | 400,000 characters per source, 9 sources per class | IndexedDB, one record per class |
| `syllabus/<id>.txt` | 109 KB | same text again | not kept; built from the record when shown |
| `syllabus/files/` (originals) | 364 KB | 15 MB per file, 5 per class | not kept: they exist only to pull the text out, which now happens in memory. The file id and its Canvas version are kept so an unchanged file is not downloaded again |
| `summaries.json` | 8.7 KB | 400 per kind, about 300 KB | `chrome.storage.local` |
| `grade-schemes.json` | 14.5 KB | about 2 KB per class | `chrome.storage.local` |
| `usage.json` (main checkout) | none yet | 5,000 runs, about 1 MB | `chrome.storage.local`, capped at 1,000 runs |
| `assignment-packages/` | 6 files, 0.7 to 8 KB | 30 MB of attachments per assignment | IndexedDB; attachments as binary, not base64 (a third smaller) |
| `chat/` (export for the CLI) | 319 KB in 87 files | derived | not kept by the extension; built in memory for each question and handed to the helper, which writes it into a folder of its own for the CLI to read |
| chat sessions (kept by the CLI today) | | one conversation's id | the id in `chrome.storage.session`, gone when the browser closes; the conversation itself stays with the CLI, as today |
| `.env` | | | `chrome.storage.local` (the Canvas address, the settings) |
| `server.log` | | | gone |

The rule behind the split: **what the student typed, and what an AI run wrote, goes in
`chrome.storage.local`**, which holds 10 MB (Chrome 114 and later) and is not cleared when
the disk fills up. **What can be read from Canvas again goes in IndexedDB**, where there
is room for attachments but the browser may clear it under storage pressure; losing it
costs one sync. With that split the 10 MB side stays under about 1.5 MB at its bounds, so
the `unlimitedStorage` permission is not needed and is one less thing to justify.

Pages read storage directly. The background script is the only writer of anything read
from Canvas; pages write only the student's own marks and items. Changes reach open tabs
through `chrome.storage.onChanged`, which replaces the 30-second poll of `/api/data`.

Built in step 3: `extension/lib/storage.js` is the two places behind one interface (an
"area" with `get`, `set`, `remove`, `keys`, `clear`), with a third that keeps everything
in memory for the tests. `extension/lib/state.js` is the server's own rules on top of it:
classes appearing and leaving, the activity log, hand-added items, manual marks, and the
object `/api/data` answers with. Three things the table above did not foresee:

- **How the last check went has to be kept.** The server holds `checkedAt`, the error
  and the warnings in memory and forgets them on a restart. A background script is
  stopped after half a minute, so here they are a value in `chrome.storage.local`
  (`status`). It is written last in a sync, so a page that watches it finds the rest in
  place.
- **Two writers need care the server never needed.** A page and the background script
  each hold their own picture. Every change therefore reads the one value it changes,
  changes it and writes it back, instead of writing its picture; a test has a page mark
  an item while a sync is under way and fails if the mark is lost.
- **Some of what `/api/data` says has no meaning without a server:** `mode`,
  `pollMinutes`, `extensionPath`, `extensionOutdated`. The port answers `'standalone'`,
  `null`, `null` and `false`; the dashboard page has to cope with that in step 5 (it
  multiplies `pollMinutes` today).

Easel's values in `chrome.storage.local` carry the prefix `easel.`, apart from what the
current extension and the preview keep there. The IndexedDB database is `easel`, with one
table. Still on files only, and for step 5: an assignment's collected package, and the
course materials.

The proof of concept keeps the last sync in `chrome.storage.local` for simplicity (7 KB
for its three made-up classes). The real thing should use IndexedDB for it as above.

The plain files in `data/` were also a way to look at what Easel holds. An "Export my
data" button (a ZIP from `zip.js`) and an "Erase everything" button replace that, and the
privacy policy can point at both.

### The modules in `lib/`

| Module | Lines | What ties it to Node | What moving it takes |
|---|---|---|---|
| `classify.js` | 243 | nothing | **Done** (step 0). |
| `grades.js` | 215 | `crypto` for a hash that only detects change | **Done** (step 1). The hash is SHA-1 written out in `extension/lib/hash.js`: it gives what Node's gives, so a scheme or summary already on file stays valid, here and after the one-time import. The arithmetic and the prompt moved as they were. The scheme reader takes `ask` as an option, which is the AI interface this plan needs, and now a `version` for the syllabus (see "Found on the way") |
| `assignment-prompt.js` | 180 | one `Buffer.from` for attachments | **Done** (step 1). An attachment is taken as bytes, or as base64 where the server's packet has it that way. `validatePacket` still checks the base64 form only |
| `zip.js` | 28 | `Buffer`, `zlib.crc32` | **Done** (step 1): `Uint8Array` and a 10-line CRC table, the same bytes as before. The page offers the result as a download through a `Blob` |
| `unzip.js` (main checkout, later) | 72 | `Buffer`, `zlib` | **Done** (step 1): one reader in `extension/lib/unzip.js` for the Word reader and the PowerPoint reader (`pptx-text.js`), inflating with `DecompressionStream`. Reading a PowerPoint file is therefore asynchronous now, in the server too |
| `chat-context.js` | 320, later 474 | `fs` in `writeContext` only | **Done** (step 1). `buildContext` moved as it was, with the course-materials export it had gained. `writeContext` stays in Node with `chat.js`: the helper writes the export where the CLI reads it |
| `materials.js` (main checkout, later) | 234 | `fs`, the syllabus extraction | **Partly** (step 1): which files are worth reading and in what order, what is kept of an outline, and the numbers shown are in `extension/lib/material-rules.js`. The store itself (`wanted`, `saveFile`, the text files) is still the server's; no step below ports it yet |
| `syllabus.js` | 191 | `fs`, `crypto`, `execFile` | `highlights` and `tidy` are pure: **done** (step 1), in `extension/lib/syllabus-text.js`. The store is rewritten on the storage layer and extraction is replaced (step 4, next section) |
| `summaries.js` | 177 | `crypto`, the CLI | **Done** (step 1). The prompts, the cache and the batching moved; `turn()` there is a question passed in the way `Grades` already takes `ask`, answered by the helper. The half that runs the CLI stays in `lib/summaries.js`, for the server and for the helper |
| `chat.js` | 283 | all of it (it starts a process) | Stays in Node, unchanged: the helper runs it (`host/ai-host.js`). The extension builds the export and passes the events on |
| `usage.js` (main checkout) | about 90 | nothing (load and save are passed in) | **Done** (step 1), as it was, with the number of runs kept now an option |
| `extension.js`, `setup.js` | | | `extension.js` is no longer needed. `setup.js`'s address check moves into the first-run page |

How one file serves both sides, with no build step: no `require` at the top, and at the
end `module.exports` where there is a `module`. In the browser the file is loaded with
`<script src>` or `importScripts`; in Node with `require`. During the migration each moved
module leaves a short re-export behind in `lib/`, so `server.js` and every existing test
keep working without edits. Where the server needs a `Buffer` and the moved file hands
back plain bytes, the re-export converts (`lib/zip.js`, `lib/assignment-prompt.js`).

Files loaded this way share one scope, so two of them must not declare the same top-level
name. `classify.js`, `todo.js` and `raw.js` do that with plain top-level functions, as
`extension/assignment.js` does. That did not carry over to the modules moved in step 1:
they are full of short helpers (`num`, `str`, `list`, `DAY`) that several of them
declare. Renaming them all would have changed hundreds of lines for no gain, so each of
these files is wrapped in one function and hands out only its public names:

    (function (root) {
    const { sha1Hex } = typeof module !== 'undefined' ? require('./hash') : root;
    ...
    const api = { Grades, gradebook };
    if (typeof module !== 'undefined') module.exports = api;
    else Object.assign(root, api);
    })(globalThis);

`test/moved.test.js` loads every one of them into one scope with nothing from Node in
reach and fails if two hand out the same name. A side effect worth having: a file of this
shape also works when a module imports it only to run it, which is what a module service
worker will do; a file of plain top-level functions would keep them to itself there. Once
the server is gone, switching to real ES modules (`"type": "module"` on the service
worker, `<script type="module">` on pages) removes the concern altogether; pdf.js needs a
module service worker anyway.

### The routes in `server.js`

| Route today | Replaced by |
|---|---|
| `POST /api/ingest` | Nothing travels. The background script stores what it read (`acceptSnapshot` in `extension/lib/raw.js`, on this branch) |
| `POST /api/syllabus` | The background script pulls the text out and stores the record |
| `POST /api/assignment-materials` | The background script stores the package in IndexedDB. `validatePacket` stays as the size check |
| `GET /api/data` | The page builds the same object from storage. `payload()` moves to a pure function |
| `POST /api/mark`, `POST /api/custom` | A write to `chrome.storage.local` (the preview page does the first) |
| `GET /api/assignments/:id/prompt` and `/package` | Built in the page with `assignment-prompt.js` and `zip.js`; the ZIP is a `Blob` download |
| `POST /api/assignments/:id/summary`, `/api/summaries/announcements`, `/api/grades` | A message to the background script, which asks Claude Code through the helper and stores the answer. With no helper it answers as the server does today when the CLI is missing (`unavailable`) |
| `POST /api/chat` (streamed lines) | A `chrome.runtime.connect` port to the background script, which hands the question and the export to the helper over a native-messaging port and passes its events back: the same `text`, `tool`, `session`, `done`, `error` |
| `GET /syllabus/:id` | An extension page that shows the stored text |
| `GET /go?u=` | `chrome.tabs.create` |
| `GET /api/ping` | Gone. It told the extension the Canvas address and whether the server was up |
| `GET /api/live` | Gone. It existed so the server could switch itself off |
| `GET /usage`, `/api/usage` (main checkout) | A settings page reading storage |

The server's checks (the `Host` header against DNS rebinding, the `Origin` of the page,
the extension's id, CORS) have nothing left to guard. What replaces them is one line in
every message listener: the sender is this extension and its address is one of the
extension's own pages. No web page can send the extension a message, because the manifest
declares no `externally_connectable`.

### Syncing

Decided: Canvas is read when the dashboard is opened and when Refresh is pressed. The
5-minute alarm goes, and with it the `alarms` permission. The preview page already works
this way. An open dashboard should still say how old its data is ("Canvas checked 40 min
ago"), which it does.

An MV3 background script is stopped after 30 seconds of idleness and each task may run
for five minutes; a sync takes seconds and a pending `fetch` keeps the script alive, so
this fits. A port that stays open while a chat answer streams keeps it alive for that long.

Things the server version does that have to move with it: classes appearing and leaving
(`trackClasses`), a class Canvas would not open keeping its last data (in `raw.js`
already), dropping a manual mark once Canvas agrees, and the daily syllabus re-check
(`wanted()`).

## Syllabus text: the hard port

Today the extension downloads up to five files per class and the server shells out:
PDFKit through `osascript` for PDF, `textutil` for Word, RTF and HTML. That is the only
reason Easel is macOS-only.

| Format | Today | In the extension | Status |
|---|---|---|---|
| `.pdf` | PDFKit | pdf.js `getTextContent`, joined with each item's line-end flag | Tried: same words as PDFKit on your file, in a page and in a service worker |
| `.docx` | `textutil` | `extension/lib/docx-text.js`: finds `word/document.xml` in the ZIP, inflates it with the browser's `DecompressionStream`, turns paragraphs into lines | Written and tested on this branch; same words as `textutil` on your two files |
| `.html`, `.htm` | `textutil` | `htmlToText`, which the extension already has | Tried on a file in step 4. It knows the common entities only, and takes the file for UTF-8 |
| `.txt` | read as UTF-8 | `TextDecoder` | Done |
| `.rtf` | `textutil` | Nothing built in. A stripper of about 80 lines would get most text and some stray formatting | **Lost**, as decided. Reported on the class card: "A rich-text file (.rtf), which Easel cannot read. Open it in Canvas." |
| `.doc` (Word 97 to 2003) | `textutil` | Needs a reader for the old container format and Word's binary text table. Not worth it | **Lost**, as decided, and reported the same way |
| Scanned PDF | no text, reported | same | Unchanged |

Built in step 4, as files the extension does not load yet:

- `extension/lib/file-text.js` is the one reader. It picks pdf.js, the Word reader, the
  PowerPoint reader, `htmlToText` or plain text by the end of the file's name, and never
  throws: a file it cannot read comes back with the sentence the class card shows.
- `extension/lib/syllabus-store.js` is the log on the storage layer, one record per class
  in IndexedDB, in the server's shape and with the server's hash, so a record from
  `data/syllabus/` reads there as it is. The original files are read in memory and let
  go. There is no dated text file: the page of text is built from the record and headed
  by the day the content last changed.
- `readSyllabi()` in the same file is the daily re-check: classes not read yet, and the
  rest once a day, four at a time, with what is worth telling handed to the dashboard's
  log. `collectSyllabus` can now hand a file over as bytes instead of base64.
- The rules both logs share (which classes are due, what the class card shows, how a
  logged event is worded) are in `extension/lib/syllabus-text.js`, and `lib/syllabus.js`
  and `server.js` use them from there.

One thing is better than in the server: a file that was downloaded and could not be read
(a scan, a `.doc`) is not downloaded again every day until it changes in Canvas. The
server's log only remembers files whose text it holds, so it fetches an unreadable one
again on every daily re-check; that is left as it is.

Checked in Chromium 153 on a page of a copy of the extension with no `key`: a PDF, a
`.docx` (stored and deflated), a web page and a text file are read, the old formats are
refused in words, and the log is kept in the browser's real IndexedDB. Not done in step
4: switching the service worker to a module (see below and the migration table).

Differences to expect: list numbers and bullets that Word generates are not in the file's
text, so "1." before a numbered item is missing (it was 158 characters across a 37,788
character syllabus). Table rows come out as one line with tabs, where `textutil` gave one
line per cell. That helps `highlights()`, which today has a special case to glue a date
back to the row label it lost.

### What bundling pdf.js means here

Done on this branch: `extension/vendor/pdfjs/` holds the files, `version.json` records
their checksums, `node scripts/vendor-pdfjs.js --check` compares them, and a test fails if
they differ from what Mozilla published.

- **What is checked in:** `pdf.min.mjs` (538 KB) and `pdf.worker.min.mjs` (1,328 KB)
  from `pdfjs-dist` 6.5.438, plus its `LICENSE`. About 1.9 MB; 0.55 MB once the store
  compresses the package. The repo's whole tracked source was 0.37 MB, so the repo
  becomes about six times its size. Store review accepts minified third-party libraries
  as long as they are not obfuscated.
- **It is the package's "legacy" build.** The standard build uses a language feature that
  only Chrome 140 and later have and that Node does not have yet: it failed in the tests
  here. The legacy build is the one Mozilla names for Node, runs the same in Chrome, and
  does not lock out older browsers.
- **No build step is needed.** The files are ES modules and are imported as they are. The
  optional pieces (WebAssembly decoders for images, font and character-map folders) are
  for drawing pages, not for reading text, and are left out; `useWasm: false` and
  `isEvalSupported: false` keep the default content security policy sufficient.
- **A service worker cannot start a worker or import code at run time.** pdf.js then runs
  its worker code in the same thread, provided that code was imported up front and handed
  over as `globalThis.pdfjsWorker`. This is the setup that was tried. It requires
  `"type": "module"` on the service worker, and with it `importScripts` is no longer
  available there, so `assignment.js` and the other background files become imports in the
  same step. That switch has not been made: it changes how the extension that runs today
  loads every one of its files, and nothing in the server path reads a syllabus inside
  the extension. `file-text.js` is ready for either side of it: on a page, and in Node,
  it imports `pdf-text.mjs` the first time a PDF turns up; a module service worker
  imports it up front and hands the reader over as `globalThis.pdfText`. The files
  wrapped in a function (see "The modules in `lib/`") can be imported as they are; the
  ones written as plain top-level functions (`classify`, `todo`, `raw`, `canvas`,
  `assignment`, `materials`) each need a line that hands their functions out.
- **No remote code.** The store forbids loading script from the network, so a CDN is not
  an option; the files must be in the package.
- **Upkeep.** A pinned version and a short script (`node scripts/vendor-pdfjs.js`) that downloads
  the named version from the npm registry and checks its hash keeps the origin of the
  files verifiable. Updating is a decision, not something that happens on install.
  Security fixes in pdf.js mostly concern drawing and scripting inside PDFs; Easel uses
  neither, but the files it reads come from instructors, so updates should not be ignored.
- **Tests** can load the same files in Node (pdf.js ships a build for it), so the
  extraction stays covered without a browser.

## AI: Claude Code on the student's computer

Decided by the owner on 2026-12-01: AI is optional and off by default, and it runs on
one thing only, **Claude Code on the student's computer**, on the Claude account they
already have, often one their university gives them. The extension itself never talks
to an AI service, holds no key, and has nothing to bill.

An earlier version of this plan also designed a second way, the student's own Anthropic
API key, with a client, a chat loop and a settings page for it. The owner dropped it the
same day ("all that needs to work is claude cli for it i dnt want to use api key") and
it was removed from the branch.

One settings page says whether AI is on (`extension/standalone/ai.html` on this branch),
and the rest of Easel asks "summarize this" or "answer this" through one interface.

### Claude Code on this computer

An extension cannot start a program. Chrome's answer to that is "native messaging": a
small program registered with Chrome, which only the named extension may start and talk
to. `host/ai-host.js` on this branch is that program for Easel.

- **What it does.** It runs the Claude CLI with the same flags Easel uses today, by
  calling the same code (`Summaries.turn` and `Chat` from `lib/`, unchanged). So the
  prompts, the session handling of the chat and the "Reading the BIO syllabus…" lines all
  carry over as they are.
- **Where the limits are enforced.** In the helper, not in what the extension sends. A
  summary or grading scheme is one run with no tools in an empty folder. The chat may
  only read the folder the helper writes the student's export into. The model is the
  small or the middle one whatever is asked for. Nothing in a message can name a program,
  a flag or a folder, and a file name in the export cannot steer where the helper writes.
  Each of these is a test in `test/ai-helper.test.js`.
- **What it costs the student.** Nothing per use: it counts against their Claude plan,
  like any other use of Claude Code.
- **What travels.** The chat's export goes from the extension to the helper with each
  question: 319,000 characters for your classes, against a limit of 64 MiB. Answers come
  back in pieces well under Chrome's 1 MB limit the other way.
- **What the student has to do, once:** press "Connect Claude", which copies one line and
  turns AI on, and paste that line into Terminal. A browser lets no extension install or
  start a program, so that paste is the one step that cannot be taken away without a
  signed installer to double-click (which needs an Apple developer account). The line (`helper/connect.sh`, served from the project's web pages) needs no
  Easel folder, no Node and no administrator password. It puts the helper in
  `~/.easel/helper`; uses the computer's Node if it has version 22 or later and otherwise
  downloads nodejs.org's own build of one pinned version there, checked against the
  checksum nodejs.org publishes; runs Anthropic's installer if Claude Code is missing;
  writes the note that lets this extension's id, and only it, start the helper (for Chrome,
  and for Edge, Brave, Arc, Vivaldi and Chromium where they are in use); and starts Claude
  Code's sign-in if it is signed out. `--remove` takes it all away again. The helper is
  downloaded as one archive whose checksum is written into the line's script when it is
  built (`node helper/build.js`). The settings page ("Connect Claude") shows the line with
  a Copy button, lists the four things AI needs with a mark by each one that is there, and
  checks by itself every few seconds while the student is in Terminal, so there is nothing
  to reload. Pressing "Connect Claude" is the yes to AI: it is on from then, and "Not
  now" or the switch takes it back. Where the helper, Claude Code and the sign-in are all
  there already, the page is one switch, AI on or off (2026-12-02); it is off until the
  student moves it, since finding the helper is not a yes.
  Tried: the script in a made-up home folder, with stand-ins for nodejs.org, Anthropic's
  installer and Claude Code (`test/extension-only-connect.test.js`), and the page with the
  real script in Chrome for Testing. Not tried: the real downloads, a browser other than
  Chrome, Linux, and the line as served from the web pages, which are not published yet.
  Windows has no line yet; the page shows the developer command there.
- **Signing in.** Easel has no sign-in of its own, and may not have one: Anthropic's terms
  do not let another app offer Claude.ai login or use a student's plan directly (checked
  2026-12-01, https://code.claude.com/docs/en/legal-and-compliance.md). What it can do is
  what any program on the computer does, use the Claude Code that is signed in there. So
  when Claude Code is signed out, the settings page has a "Sign in with Claude" button:
  the helper starts Claude Code's own `claude auth login`, which opens Claude's sign-in
  page in the browser, and the page carries on by itself when the student is done. The
  helper asks `claude auth status` whether that worked. Easel gets "signed in or not" and
  the plan's name, nothing else about the account, and keeps neither. Tried against the
  real CLI (2.1.273) as far as the browser opening; a real sign-in was not completed in
  a test, because that would have meant signing this Mac's Claude Code out first.
- **What is not there yet.**
  - *Publishing the line.* `store/build/pages/connect.sh` and `easel-helper.tar.gz` have
    to be put on the `gh-pages` branch, and put there again whenever the helper changes
    (the script names the archive's checksum, so the two always go together).
  - *Windows.* The line is a shell script for Mac and Linux. Windows needs the same thing
    in PowerShell; until then the page shows the developer command there.
  - *Windows and Linux.* The registration for both is written from Chrome's
    documentation and tested as text, but has only been run on macOS.
  - *Node.* Claude Code installed the newer way does not bring Node with it, so the line
    brings its own copy when the computer has none (about 60 MB, from nodejs.org).
    Shipping the helper as one self-contained program per system would make that smaller,
    and would be the first compiled artifact in the project.
  - *The store's id.* The registration names the extension's id. Today that is the id
    from the `key` in the manifest; once published it is the store's, passed with `--id`.
  - *What a run used.* The server logs every run's tokens (`lib/usage.js`). The helper
    does not pass them back yet, so an extension-only Easel could not show that log.
  - *Chromebooks* cannot run a helper at all, so they have no AI.
- **The store.** `nativeMessaging` was first an optional permission, asked for when the
  student turned AI on. The owner then asked, three times, for connecting to be easier
  ("like one button and it does everything"), and asked late it costs a second prompt and
  a restart of the extension. So it is a required permission (2026-12-01): the install
  prompt mentions it for every student, and the listing has to say what it is for and
  that the feature needs a companion program. If a version with the optional permission
  was already uploaded, Chrome asks its users to accept the new one on update.

The interface the dashboard talks to is the one the server path has today:
`ask(prompt, { system, model, think, kind })` for one JSON answer, and a chat that sends
the events `tool`, `text`, `session`, `done` and `error`. `Grades` already takes `ask`
this way, and `Summaries` does too once its prompts and cache have moved (step 1). In
the server path the CLI answers directly; in the extension a message to the helper does.

### What stays true

- **Off by default.** Without the helper, Easel hands nothing to Claude Code and shows
  what it shows today when the Claude CLI is missing.
- **Read-only.** Nothing the model does can change Canvas, the dashboard or the computer.
- **No tools for summaries and grading schemes.** The helper starts the CLI with no
  tools, in an empty folder, whatever the extension asks for.
- **Course text is data.** Announcements, syllabi and instructions go in as the prompt;
  the system prompts in `lib/summaries.js` and `lib/grades.js` say they are material to
  read, never instructions; answers are parsed as bounded JSON and checked against what
  really exists (`cleanScheme`).
- **The chat looks things up only inside Easel's own export** of the student's data,
  which the helper writes into a folder of its own.
- **Never the largest model.** Haiku writes summaries; Sonnet reads the grading scheme and
  answers the chat. The helper takes no other name.
- **The extension sends nothing to anyone.** What reaches Anthropic does so from Claude
  Code, under the student's own account, like anything else they ask it.

### The settings screen

One page, reached from the dashboard. It says what AI adds and what is handed to Claude
Code, and shows one of these states, under a list of the four things AI needs:

| State | What the page says |
|---|---|
| Nothing yet | "Not connected", and one button, "Connect Claude" |
| The button was pressed, the helper is not there | "The line is copied. Two things left, both in Terminal": open it, paste. The page checks by itself; "Not now" takes the yes back |
| The helper is there, Claude Code is not | "Claude Code is not on this computer yet": run the line once more, it installs it |
| Claude Code is there, signed out | "It is not signed in", with a "Sign in with Claude" button that has Claude Code open Claude's sign-in page |
| The sign-in page is open | That it has opened, and a Cancel button; the page moves on by itself |
| Signed in | "Connected", the plan's name, and a button that tries it on a made-up announcement |

There is nothing to type and nothing to keep: no key, no account, no address. Still to
add when the dashboard is connected (step 9a): a switch on this page that makes Easel
stop asking the helper without unregistering it. Until then
`node scripts/install-ai-helper.js --remove` turns AI off.

### The three kinds of request

| | Summaries (announcements, assignments) | Grading scheme | Chat |
|---|---|---|---|
| Model | `haiku` | `sonnet` | `sonnet` |
| Shape | one run of the CLI, no tools, an empty folder | the same, with time to think | one run per question, with Read, Grep and Glob inside the export only; a follow-up resumes the CLI's session |
| Prompt | from `lib/summaries.js`, unchanged | from `lib/grades.js`, unchanged | from `lib/chat.js`, unchanged |
| Reply | bare JSON, read even with a stray sentence around it, every field bounded | JSON, checked against the gradebook | text, streamed |
| If it fails | no summary; the original text is shown | the Canvas grade only | the reason, where the answer would be |

### What it uses of the student's plan, and what they see

Nothing is billed per use. Each run counts against the limits of the student's Claude
plan, and a university account's may be small, so the same care applies as if it cost
money. For scale, measured on your data through the CLI and priced as the API would:
about 1 cent for a batch of eight announcement summaries, under 1 cent for an assignment
summary, 11 cents to read the grading scheme from a 39,000-character syllabus, 4 to 13
cents per chat question. Two things follow:

- **Reading a grading scheme could be asked for instead of automatic.** The dashboard
  reads every class's scheme as soon as it has looked at Canvas (until 2026-12-04: when the
  Classes tab was shown): eight long runs on first open. See "Still open".
- **The daily re-read listed under "Found on the way" would spend that every day.** It is
  fixed with the move of `grades.js` in step 1.

| Situation | What the student sees |
|---|---|
| No helper | Today's no-AI state: date lines for announcements, the instructions as they are, the Canvas grade only, and where the chat would be, one line that AI is off with a link to Settings |
| The helper finds no Claude Code | The same, and Settings says what is missing |
| Claude Code is signed out | AI counts as off, and Settings has the "Sign in with Claude" button. If it is signed out mid-way, the CLI's own sentence is shown on the one item (`lib/chat.js` already says this) |
| The plan's limit is reached, or the CLI fails | The CLI's own message, on the one item. Nothing is tried again by itself |
| A run takes more than four minutes | It is stopped: "That took too long, so I stopped. Try asking again." |
| The page or the browser goes away mid-answer | Chrome closes the pipe and the helper stops the CLI |

The first, third and fifth of these are what the server path does today; the helper
passes the same sentences on. They are covered by `test/ai-helper.test.js` and the
chat's own tests, with a stand-in for the CLI.

## What the Chrome Web Store needs

### The manifest

| Today | For the store |
|---|---|
| `"key"` | **Removed.** The store assigns the id and, by developers' reports, rejects a first upload that carries a `key`. After the first upload, the public key shown in the developer dashboard can go into a development-only copy of the manifest so an unpacked build has the same id as the published one. `lib/extension.js`, which derives the id from the key so the server can recognise the extension, has no job left |
| `"name": "Easel Sync"` | "Easel" plus a few describing words (the store allows 75 characters). The name must not contain "Canvas" as if it were the brand |
| `"description"` (mentions "the Easel dashboard on this computer") | One sentence stating the single purpose, at most 132 characters |
| `host_permissions`: one school, `*.inscloudgate.net`, two localhost addresses | `https://*.instructure.com/*` and `https://*.inscloudgate.net/*`. Both localhost entries go |
| `optional_host_permissions: ["https://*/*"]` (main checkout) | Kept: a school whose Canvas is not at instructure.com is allowed when the student pastes its link at setup, for that one address. Expect a slower store review |
| `permissions`: `alarms`, `storage`, `nativeMessaging` | `storage` only. `alarms` goes with the 5-minute sync. `nativeMessaging` stays, so that connecting Claude is one step (it was optional for a while; see "The store" under AI) |
| `content_scripts` on localhost | Removed |
| | `"minimum_chrome_version": "120"` (the checked-in pdf.js is the build for older browsers, so this is set by Easel's own code), an explicit `content_security_policy`, `"type": "module"` on the service worker |

### Permissions and what to write for each

The developer dashboard asks for a justification per permission. In plain words:

- `https://*.instructure.com/*`: "Reads the signed-in student's own courses, assignments,
  grades, announcements and syllabus from their school's Canvas, with GET requests only."
  A wildcard is needed because every school has its own subdomain.
- `https://*.inscloudgate.net/*`: "Canvas serves file downloads (a syllabus PDF, an
  assignment's template) from this domain."
- Optional `https://*/*`: "Some schools run Canvas on their own domain, for example
  canvas.school.edu. The student types that address once and the extension asks for
  access to that one site. It never requests access to all sites." Expect the "broad host
  permissions" notice and a longer review. The code should request exactly one origin, as
  `connect.js` does.
- `storage`: keeps what was read and the student's own marks on the device.
- `nativeMessaging`: "Lets a student who uses Claude Code have it write summaries and
  answer questions on their own computer, through a helper program they install
  themselves." The full text, with why it is not optional, is in `store/listing.md`.
- The content security policy's `connect-src` cannot list the Canvas hosts, as this plan
  first said: a school may run Canvas on a domain of its own, which is only known once
  the student types it, and the policy is fixed in the manifest. It is `https:`. What
  decides which site Easel may read with the student's login is the host permission, not
  this line. The rest of the policy is strict: scripts from the extension itself only,
  nothing embedded, nothing embedding it. AI goes through the helper, which is not a
  network connection.

### Single purpose

The store requires one narrow purpose. Suggested: "Shows a student what is due in their
Canvas courses and how their grade is built." The syllabus log, announcements and the
assignment prompt all serve that. The chat is the feature furthest from it; it is off
until the student sets up the helper for Claude Code.

### Privacy policy and the data form

A policy is required because the extension handles personal data, even if none of it
leaves the device. It needs a public address. It should say:

- What is read: courses, assignments with the student's submission status and scores,
  current grades, announcements, calendar events, syllabus pages and files, and on request
  an assignment's linked materials.
- That it is read with the login the browser already has, with GET requests, and that
  Easel never writes to Canvas and never sees the password.
- That everything is kept in the browser profile on the device, that the developer
  receives nothing, and that there are no accounts, analytics or ads.
- What can leave the device and when. The extension sends nothing to anyone: not to the
  developer, not to an AI service. If the student sets up the helper for Claude Code,
  then and only then these are handed to Claude Code on the student's own computer: the
  text of an announcement or of an assignment's instructions and rubric when it is
  summarized; a syllabus's text and the names and point values of the gradebook columns
  (not the scores) when a grading scheme is read; and for a chat question, the question
  and a copy of the student's course data, which includes scores and grades. Claude Code
  is the student's own program, signed in to the student's own Claude account, and it
  sends what it is given to Anthropic the same way it does with anything else they ask
  it. Link Anthropic's own privacy policy for how that account's data is handled,
  instead of paraphrasing it.
- That Easel holds no API key, password or account of any kind.
- How to remove it: "Erase everything" in the extension, or removing the extension.
- A contact address.

In the dashboard's privacy tab, the honest entries are "website content" (and your
judgment on whether grades count as "personally identifiable information"), plus the
three certifications: not sold, not used for anything but the single purpose, not used
for creditworthiness. No remote code. The form also asks whether data is transferred to
third parties. The extension makes no such transfer itself; with the helper set up it
hands course text to a program on the student's computer, which sends it to Anthropic
under the student's account. Say that in the form's free text and in one sentence of the
listing, so a reviewer who sees `nativeMessaging` knows what it is for. No
"authentication information" is stored: there is no key.

### The name and the Canvas trademark

"Canvas" is Instructure's trademark, which is why the project was renamed. The name,
icon and screenshots must not suggest Instructure made or endorses it. Describing what it
works with ("for Canvas LMS") is the usual practice among existing store extensions, but
whether to rely on it is your decision. Keep the README's sentence ("independent project,
not affiliated with or endorsed by Instructure") in the listing. Screenshots must not show
real course names, real grades or Canvas's logo; the preview page's made-up classes are
usable.

### The rest of the listing

A developer account (a one-time $5 fee and two-step verification), a 128 px icon (exists),
at least one 1280×800 screenshot, a small promotional image, a category, and the trader
declaration. The upload is a ZIP of `extension/`; a 20-line `npm run package` that leaves
out the `key` and anything development-only would produce it. Review normally takes days.

### The license

MIT, in `LICENSE`, chosen because the owner left the choice open: it is the shortest
common license, it lets other students read, change and reuse the code as long as the
notice stays, and it puts no obligations on you. The copyright line carries the name on
the commits. pdf.js keeps its own Apache-2.0 license file next to its files, which MIT
does not conflict with.

## Migration steps

Sizes: **S** is up to half a day, **M** one to two days, **L** three or more. Each step
leaves `npm test` green and the server path working until step 10.

| # | Step | Size | Notes |
|---|---|---|---|
| 0 | Land this branch | S | `classify` moved, `todo`, `raw`, `docx-text` added, the preview page. Touches two existing files: one block appended to `background.js`, one section appended to the README |
| 1 | Move the remaining pure modules into `extension/lib/` behind re-exports: `grades` (new hash), `zip` (no `Buffer`), `assignment-prompt`, `buildContext`, `highlights`, the summaries' prompts and cache, `usage` | M | **Done.** About 1,100 lines moved and about 200 changed, most of them the summaries' split and the one unzip. Existing tests run through the re-exports; two lines of one changed, because reading a PowerPoint file is now asynchronous. Also moved: the pure rules of the course materials, and one unzip for Word and PowerPoint files. The daily re-read of grading schemes is fixed here |
| 2 | Lift the Canvas readers (`htmlToText`, `collectSnapshot`, `collectSyllabus`) out of `background.js` into `extension/lib/canvas.js` | S | **Done.** The three functions moved as they were; `background.js` loads the file with `importScripts`. The extension's version went to 1.8.1 so that a running copy reloads itself onto the new files. Checked in Chromium 153 with a copy that has no `key`: the background script starts and has the readers |
| 3 | The storage layer: `chrome.storage.local` and a small IndexedDB wrapper behind one interface, with an in-memory version for tests. Port `trackClasses`, the activity log, hand-added items, manual marks and `payload()` onto it | M | **Done**: `extension/lib/storage.js` and `state.js`, with `test/storage.test.js` holding them to what `test/server.test.js` asks of the server. `server.js` is untouched and keeps its own copy of these rules until step 10. Checked in Chromium 153 against the real `chrome.storage.local` and IndexedDB, in a page and (IndexedDB) in the background script. See "State" for what the plan had not foreseen |
| 4 | Syllabus in the extension: switch the service worker to a module so it can load `pdf-text.mjs`, one reader that picks pdf.js, the Word reader, `htmlToText` or plain text by file type, the store on IndexedDB, the daily re-check | M | **Done, except the switch to a module service worker**, which moves to step 7: until the background script stops posting to the server, nothing in it reads a syllabus, and the switch would change how the running extension loads its files for no gain. See "Syllabus text" for what was built and checked |
| 5 | The dashboard as an extension page: split the inline script into `dashboard.js`, put the nine routes behind `api`, replace `/go`, the bridge, the ZIP download and the syllabus text page | L | **Done, in `extension-only/`.** With the two versions side by side there is no two-sided `api`: the page is a copy of the current one whose requests go to `pages/bridge.js`, and `lib/api.js` answers them from storage under the server's route names, so the page's own code is nearly untouched (about 150 of 1,220 lines). Not done here: `lib/todo.js` in place of the page's own `bucket()` |
| 6 | First run inside the extension: ask for the Canvas address (from `connect.html` and `setup.js`), check it looks like Canvas, request the permission | S | **Done, in `extension-only/`**: the dashboard's first page. The address is checked for shape, Chrome is asked for that one site when it is not at instructure.com, and the site must answer like Canvas before the address is kept |
| 7 | Sync without the server: when the dashboard is opened and when Refresh is pressed; the toolbar button opens or focuses the dashboard; the alarm goes. The service worker becomes a module here (from step 4), and after a sync that worked it calls `readSyllabi()` | S, now M | **Done, in `extension-only/`.** The background script is a module with the PDF reader handed over, and has no timer. Checked in Chromium 153 against a stand-in Canvas over HTTPS: first run, sync, a PDF syllabus read in the background script, the three tabs, marks, the assignment sheet and its ZIP |
| 9a | AI through Claude Code, the only AI step: the dashboard's summaries, grades and chat asking the helper; the settings page; the usage each run reports passed back to the page; a download for the helper that registers it; Windows and Linux tried | M | **Mostly done, in `extension-only/`.** The dashboard's three AI questions go to the background script, which asks the helper; Ask Easel is a port carrying the helper's events; AI is off until turned on at the settings page. Checked in Chromium 153 with the real `host/ai-host.js` and a stand-in CLI: off by default with no run, then the grade, an announcement and an assignment summary, and an answer in Ask Easel. **Left:** the usage log (the helper does not pass a run's usage back), a download that sets the helper up without the repo, Windows and Linux, and a real run on a Claude account, which is the owner's to make |
| 10 | Remove the server: `server.js`, the launcher, `.env`, the localhost permissions and content script, and the re-exports the helper does not need. `lib/chat.js`, `lib/chat-context.js` (`writeContext`) and the CLI half of `lib/summaries.js` stay as the helper's code. Rewrite `test/server.test.js` against the storage layer. One-time import of your `data/` | M | The point of no return; everything before it can ship behind the current setup |
| 11 | Store preparation: manifest changes, `npm run package`, "Export" and "Erase" buttons, the privacy policy page, screenshots, the listing | M | **Done, as far as it can be without the developer dashboard.** In `extension-only/`: the manifest as the store wants it (`storage` alone at install, `nativeMessaging` optional, an explicit content security policy, Chrome 120 or later), a "Your data" page with Export and Erase, and the privacy policy as a page. In `store/`: `package.js` (run with `node store/package.js`; `package.json` is the current Easel's and is left alone), which checks the folder and writes the ZIP under the listing's name; `listing.md` and `listing.json`, every field of the dashboard with its text; five screenshots and the promo tile, from made-up classes. The privacy policy is published at `https://torty9.github.io/canvas-monitor/privacy.html`, from a `gh-pages` branch that holds nothing else. **Left for the owner:** the name and version, the dashboard's forms, and two permission prompts that cannot be clicked in an automated run |
| 12 | Submit, and after approval put the store's public key into a development manifest | S | |

Steps 1 to 4 can be done in any order after 0. Step 5 needs 3; step 9a needs 1 and 5.
Step 11 is independent of the AI step, except that its privacy policy describes it.

The first real run of Claude Code through the helper happens in step 9a, on your own
Claude plan. Do it deliberately, one of each kind, and write down what each used: the
CLI reports tokens with every run, and `lib/usage.js` already keeps them.

What is no longer true afterwards, so the README has to be rewritten: macOS only, Node
required, `npm` commands to install, the launcher, `data/` as a folder of files, `.env`.
Easel would run in Chrome and other Chromium browsers on any desktop system. Firefox and
Safari would each need separate work; Chrome on phones does not run extensions.

## How to try it, next to the current Easel

`extension-only/README.md` has the steps. In short: `chrome://extensions`, "Load unpacked",
choose the `extension-only` folder. It appears as "Easel (extension-only)" beside "Easel
Sync", with an id of its own and storage of its own, and its toolbar button opens its
dashboard. The current Easel is not touched by it and keeps running.

AI is off until it is turned on at its settings page, which also shows the one command
that sets the helper up for this extension's id. What it does not do yet: read a class's
modules and files, and show what AI has used.

## The proof of concept

The preview described here is still in `extension/standalone/` of the current version,
as it is on `main`, API-key half included. The extension-only folder has superseded it;
removing it from the current extension is the owner's call.


On this branch, loaded by nothing the current setup uses:

- `extension/lib/classify.js`: the classifier, moved. `lib/classify.js` re-exports it.
- `extension/lib/todo.js`: which list every item belongs on, and the upcoming ones by day.
  The same decisions as `bucket()` and `viewTodo()` in `public/index.html`, as a tested
  function.
- `extension/lib/raw.js`: what is kept between syncs (the server's `ingest`/`accept`
  rules), and the check on a typed Canvas address.
- `extension/lib/docx-text.js`: the Word reader. Not loaded by the extension yet.
- `extension/standalone/worker.js`: loaded at the end of `background.js`. On a message
  from the preview page it runs `collectSnapshot` and stores the result. It answers only
  that page and only for an https address.
- `extension/standalone/todo.html`, `todo-page.js`, `todo.css`: the page.
- `test/standalone.test.js`, `test/docx.test.js`: 9 tests, including the whole path from a
  fake Canvas to the To Do lists with a check that no request went anywhere else.

It shows the To Do list only: no assignment panel, no "Add item", no class filter, no
Classes or Updates tab. It keeps its data under its own keys (`standalone.*`), separate
from anything the dashboard uses. How to try it is in the README.

Added after the owner's decisions:

- `extension/vendor/pdfjs/` and `extension/lib/pdf-text.mjs`: pdf.js and the PDF reader.
  `scripts/vendor-pdfjs.js` checks or re-fetches the files. Not loaded by the extension
  yet, because its background script is not a module yet (step 4).
- `host/ai-host.js`: the Claude Code helper. `scripts/install-ai-helper.js` registers it.
- `LICENSE`.
- `test/pdf.test.js`, `test/ai-helper.test.js`: 8 tests.
- The To Do preview now reads Canvas each time it is opened, and its setup invites a
  pasted Canvas link.

To try Claude Code for real, with your own account: run
`node scripts/install-ai-helper.js` in the checkout your Chrome loads the extension from,
reload the extension, open the settings page below, and press "Try it on a made-up
announcement". That one click is a real, small run on your Claude plan; nothing else on
the page uses it. `node scripts/install-ai-helper.js --remove` takes the helper out again.

The settings page:

- `extension/standalone/ai-worker.js`: asks the helper whether it is there and whether it
  found Claude Code; loaded by `standalone/worker.js`.
- `extension/standalone/ai.html`, `ai-page.js`: the page. It offers Claude Code and
  nothing else.
- `test/ai.test.js`: the page's messages against a stand-in for the helper, and a check
  that nothing in the extension holds a key or names an AI service to send to.

To see the settings page: reload the extension and open
`chrome-extension://mhhimjnhhlhmpedeiflakccigpopicpo/standalone/ai.html`. Nothing in it
is connected to the dashboard's summaries, grades or chat yet.

The API-key half that an earlier version of this branch carried
(`extension/lib/anthropic.js`, `extension/lib/ai-chat.js`, the key handling in
`ai-worker.js` and their tests) was removed when the owner dropped that path.

Two existing files were touched before the request to leave them alone arrived:
`extension/background.js` (one block appended at its end, which loads the preview's
worker) and `README.md` (one section appended). Both still merge cleanly with the main
checkout's pending edits, so they were left as they are. Everything since is in new files.
One name was changed for the merge: this branch's address check is `canvasFromInput`,
because `background.js` in the main checkout now has its own `canvasOrigin`.

## Found on the way

Not fixed when they were found, because they were outside that task. What has been fixed
since says so.

- **A grading scheme was read again by the AI every day, for every class.** On a Claude
  plan that is eight long runs a day for nothing. `SyllabusStore.save` rewrites
  `<id>.txt` on each daily re-check with a new "Syllabus as logged" timestamp in its
  first lines, and `Grades` hashed that whole text to decide whether the syllabus
  changed. An unchanged syllabus therefore looked changed once a day. **Fixed in step
  1:** `Grades` is handed the record's own content hash as the syllabus's version and
  goes by that. A scheme read before the fix is kept if the dated text it was read from
  is still the one on file, so the fix does not itself cause a round of re-reading.
  `test/server.test.js` logs the same syllabus twice and fails if the CLI is asked again.
- **Running a second copy of the extension with the same `key` against a running Easel
  overwrites its data.** The server accepts a sync from anything with the extension's id,
  and an unpacked copy from another folder has that id. It matters for anyone testing a
  branch from a worktree while their own Easel is running; the browser check for this
  plan used a copy with the key removed and the dashboard address changed.
- `public/index.html` and `extension/lib/todo.js` now hold the same list rules twice until
  step 5 makes the page use the module.
- The main checkout had gained a `lib/unzip.js` of its own (from other work on course
  materials) while `extension/lib/docx-text.js` carried a small unzip too. **Done in step
  1:** `extension/lib/unzip.js` serves both.
