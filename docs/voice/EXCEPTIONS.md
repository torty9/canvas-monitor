# What stays off-voice, and what nobody rewords

These still bind (`APPLE.md`, "What wins"). Section numbers are referred to from other files, so keep them.

## 1. The helper download

`helper/connect.sh`, `host/ai-host.js` and the repository's root `lib/chat.js`, `lib/summaries.js` and `lib/chat-context.js` ship in a download whose checksum every published Easel carries. One changed character means a new build folder, new values in `extension-only/lib/helper-setup.js`, and a new folder published on the web (`store/listing.md`, "When the helper changes"). So their words change only with a build. The words for the next one are in `apple/NEXT-HELPER-BUILD.md`. Until then a student on Claude can meet `Press Sign in with Claude`, `Claude Code gave no answer.` and `Type a question first.` from the helper where the pages say `Click “Sign in with Claude”` and `Claude Code didn’t respond.`

## 2. The setup command, and Ask Easel's instructions

The two sentences inside the command in `extension-only/lib/helper-setup.js`, which the student copies and Terminal prints, are kept to the letter (tests and `store/listing.md` quote them), as is the command's shape:

- `Easel: the setup script could not be checked, because this computer has neither shasum nor sha256sum. Nothing was run.`
- `Easel: the setup script that was downloaded is not the one Easel expects. Nothing was run.`

Ask Easel's instructions on the ChatGPT side (`lib/chatgpt-chat.js`) must equal those on the Claude side, which are in the download, and a test compares them. The chat's progress lines are held to the same words on both sides.

## 3. Kept because tests pin them

- `Unknown assignment.`

## 4. Kept though a banned word is in them

They guard Easel's own data and are reached only if that data is malformed: `Invalid assignment.`, `Invalid assignment package.`, `Invalid resource URL.`, `Invalid file content.`, `Invalid collection date.`, `Too many resources.`, `Attachment size limit exceeded.`, `Invalid class.`, `Invalid file.`, `Unknown item.` If one is ever seen in practice, the first group becomes `What Canvas sent for this assignment isn’t in the expected form. Press Refresh files.`

## 5. Protocol sentences

The background script and the libraries write these, Easel stores them, and the dashboard reads them back by pattern. Stored copies outlive an update, so only the parts no pattern matches may change.

- `Canvas did not answer in time.` (`lib/canvas.js`; the banner says it in its own words)
- `Canvas answered {status}…`
- `Couldn’t reach Canvas, or Chrome is signed out of it.` and `Chrome is signed out of Canvas.` Any new wording still contains "signed out" or "reach Canvas".
- `{part}: {reason}` warnings, where the part is `Announcements`, `Calendar`, `Classes` or a class code
- `New class in Canvas: …`, `… is back in your Canvas classes.`, `… is no longer in your Canvas classes.`
- `{code}: couldn’t read “{file}”`, with its curly marks
- `… {n} couldn’t be read …`
- `Assignment source checked:` in the prompt
- The saved syllabus's `===== … =====` markers and its `Syllabus as logged …` header
- The chat's progress lines, such as `Checking what is due` and `Reading your Canvas data`
- `One of the dates above may be off by a day. Check it in Canvas before relying on it.`

Names of files and things on disk are never renamed: `README.txt`, `easel-data-{date}.zip`, `PROMPT.md`, `course-context.md`, `.easel`, `outline.md`, `overview.md`, `com.easel.ai`.

## 6. Other places the rules bend, on purpose

- The prompt for your own AI keeps "course", "instructor", "hand in" and the first person. It is the student's message to another tool, and tests pin its sentences. Ask Easel's suggested questions speak as the student for the same reason.
- Text written for an AI model is not voice copy. The summary instructions keep British "summarise" (pinned). The grade instructions stay as they are: they decide which numbers come back.
- `README.txt` in the export and the saved syllabus's header keep plain-text layout (`VOICE.md` 5.14).
- `Back on your list` and `Undo` are both kept: a button names an action, a toast states a result.
- To Do says `Good evening` from midnight to 4:59 as well: whoever is up then has not gone to bed yet.
