# What stays off-voice, and what is left for the owner

## 0. After the second pass (2026-12-19)

The pass that brought the wording to `APPLE.md` changed what is listed below in these ways. Sections 1 to 8 are kept as the record of 2026-12-07.

**No longer exceptions.** Tests are brought into line after a pass now, so a string is not kept for its pins.

- Section 3: the sentences are contracted and reworded (`ChatGPT isn’t connected. Open Settings and connect ChatGPT.`, `Easel doesn’t know which Canvas to read yet.`, `That doesn’t look like a Canvas link.`, `… which Easel can’t read. Open it in Canvas.`, `This page closes and comes back automatically. …`). The family `Canvas would not …` now says what Easel couldn’t do, in one form: `Couldn’t open this file in Canvas.`, `Couldn’t read the modules of this class.`
- Section 6: the store description's heads are in sentence case.
- `VOICE.md` 7.12: the independence sentence has the serial comma.
- The privacy policy. The owner said on 2026-12-19 to make whatever changes were needed, and it was rewritten that day for `1.2.0`: the wording of `APPLE.md`, and every sentence checked against the code by a second reader. `apple/PRIVACY-POLICY-PROPOSAL.md` is where it started; the page itself is what counts. It is in the package, and was published on the web on 2026-12-21 (`store/listing.md`, "When the privacy policy changes").

**Still exceptions.**

- The helper download and what must match it (sections 1, 2 and 5 here; `RULINGS.md` B). The words for its next build, 39 strings and 12 instruction lines, are in `apple/NEXT-HELPER-BUILD.md`. Until that build a student on Claude can meet `Press Sign in with Claude`, `Claude Code gave no answer.` and `Type a question first.` from the helper where the pages now say `Click “Sign in with Claude”`, `Claude Code didn’t respond.` and so on.
- Section 4, the guard sentences (`Invalid assignment.` and its family), except that `Unknown assignment or class.` now ends `Click Refresh first.`
- The prompt for your own AI, text written for an AI model, and the protocol sentences.

**Found on the way, and not a matter of wording.** The first four were settled in the code on 2026-12-19 (`1.2.0`), so that the promise holds as written. The last two are said where a student reads.

1. `Test AI` worked while the AI switch was off. Now it is dimmed while AI is off, and the background script refuses it (`AI is off. Turn on AI to test it.`).
2. Closing Easel started no new read, but a read already under way ran to its end. Now it stops: every request to Canvas first asks Chrome whether a page of Easel is open, a tab that closes ends the requests on their way, and nothing of what was being read at that moment is kept (`worker.js`, "only while Easel is open"). Checked in a real browser: closed in the middle of a Refresh, 1 of its 11 requests had gone out and none followed.
3. Turning AI off did not stop an Ask Easel answer that was being written. Now it does, before the helper is told to delete its copy (`You turned off AI, so this answer was stopped.`).
4. `Erase everything` removed the Ask Easel conversation and the grades aimed for only after the background script had answered, so a tab closed early could leave them. Now they go first.
5. On Claude, Claude Code keeps its own record of each Ask Easel conversation outside the `.easel` folder, and `Erase everything` cannot remove it. Settings, the policy, the listing and the site say so.
6. Opening an assignment reads the files the student already submitted for it and keeps them in the browser. The policy and the site say so.

## 1. The helper download: ten sentences the student can see (done in build `d8c2930c73df`, pending publication)

`helper/connect.sh`, `host/ai-host.js` and the repository's root `lib/chat.js`, `lib/summaries.js`, `lib/chat-context.js` ship in a download whose checksum every published Easel carries. One changed character means a new build folder, new values in `extension-only/lib/helper-setup.js`, and a new folder published on the web. The rest of these files (about 120 inventory rows) stays `keep`.

The Terminal lines are on voice as they are, and `helper/connect.sh` was not touched. The sentences below were changed in the source and are in build `d8c2930c73df` (`HELPER_SCRIPT_SHA256` `1c02160d52219ecc38a057f4f898263a9784239cc2949d45f06d226d93e57b8e`), whose two values `extension-only/lib/helper-setup.js` now carries. The folder `h/d8c2930c73df/` is not published yet (section 8.1); helpers already installed keep the old words until the student sets Claude up again. Where a reason follows, `lib/chat.js` builds it as the extension's pages do (`withReason`: capital first letter, a full stop if it has none, the opening alone when there is no reason).

| Id | Was | Now (build `d8c2930c73df`) |
|---|---|---|
| `chat-0031` | `The Claude CLI stopped unexpectedly (exit code {n}).` | `Claude Code stopped unexpectedly (exit code {n}).` |
| `chat-0035`, `chat-0036` | `Could not start the Claude CLI: {reason}` | `Couldn’t start Claude Code. {Reason}` |
| `chat-0037` | `That took too long, so I stopped. Try asking again.` | `That took too long, so Ask Easel stopped. Ask again.` |
| `chat-0038` | `Claude Code sent back more than Easel can read at once, so I stopped. Try asking again.` | `Claude Code sent back more than Easel can read at once, so Ask Easel stopped. Ask again.` |
| `chat-0053` | `Something went wrong.` | `Ask Easel couldn’t answer. Ask again.` (the ChatGPT side says this now) |
| `chat-0054` | `Could not answer: {reason}` | `Couldn’t answer. {Reason}` |
| `hsum-0001` | `The Claude CLI was not found on this computer.` | `Claude Code was not found on this computer.` |
| `hsum-0005` | `The Claude CLI gave no answer.` | `Claude Code gave no answer.` |
| `host-0002`–`0004` | `The export from the extension is not in the expected form.` / `…is too large.` / `The extension sent no data to ask about.` | `What Easel sent is not in the expected form.` / `What Easel sent is too large.` / `Easel sent nothing to ask about.` |
| `host-0008` | `The sign-in was not finished. Press the button to try again.` | `The sign-in was not finished. Press Sign in with Claude to try again.` (the worker's twin says this now) |

## 2. Ask Easel's instructions: done in the same build (`d8c2930c73df`, pending publication)

A test requires the ChatGPT side to equal the Claude side, and the Claude side is in the helper. Made on both sides (`lib/chat.js` and `extension-only/lib/chatgpt-chat.js`) and in the test's own copy of the first (`test/extension-only-chatgpt.test.js`):

1. `…runs on Claude, through the Claude CLI on their computer.` becomes `…through Claude Code on their computer.`
2. `…a missing submission that can still be turned in…` becomes `…something overdue that Canvas still accepts…`
3. The style line becomes: `- Use plain, everyday words and a calm tone. No pep talk, no lecturing, no filler, no exclamation marks, no apology. Say "class", not "course"; "submit" and "submitted", not "hand in" or "turn in"; "overdue", not "late" or "missing". State what the files say rather than "I found" or "I think"; say "I" only when the student asks about you.`

On ChatGPT the new instructions apply with the next upload of Easel; on Claude, with a helper from build `d8c2930c73df` (until it is published and set up, a student's helper keeps the old ones, and Ask Easel may say "course", "turned in" or "I found"). The chat's progress lines (`Searching your Canvas data`, `Checking the log` and the rest) stay for the same reason: a test holds the two sides to the same words.

## 3. Kept because tests pin them and the gain is one apostrophe

- `ChatGPT is not connected. Open Settings to connect it.` (`gpt-0027`, `gpt-0028`) and `ChatGPT is not connected. Open Settings and connect ChatGPT.` (`worker-0020`): about 30 assertion sites.
- The family `Canvas would not open this file.` / `…would not list the modules…` / `…would not list the announcements…` (`canvas-0024`, `mat-0002`, `0005`, `0007`, `0010`, `0011`, `0013`): kept as one form.
- `An old Word file (.doc), which Easel cannot read. Open it in Canvas.` and its two siblings.
- `Easel does not know which Canvas to read yet.`, `That does not look like a Canvas link.`, `Everything Easel kept was just erased, so what was being read from Canvas was not kept.`, `This page closes and comes back by itself. If it does not, click Easel’s icon in the toolbar.`: two pins each, rarely seen.
- `Everything is erased. Easel starts from its first page again.` (3 pins; the rewrite saved one word).

## 4. Kept though a banned word is in them

They guard Easel's own data and are reached only if that data is malformed; tests match their words.

- `Invalid assignment.`, `Invalid assignment package.`, `Invalid resource URL.`, `Invalid file content.`, `Invalid collection date.`, `Too many resources.`, `Attachment size limit exceeded.`, `Invalid class.`, `Invalid file.`
- `Unknown assignment.` (6 pins), `Unknown item.`, `Unknown assignment or class. Press Refresh first.`
- If one is ever seen in practice, the replacement for all of the first group is `What Canvas sent for this assignment isn’t in the expected form. Press Refresh files.`

## 5. Protocol sentences (never reworded; see `RULINGS.md` B.1)

`Canvas did not answer in time.` · `Canvas answered {status}…` · `{part}: {reason}` warnings · `New class in Canvas: …` · `… is back in your Canvas classes.` · `… is no longer in your Canvas classes.` · `{code}: couldn’t read “{file}”` · `… {n} couldn’t be read …` · `Assignment source checked:` · the saved syllabus's markers and header · the two sentences inside the setup command. The student sees some of them in the log under Updates, where they read plainly, and the rest only behind Details.

## 6. Other places the rules bend, on purpose

- The prompt for your own AI keeps "course", "instructor", "hand in" and the first person. It is the student's message to another tool, and tests pin five of its sentences. Its warnings, which the assignment also shows, were rewritten.
- AI instructions keep British "summarise" (pinned; no student reads them).
- `README.txt` in the export, the saved syllabus's header and the usage report keep plain-text layout (VOICE 5.14).
- The store description's section heads are in capitals: a plain-text field, and tests look for two of them.
- `worker-0016` / `worker-0021` (`Ask Easel is off…`) can also appear under a summary, where "Ask Easel" is the wrong feature: 4 pins, rare.

## 7. Not copy, noticed on the way

- `pages/todo.css` and `dashboard.css` name `-apple-system` and `"SF Pro Text"` first in the interface's font stack, and the base colours (`#f5f5f7`, `#1d1d1f`) are the ones a certain company's website uses. Using the system typeface for an interface is ordinary. For the promo tile, which is a picture, `APPLY-store.md` asks for an openly licensed face. Whether the product's own palette should move further from that look is a design question for the owner.
- The inventory's example file name for the export (`easel-2026-12-07.zip`) is wrong; the real name is `easel-data-YYYY-MM-DD.zip`.

## 8. The owner's follow-ups

1. **Helper publish** (sections 1 and 2). Built as `d8c2930c73df` and the two values put into `helper-setup.js`; what is left is the owner's: put `h/d8c2930c73df/` and the two top files from `store/build/pages/` on `gh-pages` (`store/listing.md`, "When the helper changes", steps 2 and 3), check the served script's checksum, and only then upload the Easel that carries the new values. Until the folder is published, "Set up Claude" in such an Easel downloads from a folder that is not there.
2. **Retake the five store pictures and the tile** after the copy is applied (`node store/screenshots.js`), with the tile changes in `APPLY-store.md`.
3. **The privacy policy was not touched.** If it is ever reworded, its date changes and the published copy must be replaced. It still quotes two button names in quotation marks and says "the Claude helper"; both are left.
4. **The five renames** (`Try a score`, `Export`, `Easel activity`, `Read the policy`, `Where to find the link`) went in without being put to the owner.
5. **`store/listing.md`**: the summary's length line is the only change; the reviewer's texts are as they were.
