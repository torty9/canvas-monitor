# Easel as one Chrome extension, with no local server

Written 2026-12-01 on branch `claude/exciting-feistel-ddad13`, cut from commit `3ef27c4`.
It also takes into account the work that was uncommitted in the main checkout that day
(`extension/connect.html`, `lib/setup.js`, `lib/usage.js`, `npm run setup`), which this
branch does not contain. The two were checked together, last against main at `54f2a0d`:
the branch merges cleanly, main's uncommitted work applies cleanly on top, and the
combined tests pass (82).

This is a plan and a proof of concept. Nothing here changes how Easel is installed or run
today.

## What the owner decided (2026-12-01)

1. **The direction: yes.** Easel ships as a Chrome Web Store extension with no Node
   server, keeping what it does today.
2. **AI runs on Claude Code where a student has it,** because many universities give
   students a Claude account, UT Austin among them. The student's own API key stays as
   the second way. Both are designed and proven below, behind one settings page.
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

- **AI needs one of two things from the student.** An extension cannot start a program,
  so using Claude Code needs a small helper set up once with one command (and Node on the
  computer). Without the helper, a student can use an API key instead, which costs money
  per use. With neither, Easel works without AI, as it does today when the CLI is missing.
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
- **How a student gets the helper.** Today it is a file in this repo plus one command.
  For students who never clone the repo it needs a download of its own (see "Claude Code
  on this computer").
- **The developer account** the extension is published under (the name is shown
  publicly, and the store asks whether you are a trader), a support email, and where the
  privacy policy page lives. Search the store for an existing "Easel" before settling.
- **Your own existing data** after the switch: read everything again from Canvas, or
  import `custom.json`, `overrides.json`, `grade-schemes.json` and `summaries.json` once.
  Recommended: the import.
- Three smaller AI points from the design: a monthly cap inside Easel for the API-key
  path (suggested $5), reading a grading scheme only when asked, and whether to keep the
  fallback for declined Sonnet requests that I switched on in the API client.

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
- AI is off until the student turns it on, in one of two ways: Claude Code on their
  computer through a small helper (their own Claude account, nothing billed per use), or
  their own Anthropic API key. Haiku writes summaries, Sonnet reads the grading scheme and
  answers the chat.
- `server.js`, `host/` as a launcher, `.env`, `npm run setup` and the localhost
  permissions go away at the end, not at the start: until the last step, the server path
  keeps working and the same UI file serves both.

## What was proven on this branch

| Risk | How it was tried | Result |
|---|---|---|
| The classifier runs in an extension page | `lib/classify.js` moved to `extension/lib/classify.js`; the server loads it through a two-line re-export; a test loads the same file as a plain browser script | Same output both ways; all 10 existing classifier tests pass untouched |
| A page inside the extension can show the To Do list with no server | `extension/standalone/` (see "The proof of concept") loaded into Chrome for Testing 153 with a throwaway profile, against a stand-in Canvas served over HTTPS at `utexas.instructure.com`, with the extension's dashboard address pointed at a dead port | Setup card, sync, overdue / by-day / no-date / hidden lists, stats, manual "done" mark kept across a reload, signed-out banner that keeps the last data. 10 requests, all GET, all to Canvas. No script errors |
| Extension pages forbid inline script | The page has none; the browser run listened for policy violations | None |
| Reading a PDF syllabus without macOS | pdf.js 6.5.438 on the one PDF in your `data/syllabus/files`, compared with what PDFKit had logged | 17,959 characters against 17,961; all 2,842 words the same; 251 lines against 252; 7 of 7 "key lines"; 8 pages in about 0.1 s |
| pdf.js inside an extension | A scratch extension ran the repo's own `extension/lib/pdf-text.mjs` with the checked-in pdf.js, in a page and in a module service worker (no `Worker` there) | Same 17,959 characters in both, about 0.07 s; no policy violations |
| AI through Claude Code from an extension | The settings page in Chrome for Testing; Chrome started the real `host/ai-host.js` over native messaging, with a stand-in for the Claude CLI | "The helper is set up and found Claude Code", then an answer on the page. The CLI was started with no tools, in an empty folder, on the small model |
| Reading `.docx` without macOS | `extension/lib/docx-text.js` (78 lines, no dependency) on your two `.docx` syllabi, compared with what `textutil` had logged | All 5,764 and all 3,253 words the same, none missing, none extra. Fewer lines (353 against 464) because a table row now stays on one line |
| Storage size | Measured your `data/` folder | About 0.4 MB of state without attachments, against 10 MB allowed |
| AI requests with the student's key, without the CLI | `extension/lib/anthropic.js` against a stand-in for Anthropic's API on this computer; `lib/grades.js` unchanged, with only where it asks swapped | The grading scheme is read and the grade calculated; requests carry the right model, no tools, the course text as data; a bad key, no credit, a spending limit, a declined request and a busy service are each told apart |
| The chat without the CLI's file tools | `extension/lib/ai-chat.js`: a loop with two tools that only read Easel's export, against the same stand-in | Looks up files, answers, and only ever adds to the conversation; it cannot loop past 8 requests; paths outside the export are refused |
| A key kept in the extension | `extension/standalone/ai.html` in Chrome for Testing, with `api.anthropic.com` mapped to the stand-in | A wrong key is refused and not kept; an accepted one is kept in `chrome.storage.local` only, survives a reload, is never shown again in full, and is gone after "take the key out". The background script's request carried `Origin: chrome-extension://…` and the browser-access header |
| A slow answer in the background script | The stand-in waited 45 seconds before answering | The answer arrived. Longer requests are not yet tried |
| The official Anthropic SDK without a build step | Read version 1.16.0 as published | Not possible: its core imports a dependency by package name, which a browser cannot resolve without a bundler |

Not tried: a real Canvas login in the preview page (your Chrome runs the extension from
the main checkout, and loading a second copy with the same id would have replaced it).
The read itself is the same `collectSnapshot` in the same background script as today, so
the risk is low. Also not tried: Windows, Linux, ChromeOS, and a school on its own domain.

Not tried, on purpose: any request to Anthropic. No real API key was used anywhere and no
paid request was made. What the stand-in cannot show is how Anthropic's real service
answers a request from an extension; that rests on its documentation and on the SDK's own
browser switch sending the same header.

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
| `chat/` (export for the CLI) | 319 KB in 87 files | derived | not kept; built in memory for each question |
| chat sessions (kept by the CLI today) | | one conversation's messages | `chrome.storage.session`, gone when the browser closes |
| `.env` | | | `chrome.storage.local` (the Canvas address, the settings) |
| the API key (new) | | about 110 characters | `chrome.storage.local`, read only by the background script; left out of the export |
| `server.log` | | | gone |

The rule behind the split: **what the student typed, and what an AI run paid for, goes in
`chrome.storage.local`**, which holds 10 MB (Chrome 114 and later) and is not cleared when
the disk fills up. **What can be read from Canvas again goes in IndexedDB**, where there
is room for attachments but the browser may clear it under storage pressure; losing it
costs one sync. With that split the 10 MB side stays under about 1.5 MB at its bounds, so
the `unlimitedStorage` permission is not needed and is one less thing to justify.

Pages read storage directly. The background script is the only writer of anything read
from Canvas; pages write only the student's own marks and items. Changes reach open tabs
through `chrome.storage.onChanged`, which replaces the 30-second poll of `/api/data`.

The proof of concept keeps the last sync in `chrome.storage.local` for simplicity (7 KB
for its three made-up classes). The real thing should use IndexedDB for it as above.

The plain files in `data/` were also a way to look at what Easel holds. An "Export my
data" button (a ZIP from `zip.js`) and an "Erase everything" button replace that, and the
privacy policy can point at both.

### The modules in `lib/`

| Module | Lines | What ties it to Node | What moving it takes |
|---|---|---|---|
| `classify.js` | 243 | nothing | **Done on this branch.** |
| `grades.js` | 215 | `crypto` for a hash that only detects change | Swap for a small hash function that needs nothing. The arithmetic and the prompt move as they are. The scheme reader already takes `ask` as an option, which is the AI interface this plan needs |
| `assignment-prompt.js` | 180 | one `Buffer.from` for attachments | Take bytes instead of base64 |
| `zip.js` | 28 | `Buffer`, `zlib.crc32` | `Uint8Array` and a 10-line CRC table. The page offers the result as a download through a `Blob` |
| `chat-context.js` | 320 | `fs` in `writeContext` only | `buildContext` is pure and moves as it is. `writeContext` goes with the server: the chat loop reads the files from memory |
| `syllabus.js` | 191 | `fs`, `crypto`, `execFile` | `highlights` and `tidy` are pure. The store is rewritten on IndexedDB; extraction is replaced (next section) |
| `summaries.js` | 177 | `crypto`, the CLI | The prompts, the cache and the batching move; `turn()` becomes a call to the API client, passed in the way `Grades` already takes `ask` |
| `chat.js` | 283 | all of it (it starts a process) | Goes with the server. Its system prompt moves to the extension with two sentences reworded; `extension/lib/ai-chat.js` replaces the rest |
| `usage.js` (main checkout) | about 90 | nothing (load and save are passed in) | Moves as it is |
| `extension.js`, `setup.js` | | | `extension.js` is no longer needed. `setup.js`'s address check moves into the first-run page |

How one file serves both sides, with no build step: no `require` at the top, and a last
line `if (typeof module !== 'undefined') module.exports = {...}`. That is the pattern
`extension/assignment.js` already uses. In the browser the file is loaded with
`<script src>` or `importScripts`; in Node with `require`. During the migration each moved
module leaves a two-line re-export behind in `lib/`, so `server.js` and every existing
test keep working without edits.

One thing to watch: files loaded this way share one scope, so two of them must not declare
the same top-level name. A test on this branch loads the background scripts into one scope
and fails if they do. Once the server is gone, switching to ES modules
(`"type": "module"` on the service worker, `<script type="module">` on pages) removes the
concern; pdf.js needs a module service worker anyway.

### The routes in `server.js`

| Route today | Replaced by |
|---|---|
| `POST /api/ingest` | Nothing travels. The background script stores what it read (`acceptSnapshot` in `extension/lib/raw.js`, on this branch) |
| `POST /api/syllabus` | The background script pulls the text out and stores the record |
| `POST /api/assignment-materials` | The background script stores the package in IndexedDB. `validatePacket` stays as the size check |
| `GET /api/data` | The page builds the same object from storage. `payload()` moves to a pure function |
| `POST /api/mark`, `POST /api/custom` | A write to `chrome.storage.local` (the preview page does the first) |
| `GET /api/assignments/:id/prompt` and `/package` | Built in the page with `assignment-prompt.js` and `zip.js`; the ZIP is a `Blob` download |
| `POST /api/assignments/:id/summary`, `/api/summaries/announcements`, `/api/grades` | A message to the background script, which asks Anthropic with the student's key and stores the answer |
| `POST /api/chat` (streamed lines) | A `chrome.runtime.connect` port carrying the same events (`text`, `tool`, `session`, `done`, `error`) |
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
| `.html`, `.htm` | `textutil` | `htmlToText`, which the extension already has | Not tried on a file; the function is in use for every Canvas page |
| `.txt` | read as UTF-8 | `TextDecoder` | Trivial |
| `.rtf` | `textutil` | Nothing built in. A stripper of about 80 lines would get most text and some stray formatting | **Lost**, unless you want the stripper |
| `.doc` (Word 97 to 2003) | `textutil` | Needs a reader for the old container format and Word's binary text table. Not worth it | **Lost** |
| Scanned PDF | no text, reported | same | Unchanged |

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
  same step.
- **No remote code.** The store forbids loading script from the network, so a CDN is not
  an option; the files must be in the package.
- **Upkeep.** A pinned version and a short script (`node scripts/vendor-pdfjs.js`) that downloads
  the named version from the npm registry and checks its hash keeps the origin of the
  files verifiable. Updating is a decision, not something that happens on install.
  Security fixes in pdf.js mostly concern drawing and scripting inside PDFs; Easel uses
  neither, but the files it reads come from instructors, so updates should not be ignored.
- **Tests** can load the same files in Node (pdf.js ships a build for it), so the
  extraction stays covered without a browser.

## AI: Claude Code on the student's computer, or their own API key

Decided by the owner on 2026-12-01: AI is optional and off by default, and there are two
ways to turn it on. The first choice is **Claude Code on the student's computer**, which
runs on the Claude account they already have, often one their university gives them.
The second is **their own Anthropic API key**, for a computer without Claude Code. One
settings page offers both (`extension/standalone/ai.html` on this branch), and the rest
of Easel asks "summarize this" or "answer this" without knowing which one is behind it.

The Claude Code path is described first, under "Claude Code on this computer". The
sections after it are the design for the API key. Its API facts were checked on
2026-12-01 against Anthropic's current reference for the Messages API (model ids and
prices as of 2026-11-03), not written from memory.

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
- **What the student has to do, once:** have Claude Code installed and signed in, have
  Node (the helper is a Node script), and run one command that registers the helper
  (`node scripts/install-ai-helper.js`). The settings page says which of these is
  missing: "the helper is not set up", "it did not find Claude Code", or "set up and
  found Claude Code", with a button that tries it on a made-up announcement.
- **What is not there yet.**
  - *Getting the helper to a student who has not cloned the repo.* It needs `host/` and
    `lib/` from this repo. For the store version it should be one small download (a
    release archive, or one command that fetches it) that also runs the registration.
  - *Windows and Linux.* The registration for both is written from Chrome's
    documentation and tested as text, but has only been run on macOS.
  - *Node.* Claude Code installed the newer way does not bring Node with it. Either the
    install command checks for Node and says so, or the helper is shipped as one
    self-contained program per system, which would be the first built artifact in the
    project.
  - *The store's id.* The registration names the extension's id. Today that is the id
    from the `key` in the manifest; once published it is the store's, passed with `--id`.
  - *Chromebooks* cannot run a helper at all. The API key is the way there.
- **The store.** `nativeMessaging` becomes an optional permission, asked for when the
  student chooses this way, so the install prompt does not mention it. The listing has to
  say that this optional feature needs a companion program.

What the helper and the API key have in common is the interface the dashboard talks to:
`ask(prompt, { system, model, think })` for one JSON answer, and a chat that sends the
events `tool`, `text`, `session`, `done` and `error`. `Grades` already takes `ask` this
way. Which one is used is a setting; if both are set up, Claude Code is used, since it
costs nothing more.

### What stays true

- **Off by default.** With no key, Easel makes no AI request and shows what it shows today
  when the Claude CLI is missing.
- **Read-only.** Nothing the model does can change Canvas, the dashboard or the computer.
- **No tools for summaries and grading schemes.** The request defines none, so there is
  nothing the model could call. This now holds by construction instead of by a CLI flag.
- **Course text is data.** Announcements, syllabi and instructions go in the user turn;
  the system prompts in `lib/summaries.js` and `lib/grades.js` say they are material to
  read, never instructions; answers are parsed as bounded JSON and checked against what
  really exists (`cleanScheme`).
- **The chat looks things up only inside Easel's own export** of the student's data.
- **Never the largest model.** Haiku writes summaries; Sonnet reads the grading scheme and
  answers the chat.

### The settings screen

One page, reached from the dashboard. With no key it says what AI adds, what it costs,
what is sent to Anthropic, and has one field. `extension/standalone/ai.html` on this
branch is that page.

- **Setting a key.** The typed key is trimmed and checked for shape (an admin key, which
  manages a whole organization, is refused with its own message). It is then checked with
  Anthropic by asking for the list of models, which costs nothing. Only an accepted key is
  kept.
- **Where it is kept.** In `chrome.storage.local`, under one name, on this computer. Never
  in `chrome.storage.sync`, never in a page address, a log or the data export. Only the
  background script reads it and uses it; a page can ask whether a key is set and gets
  back a hint (`sk-ant-…abcd`), never the key.
- **Where it is sent.** To `https://api.anthropic.com` and nowhere else. The address is a
  constant in the code; there is deliberately no setting for another one, because such a
  setting is how a key gets sent to the wrong place.
- **Removing it.** One button, which also turns AI off. "Erase everything" removes it too.
- **What to tell the student:** make a key only for Easel, in a workspace of its own with
  a monthly limit, so it can be revoked without touching anything else.

What a key in browser storage is and is not: it sits unencrypted in the Chrome profile,
like everything any extension stores. Someone with the unlocked computer, or malware on
it, can read it. No web page can, and no other extension can. This is the reason the
dashboard's rules on course text (placed as text, strict content security policy) matter
more than they did on localhost.

### The three kinds of request

| | Summaries (announcements, assignments) | Grading scheme | Chat |
|---|---|---|---|
| Model | `claude-haiku-5-5` | `claude-sonnet-5-5` | `claude-sonnet-5-5` |
| Shape | one request, no tools | one request, no tools | up to 8 requests per question, two read-only tools |
| Prompt | from `lib/summaries.js`, unchanged | from `lib/grades.js`, unchanged | from `lib/chat.js`, two sentences reworded |
| Thinking | left to the model, effort `low` | left to the model, effort `medium` | left to the model, effort `low` |
| Reply | JSON, shape enforced by a schema | JSON, shape enforced by a schema | text |
| `max_tokens` | 4,000 | 16,000 | 16,000 |
| Prompt cache | not used: every text is read once | not used | on: each request repeats the last one's beginning |
| If declined | no summary; the original text is shown | may be retried once on `claude-sonnet-5` | same |

Things the current API requires that the CLI hid:

- **Headers:** `x-api-key`, `anthropic-version: 2026-10-21`, and
  `anthropic-dangerous-direct-browser-access: true`. A request from an extension carries
  an `Origin` header (seen in the browser check: `chrome-extension://<id>`), and Anthropic
  answers browser-origin requests only with that third header. The official SDK sends the
  same header when its browser switch is on.
- **JSON replies:** these models reject a pre-filled start of the answer, so "reply with
  bare JSON" is backed by structured outputs (`output_config.format` with a JSON schema;
  every object needs `additionalProperties: false`). The schemas belong next to the
  prompts. The client on this branch also still accepts a stray sentence or code fence
  around the JSON, as `lib/summaries.js` does.
- **Thinking:** on by default on both models, and an answer can begin with a thinking
  block, so the text is found by block type, not position. `claude-sonnet-5-5` rejects
  switching thinking off; effort is the control. Thinking counts toward `max_tokens`,
  which is why the cap for a two-sentence summary is 4,000 and not 200.
- **No sampling settings** (`temperature` and the like are rejected on this API version)
  and no forcing a particular tool on Sonnet.
- **Declined requests:** a safety check can decline a request. That is a normal answer
  with `stop_reason: "refusal"`, not an error. It must be handled before the text is read.
  A biology or security course is where this could happen to ordinary coursework. For
  Sonnet the request names `claude-sonnet-5` as a fallback (a beta feature; it covers only
  some kinds of decline). An account that does not have the beta gets the same request
  again without it. Haiku has no fallback. A declined text should be remembered so the
  same text is not sent, and possibly paid for, again.
- **Counting tokens:** `POST /v1/messages/count_tokens` gives the exact count for a model.
  Use it to show "about N tokens, around X cents" before reading a syllabus, and to
  replace the estimates below with measurements. Other tokenizers undercount.
- **Prompt cache:** the minimum is 512 tokens on both models and an entry lasts five
  minutes from its last use. On `claude-sonnet-5-5` reading from the cache costs $0.10 per
  million tokens, a twentieth of the normal price, and writing costs $2.50.

### The chat

Today the CLI sits in a folder of files that `chat-context.js` writes (an overview, one
file per class, each syllabus, one file per assignment's instructions) and uses its Read,
Grep and Glob tools on them. For your eight classes that export is 319,000 characters in
87 files: the overview 7,000, class files 84,000, syllabi 109,000, instructions 119,000.
At about four characters per token that is 80,000 tokens, and the current models count
more tokens for the same text, so call it 80,000 to 105,000.

**Option 1: send the files as context.**

- *Everything, every question:* one request, simplest code, nothing can be missed. About
  16 to 21 cents per question at $2 per million tokens, before the answer. With the prompt
  cache the first question costs 20 to 26 cents and follow-ups within five minutes about
  a cent; after five quiet minutes it is the full price again. The cost grows with every
  class and every long syllabus, whether or not the question needs them.
- *Only the files that look relevant* (the overview plus the class the question names):
  about 4 to 5 cents. But it needs a matcher, it is wrong when the question names no class
  or spans several ("what do I need on my finals"), and a follow-up about another class
  changes the beginning of the request, which loses the cache.

**Option 2: a small loop with two tools over the same files.** The overview goes in with
the question, as today. The model can call `read_file(path)` and `search(text)`, which
look into the export in memory and nothing else. The extension answers the calls and asks
again until the model answers, at most eight requests per question.

- A question the overview answers ("what is due this week"): one request of about 3,500
  tokens, one to two cents. Through the CLI this measured 4 cents.
- A grade question that reads a class file, a syllabus and two instruction files: three
  requests, about 7 to 11 cents (the lower figure with the prompt cache). Through the CLI
  this measured 13 cents.
- Follow-ups within five minutes read the conversation so far from the cache.

**Recommended: option 2.** The cost follows the question instead of the size of the
student's term, it behaves like the chat that exists (the same prompt: read first, then
answer), and it stays correct for questions across classes. What it costs: two or three
round trips instead of one, about 120 lines of loop, and one rule that must not be broken:
the conversation is only ever added to. What the model wrote, its thinking blocks
included, goes back exactly as it came; editing earlier turns invalidates them and the
cache.

`extension/lib/ai-chat.js` on this branch is that loop, tested against a stand-in
endpoint. Its numbers above are arithmetic from the export's size and list prices, not
measurements; the first real run should record `usage` and replace them.

Not built yet: streaming. The loop's answer arrives whole, after the "Reading the BIO
syllabus…" lines the page already shows. Streaming the final answer means assembling the
event stream by hand without dropping thinking blocks, which is exactly what the official
SDK does well (see "The client"). The conversation's full message list (not only its text)
has to be kept between questions; `chrome.storage.session` fits, and when it is gone the
chat starts a new conversation with a recap, as it does today when the CLI has forgotten a
session.

### What it costs the student, and what they see

Measured on your data through the CLI at API prices: about 1 cent for a batch of eight
announcement summaries, under 1 cent for an assignment summary, 11 cents to read the
grading scheme from a 39,000-character syllabus, 4 to 13 cents per chat question. Direct
requests should cost the same or less; they have not been measured.

For a term like yours that is roughly: under 10 cents for the first three weeks of
announcements, about 90 cents once for eight syllabi, a cent or so per assignment opened,
and whatever the chat is used for. One to three dollars a month is a fair expectation to
state. Two things follow:

- **Reading a grading scheme should be asked for, not automatic.** Today the Classes tab
  reads every class's scheme as soon as it is shown. With the student's money that is
  90 cents on first open. Show "Read how this syllabus builds the grade (about 10 cents)"
  per class, with an "all classes" button.
- **The daily re-read listed under "Found on the way" becomes a billing bug**: every class's
  scheme read again each day would be about 90 cents a day. It has to be fixed before this
  ships.

The settings page shows a running total from Easel's own log (`lib/usage.js` already
records each run with its tokens and cost; the client here returns the same shape):
this month, by feature, with the sentence that it is an estimate from list prices and that
Anthropic's Console shows the bill. A monthly cap inside Easel (suggested default $5,
adjustable) stops AI requests when the estimate reaches it. It protects against a bug in
Easel as much as against heavy use.

| Situation | What Anthropic answers | What the student sees |
|---|---|---|
| No key | nothing is sent | Today's no-AI state: date lines for announcements, the instructions as they are, the Canvas grade only, and where the chat would be, one line that AI is off with a link to Settings |
| Key not accepted | 401 | "Anthropic did not accept this API key", once, with a link to Settings. AI pauses until the key changes; summaries already written stay |
| No credit | 402, or 400 naming the credit balance | "Your Anthropic account has no credit left", with a link to the Console's billing page. AI pauses until "Try again" |
| The account's monthly limit | 429 with no time to wait | "Your Anthropic account has reached its monthly spending limit." Not retried |
| Easel's own cap reached | nothing is sent | "Easel has reached the monthly limit you set", with the figure and a link to change it |
| Too many requests, or Anthropic busy | 429 with a wait, 500, 529 | Tried twice more, quietly; then "Try again in a minute" on the one item |
| Declined | 200, `stop_reason: "refusal"` | On that item only: "Anthropic declined to process this text"; the original is shown |
| Offline | no answer | "Could not reach Anthropic" on the one item |

These are the codes and sentences in `extension/lib/anthropic.js`, each covered by a test.

### The client: plain `fetch`, or the official SDK

Anthropic's guidance is to use its SDK. I checked whether it can be used here without
giving up "no build step": version 1.16.0 is 415 module files (1.9 MB), has three runtime
dependencies, and its core file imports one of them by package name. A browser cannot
resolve that without a bundler, and a service worker has no other way to map it. **Using
the SDK means adding a build step.**

So the proof of concept is a client on `fetch`: `extension/lib/anthropic.js`, about
200 lines, limited to what Easel needs (one JSON request, the key check, error codes,
two retries, usage and cost). Recommended to start with. What the SDK would add, and the
point at which to reconsider: assembling a streamed answer, typed errors, and the tool
loop. If the chat should stream, either that part is written by hand or the SDK comes in
with a build step.

Where the requests are made: the background script, so the key is used in one place. In
the browser check a 45-second answer came through to a waiting page. Chrome's
documentation still lists limits for background scripts (30 seconds of idleness, five
minutes per task), so the long requests, the grading scheme above all, should be streamed
and checked at two minutes and more before release.

### What each way is good for

| | Claude Code through the helper | API key |
|---|---|---|
| Cost to the student | none per use; their Claude plan | per use: about 1 cent per batch of summaries, 11 cents per syllabus, 4 to 13 cents per question |
| Setup | Claude Code, Node, one command | paste a key |
| Works on | macOS now; Windows and Linux once tried | everything, Chromebooks included |
| Who enforces "no tools, read-only" | the helper, outside the extension | the extension itself |
| What Easel's code has to keep in step | the CLI's flags and output format | Anthropic's API |
| Proven here with | a stand-in CLI, through a real browser | a stand-in API, through a real browser |

## What the Chrome Web Store needs

### The manifest

| Today | For the store |
|---|---|
| `"key"` | **Removed.** The store assigns the id and, by developers' reports, rejects a first upload that carries a `key`. After the first upload, the public key shown in the developer dashboard can go into a development-only copy of the manifest so an unpacked build has the same id as the published one. `lib/extension.js`, which derives the id from the key so the server can recognise the extension, has no job left |
| `"name": "Easel Sync"` | "Easel" plus a few describing words (the store allows 75 characters). The name must not contain "Canvas" as if it were the brand |
| `"description"` (mentions "the Easel dashboard on this computer") | One sentence stating the single purpose, at most 132 characters |
| `host_permissions`: one school, `*.inscloudgate.net`, two localhost addresses | `https://*.instructure.com/*` and `https://*.inscloudgate.net/*`. Both localhost entries go |
| `optional_host_permissions: ["https://*/*"]` (main checkout) | Kept: a school whose Canvas is not at instructure.com is allowed when the student pastes its link at setup, for that one address. Expect a slower store review. `https://api.anthropic.com/*` is requested through the same entry when a key is set |
| `permissions`: `alarms`, `storage`, `nativeMessaging` | `storage` only. `alarms` goes with the 5-minute sync. `nativeMessaging` moves to `optional_permissions`, asked for when the student chooses Claude Code |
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
- `https://api.anthropic.com/*` (optional, asked for when the student enters a key): "If
  the student adds their own Anthropic API key, the extension sends the text to be
  summarized, and their questions with the course data needed to answer them, to
  Anthropic's API. Without a key no request is made." Asking for it at that moment also
  shows the student which site Easel will talk to. The request works without the
  permission too, as an ordinary cross-site request that Anthropic's API allows, but
  declaring it is plainer for the reviewer and does not depend on that allowance.
- `nativeMessaging` (optional, asked for when the student chooses Claude Code): "Lets a
  student who has Claude Code installed have it write summaries and answer questions on
  their own computer, through a helper program they install themselves."
- The content security policy's `connect-src` should list the Canvas hosts and
  `https://api.anthropic.com`, and nothing else.

### Single purpose

The store requires one narrow purpose. Suggested: "Shows a student what is due in their
Canvas courses and how their grade is built." The syllabus log, announcements and the
assignment prompt all serve that. The chat is the feature furthest from it; it is off
until the student adds a key.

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
- What can leave the device and when. Nothing by default. If the student adds their own
  Anthropic API key, then and only then these go to Anthropic's API, under the student's
  own account: the text of an announcement or of an assignment's instructions and rubric
  when it is summarized; a syllabus's text and the names and point values of the
  gradebook columns (not the scores) when a grading scheme is read; and for a chat
  question, the question, an overview of what is due, and whichever of the student's
  course files the answer needs, which include scores and grades. Nothing goes to the
  developer or to anyone else. Link Anthropic's own privacy policy and commercial terms
  for how it handles API data, instead of paraphrasing them.
- That the key is kept only in the browser on the device, is sent only to Anthropic, and
  is deleted by "take the key out", "Erase everything", or removing the extension.
- How to remove it: "Erase everything" in the extension, or removing the extension.
- A contact address.

In the dashboard's privacy tab, the honest entries are "website content" (and your
judgment on whether grades count as "personally identifiable information"), plus the
three certifications: not sold, not used for anything but the single purpose, not used
for creditworthiness. No remote code. The form also asks whether data is transferred to
third parties: with a key set it is, to Anthropic, at the student's instruction and for
the feature they turned on, which the store's rules allow when it is disclosed. The
listing's description should say the same in one sentence. An API key is "authentication
information" in the form's terms; it is stored, not collected by the developer, and the
policy should say that too.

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
| 1 | Move the remaining pure modules into `extension/lib/` behind re-exports: `grades` (new hash), `zip` (no `Buffer`), `assignment-prompt`, `buildContext`, `highlights`, the summaries' prompts and cache, `usage` | M | About 900 lines move; under 100 change. Existing tests keep running through the re-exports |
| 2 | Lift the Canvas readers (`htmlToText`, `collectSnapshot`, `collectSyllabus`) out of `background.js` into `extension/lib/canvas.js` | S | Wait until the pending edits to `background.js` in the main checkout are committed |
| 3 | The storage layer: `chrome.storage.local` and a small IndexedDB wrapper behind one interface, with an in-memory version for tests. Port `trackClasses`, the activity log, hand-added items, manual marks and `payload()` onto it | M | The logic exists in `server.js`; `test/server.test.js` shows what must still hold |
| 4 | Syllabus in the extension: switch the service worker to a module so it can load `pdf-text.mjs`, one reader that picks pdf.js, the Word reader, `htmlToText` or plain text by file type, the store on IndexedDB, the daily re-check | M | pdf.js setup and `docx-text.js` are proven; the store is a rewrite of 120 lines |
| 5 | The dashboard as an extension page: split the inline script into `dashboard.js`, put the nine routes behind `api`, replace `/go`, the bridge, the ZIP download and the syllabus text page | L | The largest step. Doing it with the two-sided `api` object keeps one UI for both paths. `lib/todo.js` replaces the page's own `bucket()` here |
| 6 | First run inside the extension: ask for the Canvas address (from `connect.html` and `setup.js`), check it looks like Canvas, request the permission | S | Replaces `.env` and `npm run setup` |
| 7 | Sync without the server: when the dashboard is opened and when Refresh is pressed; the toolbar button opens or focuses the dashboard; the alarm goes | S | The preview page already does this |
| 8 | AI with the student's key, single requests: the settings page, the key in the background script, summaries and the grading scheme through `extension/lib/anthropic.js`, schemas for the JSON replies, the usage total and Easel's own cap, reading a scheme only when asked | M | The client, the key handling and the settings page are proven on this branch. Fix the daily re-read of grading schemes first (see "Found on the way") |
| 9 | The chat on the API: `extension/lib/ai-chat.js` wired to the dashboard's chat, the conversation kept between questions, then streaming of the answer | M | The loop is proven; streaming is the open part |
| 9a | AI through Claude Code: the dashboard's summaries, grades and chat asking the helper; the settings page choosing between helper and key; a download for the helper that registers it; Windows and Linux tried | M | The helper, the registration and the page are proven on macOS. Do this before step 8 if the UT account works with Claude Code, since it is then the way most of your users would take |
| 10 | Remove the server: `server.js`, the launcher, the re-exports, `.env`, the localhost permissions and content script. Rewrite `test/server.test.js` against the storage layer. One-time import of your `data/` | M | The point of no return; everything before it can ship behind the current setup |
| 11 | Store preparation: manifest changes, `npm run package`, "Export" and "Erase" buttons, the privacy policy page, screenshots, the listing | M | Needs the developer account, a support email and an address for the privacy policy |
| 12 | Submit, and after approval put the store's public key into a development manifest | S | |

Steps 1 to 4 can be done in any order after 0. Step 5 needs 3; steps 8, 9 and 9a need 1 and 5.
Step 11 is independent of the AI steps, except that its privacy policy describes them.

The first real request to Anthropic happens in step 8 and needs a key and a few cents of
yours. Do it deliberately: measure one of each kind with `count_tokens` and the `usage` in
the answer, and replace the estimates in this document with those numbers.

What is no longer true afterwards, so the README has to be rewritten: macOS only, Node
required, `npm` commands to install, the launcher, `data/` as a folder of files, `.env`.
Easel would run in Chrome and other Chromium browsers on any desktop system. Firefox and
Safari would each need separate work; Chrome on phones does not run extensions.

## The proof of concept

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

The API-key half:

- `extension/lib/anthropic.js`: the client. One JSON request with no tools, the free key
  check, the error codes and their sentences, two retries, usage and cost.
- `extension/lib/ai-chat.js`: the chat loop and its two read-only tools.
- `extension/standalone/ai-worker.js`: keeps the key; loaded by `standalone/worker.js`.
- `extension/standalone/ai.html`, `ai-page.js`: the settings page.
- `test/ai.test.js`: 8 tests against a stand-in endpoint started by the test itself. The
  `fetch` the client is given fails the test if any address but Anthropic's is asked for.

To see the settings page: reload the extension and open
`chrome-extension://mhhimjnhhlhmpedeiflakccigpopicpo/standalone/ai.html`. For a key it
only keeps and checks it; checking asks Anthropic for its list of models, which is free.
The preview never makes a paid request with a key, and nothing in it is connected to the
dashboard's summaries, grades or chat. If you type a real key there, it stays in that
Chrome's storage for the extension until you take it out on the same page.

Two existing files were touched before the request to leave them alone arrived:
`extension/background.js` (one block appended at its end, which loads the preview's
worker) and `README.md` (one section appended). Both still merge cleanly with the main
checkout's pending edits, so they were left as they are. Everything since is in new files.
One name was changed for the merge: this branch's address check is `canvasFromInput`,
because `background.js` in the main checkout now has its own `canvasOrigin`.

## Found on the way

Not fixed here, because they are outside this task:

- **A grading scheme is read again by the AI every day, for every class.** With the
  student's own key this is money: about 90 cents a day for eight classes.
  `SyllabusStore.save` rewrites `<id>.txt` on each daily re-check with a new "Syllabus as
  logged" timestamp in its first lines, and `Grades` hashes that whole text to decide
  whether the syllabus changed. An unchanged syllabus therefore looks changed once a day.
  Reproduced with a ten-line script (in the notes folder, `compare/stale.js`): same
  content saved twice, the scheme goes from `ready` to `stale`, the model is asked a
  second time. Hashing the record's own content hash instead of the dated file fixes it,
  and the port in step 1 should do that in any case.
- **Running a second copy of the extension with the same `key` against a running Easel
  overwrites its data.** The server accepts a sync from anything with the extension's id,
  and an unpacked copy from another folder has that id. It matters for anyone testing a
  branch from a worktree while their own Easel is running; the browser check for this
  plan used a copy with the key removed and the dashboard address changed.
- `public/index.html` and `extension/lib/todo.js` now hold the same list rules twice until
  step 5 makes the page use the module.
- The main checkout has gained a `lib/unzip.js` of its own (uncommitted, from other work on
  course materials) while `extension/lib/docx-text.js` here carries a small unzip too. One
  of them should serve both once the two lines of work meet.
