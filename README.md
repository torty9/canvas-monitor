# Easel

<img src="extension/icons/easel.svg" width="64" height="64" alt="Easel icon">

**The tool that holds up your Canvas.** Canvas spreads your coursework over modules, calendars,
announcements and gradebooks. Easel clears away the clutter and shows what really needs to get
done: a local dashboard of what is coming up that is graded or extra credit.
Optional and 0-point items are filtered out (listed at the bottom of the To Do tab under "Not shown above" with the reason).

The dashboard has three tabs: **To Do** (what is due, by day; when you know something is finished, click its circle or **Mark done**, on the row or inside the assignment, and Undo if you change your mind),
**Classes** (the grade in Canvas next to the one Easel calculates from the syllabus, and the syllabus log) and **Updates** (announcements that mention
dates, each with a short summary, and the activity log). It follows the light or dark setting of your Mac.

The first time you open it, Easel says what it is and walks you around the page in six short
steps. "Take the tour" at the foot of the To Do tab shows them again.

Easel is an independent project, not affiliated with or endorsed by Instructure. Canvas is a
trademark of Instructure, Inc.

Easel was called Canvas Monitor before. If you set it up under that name, run
`npm run install-launcher` once more so the toolbar button can start the dashboard again.

## What you need

- A Mac with Google Chrome. Easel reads Canvas through Chrome, and reads syllabus PDFs with
  tools that ship with macOS.
- [Node.js](https://nodejs.org) 22 or newer. Nothing else is installed: there are no packages
  to download.
- A school that uses Canvas, and your normal Canvas login in Chrome.
- Optional, for the AI features (summaries, calculated grades, chat): the
  [Claude Code](https://claude.com/claude-code) CLI, signed in with a paid Claude plan.
  Everything else works without it. See "What the AI features use" below.

## Set up (once, about five minutes)

1. Get the project and run setup in Terminal:

       git clone <this repository's address> easel
       cd easel
       npm run setup

   Setup asks for your school's Canvas address (paste it from your browser, for example
   `school.instructure.com` or `canvas.school.edu`), saves it in `.env`, registers the helper
   that lets the toolbar button start Easel, and tells you whether it found the Claude CLI.
   Run it again any time to change the address, or after moving the folder.

2. Add the extension to Chrome: open `chrome://extensions`, turn on "Developer mode" (top
   right), click "Load unpacked" and choose the `extension` folder of this project. Setup
   prints the full path.

3. Sign in to Canvas in Chrome, then click the **Easel Sync** button in Chrome's toolbar (find
   it under the puzzle-piece menu and pin it). Easel starts, opens your dashboard and fills it
   in within a few seconds.

If your school's Canvas is not at an `instructure.com` address, the first click opens a page
that asks Chrome to let Easel read that one address. Click **Allow** once.

If something is off, the dashboard says what: Chrome signed out of Canvas, the extension not
loaded yet, or the helper not registered (the toolbar button then opens a page with the fix).

## Run

Click the **Easel Sync** button in Chrome's toolbar. It starts the dashboard,
opens it, and syncs. When you close the last dashboard tab, the dashboard switches itself
off about 12 seconds later.

This works through a small helper registered with Chrome (`host/host.js`), which
`npm run setup` registers. `npm run install-launcher` registers it on its own and
`npm run uninstall-launcher` removes it. Only this extension is allowed to call it,
and all it does is start `server.js`. Run setup again if the project folder moves or
Node is reinstalled somewhere else. Output from a dashboard started this way goes to
`data/server.log`.

To keep the dashboard running regardless of tabs, start it by hand instead:

    npm start

and open http://localhost:4747.

## How it gets your data

Many schools do not let students create Canvas access tokens, so the data comes through
Chrome: the Easel Sync extension (step 2 of the setup) reads Canvas with the login you already
have there. Stay signed in to Canvas in Chrome.

Which Canvas it reads is set in one place, `CANVAS_BASE_URL` in `.env`; the dashboard tells the
extension. The extension may read any `instructure.com` address from the start and asks once
for any other.

Every 5 minutes while the dashboard is running, the extension reads Canvas with your normal login
(GET requests only) and posts a trimmed copy to the dashboard on this computer. Clicking
the extension's toolbar icon syncs immediately and opens the dashboard. The dashboard's
Refresh button does the same when the page is open in that Chrome.

The server only accepts data from this extension (matched by its fixed id) and only
listens on localhost. After the files in `extension/` change, the extension reloads
itself on its next sync (bump `version` in `extension/manifest.json` when you edit it).

## What it reads

- Every active course: assignments with your submission status, assignment groups and
  their weights, and your current grade.
- Each assignment's instructions and rubric, as text. Click an assignment to build an AI
  prompt and collect its original linked materials. Canvas can hide content while it is locked.
- Discussions with separate "first post" and "replies" deadlines.
- Announcements from the last 3 weeks. Lines that mention a deadline are quoted on the dashboard.
- Course calendar events for the next 6 months. Ones that look like exams or deadlines go on
  the timeline; office hours and the like are listed under "Not shown above".

- Each class's syllabus (see below).
- Each class's course materials, for the chat (see below).

## Course materials

For every class, the extension also reads the Modules page: every module and what is in it,
the Canvas pages among those items, every announcement of the term, and the files (lecture
slides, study guides, review sheets, prompts). Files that a page, an announcement or an
assignment's instructions link to are read as well. This runs in the background after a
sync, a few minutes the first time, and is re-checked twice a day; a file is only
downloaded again when it changed in Canvas.

Easel keeps the text of each file, not the file: PDF, Word, PowerPoint (slides and speaker
notes), RTF, HTML and plain text, up to 25 MB each. Recordings, images, spreadsheets and
scans with no text layer are listed with the reason they were not read.

- `data/materials/<courseId>.json`: the modules, pages, announcements and the list of files.
- `data/materials/text/<courseId>-<fileId>.txt`: the text of one file.

Only the chat uses this; none of it is sent to the dashboard page.

## Syllabus log

For every class, the extension reads the Canvas syllabus page, any page called "syllabus"
in the modules, and the PDF / Word files those link to (also a "syllabus" file linked from
the home page or modules). This happens as soon as a class first appears in Canvas and is
re-checked once a day, so a changed syllabus is picked up and logged.

- `data/syllabus/<courseId>.txt`: the full text, plain and searchable.
- `data/syllabus/<courseId>.json`: the same, structured, with file versions.
- `data/syllabus/files/`: the original files as downloaded.
- `data/activity.json`: the log (new class, syllabus read, syllabus changed, class gone).

Each class card on the Classes tab shows when its syllabus was logged, links to the logged
text, and quotes the lines that mention exam dates, deadlines, or grading percentages.
Text is pulled out of PDFs and Word files with tools that ship with macOS (PDFKit via
`osascript`, and `textutil`), so nothing extra needs installing. A scanned PDF has no text
to read and is reported as such. A syllabus that lives in an outside tool (for example
"UT Simple Syllabus") cannot be read.

The dashboard quotes the syllabus; it does not turn those lines into timeline items by
itself. An exam that exists only in the syllabus can be added with the **Add item** button
in the top bar.

## Details that live somewhere else in Canvas

An assignment in Canvas is often an empty gradebook column, while the syllabus says what to
do and an announcement from weeks ago gives the deadline and the form to fill in. Easel brings
those together. For every assignment it looks through the class's syllabus, every announcement
of the term, its pages, the text of its files, its modules and its calendar for passages that
name the assignment, and takes from them the deadline they state and the links they point to.

- **To Do:** an item with no date in Canvas gets the deadline the class states elsewhere. If it
  is still ahead, the item is listed on that day; if it has passed, the item stays under "No due
  date" and says so. Either way the row says where the date is from, and names any other place
  that gives a different one (the syllabus says 8 pm, the announcement 5 pm).
- **The assignment's panel:** "Found elsewhere in Canvas" quotes each passage under the place it
  is from, with a link to it, and lists the links those passages point to. The summary of what
  you need to do is written from these too, so an assignment that is empty in Canvas still gets one.
- **The AI prompt and Ask Easel** get the same passages.

This is name matching in plain code (`lib/connections.js`), not AI, and nothing is sent anywhere.
"Exam 3" needs its 3; a name of several words needs the ones that tell it apart from the other
assignments of the class; a date counts only when its own sentence names the assignment or
nothing else is talked about around it. A date found this way is only used where Canvas has
none, never in place of Canvas's own. Where two places disagree, the newest one is shown
first and the other next to it. It can still pick up a passage that is about something else,
or miss one worded very differently, which is why every passage is shown with its source.

## Assignment prompts and files

Click an assignment row to open it. The panel first shows the assignment at a glance (due date,
points, how to submit, status) and a short summary of what you need to do, with steps (see
"Summaries" below). **Open in Canvas** takes you to the assignment itself.

Under that, **AI prompt and materials** opens the prompt. The panel asks the Chrome extension
for the current, full assignment and rubric. Use **Copy prompt** or **Download .zip** (prompt + files).

The prompt includes instructions, all returned rubric criteria and ratings, due dates and
discussion checkpoints, submission methods, allowed upload formats, attempts, peer review,
and group-work settings, plus the text of linked Canvas pages. It does not repeat the whole
syllabus: only what the class says about this assignment elsewhere (see above) and the course
rules on late work, AI use and citation are included. The full syllabus and every recent announcement stay in `course-context.md`
in the ZIP. It instructs the AI to inspect attachments, complete supplied
templates in their original format, check each rubric criterion, and ask for missing personal
facts or required materials instead of inventing them. Building the prompt makes no AI request;
the prompt is assembled locally for you to review and use in Claude Code or another AI app.

The extension collects Canvas files linked in instructions, rubric descriptions, embedded
images, and linked Canvas pages, plus your own prior submission attachments when available.
Original bytes are preserved. The ZIP contains:

- `PROMPT.md`: the ready-to-use prompt, with the relevant context included.
- `assignment.md`: the instructions, rubric, and submission requirements.
- `course-context.md`: linked page text, the full syllabus, and all recent announcements.
- `MATERIALS.md`: attachment paths and any missing resources.
- `attachments/`: original worksheets, templates, readings, images, and other collected files.

Extract the ZIP, open its folder in Claude Code, and ask it to follow `PROMPT.md`. For another
AI app, copy the prompt and attach the required files from `attachments/`. The prompt alone
does not contain the binary file contents. Review the final work and submit it yourself.

Collection uses the signed-in Chrome profile and GET requests only. It reads up to 12 linked
Canvas pages (three levels), 20 files, and 100 total linked resources. Files are limited to
15 MB each and 30 MB combined. External tools, external documents, quiz content, video
transcripts, and links inside downloaded documents need manual review. Locked, unavailable,
or over-limit materials are listed explicitly. Text over 200,000 characters is flagged as
incomplete. Snapshot-only prompts warn that instructions and rubric text may be shortened.
Manually added items can use course context but have no Canvas assignment to collect.

Collected packages stay locally in `data/assignment-packages/` and can be refreshed in the
panel. The extension updates itself on its next sync; reload the dashboard afterward to
activate its new content script. Tests: `npm test`.

The collection uses Canvas's documented [assignment](https://developerdocs.instructure.com/services/canvas/resources/assignments)
and [file](https://developerdocs.instructure.com/services/canvas/resources/files) APIs.

## Summaries

Two places show a short summary written by Claude: each announcement on the Updates tab, and
"What you need to do" when you open an assignment. Clicking an announcement opens the full
text in Canvas.

They are written by the same Claude CLI as the chat below (Haiku by default), started with no
tools at all in an empty folder: it is handed the announcement, or the assignment's instructions and
rubric with what the class says about it elsewhere, and can only answer. A summary is written the first time it is needed (a few seconds) and kept in
`data/summaries.json`, so it is only written again when the text in Canvas changes. Without
the CLI, announcements show their date lines and assignments show the instructions as they are.
Summaries can miss or misstate a detail; the Canvas page is the source.

## Calculated grade

Canvas only reports the right grade when the instructor has set the gradebook up the way the
syllabus describes: the weights, the drop rules, which columns count. Often it is not, and the
Classes tab then shows a wrong grade or none.

So each class card shows two numbers side by side: **In Canvas** (what Canvas reports) and
**Calculated by Easel**. Under them it says whether the two match, by how much they differ, or
that Canvas shows no grade at all. "How Easel calculated it" lists every category with its
weight, your points, and what was dropped or not counted.

It works in two steps:

1. The Claude CLI (no tools, like the summaries) reads the syllabus once and answers with the
   grading scheme: the categories, what each is worth in percent or points, drop rules, the
   letter cutoffs, and which gradebook columns belong to each category. It sees the column
   names and point values, not your scores. The scheme is kept in `data/grade-schemes.json`
   and read again only when the syllabus changes or a column appears that no category covers.
2. The arithmetic is plain code (`lib/grades.js`), redone on every sync from the scores Canvas
   reports: each category's points earned over points possible, weighted as the syllabus says,
   over the categories that have a score so far. A score counts once it is graded.

Limits worth knowing: it is the grade so far, like Canvas's own current grade, so a category
with one of two exams graded counts at that one exam's percentage. Drop rules are applied to
what is graded so far. Rules the scheme cannot express (a final replacing the lowest exam,
rounding) are listed under the calculation and are not part of the number. Bonus points are
only added when it is clear what they are worth. The mapping from syllabus to gradebook is
Claude's reading and can be wrong, so check it against the syllabus before relying on it.

### What you need

Under the two grades, each class card answers "what do I need to get an A": for each letter
grade in the syllabus's own scale, the average you need on everything still ungraded to
finish there, down to the first grade that is already secured. Pick a grade (or type any
percentage) and "On each assignment" lists what is left with the points needed on each;
clicking one opens it.

It is worked out from the calculated grade, not Canvas's: every ungraded column that counts
is filled in at the same percentage, the syllabus's drop rules and caps are applied to the
finished gradebook, and a category with nothing in Canvas yet (a final that is not posted) is
assumed to go the same way. Work handed in but not graded counts as still to come, and extra
credit that is still open is not counted on. Where the syllabus gives no letter cutoffs the
targets are plain percentages.

### What a score would do

Open any assignment, done or not, and "What a score would do to your grade" takes a score:
points (`42`), a percentage (`85%`) or a fraction (`17/20`), or one of the quick buttons. It
shows the class's grade as it is and as it would be with that score, for the grade Canvas
shows and, where the syllabus has been read, for the calculated grade with its letter. Before
you type anything it shows how far that one assignment can move the grade: with a zero and
with full marks. For work that is already graded your number takes the place of the real
score. Nothing is saved and nothing is sent to Canvas.

The Canvas line is Canvas's own arithmetic redone from your scores: its groups, weights and
drop rules, over what is graded. When that does not come out at the number Canvas shows
(hidden scores, grading periods), Canvas's number is moved by the change instead and the
line is marked as an estimate. Where Canvas shows no grade, its scores are added up the same
way. An assignment that cannot move the grade (left out of the final grade, or a score that
would be dropped as one of the lowest) says so instead. It is arithmetic only: no AI is asked.

## Ask Easel (chat)

The **Ask Easel** button in the top bar opens a chat that answers
questions about your classes: what is due, grade math ("what do I need on the final"),
what a syllabus says, what an instructor announced.

It runs on the Claude CLI (Claude Code) already installed and signed in on this computer,
so there is no API key to set up. Each question starts `claude -p` in `data/chat/`, a folder
of plain files Easel writes from its own data right before every question:

- `overview.md`: what is open right now across all classes.
- `courses/<class>.md`: grade, categories and weights, every assignment with status and
  score, calendar events, and the full text of recent announcements.
- `syllabus/<class>.txt`: the logged syllabus text.
- `instructions/<class>/<assignment>.md`: what one assignment asks for, its rubric, and
  which files its instructions link to.
- `materials/<class>/outline.md`: the class's modules and what is in each, with the path of
  each file's and page's text.
- `materials/<class>/files/`, `materials/<class>/pages/`: the text of each course file and page.
- `materials/<class>/announcements.md`: every announcement of the term.

Dates in these files are in this computer's local time. The CLI is started with
`--restricted` and only the Read, Grep and Glob tools, so it can read that folder and
nothing else: no shell, no web, no writing, none of your Claude Code settings, plugins or
MCP servers. It cannot change Canvas or the dashboard.

A conversation continues until you click "New chat"; it is kept in the browser and resumed
through the CLI's own session. Questions count against your Claude plan like any other
Claude Code use. The chat runs on Sonnet with a medium thinking effort unless `.env` says
otherwise (low was faster but misread dates and grade cutoffs too often).

What it cannot answer, because Easel does not read it from Canvas: recordings, files over
25 MB or without a text layer, quiz and exam questions, anything behind an outside tool
(a publisher's site, Cerego, InQuizitive), and inbox messages.

The prompt and the CLI flags live in `lib/chat.js`; the export in `lib/chat-context.js`.

## What the AI features use

Easel has no AI key of its own. Every AI feature runs the Claude CLI on your computer under your
login, so it counts against your Claude plan (or your API key, if that is how your CLI is signed
in). Nothing is asked in the background: a run starts only when you open the tab or panel that
shows its result, or ask a chat question.

Measured on a real semester of eight classes (December 2026), at API prices:

| What | Model | When it runs | One run | Time |
| --- | --- | --- | --- | --- |
| Announcement summaries | Haiku | Once per announcement, eight per run, when the Updates tab shows them | about $0.01 for eight | 6 s |
| Assignment summary | Haiku | Once per assignment, when you open it; again only if its text changes | under $0.01 | 3 s |
| Grading scheme | Sonnet | Once per class, when the Classes tab shows it; again only if the syllabus or the gradebook's columns change | about $0.11 for a long syllabus (39,000 characters) | 30 s |
| Chat question | Sonnet | Every question | $0.04 simple, $0.13 with grade math | 6 to 50 s |

Added up, the first day comes to about forty cents for eight classes before any chat (an estimate
from the runs above), nearly all of it the grading schemes, and after that almost everything is chat.

The CLI's own default model (Opus) is never used: it cost $0.09 and $0.32 for the same two chat
questions, though it answered the second in 34 s; set `CHAT_MODEL=opus` if you want that. Sonnet
writes summaries for three times the cost of Haiku; in a test of eight announcements it kept one
date that Haiku left out, so set `SUMMARY_MODEL=sonnet` if summaries miss details.

Every run is logged in `data/usage.json` with its model, tokens and cost. Read the totals
(today, the last 7 days, and since the start, by feature) at http://localhost:4747/usage.

## How items are classified

- Extra credit: "extra credit" or "bonus" in the assignment or group name.
- Not graded (hidden): marked not graded, omitted from the final grade, worth 0 points,
  or in a 0% group when the course uses weighted groups.
- Everything else is graded.
- If a 0-point "<Name> 11 due" placeholder matches an undated graded assignment, the
  date is moved onto the real assignment and the placeholder is hidden.
- A weighted grade category with nothing posted is flagged as "not in Canvas yet".

The rules live in `lib/classify.js`.

## Your own data (`data/`)

- `overrides.json`: assignments you marked done by hand. Dropped once Canvas agrees.
- `custom.json`: items you added by hand.
- `last-sync.json`: the last thing Canvas said. The dashboard's view is rebuilt from it on every start.
- `classes.json`: every class seen so far, used to notice a new one.
- `chat/`: the export the chat reads. Rewritten before every question; safe to delete.
- `materials/`: each class's modules, pages, announcements and the text of its files.
  Safe to delete; it is read again from Canvas.
- `usage.json`: what each run of the Claude CLI used (see "What the AI features use").
- `assignment-packages/`: locally collected assignment context and original attachment data.

## Settings (`.env`)

`npm run setup` writes `.env` with your school's Canvas address; the server will not start
without `CANVAS_BASE_URL`. Everything else is optional:

    CANVAS_BASE_URL=https://school.instructure.com
    POLL_MINUTES=5          # how old the data may get before the dashboard warns
    PORT=4747
    CHAT_MODEL=sonnet       # model for the chat (default: sonnet)
    CHAT_EFFORT=medium      # how long the chat thinks before answering: low, medium or high (default: medium)
    SUMMARY_MODEL=haiku     # model for the summaries (default: haiku)
    GRADE_MODEL=sonnet      # model that reads the grading scheme from a syllabus (default: sonnet)
    CLAUDE_BIN=/path/to/claude   # only if Easel cannot find the Claude CLI
    DATA_DIR=data           # where Easel keeps what it has read

Restart Easel after changing `.env`. Changing the port also means changing it in
`extension/manifest.json`, `extension/background.js`, `extension/connect.js` and `host/host.js`.

## Icon

The icons in `extension/icons/` and `extension-only/icons/` are the files of the final logo
package: `easel.svg` plus the PNG sizes Chrome needs. `scripts/make-icons.js` draws the same
logo; to change it, change the geometry there and run `npm run icons`, which writes both folders.

## Tests

    npm test

Needs Node 22 or newer and nothing else. The tests cover the grading rules, the syllabus
log, the chat export, the extension's Canvas readers (against a fake Canvas), setup, the usage
log and the server itself, which is started on a spare port with an empty data folder. They never touch `data/`,
Canvas, or the Claude CLI.

## Preview: Easel without the server

A plan for shipping Easel as a single Chrome extension, with no Node server and on any
operating system, is in [docs/extension-only-plan.md](docs/extension-only-plan.md). One
piece of it can be tried now: a To Do page that lives inside the extension, reads Canvas
itself and keeps what it read in Chrome's own storage. It does not use the dashboard on
localhost, and the dashboard does not use it.

1. Open `chrome://extensions` and click the reload arrow on "Easel Sync", so Chrome picks
   up the new files in `extension/`.
2. Open `chrome-extension://mhhimjnhhlhmpedeiflakccigpopicpo/standalone/todo.html` in that
   Chrome. (The id is the one the `key` in `extension/manifest.json` gives the extension.)
3. Type your school's Canvas address and click **Read my Canvas**. Stay signed in to
   Canvas in the same Chrome.

It works with Easel switched off: close every dashboard tab, wait for the server to stop,
and press **Refresh** on the preview page. Chrome must already allow the extension to read
that Canvas address, which is the case for the addresses listed under `host_permissions`
in the manifest; for any other address the page says that nothing was read.

The preview shows the To Do list only, with the circle to mark an item done yourself. It
keeps its data under its own names (`standalone.*` in `chrome.storage.local`), so nothing
the dashboard holds is touched. The rules it uses are the dashboard's own:
`extension/lib/classify.js` (where `lib/classify.js` now points) and `extension/lib/todo.js`.
