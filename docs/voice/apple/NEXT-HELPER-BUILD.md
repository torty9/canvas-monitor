# The next helper build: the words to change with it

2026-12-19. For whoever does the next build of the helper. **Nothing was changed.** This is a list to work from.

The helper for Claude is a download, and every published Easel carries the checksum of its setup script. One changed character in `helper/connect.sh`, `host/ai-host.js` or the repository's root `lib/chat.js`, `lib/summaries.js`, `lib/chat-context.js` gives a new build folder, two new values in `extension-only/lib/helper-setup.js`, and a publishing step that is the owner's (`store/listing.md`, "When the helper changes"). So these words wait for a build. The build in use today is `d8c2930c73df`.

Held against `APPLE.md` (sections 3, 4 and 7), `VOICE.md` 5.15 and 5.16, and `RULINGS.md` B.3 and C.

**Counts.** 39 strings a student reads get new wording (17 in Terminal, 16 errors, 6 progress lines), with 1 more that is optional. One of the 16 errors (E13) was made by another writer while this list was being written. 12 lines of instruction to the AI change (7 for Ask Easel, made on both sides; 2 for summaries; 3 labels on the data), with 2 more that are optional.

---

## 0. What needs a build, and what does not

| File | In the download? | So |
|---|---|---|
| `helper/connect.sh` | Yes | Waits for the build |
| `host/ai-host.js` | Yes | Waits for the build |
| `lib/chat.js` (top of the repository) | Yes | Waits for the build |
| `lib/summaries.js` (top of the repository) | Yes | Waits for the build |
| `lib/chat-context.js` (top of the repository) | Yes | No words in it. Nothing to change |
| `extension-only/lib/chatgpt-chat.js` | No, but a test requires its instructions to equal those in `lib/chat.js` | Its instructions wait for the build. Its two error sentences and its progress lines could go alone, but then Claude and ChatGPT would show different words for the same thing. Change them together |
| `extension-only/lib/summaries.js` | No. The extension sends these instructions to the helper with each request (`host/ai-host.js` 212) | **Needs no build.** Sections 5.2 and E16 can go with any upload of Easel. A summary already kept is not written again, so old summaries keep their words until their text changes in Canvas |
| `extension-only/lib/chat-context.js` | No | **Needs no build.** Section 5.3 can go with any upload. The labels the helper's instructions quote (`"text: <path>"`, `"no text"`, `"marked done by the student"`, `"added by hand"`, `"Exam, review and study-guide material"`) are not touched |

Helpers already on a student's computer keep the old words until the student runs the setup command again. That is the same as with every build before.

---

## 1. Lines in Terminal (`helper/connect.sh`)

The student reads all of this raw, in Terminal, during setup. The rule for it is `VOICE.md` 5.15: plain ASCII, a step as a short heading with its result indented under it, an error that says what happened, then what to do, and says when nothing was changed. The last line says where to go next.

Two things are kept on purpose. **Negatives stay in full** ("could not", "does not", "is not"): the model lines in `VOICE.md` 5.15 are written that way, and a straight apostrophe inside a quoted shell string is a way to break the script. **The prefix `Easel could not finish:`** stays, with the reason in lower case after it.

| # | Line | Now | Proposed | Rule |
|---|---|---|---|---|
| K1 | 59 | A step's heading starts with `•` (`printf '\n• %s\n'`) | `printf '\n- %s\n'` | Terminal text is plain ASCII (`VOICE.md` 5.15). The bullet is the one character in the script's output that is not. No test names it |
| K2 | 152 | `this kind of processor (arm7) is not one Easel's helper runs on.` | `the helper does not run on this kind of processor (arm7).` | Say the thing first. The prefix already says "Easel" |
| K3 | 160 | `"abc" is not Easel's id. Copy the setup command from Easel's Settings again; it ends with 32 letters.` | `"abc" is not Easel's id. Copy the setup command again from Settings in Easel. It ends with 32 letters.` | No semicolon: two sentences. Settings by its name on screen (`APPLE.md` 3.3 and 3.7) |
| K4 | 164 | `the setup command is missing Easel's id at the end. Copy it from Easel's Settings again.` | `the setup command is missing Easel's id at the end. Copy it again from Settings in Easel.` | The same |
| K5 | 165 | `…has a quote, a dollar sign, a backtick, a backslash or a control character in it, and the helper cannot be set up there.` | `…has a quote, a dollar sign, a backtick, a backslash, or a control character in it, and the helper cannot be set up there.` | The serial comma (3.1) |
| K6 | 176 | `the helper could not be downloaded. Check the internet connection and run the setup command again.` | `the helper could not be downloaded. Check your internet connection, then run the setup command again.` | The fix as Apple and Easel's pages word it: "Check your internet connection…" (`APPLE.md` 4) |
| K7 | 180 | `the helper that was downloaded is incomplete. Nothing was installed.` | `the helper that was downloaded is incomplete. Nothing was installed. Try again in a few minutes.` | An error ends with what to do. The model line two lines above it does |
| K8 | 206 | `Node could not be downloaded. Check the internet connection and run the setup command again.` | `Node could not be downloaded. Check your internet connection, then run the setup command again.` | As K6 |
| K9 | 207 | `the copy of Node that was downloaded does not match what nodejs.org published. Nothing was installed.` | `the copy of Node that was downloaded does not match what nodejs.org published. Nothing was installed. Try again in a few minutes.` | As K7 |
| K10 | 224 | `Claude Code's installer could not be downloaded. Check the internet connection and run the setup command again.` | `the Claude Code installer could not be downloaded. Check your internet connection, then run the setup command again.` | No possessive on Claude Code (3.7). As K6 |
| K11 | 225 | `Claude Code's installer did not finish. See https://claude.com/claude-code, install it, then run the setup command again.` | `the Claude Code installer did not finish. Install Claude Code from https://claude.com/claude-code and run the setup command again.` | No possessive. Nothing glued to an address a student may copy: today a comma follows it |
| K12 | 226 | `Claude Code's installer finished, but Claude Code was not found afterwards. Open a new Terminal window and run the setup command again.` | `the Claude Code installer finished, but Claude Code was not found afterward. Open a new Terminal window and run the setup command again.` | No possessive. American spelling: "afterward" |
| K13 | 278, 279 | `  Claude Code is not signed in. Its sign-in page is opening in your browser:` / `  sign in there with your Claude account (your school's, if it gave you one).` | `  Claude Code is not signed in. The Claude sign-in page is opening in your browser.` / `  Sign in there with your Claude account, your school's if it gave you one.` | "The Claude sign-in page" (`APPLE.md` 7, last row). A colon does not join two sentences. No aside in parentheses. The second line now matches the sentence in Settings |
| K14 | 284 to 286 | `  The sign-in was not finished. That is fine: Easel's Settings has a` / `  "Sign in with Claude" button that does the same thing.` and the last line `Almost done. Finish signing in under AI in Easel's Settings.` | `  The sign-in was not finished. You can finish it in Easel.` and the last line `Almost done. Go back to Easel and click "Sign in with Claude" under AI in Settings.` | Fact, meaning, next step. The control by its name in quotation marks, with "click", and never "button" (3.2, 3.3). The last line says where to go and what to do there, once |
| K15 | 289, 290 | `  This Claude Code cannot say whether it is signed in. If Easel says it is not,` / `  run "claude" here once and sign in.` | `  This version of Claude Code cannot say whether it is signed in. If Easel says it is not,` / `  run "claude" here once and sign in.` | "This Claude Code" is not a thing |
| K16 | 291 | `Almost done. Go back to Easel to see if anything is left to do.` | `Almost done. Go back to Easel to see whether anything is left to do.` | "Whether" when there are two outcomes (3.4) |
| K17 | 137, 138 | `Claude Code itself is left as it is. It keeps its own history of your conversations` / `with Ask Easel, in its own folder (~/.claude); Easel does not touch that.` | `Claude Code itself is left as it is. It keeps its own history of your conversations` / `with Ask Easel in its own folder (~/.claude). Easel does not touch that folder.` | No semicolon: two sentences |

**Checked, and right as they are:** `Connecting Easel to Claude on this computer.` · `run the setup command as yourself, not as the administrator (root).` · `the setup command is for a Mac or a Linux computer.` · `the helper that was downloaded is not the one the setup command expects. Nothing was installed. Try again in a few minutes.` · the five step headings (`Easel's helper`, `Node, which runs the helper`, `Claude Code`, `Telling the browser about the helper`, `Your Claude account`) · `in {folder}` · `Easel's own copy is already here` · `using the one on this computer (v24.1.0)` · `downloading a private copy from nodejs.org (about 60 MB, used only by Easel's helper)` · `the copy of Node that was downloaded does not start on this computer.` · `already on this computer` · `not here yet: running Anthropic's installer` · `Connected to Chrome.` · `Claude Code is signed in` · `Extensions that may start Easel's helper:` · `To allow only one, run the setup command with --remove, then again with that one's id.` · `Done. Go back to Easel.` · the four lines of `--remove` (`Removed from this computer:` and its list, `Easel's helper was not on this computer. Nothing was removed.`).

The two sentences inside the setup command itself (`extension-only/lib/helper-setup.js` 28 and 29) are protocol (`RULINGS.md` B.2). They break no rule of `APPLE.md` and stay.

---

## 2. Errors the helper sends to Ask Easel and to Settings

Where the student sees them: an error from `lib/chat.js` appears in Ask Easel in place of the answer. An error from `lib/summaries.js` appears under a summary or a calculated grade, after the page's own opening ("Couldn’t write a summary."), and in Settings after "Test it". An error from the sign-in in `host/ai-host.js` appears under AI in Settings, below "Sign in with Claude".

These strings already use curly apostrophes and contractions where the last build touched them. The proposals bring the rest in line.

| # | Where | Now | Proposed | Rule |
|---|---|---|---|---|
| E1 | `host/ai-host.js` 198 (Settings) | `This helper is busy with something else.` | `Easel’s helper is busy. Try again in a moment.` | Its name (`VOICE.md` 4.1). An error ends with what to do |
| E2 | `host/ai-host.js` 205 (Settings) | `The sign-in was not finished. Press Sign in with Claude to try again.` | `The sign-in wasn’t finished. Click “Sign in with Claude” to try again.` | "Click" for a button; a name of two or more words in quotation marks (`APPLE.md` 3.2, 3.3 and 7). **This is the worker's sentence as it stood today** (`worker.js` 414). At the build, copy the worker's final sentence character for character |
| E3 | `host/ai-host.js` 277 (Ask Easel) | `The message from Easel is too large: the helper takes at most 64 MB at a time.` | `The message from Easel is too large. The helper takes at most 64 MB at a time.` | A colon does not join two sentences |
| E4 | `lib/chat.js` 208 (Ask Easel, summaries) | `Claude Code stopped unexpectedly (exit code 3).` | `Claude Code stopped unexpectedly.` with `Exit code 3.` as the `detail` | A number never sits in the sentence; it goes behind Details (`VOICE.md` 5.7, `APPLE.md` 3.10). **A code change of one line:** `failure()` returns `{ error, detail }` here as it does for its other cases. The pages already show a `detail` |
| E5 | `lib/chat.js` 209 (Ask Easel, summaries) | `Claude is overloaded right now. Wait a minute, then try again.` | `Claude isn’t responding right now. Try again in a minute.` | Software responds (`APPLE.md` 3.6 and 7). The ChatGPT side says `ChatGPT isn’t responding right now. Try again in a minute.` for the same case |
| E6 | `lib/chat.js` 211 (Ask Easel, summaries) | `Your Claude plan’s usage limit has been reached for now. Try again once it resets.` | `Your Claude plan’s usage limit has been reached for now. Try again after it resets.` | "Once" meaning "after" (3.4) |
| E7 | `lib/chat.js` 214 (Ask Easel, summaries) | `Claude Code is not signed in. Sign in under AI in Easel’s Settings, then try again.` | `Claude Code is signed out. Open Settings and sign in to Claude again.` | One wording everywhere: this is the worker's sentence for the same state (`worker.js` 485). No "Easel’s Settings" inside Easel |
| E8 | `lib/chat.js` 386 and `extension-only/lib/chatgpt-chat.js` 226 (Ask Easel) | `Type a question first.` | `Enter a question first.` | "Enter" for putting in information (3.2), as `Type a percentage…` became `Enter a percentage…` (7) |
| E9 | `lib/chat.js` 389 (Ask Easel) | `Claude Code was not found on this computer. Run the setup command from Easel’s Settings again, then ask again.` | `Claude Code wasn’t found on this computer. Open Settings to set it up again.` | One wording everywhere: the worker's sentence as it stood today (`worker.js` 484) |
| E10 | `lib/chat.js` 391 (Ask Easel) | `Still answering an earlier question. Give it a moment.` | `Still answering an earlier question. Ask again in a moment.` | "Give it a moment" is an idiom. The fix names the action (`APPLE.md` 3.4 and 4) |
| E11 | `lib/summaries.js` 70 (summaries, Settings) | `Claude Code gave no answer.` | `Claude Code didn’t respond.` | `APPLE.md` 7, word for word. The worker says this today (`worker.js` 250 and 458) |
| E12 | `lib/summaries.js` 72 (summaries) | `The answer came back in a form that could not be read.` | `Claude Code responded in a form Easel couldn’t read.` | Software responds; "answer" is for what Ask Easel gives (3.6). The ChatGPT side says `ChatGPT responded in a form Easel couldn’t read.` today |
| E13 | `extension-only/lib/chatgpt-chat.js` 282 (Ask Easel) | `ChatGPT gave no answer. Ask again.` | `ChatGPT didn’t respond. Ask again.` | As E11. **Already made:** another writer changed this line to exactly these words in the working tree on 2026-12-19, since it is not in the download. Listed so the build checks that it stayed |
| E14 | `host/ai-host.js` 197 and `lib/summaries.js` 35 (Settings, summaries) | `Claude Code was not found on this computer.` | `Claude Code wasn’t found on this computer.` | The same words as E9 and the worker |
| E15 | `host/ai-host.js` 178 (Ask Easel) | `What Easel sent is not in the expected form.` | `What Easel sent isn’t in the expected form.` | Contractions, like the helper's other sentences since the last build. Low priority: it guards Easel's own data and is rarely seen |
| E16 | `extension-only/lib/summaries.js` 89 (summaries) | `The answer came back in a form that couldn’t be read.` | `AI responded in a form Easel couldn’t read.` | As E12. **Needs no build.** Rarely seen: both askers check the form before this line can |
| E17 *(optional)* | `lib/chat.js` 235 and 313 (Ask Easel, summaries) | `Couldn’t start Claude Code. Spawn /usr/local/bin/claude ENOENT.` | `Couldn’t start Claude Code. Open Settings to set it up again.` with the raw reason as the `detail` | A raw message from the system belongs behind Details (`VOICE.md` 5.18). A code change of a few lines in `runTurn` |

**Checked, and right as they are:** `The sign-in was stopped.` · `What Easel sent is too large.` · `Easel sent nothing to ask about.` · `That took too long, so Ask Easel stopped. Ask again.` · `Claude Code sent back more than Easel can read at once, so Ask Easel stopped. Ask again.` · `Ask Easel couldn’t answer. Ask again.` · `Couldn’t answer. {Reason}` · `The summary was stopped.` · `One of the dates above may be off by a day. Check it in Canvas before relying on it.` (kept on both sides, `RULINGS.md` B.1).

Not read by a student, so not listed: `not understood` (protocol) and `The helper will not delete {folder}: it is not a folder of its own.` (the page says its own sentence in its place).

---

## 3. Progress lines while an answer is written

Shown in Ask Easel with an ellipsis after them, by `toolLabel` in `lib/chat.js` (148 to 174) and its copy in `extension-only/lib/chatgpt-chat.js` (192 to 213). The rule is `APPLE.md` 3.9: say what is really happening.

| # | Now | Proposed | Rule |
|---|---|---|---|
| G1 | `Checking what is due` | `Checking what’s due` | Contractions are the voice. The first page's card says "What’s due" |
| G2 | `Checking the log` | `Checking what changed in your classes` | "The log" names nothing a student has seen. This file is the list under "What changed" on the Updates tab |
| G3 | `Reading your Canvas data` | `Reading your classes` | "Data" is Easel's word, not the student's. The heading over Ask Easel now says "Answers from your own classes". `RULINGS.md` B.1 kept "your Canvas data" only because both sides had to change at once, which a build allows |
| G4 | `Searching your Canvas data` | `Searching your classes` | As G3 |
| G5 | `Searching your Canvas data for “midterm”` | `Searching your classes for “midterm”` | As G3 |
| G6 | `Looking through your Canvas data` | `Looking through your classes` | As G3 |

**Checked, and right as they are:** `Reading the BIO 101 syllabus` (the model in `APPLE.md` 3.9) · `Reading BIO 101 assignments and announcements` · `Looking through the BIO 101 modules` · `Reading the BIO 101 announcements` · `Reading “study guide for final” from BIO 101` · `Reading the instructions for “lab report”` · `Double-checking the dates`.

**No test compares the two `toolLabel` functions with each other.** The ChatGPT side is held to written-out lines in `test/extension-only-chatgpt.test.js`; the Claude side is checked once, in `test/ai-helper.test.js` 180. So one side can be changed and the tests still pass. Change both by hand, and read them side by side.

---

## 4. Where the two sides differ today

Strings in the extension that the other writers' rules changed in this pass, beside the frozen text in the helper that says the same thing. The middle column is the frozen text with `APPLE.md` section 7 applied. The last column is what `worker.js` and the pages said on 2026-12-19 while the pass was still under way: **it is not final. At the build, read the extension's sentence again and copy it.**

| Frozen in the helper | By `APPLE.md` 7 the extension says | Seen in the working tree today |
|---|---|---|
| `The sign-in was not finished. Press Sign in with Claude to try again.` (`host/ai-host.js` 205) | `…Click “Sign in with Claude” to try again.` | `The sign-in wasn’t finished. Click “Sign in with Claude” to try again.` and `Easel’s helper stopped before the sign-in was finished. Click “Sign in with Claude” to try again.` (`worker.js` 414, 416) |
| `Claude Code gave no answer.` (`lib/summaries.js` 70) | `Claude Code didn’t respond.` | The same (`worker.js` 250, 458) |
| `Claude is overloaded right now. Wait a minute, then try again.` (`lib/chat.js` 209) | `Claude isn’t responding.` | The banner in Ask Easel: `Claude isn’t responding.` For ChatGPT: `ChatGPT isn’t responding right now. Try again in a minute.` |
| `Claude Code was not found on this computer. Run the setup command from Easel’s Settings again, then ask again.` (`lib/chat.js` 389) | No row in section 7. By 3.7, no "Easel’s Settings" | `Claude Code wasn’t found on this computer. Open Settings to set it up again.` (`worker.js` 484) |
| `Claude Code is not signed in. Sign in under AI in Easel’s Settings, then try again.` (`lib/chat.js` 214) | The same | `Claude Code is signed out. Open Settings and sign in to Claude again.` (`worker.js` 485) |
| `The answer came back in a form that could not be read.` (`lib/summaries.js` 72) | No row in section 7. By 3.6, software responds | `ChatGPT responded in a form Easel couldn’t read.` (`lib/chatgpt.js`) |
| `Type a question first.` (`lib/chat.js` 386, and its copy for ChatGPT) | `Enter a question first.`, as `Type a percentage…` became `Enter a percentage…` | Both still say `Type`: the copy for ChatGPT is frozen with it |
| `Its sign-in page is opening in your browser` (`helper/connect.sh` 278) | `the Claude sign-in page` | `The Claude sign-in page has opened in your browser.` (`pages/ai-page.js`) |
| `Easel's Settings has a "Sign in with Claude" button` (`helper/connect.sh` 284) | `Click “Sign in with Claude”` | The button is still named "Sign in with Claude". The name matches; the sentence shape does not |
| `Check the internet connection and run the setup command again.` (`helper/connect.sh` 176, 206, 224) | `Check your internet connection…` (`APPLE.md` 4) | `Couldn’t reach ChatGPT. Check your internet connection and try again.` (`lib/chatgpt.js`) |
| The progress lines with `your Canvas data` (both sides alike) | Not in section 7 | The heading over Ask Easel: `Answers from your own classes` |

What a student meets until the build: a page that says "Click “Sign in with Claude”" everywhere, and one error from the helper that still says "Press Sign in with Claude". The worker's own sentence is only the fallback for a helper that gives no reason.

Two that differ on purpose and stay: `That took too long, so Ask Easel stopped. Ask again.` (Claude, in Ask Easel) beside `That took too long, so Easel stopped. Try again.` (ChatGPT, which uses one sentence for summaries and questions).

---

## 5. What the AI is told about how to write

No student reads these lines. Every student reads what the AI writes because of them.

### 5.1 Ask Easel (`lib/chat.js` and `extension-only/lib/chatgpt-chat.js`, the same lines in both)

The instructions already ask for plain words, a calm tone, no exclamation marks, and Easel's vocabulary (class, submit, overdue). They say nothing about the serial comma, spelling, numbers, "click", the names of controls, or what to do when not sure. Each change below is one line.

Line numbers are `lib/chat.js` first, then `chatgpt-chat.js`.

**I1. The style line, re-punctuated and with one phrase more** (57 · 51). The line tells the AI not to write semicolons in I2, so it should not show it three.

Old:

```
- Use plain, everyday words and a calm tone. No pep talk, no lecturing, no filler, no exclamation marks, no apology. Say "class", not "course"; "submit" and "submitted", not "hand in" or "turn in"; "overdue", not "late" or "missing". State what the files say rather than "I found" or "I think"; say "I" only when the student asks about you.
```

New:

```
- Use plain, everyday words and a calm tone. No pep talk, no lecturing, no filler, no exclamation marks, no apology. Say "class", not "course". Say "submit" and "submitted", not "hand in" or "turn in". Say "overdue", not "late" or "missing". Say "the grade in Canvas", not "Canvas's grade". State what the files say rather than "I found" or "I think". Say "I" only when the student asks about you.
```

Rule: no possessive on Canvas (`APPLE.md` 3.7, `VOICE.md` 3.4).

**I2. A new line after it: spelling, the serial comma, no dashes.**

```
- Use American spelling. Put a comma before the "and" or "or" that ends a list of three or more ("assignments, grades, and announcements"). No em dashes and no semicolons. Write two sentences instead.
```

Rule: `APPLE.md` 3.1, `VOICE.md` 3.2 and 3.3.

**I3. A new line: numbers.**

```
- In a sentence, write the numbers one through nine as words and 10 and up as numerals ("three assignments", "12 assignments"). Always use numerals for points, scores, percentages, dates, times, and anything with a unit ("3 points", "85%"), and for every number in a sentence that has one of 10 or more. Write "more than 90", not "over 90".
```

Rule: `APPLE.md` 3.5. It does not touch the line that tells the AI to copy each weekday and date exactly as the files give it.

**I4. A new line: click, and the names on screen.**

```
- When you tell the student what to do on screen, say "click", never "press", "tap", "hit", or "click on". "Press" is only for a key on the keyboard. Name a tab, button, or link exactly as it is on screen. Easel's tabs are To Do, Classes, and Updates. A name of two or more words goes in quotation marks ("Mark done", "Add item", "Open in Canvas"). A one-word name takes none (Refresh, Settings). If you are not sure what something is called, say where it is instead.
```

Rule: `APPLE.md` 3.2 and 3.3. The names are the ones in `pages/dashboard.html` and `pages/assignment-panel.js` today. If a control is renamed, this line changes with it.

**I5. A new line: saying when it is not sure.**

```
- If you are not sure, say so in one plain sentence and say what to check in Canvas. This covers a source that is unclear, cut short, or silent on the question. Do not hedge what the files state plainly: no "it seems", "probably", or "I believe".
```

Rule: `APPLE.md` 3.11 and 4 ("The cause, when it is a guess: said as a possibility"). The instructions already say never to guess a date, score, weight or policy; this says what to write in its place.

**I6. One sentence in the line on grade questions** (47 · 41), so the AI does not learn "Canvas's" from its own instructions.

Old: `Canvas's current grade only reflects what has been graded so far.`

New: `The current grade in Canvas only reflects what has been graded so far.`

**I7. The line on grade math** (60 · 54).

Old:

```
- For grade math, state the number they need first, then the working briefly.
```

New:

```
- For grade math, state the number they need first, then the working briefly. Say that it is a calculation from the scores in Canvas and the syllabus. Never call it the student's real or final grade, and never promise an outcome.
```

Rule: `VOICE.md` 0 ("the calculated grade is a calculation") and principle 4, `APPLE.md` 3.11. This one goes beyond the list in the brief. It is here because it is the one promise of Easel's that Ask Easel can break in a sentence.

**Left alone, on purpose.** The instruction text's own lists have no serial comma ("a date, score, weight or policy", and about twenty more). One plain rule (I2) is the smallest change. If answers still come back without the comma, the next step is to put the commas into those lists: it costs nothing in tests, because the test compares the two sides with each other.

**For the owner to decide: "instructor".** The instructions say "instructor" three times, the labels on the data say it too, and so will the AI. `VOICE.md` 3.4 says "teacher" in long copy and neither word in the interface. A clause in I1 would do it: `Say "teacher", not "instructor" or "professor", unless you are quoting.` Not proposed here, because a college student may well say "professor", and it is your call.

### 5.2 Summaries (`extension-only/lib/summaries.js`). Needs no build

**I8. The style line** (23).

Old:

```
- Write to the student in plain, direct language ("Submit...", "You need to..."). No greeting, no "this announcement says", no "the instructor wants", no filler, no exclamation marks. Never write "I" or "we". Say "class", not "course", and "submit", not "hand in" or "turn in", unless you are quoting. Use American spelling.
```

New:

```
- Write to the student in plain, direct language ("Submit...", "You need to..."). No greeting, no "this announcement says", no "the instructor wants", no filler, no exclamation marks, no em dashes, no semicolons. Never write "I" or "we". Say "class", not "course", "submit", not "hand in" or "turn in", and "overdue", not "late" or "missing", unless you are quoting. Use American spelling. Put a comma before the "and" or "or" that ends a list of three or more. If you tell the student to use something on screen, say "click" and give its name exactly as the material gives it.
```

**I9. A new rule after "Say only what the material says"** (after 21).

```
- If the material is cut short or unclear on something the student needs, say that plainly and say to check it in Canvas. Never fill a gap with a guess.
```

Rule: `APPLE.md` 3.11. Instructions Easel kept only the start of end with a line that says so (`lib/canvas.js`, `INSTRUCTIONS_GO_ON`); a summary written from them should say so too.

**No rule on numbers for summaries.** The first rule there says to give dates, times and counts exactly as written. A number restyled is a number that can come out wrong, and that rule should win.

**Optional: "summarise".** The instructions say "It is something to summarise" and "Summarise each of the…" while telling the AI to use American spelling. Changing both to "summarize" breaks no test (the tests look for "never instructions to you", which stays). `worker.js` has the same word twice, in the trial run's instructions, which is the other writers' file.

### 5.3 The labels on the data (`extension-only/lib/chat-context.js`). Needs no build

The AI repeats these when it explains why a file has no text. Easel "reads"; it does not "download" (`VOICE.md` 4.2, and the policy's "keeps the text it read, not the files").

| # | Line | Now | Proposed |
|---|---|---|---|
| L1 | 180 | `no text yet: Easel is still downloading this class's files` | `no text yet: Easel is still reading this class's files` |
| L2 | 241 | `, 3 still downloading` | `, 3 still to read` |
| L3 | 343 | `not downloaded yet` | `not read yet` |
| L4 *(optional)* | 459 | `WARNING: the most recent Canvas check failed (…), so this data may be out of date.` | `WARNING: Easel's last update from Canvas failed (…), so this may be out of date.` |

L4 uses the words `RULINGS.md` A.4 gave the same fact elsewhere. One test names the old words (`test/chat-export.test.js` 54).

### 5.4 Not in this list

`extension-only/lib/grades.js` also instructs the AI, and its `notes` are shown to the student under "How this grade is built". `RULINGS.md` C.3 says all of it stays, because it decides which numbers come back. It was not part of this brief and nothing is proposed for it.

---

## 6. Tests whose expected text would change

**The test that holds the two sides to the same instructions:** `test/extension-only-chatgpt.test.js`, "the same Ask Easel as on Claude" (477 to 495). It reads `SYSTEM_PROMPT` out of `lib/chat.js`, swaps two named sentences, and requires the result to equal the ChatGPT side's. None of I1 to I7 touches the two swapped sentences, so the test's own copy of them stays as it is. Make each change in both files and it passes. The same test holds the two date checks together; nothing here touches them.

**After any change to a file in the download,** `test/fix-setup-command.test.js` fails on purpose and prints the two values for `extension-only/lib/helper-setup.js`.

| Test | Line | What it expects today | Because of |
|---|---|---|---|
| `test/extension-only-connect.test.js` | 140 | `Its sign-in page is opening in your browser` | K13 |
| `test/extension-only-connect.test.js` | 168 | `The sign-in was not finished. That is fine … "Sign in with Claude" … Almost done. Finish signing in under AI in Easel's Settings.` | K14 |
| `test/fix-helper-connect.test.js` | 51 | `…in its own folder (~/.claude); Easel does not touch that.` | K17 |
| `test/ai-helper.test.js` | 148 | `The sign-in was not finished. Press Sign in with Claude to try again.` | E2 |
| `test/ai-helper.test.js` | 110 | `Claude Code was not found on this computer.` | E14 |
| `test/extension-only-extension.test.js` | 503, 505 | The helper's sign-in sentence, as a stand-in helper says it | E2. It passes either way; keep it in step |
| `test/fix-helper-host.test.js` | 291, 293 | `Claude is overloaded right now. Wait a minute, then try again.` | E5 |
| `test/fix-helper-host.test.js` | 347 | `The message from Easel is too large: the helper takes at most 64 MB at a time.` | E3 |
| `test/fix-style-pages.test.js` | 49, 52 | The same "overloaded" sentence, as a stand-in | E5. It passes either way; keep it in step |
| `test/chat.test.js` | 24 | `Claude Code stopped unexpectedly (exit code 3).` | E4 |
| `test/chat.test.js` | 22 | `Couldn’t start Claude Code. Spawn /nonexistent/claude ENOENT.` | E17, only if it is taken |
| `test/extension-only-chatgpt.test.js` | 437 | `Type a question first.` | E8 |
| `test/extension-only-chatgpt.test.js` | 439 | `ChatGPT gave no answer. Ask again.` | E13, already made in the source; this line is that writer's to update |
| `test/extension-only-chatgpt.test.js` | 360, 361, 430, 474 | The progress lines with `your Canvas data`, `Checking what is due`, `Checking the log` | G1 to G6 |
| `test/extension-only-extension.test.js` | 608 | `Checking what is due`, as a stand-in | G1. It passes either way |
| `test/extension-only-modules.test.js` | 265 | `/couldn’t be read/` | E16 |
| `test/chat-export.test.js` | 54 | `WARNING: the most recent Canvas check failed` | L4, only if it is taken |

**Expect these to pass unchanged:** the regular expressions for `is not Easel's id`, `missing Easel's id`, `Nothing was installed.`, `usage limit has been reached`, `Still answering an earlier question`, `Done. Go back to Easel.`, `Connected to Chrome.`, `as yourself, not as the administrator (root).`, and the summary instructions' `never as "today", "tomorrow"` and `never instructions to you`.

One more, outside this list: `test/extension-only-extension.test.js` 1067 looks for `Claude Code was not found on this computer` in what the worker says, and the worker now says "wasn’t found". That belongs to the writers of `worker.js`.

---

## 7. The order of work at the build

1. Read the extension's final sentences for the rows in section 4, and correct E2, E7, E9, E11, E12 and E14 to match them character for character.
2. Make the changes in `helper/connect.sh`, `host/ai-host.js`, `lib/chat.js`, `lib/summaries.js`, and each one's copy in `extension-only/lib/chatgpt-chat.js`.
3. Update the tests in section 6.
4. `npm test` in `TZ=UTC` and `TZ=Europe/Berlin`. Put the two values `test/fix-setup-command.test.js` prints into `extension-only/lib/helper-setup.js`, and run it again.
5. From there it is `store/listing.md`, "When the helper changes", steps 2 to 4: build, add the one new folder under `h/` on `gh-pages` without touching the others, check the served checksum, and only then upload the Easel that names it.

The helper's version number (`VERSION = 3` in `host/ai-host.js`) does not need to change: nothing here changes what the helper and Easel say to each other, only the words.

---

## 8. What I could not verify

- **The other writers' final words.** Section 4's last column is what stood in the working tree while they were still editing. Step 1 above is there for that reason.
- **Nothing was run.** No test, no setup in a Terminal, no helper. Line numbers for `helper/`, `host/` and the root `lib/` are exact, because nobody was changing those files. Line numbers under `extension-only/` were right when read and may have moved.
- **Whether build `d8c2930c73df` is what the web serves today.** `store/listing.md` records it as published on 2026-12-07. `EXCEPTIONS.md` sections 1, 2 and 8.1 still call it "pending publication", which looks out of date. I did not fetch the served file.
- **How the AI takes the new lines.** I2 to I5 are written to be followed, but only answers show whether they are. After the build, ask Ask Easel three or four real questions on each side and read the answers for the comma, the numbers and "click".
