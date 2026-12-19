# How Apple writes to the public: marketing, store and privacy copy (read at the source)

Date of reading: 2026-12-19 (US English pages). The site was in its iOS 27 / macOS 27 cycle on this date.
Method: `curl` of each public page, tags stripped, read as text. Quotes below are kept under 15 words each; longer passages are summarized.
Raw copies: `/private/tmp/claude-501/s/610839717150/scratchpad/apple/raw-mkt/` (`.txt` = stripped, `.t2` = nav removed, `listings.md` = App Store extracts).

## Pages opened today

Worked (HTTP 200, text read):
- apple.com: /macos/, /ios/, /ipados/, /watchos/ (all four are now tabs of one "OS" page set), /apple-intelligence/, /icloud/, /safari/, /apple-pay/, /wallet/, /education/k12/, /education/higher-education/, /education/k12/teaching-tools/ (Classroom and Schoolwork marketing copy), /iwork/ (now titled "Apps by Apple": one-line blurbs for Notes, Reminders, Calendar, Passwords, Shortcuts, Safari, Translate, Journal, Invites, Keynote, Pages, Numbers and others).
- Privacy: /privacy/, /privacy/features/, /privacy/control/, /privacy/labels/, /legal/privacy/en-ww/ (Apple Privacy Policy, "Updated July 30, 2025"), /legal/privacy/data/en/ (index, 120 notices) and these notices: chatgpt-extension, intelligence-engine (Apple Intelligence & Privacy), ask-siri-dictation, sign-in-with-apple, app-store, schoolwork, passwords, translation, journaling-suggestions, apple-sports, classkit (fetched, skimmed).
- App Store listings (apps.apple.com/us): Reminders, Notes, Calendar, Freeform, Journal, Passwords, Apple Invites, Shortcuts, Keynote, Numbers, Pages, Schoolwork, Classroom, Apple Sports, Apple Support, Translate, Safari, Mail (18 apps), plus the developer page id284417353.
- Developer: developer.apple.com/app-store/product-page/, /app-store/search/, /app-store/marketing/guidelines/, /app-store/review/guidelines/ (section 2.3), /app-store/app-privacy-details/ (fetched, not used much).
- Support: support.apple.com home, /en-us/121115 (Apple Intelligence availability), /en-us/102283 (data and privacy tools), /en-us/120320 (Applebot and model training).
- Newsroom: RSS feed (index page is script-rendered) and six releases from Nov–Dec 2026 (27.3 updates, Health app, Selfie Sing, Podcasts Replay, Health AI study, HomeView).

Did not work or changed:
- 404 today: /macos/all-new-features/, /ios/all-new-features/, /freeform/, /journal/, /invites/, /education/k12/apps-for-learning/. The "all features" content now lives in an "And so much more." block at the bottom of each OS page.
- /keynote/, /pages/, /numbers/ now redirect to their Support landing pages; marketing copy for them is on /iwork/ ("Apps by Apple").
- apple.com/shop/help and its sub-pages render their content with scripts; only navigation and two footnotes came through. Shop-help Q&A is therefore not analyzed.
- Built-in apps (Reminders, Notes, Calendar, Mail, Safari, Passwords, Journal, Freeform, Translate) show no "What's New" on the store; they update with the OS. Release notes came from Invites, Sports, Support, Classroom, Schoolwork, Keynote, Numbers, Pages, Shortcuts.
- No apple.com marketing page mentions ChatGPT today. The only current description of the ChatGPT extension is the legal data notice and the Siri notice; that is what section F uses.
- Corporate boilerplate ("About Apple" paragraph) did not appear on the releases fetched today. Any memory of its wording is UNVERIFIED and not used.

---

## A. Headlines

### A1. What the pattern is

- Length: section headlines are 2 to 7 words; the median is about 4. Two-part headlines total 4 to 8 words.
- Case: sentence case everywhere on apple.com (only proper nouns capitalized). Title case survives in three places: App Store description section heads in older apps (Keynote, Numbers, Pages, Calendar), legal notice sub-heads ("Data Provided to ChatGPT"), and the Privacy Policy section heads.
- Full stop: almost every apple.com headline and feature head ends in a full stop, including noun phrases ("Privacy protections built in."). Exceptions: page names ("Apple Privacy Features"), section labels in lists ("Intelligent Tracking Prevention"), and questions (which end in "?").
- Forms, in order of frequency:
  1. Two parallel fragments, each with a full stop: "More personal. More powerful." This is Apple's signature shape and it is used on almost every page, but rarely more than once or twice per page.
  2. Imperative verb phrase with full stop, used for feature heads: "Take action in more apps."
  3. Full declarative sentence naming the product as subject: "Maps knows your route, not your profile."
  4. Noun phrase with full stop: "A powerful way with words."
  5. Name + tagline split by a full stop: "Safari. A browser that's actually private."
  6. Question + short answer: "Lost your device? Lock it down." / "Questions? Answers."
- Wordplay: present but light, and almost always a stock phrase bent by one word ("Putting the you in URL.", "Surf safe and sound."). Puns never carry the claim alone; the sub-line or body states the plain fact right after. On the privacy and education pages the wordplay is idiom rather than pun ("under wraps", "off the record", "pass the test").
- Division of work: the headline names the benefit or the stance in a few words; the sub-line (a sentence or two in body type) names the mechanism or the product and often the scope ("on iPhone", "in Safari"). The headline almost never contains a number; numbers go in the sub-line or a footnoted stat block.
- Section eyebrow: many sections carry a tiny label above the headline that names the topic ("Siri AI on iPhone", "Child Safety", "Designed to Engage"), so the headline itself does not have to.

### A2. Real headline and sub-line pairs (source, then the pattern)

1. "Introducing Siri AI." / "Truly helpful. Truly yours." (OS pages) — announcement verb + two-fragment echo.
2. "Your AI assistant." / "More personal. More powerful." (OS pages) — noun phrase, then paired comparatives.
3. "Helpful in all the right places." / sub-line lists three apps and three verbs (OS pages) — adjective phrase; sub-line gives the specifics.
4. "Every little detail makes it all delightful." / sub-line: refinements make the device faster and more reliable (macOS) — full sentence; sub-line repeats with "responsive, reliable".
5. "Perfect your photos. Power your creativity." (Apple Intelligence) — two imperatives with alliteration.
6. "A powerful way with words." / sub-line lists tone, proofreading, calls, translation (Apple Intelligence) — idiom twist.
7. "Quick wins. All day." / sub-line about Safari, shortcuts, passwords, email (Apple Intelligence) — fragment + fragment.
8. "Great powers come with great privacy." / sub-line: on-device processing and Private Cloud Compute (Apple Intelligence) — borrowed saying with one word swapped.
9. "Learn about what's in front of you and on your screen." (Visual Intelligence) — plain imperative, no wordplay.
10. "Privacy. That's Apple." / sub-line: privacy is a fundamental human right (Privacy) — name + claim.
11. "Safari. A browser that's actually private." / followed by a yes/no comparison table (Privacy) — name + claim, proved by a table.
12. "Our apps mind their business. Not yours." (Privacy) — sentence + contrasting fragment.
13. "Maps knows your route, not your profile." (Privacy) — product as subject; "X, not Y" contrast.
14. "Siri learns what you need. Not who you are." (Privacy) — same contrast split into two.
15. "Wallet and Apple Pay help hide what you buy." (Privacy) — plain verb claim with "help" as a hedge.
16. "Messages are only seen by who you send them to." (Privacy) — "only" promise in the headline.
17. "Apple News leaves what you read off the record." (Privacy) — idiom.
18. "Control is yours." / sub-line: privacy is built in from the moment you open the device (Privacy Control) — three-word stance.
19. "Transparency is the best policy." / sub-line: labels for Apple's own apps in one place (Privacy Labels) — proverb with one word swapped.
20. "Blazing fast. Incredibly private." (Safari) — two-fragment echo.
21. "More with the battery. Less with the loading." (Safari) — paired opposites; the proof is a footnoted percentage.
22. "Putting the you in URL." (Safari) — pun, then a plain sentence about Tab Groups and backgrounds.
23. "It's peace of mind. Plus." (iCloud+) — wordplay on the product name, kept to one word.
24. "Everything that matters. Saved and sound." (iCloud) — fragment + idiom.
25. "More privacy. More protection. More peace of mind." (iCloud+) — rare triple; used once.
26. "Carry one thing. Everything." (Wallet) — imperative + one-word turn.
27. "Your cards. Secured on iPhone." (Apple Pay) — noun + participle phrase.
28. "Your actual card number is never shared." (Apple Pay) — "never" promise as a feature head.
29. "Your transactions are not for sale." (Apple Pay) — negative promise, no qualifier in the head.
30. "Lost your device? Lock it down." (Apple Pay) — question + imperative answer.
31. "Learning without limits." / sub-line: every kind of learner, privacy built in (K-12) — three-word noun phrase.
32. "Top marks for empowered learning." (K-12) — school idiom.
33. "Assessment tools that pass the test." (K-12) — school pun; body names exam vendors' support.
34. "Your team, backed by ours." (K-12) — possessive contrast.
35. "Keep your lessons fun and your students focused." (Teaching tools, Classroom) — imperative with two objects.
36. "Make sure everyone is on task. And on the right screen." (Classroom) — sentence + "And" fragment.
37. "A home base for you and your students." (Schoolwork) — noun phrase naming the role of the app.
38. "Know how every student is doing at a glance." (Schoolwork) — imperative + "at a glance".
39. "Word processing and page layout. All in one." (Pages on Apps by Apple) — category + fragment.
40. "Fix passwords with a tap." (OS pages) — feature head: verb + object + effort.

### A3. Feature heads under a section (H3)
They are short imperatives or declaratives with a full stop, 3 to 7 words, and each names one thing the reader can do: "Just ask Siri.", "Describe a shortcut.", "Proofread as you type.", "Approve new websites.", "Swipe down to refresh.", "Customize how Siri sounds." A minority name the feature: "Design refinements.", "Faster performance.", "Accessibility." The last tile in a grid is often "And so many more." with a full stop.

---

## B. Body paragraphs under a feature headline

- Length: 1 to 3 sentences, usually 25 to 60 words. Feature tiles on OS pages are 2 sentences (about 30–45 words). Privacy-feature paragraphs run longer (60–120 words) because they explain a mechanism. A paragraph over 4 sentences is rare on marketing pages.
- First sentence: restates the headline as a concrete capability, with the product or feature as subject or with an imperative. Examples: "Siri AI can take actions in apps like Messages, Music, Reminders, and more…" under "Take action in more apps."; "Automate daily tasks with a simple description." under "Describe a shortcut."
- Second sentence: an example drawn from ordinary life, often introduced by a verb list or "like"/"for example": search "a photo from years ago", "a confirmation code from Mail when you call an airline", "a price change or restock". The concrete example is the proof; Apple almost never writes "for instance, imagine…".
- Third sentence (optional): begins with "And" to add one more capability or a limit: "And remove even larger objects with the enhanced Clean Up tool." "And you can change your mind about what you share." (App Store privacy paragraph, summarized).
- "You": the reader is "you" throughout; the product is the grammatical subject or the sentence is imperative. Apple refers to itself as "Apple" or "we/our" ("We're committed…", "Our apps…"). Students, teachers, parents are named as roles on education pages ("Educators can move seamlessly…").
- Contractions: used freely on marketing and help pages ("you're", "it's", "doesn't", "can't", "won't", "that's"). Legal notices use fewer but still some ("Apple can't decrypt", "you've").
- Numbers: concrete and modest, often with "up to", "over", "within", "about": "over 700 shapes", "up to 100 collaborators", "over 300 built-in actions", "within 24 hours", "every 15 minutes", "about 10 square miles", "more than 5,000 people". Performance claims carry a footnote number and a long test description in the footer.
- Serial comma: always ("Photos, Messages, and Safari"). App Store descriptions are less strict (Calendar: "List, Day, Week or Month views").
- Em dash: spaced em dash ( — ) on apple.com, used once per paragraph at most, to add an example or a clarifying clause: "…no one else can access your data — not even Apple." App Store descriptions are inconsistent (unspaced em dash in Apple Support and Journal, hyphen used as a dash in Reminders and Notes), which shows the store text is written by different teams.
- Fragments: common in headlines, rare in body text. The body is grammatical sentences.
- "And" at sentence start: frequent and deliberate, about once per 2–3 paragraphs on OS and privacy pages. "So" also starts sentences ("So your card number is never stored…").
- Adjectives Apple uses often: powerful, easy/easier, simple, seamless(ly), intuitive, helpful, beautiful, stunning, gorgeous (iWork), incredible, groundbreaking (for privacy tech), industry-leading (for encryption/privacy), private, secure, personal, delightful, effortless. Intensifiers: "even more", "virtually any", "just about any", "entirely new", "all-new".
- Hedge words used on purpose: "help/helps" (helps protect, helps prevent), "designed to", "can", "may", "virtually", "just about". Apple almost never claims a protection is absolute in marketing text; it says what the feature does and that it is "designed to" protect.
- Words seldom or never seen in body copy today: "users" (marketing says "you" or "people"; "users" appears in press releases and developer docs), "utilize", "leverage" (only in one legal notice), "solution" (only in Support), "cutting-edge", "next-gen", "revolutionary", "game-changer", "unlock your potential", "seamless experience" as a noun phrase on its own, "AI-powered" (Apple writes "powered by Apple Intelligence"), "military-grade", "bank-level", "100%", "guaranteed", "hack-proof".

---

## C. Lists of features

- Marketing pages: feature grids of 4–9 tiles, each a head + 1–2 sentences, rather than bullet lists. Bullets appear in three places: privacy promises (3 bullets), the "Private Cloud Compute" box, and compatibility lists.
- Parallel grammar: within a list, every item starts the same way. App Store bullets mostly begin with an imperative verb ("Add…", "Create…", "Share…", "Use…"). Safari's store list instead starts each bullet with the feature name followed by a present-tense verb ("Reader formats articles…", "Notify Me periodically checks…"). Translate uses "Feature name — explanation".
- Bold lead-ins: on the iCloud page each paragraph opens with the feature name and a full stop as a run-in head: "iCloud Drive. The files and folders you save are easy to get to…". Plain-text store descriptions cannot bold, so they use the feature name as the first words instead.
- Length: store bullets are 8–25 words, one sentence, sometimes no full stop (iWork, Classroom). Three-bullet privacy boxes are 4–8 words each: "Your data is never stored", "Used only for your requests", "Verifiable privacy promise" (Apple Intelligence page). Note the box mixes a sentence, a participle phrase and a noun phrase; Apple tolerates non-parallel grammar in very short promise lists.
- The Private Cloud Compute box on the privacy page is three short sentences in time order: what is sent, what happens to it, what comes back (summarized: only required data goes out; it is processed, never stored or accessible; the response returns only to you).

---

## D. Calls to action and link text (web)

- The dominant link text is "Learn more" (115 occurrences in the pages read), sentence case, no full stop, followed visually by a chevron. Where context is ambiguous it expands: "Learn more about Apple Intelligence", "Learn more about personal safety with Apple devices".
- Purchase and start actions: "Buy", "Get started", "Compare plans", "Try it free" (with a footnote number), "Get Siri AI", "Switch to Safari", "Make Safari your default browser", "Add a card to Apple Wallet", "Join a free session", "Watch the film".
- Document links name the format in parentheses: "View the Safari Privacy white paper (PDF)", "View (PDF)". New-tab links get ", opens in new tab" in accessible text.
- Store links: "Download Classroom in the App Store", "Download the Apple Support app".
- Help links: "Get suggestions", "Get started" under "Still need help?", "Tell us more and we'll guide you to a solution."
- Capitalization: sentence case always ("Learn more", not "Learn More"); product names keep their capitals. Buttons never use exclamation marks.
- Developer guidance adds: marketing copy should "Always include a call to action to download your app." (App Store Marketing Guidelines).

---

## E. App Store listings of Apple's own apps

### E1. Measured lengths (description field, plain text)
| App | Subtitle | Words | Characters | Section heads |
|---|---|---|---|---|
| Reminders | Don't forget. Use Reminders | 504 | 2,965 | sentence case, no colon ("Fast and easy to use") |
| Notes | Take note of almost anything | 420 | 2,402 | "Features", then sentence case |
| Calendar | (none shown) | 279 | 1,812 | Title Case ("Your Complete Schedule") |
| Freeform | Brainstorm projects visually | 337 | 2,100 | Title Case ("Collaborate with Others") |
| Journal | Reflect on life's moments | 582 | 3,453 | sentence case ("Build a good habit") |
| Passwords | (none shown) | 183 | 1,103 | "Features" only |
| Apple Invites | Invite, Plan & Celebrate | 319 | 1,857 | sentence case with colon ("Plan and host together:") |
| Shortcuts | Do more with your apps | 223 | 1,231 | "Use the Shortcuts app to:" |
| Keynote | Build and present your story | 460 | 2,967 | Title Case ("Present to Your Audience") |
| Numbers | Plan, organize, and visualize | 493 | 3,086 | Title Case ("Formulas for Everyone") |
| Pages | Write, layout, and design | 489 | 3,016 | Title Case ("Advanced Tools") |
| Schoolwork | Share lessons & view progress | 474 | 3,054 | sentence case, plus a "Privacy" section |
| Classroom | Your new teaching assistant | 190 | 1,095 | one word each ("Guide", "Share", "Focus") |
| Apple Sports | Live scores and stats. | 309 | 1,966 | none; "Requirements:" |
| Apple Support | We're here to help | 290 | 1,863 | none; "Note:" |
| Translate | (none shown) | 458 | 2,835 | "Features" |
| Safari | World's fastest, truly private | 251 | 1,532 | "Features" |
| Mail | (none shown) | 305 | 1,822 | "Features" |

Observations: Apple's own descriptions are 1,100–3,500 characters, well under the 4,000 limit; the median is about 2,400 characters (about 400 words). None uses all capitals for heads. None uses emoji. Bullets are "•" (Classroom and Shortcuts use "*"). Mail's live description still ends with a leftover internal line about app keywords and a 70-character limit, a visible slip that shows these fields are hand-maintained; do not copy that.

### E2. Template of an Apple app description (as built today)
1. Opening paragraph, 1 paragraph, 30–90 words (median about 50). Sentence 1 names the app as subject and what it does for you, in one clause ("Reminders makes it easier than ever to remember the things you need to do."). Sentences 2–3 widen to the range of uses with 2–4 concrete examples ("grocery lists, projects at work"). Last sentence names the sync or platform benefit, often starting "And with iCloud,…".
   - Variant for apps whose name is a verb: the paragraph opens with an imperative ("Create unique invitations and bring people together…", Invites; "Take a moment to reflect on your day.", Journal).
   - Variant, shortest: one line ("Your real-time scores and stats app, fast and simple.", Apple Sports).
2. Optional "Features" line.
3. 3–7 groups, each with a short head (2–6 words) and 2–8 bullets. Heads describe an outcome ("Be reminded when and how you want", "Preserve powerful memories in rich detail") or a verb ("Guide", "Share", "Focus"). Bullets: one imperative sentence each, 8–25 words, naming a real control or place in the app ("tap Auto-Categorize at the top of a list").
4. Intelligence or AI group, labelled plainly ("Intelligence", "Apple Intelligence").
5. Platform group if relevant ("Reminders for Apple Watch").
6. Requirements/limits block: "Requirements:" bullets, or one line "Certain features are available only in select languages and regions." Subscription-gated items carry an asterisk and a footnote ("* Requires an Apple Creator Studio subscription.").
7. Privacy paragraph where it matters (Schoolwork: what is reported, to whom, that it is encrypted in transit and at rest, and that the feature is optional for schools).

### E3. Subtitle patterns (30-character field) — 14 real subtitles
- Imperative verb phrase: "Take note of almost anything" (Notes), "Reflect on life's moments" (Journal), "Do more with your apps" (Shortcuts), "Brainstorm projects visually" (Freeform), "Build and present your story" (Keynote), "Share lessons & view progress" (Schoolwork).
- Verb triplet: "Plan, organize, and visualize" (Numbers), "Write, layout, and design" (Pages), "Invite, Plan & Celebrate" (Invites).
- Noun phrase: "Live scores and stats." (Sports, with full stop), "Your new teaching assistant" (Classroom).
- Claim pair: "World's fastest, truly private" (Safari).
- Voice line: "We're here to help" (Support), "Don't forget. Use Reminders" (Reminders).
- Notes: subtitles have no full stop as a rule (Sports is the exception), use sentence case (Invites is the exception), allow "&" to save space, and never repeat the app name except as a joke (Reminders). App names that are generic add a descriptor after a colon: "Freeform: Capture ideas", "Keynote: Design Presentations", "Numbers: Make Spreadsheets", "Pages: Create Documents".

### E4. "What's New" patterns — real notes
1. "This update contains bug fixes and performance improvements." (Invites 1.13.1) — generic line, alone.
2. Invites 1.13.0: "Hosts can now add a poll to an invitation…" then a second bullet, then the generic line — feature bullets first, generic line last.
3. Invites 1.13.0, second bullet: an emoji effect described with what it does on screen ("watch it float across your invitation").
4. Invites 1.12.1: "Hosts can now more easily manually add guests…" — "{Role} can now {verb}", then the reason, introduced by "so".
5. Sports 4.7: "The College Football Playoff bracket is here." — "{Content} is here." then what you can see.
6. Sports 4.7 and 4.6: "The soccer lineup continues to grow, with…" — recurring line, then the list.
7. Sports 4.6: "now you can follow UFC on Apple Sports" — "now you can".
8. Support 5.17: "Added support for iOS 27.1 and iPhone Duo" — past tense, no full stop.
9. Support (several versions): "Performance enhancements and bug fixes" — generic, repeated verbatim.
10. Classroom 3.8.1: "Lock student devices to multiple apps at once, so students can…" — imperative + "so" clause, then a "Requirements" block with exact OS versions.
11. Schoolwork 3.2.1: "Get started by task type to create and assign student work." — imperative.
12. Keynote/Numbers/Pages (current): grouped by audience — "For Apple Creator Studio Subscribers:" then "For Everyone:"; a beta feature is labelled "(Beta)*" with a footnote "* US English only. Requires…".
13. Shortcuts 2.2.1 (2019, still shown): "Pull out numbers from text using the new Get Numbers from Input action" — names the exact action.
- Shape summary: 1–4 bullets; each bullet one sentence; most important first; who benefits named when it is not "you" ("Hosts", "Guests"); "now" marks a change; a "so …" clause gives the reason; the generic maintenance line closes the list or stands alone for maintenance releases. Developer guidance and Review Guideline 2.3.12 say significant changes must be listed specifically.

---

## F. Privacy copy

### F1. Sentence shapes of a promise (real examples)
1. Negative capability with the company as subject: "Apple doesn't know what you buy…" (Privacy Features, Apple Pay). Shape: `{Company} doesn't/can't {verb} {your data}.`
2. Awareness without collection: Apple Intelligence "is aware of your personal information without collecting your personal information" (Privacy). Shape: `{Feature} can {use X} without {collecting X}.`
3. "Not even Apple": "no one else can access your data — not even Apple." (Privacy). Shape: `{Nobody} can {verb} — not even {us}.`
4. Never + specific object: "Your private key is never kept on a web server…" (Passkeys); "Your actual passwords are never shared with Apple…" (Passwords notice). The "never" always attaches to a named piece of data, never to "your data" in general.
5. Only + purpose: "Used only for your requests" (AI page box); Siri data "is used only to improve Siri, and we never share or sell it." Shape: `{Data} is used only to {purpose}.`
6. Location of processing: "processed entirely on your device" (Call Screening, Live Voicemail, Mail categorization). Shape: `{Processing} happens on your device and isn't shared with {us}.`
7. Default state: "This extension is off by default." (ChatGPT notice); "Intelligent Tracking Prevention is on by default." Shape: `{Protection} is on by default.` / `{Sharing feature} is off by default.`
8. Asked first: "You control when ChatGPT is used and will be asked before any of your information is shared." (ChatGPT notice, 18 words, summarized). Shape: `You'll be asked before {data} is sent to {third party}.`
9. Identity separation: "associated with a random identifier, not your Apple Account" (Maps, News, Siri, Translate). Shape: `{Data} is tied to a random identifier, not your account.`
10. No sale: "Apple does not sell your personal data…" (Privacy Policy); Apple Pay head "Your transactions are not for sale."
11. Design claim with hedge: "{X} is designed to protect your information and enable you to choose what you share." — the second line of most data notices, nearly word for word (App Store, Siri, Sports, Translation).
12. Verification offered: independent experts "can inspect the code that runs on the servers to verify our privacy promise" (Privacy Features). Shape: `You (or experts) can check {claim} by {means}.`
13. You decide: "you're in charge of what information you'd like to include…" (Health). Shape: `You choose {what}, {where}, and {who}.`

### F2. Order of information
- Marketing privacy section (on a product page): headline stance → one sentence naming the mechanism (on-device, encryption, random identifier) → one sentence covering the case when data does leave (what leaves, how it is protected) → a link to the detailed notice. Example: the Apple Intelligence privacy block does stance, on-device, cloud exception, verification, in four sentences.
- Data notice ("{Feature} & Privacy"), consistent across all notices read:
  1. H1: "{Feature} & Privacy".
  2. Optional summary box (1–3 sentences): what may be used and for what ("Your searches, browsing, purchases… may be used to personalize…", App Store).
  3. The design line ("…designed to protect your information and enable you to choose what you share.").
  4. 3–5 summary bullets in "We collect / We use / Apple knows… but does not…" form.
  5. Title-case sections in a stable order: Using {Feature} → Data provided to {party} → Improving {Feature} → Sharing with third parties → Communicating with you → Retention → Legal basis.
  6. Exact settings paths for every control ("Settings > Privacy & Security > …").
  7. Closing boilerplate pointing to the Privacy Policy, then a date stamp (e.g., "2026-12-14").
- Privacy Policy: dated line ("Updated July 30, 2025") → one-sentence scope ("describes how Apple collects, uses, and shares your personal data") → definition section as a question ("What Is Personal Data at Apple?") → rights → what is collected (bolded category name + definition, one line each) → sources → use → sharing → protection → children → cookies → transfers → company-wide commitment → contact ("Privacy Questions").

### F3. How exceptions are stated without weakening the promise
- The promise and the exception sit in separate sentences; the exception starts with "When", "If", or "Unless" and names the trigger: "Apple doesn't retain audio of your requests unless you choose to share it…" (Siri on Privacy).
- The exception is followed at once by the protection that still applies: "When we do send information to a server, we protect your privacy…" then names random identifiers (Privacy Features, Siri).
- Limits are stated plainly, not buried: requests over six months old and reviewed samples "may not be deleted" (Improving Siri); without your IP address "some websites may require extra steps" (Private Relay footnote); if Face ID is temporarily off the transparency report "may not reflect recent requests" (AI notice).
- Location fuzzing and timing are stated with numbers: precise location converted "within 24 hours"; a new identifier "every 15 minutes"; approximate location "about 10 square miles".
- Legal refusals are listed as concrete cases, not "at our discretion": legal obligation to keep a transaction, fraud investigation, others' privacy, "frivolous or vexatious" requests (Privacy Policy).

### F4. Third-party AI (ChatGPT extension notice), how responsibility is split
- Opening line: the extension "is designed to put you in control and enable you to choose what to share."
- Two modes, two headings: "Using the ChatGPT Extension Without an Account" and "Using the ChatGPT Extension with a ChatGPT Account".
- Who receives what: the notice lists exactly what is sent (request, attachments, time zone, country, device type, language, feature) and what is withheld (IP address obscured; general location only, and why).
- Without an account: obligations are placed on the provider by name: OpenAI "must process your information solely for the purpose of fulfilling your request" and must not store it or train on it (summarized).
- With an account: the boundary moves and the notice says so in one sentence: "your ChatGPT account settings and OpenAI's data privacy policies will apply," followed by what that can mean (logging, training) and a link to the provider's policy.
- What Apple itself keeps is a separate section, "Data Provided to Apple": counts and sizes of requests, "not tied to your Apple Account".
- The Siri notice uses the same hand-off for Google image search: "When you use Google Search, Google's data privacy policies will apply." And Sign in with Apple: information you give a developer "is subject to their privacy policy."
- Off switch given as a path for each platform, right after the default state.

### F5. Words used and avoided
- Used: personal data (policy) / personal information (marketing); on your device; encrypted, end-to-end encrypted; random identifier; not tied to / not associated with your Apple Account; designed to; help protect; choose; control; opt in / opt out; off by default; only; never (with a named object); not even Apple; transparency; aggregated; privacy-preserving techniques; Differential Privacy.
- Avoided in marketing: "anonymous" (appears only in legal text, as "anonymous and aggregate"), "we take your privacy seriously", "100% private", "unhackable", "zero data", "we may share with partners" without naming them, "trusted partners" as a vague category.

### F6. Template — short privacy statement (marketing section, 4 promises)
Shape, built from the patterns above (fill with your own facts; do not reuse Apple's phrases):
- Head: `{Stance in 2–5 words}.` (e.g., the pattern of "Control is yours.")
- Sub-line: `{Product} {does its job} on your device, so {what we cannot see}.`
- Promise 1 (location): `{What it reads} stays in {place}.`
- Promise 2 (negative capability): `We can't see {data}. {Why: no server / not sent}.`
- Promise 3 (default/consent): `{Optional feature} is off until you turn it on.`
- Promise 4 (third party): `When you {use the optional feature}, {exactly what} goes to {named provider} under your own account, and their privacy policy applies.`
- Link: `Read the privacy policy` / `Learn more about privacy`.

### F7. Template — longer policy section ("{Feature} & Privacy" shape)
1. Title: `{Feature} & Privacy`.
2. One-line design statement: `{Feature} is designed to {protect X} and let you choose {Y}.`
3. Summary bullets (3–5): `{Feature} reads {data} to {purpose}.` / `{Data} is stored {where}.` / `We don't {collect/sell/track} {data}.` / `If you turn on {option}, {data} is sent to {party}.`
4. Sections in this order: Using {Feature}; Data sent to {provider} (list fields; what is withheld); Using {provider} with your own account (whose policy applies); Data we receive (if any; or a plain "none"); Your choices (exact setting path for each switch); Deleting your data (how, and any limit); Children and schools (if relevant); Changes and contact.
5. Close with the date in ISO form.

---

## G. FAQ copy

- Section head: "Questions? Answers." (iCloud, Apple Pay). On developer pages: "Have a question or request?"
- Question forms: first-person user questions in plain words, 3–9 words: "What is iCloud+?", "How do I upgrade to iCloud+?", "Can my family share an iCloud+ plan?", "Is there a free version of iCloud?", "Is iCloud+ included in Apple One?", "How does Apple Pay work?", "How do I set up Apple Pay?", "What's the difference between Apple Pay and Apple Wallet?", "Is there a fee for using Apple Pay?", "Is Apple Pay safe and secure?", "Does Apple Pay work without Wi-Fi or cellular service?", "Is there a limit on transactions?", "What if I lose my iPhone?", "Can I still earn my card's rewards?"
- Answer openings: a yes/no question gets "Yes." or "No." as its own first sentence, then the fact: "Yes. You can share any iCloud+ plan with up to five other people…"; "No. Apple does not charge any fees when you pay with Apple Pay…"; a casual variant: "Yep. Apple Pay doesn't change how you earn…". A how-question answers with an imperative step or "It's easy." then the step. A what-question opens with a definition sentence using the product name as subject ("iCloud+ is a premium subscription that…").
- The answer then names the limit or the other party in one sentence: "Your card issuer may apply its usual charges or fees…"; "However, your purchase may not show up in your transaction history until you reconnect…".
- Each answer ends with a specific link ("Learn how to share iCloud storage with your family").
- Support article openings: H1 is a task or topic in sentence case ("Understand and control the personal information that you store with Apple"); the first sentence states the commitment and the benefit in one line ("…we make it easy to review and take control of the data…"); availability and requirements follow under their own heads ("Device requirements", "Supported languages and regions"). Support home: "Need help? Start here."

---

## H. Legal-adjacent lines

- Footnote numbering: superscript numbers after the claim; the footer repeats them in order. A single asterisk is used for an offer or a global caveat.
- Availability lines (exact recurring forms):
  - "Some features may not be available in all regions or languages."
  - "Features are subject to change." followed by a not-all-regions-or-languages line.
  - "Certain features are available only in select languages and regions." (App Store descriptions)
  - "Availability and features may vary by country, region or device." (Apple Sports)
  - "Usage limits may apply." and "Coming in a future software update" as one-line notes under a tile.
  - "Available in English" as a tag under a feature.
- Requirement lines: begin with "Requires" and list what, exactly: "Requires a paired Apple Intelligence–enabled iPhone and Bluetooth headphones…"; "Requires an Apple Creator Studio subscription."; "Apple Invites is available for all iPhone models running iOS 18 or later."; "Features require internet access over a Wi-Fi or cellular data connection."
- Free/paid clarity: "Creating, viewing, and editing boards in Freeform… does not require a subscription."; "Apple Sports is free to use…"; "You are not required to purchase an AppleCare+ plan to use the Apple Support app."
- Claim support: every comparative performance claim has a test footnote: who tested, when, on what hardware and software, how, and "Performance will vary based on usage, system configuration, network connection, and other factors." Survey stats cite the commissioning ("a commissioned study conducted by Forrester Consulting on behalf of Apple, January 2023").
- Not-medical / not-for-safety lines: "The Vitals app is for wellness purposes only and not for medical use."; Translate "should not be relied on in circumstances where you could be harmed…" (notice).
- Entity and non-bank lines: Apple Pay "is a service provided by Apple Payments Services LLC", followed by a plain statement that neither company "is a bank."
- Third-party hand-off: shop footnote says verification happens on UNiDAYS, "subject to their privacy policy", and states what is shared back to Apple.
- Third-party trademarks: Apple names other companies' products in body copy without symbols ("Google Workspace for Education with Gemini, Microsoft 365 Copilot, and Adobe Photoshop", K-12 page; "iCloud, Gmail, Exchange, Yahoo, and Outlook", Mail listing). Symbols and credit lines appear only where the owner requires them: the Contactless Symbol line, which credits EMVCo as owner and notes "used with permission"; "™" kept in a cited report title.
- Developer rules for others (App Store Marketing Guidelines): credit-line formats "______ is a trademark of Apple Inc., registered in the U.S. and other countries."; trademark symbols on first mention in body copy in US-only material and never in headlines; "Apple product names in singular form"; never all-caps; materials must not "falsely suggest an association with Apple". Review Guideline 2.3.7: subtitles must not "make unverifiable product claims".

---

## I. Apple's advice to developers about listings (from developer.apple.com, read today)

- Name (30 characters): "simple, memorable", easy to spell, hints at what the app does; "Be distinctive."; avoid generic terms and names too close to others.
- Subtitle (30 characters): summarize the app "in a concise phrase"; explain value in more detail than the name; avoid generic descriptions like "world's best app"; highlight features or typical uses. Guideline 2.3.7: no unverifiable claims, no other apps' names.
- Description: "a concise, informative paragraph followed by a short list of main features"; communicate in your brand's tone and the audience's terms; "The first sentence of your description is the most important"; "Every word counts". Put accolades at the end; do not stuff keywords; do not include prices.
- Promotional text (170 characters): above the description; editable any time; for news; does not affect search.
- Keywords (100 characters, commas, no spaces): words your audience uses; be specific; no plurals of words already used, no category names or "app", no duplicates, no repeats of words in name/subtitle/category, no filler words; never trademarks, celebrity names, competitor names or irrelevant terms ("a common reason for App Store rejections").
- Screenshots: first one to three appear in search; each later one should focus on one main benefit; show the app in use, not title art or login screens (Guideline 2.3.3); fictional account data only.
- What's New: list changes "in order of importance"; tell users when a fix came from their feedback; specific notes required for significant changes (2.3.12).
- Search ranking inputs named by Apple: text relevance (title, subtitle, keywords, primary category) and behaviour (downloads, ratings and reviews). Search now also shows LLM-generated "app tags" built from your metadata, so plain, accurate metadata matters more.
- Marketing copy: "focus on your app, not on Apple product features"; "Use clear, simple messaging."; use product names, not "smartphones" or "tablets"; say "for iPhone" or "works with", not "iPhone {app name}".

---

## J. Reusable sentence shapes (each with one real Apple example and a neutral restatement)

1. Two parallel fragments. "More personal. More powerful." → `{Comparative A}. {Comparative B}.`
2. Benefit pair, alliterative imperatives. "Perfect your photos. Power your creativity." → `{Verb} your {noun}. {Verb} your {noun}.`
3. Name + claim. "Safari. A browser that's actually private." → `{Name}. {Category} that {claim}.`
4. X, not Y. "Maps knows your route, not your profile." → `{Product} knows {what it needs}, not {what it doesn't}.`
5. Split X / not Y. "Siri learns what you need. Not who you are." → `{Product} {verb}s what you {need}. Not {what we avoid}.`
6. Three-word stance. "Control is yours." → `{Noun} is yours.`
7. Question + imperative. "Lost your device? Lock it down." → `{Problem}? {Action}.`
8. One-thing turn. "Carry one thing. Everything." → `{Verb} one {noun}. {Twist}.`
9. Proverb with one word swapped. "Transparency is the best policy." → `{Value} is the best {noun}.` (use once per page at most)
10. Feature head as imperative. "Describe a shortcut." → `{Verb} {object}.`
11. Feature head with effort. "Fix passwords with a tap." → `{Verb} {object} with {tiny effort}.`
12. "Introducing {X}." "Introducing the Siri app." → `Introducing {new thing}.`
13. First body sentence, capability. "Siri AI can take actions in apps like Messages, Music, Reminders, and more…" → `{Product} can {verb} in {place} like {A}, {B}, and {C}.`
14. Concrete example sentence. "…like a confirmation code from Mail when you call an airline." → `{Benefit} — like {specific everyday case}.`
15. "And" add-on. "And remove even larger objects with the enhanced Clean Up tool." → `And {one more capability}.`
16. "So" consequence. "So your card number is never stored on your device or on Apple servers." → `So {consequence for the reader}.`
17. Just + instruction. "Just describe what you need in your own words." → `Just {single action}.`
18. Even-if clause. "…find what you need right away — even if it's buried deep in your inbox." → `{Benefit} — even if {hard case}.`
19. Without + hassle. "…can update them on your behalf without the hassle." → `{Product} {does task} without {pain}.`
20. Number with modest qualifier. "Brainstorm together with up to 100 collaborators in the same board" → `{Do X} with up to {n} {units}.`
21. "Now" change line. "Now you can view your card balance right in Wallet…" → `Now you can {new ability} {where}.`
22. App description opener. "Reminders makes it easier than ever to remember the things you need to do." → `{App} makes it easy to {job}.`
23. Use-range sentence. "…all of life's to-dos, including grocery lists, projects at work…" → `Use it for {range}, including {A}, {B}, or {C}.`
24. Sync closer. "And with iCloud, it's easy to keep all your devices in sync…" → `And with {mechanism}, {benefit across places}.`
25. Store bullet. "Trigger reminders by specific locations, for example when you arrive at home or work…" → `{Verb} {object} {condition}, for example {case}.`
26. Release note. "Hosts can now add a poll to an invitation and let guests vote…" → `{Role} can now {verb} {object}, so {reason}.`
27. Content-arrived note. "The College Football Playoff bracket is here." → `{Thing} is here.`
28. Maintenance note. "This update contains bug fixes and performance improvements." → `This update contains bug fixes and performance improvements.` (use as written; it is generic by design)
29. Design statement (privacy). "…designed to protect your information and enable you to choose what you share." (Apple Sports notice) → `{Product} is designed to {protect X} and let you choose {Y}.`
30. Negative capability. "Apple doesn't know what you buy…" → `We don't know {what the reader does}.`
31. Aware-without-collecting. "…aware of your personal information without collecting your personal information." → `{Product} uses {data} without collecting {data}.`
32. Not even us. "no one else can access your data — not even Apple." → `No one else can {verb} {data} — not even us.`
33. Never + named data. "Your actual card number is never shared." → `Your {specific data} is never {verb}.`
34. Only + purpose. "Used only for your requests" → `{Data} is used only to {purpose}.`
35. Off by default. "This extension is off by default." → `{Sharing feature} is off by default.`
36. Asked first. "…will be asked before any of your information is shared." → `You'll be asked before {data} goes to {party}.`
37. Exception with trigger. "Apple doesn't retain audio of your requests unless you choose to share it…" → `We don't {verb} {data} unless you {choose}.`
38. Exception followed by protection. "When we do send information to a server, we protect your privacy…" → `When {data} does leave {place}, {how it is protected}.`
39. Third-party boundary. "When you use Google Search, Google's data privacy policies will apply." → `When you use {provider}, {provider}'s privacy policy applies.`
40. Provider obligation. OpenAI "must process your information solely for the purpose of fulfilling your request…" → `{Provider} may use {data} only to {purpose} and must not {store/train}.`
41. Verification. "…independent experts can inspect the code that runs on the servers…" → `You can check this yourself: {how}.`
42. Settings path. "go to Settings > Privacy & Security > Apple Intelligence Report" → `To {turn off X}, go to {exact path}.`
43. Retention honesty. deleted items "can be recovered for up to 30 days, unless removed earlier." → `{Deleted data} can be recovered for up to {n} days.`
44. Limit admitted. "Note that requests more than six months old… may not be deleted…" → `Note that {edge case} may not {expected behaviour}.`
45. FAQ yes answer. "Yes. You can share any iCloud+ plan with up to five other people…" → `Yes. {Fact with number}.`
46. FAQ no answer with other party. "No. Apple does not charge any fees…" then the card issuer caveat → `No. We don't {charge/collect}. {Other party} may {their own terms}.`
47. Requirement line. "Apple Invites is available for all iPhone models running iOS 18 or later." → `{Product} is available for {platforms} running {version} or later.`
48. Free-scope line. "Creating, viewing, and editing boards in Freeform… does not require a subscription." → `{Core actions} don't require {payment/account}.`
49. Availability line. "Certain features are available only in select languages and regions." → use as a closing line when true.
50. Wellness/safety limit. "…for wellness purposes only and not for medical use." → `{Product} is for {purpose} only and not for {high-stakes use}.`
51. One-sentence product description (newsroom/app blurb). "Plan your time effectively with all your calendars in one place…" (Calendar, Apps by Apple) → `{Verb} {job} with {everything} in one place — and {second benefit}.`

### Newsroom: one-sentence product descriptions (5 examples, item 7 of the brief)
- Selfie Sing (release dek): the feature "lets Apple Music users perform select tracks, capture the moment, and share it" — `{Feature} lets {users} {verb}, {verb}, and {verb}.`
- Apple Health AI Usage Study (release opening): "a virtual research study and associated app designed to advance the understanding of…" — `{Name}, a {category} designed to {purpose}.`
- Health app (release): it "is designed to help users live a healthier life." — `{Product} is designed to help {users} {outcome}.`
- Apple Podcasts (boilerplate under the release): "the world's premier destination for podcast discovery, listening, and watching." — `{Product} is {superlative} destination for {three nouns}.` (superlatives appear in boilerplate, not in feature copy)
- Apple HomeView (release dek): it is "designed to be the center of the home and personal to everyone in it." — `{Product} is designed to be {role} and {quality}.`
Pattern: name as subject, "designed to" or "lets", one clause of purpose, then a three-item verb list. Press releases call people "users"; consumer pages call them "you".

---

## K. What Apple's copy never does, and what imitators overdo

### K1. Never (on the pages read today)
- Never makes an unqualified security absolute in marketing ("unhackable", "100% secure"); it says "designed to", "helps", and states the mechanism.
- Never promises "never" about data in general; "never" always names one item (card number, private key, audio, passwords).
- Never leaves a comparative claim unsupported; each has a footnote with test conditions.
- Never uses exclamation marks in headlines, links or buttons; never all-caps headings; never emoji in store descriptions.
- Never describes a third-party service's handling as its own; it names the provider and says whose policy applies.
- Never hides the paid line: subscription-gated items are starred and footnoted, and the free scope is stated.
- Never asks the reader to "unlock", "supercharge" or "level up" themselves in consumer copy (one exception seen: "supercharge productivity" on the Creator Studio block; press releases use "supercharges").
- Never uses "users" in consumer marketing copy.
- Never writes long feature paragraphs; four sentences is the practical ceiling.
- Never lists more than one wordplay per section, and the body under a pun is always literal.

### K2. What imitators overdo (avoid to stay clear of parody)
- Stacking two-fragment headlines ("Fast. Simple. Private.") in every section. Apple uses the shape once or twice per page and mixes it with plain sentences and imperatives.
- Triplets of one-word fragments. Apple's rare triple ("More privacy. More protection. More peace of mind.") is still made of phrases, not single words, and appears once on a page.
- Puns on every head. Apple's pun density is low and the pun always sits on a familiar idiom; most feature heads are plain imperatives.
- "Introducing" everywhere. Apple uses it only for something new.
- Superlatives without proof ("the best", "the fastest"). Apple's "World's fastest" subtitle is backed on its website by footnoted benchmarks; a small app has no such proof and should not use the shape.
- Echoing Apple phrases or taglines ("Privacy. That's …", "Great powers…", "Peace of mind. Plus."). The craft to borrow is the shape (stance + mechanism + exception + link), not the words.
- Cool brevity in the privacy policy. Apple's marketing is short, but its notices are long, specific, and full of settings paths and limits. Imitators often write a slogan-length privacy page; Apple's standard is the opposite.
- Unspaced dashes and hyphens-as-dashes in store text copied from Apple's own listings. Those are inconsistencies, not style; pick one dash style and keep it.
- Apple product words used as decoration ("Liquid Glass", "Pro", "magic") in an unrelated product. Avoid any Apple product or feature names except where needed to state compatibility, and then follow the developer naming rules.

### K3. Notes for a free, read-only student dashboard (how the findings map)
- Store summary (132 characters): Apple's subtitle advice applies: concrete uses, no superlatives, no other product names except for compatibility.
- Description: follow E2. One opening paragraph of about 50 words whose first sentence says what the app does for a student in one clause; then 4–6 groups with sentence-case heads and imperative bullets; a short privacy group; a requirements/limits block; a plain independence line in the legal-adjacent style of section H.
- Site hero: one head (2–6 words, full stop) plus one sentence that names the mechanism and the scope; feature sections: imperative head + 2 sentences (capability, then one everyday example); privacy section: 4 promises built from F1 shapes 1, 6, 7 and the third-party boundary (F4).
- FAQ: questions in the student's own words; yes/no first; one limit sentence; one link.
