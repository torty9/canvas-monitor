# The AI features

Reference for the current Easel (the one that runs on your Mac). Everything here is optional:
Easel works without AI. The short version is in the [README](../README.md).

All of it runs on [Claude Code](https://claude.com/claude-code) on this computer, signed in
with a paid Claude plan. Install it, run `claude` once in Terminal to sign in, then start
Easel again. `npm run setup` says whether it found Claude Code.

## Summaries

Two places show a short summary written by Claude: each announcement on the Updates tab, and
"What you need to do" when you open an assignment. Clicking an announcement opens the full
text in Canvas.

They are written by the same Claude Code as Ask Easel below (Haiku by default), started with no
tools at all in an empty folder: it is handed the announcement, or the assignment's instructions and
rubric with what the class says about it elsewhere, and can only answer. A summary is written the first time it is needed (a few seconds) and kept in
`data/summaries.json`, so it is only written again when the text in Canvas changes. Without
Claude Code, announcements show their date lines and assignments show the instructions as they are.
Summaries can miss or misstate a detail; the Canvas page is the source.

## Calculated grade

Canvas only reports the right grade when the instructor has set the gradebook up the way the
syllabus describes: the weights, the drop rules, which columns count. Often it is not, and the
Classes tab then shows a wrong grade or none.

So each class card shows two numbers side by side: **In Canvas** (what Canvas reports) and
**Calculated by Easel**. Under them it says whether the two match, by how much they differ, or
that Canvas shows no grade at all. "How this grade is built" lists every category with its
weight, your points, and what was dropped or not counted.

It works in two steps:

1. Claude Code (no tools, like the summaries) reads the syllabus once and answers with the
   grading scheme: the categories, what each is worth in percent or points, drop rules, the
   letter cutoffs, and which gradebook columns belong to each category. It sees the column
   names and point values, not your scores. The scheme is kept in `data/grade-schemes.json`
   and read again only when the syllabus changes or a column appears that no category covers.
2. The arithmetic is plain code (`lib/grades.js`), redone every time Canvas is read, from the
   scores Canvas reports: each category's points earned over points possible, weighted as the
   syllabus says, over the categories that have a score so far. A score counts once it is graded.

Limits worth knowing: it is the grade so far, like Canvas's own current grade, so a category
with one of two exams graded counts at that one exam's percentage. Drop rules are applied to
what is graded so far. Rules the scheme cannot express (a final replacing the lowest exam,
rounding) are listed under the calculation and are not part of the number. Bonus points are
only added when it is clear what they are worth. The mapping from syllabus to gradebook is
Claude's reading and can be wrong, so check it against the syllabus before relying on it.

### What you need (grade targets)

Under the two grades, each class card has one sentence that answers "what do I need to get an
A". Pick a grade from its menu: each letter grade in the syllabus's own scale, down to the
first grade that is already secured, or "Other…" for any percentage. The sentence gives the
average you need on everything still ungraded to finish there. "See it per assignment" lists
what is left with the points needed on each; clicking one opens it.

It is worked out from the calculated grade, not Canvas's: every ungraded column that counts
is filled in at the same percentage, the syllabus's drop rules and caps are applied to the
finished gradebook, and a category with nothing in Canvas yet (a final that is not posted) is
assumed to go the same way. Work handed in but not graded counts as still to come, and extra
credit that is still open is not counted on. Where the syllabus gives no letter cutoffs the
targets are plain percentages.

### What a score would do

Open any assignment, done or not, and "What would a score do to my grade?" takes a score:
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

## Ask Easel

The **Ask Easel** button in the top bar opens a chat that answers
questions about your classes: what is due, grade math ("what do I need on the final"),
what a syllabus says, what an instructor announced.

It runs on Claude Code, already installed and signed in on this computer,
so there is no API key to set up. Each question starts `claude -p` in `data/chat/`, a folder
of plain files Easel writes from its own data right before every question:

- `overview.md`: what is open right now across all classes.
- `courses/<class>.md`: grade, categories and weights, every assignment with status and
  score, calendar events, and the full text of recent announcements.
- `syllabus/<class>.txt`: the saved syllabus text.
- `instructions/<class>/<assignment>.md`: what one assignment asks for, its rubric, and
  which files its instructions link to.
- `materials/<class>/outline.md`: the class's modules and what is in each, with the path of
  each file's and page's text.
- `materials/<class>/files/`, `materials/<class>/pages/`: the text of each class file and page.
- `materials/<class>/announcements.md`: every announcement of the term.

Dates in these files are in this computer's local time. Claude Code is started with
`--restricted` and only the Read, Grep and Glob tools, so it can read that folder and
nothing else: no shell, no web, no writing, none of your Claude Code settings, plugins or
MCP servers. It cannot change Canvas or the dashboard.

A conversation continues until you click "New chat"; it is kept in the browser and resumed
through Claude Code's own session. Questions count against your Claude plan like any other
Claude Code use. Ask Easel runs on Sonnet with a medium thinking effort unless `.env` says
otherwise (low was faster but misread dates and grade cutoffs too often).

What it cannot answer, because Easel does not read it from Canvas: recordings, files over
25 MB or without a text layer, quiz and exam questions, anything behind an outside tool
(a publisher's site, Cerego, InQuizitive), and inbox messages.

The prompt and the Claude Code flags live in `lib/chat.js`; the export in `lib/chat-context.js`.

## What the AI features use

Easel has no AI key of its own. Every AI feature runs Claude Code on your computer under your
login, so it counts against your Claude plan (or your API key, if that is how your Claude Code
is signed in). Nothing is asked in the background: a run starts only when you open the tab or
sheet that shows its result, or ask Ask Easel a question.

Measured on a real semester of eight classes (December 2026), at API prices:

| What | Model | When it runs | One run | Time |
| --- | --- | --- | --- | --- |
| Announcement summaries | Haiku | Once per announcement, eight per run, when the Updates tab shows them | about $0.01 for eight | 6 s |
| Assignment summary | Haiku | Once per assignment, when you open it; again only if its text changes | under $0.01 | 3 s |
| Grading scheme | Sonnet | Once per class, when the Classes tab shows it; again only if the syllabus or the gradebook's columns change | about $0.11 for a long syllabus (39,000 characters) | 30 s |
| Ask Easel question | Sonnet | Every question | $0.04 simple, $0.13 with grade math | 6 to 50 s |

Added up, the first day comes to about forty cents for eight classes before any Ask Easel
question (an estimate from the runs above), nearly all of it the grading schemes, and after that
almost everything is Ask Easel.

Claude Code's own default model (Opus) is never used: it cost $0.09 and $0.32 for the same two
Ask Easel questions, though it answered the second in 34 s; set `CHAT_MODEL=opus` if you want
that. Sonnet writes summaries for three times the cost of Haiku; in a test of eight announcements
it kept one date that Haiku left out, so set `SUMMARY_MODEL=sonnet` if summaries miss details.

Every run is logged in `data/usage.json` with its model, tokens and cost. Read the totals
(today, the last 7 days, and since the start, by feature) at http://localhost:4747/usage.

## Assignment prompts and files

This part asks no AI. It hands an assignment to an AI tool of your own.

Click an assignment row to open it. The sheet first shows the assignment at a glance (due date,
points, how to submit, status) and a short summary of what you need to do, with steps (see
"Summaries" above). **Open in Canvas**, in the sheet's footer, takes you to the assignment itself.

Further down, **Prompt for your own AI** opens the prompt. The sheet asks the Chrome extension
for the current, full assignment and rubric. Use **Copy prompt** or **Download .zip** (prompt + files).

The prompt includes instructions, all returned rubric criteria and ratings, due dates and
discussion checkpoints, submission methods, allowed upload formats, attempts, peer review,
and group-work settings, plus the text of linked Canvas pages. It does not repeat the whole
syllabus: only what the class says about this assignment elsewhere (see
[Details that live somewhere else in Canvas](how-it-reads-canvas.md#details-that-live-somewhere-else-in-canvas))
and the class rules on late work, AI use and citation are included. The full syllabus and every recent announcement stay in `course-context.md`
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
Items you added yourself can use class context but have no Canvas assignment to collect.

Collected files stay locally in `data/assignment-packages/` and can be collected again in the
sheet. The extension updates itself the next time it reads Canvas; reload the dashboard afterward
to activate its new content script.

The collection uses Canvas's documented [assignment](https://developerdocs.instructure.com/services/canvas/resources/assignments)
and [file](https://developerdocs.instructure.com/services/canvas/resources/files) APIs.
