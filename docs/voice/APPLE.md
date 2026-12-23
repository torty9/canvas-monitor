# Easel: the Apple standard

2026-12-19. The second wording pass. The first (2026-12-07, `VOICE.md`) took Apple's method and gave Easel a voice of its own. This one holds every string against what Apple itself publishes and ships, read at the source on the day, and closes the gaps.

**What wins when two files differ:** the owner's decisions (section 2), then this file, then `VOICE.md`. The keep-lists in `EXCEPTIONS.md` still bind: protocol sentences, the setup command and the helper download are not reworded here.

The limit from `VOICE.md` 0 stands. This is about craft. Nothing in Easel copies or echoes a line of Apple's, names an Apple product, or suggests a connection with Apple.

---

## 1. What was read

Four digests were made from pages opened on 2026-12-19: the whole Apple Style Guide, 47 pages of the Human Interface Guidelines, real strings from Apple's apps and web apps, and Apple's product pages, App Store listings and privacy notices. What Easel took from them is written out here, so this file stands on its own. The digests are not kept in the repository (git history has them).

When this file and `VOICE.md` are silent, follow the Apple Style Guide and the Human Interface Guidelines as Apple publishes them.

---

## 2. What stays

**The owner's decisions.**

- Sentence case everywhere, names as names.
- The tagline is `Put your Canvas where you can see it.` It stands at the foot of each tab and of the first screen (after `Easel.`), in the README, the store description and `package.json`, and on the website. Never in the bar, a page title, a dialog or Settings, never above the field on the first screen, and never on the promo tile, which carries `See what’s due.` and `See where you stand.`
- Canvas and teachers are described without judgement inside the product. The store keeps `Your due dates are in Canvas. Somewhere.`
- The store description's first three paragraphs stay.
- The privacy policy is not edited without the owner's word.
- Names that are settled: `Try a score`, `Export`, `Easel activity`, `Read the policy`, `Where to find the link`.
- The browser tab's title never carries a count or news.

Sentence case is also Apple's own practice on the web: every headline, link and button on apple.com is in sentence case. Apple's apps use title case on buttons, tabs and titles; that is the one place where Easel's look and Apple's part ways, by the owner's choice.

**Where Easel is stricter than Apple, and stays so.** No exclamation marks anywhere (Apple allows a few in promotion). No em dash and no semicolon in the interface (Apple uses the em dash in marketing). Easel is never "we" (Apple's product pages say "we"; its interface guidelines say not to). No "please", no "sorry".

**The voice.** Everything in `VOICE.md` 0 to 2 and its patterns in 5, except where section 3 below changes a rule.

---

## 3. What changes

### 3.1 The serial comma

Apple always puts a comma before the "and" or "or" that ends a list of three or more. So does Easel now.

- `assignments, grades, and announcements`
- `If the syllabus, the calendar, or an announcement gives a deadline, Easel shows it.`

A list of two takes no comma. A pair inside a list keeps its own "and": `the syllabus, the class calendar, this term’s announcements, and the pages and files in your modules`.

### 3.2 Click, press, choose, select, enter, type

Apple keeps these apart, and each has one job.

| Verb | For | Example |
|---|---|---|
| **click** | A button, link, tab, row or icon on screen. Never "click on" | `Click Refresh.` `Click a row to see what it asks for.` |
| **press** | A key on the keyboard, and nothing on screen | `press Return` |
| **choose** | An answer in a prompt of Chrome's, or an item in a menu | `Click Connect again and choose Allow.` |
| **select** | An option, a checkbox, a row to act on | |
| **enter** | Putting in information, by any means | `Enter a percentage from 1 to 110, like 85.` |
| **type** | Pressing keys to make characters, where the keys are the point | `type Terminal, then press Return` |
| **paste** | As now | `Paste your school’s Canvas link.` |
| **turn on / turn off** | AI. As now | |
| **open / close / quit** | Open a page or an app; close a window or a chat; quit Chrome | `Quit Chrome and open it again.` |

Every "Press {a button}" in Easel becomes "Click {the button}".

Keys are written Apple's way on a Mac, with the names in full and a hyphen between keys held together: `Command-C`, `Command-V`, `Command-Space`. On other systems, the way those systems write them: `Ctrl+C`, `Ctrl+Shift+V`.

### 3.3 Naming a control in a sentence

Write the name exactly as it is on screen. Then:

- **One word, or a name in capitals** (a tab, a place, a feature): no quotation marks. `Click Refresh.` `under AI in Settings` `on the To Do tab` `in Ask Easel`
- **Two or more words in sentence case** (most of Easel's buttons, links and headings): curly quotation marks. `Click “Refresh files” to try again.` `Click “Set up Claude” again and choose Allow.` `“How this grade is built” has the details.`
- A full stop or comma that follows goes inside the closing mark, as Apple sets it: `Click “Erase everything.”`
- A title or a name quoted from Canvas is different: the stop stays outside, so it is not taken for part of the name, as in Apple's own strings: `Date taken from “Final exam”.`
- In `store/listing.json`, the manifest and `package.json` the marks are straight (`"Erase everything"`), as `VOICE.md` 3.2 says.
- Leave out a label's own trailing ellipsis or colon.
- Never "the button", "the link above", "here". Never a position on screen unless it is true at every width.

This replaces "without quotation marks" in `VOICE.md` 3.1 and "Never around a button's name" in 3.2.

### 3.4 Words

| Write | Not | Why |
|---|---|---|
| **appears** | shows up, is displayed, pops up | Apple's word for anything arriving on screen |
| **after**, **when** | once (meaning after) | "once" means one time: `Chrome asks once` |
| **because** | since (meaning because) | |
| **more than** | over (with a number) | |
| **automatically** | by itself, on its own | `This page continues automatically.` |
| **isn’t responding**, **didn’t respond** | didn’t answer (of software) | See 3.6 |
| **unavailable** | disabled, greyed out | |
| **turned off** | disabled, deactivated | |
| **issue** | bug | "problem" is fine in plain use: `Report a problem` |
| **web address** only if "link" would be wrong | URL | `Canvas link` stays: a link is what a student copies |
| **sign in to** | sign into, log in | As now |
| **such as**, **like**, **for example** | e.g. | As now |
| **OK** | Okay, okay | |
| **can** for what is possible, **may** for what is allowed or likely, **might** for what is less likely | | `You may be signed out.` `Chrome asks whether Easel may read that site.` |
| **whether** when there are two outcomes | if | `tells you whether it could` |
| **while** only for things happening at the same time | while (meaning although) | |
| present tense | will, wherever the present works | `Easel shows it`, not "Easel will show it" |
| **you can …** | Easel lets you …, allows you to … | In instructions. "lets you" is fine once in a feature description |

No idioms that would not survive translation. No "simply", "just" (as "merely"), "easy" (as `VOICE.md` 4.3; Apple's own copy uses them, Easel does not).

### 3.5 Numbers

- A count that the code fills in is always a numeral, as now: `1 overdue`, `In all 5 classes.`
- A fixed number written into a sentence: **one through nine in words, 10 and up in numerals**, unless a unit follows (time, percent, points, size), or another number in the same sentence is above nine. `one setup command` · `three ways to download a file` · `3 weeks of announcements` · `the last 10 days` · `up to 12 linked pages, 3 links deep` · `15 MB a file`
- `more than 100`, not "over 100". `fewer` for things you can count.
- The percent sign stays for grades and scores: they are figures, as in a table.
- Times and dates come from the browser, as now.

### 3.6 Software responds. Ask Easel answers

Apple's word for software that says nothing back is "not responding". Easel had used "answer" for everything.

- **respond** for Canvas, Easel, the helper, Claude Code, Claude and ChatGPT as programs: `Canvas isn’t responding right now.` · `Canvas took too long to respond.` · `Easel isn’t responding. Reload this page.` · `Easel’s helper isn’t responding.` · `Claude isn’t responding.`
- **answer** only for what Ask Easel gives to a question: `The answer was cut off. Ask again.` · `Ask Easel answers questions about your classes.`

The stored sentence `Canvas did not answer in time.` is protocol (`EXCEPTIONS.md` 5) and stays in the code; what the student reads is the page's own sentence.

### 3.7 Product names take no possessive

Apple never writes one for a product, and other companies ask the same of their names.

- **Canvas, Chrome, Claude, Claude Code, ChatGPT:** rewrite. `the Chrome toolbar` · `the Claude sign-in page` · `the ChatGPT page` · `the grade in Canvas`
- **Companies** may take one: `OpenAI’s own page`.
- **Easel:** prefer the rewrite where it reads as well: `calculated by Easel`. `Easel’s helper` is that thing's name and stays. `The arithmetic is Easel’s.` stays.

### 3.8 Help tags (the `title` on a control)

Say what the control does, starting with a verb. Do not repeat the label beside it. 75 characters at most. Sentence case, no full stop.

- `Add an exam or deadline Canvas doesn’t list` on "Add item": the model.
- An icon with no visible label may carry its name as the help tag, because nothing else names it: `Mark done`.

### 3.9 Progress lines

Say what is really happening. Never a bare "Loading…" or "Working…".

- `Reading your Canvas…` · `Reading the BIO 101 syllabus…` · `Checking canvas.school.edu…`

### 3.10 Errors and alerts

`VOICE.md` 5.7 and 5.8 already follow Apple. Three points to hold every string to:

- Say how to get it right, not which rule was broken: `Enter a percentage from 1 to 110, like 85.`
- A title is never "Error" and never a number. The message does not explain the buttons.
- The button that backs out is always `Cancel`. The button that acts carries the action's own name. `OK` only closes a message that asks nothing.

### 3.11 AI

- Every line AI wrote says so and says from what, as now.
- Where an AI answer could be wrong in a way that matters, the page says so plainly and says what to check it against: `Check it against the syllabus before relying on it.`
- A reason is a fact, not a feeling, and not a raw confidence figure.
- When AI is working, the progress line names the real step (3.9).
- When something goes to Anthropic or OpenAI, the sentence names who receives what, and under whose account (section 6).

### 3.12 Lists and headings in long-form copy

For the store description, the site and the README:

- Every bullet starts with a capital. A fragment takes no full stop; a full sentence does. Items in one list are built the same way.
- Section heads in the store description are in sentence case, on a line of their own: `See what’s due`. No capitals-only heads. (This ends the exception in `VOICE.md` 3.1.)
- After a colon, a capital if a full sentence follows, and always in a heading.
- A headline on the site ends with a full stop, even when it is a phrase. A question ends with its question mark.

---

## 4. Shapes from Apple's own strings

What Apple's apps actually say, set in Easel's sentence case. Easel's strings already follow most of these; hold each one to its shape.

| Situation | Apple's shape | In Easel |
|---|---|---|
| Nothing there | `No {things}` and a qualifier after the noun. Nothing else in the title | `Nothing due` · `No classes right now` · `No deadlines found in the last 10 days` |
| Everything done | `All {things} completed`. Level, no celebration | `All done` · `You’re all caught up.` |
| Second line of an empty state | One whole sentence that names what was looked at | `Canvas lists nothing graded with a date ahead.` |
| A count of zero | `No {things}`, never "0 {things}", in any sentence or label that the code fills in. A tile that is only a figure may show `0` | `No files kept yet`, not "0 files" |
| A confirmation | Title: the action and its object as a question. Message: what will happen, then, as its own sentence, that it can’t be undone. Buttons: `Cancel` and the action's own name | `Erase everything?` … `This can’t be undone.` |
| Something just failed | `Couldn’t {do it}.` then the one thing to do | `Couldn’t make the export. Try again.` |
| Something is not possible right now | `Can’t {do it}` or `{It} can’t be {done} right now.` then what to check | `This tab can’t be shown right now.` |
| The cause, when it is a guess | Said as a possibility, with no one at fault | `You may be signed out.` |
| The fix | `Try again.` · `Try again in a few minutes.` · `Check your internet connection and try again.` Never "please" | |
| A session that ended | `expired` | `The ChatGPT sign-in expired. Open Settings and sign in to ChatGPT again.` |
| Work under way | `{Doing} {the real thing}…` | `Reading your Canvas…` |
| How fresh the page is | `Updated {time ago}` | `Updated 5 min ago` |
| Saying no for now | `Not now` | |
| A toast | What happened, as a past participle with its object. Never "successfully" | `Marked done: Lab 9 report` · `Copied.` |
| A setting's line | Begins with the effect: what happens with it on | |
| A limit of a feature | Its own short sentence | `Summaries may contain mistakes.` |
| A tour step or a new feature | A title of two to four words, then one sentence that starts with a verb | |
| Asking for a rating | One plain sentence, no "help us", no "it only takes a minute" | `A rating on the Chrome Web Store helps other students find Easel.` |
| A help tag | A verb phrase, sentence case, no full stop | `Add an exam or deadline Canvas doesn’t list` |
| A count read aloud | The name, a comma, the number with its noun | `Updates, 2 new` |

**What AI wrote can be wrong, and the page says so.** Apple puts one fixed, short sentence wherever a model's words are shown. Easel's are:

- Under the question field in Ask Easel: `Answers may contain mistakes. Check anything important in Canvas.`
- Under AI in Settings: `Summaries and answers may contain mistakes.`
- With the summaries on Updates: `Summaries are written by AI from each announcement and may contain mistakes.`
- Under a summary in an assignment: `Summary written by AI from the Canvas instructions. It may contain mistakes. Open Canvas for the full wording.`

The words that do not vary are **may contain mistakes**.
- A calculated grade keeps its own sentence, which already does this job: `Check it against the syllabus before relying on it.`

These go into lines that already exist. No new element is added to a page for them.

**School words.** Apple's own school apps say "overdue" or "past due", never "late" or "missing" (the store description keeps "missing" once, as a search word). Students "submit" and "mark done". Easel's vocabulary in `VOICE.md` 4 already matches.

---

## 5. Long-form copy: the listing, the site, the README

What Apple's pages and listings do, and Easel's now do too:

1. **A headline is two to seven words and states a benefit or a stance.** The sentence under it names how, and for whom. A number never sits in the headline.
2. **Paired fragments are rationed.** The "Short. Shorter." headline appears once or twice on a page, among plain heads that start with a verb. A triplet of one-word fragments never.
3. **A feature gets two sentences.** The first says what it does. The second gives one everyday case, concrete enough to picture. A third, if any, adds one more thing.
4. **Under any play on words the next sentence is literal.**
5. **Claims are modest and exact.** "up to", "about", a real number. No superlative Easel cannot prove. `VOICE.md` 4.3 lists the words that never appear.
6. **A store description opens with one paragraph of about 50 words,** then headed groups of bullets that each start the same way, then what it needs, then the independence line. Apple's own run 1,100 to 3,500 characters. Shorter is better; every search word in `store/listing.md` ("Found in search") stays, once each.
7. **An FAQ question is in the student's words.** A yes-or-no question is answered `Yes.` or `No.` as a sentence of its own, then one fact, then the limit or the other party, then one link if there is one.
8. **Other companies' products are named plainly,** without symbols. The independence sentence is the same everywhere: `Easel is an independent project, not affiliated with or endorsed by Instructure (the maker of Canvas), OpenAI, or Anthropic.`
9. **Link text says where it goes.** `Read the privacy policy`, not "Learn more" alone.

---

## 6. Privacy wording

`VOICE.md` 5.12 has the four promises. Apple's notices add the rules for everything around them:

1. **"Never" belongs to one named thing.** `Easel never sees your password.` Not "never touches your data".
2. **The exception is its own sentence,** and starts with "When", "If" or "Unless". The sentence after it says what still holds: `If you turn on AI, the text it works with goes to Anthropic or OpenAI under your own account, and to no one else.` The two services are always named in one order: Claude, then ChatGPT; Anthropic, then OpenAI.
3. **The default comes first, then the switch:** `AI is off until you turn it on.`
4. **The other party is named, and so is whose rules apply.** OpenAI and Anthropic by name; the student's own account; their plan and their terms.
5. **A limit is said plainly, not buried:** `If it can’t, you delete the folder yourself.`
6. **Exactly what leaves is listed,** as the long paragraphs under "What gets sent, and where" already do. They may be split into shorter sentences. They may not lose a clause.
7. **Never an absolute that is not true with AI on,** and never "secure", "100%", "private by design" as a claim on its own.

---

## 7. One wording everywhere

Sentences that appear on more than one page. Every writer uses these words.

| Was | Now |
|---|---|
| `Press Refresh` (and every "Press {button}") | `Click Refresh` |
| `Easel didn’t answer. Reload this page.` | `Easel isn’t responding. Reload this page.` |
| `Easel didn’t answer. Press Refresh files to try again.` | `Easel isn’t responding. Click “Refresh files” to try again.` |
| `Canvas didn’t answer in time.` | `Canvas took too long to respond.` |
| `Easel’s helper didn’t answer.` | `Easel’s helper isn’t responding.` |
| `{Claude or ChatGPT} isn’t answering.` | `{Claude or ChatGPT} isn’t responding.` |
| `Claude Code gave no answer.` | `Claude Code didn’t respond.` |
| `This page continues by itself.` | `This page continues automatically.` |
| `Press Connect again and choose Allow.` | `Click Connect again and choose Allow.` |
| `Press Set up Claude again and choose Allow.` | `Click “Set up Claude” again and choose Allow.` |
| `Press Continue with ChatGPT again and choose Allow.` | `Click “Continue with ChatGPT” again and choose Allow.` |
| `Type a percentage from 1 to 110, like 85.` | `Enter a percentage from 1 to 110, like 85.` |
| `shows up` | `appears` |
| `The ChatGPT sign-in has run out.` | `The ChatGPT sign-in expired.` |
| `… cannot be brought back.` (the erase dialog) | `This can’t be undone.` as its own sentence, after what is erased |
| `0 {things}` in a sentence or label | `No {things}` |
| `Claude’s sign-in page`, `ChatGPT’s page`, `ChatGPT’s own page` | `the Claude sign-in page`, `the ChatGPT page`, `OpenAI’s own page` (where the page is OpenAI's) |

Kept as they are, on every page: the four promises (`VOICE.md` 5.12), `the login your browser already has` (the privacy policy says it), the independence sentence, `Couldn’t {do it}. {Reason}`, `Try again`, `You’re all caught up.`

---

## 8. Before a string is handed in

1. Is it true of the product today?
2. Do the first words carry the news?
3. Could a word go?
4. Serial comma in every list of three?
5. Click for the screen, press for the keyboard, enter for information?
6. A control's name exactly as on screen, in quotation marks if it is two or more words in sentence case?
7. No possessive on Canvas, Chrome, Claude, Claude Code or ChatGPT?
8. Software responds; Ask Easel answers?
9. Appears, after, because, more than, automatically?
10. Sentence case, the right stop or none, no exclamation mark, one ellipsis character only for something in progress?
11. Would it still be right for a student having the worst week of the term?

---

## 9. After the review of 2026-12-20

Six reviewers read 1.2.0 before upload: the wording, the store listing, accessibility, the code, the privacy claims, and the look. What they changed in this standard:

1. **A control's name does not end the sentence if it can be helped.** "click “Refresh files.”" reads as though the full stop were part of the button. Reword so the name sits inside the sentence: `Click “Refresh files” to try again.` 3.3 still holds where there is no other way.
2. **"Save" is allowed for storing one thing.** `Couldn’t save the link. Try again.` "Kept" stays for how long data stays (`kept in this browser`). "What Easel keeps" is never a noun the student has to name: it is `your Easel data`.
3. **Undo belongs to the toast.** A control that stays on screen names the change it makes: `Mark not done`. The toast says how to undo from the keyboard: `To undo, press Command-Z.` (Ctrl+Z off a Mac).
4. **"Dashboard" is Canvas's word.** Easel's own pages say `Back to Easel`, `Back to Classes`, `A short walk around Easel`. `your Canvas dashboard` where Canvas's page is meant.
5. **"Not in Canvas" meant four things.** Now: an item the student added says `Added by you` and nothing else; a category with nothing posted is `Nothing posted yet`; a category's result is `Nothing posted`.
6. **One name for the calculated grade,** in Settings and the policy alike: `calculated grade`. Not "how a syllabus builds the grade" or "a grade breakdown".
7. **Absolutes are checked against the code, every time.** `Easel sends it nowhere else.` replaces "and to no one else", which cannot be shown of Claude Code or a school's account. `It never submits work, changes a grade, or posts in Canvas.` replaces "cannot change anything in Canvas": Canvas records what an account opens, and may count a page Easel read as viewed.
8. **What Ask Easel sends is said as it is:** every question carries an overview of every class with its grade. Settings says so in its first lines, before AI is turned on.
