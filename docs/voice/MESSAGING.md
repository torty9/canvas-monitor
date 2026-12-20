# Easel: positioning and messaging

What we say about Easel, outside the interface and on its first screen. The voice rules are in `VOICE.md`; they apply here too, with two allowances for long-form copy: a little more rhythm, and the word "teacher".

Everything below is true of Easel 1.1.0 as it is in the repository on 2026-12-07. If the product changes, this changes with it.

---

## 1. Positioning

**For students whose school runs on Canvas, Easel is the Chrome extension that puts everything their classes ask of them on one calm page: what is due, what each grade is made of, and what changed. Canvas spreads these across every class; Easel reads Canvas itself, with the login the browser already has, and never changes a thing there. What it reads stays in the browser.**

In one line, for ourselves: *Canvas has the facts. Easel puts them where you can see them.*

What Easel is not, and never claims to be: a planner you fill in, a replacement for Canvas, a grade predictor, a study tool, an AI product. AI is a layer a student may add, on their own account. The product stands complete without it.

## 2. Audience

One person: a student, in high school, college or university, whose classes are in Canvas and who opens Chrome on a laptop to do the work. Four or five classes, each teacher using Canvas a different way. Not careless: stretched. They already check Canvas. What they lack is one place that says, across all of it, *what now?*

What they would say before Easel: "I didn't know that was due." "It was in the syllabus?" "Canvas says 78 but that can't be right."

What they need to believe before they install: it will not touch my school account; it does not want my password; nobody is collecting my grades.

Not the audience for this copy: teachers, parents, schools, administrators. We do not write to them and we do not promise them anything.

## 3. The pillars

Each is a short line and the proof that is already in the product. Copy may only claim what is in the proof column.

| | Pillar | The proof in the product |
|---|---|---|
| 1 | **See what's due.** One list, every class, by day. | To Do: graded work from all classes, overdue first, then day by day. Work that doesn't count moves under "Not shown above", each with its reason. The counts at the top filter the list. Add item for what Canvas doesn't list; Mark done for what Canvas still shows open. |
| 2 | **See where you stand.** Each grade, and what it's made of. | Classes: the grade in Canvas with its categories and weights. Try a score on any graded assignment and see what it does to the grade. With AI on: the grade calculated from the syllabus beside the one in Canvas, a line that says whether they agree, and what you need to average on what is left for the grade you pick. |
| 3 | **See what was said elsewhere.** The syllabus, the announcements, the files. | An assignment opens with "Found elsewhere in Canvas": what the syllabus, the calendar, this term's announcements and the pages and files in the modules say about it, quoted, with where each came from. A date found there is shown when the assignment has none. Updates: three weeks of announcements from every class, or only those that mention a date. What changed: a new class, a changed syllabus. |
| 4 | **It only reads, and it stays with you.** | Easel reads Canvas and cannot submit, post or change anything there. It uses the login the browser already has and never sees a password. No Easel account, no ads, no tracking. What it reads is kept in the browser; Settings lists it, exports it and erases it. The makers of Easel receive nothing. |

**Ask Easel and the rest of AI are not a pillar.** They are the optional layer over pillars 2 and 3: summaries, the calculated grade, and a chat that answers from your own classes. Every mention carries its two facts: it is off until you turn it on, and it runs on your own Claude or ChatGPT account. Where there is room, a third: the text it works with goes to Anthropic or OpenAI under your account, and to no one else.

**Claims we do not make,** in any wording: never miss a deadline; improve or raise your grades; predict your grade; save hours; the best, the first, the only, the smartest; works with every school (it works where the school uses Canvas and the student can sign in in Chrome); official, approved, partnered, recommended by anyone; private "by design", "100%", "end to end". No user counts, ratings, testimonials or awards until real ones exist, and then only as the store shows them.

---

## 4. Tagline

### Candidates

1. See what's due. See where you stand.
2. Put your Canvas where you can see it.
3. What's due. What counts. What changed.
4. Your coursework, in plain sight.
5. Every class, on one calm page.
6. Know what's due. Know where you stand.
7. A clear view of your coursework.
8. Everything your classes ask, on one page.
9. One page for all of Canvas.
10. Canvas has the dates. Easel shows you.
11. The tool that holds up your Canvas. (today's)

### Shortlist

**A. See what's due. See where you stand.**
Says the two things a student wants from the product in their own words, and it is true with AI off. Two sentences of the same shape are easy to say and easy to set on two lines under the name. It works for someone who has never heard of Easel: with "for Canvas" in the store name, the line needs nothing else. It gives the store listing and the first screen their structure (section 6, section 7). Its weakness: it does not explain the name.

**B. Put your Canvas where you can see it.**
The one line that explains why this is called Easel: an easel does exactly that. Plain words, a small smile, nothing at the reader's expense. Its weaknesses: it promises visibility in general rather than the two specific things, and it has Canvas's name in it, which is acceptable in a sentence about the student's own Canvas but should not sit in a logo lockup.

**C. What's due. What counts. What changed.**
The three tabs, in order. Exact and rhythmic. Its weaknesses: three fragments is a shape many products use, so it is less ownable; "what counts" needs a second of thought; and it leaves out the reader ("you", "your").

**Not shortlisted, and why.** Today's line, *The tool that holds up your Canvas*, has the right idea and the wrong verb: "holds up" also means delays, and also means robs. A reader should never have to pick the meaning we meant. "The tool" is also the least interesting way to begin. Number 4 is lovely and vague. Number 10 sets Easel against Canvas, which we do not do in a tagline.

### Decided

The owner chose **B: Put your Canvas where you can see it.** (My recommendation had been A.)

Where it goes, and where it does not:

| Place | What it carries |
|---|---|
| Footer of every tab (`SLOGAN` in `dashboard.js`) | `Easel. Put your Canvas where you can see it.` |
| Foot of the first screen | The same line, alone, under the three cards (built with "Welcome to Easel") |
| Store summary | Opens with it (section 7) |
| README | Its own bold line under the title (section 8) |
| `package.json` description | `Easel: put your Canvas where you can see it. What's due and where your grades stand, on one page.` |
| The bar, page titles, dialogs, Settings | Never |
| Promo tile | Not the tagline. The tile is a logo lockup and the tagline has another company's name in it. The tile carries `See what's due.` / `See where you stand.` |

**"See what's due. See where you stand." survives as a descriptor, never as a tagline,** in exactly three places: the promo tile; the store description's headings (`SEE WHAT'S DUE`, `SEE WHERE YOU STAND`); the first-screen cards (`What’s due`, `Where you stand`). It is never set beside the tagline.

Why the tagline is not above the form on the first screen: the title there is `Connect your Canvas` and the sentence under it says "your school's Canvas". The tagline between them would say "your Canvas" three times in four lines. At the foot it reads as a signature, as on every tab.

### The one-sentence description

> Easel is a Chrome extension that reads your Canvas and shows, on one calm page, what's due, what each grade is made of and what changed.

### The one-paragraph description

> Easel is a Chrome extension for students whose classes are in Canvas. It puts the graded work from every class on one page, by day, shows what each grade is made of, and brings together what the syllabus, the announcements and the files say about an assignment. It only reads: it uses the login your browser already has, never sees your password and cannot change anything in Canvas. What it reads stays in your browser, on your computer. If you want, you can turn on AI for summaries, a grade calculated from the syllabus and a chat called Ask Easel; it runs on your own Claude or ChatGPT account and is off until you turn it on. Easel is an independent project, not affiliated with or endorsed by Instructure, the maker of Canvas.

---

## 5. Naming

### How features are named

- **A place is a plain noun:** To Do, Classes, Updates, Settings. One or two words that a student would use anyway.
- **An action is a verb and its object:** Add item, Mark done, Try a score, Erase everything.
- **Only one feature carries the product's name:** Ask Easel. No "Easel AI", "Easel Grades", "Easel Summaries", "EaselGPT". A feature is not a sub-brand.
- **No coined words, no capitals in the middle, no plus, pro, smart, magic, copilot, assistant, insights, hub.**
- **What Easel works out is named for what it is:** the calculated grade, a summary. Not "Grade Check", "TrueGrade", "Smart Summary".
- A name is capitalised as a name wherever it appears (`VOICE.md` 3.1). Everything else is sentence case.

### What stays

To Do · Classes · Updates · Ask Easel · Settings · Add item · Mark done · Undo · Refresh · Open in Canvas · Found elsewhere in Canvas · Calculated by Easel · In Canvas · How this grade is built · Not shown above · What changed · Your data · Erase everything · Set up Claude · Continue with ChatGPT · Take the tour · Back to dashboard · Prompt for your own AI

"Ask Easel" is in 15 test files, the store description and the privacy text. "To Do" is in 7 test files and is also Canvas's own word for its list, so a student already knows what it means. Neither should be touched.

### What I propose to change

| Now | Proposed | Why | Cost |
|---|---|---|---|
| `What would a score do to my grade?` | **Try a score** | It is a feature without a name, and its label speaks as the student. A two-word verb gives the listing, the README and the tour something to call it. | No test names the old words. One string in `assignment-panel.js`, plus the README's sentence about it. The listing's sentence, `Type in the score you expect…`, is checked by a test and stays. |
| `Export my data` | **Export** | No "my" (the heading above it is Your data). | Three test files name the old label: `fix-style-pages`, `extension-only-settings`, `extension-only-extension`. One string in `data-page.js`. The privacy policy says "export all of it as a ZIP file" and names no button, so it is untouched. |
| `Reading log` | **Easel activity** | A student's "reading log" is an assignment. | No test. One string in `dashboard.js`. |
| `Read it` (the button beside Privacy in Settings) | **Read the policy** | A button must make sense alone. | No test. One string in `settings.html`. |
| `Where do I find the link?` | **Where to find the link** | Easel does not speak as the student. | No test found. One string in `dashboard.js`. |

That is the whole list. Everything else keeps its name. (This is owner decision 3.)

### The name and the wordmark

- The name is **Easel**. Capital E, lower case after. Never EASEL, easel, "the Easel", "Easel app", "Easel for Canvas" as if that were the name, never with ™ or ®.
- The wordmark is the word in the interface's own typeface at semibold, beside the icon. No custom lettering, no tagline locked to it, no colour of its own: it takes the text colour, light and dark.
- **In the bar:** the icon and the word, nothing else. On narrow windows the word folds away and the icon stands alone. No tagline, no version, no "beta".
- **On the first screen:** the icon and the word in the bar, as everywhere. The name appears once more, in the small line above the title (section 6). It is never the big headline; the student's task is.
- **In the footer of each tab, and at the foot of the first screen:** `Easel. Put your Canvas where you can see it.` (the constant `SLOGAN` in `dashboard.js`). The only places inside the product where the tagline appears.
- **In the Chrome Web Store:** the name field is `Easel: To-do list and grades dashboard for Canvas` since 2026-12-13 (before that, as decided on 2026-12-01, `Easel: Coursework Dashboard for Canvas`): the words after the colon are the ones students type into the store's search. The fallback is recorded in `store/listing.md`. "Canvas" there says what Easel works with; it is never styled, coloured or placed as if it were part of Easel's name, and Canvas's logo is never shown. In sentences about the product, the name is just Easel.
- **Toolbar button:** `Open Easel`.
- **Possessive:** "Easel's" is allowed where it is the shortest clear form (`Easel’s calculation`). Do not stack it (`Easel’s helper’s copy`).
- **With other names:** when Easel appears beside Canvas, Claude, ChatGPT, Anthropic, OpenAI or Chrome, the sentence makes plain which is which and that Easel is independent. Their names are written as their owners write them and are never used as verbs or adjectives.

---

## 6. The first-run story

The student has just pressed "Add to Chrome". A tab opens by itself. They have given this about four seconds.

### What the first screen says, in order

1. **The bar:** icon, `Easel`. Nothing else until a Canvas is connected (this is how it works today).
2. **A small line above the title:** `Welcome to Easel`
3. **The title:** `Connect your Canvas`
4. **One sentence:** `Paste the link to your school’s Canvas. Easel reads it with the login this browser already has.`
5. **The field and the button:** placeholder `https://school.instructure.com`, button `Connect`. If Canvas is open in another tab: `Canvas is open in another tab.` and a button `Use {host}`; the sentence above becomes `Or paste a different link. Easel reads Canvas with the login this browser already has.`
6. **The promises, on one line:** `Read-only · Kept in this browser · No password` · `Privacy`
7. **Help, closed until asked for:** `Where to find the link`
   1. `Open Canvas in another tab and sign in, the way you normally get to your classes.`
   2. `Copy the link from the bar at the top of that tab. It looks like https://school.instructure.com.`
   3. `Paste it here. Any Canvas page works: your dashboard, a class, an assignment.`
8. **Three short cards under the form.** These are what the student gets:

| Title | Line |
|---|---|
| `What’s due` | `Graded work from every class, by day.` |
| `Where you stand` | `Each grade, and what it’s made of.` |
| `Only reads` | `Nothing changes in Canvas.` |

9. **At the foot, alone:** `Easel. Put your Canvas where you can see it.`

What changed from today, and why:

- The small line `Welcome to Easel` is new (one element; a small code change). It is the only greeting, and it lets the title stay a task.
- The title, the sentence, the help steps and all the error lines stay as they are. They are right.
- The promise line uses the short form of the promises (`VOICE.md` 5.12). Today: `Read-only · Kept on this computer · No password needed`.
- The cards today are `Only what counts`, `The dates Canvas buries`, `Read-only and yours`. The first screen never mentions grades, which is half the product; and "buries" blames Canvas for where teachers put things (owner decision 5). The dates found in a syllabus or an announcement are shown, not told: the tour and the first assignment the student opens do that better than a card can.

Items 2 and 9 are each one new element; the owner has chosen to build them. The words of 6, 7 and 8 are copy only.

### While Easel reads for the first time

- Title: `Reading your Canvas…`
- Line: `{host}. This takes a few seconds.`
- Link: `Use a different Canvas link`
- If it fails: `Couldn’t read {host} yet` and `Make sure this browser is signed in to Canvas, then press Refresh.` or `Canvas didn’t answer in time. Press Refresh to try again.`

All as today. Nothing to add. A student who is waiting should not be given something to read.

### The moment after the first successful read

The page fills, and the tour begins by itself, once. So the first tour step is also the first thing Easel says about the student's own classes. It should sound like an arrival, not a manual.

| Step | Title | Text |
|---|---|---|
| 1 of 3, pointing at the list | `Here’s what’s due` | `Graded work from every class, by day. Click a row to see what it asks for. Click its circle when it’s done.` |
| 2 of 3, pointing at the tabs | `Grades and announcements` | `Classes shows each grade and what it’s made of. Updates shows announcements that mention a date.` |
| 3 of 3, pointing at Add item and Ask Easel | `Something missing?` | `Add an exam or deadline that Canvas doesn’t list.` and, only while AI is on, ` Ask Easel answers questions about your classes.` |

Buttons: `Skip` · `Back` · `Next` · `Done`. Count: `1 of 3`.

Today's steps are `Your work, by day`, `Grades and announcements`, `Missing something?`, with nearly these texts. The changes are small on purpose: the first title becomes the arrival; "Click a row for details" becomes what the details are; "where each grade stands" becomes the phrase used everywhere else.

With AI off, the tour does not mention AI. That is right and stays. The student meets AI when they first open Ask Easel or a class card, where one sentence and one link say what it does and whose account it runs on.

After `Done`, nothing. No "You're all set", no tips. The page is the product.

---

## 7. The Chrome Web Store listing

**Revised on 2026-12-13 for the store's search; `store/listing.json` is the listing, and the text below is the draft of 2026-12-07.** What differs: the name (`Easel: To-do list and grades dashboard for Canvas`); the summary (`For students: assignments, due dates and grades from all your Canvas classes on one calm page. Read-only, kept in your browser.`), which gave its opening to the words students search for; the tagline, now a paragraph of its own in the description, followed by `Free, and set up in one step. Made by a student, for students in high school, college and university.`; and six lines of the description that now say to-do list, homework, missing, deadline, what-if grade calculator, Chrome extension and Canvas LMS, once each. The reasons and the numbers are in `store/listing.md` under "Found in search". The rule that came out of it: the name and the summary are written for the search box first, in plain words a student would type, and the voice has the description.

The listing is checked by `test/extension-only-store.test.js` and `test/fix-docs-listing.test.js`. The text below was run against every assertion those tests make about the name, summary and description on 2026-12-07 and passes them. It is also saved, ready to paste, as `lead-drafts/listing-draft.json` beside this file. After putting it into `store/listing.json`, change "129 characters" to "128 characters" in the table in `store/listing.md` (a test compares them), then run `npm test` and `node store/package.js --check`.

Honest note: the description was already good. The opening is the best copy Easel has and three tests protect it. What changed is the summary, the three "see" headings (which now pick up the tagline's "where you can see it"), and five small wordings. Every factual and policy statement of the current listing is kept, most of them to the letter.

### Name (38 of 75 characters)

```
Easel: Coursework Dashboard for Canvas
```

Unchanged.

### Summary (128 of 132 characters)

```
Put your Canvas where you can see it: what's due and where your grades stand, on one calm page. Read-only, kept in your browser.
```

The summary is also the manifest's description in the store build, so it is what `chrome://extensions` shows.

The tagline first, then what it means in plain terms, then the two promises that fit.

### Description (3,945 of 16,000 characters; "Canvas" 5 times of the 7 a test allows)

```
Your due dates are in Canvas. Somewhere. One teacher puts them on the assignment, another in the syllabus, another in an announcement from last Tuesday. The study guide is three modules down.

Easel pulls it together: what's due, what's overdue, what your teachers posted and where your grades stand. And when you have a question, Ask Easel, the AI chat, answers it from your own classes, down to the lecture slides.

Free, and set up in one step.

SEE WHAT'S DUE
• One list of graded work from all your classes: overdue first, then day by day.
• Work that doesn't count toward your grade moves out of the way, so what counts comes first.
• An exam that isn't listed? Add it. Finished something that still shows as open? Mark it done.

SEE WHAT YOUR TEACHER SAID
• Open an assignment and Easel shows what the rest of the class says about it: the syllabus, the class calendar, this term's announcements, and the pages and files in your modules. Quoted, with where each came from.
• No due date on the assignment? If the syllabus, the calendar or an announcement gives one, Easel shows it.
• Updates puts three weeks of announcements from every class in one feed, and can show just the ones that mention a date.

SEE WHERE YOU STAND
• Your grade in each class and the categories it's built from.
• Type in the score you expect on a graded assignment and see what it does to your grade.

ASK EASEL
Ask the way you'd ask a friend who has read the syllabus, the announcements and the lecture slides:
• "What's due before Friday?"
• "What does the rubric for the essay ask for?"
• "What does the study guide say is on the final?"
• "What does the syllabus say about late work?"
Ask Easel answers from your assignments, rubrics, grades, syllabus and announcements, and from the pages and documents in your modules: lecture slides, study guides, handouts.

With AI on, Easel also:
• works out your grade the way the syllabus describes it and shows it next to the one in Canvas, so you can check one against the other
• tells you what you need to average on what's left for the grade you want
• sums up announcements and assignment instructions in a few lines

It runs on your own ChatGPT or Claude account, and it's off until you turn it on.

YOUR DATA STAYS YOURS
• Easel only reads. It can't submit, post or change anything in Canvas, and it reads only while Easel is open, never when it's closed.
• It uses the login your browser already has and never sees your password.
• What it reads stays in your browser, on your computer. No Easel account, no ads, no tracking. The makers of Easel never receive your data.
• Settings shows what's kept, exports it and erases it.

IF YOU TURN ON AI
• The text the AI works with goes to OpenAI or Anthropic under your own account, and to no one else: announcements, assignment instructions and syllabus text, the pages an assignment's instructions link to, and for a question your grades, your due dates and the text of your class pages and files.
• ChatGPT: nothing to install. You sign in on OpenAI's own page, and your name, email address and sign-in are kept in your browser.
• Claude: runs through Claude Code on your computer. It needs a Mac or Linux and one Terminal setup command, and keeps a copy of your class data in a folder there (.easel in your home folder) that Erase everything in Settings clears. If it can't, you delete the folder yourself.

GETTING STARTED
Open Easel from Chrome's toolbar and paste your school's Canvas link. You need to be signed in there in Chrome. If the link doesn't end in instructure.com, you're asked once to allow that one site. For Chrome on a computer, not phones.

From your modules Easel reads pages and documents (PDF, Word, PowerPoint), not recordings. In a class with many files the first read takes a few minutes, while Easel is open.

Easel is an independent project, not affiliated with or endorsed by Instructure (the maker of Canvas), OpenAI, or Anthropic.
```

### What changed in the description, line by line

| Was | Is | Why |
|---|---|---|
| `STOP CHECKING FIVE CLASSES ONE BY ONE` | `SEE WHAT'S DUE` | A heading that names the benefit rather than giving an order; "five" was a number we made up |
| `SEE WHAT YOUR TEACHER SAID ABOUT IT` | `SEE WHAT YOUR TEACHER SAID` | Shorter; "it" had nothing to point at |
| `KNOW WHERE YOUR GRADE STANDS` | `SEE WHERE YOU STAND` | Parallel with the other two, and it echoes the tagline's "see" |
| `…moves out of the way, so you see what matters first.` | `…moves out of the way, so what counts comes first.` | "what counts" is exact: it counts toward the grade |
| `Something done that still shows as open? Check it off.` | `Finished something that still shows as open? Mark it done.` | One word for one thing: the button is Mark done |
| `Ask like you'd ask a friend…` | `Ask the way you'd ask a friend…` | Grammar a teacher would not circle |
| The three "With AI on" lines, grade line second | The calculated grade first, with `so you can check one against the other` | The most unusual thing first; and it says what the number is for. It is a calculation to check with, not a promise |

Unchanged on purpose: the first three paragraphs, all of YOUR DATA STAYS YOURS, all of IF YOU TURN ON AI, GETTING STARTED, the modules paragraph and the last sentence. The capitals on the section heads are the one exception to "never all capitals": the field is plain text, and tests look for `ASK EASEL` and `IF YOU TURN ON AI` in that form.

### The manifest's description

In the store build, the summary above. In the folder a developer loads, the manifest has its own description, so the two copies can be told apart on `chrome://extensions`:

Now (172 characters): `Easel, loaded from its folder: reads your Canvas with your normal login and keeps what it read in this browser. Read-only. Separate from the Easel installed from the store.`

Proposed (131 characters):

```
Easel, loaded from its folder. Reads your Canvas, read-only, and keeps what it reads in this browser. Not the Easel from the store.
```

It keeps the same four facts and now fits the 132 characters the store allows a description, as the folder's own copy does not today. The folder's name and toolbar title, `Easel (extension-only)` and `Open Easel (extension-only)`, are the developer's own labels and stay.

### The small promo tile (440 × 280)

The icon. Under it the name. Under that, two lines:

```
Easel

See what's due.
See where you stand.
```

Nothing else: no "for Canvas", no "free", no feature list, no screenshot. These two lines are the descriptor, not the tagline: the tagline has Canvas's name in it and does not go into a logo lockup. The store's own guidance asks for minimal text that still reads at half size, and forbids claims of rank. `store/screenshots.js` builds this tile from the icon and the constant `SLOGAN`; it now needs its own two lines (an engineer's change at lines 359–362).

### Five caption lines for the screenshots

The store has no caption field: a caption is either words set into the picture or the alt text and README line that go with it. My recommendation is to set no words into the pictures at all. The screenshots are the real product at 1280 × 800, and the product's own first line (`1 overdue. Next up: Problem set 12, due in 10 hours.`) is a better caption than anything laid over it. Use these as the alt text in the README, as the titles if a caption band is ever added, and as the brief for what each picture must show. Pictures 2, 4 and 5 show AI features, so their captions say so.

The five pictures as they were until 2026-12-19. Since 2026-12-20 they carry captions and come in a new order (1 To Do, 2 the assignment, 3 Ask Easel, 4 Classes, 5 Updates); the captions are in `store/screenshots.js`, and `store/listing.md` describes them.

| Picture | Caption | What it must show |
|---|---|---|
| 1 `1-to-do.png` | `Everything due, from every class, by day.` | Morning. One overdue item, one due today, a week of work, four classes. The greeting line doing its job |
| 2 `2-classes.png` | `Each grade and what it's made of. With AI on, checked against the syllabus.` | One class where the two grades agree, one where they differ, the need sentence |
| 3 `3-updates.png` | `Announcements from every class, and the dates in them.` | Taken with AI off, as today: the quoted lines, not summaries |
| 4 `4-assignment.png` | `What it asks for, and what the rest of the class says about it.` | An assignment with its four facts, the steps, one passage under Found elsewhere in Canvas |
| 5 `5-ask-easel.png` | `Ask about your own classes. Optional, and on your own Claude or ChatGPT account.` | One real question, one answer that names a class and a time |

The made-up classes in the pictures stay made up, with no real names, no real school and no Canvas logo, as `store/listing.md` already requires.

---

## 8. The README's opening

What a visitor to the repository reads first. Everything from "Get Easel" down stays as it is (a test checks one sentence in "Using it" and the word "licence" in the notes).

Now:

> **The tool that holds up your Canvas.** Easel puts the graded and extra-credit work from all your Canvas classes on one page, sorted by day, and shows how each grade is built. It is one Chrome extension. It reads Canvas with the login Chrome already has, never changes anything in Canvas, and keeps what it reads in your browser, on your computer.

Proposed:

```markdown
# Easel

**Put your Canvas where you can see it.**

Easel is a Chrome extension for students whose classes are in Canvas. It puts the graded
and extra-credit work from every class on one page, by day, and shows what each grade is
made of.

It only reads. Easel uses the login Chrome already has, never changes anything in Canvas,
and keeps what it reads in your browser, on your computer.

![Easel's To Do tab: everything due, from every class, by day](store/screenshots/1-to-do.png)
```

Why: the tagline on its own line; what it is and who it is for in the first sentence; the promise as a paragraph of its own, opening with the three words that matter most.

Two smaller things lower in the README, for the writer who has it:

- `**The assignment sheet** opens when you click a row.` The student never sees the word "sheet". Write `**An assignment** opens when you click its row.`
- `works out what a score would do to your grade` becomes `**Try a score** shows what a score would do to your grade`, if decision 3 is taken.
