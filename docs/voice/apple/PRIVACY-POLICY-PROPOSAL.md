# The privacy policy: a proposal

2026-12-19. For the owner. **Nothing was changed.** `extension-only/pages/privacy.html` is as it was. This file says what a change would be, sentence by sentence, so that the answer can be yes or no.

Read against: `APPLE.md` (section 6 most of all), `apple/04-apple-marketing-privacy.md` F and H, `VOICE.md` 7.10, and the code in `extension-only/`, `host/`, `lib/` and `helper/` as it stood today.

---

## 1. Summary

**43 proposed changes.**

| Kind | How many | What it is |
|---|---|---|
| **True** | 11 | The sentence is not true today, or leaves out something the code does. These matter most |
| **Rule** | 23 | A wording rule of `APPLE.md`: the serial comma, click, a control's name, the exception as its own sentence, "Easel" for "the extension" |
| **Read** | 2 | A long sentence split. Nothing added, nothing lost |
| **Add** | 5 | A fact that is true and that the policy does not carry. Two of the five are optional. Four other rows (P20, P32, P37, P40) also carry one small added fact each, marked in the table |
| **Order** | 1 | One passage moved under a heading of its own |
| **Date** | 1 | The date at the top, which is yours to set |

**Is anything in the policy untrue today? Yes, six sentences**, all in the same direction: the policy promises a little more than the code does. None hides something the code does in secret; each is contradicted or completed by another part of the policy or of Settings.

1. "It does not sell your data or share it with anyone." With AI on and ChatGPT chosen, Easel itself sends class text to OpenAI. The policy says so itself, in the section just before. (P33)
2. "Easel sends your data to no one." The same. It is meant as the default, but the sentence stands alone. (P19)
3. "…lists what is kept, lets you export all of it…" The ChatGPT sign-in (your email address, the token, a random identifier) is kept, and is neither in that list nor in the export. Settings says so itself. (P35)
4. "…and stops when you close it" and "never once its pages are closed." Easel starts no read with its pages closed. But a read that is already running is not stopped by closing the page. It runs on for a short time. (P11)
5. "Claude Code, a program from Anthropic that you install yourself." The setup command installs it for you if it is missing. (P26)
6. "Both stay on your computer." The copy and the record are kept there, but Claude Code sends parts of the copy on to Anthropic, as the next section says. (P18)

**And five places where the policy is true but leaves something out:** what Easel still keeps after you sign out of ChatGPT (P31), what goes with a question (P24), what goes with an assignment summary (P22), when erasing cannot remove the Claude copy (P37), and the grade categories Easel reads (P5).

**The three that matter most:** P33 with P19 (an absolute that is not true with AI on), P31 with P35 (the ChatGPT sign-in: what stays, and where it is shown), and P11 (reading after the page is closed). Of the additions, P25 is the one worth having: it says *when* text is handed over once AI is on, which the heading "What can leave your computer, and when" promises and the section never answers.

**It gets longer.** Today's policy is about 1,310 words. With every row applied it is about 1,980. About 310 of the added words are the marked additions (about 235 without the three optional passages). The rest comes from the True rows, most of all P31, P35 and P37, which say what the policy leaves out today, and from long sentences split in two. If that is too much, the additions are the place to cut: P38 and P43 first, then P34.

**Three of the phrases a test requires would change** (P8, P10, P11). Each is marked "needs the test's phrase updated". Section 4 gives the way to take everything else and leave those three alone.

---

## 2. What saying yes obliges

As `store/listing.md` has it under "When the privacy policy changes":

1. Change `extension-only/pages/privacy.html`, and the date in it.
2. If P8, P10 or P11 is taken: change the three phrases in `test/extension-only-store.test.js` (the list that starts on line 158).
3. `npm test`, in `TZ=UTC` and in `TZ=Europe/Berlin`.
4. `node store/package.js`, then put `store/build/privacy-policy.html` on the `gh-pages` branch as `privacy.html`. Touch nothing under `h/`.
5. The new words ship inside Easel with its next upload.

The policy can be taken in parts. Every row below stands alone, except where a row names another.

---

## 3. Every proposed change

"Now" is the text in `privacy.html` today. In the "Why" column, a path such as `lib/canvas.js` or `pages/dashboard.js` is under `extension-only/`. The helper's own files are named as "the helper's `lib/chat.js`" (the `lib/` folder at the top of the repository), `host/ai-host.js` and `helper/connect.sh`. Line numbers are from today's working tree; where other writers were changing a file as this was written, the function is named in place of a line.

### The opening

| # | Kind | Now | Proposed | Why |
|---|---|---|---|---|
| P1 | Rule | It is an independent project, not affiliated with or endorsed by Instructure, the maker of Canvas. | Easel is an independent project, not affiliated with or endorsed by Instructure (the maker of Canvas), OpenAI or Anthropic. *(as a paragraph of its own, after the short version)* | The independence sentence has one wording everywhere (`VOICE.md` 7.12, `APPLE.md` 5.8 and 7). It also names OpenAI and Anthropic, whose products the policy goes on to name. It keeps its own punctuation by your rule, so it takes no serial comma |
| P2 | Rule | Nothing leaves it unless you turn on the optional AI features, which run on your own Claude or ChatGPT account. | By default, nothing leaves it. If you turn on the optional AI features, the text they work with goes to OpenAI or Anthropic under your own ChatGPT or Claude account, and to no one else. | The default first, then the switch (`APPLE.md` 6.3). The exception is its own sentence and starts with "If"; what still holds comes after it (6.2). The other party is named (6.4) |
| P3 | Rule | The people who make Easel never receive any of it. | The makers of Easel never receive any of it. | One name for one thing (`VOICE.md` 3.4). The policy says "the makers of Easel" further down |

### What Easel reads

| # | Kind | Now | Proposed | Why |
|---|---|---|---|---|
| P4 | Rule | The six list items start in lower case and end with semicolons. | Each item starts with a capital and ends with no mark. | `APPLE.md` 3.12. No semicolons |
| P5 | True | assignments, with their instructions, rubrics, due dates, whether you have submitted them, and your scores; | Assignments, with their instructions, rubrics, due dates, grade categories and weights, whether you have submitted them, and your scores | Left out today. Easel reads each class's grade categories, their weights and their drop rules (`lib/canvas.js` 192 and 268) |
| P6 | Rule | this term’s announcements, and calendar events; · each class’s syllabus page, and files that page links to; | This term’s announcements and calendar events · Each class’s syllabus page and the files that page links to | A list of two takes no comma (`APPLE.md` 3.1) |
| P7 | Rule | …the documents that the modules, those pages, the announcements and the assignment instructions link to (lecture slides, study guides, handouts). Recordings, files over 25 MB and files locked in Canvas are not read; | …the documents that the modules, those pages, the announcements, and the assignment instructions link to, such as lecture slides, study guides, and handouts · and, as a sentence of its own after the list: Of these documents, Easel does not read recordings, files larger than 25 MB, or files locked in Canvas. | The serial comma (3.1). "Larger than", not "over", with a number (3.4). A limit is its own sentence, said plainly (6.5). No aside in parentheses |

### How it reads

| # | Kind | Now | Proposed | Why |
|---|---|---|---|---|
| P8 | Rule | Easel never sees, asks for or stores your password, and it uses no access token. | Easel never sees, asks for, or stores your password, and it uses no Canvas access token. | The serial comma (3.1). **Needs the test's phrase updated.** "Canvas" is added because the policy later speaks of a sign-in token from OpenAI: this sentence is about Canvas only |
| P9 | Rule | It only ever reads: it cannot submit work, change a grade, post, or change anything else in Canvas. | It only ever reads. It cannot submit work, change a grade, post, or change anything else in Canvas. | A colon does not join two sentences. The promise stands alone, as in `VOICE.md` 5.12 |
| P10 | Rule | It reads when you open its dashboard, when you open an assignment in it, when you press Refresh, and when you come back to its tab after Canvas could not be read. | It reads when you connect your Canvas, when you open its dashboard, when you open an assignment in it, when you click Refresh, and when you come back to its tab after Canvas could not be read. | "Click" for a button on screen (3.2 and 7). **Needs the test's phrase updated.** "When you connect your Canvas" is the first read, which follows Connect and none of the other four (`pages/dashboard.js`, the end of `connectCanvas`) |
| P11 | True | A class’s modules and files take longer to read than the rest, so after such a read Easel goes on reading them for as long as its dashboard stays open, and stops when you close it. Easel reads Canvas only while one of its pages is open, also when that tab is behind others, and never once its pages are closed. | A class’s modules and files take longer to read than the rest. After one of these reads, Easel goes on reading them for as long as its dashboard stays open. Easel starts reading Canvas only while one of its pages is open, also when that tab is behind others, and never after its pages are closed. A read that is under way when you close them is not stopped immediately. It ends within a few minutes, and nothing new is started. | Not true to the letter today. The dashboard asks for each read, so with the page closed nothing new is asked for. But nothing in `worker.js` stops a read that is running: a look at the classes runs to its end, the syllabus read too, and the modules and files are read in stretches of 40 seconds (`MATERIALS_RUN_MS`) that finish the file they are on. "Once" meaning "after" becomes "after" (3.4): **needs the test's phrase updated.** The other way to make the sentence true is in the code: stop a read when the last page closes. See section 6 |
| P12 | Rule | …asks up to three of those sites whether they answer like Canvas. A link you type in is checked the same way. These questions are asked without your login and carry nothing about you. | …asks up to three of those sites whether they respond like Canvas. A link you enter is checked the same way. These questions are asked without your login and carry none of your data. | Software responds (3.6). "Enter", and never "type in" (3.2). "Nothing about you" is an absolute no request can keep: any site sees the internet address a request comes from (6.7) |

### Where it is kept, and what the makers receive

| # | Kind | Now | Proposed | Why |
|---|---|---|---|---|
| P13 | Rule | …in the storage Chrome gives this extension. | …in the storage Chrome gives Easel. | "Easel", not "the extension" (`RULINGS.md` A.11). The opening says once that Easel is a browser extension |
| P14 | Order | There are no accounts, no analytics, no advertising and no tracking. The makers of Easel run no server that receives your data, and receive nothing. *(inside "Where it is kept")* | A heading of its own, **What the makers of Easel receive**, and under it: The makers of Easel run no server that receives your data, and receive nothing. There are no accounts, no analytics, no advertising, and no tracking. | A reader looks for "what does the developer get" under a heading. Apple's notices give it one ("Data provided to Apple"; `04` F4 and F7). The words are the same, with the serial comma |
| P15 | Rule | Of a class’s syllabus, modules and pages, and of the files they link to, … | Of a class’s syllabus, modules, and pages, and of the files they link to, … | The serial comma |
| P16 | Read | …the files you submitted for it are kept as they are (up to 30 MB for one assignment), so that you can download them with its prompt. | …the files you submitted for it are kept as they are, so that you can download them with the assignment’s “Prompt for your own AI.” The limit is 30 MB for one assignment. | The limit as its own sentence (6.5). The control by its name on screen, in quotation marks (3.3). "Its prompt" names nothing a reader knows |
| P17 | Add | *(nothing)* | Easel also keeps what you do in it: the items you mark done or add, the grade you aim for in each class, your Ask Easel conversation, and what AI wrote for you. All of this is kept until you erase it or remove Easel from Chrome. | True, and missing: the policy speaks only of what Easel *reads*. "Your data" in Settings lists all of these (`lib/your-data.js` 15 to 29 and 63 to 71). The second sentence says how long, which Apple's notices always do |
| P18 | True | One exception, only if you use the AI features with Claude: the small helper program you install for it gives Claude Code a copy of your class data in a folder on your computer, .easel in your home folder, and Claude Code keeps its own record of each conversation, as it does for anything else you ask it. Both stay on your computer. | If you use AI with Claude, there is one more place. When you ask a question, Easel’s helper, a small program you install for Claude, gives Claude Code a copy of your class data in the .easel folder in your home folder. Claude Code also keeps its own record of each conversation, as it does for anything else you ask it. Both are kept on your computer. What Claude Code sends on to Anthropic is in the next section. | "Stay" is the word `VOICE.md` 5.12 rules out: with AI on, text does leave, and Claude Code sends parts of this very copy to Anthropic. "Kept" is true. The copy is written when a question is asked and at no other time: summaries run in an empty folder (the helper's `lib/chat.js` 396 and `lib/summaries.js` 56 to 67). The exception starts with "If" (6.2). "Easel’s helper", then "the helper" (`VOICE.md` 4.1) |

### What can leave your computer, and when

| # | Kind | Now | Proposed | Why |
|---|---|---|---|---|
| P19 | True | By default, nothing. Easel sends your data to no one. | By default, nothing. With AI off, Easel sends your data to no one. | The second sentence is not true with ChatGPT chosen and AI on: then Easel itself sends (`lib/chatgpt.js` 437). Never an absolute that is not true with AI on (6.7) |
| P20 | Rule | …a grade calculated from the syllabus, and a box for questions about your classes. They are off until you turn them on, and you choose what they run on: Claude or ChatGPT, on your own account with either. | …a grade calculated from the syllabus, and Ask Easel, which answers questions about your classes. They are off until you turn them on. You turn them on by setting up Claude or connecting ChatGPT under AI in Settings, and a switch there turns them off again. They run on Claude or ChatGPT, whichever you choose, on your own account. | The feature by its name (3.3). The default as its own sentence, then the switch and where it is (6.3; Apple gives the path right after the default, `04` F4). **Added fact:** where the switch is, and that finishing the setup or the sign-in is what turns AI on (`worker.js`, `aiStatus` and `chatgptFinish`) |
| P21 | Rule | The three list items start in lower case and end with semicolons. | Each starts with a capital and "For …:" or "When …:", and ends with no mark. Serial commas throughout. | `APPLE.md` 3.1 and 3.12. Items in one list are built the same way |
| P22 | True | for a summary of an assignment, its instructions and rubric, the text of the pages its instructions link to, its class, due date, points and Canvas address, and the passages of the class that mention it; | For a summary of an assignment: its instructions and rubric, the text of the pages its instructions link to, the details Canvas lists for it (its class, dates, points, Canvas address, and how it is submitted), and the passages of the class that mention it | Left out today: the kind of submission, the attempts allowed, when it opens and closes, and whether it is group work or peer reviewed also go (`lib/assignment-prompt.js` 130 to 146). Exactly what leaves is listed (6.6). Your score and whether you submitted do not go |
| P23 | Rule | a syllabus’s text and the names and point values of the gradebook columns (not your scores) when Easel reads how the grade is built; | When Easel reads how a grade is built: the text of the syllabus, and the names, point values, and categories of the gradebook columns (not your scores) | Built like the other items. "Categories" is what goes besides names and points (`lib/grades.js` 67 to 76). The scores do not go, as the policy says |
| P24 | True | for a question you ask: the question and a copy of your class data, which includes your scores and grades and the text of your classes’ pages and files. | For a question you ask: the question, the earlier messages of the same conversation, and a copy of your class data, which includes your scores and grades, the items you added or marked done, and the text of your classes’ pages and files | Left out today. The earlier messages go with each new question (`lib/chatgpt-chat.js` 230; the helper's `lib/chat.js` 423, or Claude Code's own record of the conversation). The copy holds the items you added, their notes, and what you marked done (`lib/chat-context.js` 65, 85 and 115) |
| P25 | Add | *(nothing)* | With AI on, Easel does not ask before each of these. A syllabus is handed over after Canvas has been read, an announcement when the Updates tab shows it, an assignment when you open it, and a question when you ask it. A summary or a grade breakdown is written once and kept, and written again only when what it was written from changes in Canvas. A summary also carries the day’s date. A question carries the date, the time, and your time zone. | The heading promises "and when", and for AI the section never says. True: `keepCalculated` and `wantAnnSummaries` in `pages/dashboard.js`, `loadSummary` in `pages/assignment-panel.js`, `lib/summaries.js` 126 and 147, the helper's `lib/chat.js` 107 and 398. Apple's notice for ChatGPT lists the time zone among what is sent (`04` F4) |
| P26 | True | With Claude, Easel hands these to Claude Code, a program from Anthropic that you install yourself and sign in to with your own Claude account, on your own computer. | With Claude, Easel hands these to Claude Code, a program from Anthropic that runs on your own computer. The setup command for Claude installs it if it is not there yet, and you sign in to it with your own Claude account. | Not quite true today: the setup command runs Anthropic's installer for you when Claude Code is missing (`helper/connect.sh` 216 to 227). Settings says the same ("The script installs Easel’s helper and, if it’s missing, Claude Code.") |
| P27 | Rule | How Anthropic handles that is described in Anthropic’s privacy policy. · How OpenAI handles that is described in OpenAI’s privacy policy. | What Anthropic does with it is covered by Anthropic’s privacy policy and the terms of your own Claude account, not by this policy. · What OpenAI does with them is covered by OpenAI’s privacy policy and the terms of your own ChatGPT account, not by this policy. | The other party is named, and so is whose rules apply: their policy, your account, their terms (6.4). Apple's shape for the same hand-off: the provider's policies "will apply" (`04` F4). The two links stay on the same words |
| P28 | Read | When you sign in, OpenAI tells Easel which account it is (your name and email address) and gives it a sign-in token. Easel keeps both in this browser, to show which account is connected and to stay signed in, and sends them to no one but OpenAI. | When you sign in, OpenAI tells Easel which account it is, by your name and email address, and gives it a sign-in token. Easel keeps these in this browser, to show which account is connected and to stay signed in. It sends them to no one but OpenAI. | Split in two. No parentheses. Nothing added or lost |
| P29 | Rule | At each sign-in Easel also sends OpenAI a random identifier it made for this installation; it is kept in this browser until you erase what Easel keeps or remove the extension. | At each sign-in, Easel also sends OpenAI a random identifier that it made for this copy of Easel. The identifier is kept in this browser until you click “Erase everything” or remove Easel from Chrome. | No semicolon: two sentences. The control by its name (3.3). "Easel", not "the extension" |
| P30 | Rule | The token lets Easel ask OpenAI’s models on your plan and nothing else: it does not open your ChatGPT conversations. | The token lets Easel ask OpenAI’s models on your plan, and nothing else. It does not open your ChatGPT conversations. | A colon does not join two sentences |
| P31 | True | Signing out under AI in Settings, or removing Easel under Settings in ChatGPT, takes the permission back. | To take the permission back, click “Sign out of ChatGPT” under AI in Settings, or remove Easel under Settings in ChatGPT. When you sign out, Easel removes the token. It keeps your email address and two identifiers from OpenAI, one for your account and one for the connection, so that it can show which account was last connected. They are kept until you click “Erase everything” or remove Easel from Chrome. If Easel cannot reach OpenAI when you sign out, it removes the token from this browser and says so. Then remove Easel under Settings in ChatGPT to be sure. | Left out today, and a reader would assume the opposite. After "Sign out of ChatGPT", Easel still keeps the email address, the account's identifier and the connection's identifier (`lib/chatgpt.js` 340 to 345 and 363 to 367), and Settings shows "Not connected. Last connected as …". When OpenAI cannot be told, the token is removed here only (`lib/chatgpt.js` 353 to 361), and Settings says so. A limit is said plainly (6.5) |
| P32 | Rule | Turning AI off stops Easel from handing over anything more; an answer that is already being written is finished first. | When you turn AI off, Easel hands over nothing more, except to finish an answer that is already being written. If you use Claude, turning AI off or switching to ChatGPT also asks the helper to delete its copy of your class data. | No semicolon. The exception sits where the promise is, so "nothing more" is not an absolute with a hole in it (6.7). **Added fact,** in the student's favor and true: `worker.js` 742 and 339 |

### What Easel does not do

| # | Kind | Now | Proposed | Why |
|---|---|---|---|---|
| P33 | True | It does not sell your data or share it with anyone. | It does not sell your data. · It does not share your data with anyone, unless you turn on AI. Then what is listed above goes to the AI service you chose, under your own account, and to no one else. | Not true today with AI on: with ChatGPT, Easel sends class text to OpenAI, and the section above says so. Apple's own shape puts "unless" in the promise ("…doesn't retain audio of your requests unless you choose to share it", `04` F3), then says what still holds |
| P34 | Add | *(nothing)* | The setup command for Claude is separate from Easel in Chrome. You run it yourself in Terminal. It downloads Easel’s helper from the Easel project’s pages on GitHub, a copy of Node from nodejs.org if your computer has none it can use, and Claude Code from Anthropic if it is not installed. These are downloads. The command sends none of your data. | True (`helper/connect.sh` 28 to 37, 176, 206 and 224), and the sentence before it in the policy invites the question: "It does not load or run code from the network" is true of Easel in Chrome, and the setup command does download and run programs, at your own command |

### Seeing and removing what is kept

| # | Kind | Now | Proposed | Why |
|---|---|---|---|---|
| P35 | True | The “Your data” part of Settings lists what is kept, lets you export all of it as a ZIP file, and has an “Erase everything” button, which also signs Easel out of ChatGPT if you connected it, and, if you used Claude, asks the Claude helper to delete the copy of your class data it keeps for Claude Code. | The “Your data” part of Settings lists what is kept and lets you export all of it as a ZIP file. The ChatGPT sign-in is kept apart from that list. It is shown under AI in Settings and is never in the export. To remove everything, click “Erase everything” there. If you connected ChatGPT, this also signs Easel out of ChatGPT. If you used Claude, it also asks the helper to delete the copy of your class data that it keeps for Claude Code. | Not true today: the list and the export leave out the ChatGPT sign-in (`worker.js` 268 to 272: kept under names of its own; `pages/data-page.js` says "kept apart from this list"). One 60-word sentence becomes six. "The helper", not "the Claude helper" (`VOICE.md` 4.1). Each "If" is its own sentence (6.2) |
| P36 | Rule | Removing the extension from Chrome also removes everything it kept in Chrome. | Removing Easel from Chrome also removes everything it kept in Chrome. | "Easel", not "the extension" |
| P37 | True | Removing the extension does not remove the folder the Claude helper uses, and if the helper cannot be reached when you erase, Easel says so. Then, if you used Claude, delete the .easel folder in your home folder to remove that copy too (this also removes the helper). Claude Code’s own records are removed as Claude Code describes. | Erasing has limits. If the helper cannot be reached when you erase, or cannot delete its copy, Easel says so. Removing Easel from Chrome does not remove the folder the helper uses either. In both cases, if you used Claude, delete the .easel folder in your home folder yourself. This also removes the helper. Easel does not remove the records that Claude Code keeps of your conversations. They are removed as Claude Code describes. If Easel cannot reach OpenAI when it signs out, it says so. Then remove Easel under Settings in ChatGPT. | Left out today: Easel also says so when the helper refuses or is too old to delete (`helperForget` in `worker.js`, and the three reasons in `eraseAll` in `pages/data-page.js`). The limits come first and each is its own sentence (6.5). No aside in parentheses. No possessive on Claude Code (3.7). That Easel does not touch Claude Code's records is said outright. The last two sentences are an **added fact** (the same limit as in P31, for erasing) |

### Schools, changes, contact

| # | Kind | Now | Proposed | Why |
|---|---|---|---|---|
| P38 | Add *(optional)* | *(nothing)* | A short section, **Younger students and schools**: Easel does not ask your age and has no accounts, so the makers of Easel receive nothing from anyone who uses it, whatever their age. Easel reads only what your own Canvas account can open. The AI features need a Claude or ChatGPT account of your own. Anthropic and OpenAI decide who may have one. | Apple's notices carry a section on children wherever young people use the product (`04` F2 and F7), and the store listing says Easel is for students in high school too. Every sentence is true of the code. It makes no promise about a school's rules or about either company's age limits, which are theirs to state. Leave it out if you would rather not open the subject |
| P39 | Rule | …and the new text is published at the same address and inside the extension. | …and the new text is published at the same address and inside Easel. | "Easel", not "the extension" |
| P40 | Rule | Questions about this policy or about Easel: open an issue on Easel’s GitHub page. | If you have a question about this policy or about Easel, open an issue on the Easel page on GitHub. An issue there is public, so leave out anything private. | A colon does not join two sentences. The link's words say where it goes (5.9). "The Easel page", where the rewrite reads as well (3.7). The second sentence is an **added fact,** optional: an issue on GitHub is public |

### The page itself

| # | Kind | Now | Proposed | Why |
|---|---|---|---|---|
| P41 | Rule | `.easel` is set in code font, twice. | Plain text: the .easel folder | Apple sets file and folder names in the body font in anything written for users (`01`, section 10). The words do not change |
| P42 | Date | Last changed on December 3, 2026. | Last changed on *(the day the new text is published)*. | Yours to set |
| P43 | Add *(optional)* | *(nothing; after P16)* | What you do with that prompt is up to you. Easel sends it nowhere. | The "Prompt for your own AI" is something you copy or download and take to a tool of your own. A reader of a privacy policy may wonder whether Easel sends it. It does not (`lib/api.js` 398 to 407 answers from the browser's own storage) |

---

## 4. The phrases the test requires

`test/extension-only-store.test.js` looks for twelve phrases and one link. With every row above applied:

| Required phrase | After the proposal |
|---|---|
| `never sees, asks for or stores your password` | **Changed by P8** to `never sees, asks for, or stores your password`. Needs the test's phrase updated |
| `It only ever reads` | Kept |
| `when you open its dashboard, when you open an assignment in it, when you press Refresh` | **Changed by P10** to `…when you click Refresh`. Needs the test's phrase updated |
| `never once its pages are closed` | **Changed by P11** to `never after its pages are closed`. Needs the test's phrase updated |
| `files you have already submitted` | Kept |
| `the .easel folder in your home folder` | Kept (twice) |
| `receive nothing` | Kept |
| `off until you turn them on` | Kept |
| `holds no API key` | Kept |
| `not your scores` | Kept |
| `Erase everything` | Kept |
| `not affiliated with or endorsed by Instructure` | Kept |
| the link `Your data` to `settings.html#data` | Kept |

**To leave the test alone,** take everything and write these three as they are today: "never sees, asks for or stores" (no comma), "when you press Refresh", "never once its pages are closed". The rest of P10 and P11 still applies. Three sentences would then differ from Easel's own pages, which say "Click Refresh" as of this pass.

---

## 5. Looked at and left as it is

- **The headings.** Sentence case, as they are. The title "Easel: privacy policy" stays: the published copy's tab title is written by `store/package.js` and a test compares it.
- **The fragments that answer a heading** ("With the login your browser already has for Canvas." · "In your browser, on your computer, …" · "By default, nothing."). They read as answers, and Apple's own notices do the same.
- **"The login your browser already has."** A kept phrase (`APPLE.md` 7).
- **Negatives in full** ("does not", "cannot"). Every one stays. The proposed text adds no contraction.
- **"Hands to" for Claude and "sends to" for OpenAI.** Kept apart in every sentence, old and new.
- **The Limited Use sentence** ("Easel’s use of the information it reads and receives adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements."). It is the wording the store's reviewers look for. Untouched.
- **"It does not use your data to determine creditworthiness or for lending."** The store's own certification, in its words. Untouched.
- **"Holds no API key."** "API" is a word Easel's pages avoid, but the policy is where it belongs, and the test requires it.
- **The bold lead-ins** "With Claude" and "With ChatGPT". Apple gives each mode a heading; two bold lead-ins do the same job in less room.
- **A question sends less with ChatGPT than the policy says.** With ChatGPT, Easel sends the overview and then only the parts of the copy the model asks to read (`lib/chatgpt-chat.js` 236 to 258). The policy says "a copy of your class data", which is the most that can go. Saying the larger thing is the safe side. Left.

---

## 6. What was checked against the code, and holds

Each of these was read in the code today and is true as the policy says it:

- Reads only, with GET requests, with the browser's own login, no Canvas token (`lib/canvas.js`, `assignment.js`, `materials.js`: every request is a `fetch` with `credentials: 'include'` and no method).
- Only the classes you are enrolled in as a student (`lib/canvas.js` 251 to 254).
- What is read: classes and grades, assignments with instructions, rubrics, dates, submission state and scores, announcements, calendar events, the syllabus and its files, modules, pages, the front page and linked documents. Recordings, files larger than 25 MB and locked files are skipped (`lib/material-rules.js` 33 to 45).
- On opening an assignment: its full instructions, linked pages and files, and the files you submitted (`assignment.js` 94 and 131), up to 30 MB in all.
- Of syllabus, modules, pages and class files, the text is kept and not the files (`lib/materials-store.js` 9, `lib/syllabus-store.js` 6).
- No timer reads Canvas. Reads are asked for by a page: on opening, on Refresh, on coming back after a failed read, and while the dashboard is open for the modules and files (`load`, `readDueSyllabi` and `readDueMaterials`, and the last lines of `pages/dashboard.js`).
- The first page looks at open instructure.com tabs, asks at most three sites, and asks without the login (`openCanvasTabs` in `pages/dashboard.js`, `looksLikeCanvas` in `lib/api.js`).
- AI is off until turned on. Nothing is asked of either AI while it is off (`worker.js` 492 to 497).
- With Claude, Easel hands text to the helper on the computer and sends nothing itself. With ChatGPT, Easel sends to `api.openai.com` and nowhere else (`lib/chatgpt.js`).
- A grade breakdown sends the syllabus and the gradebook's columns without scores (`lib/grades.js` 66 to 107). An announcement summary sends title, text, class and posting date (`lib/summaries.js` 122 to 129).
- The token is kept apart and is never in the export (`worker.js` 268 to 272, `lib/your-data.js`).
- Erasing signs out of ChatGPT, asks the helper to delete its copy, and says so when the helper could not (`eraseEverything` in `worker.js`, `eraseAll` in `pages/data-page.js`).
- No remote code: the pages' policy allows scripts from Easel's own files only (`manifest.json`).
- The makers receive nothing: no address of theirs is requested anywhere in `extension-only/`.

---

## 7. What I could not verify

- **Nothing was run.** No test, no browser, no helper. All of the above is from reading the code on 2026-12-19, while five other writers were changing wording in the same folder. They change sentences, not what the code does, but line numbers may have moved.
- **How long Chrome lets a read run after Easel's pages are closed** (P11). The code does not stop it. Chrome ends an idle background script after about 30 seconds and any one piece of work after 5 minutes, by its documentation. "Within a few minutes" is written to be safe on both counts. If you would rather keep the old promise to the letter, the fix is an engineer's: have `worker.js` stop a read when the last Easel page closes. Then P11 is not needed, and neither is the same caveat on the store listing's line "reads only while Easel is open, never when it's closed."
- **Whether OpenAI's sign-in really passes your name.** Easel asks for it (the `profile` permission) and keeps the whole sign-in record OpenAI returns, but reads only the email address and the account identifier out of it (`lib/chatgpt.js` 232 to 238, 307). The policy's "your name and email address" is the safe wording and stays.
- **What the token can and cannot open at OpenAI,** and whether "removing Easel under Settings in ChatGPT" is where OpenAI puts that control. Both are OpenAI's side. The code asks only for the permission to use the plan.
- **That removing Easel from Chrome clears everything it kept.** This is how Chrome treats an extension's storage. Not tried.
- **What happens to an answer in progress when AI is turned off with Claude.** Easel then asks the helper to delete its folder at once (`worker.js` 742) without stopping the answer, which is reading from that folder. Whether Claude Code still finishes is Claude Code's behaviour. P32 is worded so that it is true either way ("except to finish an answer"), and promises no more than that.
- **What a school's Canvas records.** Easel's reads reach Canvas as your own browser, signed in as you. Whether a school's Canvas keeps a record of them is not something the code shows, so the proposal says nothing about it.

---

## 8. The whole proposed policy

Plain text, section by section, with every row above applied. Curly quotation marks and apostrophes as on the page. Three kinds of marks are for you and come out before it is put into the page:

- `[Add]` at the start of an added passage, `[Add, optional]` for the two optional ones.
- `[test]` after a phrase that needs the test's phrase updated.
- `[link: …]` where a link goes. The links are the ones the page has today.

Lines that begin with "- " are list items.

```
Easel: privacy policy

Last changed on (the day the new text is published).

Easel is a browser extension that shows a student what is due in their Canvas classes and how their grade is built.

The short version: Easel reads your own Canvas with the login your browser already has, and keeps what it reads on your computer. By default, nothing leaves it. If you turn on the optional AI features, the text they work with goes to OpenAI or Anthropic under your own ChatGPT or Claude account, and to no one else. The makers of Easel never receive any of it.

Easel is an independent project, not affiliated with or endorsed by Instructure (the maker of Canvas), OpenAI or Anthropic.


What Easel reads

From the Canvas site you name on its first page, for the classes you are enrolled in as a student:

- Your classes, and your current grade in each
- Assignments, with their instructions, rubrics, due dates, grade categories and weights, whether you have submitted them, and your scores
- This term’s announcements and calendar events
- Each class’s syllabus page and the files that page links to
- Each class’s modules and front page: what is listed in them, the pages in them, and the documents that the modules, those pages, the announcements, and the assignment instructions link to, such as lecture slides, study guides, and handouts
- When you open an assignment in Easel: that assignment’s full instructions, the pages and files they link to, and the files you have already submitted for it

Of these documents, Easel does not read recordings, files larger than 25 MB, or files locked in Canvas.


How it reads

With the login your browser already has for Canvas. Easel never sees, asks for, or stores your password [test], and it uses no Canvas access token. It only ever reads. It cannot submit work, change a grade, post, or change anything else in Canvas.

It reads when you connect your Canvas, when you open its dashboard, when you open an assignment in it, when you click Refresh [test], and when you come back to its tab after Canvas could not be read. A class’s modules and files take longer to read than the rest. After one of these reads, Easel goes on reading them for as long as its dashboard stays open.

Easel starts reading Canvas only while one of its pages is open, also when that tab is behind others, and never after its pages are closed [test]. A read that is under way when you close them is not stopped immediately. It ends within a few minutes, and nothing new is started.

To find your Canvas on its first page, Easel looks at the addresses of any instructure.com tabs you have open and asks up to three of those sites whether they respond like Canvas. A link you enter is checked the same way. These questions are asked without your login and carry none of your data.


Where it is kept

In your browser, on your computer, in the storage Chrome gives Easel. Of a class’s syllabus, modules, and pages, and of the files they link to, Easel keeps the text it read, not the files themselves. When you open an assignment, the files its instructions link to and the files you submitted for it are kept as they are, so that you can download them with the assignment’s “Prompt for your own AI.” The limit is 30 MB for one assignment. [Add, optional] What you do with that prompt is up to you. Easel sends it nowhere.

[Add] Easel also keeps what you do in it: the items you mark done or add, the grade you aim for in each class, your Ask Easel conversation, and what AI wrote for you. All of this is kept until you erase it or remove Easel from Chrome.

If you use AI with Claude, there is one more place. When you ask a question, Easel’s helper, a small program you install for Claude, gives Claude Code a copy of your class data in the .easel folder in your home folder. Claude Code also keeps its own record of each conversation, as it does for anything else you ask it. Both are kept on your computer. What Claude Code sends on to Anthropic is in the next section.


What the makers of Easel receive

The makers of Easel run no server that receives your data, and receive nothing. There are no accounts, no analytics, no advertising, and no tracking.


What can leave your computer, and when

By default, nothing. With AI off, Easel sends your data to no one.

Easel has optional AI features: short summaries of announcements and assignments, a grade calculated from the syllabus, and Ask Easel, which answers questions about your classes. They are off until you turn them on. You turn them on by setting up Claude or connecting ChatGPT under AI in Settings, and a switch there turns them off again. They run on Claude or ChatGPT, whichever you choose, on your own account. If you turn them on, this is what is handed over:

- For a summary of an announcement: its title and text, its class, and the date it was posted
- For a summary of an assignment: its instructions and rubric, the text of the pages its instructions link to, the details Canvas lists for it (its class, dates, points, Canvas address, and how it is submitted), and the passages of the class that mention it
- When Easel reads how a grade is built: the text of the syllabus, and the names, point values, and categories of the gradebook columns (not your scores)
- For a question you ask: the question, the earlier messages of the same conversation, and a copy of your class data, which includes your scores and grades, the items you added or marked done, and the text of your classes’ pages and files

[Add] With AI on, Easel does not ask before each of these. A syllabus is handed over after Canvas has been read, an announcement when the Updates tab shows it, an assignment when you open it, and a question when you ask it. A summary or a grade breakdown is written once and kept, and written again only when what it was written from changes in Canvas. A summary also carries the day’s date. A question carries the date, the time, and your time zone.

With Claude, Easel hands these to Claude Code, a program from Anthropic that runs on your own computer. The setup command for Claude installs it if it is not there yet, and you sign in to it with your own Claude account. Claude Code then sends what it was given to Anthropic, under your own account, the same way it does with anything else you ask it. What Anthropic does with it is covered by [link: Anthropic’s privacy policy] and the terms of your own Claude account, not by this policy. Easel itself sends nothing.

With ChatGPT, you sign in on OpenAI’s own page and allow Easel to use your ChatGPT plan. Easel then sends these from your browser straight to OpenAI, under your own account, and to no one else. What OpenAI does with them is covered by [link: OpenAI’s privacy policy] and the terms of your own ChatGPT account, not by this policy.

When you sign in, OpenAI tells Easel which account it is, by your name and email address, and gives it a sign-in token. Easel keeps these in this browser, to show which account is connected and to stay signed in. It sends them to no one but OpenAI. At each sign-in, Easel also sends OpenAI a random identifier that it made for this copy of Easel. The identifier is kept in this browser until you click “Erase everything” or remove Easel from Chrome. The token lets Easel ask OpenAI’s models on your plan, and nothing else. It does not open your ChatGPT conversations. It is never part of an export of your data.

To take the permission back, click “Sign out of ChatGPT” under AI in Settings, or remove Easel under Settings in ChatGPT. When you sign out, Easel removes the token. It keeps your email address and two identifiers from OpenAI, one for your account and one for the connection, so that it can show which account was last connected. They are kept until you click “Erase everything” or remove Easel from Chrome. If Easel cannot reach OpenAI when you sign out, it removes the token from this browser and says so. Then remove Easel under Settings in ChatGPT to be sure.

Either way, Easel holds no API key and never sees your password. When you turn AI off, Easel hands over nothing more, except to finish an answer that is already being written. [Add] If you use Claude, turning AI off or switching to ChatGPT also asks the helper to delete its copy of your class data.


What Easel does not do

- It does not sell your data.
- It does not share your data with anyone, unless you turn on AI. Then what is listed above goes to the AI service you chose, under your own account, and to no one else.
- It does not use your data for anything except showing you your own coursework.
- It does not use your data to determine creditworthiness or for lending.
- It does not load or run code from the network.

Easel’s use of the information it reads and receives adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements.

[Add] The setup command for Claude is separate from Easel in Chrome. You run it yourself in Terminal. It downloads Easel’s helper from the Easel project’s pages on GitHub, a copy of Node from nodejs.org if your computer has none it can use, and Claude Code from Anthropic if it is not installed. These are downloads. The command sends none of your data.


Seeing and removing what is kept

The “[link: Your data]” part of Settings lists what is kept and lets you export all of it as a ZIP file. The ChatGPT sign-in is kept apart from that list. It is shown under AI in Settings and is never in the export.

To remove everything, click “Erase everything” there. If you connected ChatGPT, this also signs Easel out of ChatGPT. If you used Claude, it also asks the helper to delete the copy of your class data that it keeps for Claude Code. Removing Easel from Chrome also removes everything it kept in Chrome.

Erasing has limits. If the helper cannot be reached when you erase, or cannot delete its copy, Easel says so. Removing Easel from Chrome does not remove the folder the helper uses either. In both cases, if you used Claude, delete the .easel folder in your home folder yourself. This also removes the helper. Easel does not remove the records that Claude Code keeps of your conversations. They are removed as Claude Code describes. [Add] If Easel cannot reach OpenAI when it signs out, it says so. Then remove Easel under Settings in ChatGPT.


[Add, optional] Younger students and schools

Easel does not ask your age and has no accounts, so the makers of Easel receive nothing from anyone who uses it, whatever their age. Easel reads only what your own Canvas account can open. The AI features need a Claude or ChatGPT account of your own. Anthropic and OpenAI decide who may have one.


Changes

If this policy changes, the date at the top changes with it, and the new text is published at the same address and inside Easel.


Contact

If you have a question about this policy or about Easel, open an issue on [link: the Easel page on GitHub]. [Add, optional] An issue there is public, so leave out anything private.
```

One thing to know when it is put into the page: `store/package.js` makes the published copy from this page and takes out links that lead into Easel, keeping their words. "Your data" and "under AI in Settings" read the same in both copies.
