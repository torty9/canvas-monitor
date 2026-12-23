# Easel: voice and style guide

> **2026-12-19.** `APPLE.md` is the second pass. It holds every rule here against Apple's own guides, read at the source, and changes some of them: the serial comma, click and press, quotation marks around a control's name, and the others in its section 3. Where the two files differ, `APPLE.md` is right. The rules below have been brought into line; the worked examples in sections 5 and 6 still show the words of 2026-12-07, and some of those strings have changed since.

For every writer on the rewrite. This is the brief. If two of you working apart would write a line differently, the answer should be in here; if it is not, ask the lead rather than guess.

Read with it: `EXCEPTIONS.md` (the sentences nobody rewords, and why) and, for the store's own fields, `store/listing.md`.

Line numbers are from the working tree on 2026-12-07. Other people are editing the same files, so find a string by its words, not its number.

---

## 0. The standard

Easel is a calm page for a stressed person. The words have one job: tell a student the truth about their coursework in the fewest plain words, and then get out of the way.

The method is the one Apple publishes for interface writing: decide the voice, vary only the tone, check that every word needs to be there, be consistent to the letter. The voice is Easel's own. Three hard limits:

- Nothing in any copy may suggest Apple made, approved or is connected with Easel. No Apple product names, trademarks or design-language names, no borrowed or echoed Apple taglines, no parody of one.
- Every claim is true of the product today. Read-only. Kept in the browser. AI optional, on the student's own account. The calculated grade is a calculation.
- English only. The name is Easel.

The previous copy pass (2026-12-02) made the text plain and precise. Most of it is right. **Your default is to leave a string alone.** Change it only when it breaks a rule in this guide, and say which rule.

---

## 1. Who we are talking to, and what they feel

One person: a student, 16 to 25, in Chrome on a laptop, with Canvas open in another tab. They did not come to read. They came to find out how bad it is.

| Moment | What they feel | What the words do | Tone |
|---|---|---|---|
| First run | Mild suspicion. "What does this thing do with my school account?" | One task, one field. The three promises in sight before they type anything. | Plain, brief, sure |
| A normal morning | Hurried. Wants one answer: what is next? | The answer is the first line on the page. Nothing else competes with it. | Quiet, almost silent |
| An overdue item | A drop in the stomach. Shame, sometimes panic. | State it as a fact. Then the most useful true thing: whether Canvas still accepts it. | Level. Never red-pen, never cheerful |
| A grade surprise | Alarm, then doubt: "Which number is real?" | Say where each number comes from. Say what the difference may mean. Never call either one "your real grade". | Exact, unhurried |
| An error | "Did I break it? Is my data gone?" | What happened, what the page is showing meanwhile, the one thing to do. | Matter-of-fact. No apology, no "oops" |
| Turning on AI | Curious and wary. "Where does my stuff go? Does it cost?" | Say what is sent, to whom, under whose account, before the button. | Careful, complete, still short |
| Erasing | Deliberate, a little anxious | Say exactly what is gone for good and what is untouched. | Formal by one notch |
| Everything done | Relief, and a flicker of distrust: "Is it really nothing?" | Confirm it and prove it: when Easel last looked. | Warm by one notch. Still no exclamation mark |

The voice never changes. The tone moves only as far as the last column says.

---

## 2. The voice in seven principles

Each has a before and after from Easel's own strings.

**1. Say the thing first.** The first words carry the news. Reasons and instructions follow.

- Before: `No calculated grade: the syllabus does not say how the grade is built.` (`dashboard.js` 781)
- After: `No calculated grade. The syllabus doesn’t say how the grade is built.`

**2. One word for one thing.** If Canvas "accepts" it in one place it does not "take" it in another. See the vocabulary in section 4.

- Before: `handed in, not graded yet` (`dashboard.js` 933) beside `Submitted` (`dashboard.js` 296)
- After: `submitted, not graded yet`

**3. Fact, meaning, next step.** Trouble is written in that order and stops there. No blame, no feelings, no interjections.

- Before: `Easel couldn’t draw this tab` / `The other tabs still work. Press Refresh. If it stays like this, reload the page.` (`dashboard.js` 494)
- After: `This tab can’t be shown right now` / `The other tabs still work. Press Refresh, or reload the page if that doesn’t help.`

**4. Say whose number it is.** Every figure names its source: Canvas shows, Easel calculates, the syllabus says. Easel never says "your real grade", "you will get", "you are on track".

- Before: `The number on the right is Easel’s own calculation, not a grade from Canvas.` (`dashboard.js` 767; "on the right" is false on a phone, where the tiles stack)
- After: `The number here is Easel’s calculation, not a grade from Canvas.`

**5. Easel is not a person.** It does not say "I" or "we", does not apologise, does not celebrate, does not speak in the student's voice ("my grade"). It is named "Easel" when it acts and left out when the sentence works without it.

- Before: `What would a score do to my grade?` (`assignment-panel.js` 107)
- After: `Try a score` with the line `See what it would do to your grade in BIO 101.`

**6. No developer words.** The student never meets storage, background, extension internals, draw, fetch, sync, helper program, token.

- Before: `Everything Easel keeps in this browser is erased, but Easel’s background part didn’t answer.` (`data-page.js` 132)
- After: `Everything Easel keeps in this browser is erased. Easel couldn’t confirm the rest.` (then the two existing sentences on ChatGPT and Claude, unchanged in meaning)

**7. Short where it is a label, complete where it is a promise.** A button is one to three words. A privacy statement is as long as the truth needs and not a word shorter.

- Before: `Read it` (`settings.html` 49)
- After: `Read the policy`
- And the other way: `AI read the breakdown from the syllabus and matched it to your gradebook. The arithmetic is Easel’s. Check it against the syllabus before relying on it.` (`dashboard.js` 814) stays word for word. It is long because it has to be.

---

## 3. Mechanics. Decided, not discussed

### 3.1 Capitalisation

**Sentence case for everything.** First word and proper names take a capital; nothing else does. This holds for page titles, section heads, dialog titles, buttons, links, tabs, labels, tiles, badges, toasts, tooltips and aria-labels.

`Add item` · `Mark done` · `Open in Canvas` · `Erase everything` · `How this grade is built` · `Next 7 days`

Proper names, capitalised wherever they appear, including mid-sentence:

- Easel's places and features: **To Do**, **Classes**, **Updates**, **Ask Easel**, **Settings**. (In running text: "the To Do tab", "under AI in Settings".)
- Other people's names, exactly as their owners write them: **Canvas**, **Claude**, **Claude Code**, **ChatGPT**, **Anthropic**, **OpenAI**, **Chrome**, **Chrome Web Store**, **Terminal**, **Mac**, **Linux**, **Instructure**.
- **AI** is always two capitals.
- A control referred to in a sentence is written exactly as it appears on screen. A name of one word, or a capitalized name, takes no quotation marks: "Click Refresh", "choose Allow", "under AI in Settings". A name of two or more words in sentence case takes curly ones: "Click “Erase everything” in Settings". (`APPLE.md` 3.3.)

Never all capitals, in the interface or anywhere else. The section heads of the Chrome Web Store description are in sentence case, each on a line of its own (`APPLE.md` 3.12).

> Decided by the owner on 2026-12-07: sentence case everywhere, names as names.

### 3.2 Punctuation

| Mark | Rule |
|---|---|
| Full stop | A complete sentence ends with one, however short: `You’re all caught up.` A fragment never does: buttons, tabs, labels, tiles, badges, headings, list rows, toasts (`Marked done: Reading response 11`). A fragment followed by a sentence takes a stop on both: `Not attached. Open it in Canvas.` |
| Question mark | Only for a real question Easel asks the student: `Erase everything?` Headings and disclosure labels are not questions. |
| Exclamation mark | Never. Anywhere. |
| Ellipsis | The single character `…`, and only for something in progress: `Refreshing…`, `Checking canvas.school.edu…`, `Waiting for Terminal…`. Not in placeholders, not on buttons that open something, not for suspense. |
| Colon | Introduces a name or a list: `Marked done: Lab 9 report`, `Next up: Problem set 12`. It does not join two sentences; use a full stop. Lower case after a colon unless a name follows. |
| Comma | The serial comma, always: `assignments, grades, and announcements`. A list of two takes none. (`APPLE.md` 3.1.) |
| Middle dot | ` · ` (with spaces) separates short facts on one line: `HIS 110 · Essays (50% of grade) · 100 pts`. Never a pipe, slash or bullet. |
| Dashes | No em dash and no spaced hyphen in the interface. Use a full stop or a colon. An en dash only in a numeric range (`80–90%`). |
| Semicolon | Not in the interface. Two sentences. |
| Quotation marks | Curly: `“ ”` and `’`. Around words quoted from Canvas (an assignment's own title in a sentence, a passage from a syllabus), and around a control's name of two or more words in sentence case (`APPLE.md` 3.3). A full stop or comma after a control's name goes inside the closing mark. In `store/listing.json` and the manifest use straight `'` and `"`: they are plain-text fields, and the tests match straight marks. |
| Parentheses | For a count after a label, `Show done (3)`, and a unit after a name, `A (93%)`. Not for asides. |
| Contractions | Yes, throughout the interface: can’t, couldn’t, doesn’t, isn’t, it’s, you’re, what’s, there’s. Not with nouns ("Canvas’s down"), not "it’d", "should’ve". **Exception:** in the privacy policy, and wherever one of the four promises is being made, write the negative in full: `It does not sell your data.` `Easel never changes anything in Canvas.` The full form is how Easel sounds when it is giving its word. |

### 3.3 Numbers, dates, times

- **Counts and measures are numerals, always**, including one and zero: `1 overdue`, `2 items left`, `0`. Words only inside a fixed phrase in long-form copy ("one page", "in one step").
- **A number never starts a sentence spelled out.** `3 due today.` is right.
- **Thousands** take the locale's separator (the code already does this).
- **Dates** come from the browser's locale. Do not hand-write a date format. In examples, write them the way a US locale shows them: `Monday, December 7` (the line above the greeting), `Wednesday, Dec 9` (day heads), `Dec 9, 11:59 PM` (rows and tiles). No ordinals ("7th"), no year unless it is not this year.
- **Today and Tomorrow** replace the date where the code allows, capitalised as labels, lower case inside a sentence: `due tomorrow`.
- **Relative time** is always `in 3 days`, `in 10 hours`, `2 days ago`, `just now`. Hours and days are spelled out. Minutes are `min`, never pluralised: `5 min ago`, `in 5 min`. (Today the rows can say "in 5 mins": `relative()` in `dashboard.js` 112 pluralises it. Flag for a one-word code fix; not copy.)
- **Late work** is counted the same way as everything else: `29 hours ago`. Not "29 hours late", not "1 day overdue". The heading already says Overdue; the row only gives the time.
- **Percentages:** numeral and sign, no space, at most one decimal, no trailing zero: `94%`, `91.4%`.
- **A difference between two percentages** is in `percentage points`, in full, because "points" already means assignment points everywhere else in Easel.
- **Points:** `pts` in the compact line of a row or table (`25 pts`), `points` in a sentence (`45 of 50 points`).
- **Grades:** the letter as Canvas or the syllabus gives it, `A-`, `B+`. A letter with its cutoff: `A (93%)`. A missing grade is an en dash `–` in a tile and the words `No grade yet` in a sentence.
- **Sizes:** `24 KB`, `1.2 MB`. A space, capitals.
- **No "e.g." and no "etc."** Write `like 85`, `such as`, or just give the example. (`dashboard.js` 895: placeholder `e.g. 85` becomes `85`.)
- **Spelling is American** in everything a student reads: summarize, color, canceled, labeled. (`README.md` says "MIT licence", and a test checks that spelling; leave it or change both.)

### 3.4 Who is who

| Who | How we write it |
|---|---|
| The student | **you / your**. Never "the user", "the student", "students" in the interface. Use "your" only where ownership is the point (`Your data`, `your own Claude or ChatGPT account`) or where the sentence is unclear without it. `Favorites` beats `Your favorites`; `Next up` beats `Your next item`. Never **my / I**: Easel does not speak as the student. |
| Easel | **Easel**, third person, when it does something: `Easel reads your classes here.` Never "I", "we", "our", "us". Leave it out when the sentence stands without it: `Couldn’t reach Canvas.` not `Easel couldn’t reach Canvas.` Do not start two sentences in a row with "Easel". Never "the extension", "the app", "this tool" in the interface (the store listing and README may say "Chrome extension" once, to say what it is). |
| The people behind it | **the makers of Easel**, only in privacy statements: `The makers of Easel receive nothing.` |
| Canvas | **Canvas**, always capital, never "the LMS", "the portal", "your school's system". `your school’s Canvas` when we mean the site to connect; `Canvas` after that. No possessive: `the grade in Canvas`, not "Canvas’s grade". Canvas is described by what it does, without judgement: it "lists", "shows", "reports", "accepts", "has no date for". It does not "hide", "bury", "fail" or "get wrong" (see decision 5 for the one place marketing may be sharper). |
| The teacher | **teacher** in long-form copy (store, README). In the interface, avoid the word: say what was posted and where. Never "instructor", "professor", "prof". |
| AI | **AI**, no article, as the name of the switch and the feature: `Turn on AI`, `With AI on`, `AI is off`, `written by AI`. In the interface never "the AI", "an AI", "your AI" for Easel's own feature. Long-form copy may say "the AI" where it means the service you chose. |
| The AI services | By name. **Claude** and **ChatGPT** are what the student chooses and has an account with. **Claude Code** is the program on their computer. **Anthropic** and **OpenAI** are named only when we say where text goes. When something fails, name the one that failed: `ChatGPT isn’t answering right now.` |
| The student's own AI tool | The assignment prompt is for "your own AI", a tool the student already uses, which is not Easel's AI feature. Keep the word **own** every time, so the two are never confused. |
| Where things are kept | **in this browser** for where Easel keeps things. **on this computer** when the contrast is with a server or with the AI services. **in your browser, on your computer** in long-form copy (a test matches these words in the listing). **Chrome** only when Chrome itself acts: `Chrome asks once whether Easel may read that site.` Never "this Chrome", "locally", "on-device", "client-side". |

### 3.5 Telling someone what to do

- Best: do not describe the action at all. Put a button there and name it for its result: `Try again`, `Sign in to Canvas`, `Open Settings`.
- When a sentence must name the action: anything on screen is **clicked** (`Click Refresh`, `Click a row`); keys are **pressed** (`press Return`); an option in a prompt of Chrome's is **chosen** (`choose Allow`); information is **entered**, text is **pasted**, and **typed** only where the keys are the point (`APPLE.md` 3.2).
- Name the control. Never "the button", "the link above", "here". (`Press the button…` appears eight times, in `ai-page.js`, `worker.js` and `lib/chatgpt.js`; each becomes the button's own name: `Press Continue with ChatGPT again`, `Press Sign in with Claude to try again`.)
- Never say where something is on the screen ("on the right", "below", "above") unless it is true at every width. `listed below` is safe in a sheet that only scrolls down; `on the right` is not.
- Keys: `Return`, `Space`, `⌘C`, `Ctrl+C`. Give the Mac form and the other form where both apply, as the code already does.

### 3.6 Length

- Top-bar labels: two words at most, ten characters or fewer where possible (`Add item`, `Ask Easel`). They fold to icons on narrow windows, so each also needs an aria-label and a tooltip.
- Buttons: one to three words, 22 characters at most, so two fit side by side at 360 px. `Continue with ChatGPT` (21) is the ceiling.
- Stat tile labels: two words, 12 characters.
- Section heads: one to four words.
- Notes under a setting: one sentence.
- Toasts: one line at 360 px after the name is cut short. Put the verb first so truncation eats the name, not the news.
- Banners: two sentences at most before the buttons.
- Chrome Web Store summary: 132 characters. `store/listing.md` states the summary's length and a test compares it; change both together.

---

## 4. Vocabulary: one word for one thing

### 4.1 Easel's own nouns

| Term | Means | Replaces / never |
|---|---|---|
| **To Do** | The first tab: what is due, by day | "Tasks", "Planner", "Agenda", "to-do list" as a name |
| **Classes** | The second tab: each grade and what it is made of | "Courses", "Grades" |
| **Updates** | The third tab: announcements and what changed | "News", "Feed", "Inbox" |
| **Ask Easel** | The chat. Verb and name; never "the chatbot", "the assistant", "Easel AI" | "chat" is allowed as a common noun for a conversation: `New chat`, `Close chat` |
| **Settings** | The settings page and its four parts: Canvas, AI, Your data, Help | "Preferences", "Options" |
| **dashboard** | Easel's main page as a whole, lower case, only where the page needs a name: `Back to dashboard`, the tour, the privacy policy | Not for Canvas's own dashboard unless we say "your Canvas dashboard" |
| **class** | One of the student's classes | "course" (Canvas's word; students say class) |
| **item** | Any one row on To Do. Also the thing you add | "task", "to-do", "entry", "thing" (`on the 2 things left`, `dashboard.js` 926, becomes `on the 2 items left`) |
| **assignment** | An item that comes from Canvas's assignment list | Use "item" when the row might be something the student added |
| **due / due date** | The date Canvas has on an item | |
| **deadline** | A date stated somewhere else (syllabus, announcement), or one the student adds | Do not swap with "due date" |
| **overdue** | Past its due date, not submitted, still accepted | "late", "past due", "missing". Where the code knows only that a date has passed, say `has passed` (`· past due`, `dashboard.js` 933, becomes `· has passed`) |
| **submitted / graded / excused** | What Canvas says about an item. Canvas's words, kept | "handed in", "turned in", "complete" |
| **done / marked done** | What the student says about an item, by hand | "completed", "checked off", "finished", "ticked" |
| **extra credit** | Work that can only add to a grade | "bonus work"; "bonus points" stays only as the unit when an item has no point total |
| **announcement** | A Canvas announcement | "post", "message", "update" (Updates is the tab, not the thing) |
| **syllabus** | The class's syllabus text and files as Easel read them | Plural "syllabi" avoided: "each syllabus" |
| **module, page, file, rubric** | Canvas's words, kept, lower case | "materials", "resources", "documents" in the interface (long-form copy may say "documents" for PDF, Word and PowerPoint files, as the listing does) |
| **the grade in Canvas** / tile label `In Canvas` | The grade Canvas reports | "your real grade", "official grade", "actual grade", "Canvas’s grade" |
| **calculated grade** / tile label `Calculated by Easel` | The number Easel works out from the scores in Canvas and the syllabus's breakdown | "predicted", "projected", "estimated", "true", "corrected" grade. It is a calculation, never a promise |
| **category** | A weighted part of a grade (Labs, Exams) | "group", "bucket", "weight group" |
| **summary** | A short version of an announcement or assignment, written by AI | "digest", "TL;DR", "overview", "recap" |
| **Found elsewhere in Canvas** | What the rest of the class says about an assignment | Keep exactly; it appears in the store's version notes |
| **Canvas link** | The address of the student's Canvas | "URL", "address", "domain", "site" |
| **Your data** | The part of Settings that lists, exports and erases what is kept | "Storage", "Data management" |
| **Easel’s helper** | The small program that connects Easel to Claude Code. "Easel’s helper" on first mention in a view, then "the helper". (The Terminal script says "Easel's helper" and cannot change, so this is the form.) | "the Easel helper", "host", "native app", "helper program" (a test bans that phrase in the listing), "the helper for Claude Code", "the Claude helper", "bridge" |

Names follow one pattern. A place is a plain noun (To Do, Classes, Updates, Settings). An action is a verb and its object. Only Ask Easel carries the product's name: no "Easel AI" or "Easel Grades", and no coined words, "smart", "magic", "copilot" or "hub". The name is Easel, never in capitals or with a mark, and "Canvas" is never styled or placed as part of it.

Never claimed, in any wording: that a student will never miss a deadline; that Easel improves or predicts a grade or saves hours; that it is the best, first or only; that it works with every school; that anyone has approved or recommends it; "private by design", "100%" or "end to end". No user counts, ratings or testimonials except as the store shows them. AI is never the product: each mention says it is off until turned on and runs on the student's own account.

### 4.2 Easel's verbs

| Verb | Use | Never |
|---|---|---|
| **read** | What Easel does to Canvas. The word that carries the promise: Easel reads, and only reads | "sync", "fetch", "pull", "scrape", "import", "load", "crawl", "access", "monitor", "scan" |
| **Refresh** | The student's action: read Canvas again now. The button's name | "Reload" (that is the page), "Sync", "Update" as a button |
| **Updated** | The status after a read: `Updated 5 min ago`, `Not updated yet`, `Last updated 7 hours ago`, `Couldn’t update from Canvas.` | "Synced", "Fetched", "Last read" in the status line |
| **reload** | Reloading the browser page, when that is the fix | |
| **connect** | Giving Easel a Canvas link; connecting ChatGPT | "link up", "pair", "integrate", "hook up" |
| **turn on / turn off** | AI | "enable", "disable", "activate", "switch on" |
| **sign in / sign out** (verb), **sign-in** (noun) | Canvas, Claude, ChatGPT | "log in", "log out", "log on". The noun "login" survives in exactly one phrase, `the login your browser already has`, because it is in the privacy policy and the listing |
| **set up** (verb), **setup** (adjective: `setup command`) | Claude | "install" for the whole process, "configure" |
| **Mark done / Undo** | The circle on a row and the button in an assignment | "Complete", "Check off", "Tick", "Unmark", "Revert" |
| **Add item / Remove** | Something Canvas doesn't list | "Create", "New", "Delete" for an added item |
| **Erase everything** | Removing all Easel keeps. Erase, because it cannot be brought back | "Delete all", "Clear", "Reset", "Wipe" |
| **Export** | A ZIP of what is kept | "Download my data", "Backup" |
| **keep / kept** | What Easel holds in the browser | "store", "save" (save is for a file going to Downloads), "cache", "persist" |
| **send / hand to** | What happens to text when AI is on. ChatGPT: Easel **sends** it to OpenAI. Claude: Easel **hands** it to Claude Code, which sends it to Anthropic. The two verbs are a factual difference; do not merge them | "share", "upload", "transmit", "process" |
| **calculate** | Easel's arithmetic on grades | "predict", "estimate", "compute", "figure out". "work out" only with "how a grade is built" and in long-form copy |
| **answer** | What Ask Easel does; also what Canvas and the AI services do or fail to do: `Canvas didn’t answer in time.` | "respond" is allowed only in `isn’t responding right now` |

### 4.3 Words that never appear in the interface

sync · fetch · cache · token · API · endpoint · storage · background (script, part, page) · service worker · native messaging · host · extension-only · localhost · payload · parse · render · draw · null · invalid · error (as a title; say what happened) · oops · uh-oh · sorry · please · unfortunately · simply · just (as "merely") · easy · easily · seamless · powerful · smart · magic · supercharge · awesome · great news · congrats · you’ve got this · hang tight · whoops · hooray

`store/package.js` already rejects **extension-only**, **localhost** and **Easel Sync** on any page or page script outside comments. The rest of the list is on you.

"Please" and "sorry" are left out because Easel is not a person and has nothing to plead or regret; an instruction is clearer without them.

---

## 5. Patterns

Each pattern has a template, examples as they should read (most are today's words; the changed ones are in section 6), and what to avoid.

### 5.1 Buttons and links

**Template:** verb, or verb + object. Names the result of pressing it.

`Refresh` · `Add item` · `Mark done` · `Open in Canvas` · `Try again` · `Sign in to Canvas` · `Erase everything` · `Set up Claude`

- A button that is working says so with an ellipsis and keeps its width in mind: `Add` becomes `Adding…`, `Connect` becomes `Checking…`.
- `Cancel` is always the word for backing out of a dialog. `Not now` is for declining an offer that will be made again. `Done` ends a flow. `Next` and `Back` move inside one. `OK` only closes a message that asks nothing.
- A link inside a sentence is the words for where it goes: `Turn on AI`, `Check AI in Settings`, `Privacy`. Never "click here", "learn more", "this page".
- A link that leaves Easel for Canvas says so: `Grades in Canvas`, `Syllabus in Canvas`, `Open in Canvas`.
- Disclosure rows (the lines that open to show more) are noun phrases, not questions: `How this grade is built`, `What gets sent, and where`, `More details`.

### 5.2 Headings and section heads

**Template:** the name of what is under it. One to four words. No verb unless the section is an action.

`Overdue` · `Upcoming` · `No due date` · `Marked done` · `Not in Canvas` · `Announcements` · `What changed` · `Your data`

A section head may carry a quiet second part in the same line, lower case, no stop: `Upcoming` `9 to do` · `Announcements` `that mention a date`. Keep it to five words.

A page-level line under a title (Classes, Updates) is one sentence that says what the page shows. It does not explain why the page exists.

### 5.3 The greeting and the line under it

**Template:** `Good morning | afternoon | evening` and nothing else in the title. No name (Easel does not read one), no punctuation, no "Welcome back".

The line under it is the most important sentence in the product. **Template:** the worst news first, in bold and as a count; then the next thing to do, by name, with when.

`**1 overdue.** Next up: **Problem set 12**, due in 10 hours.`

The states that exist today, all of which are right as written (`dashboard.js` 542–544):

- `Next up: **{name}**, due {when}.`
- `**{n} overdue.** Nothing else with a date is left to do.`
- `Nothing with a date is left to do.`
- `You’re all caught up.`
- `Canvas lists no classes for you right now.`

Do not add encouragement, a quote, a streak or a second sentence of colour. A further state needs the owner's choice.

### 5.4 Stat tiles

**Template:** a numeral, and a label of one or two words that reads as a filter.

`1` `Overdue` · `1` `Due today` · `7` `Next 7 days` · `1` `Extra credit`

The label never changes with the count (no "1 item overdue"). Zero is shown as `0`. The tooltip says what a click does: `Show only: overdue`, `Show everything again` (both fine as they are; the colon introduces a name).

### 5.5 Empty states

**Template:** a title of two to four words that says what is true. One sentence that proves it or says why. A button only when there is a useful next step.

| State | Title | Line | Button |
|---|---|---|---|
| Nothing left | `Nothing due` | `Updated 5 minutes ago. New work shows up when you open Easel or press Refresh.` | `Add item` |
| All done | `All done` | `Everything with a date is done.` | |
| Nothing ahead | `Nothing coming up` | `Canvas lists nothing graded with a date ahead.` | |
| No classes | `No classes right now` | `Canvas lists no current classes for this account. That’s normal between terms. If this is the wrong Canvas or the wrong account, change it in Settings.` | `Open Settings` |

An empty state is not a place for a joke, an illustration caption or a pat on the back. "Nothing due" is the reward.

### 5.6 Toasts

**Template:** `{What happened}: {name}` and, when it can be taken back, `Undo`. A fragment; no full stop. Six seconds.

`Marked done: Reading response 11` `Undo` · `Back on your list: Reading response 11` · `Removed: Final exam` `Undo`

Spoken version, already right: `Marked done: Reading response 11. Undo is available.`

A toast confirms something the student just did. It never brings bad news; that is a banner.

### 5.7 Banners and errors

**Template:** three parts, in this order, in at most two sentences and one or two buttons.

1. **What happened**, in bold, as a plain statement with Canvas or the AI service as the subject where it is their state: `Canvas isn’t responding right now.`
2. **What it means for you:** what the page is showing meanwhile. `This page shows Canvas as of 5 minutes ago.`
3. **What to do:** a button named for the fix. `Try again` · `Sign in to Canvas` · `Open Canvas` · `Refresh`

The raw reason (an error number, a message from Chrome) goes behind `Details`, never in the sentence.

Rules:

- The subject of an error is never "you". `You’re signed out of Canvas.` is a state, not a fault, and is fine. `You entered an invalid link` is not.
- Tell them how to get it right, not what they got wrong: `Type a percentage from 1 to 110, like 85.`
- If Easel cannot tell which of two things happened, say so plainly: `Couldn’t reach Canvas. You may be signed out.`
- Stale data is not an error. `Last updated 7 hours ago.` and a `Refresh` button is the whole banner.
- One problem, one banner. Do not stack a reason on a reason: `Couldn’t refresh: Easel was updated. Reload this page.` becomes `Couldn’t refresh. Easel was updated. Reload this page.` The full rule for a reason joined to a sentence is 5.18.
- Inline errors sit beside the field, are one sentence, and stay until the field is fixed.

### 5.8 Confirming something that cannot be undone

Only one thing in Easel needs this: Erase everything. (Mark done, Remove and New chat can be undone or cost little, so they get a toast or nothing.)

**Template:**

- **Title:** the action as a question, same words as the button that opened it. `Erase everything?`
- **Body:** what is gone for good; what happens to connected services; what is untouched. Complete sentences. No "Are you sure".
- **Buttons:** `Cancel`, then the action by its own name: `Erase everything`. Never `Yes`, `OK`, `Confirm`.

Keyboard focus starts on Cancel (it does). The erase button is never the blue default.

### 5.9 The first screen and the tour

- The first screen has one task. Title: a verb and its object. One sentence on what to paste and how Easel reads. The three promises on one line. Help for finding the link, one click away.
- A tour step is a title of two to four words and at most two sentences. The first sentence says what the thing is; the second says what to do with it. `1 of 3`. Buttons: `Skip`, `Back`, `Next`, and `Done` on the last step.
- The tour is offered once, can be skipped at any step, and lives in Settings under Help. Do not add steps. Three is the number.

### 5.10 Settings rows

**Template:** a name of one or two words; one sentence that says what it does or shows **when on or as it is now**; a control on the right. Do not describe the off state: people infer it.

`Tour` / `A short walk around the dashboard.` / `Take the tour`
`AI` / `Claude Code · Pro plan` / switch
`{canvas host}` / `Easel reads your classes here, using the login this browser already has. It never changes anything in Canvas.` / `Change`

A row whose name is live data (`24 KB kept in this browser`, the Canvas host) is right: the fact is the label.

### 5.11 AI disclosure lines

Wherever AI wrote something the student is reading, one line under it, with the sparkle mark, says so. **Template:** `{What} written by AI from {its source}. {Where the full text is}.`

`Summary written by AI from the Canvas instructions. Open Canvas for the full wording.`
`Summaries are written by AI from each announcement. Click one to read it in Canvas.`

Rules:

- The source is always named. AI never "knows" or "thinks"; it wrote something **from** something.
- Where AI and arithmetic both took part, say which did which: `AI read the breakdown from the syllabus and matched it to your gradebook. The arithmetic is Easel’s.`
- Where a result should be checked, say against what: `Check it against the syllabus before relying on it.`
- The offer to turn AI on is one sentence of benefit and one link: `Easel can calculate this grade from the syllabus when AI is on. Turn on AI`. No selling, no "Unlock", no "Try AI".
- Before the student connects a service, the page says what is sent, to whom and under whose account. After, one line says whose plan is in use: `Uses your ChatGPT plan · Manage usage`.

### 5.12 Permission and privacy explanations

**Template:** who is asking, for what, why now, and what happens if the answer is no.

`Chrome asks once whether Easel may reach OpenAI, for the sign-in and for the answers. Then ChatGPT’s page opens in a new tab, and this page finishes by itself.`

`Chrome didn’t allow Easel to read {host}, so nothing was read. Press Connect again and choose Allow.`

Rules:

- Chrome asks; Easel does not. Say `Chrome asks`.
- When the student says no, the sentence blames no one and states the result: nothing was read, nothing was connected, nothing was set up.
- The four promises are always worded the same way. Learn them:
  1. **Read-only.** `Easel only reads. It never changes anything in Canvas.`
  2. **Kept here.** `What Easel reads stays in this browser.`
  3. **No password.** `Easel uses the login your browser already has and never sees your password.`
  4. **AI is yours and optional.** `AI is off until you turn it on, and runs on your own Claude or ChatGPT account.`
- Short form, for one line: `Read-only · Kept in this browser · No password`. ("Kept", not "Stays": with AI on, text does leave.)
- Never strengthen a promise for effect. Not "100% private", "never leaves your device" (with AI on, text does leave), "we can't see anything" (there is no we), "bank-level", "secure".

### 5.13 Spoken status lines and aria-labels

This is copy. Clear and literal comes first; brevity second; style last.

- An aria-label says what the control is or does, then which one: `Mark done: Lab 9 report`, `Remove: Final exam`, `Add item: BIO 101 Final exam`. Action first, colon, name.
- A label never repeats the role. Not "Refresh button", "Settings link".
- When a visible label folds to an icon, the aria-label is the same words as the visible label.
- A tab with a count is read as a phrase: `Updates, 2 new`. (`To Do, 4 to do` stutters; it becomes `To Do, 4 left`. A test checks the old words.)
- Status lines are whole sentences, said once, about what changed: `Updated.` · `The summary is ready, under “What you need to do”.` · `Copied.`
- A spoken version may be longer than the visible one when the page shows the rest with layout: the what-if result is spoken as `Canvas grade: 91.9%, +0.5.`
- Words hidden for screen readers follow every rule in this guide. No shorthand, no developer words.
- Do not announce the same thing twice, and do not announce a banner again when only its "5 minutes ago" changed (the code already holds to this).

### 5.14 Documents Easel writes

The export's `README.txt`, the prompt for your own AI and its package, the header of a saved syllabus. They are files, read outside Easel and sometimes by a machine.

Vocabulary and American spelling apply. The interface's punctuation rules do not: plain layout is allowed (`=====`, columns set with spaces, an em dash in a title line, ISO dates). Every document says in its first lines what it is and where it came from. File names never change.

- `Each file is one thing Easel keeps, as JSON. Nothing here was ever sent to the makers of Easel; it was read from your Canvas with your own login and kept on this computer.` Keep. A promise, in a document, in full.
- `Easel: what the AI features have used` becomes `Easel: what AI has used`. The line under it, with "runs", "tokens" and "API prices", stays: they are that report's subject and it explains them.

### 5.15 Lines in Terminal

Frozen until the helper's next build (`EXCEPTIONS.md` 1). The rule for when they are next written: plain ASCII (straight quotes, no ellipsis character). A step is a short heading with its result indented under it. An error starts lower case after the `Easel:` prefix, says what happened, then what to do, and says when nothing was changed. The last line always says where to go next.

- `Done. Go back to Easel.` The model for a last line.
- `the helper that was downloaded is not the one the setup command expects. Nothing was installed. Try again in a few minutes.` The model for an error.

### 5.16 Progress lines

What Easel says while something is under way. A present participle and its object. No subject, nothing after it; the page adds the ellipsis. Name the real thing when there is one. Give a duration only when the code knows it.

- `Reading the BIO 101 syllabus…`
- `Collecting the instructions, the rubric and the linked files…`

### 5.17 Words only a screen reader hears

Prefixes and suffixes hidden from sight: `weight `, `score `, `needed: `, `: yes`, `: not yet`, `Answer: `. One or two lower-case words that complete the phrase when read in line. A colon only where a value follows a name. Never a sentence, never the role. Test each by reading the whole line aloud.

- `Labs` `weight 30%` `score 92%`
- `Signed in to Claude: not yet`

### 5.18 A reason joined to a sentence

Thirteen strings have the form `Couldn’t {do it}: {reason}`. The reason is its own sentence: the opening ends with a full stop and the reason starts with a capital. With no reason, the opening stands alone; never "no reason given", "no answer.", "unknown error". A raw message from Chrome or a service goes behind Details where the page has one. The reason must not repeat the opening.

- `Couldn’t make the export: no reason given. Try again.` becomes `Couldn’t make the export. Try again.` With a reason: `Couldn’t make the export. {Reason} Try again.`
- `Couldn’t write a summary: no answer.` becomes `Couldn’t write a summary.` and the `Try again` link. With a reason: `Couldn’t write a summary. ChatGPT isn’t answering right now.`

The code has to write the stop and the capital, so these are marked `"code":true` in a deck.

### 5.19 Why an item is not shown, why a file was not read

The reasons from `lib/todo.js`, `lib/classify.js`, `lib/material-rules.js`, `lib/file-text.js`. They follow a name in a list and are also handed to the AI. A noun phrase or one short clause. Capital first letter where it stands alone on a row, lower case where the code puts it mid-sentence (follow the code). No full stop on a row; full stops when a second sentence follows. Say what the thing is; add what to do only if there is something to do.

- `Extra credit, and its date has passed`
- `Date placeholder; the date is shown on “Final exam”` becomes `Date placeholder. The date is shown on “Final exam”`

---

## 6. Worked rewrites

Sixty real strings. **Keep** means the current text is right and is here as the model for its pattern. Paths are under `extension-only/pages/` unless they start with another folder.

### Buttons, links and disclosure rows

| # | Now (file, line) | New | Why |
|---|---|---|---|
| 1 | `Where do I find the link?` (dashboard.js 1464) | `Where to find the link` | Easel doesn't speak as the student; disclosure rows aren't questions |
| 2 | `What would a score do to my grade?` (assignment-panel.js 107) | `Try a score` / sub-line `See what it would do to your grade in {class}.` | Same rule; and a verb names the feature |
| 3 | `Export my data` (data-page.js 164) | `Export` | Inside "Your data" the object is given; no "my". Three tests name the old label |
| 4 | `Read it` (settings.html 49) | `Read the policy` | A button must make sense read alone |
| 5 | `See it per assignment` (dashboard.js 929) | `Needed on each assignment` | "it" points at nothing; say what opens |
| 6 | `Show all of it` (assignment-panel.js 236) | `Show all` | Shorter, same meaning |
| 7 | `Got it` (ai-page.js 466) | `OK` | The word for closing a message that asks nothing |
| 8 | `Open in Canvas` (assignment-panel.js 361) | Keep | Verb, object, and it says you are leaving |
| 9 | `Use a different Canvas link` (dashboard.js 1501) | Keep | Says exactly what happens |
| 10 | `What does this do?` (ai-page.js 203) | `What this command does` | Row, not a question; and it names the thing |

### Headings and page lines

| # | Now | New | Why |
|---|---|---|---|
| 11 | `Overdue` + `not submitted, Canvas still accepts it` (dashboard.js 591) | `Overdue` + `still accepted in Canvas` | The useful fact alone; "it" was wrong for a list; matches `Still accepted until…` on rows |
| 12 | `The grade Canvas reports, next to the grade Easel calculates from your scores and the syllabus’s own breakdown.` (dashboard.js 945) | `The grade in Canvas, beside the one Easel calculates from your scores and the syllabus.` | Vocabulary (the grade in Canvas); 7 words shorter; no possessive pile-up |
| 13 | `Instructors often announce deadlines that never make it into the assignment list. Click one to read the full announcement in Canvas.` (dashboard.js 1012) | `Announcements from every class. Some deadlines are only ever announced.` | Says what the page shows; no "instructors"; the click hint is already each row's tooltip |
| 14 | `Reading log (12)` (dashboard.js 1064) | `Easel activity (12)` | To a student a "reading log" is homework |
| 15 | `Done according to you, not yet according to Canvas.` (dashboard.js 640) | Keep | Exact, and it has a little dry life in it. Do not sand this off |
| 16 | `Canvas has no date for these. Check the syllabus.` (dashboard.js 633) | Keep | Fact, then what to do, in nine words |
| 17 | `Part of your grade, but nothing is posted yet. Add the date once you know it.` (dashboard.js 656) | Keep | Same |
| 18 | `Only showing: overdue` + `Show everything` (dashboard.js 584) | Keep | Colon before a name; the button undoes the state it sits beside |

### The greeting line and tiles

| # | Now | New | Why |
|---|---|---|---|
| 19 | `1 overdue. Next up: Problem set 12, due in 10 hours.` (dashboard.js 542) | Keep | The model sentence of the product |
| 20 | `You’re all caught up.` (dashboard.js 544) | Keep | Four words, true, kind |
| 21 | `For A (93%) you need to average 98.9% on the 2 things left.` (dashboard.js 926) | `For A (93%) you need to average 98.9% on everything left.` | The count included syllabus categories, which are not items; the lines beside it already say "everything left" |
| 22 | `A (93%) is out of reach. Full marks on everything left gets you to 91.2%.` (dashboard.js 922) | Keep | Hard news as arithmetic. No "unfortunately", no comfort that isn't true |
| 23 | `For A (93%) you’re already there. Zeros on everything left would still leave you at 93.4%.` (dashboard.js 921) | Keep | Good news the same way |

### Empty states

| # | Now | New | Why |
|---|---|---|---|
| 24 | `No classes in Canvas` / `Canvas lists no current classes for this login. Between terms that is normal. If this is the wrong Canvas or the wrong account, change it in Settings.` (dashboard.js 597) | `No classes right now` / `Canvas lists no current classes for this account. That’s normal between terms. If this is the wrong Canvas or the wrong account, change it in Settings.` | "login" is reserved for one phrase; contraction; reassurance moved forward |
| 25 | `Nothing to flag` / `No recent announcement mentions a date.` (dashboard.js 1046) | `No dates announced` / `No announcement from the last 10 days mentions a date.` | "flag" is our word, not theirs; "recent" is 10 days in the code, so say 10 days |
| 26 | `Ask anything about your classes.` / `Ask Easel answers from what Easel has read in Canvas: assignments and their instructions, grades, announcements and each syllabus. It only reads: it cannot change anything in Canvas.` (dashboard.js 1732) | `Ask anything about your classes.` / `Answers come from what Easel has read in Canvas: assignments, grades, announcements, each syllabus and the files in your modules. Ask Easel only reads. It cannot change anything in Canvas.` | One fewer "Easel"; adds the module files it does answer from (the listing already says so); the promise in full, as its own sentence |
| 27 | `Answers from your Canvas data` (dashboard.js 1641) | `Answers from your own classes` | "data" is our word; "your own classes" is what the listing promises |
| 28 | `All done` / `Everything with a date is done.` (dashboard.js 608) | Keep | |

### Toasts

| # | Now | New | Why |
|---|---|---|---|
| 29 | `Marked done: Reading response 11` + `Undo` (dashboard.js 1257) | Keep | Verb first; survives truncation |
| 30 | `Back on your list: Reading response 11` (dashboard.js 1257) | Keep | Says where it went |
| 31 | `Copied. Paste it into your AI and attach the files below.` (assignment-panel.js 296) | `Copied. Paste it into your own AI and attach the files listed here.` | "own" every time; "below" depends on layout |
| 32 | `Saved {filename} with 12 files to your downloads.` (data-page.js 63) | `Exported 12 files to your downloads as {filename}.` | Vocabulary: the action was Export, so the result is "Exported" |

### Banners and errors

| # | Now | New | Why |
|---|---|---|---|
| 33 | **`You’re signed out of Canvas.`** ` Showing what was read 5 minutes ago.` [Sign in to Canvas] (dashboard.js 363) | **`You’re signed out of Canvas.`** ` This page shows Canvas as of 5 minutes ago.` [Sign in to Canvas] | Says what the student is looking at, on any of the three tabs, without "what was read". Use this second sentence in every banner that has one (lines 354–373) |
| 34 | **`Canvas isn’t responding right now.`** … [Try again], Details: `Error 503` (dashboard.js 365) | Keep, with the new second sentence | Canvas is the subject; the number is behind Details |
| 35 | **`Couldn’t reach Canvas.`** ` You may be signed out.` [Open Canvas] [Try again] (dashboard.js 371) | Keep | Honest about not knowing which |
| 36 | `Couldn’t save that: {reason}` (dashboard.js 377) | `Couldn’t save that. {Reason}` | A colon doesn't join sentences |
| 37 | `Couldn’t refresh: Easel was updated. Reload this page.` (dashboard.js 378 + 1823) | `Couldn’t refresh. Easel was updated. Reload this page.` | Same |
| 38 | `Couldn’t read BIO 101 this time. Its list may be out of date.` (dashboard.js 390) | Keep | What happened, what it means, in two short sentences |
| 39 | `Easel couldn’t draw this tab` / `The other tabs still work. Press Refresh. If it stays like this, reload the page.` (dashboard.js 494) | `This tab can’t be shown right now` / `The other tabs still work. Press Refresh, or reload the page if that doesn’t help.` | "draw" is a developer's word. One test file matches the old title in two places |
| 40 | `Easel couldn’t open what it keeps in this browser` / `{reason} Reload this page. If it keeps happening, restart Chrome.` (dashboard.js 1895) | `Easel couldn’t open what it keeps` / `Reload this page. If that doesn’t help, restart Chrome.` (the reason under Details) | Shorter title; raw reason out of the sentence |
| 41 | `Easel’s background part didn’t answer. Press Refresh files to try again.` (assignment-panel.js 10) | `Easel didn’t answer. Press Refresh files to try again.` | No internals; and "answer" is our verb (the sentence two lines above it in the code already says `Easel didn’t answer.`) |
| 42 | `Chrome didn’t allow Easel to read {host}, so nothing was read. Press Connect again to allow it.` (dashboard.js 1225) | `Chrome didn’t allow Easel to read {host}, so nothing was read. Press Connect again and choose Allow.` | Names the choice in Chrome's prompt; otherwise the model for a refused permission |
| 43 | `{host} isn’t Canvas. If it’s your school’s sign-in page, sign in first, then copy the link from the page that lists your classes.` (dashboard.js 1232) | Keep | Tells them how to get it right |
| 44 | `That’s an email address. Paste the link to your Canvas instead, like https://school.instructure.com.` (dashboard.js 1212) | Keep | Names the mistake without blame and shows the right shape |
| 45 | `Give it a name.` / `Pick a class.` / `That date does not look right.` (lib/state.js 88–90) | `Enter a name.` / `Choose a class.` / `That date doesn’t look right. Choose it again.` | Vocabulary for input; the third had no next step |
| 46 | `Type a percentage from 1 to 110, like 85.` (dashboard.js 890) | Keep | The model for a field error |
| 47 | **`Easel can’t reach your AI right now.`** `AI is turned on, but Claude is not answering. It may need signing in or setting up again.` [Check AI in Settings] (dashboard.js 1718) | **`Claude isn’t answering.`** `AI is on, but Easel can’t reach Claude right now. It may need to be signed in or set up again.` [Check AI in Settings] | Name the service that failed; never "your AI" for Easel's feature |
| 48 | **`Chrome needs your OK again.`** `AI is turned on, but Chrome is not letting Easel reach Claude Code on this computer.` [Allow] (dashboard.js 1713) | **`Chrome needs your permission again.`** `AI is on, but Chrome has stopped Easel from reaching Claude Code on this computer.` [Allow] | "OK" is slang here; contraction-free where it reads better |
| 49 | `The answer was cut off. Ask again.` (dashboard.js 1785) | Keep | Six words, fact and fix |

### Grades (the hard ones)

| # | Now | New | Why |
|---|---|---|---|
| 50 | `Easel’s calculation matches the grade in Canvas.` (dashboard.js 771) | `Agrees with Canvas.` | The tile above already says whose number it is. "Agrees" is honest when the two differ by a few tenths, which "matches" beside 91.4% and 91.6% is not. |
| 51 | `Easel calculates 1.4 points higher than Canvas shows. Canvas may not be set up the way the syllabus describes.` (dashboard.js 772) | `Easel calculates 1.4 percentage points higher than Canvas shows. Canvas may weight this class differently from the syllabus. How this grade is built has the details.` | "points" already means assignment points; the third sentence gives the next step, which is the disclosure right under it. It still blames no one and promises nothing |
| 52 | `Canvas shows no grade for this class. The number on the right is Easel’s own calculation, not a grade from Canvas.` (dashboard.js 767) | `Canvas shows no grade for this class. The number here is Easel’s calculation, not a grade from Canvas.` | True at every width |
| 53 | `No calculated grade: the syllabus does not say how the grade is built.` (dashboard.js 781, and its four siblings 779–785) | `No calculated grade. The syllabus doesn’t say how the grade is built.` (same change in each) | Colon rule; contraction |
| 54 | `Canvas’s grade is not simply the scores it lists (some may be hidden, or it counts by grading period), so its line is an estimate.` (assignment-panel.js 151) | `The grade in Canvas isn’t only the scores it lists. Some may be hidden, or it may count by grading period. So that line is an estimate.` | No possessive of Canvas, no "simply", no aside in brackets |
| 55 | `AI read the breakdown from the syllabus and matched it to your gradebook. The arithmetic is Easel’s. Check it against the syllabus before relying on it.` (dashboard.js 814) | Keep, word for word | The best sentence in the product. It says who did what and what to trust |

### Confirming and changing

| # | Now | New | Why |
|---|---|---|---|
| 56 | `Erase everything?` / `Your marks, the items you added, your Ask Easel conversation and what the AI wrote cannot be brought back. If ChatGPT is connected, Easel signs out of it. If you use Claude, Easel also asks its helper to delete Claude’s copy of your class data, and tells you if it couldn’t. Nothing in Canvas is touched.` / [Cancel] [Erase everything] (data-page.js 73) | `Erase everything?` / `This erases everything Easel keeps in this browser. Your marks, the items you added, your Ask Easel conversation and what AI wrote cannot be brought back. Nothing in Canvas changes.` new paragraph: `If ChatGPT is connected, Easel signs out of it. If you use Claude, Easel asks its helper to delete Claude’s copy of your class data, and tells you if it couldn’t.` / [Cancel] [Erase everything] | Scope first; the reassurance moved up to where the worry is; the conditional part set apart. Every fact kept. "cannot" in full: this is a promise |
| 57 | `Everything is erased. Easel starts from its first page again.` (data-page.js 124) | Keep | One word shorter is not worth three test changes |
| 58 | `Connect a different Canvas link. Your settings stay. Your marks and the items you added for {host} stay in this browser and come back if you connect it again. Everything else Easel read from {host} is replaced once the new Canvas has been read, and its class files are removed.` (settings-page.js 155) | `Connect a different Canvas link. Your settings stay. Your marks and added items for {host} stay in this browser and come back if you connect it again. Everything else Easel read from {host} is replaced once the new Canvas has been read. Its class files are removed.` | Already fact by fact; only the last sentence split |

### AI: setup in Terminal, sign-in, disclosure

| # | Now | New | Why |
|---|---|---|---|
| 59 | `Open Terminal: press ⌘ and Space, type Terminal, press Return.` (ai-page.js 206) | `Open Terminal. Press ⌘ and Space, type Terminal, then press Return.` | Colon rule; "and" stays, because a first-timer reads two keys held together |
| 60 | `Paste the setup command with ⌘V and press Return.` (ai-page.js 207) | Keep | One action per clause, keys named |
| 61 | `This page carries on by itself. If Claude Code is not signed in, Claude’s sign-in page opens in your browser on the way.` (ai-page.js 289) | `This page continues by itself. If Claude Code isn’t signed in, Claude’s sign-in page opens in your browser along the way.` | "carries on" is British and a little chatty; contraction. Use `continues by itself` in all four places that say it |
| 62 | `It downloads Easel’s setup script, checks that it is the one this version of Easel expects, and runs it. The script installs a small Easel helper and, if missing, Claude Code. No computer password is asked for.` (ai-page.js 203) | `It downloads Easel’s setup script, checks that it’s the one this version of Easel expects, then runs it. The script installs a small Easel helper and, if it’s missing, Claude Code. It never asks for your computer’s password.` | Active voice on the sentence the student cares about most |
| 63 | `Chrome was not allowed to let Easel reach Claude Code, so nothing was set up. Press the button again and choose Allow.` (ai-page.js 231) | `Chrome didn’t allow Easel to reach Claude Code, so nothing was set up. Press Set up Claude again and choose Allow.` | Same shape as #42; the button by its name |
| 64 | `Sign in with the Claude account you want Easel to use, your school’s if it gave you one. The page that opens is Claude’s own, and Claude Code keeps the sign-in. Easel is only told that it worked.` (ai-page.js 311) | Keep | Says where the password goes and what Easel learns. Do not shorten |
| 65 | `Claude` / `One setup step in Terminal. Mac or Linux.` and `ChatGPT` / `Sign in. Nothing to install.` (ai-page.js 492) | Keep | Two honest choices in eleven words |
| 66 | `Summaries are written by AI from the announcement text. Click one to read it in full.` (dashboard.js 1049) | `Summaries are written by AI from each announcement. Click one to read it in Canvas.` | Says where the full text is |
| 67 | `Using ChatGPT plan · Manage usage` (dashboard.js 1645) | `Uses your ChatGPT plan · Manage usage` | A statement, with whose plan |
| 68 | `You’re using your ChatGPT plan` / … / `Got it` (ai-page.js 464) | `Easel now uses your ChatGPT plan` / body unchanged / `OK` | Says what changed and who does the using |

### Settings and privacy lines

| # | Now | New | Why |
|---|---|---|---|
| 69 | `Easel reads your classes here, with the login this Chrome already has. It never changes anything in Canvas.` (settings-page.js 148) | `Easel reads your classes here, using the login this browser already has. It never changes anything in Canvas.` | "this Chrome" is not a thing |
| 70 | `What Easel reads, where it is kept, and what leaves this computer.` (settings.html 47) | `What Easel reads, where it’s kept and what can leave this computer.` | "what leaves" says something does; by default nothing does |
| 71 | `24 KB kept in this browser` / `On this computer only. The makers of Easel receive nothing.` (data-page.js 161) | Keep | A privacy promise with a number on it |
| 72 | `Privacy says the same at more length.` (data-page.js 168, ai-page.js 505) | `The privacy policy says this in full.` | Plainer |
| 73 | `Read-only · Kept on this computer · No password needed` (dashboard.js 1462) | `Read-only · Kept in this browser · No password` | The short form of the promises, worded as in 5.12 |
| 73a | `Easel can work out this grade from the syllabus when AI is on.` (dashboard.js 784) | `Easel can calculate this grade from the syllabus when AI is on.` | One verb for Easel's arithmetic |
| 73b | `The extension did not answer. Reload this page.` (ai-page.js 73, 363, 385; bridge.js 78) | `Easel didn’t answer. Reload this page.` | Easel, not "the extension"; the dashboard already says it this way |
| 73c | `You did not allow it, so nothing was connected.` (lib/chatgpt.js 220) | `Easel wasn’t allowed to use your ChatGPT plan, so nothing was connected.` | The subject of an error is never "you" |
| 74 | `Optional. Easel can write short summaries, work out how each grade is built, and answer questions about your classes. It runs on your own Claude or ChatGPT account.` (ai-page.js 512) | Keep | The model for introducing AI: optional first, what it does, whose account. (The comma before "and" stays: the items are long) |

### Spoken text and aria-labels

| # | Now | New | Why |
|---|---|---|---|
| 75 | aria-label `To Do, 4 to do` (dashboard.js 196) | `To Do, 4 left` | Does not repeat itself aloud. One test checks the old words |
| 76 | aria-label `Mark done: {name}` (dashboard.js 306) | Keep | Action, colon, name |
| 77 | `Marked done: {name}. Undo is available.` (dashboard.js 1253) | Keep | Tells a listener the toast has a button |
| 78 | aria-label `A score for {name}, in points or as a percentage` (assignment-panel.js 198) | Keep | Says what to type and in what form |
| 79 | Checklist, spoken: `Signed in to Claude: not yet` (ai-page.js 176) | Keep | A tick mark means nothing aloud; the words do the work |
| 80 | title `Add an exam or deadline Canvas doesn’t list` on Add item (dashboard.html 32) | Keep | The tooltip explains; the label names |

---

## 7. What not to change

The last pass got these right. Leave them unless a rule above names them.

1. **The hero line** and every state of it (5.3).
2. **Every string marked Keep in section 6.**
3. **Row notes** in To Do: `No date on this item in Canvas. The syllabus says Dec 14.` · `Locked in Canvas for now. Its module may ask for something else first.` · `Still accepted until Dec 12, 11:59 PM` · `Opens Dec 9, 9:00 AM` · `Canvas now lists “Final exam” around the same time. If that is this item, remove this one.` Each is a fact with its source.
4. **The reasons under "Not shown above"** (`lib/todo.js`, `lib/classify.js`): `Extra credit, and its date has passed`, `Calendar event, not an assignment`. They exist so that nothing vanishes without a reason. Keep them literal.
5. **The fact tiles** in an assignment: `Due`, `Points`, `Submit as`, `Status`, and Canvas's submission types as translated (`File upload`, `Text entry`, `On paper`).
6. **The need sentence** on a class card and its three outcomes (#21–23, with the one-word change).
7. **The first-run errors** for a link that is an email, not a link, or not Canvas (#43, #44).
8. **The AI picker** and the sign-in explanation for Claude (#64, #65).
9. **`What gets sent, and where`** and both of its long paragraphs (`ai-page.js` 497–505). They are long because they are the disclosure. You may split a sentence; you may not drop or soften a clause.
10. **The privacy policy** (`privacy.html`). It is already plain. It may be made easier to read; it may not say less or more. In practice:
    - Leave it out of this pass unless the owner asks. Any change to its words obliges a new date at the top and a new published copy on the web (`store/listing.md`, "When the privacy policy changes"), and that publishing step is the owner's.
    - If it is edited: split long sentences, keep every list item, keep every "never", "only", "no one", "nothing". Do not contract negatives. Do not replace "hands to" with "sends to" for Claude or the reverse for ChatGPT.
    - A test requires these exact phrases to remain: `never sees, asks for or stores your password` · `It only ever reads` · `when you open its dashboard, when you open an assignment in it, when you press Refresh` · `never once its pages are closed` · `files you have already submitted` · `the .easel folder in your home folder` · `receive nothing` · `off until you turn them on` · `holds no API key` · `not your scores` · `Erase everything` · `not affiliated with or endorsed by Instructure` · and the link text `Your data`.
    - If a button named in the policy is renamed (decision 3 renames none that the policy names), the policy must be changed with it.
11. **The store description's opening** (`Your due dates are in Canvas. Somewhere.`), its second paragraph and `Free, and set up in one step.` Tests check all three, and the first is the best line Easel has.
12. **The non-affiliation sentence**, everywhere it appears, word for word: `Easel is an independent project, not affiliated with or endorsed by Instructure (the maker of Canvas), OpenAI, or Anthropic.` (The comma before "or" came with `APPLE.md` 3.1.)

---

## 8. Before you hand in a string

1. Is it true of the product today? If you are not sure, read the code or ask.
2. Does the first word carry the news?
3. Could a word go? Read it aloud.
4. Is every noun and verb the one in section 4?
5. Sentence case; the right stop or none; no exclamation mark; one ellipsis character only if something is in progress.
6. Does it fit at 360 px?
7. If it is read aloud alone, does it still make sense?
8. If a student is having the worst week of the term, is this still the right thing to say?
9. Did a test or `store/package.js` name the old words? Run `npm test` and `node store/package.js --check`. After any change to `store/listing.json`, update the summary's character count in `store/listing.md`.

---

## 9. Where the method comes from

Checked against Apple's published guidance on 2026-12-07 (the pages as served that day):

- Human Interface Guidelines, **Writing** (change log: last changed December 16, 2025): decide the voice and vary the tone by context; check that each word needs to be there; verbs for buttons and links, no "click here"; pick a capitalisation style per element type and apply it consistently (title case reads formal, sentence case casual); possessive pronouns sparingly and no switching of perspective; avoid "we"; blank screens need a next step and are temporary; error messages sit near the problem, avoid blame, say how to fix it, and skip "oops"; a setting is described by what it does when on; fields get hints and errors that instruct.
- HIG, **Alerts** (February 2, 2024): direct, neutral tone; a title that is a full sentence takes sentence case and its punctuation; button titles of one or two words, verbs that match the alert, `Cancel` always by that name, `OK` only for information; a destructive action gets a Cancel button and is not the default.
- HIG, **Buttons** (December 16, 2025): Apple's own platforms use title-style capitalisation for button labels and suggest starting with a verb. Easel deliberately uses sentence case instead (decision 2); the Writing page allows an app its own consistent style.
- HIG, **Onboarding** (June 10, 2024): fast, optional, skippable, findable later; teach near the thing; ask for a permission where its reason is visible.
- HIG, **Inclusion**: you and your; plain language; no undefined technical terms; no colloquialisms; humour only with care.
- **Apple Style Guide** (web edition, 2026): definitions of sentence-style and title-style capitalisation; "turn on / turn off" rather than enable or activate; sign in (verb) and sign-in (noun); exclamation points sparingly; the ellipsis as one character; avoid "e.g."; contractions are part of an informal voice.
- Chrome's **"Creating a great listing page"**: the 132-character summary, no superlatives, an overview paragraph then features, no keyword repetition, light text in images.

From memory, not rechecked today: Apple's habit of not putting its product names in the possessive (the source of our rule for Canvas); the Apple Style Guide's entries on numbers, dates, "please" and "simply"; the way Apple's product pages and store listings are built (a short claim, then proof, in parallel sentences). All of this was read at the source on 2026-12-19. Where Easel still departs from Apple on purpose, `APPLE.md` 2 says so: sentence case on buttons, no exclamation marks, no em dash in the interface, never "we".
