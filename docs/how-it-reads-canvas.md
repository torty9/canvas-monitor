# How Easel reads Canvas

Reference for the current Easel (the one that runs on your Mac). The short version is in the
[README](../README.md).

## How it gets your data

Many schools do not let students create Canvas access tokens, so the data comes through
Chrome: the Easel Sync extension (added during setup) reads Canvas with the login you already
have there. Stay signed in to Canvas in Chrome.

Which Canvas it reads is set in one place, `CANVAS_BASE_URL` in `.env`; the dashboard tells the
extension. The extension may read any `instructure.com` address from the start and asks once
for any other.

Every 5 minutes while the dashboard is running, the extension reads Canvas with your normal login
(GET requests only) and posts a trimmed copy to the dashboard on this computer. Clicking
the extension's toolbar button reads Canvas right away and opens the dashboard. The dashboard's
Refresh button does the same when the page is open in that Chrome.

The server only accepts data from this extension (matched by its fixed id) and only
listens on localhost. After the files in `extension/` change, the extension reloads
itself the next time it reads Canvas (bump `version` in `extension/manifest.json` when you
edit it).

## What it reads

- Every active class: assignments with your submission status, assignment groups and
  their weights, and your current grade.
- Each assignment's instructions and rubric, as text. Click an assignment to build a prompt
  for your own AI and collect the files it links to. Canvas can hide content while it is locked.
- Discussions with separate "first post" and "replies" deadlines.
- Announcements from the last 3 weeks. Lines that mention a deadline are quoted on the dashboard.
- Class calendar events for the next 6 months. Ones that look like exams or deadlines go on
  the timeline; office hours and the like are listed under "Not shown above".
- Each class's syllabus (see below).
- Each class's course materials, for Ask Easel (see below).

## Course materials

For every class, the extension also reads the Modules page: every module and what is in it,
the Canvas pages among those items, every announcement of the term, and the files (lecture
slides, study guides, review sheets, prompts). Files that a page, an announcement or an
assignment's instructions link to are read as well. This runs in the background after
Canvas has been read, a few minutes the first time, and is re-checked twice a day; a file is
only downloaded again when it changed in Canvas.

Easel keeps the text of each file, not the file: PDF, Word, PowerPoint (slides and speaker
notes), RTF, HTML and plain text, up to 25 MB each. Recordings, images, spreadsheets and
scans with no text layer are listed with the reason they were not read.

- `data/materials/<courseId>.json`: the modules, pages, announcements and the list of files.
- `data/materials/text/<courseId>-<fileId>.txt`: the text of one file.

Only Ask Easel uses this; none of it is sent to the dashboard page.

## Syllabus log

For every class, the extension reads the Canvas syllabus page, any page called "syllabus"
in the modules, and the PDF / Word files those link to (also a "syllabus" file linked from
the home page or modules). This happens as soon as a class first appears in Canvas and is
re-checked once a day, so a changed syllabus is picked up and saved.

- `data/syllabus/<courseId>.txt`: the full text, plain and searchable.
- `data/syllabus/<courseId>.json`: the same, structured, with file versions.
- `data/syllabus/files/`: the original files as downloaded.
- `data/activity.json`: the log (new class, syllabus read, syllabus changed, class gone).

Each class card on the Classes tab has a Syllabus button that opens Easel's saved copy, which
says when it was saved. The card also quotes the lines that mention exam dates, deadlines, or
grading percentages.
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
- **The assignment sheet:** "Found elsewhere in Canvas" quotes each passage under the place it
  is from, with a link to it, and lists the links those passages point to. The summary of what
  you need to do is written from these too, so an assignment that is empty in Canvas still gets one.
- **The prompt for your own AI and Ask Easel** get the same passages.

This is name matching in plain code (`lib/connections.js`), not AI, and nothing is sent anywhere.
"Exam 3" needs its 3; a name of several words needs the ones that tell it apart from the other
assignments of the class; a date counts only when its own sentence names the assignment or
nothing else is talked about around it. A date found this way is only used where Canvas has
none, never in place of Canvas's own. Where two places disagree, the newest one is shown
first and the other next to it. It can still pick up a passage that is about something else,
or miss one worded very differently, which is why every passage is shown with its source.

## How items are classified

- Extra credit: "extra credit" or "bonus" in the assignment or group name.
- Not graded (hidden): marked not graded, omitted from the final grade, worth 0 points,
  or in a 0% group when the class uses weighted groups.
- Everything else is graded.
- If a 0-point "<Name> 11 due" placeholder matches an undated graded assignment, the
  date is moved onto the real assignment and the placeholder is hidden.
- A weighted grade category with nothing posted is flagged as "Not in Canvas".

The rules live in `lib/classify.js`.
