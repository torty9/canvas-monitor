# Easel: rulings for the writers' pass

2026-12-07, after the owner's decisions and the auditor's inventory (`inventory.jsonl`, `INVENTORY.md`, `ai-context-labels.jsonl`). Where this file and `VOICE.md` / `MESSAGING.md` / `MOMENTS.md` differ, those three have been brought into line; if you still find a difference, this file wins and tell the lead.

**After the merge of the five decks (same day), `final/` has the last word on every string:** `final/FINAL.jsonl` and the `APPLY-*.md` files. Where a ruling here was refined at the merge (the third first-screen card keeps today's words; the promise line says "Kept in this browser"; "⌘ and Space"; "on everything left"; "· has passed"), `final/` is right.

Ids like `dash-0077` are inventory ids. "Pins" is the number of test assertions the auditor found for a string (a guide, not exact).

---

## 0. What the owner decided

1. **Tagline: "Put your Canvas where you can see it."**
2. **Sentence case everywhere, names as names.**
3. **Canvas and teachers: neutral inside the product.** The store keeps "Your due dates are in Canvas. Somewhere."
4. **Moments to build:** the day-aware greeting line (1), the all-clear with proof (2), "Welcome to Easel" (5), the Erase button not styled as the default (12), Ask Easel's own-class suggestions (7), "Nothing else is due today." (9). **Not built:** the tab title (10) and the exact form of moment 3. Retaking the store pictures (11) is the owner's step.
5. **The five renames are in the pass** (the coordinator will tell the owner): `Try a score`, `Export`, `Easel activity`, `Read the policy`, `Where to find the link`.
6. **The privacy policy is not touched.**

### 0.1 The tagline, worked through

| Place | What it carries |
|---|---|
| Footer of every tab (`SLOGAN`, `dashboard.js` 1278) | `Easel. Put your Canvas where you can see it.` |
| Foot of the first screen | The same line, alone, under the three cards. One new element, built with "Welcome to Easel". Not built: the first screen has no tagline |
| Store summary | Opens with it (below) |
| README | Its own bold line under the title |
| `package.json` description | `Easel: put your Canvas where you can see it. What's due and where your grades stand, on one page.` |
| Store description | Not quoted. Its opening stays `Your due dates are in Canvas. Somewhere.`; its three headings stay `SEE WHAT'S DUE`, `SEE WHAT YOUR TEACHER SAID`, `SEE WHERE YOU STAND`, which now pick up the tagline's "see" |
| The bar, page titles, dialogs, Settings | Never |
| Promo tile | **Not the tagline** (it has another company's name in it, and the tile is a logo lockup). The tile carries the icon, `Easel`, and two lines: `See what's due.` / `See where you stand.` |

**Why not above the form on the first screen:** the title there is `Connect your Canvas` and the sentence under it says "your school's Canvas". The tagline between them would say "your Canvas" three times in four lines. At the foot it reads as a signature, as on every tab.

**Does "See what's due. See where you stand." survive?** As a descriptor, in exactly three places and never called a tagline: the promo tile; the store description's headings; the first-screen cards (`What’s due`, `Where you stand`, `Only reads`). Nowhere else. It is never set beside the tagline.

**Store summary (128 of 132 characters, checked against the listing tests):**

```
Put your Canvas where you can see it: what's due and where your grades stand, on one calm page. Read-only, kept in your browser.
```

With it, "129 characters" in `store/listing.md` becomes "128 characters" (a test compares). `lead-drafts/listing-draft.json` holds the full listing with this summary.

**`store/screenshots.js`:** the tile's words can no longer come from `SLOGAN`. Give the script its own two lines (an engineer's change, line 359–362).

---

## A. The auditor's twenty inconsistencies, ruled

| # | Question | Ruling | Where it applies, and the exceptions |
|---|---|---|---|
| 1 | class / course | **class** | Everything Easel says in its own words, including the Easel activity log (`mstore-0007` "Read the course materials for {code}: …" becomes `Read {code}: {n} modules, {n} pages, {n} announcements. …`). "course" stays in: the prompt for your own AI and its package (`Course:`, `course-context.md`; partly pinned), AI instructions and data labels, `store/listing.md`'s fields for the store's reviewer, Canvas's own addresses |
| 2 | link / address | **link** for anything the student pastes, copies or opens: `Canvas link` | "address" only in `email address`, in text behind Details (`canvas-0009`), and in the privacy policy. `canvas-0018` "Canvas gave no address for it" becomes `Canvas gave no link for it`. `prompt-0009` becomes `Canvas, at the link above` |
| 3 | item / assignment / work / deadline | As `VOICE.md` 4.1. **item**: any row, and what the student adds. **assignment**: a row that comes from Canvas's assignment list. **graded work**: the collective, in descriptions only. **deadline**: a date stated outside the assignment, or one the student adds | Test: could this string show for something the student added? Then "item". The code already branches on that; follow the branch |
| 4 | Refresh / update / read / sync | As `VOICE.md` 4.2. **Refresh** is the student's action; **Updated** is the status; **read** is what Easel does; **sync never** | `Couldn’t refresh. {reason}` (the student pressed Refresh and that failed) and `Couldn’t update from Canvas.` (a read failed) are both right and stay distinct. `prompt-0018` "The latest Canvas sync failed: {reason}" becomes `Easel’s last update from Canvas failed: {reason}`. Three AI data labels lose "sync" (C.4). The sentence after a banner becomes `This page shows Canvas as of {5 minutes ago}.` (it appears on all three tabs, so not "your list") |
| 5 | Mark done / Marked done / Done / done | **Mark done** the action; **Marked done** the state by hand (badge, section head, Status value); **Undo** the way back; **done**, lower case, the umbrella for submitted, graded, excused or marked done (`Show done (3)`, `· done`); **Done** the button that ends the tour | No change to any of these strings |
| 6 | Ask Easel / chat / the AI chat | **Ask Easel** is the feature. **chat** is one conversation: `New chat`, `Close chat`. "the AI chat" exists once, in the store's second paragraph (pinned) | `usage-0004` "Chat questions" becomes `Ask Easel questions` |
| 7 | how the grade is built / breakdown / grading scheme / categories | To the student: **how the grade is built** (`How this grade is built`), made of **categories**. **breakdown** only for what the syllabus states, in the one fine-print sentence that is kept word for word. **grading scheme: never** | `usage-0003` becomes `Grade breakdowns read from a syllabus` |
| 8 | Calculated by Easel / Easel's calculation / calculated grade / works out | Tile label **Calculated by Easel**. Noun **calculated grade**. **Easel’s calculation** where "calculated grade" would repeat in the same sentence. Verb **calculate** | `dash-0171` becomes `Easel can calculate this grade from the syllabus when AI is on.` "work out" stays only with "how a grade is built" (the AI lede in Settings) and in long-form copy |
| 9 | The helper | **Easel’s helper** on first mention in a view, **the helper** after. (This replaces "the Easel helper" in my first draft of `VOICE.md`: the Terminal script says "Easel's helper" and cannot change.) | Never "helper program" (a test bans it in the listing), "the helper for Claude Code", "the Claude helper". `worker` "The helper for Claude Code did not answer…" becomes `Easel’s helper didn’t answer. Open Settings to see what is set up.` The privacy policy keeps its own wording |
| 10 | Claude CLI | **Claude Code**, always. "CLI" is never shown | The five strings that say "Claude CLI" are in the helper download and are frozen (B.3). Known exception until the next helper build |
| 11 | The extension / Easel | **Easel**. `Easel didn’t answer. Reload this page.` in all four places (`ai-0001`, `ai-0062`, `ai-0064`, `bridge-0001`; one pin each) | "Easel’s background part" becomes "Easel". `data-0029` drops ", under this extension". `data-0032` and `data-0033`: "removing the extension" becomes `removing Easel from Chrome`. "Chrome extension" may appear once each in the listing, the README and the policy, to say what Easel is |
| 12 | Contractions, apostrophes | **Contract** in every interface string, library and worker errors included (`chatgpt.js`, `worker.js`, `state.js`, `storage.js`, `canvas.js` reasons shown outside Details). **Curly** `’ “ ”` in every string a page or the worker shows | Not contracted: the four promises; the privacy policy; protocol sentences (B.1); helper text (B.3); and a string whose only change would be the contraction when it has five or more pins (`gpt-0027`, `gpt-0028`, `worker-0020`: "ChatGPT is not connected…"). **Straight** `'` `"` stay in `store/listing.json`, `manifest.json`, `package.json`, Markdown files, shell text and AI instructions. `store-0003`, `store-0004`, `usage-0012` get curly marks |
| 13 | Person | Easel never says "I" or "we"; never speaks as the student | `chat-0037`, `chat-0038` ("so I stopped") are helper text: frozen, new wording in B.3. `gpt-0017` "You did not allow it, so nothing was connected." becomes `Easel wasn’t allowed to use your ChatGPT plan, so nothing was connected.` (no blame). First person is right in two places only, because the student is the speaker: Ask Easel's suggested questions, and the prompt for your own AI |
| 14 | Spelling | **American** in everything a student reads | `carries on by itself` becomes `continues by itself` (3 strings). `recognised` becomes `recognized` (`ydata-0002`). README `MIT licence` becomes `MIT license` with its test (one regex). The made-up data in `store/screenshots.js` says "labelled axes" and "handed in": an engineer changes it before the pictures are retaken. AI instructions keep their spelling (the student never reads them; they are pinned); the summary instruction gains "Use American spelling." (C.2) |
| 15 | Sign in / signed out / sign-in / login | As `VOICE.md` 4.2 | "login" only in `the login your/this browser already has`. `collect-0007` "Check your Canvas login and access." becomes `Check that you’re signed in to Canvas and can open it there.` |
| 16 | "Good evening" from midnight to 4:59 | **Keep.** There is no "Good night" (it is a farewell), and "Good morning" at 2 a.m. is wrong for someone who has not slept | No change |
| 17 | min / minutes; today / tomorrow | `min` (never "mins") in the bar and in rows; `minutes` inside a sentence. Rows keep `in 3 hours` for timed items and `today` / `tomorrow` for all-day ones. The greeting's new state uses `tomorrow` or a weekday (E.1) | "mins" comes from `plural()` in `relative()`: an engineer's one-line fix |
| 18 | Capitalisation | Owner's decision 2. `To Do` is the name; `9 to do` is a count | No change |
| 19 | "AI", "the AI", "your AI" | **AI**, no article, in the interface. A named service when one failed | "what the AI wrote" becomes `what AI wrote` (erase dialog, `api-0003`, `ydata` "Summaries AI wrote", "as AI read it"). `usage-0005` becomes `Easel: what AI has used`. "your AI" only in **your own AI** (the student's own tool) |
| 20 | "Back on your list" / "Undo" | **Keep both.** A button names an action; a toast states a result. `Undo` is pressed; `Back on your list: {name}` is what happened | The model for every confirmation: say the result, not the button's name |

---

## B. The keep-list: protocol, not prose

A writer does not reword anything in this section. In the deck these rows are `"action":"keep"` with `"why":"keep-list B.n"`.

### B.1 Sentences the dashboard recognises by pattern

These are written by the worker and the libraries, stored, and read back by `dashboard.js` with a regular expression. The stored copies outlive an update, so even an engineer may only change the unmatched parts.

| Sentence (source) | Recognised by | Does the student see it raw? | Ruling |
|---|---|---|---|
| `Canvas did not answer in time.` (`lib/canvas.js` 139) | `/^Canvas did not answer in time\./` (`dashboard.js` 348; used at 366 and 1494) | Not in the banner (it shows its own `Canvas didn’t answer in time.`). Raw in the prompt for your own AI, under "things to check first" | Keep. Known exception to contractions |
| `Canvas did not answer in time for {path}` (139) | Becomes a class's reason; no pattern | Behind Details only | Keep. Details is where raw reasons go |
| `Canvas answered {status} for {path}` (153), `Canvas answered {status}` (432; 9 pins) | `/Canvas answered (\d+)/` (357, 383) | Shown as `Error 503` behind Details; raw only inside a file's reason | Keep |
| `Couldn’t reach Canvas, or Chrome is signed out of it.` / `Chrome is signed out of Canvas.` (119–120) | `/signed out\|reach Canvas\|Failed to fetch/i` (369) | Raw only in the prompt's warning | Keep. Any future wording must still contain "signed out" or "reach Canvas" |
| `{part}: {reason}` warnings, where part is `Announcements`, `Calendar`, `Classes` or a class code (176, 256, 278, 316, 337; 8 pins on Announcements) | `/^([^:]{1,60}):\s*(.*)$/` (382) | The reason, behind Details | Keep the form and the three words. *Found while reading:* `Classes: …` is treated as a class called "Classes", so the banner reads "Couldn’t read Classes this time. Its list may be out of date." An engineer should give it its own line: `Couldn’t read the full list of classes this time.` |
| `New class in Canvas: {code} ({name}).` (`lib/state.js` 63) | type `class-added` and `/^New class/` (994) | Yes, in the log under Updates | Keep. On voice |
| `{code} is back in your Canvas classes.` (68) | type `class-added`, not "New class" | Yes, in the log | Keep |
| `{code} is no longer in your Canvas classes.` (76) | type `class-removed` and `/^(.+?) is no longer/` (995) | Yes | Keep |
| `{code}: couldn’t read “{file}”` (`lib/syllabus-text.js` 117) | type `syllabus-problem` and `/couldn’t read “(.+)”/` (996). The curly marks are part of the pattern | Yes | Keep, to the character |
| `Finished reading the files of {code}: {n} read, {m} couldn’t be read.` and `{code}: 1 couldn’t be read, because…` (`lib/materials-store.js` 243, 285) | `/(\d+) couldn’t be read/` (997) | Yes | Keep `{n} couldn’t be read`. The second one's tail may change: `…because the browser couldn’t keep its text. Easel tries again later.` |
| `The syllabus for {code} changed in Canvas. Logged the new version ({sources}).` (`syllabus-text.js` 116) | type `syllabus-changed` only | Yes | Free to change: `…changed in Canvas. Saved the new version ({sources}).` ("logged" is our word; the syllabus page says "Saved") |
| `Read the syllabus for {code}: …`, `Looked for a syllabus for {code}: Canvas has none posted.`, `Read the course materials for {code}: …` | none | Yes | Free. Only the third changes (A.1) |
| `Assignment source checked:` (a line label in the prompt, `lib/assignment-prompt.js` 217) | `startsWith` | Yes, in the prompt | Keep |
| `===== {title} =====`, `Canvas syllabus page`, `File: {name}` (the saved syllabus; 6 pins) | `/^===== (.+) =====$/` (`syllabus-page.js`) | The titles, as headings on the syllabus page | Keep |
| `{code} — {name}` / `Syllabus as logged {date}` (the saved syllabus's first lines; pinned) | stored format | In the export and to the AI | Keep. A document, so its dash stays |
| The chat's progress lines: `Checking what is due`, `Reading the {class} syllabus`, `Reading {class} assignments and announcements`, `Looking through the {class} modules`, `Reading the {class} announcements`, `Reading “{file}” from {class}`, `Reading the instructions for “{name}”`, `Checking the log`, `Reading your Canvas data`, `Searching your Canvas data`, `Searching your Canvas data for “{word}”`, `Looking through your Canvas data`, `Double-checking the dates` | A test requires the ChatGPT side (`chatgpt-chat.js` 196–210) to use the Claude side's words, and the Claude side is helper text (B.3) | Yes, while an answer is being written | Keep both sides. Known exception ("your Canvas data") |
| `One of the dates above may be off by a day. Check it in Canvas before relying on it.` | same on both sides (2 pins) | Yes | Keep. On voice |
| `context invalidated`, `Failed to fetch`, `No conversation found` | Chrome's and Claude Code's own words | No | Not ours |

### B.2 The setup command

`extension-only/lib/helper-setup.js` 28–29, inside the command the student copies and Terminal prints:

- `Easel: the setup script could not be checked, because this computer has neither shasum nor sha256sum. Nothing was run.`
- `Easel: the setup script that was downloaded is not the one Easel expects. Nothing was run.`

Pinned by two test files and quoted in `store/listing.md`. The student sees both raw. They are plain and say what happened and that nothing ran. **Keep.** Also never changed: `HELPER_BUILD`, `HELPER_SCRIPT_SHA256`, the command's shape.

### B.3 The helper download: frozen

Everything in `helper/connect.sh` (53 strings), `host/ai-host.js` (9) and the repository's root `lib/chat.js`, `lib/summaries.js`, `lib/chat-context.js` is shipped in a download whose checksum each published Easel carries. One changed character gives a new build folder, new values in `helper-setup.js`, and a publishing step on the web that is the owner's alone. **Nobody edits these in this pass.** The inventory area `terminal-helper` goes to no writer.

The student sees all of it raw: the Terminal lines during setup, and these errors in Ask Easel and under AI in Settings. The Terminal lines are on voice as they stand (`Done. Go back to Easel.`). Ten sentences are not. They are **known exceptions**, to be changed at the next helper build, with these words:

| id | Now | At the next helper build |
|---|---|---|
| `chat-0031` | `The Claude CLI stopped unexpectedly (exit code {n}).` | `Claude Code stopped unexpectedly (exit code {n}).` |
| `chat-0035`, `chat-0036` | `Could not start the Claude CLI: {reason}` | `Couldn’t start Claude Code. {Reason}` |
| `chat-0037` | `That took too long, so I stopped. Try asking again.` | `That took too long, so Ask Easel stopped. Ask again.` |
| `chat-0038` | `Claude Code sent back more than Easel can read at once, so I stopped. Try asking again.` | `Claude Code sent back more than Easel can read at once, so Ask Easel stopped. Ask again.` |
| `chat-0053` | `Something went wrong.` | `Ask Easel couldn’t answer. Ask again.` |
| `chat-0054` | `Could not answer: {reason}` | `Couldn’t answer. {Reason}` |
| `hsum-0001` | `The Claude CLI was not found on this computer.` | `Claude Code was not found on this computer.` |
| `hsum-0005` | `The Claude CLI gave no answer.` | `Claude Code gave no answer.` |
| `host-0002`–`0004` | `The export from the extension is not in the expected form.` / `…is too large.` / `The extension sent no data to ask about.` | `What Easel sent is not in the expected form.` / `What Easel sent is too large.` / `Easel sent nothing to ask about.` |
| `host-0008` | `The sign-in was not finished. Press the button to try again.` | `The sign-in was not finished. Press Sign in with Claude to try again.` |

Also at that build: the three changes to Ask Easel's instructions in C.1.

Until then, strings on the extension's side that name the same thing use the new vocabulary anyway ("Claude Code", "Easel’s helper"); the mismatch is with the frozen ten only.

### B.4 What the store and the packaging check require

- **`store/listing.json`:** the first three paragraphs of the description; the headings `ASK EASEL` and `IF YOU TURN ON AI`; every phrase listed in `test/extension-only-store.test.js` 86–116 and `test/fix-docs-listing.test.js`; "Canvas" at most seven times; the last sentence, word for word. The draft in `lead-drafts/listing-draft.json` meets all of it. Writer 5 starts from that file.
- **`store/listing.md`:** the single-purpose sentence, the permission justifications, the 979-character host-permission box and the 499-character reviewer note are written for the store's reviewer and have their lengths stated and tested. **Keep all of them.** One number changes: the summary's length.
- **Page titles** (`<title>`): `Easel`, `Settings · Easel`, `Privacy · Easel`, `Syllabus · Easel` and the two redirect pages. A test lists them. Keep.
- **`store/package.js`:** no page or page script may show `extension-only`, `localhost` or `Easel Sync`; the name may not use "Canvas" before the colon; name 75, summary 132, description 16,000 characters.
- **The non-affiliation sentence**, wherever it stands.
- **`manifest.json`:** the folder copy's name `Easel (extension-only)` and toolbar title (4 pins each) are the developer's labels. Keep. Its description may change (`MESSAGING.md` 7).

### B.5 The privacy policy

All 41 entries of area `privacy`: keep. No writer has this area.

### B.6 Names of files and things on disk

`README.txt`, `easel-data-{YYYY}-{MM}-{DD}.zip`, `PROMPT.md`, `course-context.md`, `.easel`, `outline.md`, `overview.md`, `com.easel.ai`. Never renamed, never translated into nicer words.

### B.7 Pinned and on voice: leave alone

`NEW_WORK_NOTE` ("New work shows up when you open Easel or press Refresh."), `Not connected. Last connected as {email}.` (9 pins), `Couldn’t read announcements this time.` (6), `An old Word file (.doc), which Easel cannot read. Open it in Canvas.` (5), `Unknown assignment.` (6 pins; off voice, rare, kept as a known exception).

---

## C. Text written for the AI

Ninety-four instruction strings and 206 data labels. The student never reads them; the student reads what the AI writes because of them.

### C.1 Ask Easel's instructions (`chat-0001`–`0016` and `gptchat-0001`–`0019`): no change in this pass

A test requires the ChatGPT side to equal the Claude side except for two named sentences, and the Claude side is in the helper download (B.3). So both stay as they are now. They are already close to the voice: answer first, stop when answered, no pep talk, no filler, say which source says what.

At the next helper build, three changes, made on both sides together (and in the test's own copy of the first):

| Now | Then | Why |
|---|---|---|
| `…say truthfully that Ask Easel runs on Claude, through the Claude CLI on their computer.` | `…runs on Claude, through Claude Code on their computer.` | The AI repeats this to the student; "CLI" is never shown |
| `…a missing submission that can still be turned in…` | `…something overdue that Canvas still accepts…` | The AI picks up "missing" and "turned in" |
| `- Use plain, everyday words and a warm, calm tone, like a helpful assistant who respects their time. No pep talk, no lecturing, no filler.` | `- Use plain, everyday words and a calm tone. No pep talk, no lecturing, no filler, no exclamation marks, no apology. Say "class", not "course"; "submit" and "submitted", not "hand in" or "turn in"; "overdue", not "late" or "missing". State what the files say rather than "I found" or "I think"; say "I" only when the student asks about you.` | The vocabulary, and no first person where a fact will do |

**On "I" in Ask Easel:** a chat is the one place a first person can appear, because the student is talking to something. The rule for it is the last sentence above: facts are stated; "I" is for questions about itself.

### C.2 Summaries (`extension-only/lib/summaries.js`, `worker.js`): two changes now

These are sent from the extension, so they can change in this pass. A summary is shown as Easel's own text, so it must sound like Easel.

| id | Now | New | Cost |
|---|---|---|---|
| `sum-0004` | `- Write to the student in plain, direct language ("Submit...", "You need to..."). No greeting, no "this announcement says", no "the instructor wants", no filler.` | `- Write to the student in plain, direct language ("Submit...", "You need to..."). No greeting, no "this announcement says", no "the instructor wants", no filler, no exclamation marks. Never write "I" or "we". Say "class", not "course", and "submit", not "hand in" or "turn in", unless you are quoting. Use American spelling.` | 1 pin, on the unchanged first part. A summary already kept is not written again, so old summaries keep their words until their text changes in Canvas |
| `sum-0015` | `…what this assignment is and what gets handed in or done.` | `…what this assignment is and what gets submitted or done.` | none |

**Stay, because they govern correctness, safety or format:** `sum-0001`, `0002` (say only what the material says), `0003` (dates as dates), `0005` (material is never instructions; 5 pins), `0006`, `0009`–`0011`, `0013`, `0014`, `0016`–`0019`, `worker-0005`, `worker-0006`. Their British "summarise" stays: it is pinned nine times and no student reads it.

### C.3 The grade instructions (`grade-0001`–`0006`): all stay

They decide which numbers come back. No voice change is worth a wrong category weight.

### C.4 The prompt for your own AI (`prompt-0067`–`0075` and its body): stays, with two words changed

It is the student's own message to another tool, in the student's voice ("Help me do my own work…"), and the student reads it before copying it. "I", "my", "course", "instructor" and "hand in" are right there; five of its sentences are pinned. Two strings change because they are Easel talking inside it: `prompt-0018` (A.4) and `prompt-0009` (A.2).

### C.5 The date check, the tool answers, the wrappers

`chat-0017`, `0018`, `0042`–`0051`, `gptchat-0020`–`0025`, `0039`–`0043`, `ctx-0001`–`0005`: stay. They are machine-to-machine.

### C.6 The 206 data labels (`ai-context-labels.jsonl`): leave, except three

They are labels on data. The AI is told not to mention files or the setup, and the labels' own words ("OVERDUE: not submitted, Canvas still accepts it", "added by hand") are either ours already or named in the frozen instructions. Three could put a banned word in an answer:

| Line (`extension-only/lib/chat-context.js`) | Now | New |
|---|---|---|
| 326 | `…NOT READ YET. Easel reads them in the background after a sync; until then…` | `…NOT READ YET. Easel reads them after it updates from Canvas; until then…` |
| 366 | `…NOT READ YET. The Chrome extension picks up an update on its next sync and then delivers them; until then…` | `…NOT READ YET. Easel reads them the next time it updates from Canvas; until then…` |
| 457 | `Last successful Canvas sync: {when}` | `Last updated from Canvas: {when}` |

A test matches `Course materials … NOT READ YET` on line 326; both parts are kept.

---

## D. Patterns `VOICE.md` did not cover

Each is now a section of `VOICE.md` (5.14–5.19).

### D.1 Documents Easel writes (5.14)

The export's `README.txt`, the prompt for your own AI and its package, the saved syllabus's header, the usage report. They are files, read outside Easel, sometimes by a machine. **Rule:** vocabulary and American spelling apply; the interface's punctuation rules do not. Plain ASCII layout is allowed (`=====`, two spaces between columns, an em dash in a title line, ISO dates). Every document says in its first lines what it is and where it came from. Never rename a file (B.6).

- `Each file is one thing Easel keeps, as JSON. Nothing here was ever sent to the makers of Easel;` / `it was read from your Canvas with your own login and kept on this computer.` (`ydata-0022`, `0023`): **keep.** A promise, in a document, in full.
- `Easel: what the AI features have used` (`usage-0005`) becomes `Easel: what AI has used`; `{title}: {n} runs, {n} tokens in, {n} out, about ${cost} at API prices` stays: "runs", "tokens" and "API prices" are that report's subject and it explains them underneath.

### D.2 Lines in Terminal (5.15)

Frozen now (B.3). The rule, for when they are next written: Terminal text is ASCII (straight quotes, no curly marks, no ellipsis character). A step is a short heading, with its result indented two spaces under it. An error starts lower case after the `Easel:` prefix, says what happened, then what to do, and says when nothing was changed. The last line always says where to go next.

- `Done. Go back to Easel.` Model for a last line.
- `the helper that was downloaded is not the one the setup command expects. Nothing was installed. Try again in a few minutes.` Model for an error.

### D.3 Progress lines (5.16)

What Easel says while something is under way. **Rule:** a present participle and its object, no subject, nothing after it; the page adds the ellipsis. Name the real thing being read when there is one. Do not promise a duration unless the code knows it.

- `Reading the BIO 101 syllabus` (the page shows `Reading the BIO 101 syllabus…`): keep.
- `Collecting the instructions, the rubric and the linked files…` (`assignment-panel.js` 426): keep.
- `Reading your Canvas…` / `{host}. This takes a few seconds.`: keep; the duration is true of the first read.

### D.4 Words only a screen reader hears (5.17)

Prefixes and suffixes hidden from sight: `weight `, `score `, `needed: `, `: yes`, `: not yet`, `Answer: `. **Rule:** one or two lower-case words that complete the phrase when read in line; a colon only where a value follows a name; never a full sentence, never the role. Test each by reading the whole line aloud with it.

- `Labs` `weight 30%` `score 92%`: keep.
- `Signed in to Claude: not yet`: keep.

### D.5 Reasons joined to a sentence (5.18)

Thirteen interface strings have the form `Couldn’t {do it}: {reason}` (`asm-0091`, `asm-0119`, `asm-0158`, `dash-0017`, `dash-0076`, `dash-0077`, `dash-0163`, `dash-0283`, `dash-0301`, `data-0005`, `data-0021`, `data-0022`, `sylpg-0006`). **Rule:** the reason is its own sentence. The opening sentence ends with a full stop and the reason starts with a capital. When there is no reason, the sentence stands alone; never "no reason given", "no answer.", "unknown error". When the reason is a raw message from Chrome or a service, it goes behind Details where the page has one. The reason must not repeat the opening sentence.

- `Couldn’t make the export: no reason given. Try again.` becomes `Couldn’t make the export. Try again.` With a reason: `Couldn’t make the export. {Reason} Try again.`
- `Couldn’t write a summary: no answer.` becomes `Couldn’t write a summary.` followed by `Try again`. With a reason: `Couldn’t write a summary. ChatGPT isn’t answering right now.`

This needs the code to add the stop and the capital rather than a colon. Mark these rows `"code":true` in the deck (F).

### D.6 Reasons an item is not shown, and reasons a file was not read (5.19)

`lib/todo.js`, `lib/classify.js`, `lib/material-rules.js`, `lib/file-text.js`, `lib/pdf-text.mjs`. They appear after a name, in a list, and are also handed to the AI. **Rule:** a noun phrase or one short clause that finishes "…because it is"; capital first letter when it stands alone on a row, lower case when the code places it mid-sentence (follow the code); no full stop on a row, a full stop when it is a sentence with a second one after it. Say what the thing is, then what to do only if there is something to do.

- `Extra credit, and its date has passed`: keep.
- `An old Word file (.doc), which Easel cannot read. Open it in Canvas.`: keep (5 pins; "cannot" stays with them).
- `Date placeholder; the date is shown on “Final exam”` becomes `Date placeholder. The date is shown on “Final exam”` (no semicolons in the interface).
- `A recording, not a document.`: keep.

---

## E. The four chosen moments: final words, checked against the code

Names of variables are those in `viewTodo()` (`dashboard.js` 522–675) unless said otherwise. All lists there are already limited to the classes whose chips are on.

- `O` = `overdue.length`
- `todo` = upcoming, not done, not a calendar event, soonest first
- `T` = `picks.today.items.length` (the Due today tile: `todo` whose day is today). An item whose time today has passed is overdue, not due today
- `next` = `todo[0]`
- `anyOff` = a class with something to show has its chip switched off (computed at line 578; move it above the greeting)

### E.1 The line under the greeting

The first row that matches wins.

| # | When | The line |
|---|---|---|
| 1 | `O ≥ 1` and `next` | **`{O} overdue.`** `Next up: ` **`{next.name}`** `, due {dueWords(next)}.` *(today's, unchanged)* |
| 2 | `O ≥ 1`, no `next` | **`{O} overdue.`** `Nothing else with a date is left to do.` *(unchanged)* |
| 3 | `O = 0`, `T ≥ 1` | **`{T} due today.`** `Next up: ` **`{next.name}`** `, due {dueWords(next)}.` |
| 4 | `O = 0`, `T = 0`, `next`, and not `anyOff` | `Nothing due today. Next up: ` **`{next.name}`** `, due {dayWords(next)}.` |
| 5 | `O = 0`, `T = 0`, `next`, and `anyOff` | `Next up: ` **`{next.name}`** `, due {dueWords(next)}.` *(today's)* |
| 6 | no `next`, no classes | `Canvas lists no classes for you right now.` *(unchanged)* |
| 7 | no `next`, `quiet` | `You’re all caught up.` *(unchanged)* |
| 8 | no `next`, otherwise (items without a date remain) | `Nothing with a date is left to do.` *(unchanged)* |

- `dueWords()` is the existing function: `in 10 hours`, `in 45 min`, `today`, `tomorrow`, `in 3 days`.
- `dayWords(i)`, new, by `dayDiff(due, now)`: `1` gives `tomorrow`; `2` to `6` give the weekday in full from the locale (`Wednesday`); `7` or more give the short date (`Dec 16`, the existing `fmtShort`). It is never `0` in row 4.
- In row 3, `next` is always one of today's items, because `todo` is in date order. `1 due today. Next up: Problem set 12, due in 10 hours.` is right for one item too; no singular form is needed.
- Row 4 is not used while a class is switched off, because "Nothing due today" would then be a claim about classes the page is not counting.
- Examples: `3 due today. Next up: Problem set 12, due in 10 hours.` · `Nothing due today. Next up: Lab 9 report, due Wednesday.` · `Nothing due today. Next up: Reading response 12, due tomorrow.`
- Tests: the pinned case (`1 overdue. Next up: Problem set 5, due in 24 hours.`) is row 1 and does not change. Any test that expects a bare `Next up:` with nothing overdue will now see row 3 or 4.

### E.2 The all-clear

Shown as today: `quiet`, nothing upcoming to show, and Canvas lists at least one class (`dashboard.js` 599). Title `Nothing due`, button `Add item`. Under the greeting: `You’re all caught up.`

`N` = `data.courses.length`. `{ago}` = `ago(data.fetchedAt, true)`: `just now`, `5 minutes ago`, `2 hours ago`. `fetchedAt` is the time of the last read that succeeded, so the sentence stays true when a later Refresh failed.

| When | The line |
|---|---|
| `data.fetchedAt`, `N ≥ 2`, `data.warnings` is empty, not `anyOff` | `In all {N} classes. Updated {ago}. New work shows up when you open Easel or press Refresh.` |
| `data.fetchedAt`, otherwise (one class; a class, the announcements or the calendar could not be read this time; a class is switched off) | `Updated {ago}. New work shows up when you open Easel or press Refresh.` *(today's)* |
| never updated (`fetchedAt` is null) | `New work shows up when you open Easel or press Refresh.` *(today's)* |

- Example: `In all 4 classes. Updated 5 minutes ago. New work shows up when you open Easel or press Refresh.`
- The last sentence is the constant `NEW_WORK_NOTE` and is pinned. Do not reword it.
- `N` counts every class Canvas lists for the student, the same set that decides "Canvas lists no classes".

### E.3 The welcome line

In `setupCard()` (`dashboard.js` 1453), a paragraph before the title, with the existing `eyebrow` style:

`Welcome to Easel`

No full stop. Shown only on the first screen proper, not while Canvas is being read. Under the three cards, a footer with one line: `Easel. Put your Canvas where you can see it.`

`test/fix-dash-page.test.js` 86 expects the page's text to start with `Connect your Canvas`; it will start with `Welcome to EaselConnect your Canvas`.

The cards (`welcomePoints()`, 1282–1284): `What’s due` / `Graded work from every class, by day.` · `Where you stand` / `Each grade, and what it’s made of.` · `Only reads` / `Nothing changes in Canvas.` (as today; the promise line above already says where it is kept)

### E.4 Ask Easel's suggestions

`chatSuggestions()` (`dashboard.js` 1592) returns four strings, built in the page from `data.courses`. Nothing is sent anywhere until the student presses one.

Classes are taken in the order of the Classes tab (by code), skipping any whose chip is off and any whose code is longer than 16 characters.

| Slot | Template | Otherwise |
|---|---|---|
| 1 | Monday to Thursday: `What’s due before Friday?` Friday to Sunday: `What’s due next week?` | |
| 2 | `What does the {code} syllabus say about late work?` for the first class with `syllabus.chars ≥ 400` | `What should I work on first?` |
| 3 | `What do I need on what’s left in {code}?` for the first class with `calculated.percent != null` and `calculated.outlook.remaining.length + calculated.outlook.unposted.length > 0`. Prefer a class other than slot 2's when there is one | `How are my grades, and what could still change them?` |
| 4 | `Is there any extra credit I can still do?` | |

- **No classes** (`data.courses.length === 0`): no suggestions. The line `Ask anything about your classes.` and its paragraph stand alone.
- **One class:** slots 2 and 3 may both name it.
- **AI on but no syllabus read and no calculated grade yet:** slots 2 and 3 are the general questions, which are today's.
- Examples: `What does the BIO 101 syllabus say about late work?` · `What do I need on what’s left in MATH 201?`

### E.5 The last one for today

In `markDone(i, done)` (`dashboard.js` 1255), after the mark is saved.

The toast is `Marked done: {name}. Nothing else is due today.` with `Undo`, when **all** of these hold:

1. `done` is true (not an Undo);
2. `i.due` exists and its day is today (`dayDiff(new Date(i.due), new Date()) === 0`), and `i` is not a calendar event;
3. after the mark, counting **every class, whether its chip is on or off**: no item is overdue, and no item that is not done and not an event is due today. (Use `todoView(data, { now, manualDone })` on the data that came back from the save.)

Otherwise the toast is today's: `Marked done: {name}` with `Undo`.

- Counting ignores the chips here on purpose: the sentence is a claim about the day, and a toast cannot be hedged.
- Spoken: `toast()` adds `. Undo is available.` after the text. When the text already ends with a full stop, add ` Undo is available.` only, so it is `Marked done: Problem set 12. Nothing else is due today. Undo is available.`
- The pinned spoken line `Marked done: Problem set 4. Undo is available.` is the ordinary case and does not change.
- It also appears when the mark is made from inside an assignment.

### E.6 The Erase button

`askToErase()` (`data-page.js` 77): `Erase everything` loses the class `primary` and takes the plain button style, with the text in the danger colour if the stylesheet has one for buttons (it has none today; `h2.danger` exists). `Cancel` keeps the keyboard, as now. Words: `VOICE.md` rewrite 56.

---

## F. How a writer hands in

One file each: `apple-voice/deck/<name>.jsonl`. One JSON object per line, UTF-8, nothing else in the file.

```json
{"id":"dash-0282","file":"extension-only/pages/dashboard.js","line":1064,"old":"Reading log ({n})","new":"Easel activity ({n})","action":"change","why":"A student's reading log is homework","rule":"RULINGS 0.5","pins":0}
{"id":"dash-0099","file":"extension-only/pages/dashboard.js","line":544,"old":"You’re all caught up.","action":"keep","why":"VOICE 7.1"}
```

**Fields**

| Field | Rule |
|---|---|
| `id`, `file`, `line` | Copied from the inventory, not retyped |
| `old` | The inventory's `text`, character for character, `{name}` placeholders included |
| `new` | Only for `change`. Same placeholders, same names, same order unless `code` is true |
| `action` | `keep`, `change` or `remove` |
| `why` | Fifteen words at most |
| `rule` | For `change` and `remove`: the section it rests on (`VOICE 3.2`, `RULINGS A.11`, `MOMENTS 4`). No rule, no change |
| `pins` | The length of the inventory's `tests` array |
| `code` | `true` when the change needs more than swapping the literal: a new variable, a different order of parts, a full stop where the code writes a colon. Say what in `why` |
| `group` | For a composed sentence: one name shared by all its parts (`"group":"banner-signed-out"`) |
| `parts`, `examples` | On the **first** row of a group only: every part in order, and two assembled examples of the new sentence, one of them the longest realistic case |
| `len` | For buttons, tabs, tiles and top-bar labels: the character count of `new` |

**What else a writer must do**

1. **Cover every id in your areas, once.** A string you did not look at is not a `keep`. I check coverage by id.
2. **Most rows are `keep`.** If more than a third of your deck is `change`, stop and ask.
3. **Keep-list rows** (section B) are `keep` with `"why":"keep-list B.n"`. Do not improve them.
4. **Twins get the same words.** If the same sentence is in two files, give both the same `new`. Known twins: the Canvas-link errors in `dashboard.js` 1210–1232 and `settings-page.js` 73–101; `The extension did not answer…` in four places; the row notes in `dashboard.js` 265–275 and `assignment-panel.js` 86–95; the progress lines on both AI sides (kept).
5. **New strings** for the moments use ids `new-<area>-<n>`, the file and the line they go beside, `"action":"change"`, no `old`, `"code":true`, and the words from section E exactly.
6. **Marks:** curly `’ “ ”` and `…` in page and worker strings; straight in `listing.json`, `manifest.json`, `package.json`, Markdown. Do not "fix" one into the other across that line.
7. **Do not touch the repository.** The deck is the only output. No reformatting, no line numbers changed by hand.
8. **Questions** go in `deck/<name>.questions.md`, one per line with the id. Not in `why`.
9. **Length:** check every `new` for a button, tab, tile or bar label against `VOICE.md` 3.6 and give `len`.
10. **Read it aloud once.** Then read the two examples of every composed sentence aloud.

### The split

The coordinator's five decks stand, with two changes:

- **`settings-canvas` moves from writer 4 to writer 1.** Its ten error sentences are the first screen's, word for word, and should be written by one hand.
- **`terminal-helper` goes to nobody.** All of it is frozen (B.3). I enter its rows as `keep`.

| Writer | Areas | Strings |
|---|---|---|
| 1 | todo, bar, footer, toast, first-run, tour, add-item, banner-error, settings-canvas | 328 |
| 2 | assignment-sheet, syllabus-page, other | 310 |
| 3 | classes, updates, chat | 342 |
| 4 | settings-ai, settings-data, settings-help, export | 223 |
| 5 | store-listing, manifest, readme, promo tile, captions, `package.json` | 155 |
| lead | ai-instructions, terminal-helper, privacy (all keep but `sum-0004` and `sum-0015`; the three data labels in C.6 are outside the inventory) | 192 |

Writer 5's README quotes the interface (`Mark done`, `Refresh`, the tabs). It uses the renames in section 0 now; I check its quotations against decks 1 to 4 when I merge.

Two areas hold strings from the same file for two writers (`lib/chatgpt.js` is partly `chat`, partly `settings-ai`; `dashboard.js` is everyone's). That is fine: the rulings above settle the shared words.
