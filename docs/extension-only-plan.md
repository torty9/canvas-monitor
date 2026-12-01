# Easel as one Chrome extension, with no local server

Written 2026-12-01 on branch `claude/exciting-feistel-ddad13`, cut from commit `3ef27c4`.
It also takes into account the work that was uncommitted in the main checkout that day
(`extension/connect.html`, `lib/setup.js`, `lib/usage.js`, `npm run setup`), which this
branch does not contain.

This is a plan and a proof of concept. Nothing here changes how Easel is installed or run
today.

## Decisions for the owner

These are yours to make. Each has a recommendation; the reasons are further down.

1. **The direction itself.** Ship Easel as a Chrome Web Store extension with no Node
   server, and retire the server once the extension does everything it did.
   Recommended: yes. The two riskiest parts (the dashboard running as an extension page on
   data the extension collected itself, and reading PDF and Word syllabi without macOS)
   both worked when tried. See "What was proven".
2. **AI in the first public version.** Recommended: AI off by default, nothing AI-related
   needed to use Easel, and an optional helper for people who have Claude Code. Be aware of
   what that means: most students will have no summaries, no calculated grade and no chat.
   If you consider those the product, a bring-your-own-key option has to follow. See
   "AI: the options".
3. **Vendoring pdf.js.** Reading PDF syllabi in the browser needs Mozilla's pdf.js checked
   into the repo: two files, 1.75 MB minified, Apache-2.0. That ends "no dependencies" in
   the letter, though not "no build step" and not "nothing to install". Recommended:
   vendor it, pinned to one version. The alternative is no PDF syllabi, and PDF is the
   usual format.
4. **A license.** The repo has no LICENSE file, so nobody else may legally reuse the code,
   which matters the day the repo is public. MIT, Apache-2.0, GPL or "source visible, all
   rights reserved" are all workable; it is your call. Vendored pdf.js keeps its own
   Apache-2.0 license file whatever you choose.
5. **The store listing's identity.** The name ("Easel"; "Easel Sync" no longer describes
   it, and the store should be searched for an existing "Easel" first), how Canvas is
   mentioned, the developer account it is published under (the name is shown publicly, and
   the store asks whether you are a trader), a support email, and where the privacy policy
   page lives.
6. **Schools whose Canvas is not at instructure.com.** Keep the optional
   `https://*/*` permission that `connect.html` asks from, or support only
   `*.instructure.com` at first. Recommended: keep it, as an optional permission requested
   for the one address the student types. It draws a slower, closer store review.
7. **When Canvas is read.** Only while a dashboard tab is open (as today), or also in the
   background so the toolbar button can show a count. Recommended: as today. It keeps the
   traffic to a school's Canvas low and is easier to justify in review.
8. **Word 97 (`.doc`) and `.rtf` syllabi.** These cannot be read in the browser without a
   lot of code. Recommended: accept the loss and say "could not read this file, open it in
   Canvas". None of your eight classes uses either format.
9. **Your own existing data.** After the switch, either read everything again from Canvas
   (hand-added items and manual marks would be lost) or import `data/` once. Recommended: a
   small one-time import of `custom.json`, `overrides.json`, `grade-schemes.json` and
   `summaries.json`; the rest is read again.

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
- AI sits behind one small interface and is off unless the student turns it on.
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
| pdf.js inside an extension | A scratch extension ran it in a page (with its worker) and in a module service worker (no `Worker` there) | Same 17,959 characters in both; no policy violations with `isEvalSupported: false` and `useWasm: false` |
| Reading `.docx` without macOS | `extension/lib/docx-text.js` (78 lines, no dependency) on your two `.docx` syllabi, compared with what `textutil` had logged | All 5,764 and all 3,253 words the same, none missing, none extra. Fewer lines (353 against 464) because a table row now stays on one line |
| Storage size | Measured your `data/` folder | About 0.4 MB of state without attachments, against 10 MB allowed |

Not tried: a real Canvas login in the preview page (your Chrome runs the extension from
the main checkout, and loading a second copy with the same id would have replaced it).
The read itself is the same `collectSnapshot` in the same background script as today, so
the risk is low. Also not tried: Windows, Linux, ChromeOS, and a school on its own domain.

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
| `chat/` (export for the CLI) | 524 KB | derived | not kept; built in memory for each question |
| `.env` | | | `chrome.storage.local` (the Canvas address, the settings) |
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
| `chat-context.js` | 320 | `fs` in `writeContext` only | `buildContext` is pure and moves as it is. `writeContext` belongs to whatever runs the CLI (the helper) |
| `syllabus.js` | 191 | `fs`, `crypto`, `execFile` | `highlights` and `tidy` are pure. The store is rewritten on IndexedDB; extraction is replaced (next section) |
| `summaries.js` | 177 | `crypto`, the CLI | The prompts, the cache and the batching move; `turn()` becomes a call on the AI interface |
| `chat.js` | 283 | all of it (it starts a process) | Stays Node. It becomes the helper's code, or is replaced by an API client |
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
| `POST /api/assignments/:id/summary`, `/api/summaries/announcements`, `/api/grades` | A message to the background script, which asks the AI interface and stores the answer |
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

`chrome.alarms` already drives the 5-minute sync and stays. An MV3 background script is
stopped after 30 seconds of idleness and each task may run for five minutes; a sync takes
seconds and a pending `fetch` keeps the script alive, so this fits. A port that stays open
while a chat answer streams keeps it alive for that long.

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

- **What gets checked in:** `pdf.min.mjs` (474 KB) and `pdf.worker.min.mjs` (1,272 KB)
  from `pdfjs-dist` 6.5.438, plus its `LICENSE`. About 1.75 MB; 0.5 MB once the store
  compresses the package. The repo's whole tracked source is 0.37 MB today, so the repo
  becomes nearly six times its size. The unminified files (3.1 MB) are readable but larger; store
  review accepts minified third-party libraries as long as they are not obfuscated.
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
- **Upkeep.** A pinned version and a short script (`npm run vendor-pdfjs`) that downloads
  the named version from the npm registry and checks its hash keeps the origin of the
  files verifiable. Updating is a decision, not something that happens on install.
  Security fixes in pdf.js mostly concern drawing and scripting inside PDFs; Easel uses
  neither, but the files it reads come from instructors, so updates should not be ignored.
- **Tests** can load the same files in Node (pdf.js ships a build for it), so the
  extraction stays covered without a browser.

If you decide against vendoring: PDF syllabi would be reported as "open in Canvas" and
only the Canvas syllabus page, linked pages and `.docx` files would be read. In your own
classes that loses one of three files.

## AI: the options

An extension cannot start a program. Today's three AI features (summaries, the grading
scheme read from a syllabus, the chat) all start the Claude CLI, so each needs a new road.

The requirements stay as they are, whichever road is taken:

- **Read-only.** Nothing the model does can change Canvas, the dashboard or the computer.
- **No tools for summaries and grading schemes.** The model gets text and can only answer.
- **Course text is data.** Announcements, syllabi and instructions were written by other
  people and are never followed as instructions; the system prompts say so, and the answer
  is parsed as bounded JSON and checked against what really exists (`cleanScheme`).
- The chat may look things up, but only inside Easel's own export of the student's data.

First, the piece every option shares: one interface with two calls,
`ask(prompt, { system, model, think, kind })` returning parsed JSON, and
`chat(request, emit, signal)` streaming events. `Grades` already takes `ask` this way and
`Summaries.turn` is one. With that in place a provider is an addition, not a rewrite, and
"no provider" is simply the state where the dashboard shows what it shows today when the
CLI is missing: date lines for announcements, the instructions as they are, no calculated
grade, no chat button.

### A. Off by default, with an optional helper for people who have Claude Code

The helper is `host/host.js` grown from "start the server" into "run one AI request". The
extension connects to it with `chrome.runtime.connectNative`; the helper runs the CLI
with the flags that are in `lib/chat.js` and `lib/summaries.js` today and streams the
answer back.

- **The restrictions are enforced outside the extension.** The helper owns the flags
  (`--restricted`, `--tools ''` for summaries, `--tools Read,Grep,Glob` for the chat, the
  empty working folder, the system prompts). The extension sends a kind and text; it
  cannot send flags, a path or a program. Even a compromised dashboard page could not ask
  for a shell.
- **It reuses what exists and what you use every day:** `findClaude`, `runTurn`, the
  prompts, the usage log, the chat's session handling. The chat export (`buildContext`)
  is built in the extension and sent over: about 0.5 MB for your classes against a limit
  of 64 MiB toward the helper. Answers come back in pieces, each far under the 1 MB limit
  the other way.
- **No key to hold and no bill to explain.** It runs on the student's own Claude plan.
- **The extension itself still only talks to Canvas.** The privacy statement stays simple;
  it adds one sentence that turning the feature on sends the text being summarized to
  Anthropic through the student's own Claude Code.
- `nativeMessaging` can be an optional permission, asked for when the student turns the
  feature on, so the install prompt does not mention it.
- **The cost:** it reaches few people. A student needs Claude Code, Node (the helper is a
  Node script), and has to run one command that registers the helper. That command has to
  be written per system: a manifest file in a per-user folder on macOS and Linux, a
  registry key on Windows; `scripts/install-launcher.js` covers macOS only today. The
  registration names the extension's id, which is the store's id once published. It does
  not work on Chromebooks. And it is a second thing to distribute and keep in step with
  the extension; the store allows a companion program but the listing has to say that the
  optional feature needs one.

### B. Bring your own Anthropic API key

A settings field takes a key; the background script calls the Messages API directly.

- **Works on every system, Chromebooks included, with nothing to install.**
- Summaries and grading schemes define no tools at all, so "no tools" holds by
  construction. The chat has no file tools to lean on, so the extension would define two
  of its own, "read this file of the export" and "search the export", which look things up
  in memory and nothing else. That loop is about 100 lines and is the only genuinely new
  logic.
- **The restrictions live inside the extension**, in the same code that holds the key.
  That is weaker than option A, where they sit in a separate program.
- **A key has to be kept.** In `chrome.storage.local` it sits unencrypted in the browser
  profile, like everything any extension stores; it must never be synced, logged or put
  in an address. Anyone with access to the profile can read it.
- **It costs the student money per use, and getting a key is real friction:** an Anthropic
  Console account, a card, prepaid credit. A Claude Pro or Max subscription does not
  include API use. From list prices on 2026-11-03 (`claude-haiku-5-5` at $0.10 in and
  $0.50 out per million tokens; `claude-sonnet-5-5` at $2 and $10), a batch of eight
  announcement summaries on Haiku is well under a cent, and reading one grading scheme
  from a long syllabus on Sonnet is around five cents. These are arithmetic, not
  measurements; the usage log on your machine holds what your runs really used. A running
  total and a monthly cap in the settings would be needed.
- **The extension now sends course text to a third party itself.** The privacy policy and
  the store's data form have to say so, `https://api.anthropic.com/*` joins the host
  permissions (it can be optional, requested when a key is entered), and "your data stays
  on this device" becomes "unless you turn AI on".
- Facts that shape the port: the current models do not accept a pre-filled start of the
  answer, so "reply with bare JSON" should become structured outputs; `claude-sonnet-5-5`
  rejects switching thinking off outright and rejects forcing a tool call, so the
  summaries' "no thinking" setting becomes low effort. Anthropic allows calls from a
  browser when the request carries the header
  `anthropic-dangerous-direct-browser-access: true`; a background script with the host
  permission is not subject to that check, but verify against the current API docs when
  building. The official SDK is an npm package and would need bundling; in a repo with no
  build step this would be about 150 lines of `fetch` against the HTTP API.

### C. No AI in the first public version

Everything that makes no AI request keeps working: the To Do list and its rules, the
Classes and Updates tabs, the syllabus log and its quoted lines, hand-added items, and the
assignment prompt and ZIP, which are assembled locally for the student to take to
whichever AI they use. What is missing: the two kinds of summary, the calculated grade
(it cannot exist without a scheme, though entering one by hand could be added), and the
chat. It is the fastest to ship and has the simplest review and privacy statement.

### Also considered

- **Chrome's built-in model.** Chrome ships an on-device model with a Summarizer API
  (Chrome 138) and a Prompt API for extensions: free, private, no key. But it needs 22 GB
  of free disk and either more than 4 GB of video memory or 16 GB of RAM, which rules out
  many student laptops, and nothing here has measured whether it can summarize an
  announcement well, let alone read a grading scheme. Worth an experiment later for
  announcement summaries only.
- **A server of yours that holds a key** would make AI work for everyone with no setup. It
  also means you pay for every student's use and their course text passes through your
  server, which is the opposite of what the extension-only direction is for. Not
  recommended.

### Recommendation

**A, in two stages.** The first public version ships with AI off and nothing depending on
it, which for most students is option C on day one. The helper is the one AI road, for
people who have Claude Code: it is the only option where all three restrictions are
enforced by something other than the extension, it reuses code that works, and it keeps
both the review and the privacy statement at "this extension talks to your Canvas and
nothing else". Build the interface first, so that B can be added if people ask for AI and
do not have Claude Code. The weak point is stated above and is real: under A, AI is a
feature for a small minority.

## What the Chrome Web Store needs

### The manifest

| Today | For the store |
|---|---|
| `"key"` | **Removed.** The store assigns the id and, by developers' reports, rejects a first upload that carries a `key`. After the first upload, the public key shown in the developer dashboard can go into a development-only copy of the manifest so an unpacked build has the same id as the published one. `lib/extension.js`, which derives the id from the key so the server can recognise the extension, has no job left |
| `"name": "Easel Sync"` | "Easel" plus a few describing words (the store allows 75 characters). The name must not contain "Canvas" as if it were the brand |
| `"description"` (mentions "the Easel dashboard on this computer") | One sentence stating the single purpose, at most 132 characters |
| `host_permissions`: one school, `*.inscloudgate.net`, two localhost addresses | `https://*.instructure.com/*` and `https://*.inscloudgate.net/*`. Both localhost entries go |
| `optional_host_permissions: ["https://*/*"]` (main checkout) | Kept, if you decide so (decision 6) |
| `permissions`: `alarms`, `storage`, `nativeMessaging` | `alarms`, `storage`. `nativeMessaging` moves to `optional_permissions` under AI option A, or goes |
| `content_scripts` on localhost | Removed |
| | `"minimum_chrome_version": "120"`, an explicit `content_security_policy`, `"type": "module"` on the service worker |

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
- `alarms`: re-reads Canvas every few minutes while the dashboard is open.
- `nativeMessaging` (optional, option A): "Lets a student who has Claude Code installed
  have it write summaries on their own computer."

### Single purpose

The store requires one narrow purpose. Suggested: "Shows a student what is due in their
Canvas courses and how their grade is built." The syllabus log, announcements and the
assignment prompt all serve that. The chat is the feature furthest from it; under the
recommended AI option it is off by default.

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
- What can leave the device and when: nothing by default; with AI turned on, the text
  being summarized goes to Anthropic under the student's own account.
- How to remove it: "Erase everything" in the extension, or removing the extension.
- A contact address.

In the dashboard's privacy tab, the honest entries are "website content" (and your
judgment on whether grades count as "personally identifiable information"), plus the
three certifications: not sold, not used for anything but the single purpose, not used
for creditworthiness. No remote code.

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

There is no LICENSE file. Publishing in the store does not require one. Making the repo
public without one means others can read the code but not reuse it. Choosing is yours
(decision 4).

## Migration steps

Sizes: **S** is up to half a day, **M** one to two days, **L** three or more. Each step
leaves `npm test` green and the server path working until step 10.

| # | Step | Size | Notes |
|---|---|---|---|
| 0 | Land this branch | S | `classify` moved, `todo`, `raw`, `docx-text` added, the preview page. Touches two existing files: one block appended to `background.js`, one section appended to the README |
| 1 | Move the remaining pure modules into `extension/lib/` behind re-exports: `grades` (new hash), `zip` (no `Buffer`), `assignment-prompt`, `buildContext`, `highlights`, the summaries' prompts and cache, `usage` | M | About 900 lines move; under 100 change. Existing tests keep running through the re-exports |
| 2 | Lift the Canvas readers (`htmlToText`, `collectSnapshot`, `collectSyllabus`) out of `background.js` into `extension/lib/canvas.js` | S | Wait until the pending edits to `background.js` in the main checkout are committed |
| 3 | The storage layer: `chrome.storage.local` and a small IndexedDB wrapper behind one interface, with an in-memory version for tests. Port `trackClasses`, the activity log, hand-added items, manual marks and `payload()` onto it | M | The logic exists in `server.js`; `test/server.test.js` shows what must still hold |
| 4 | Syllabus in the extension: vendor pdf.js (if decided), switch the service worker to a module, the store on IndexedDB, the daily re-check | M | pdf.js setup and `docx-text.js` are proven; the store is a rewrite of 120 lines |
| 5 | The dashboard as an extension page: split the inline script into `dashboard.js`, put the nine routes behind `api`, replace `/go`, the bridge, the ZIP download and the syllabus text page | L | The largest step. Doing it with the two-sided `api` object keeps one UI for both paths. `lib/todo.js` replaces the page's own `bucket()` here |
| 6 | First run inside the extension: ask for the Canvas address (from `connect.html` and `setup.js`), check it looks like Canvas, request the permission | S | Replaces `.env` and `npm run setup` |
| 7 | Sync without the server: on opening the dashboard and every five minutes while a tab is open; the toolbar button opens or focuses the dashboard | S | |
| 8 | The AI interface, with "none" as the default provider | S | The dashboard already has the no-AI states |
| 9 | The helper as a provider (option A): `host/host.js` runs requests, an installer per system, the optional permission, a settings switch | M | macOS first, since the installer exists; Windows and Linux are most of the work |
| 10 | Remove the server: `server.js`, the launcher, the re-exports, `.env`, the localhost permissions and content script. Rewrite `test/server.test.js` against the storage layer. One-time import of your `data/` | M | The point of no return; everything before it can ship behind the current setup |
| 11 | Store preparation: manifest changes, `npm run package`, "Export" and "Erase" buttons, the privacy policy page, screenshots, the listing | M | Needs decisions 4, 5 and 6 |
| 12 | Submit, and after approval put the store's public key into a development manifest | S | |

Steps 1 to 4 and 8 can be done in any order after 0. Step 5 needs 3. Steps 9 and 11 are
independent of each other.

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

## Found on the way

Not fixed here, because they are outside this task:

- **A grading scheme is read again by the AI every day, for every class.**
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
