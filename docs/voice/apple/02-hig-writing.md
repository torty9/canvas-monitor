# Apple Human Interface Guidelines: rules about words

Read on 2026-12-19, from Apple's own JSON at
`https://developer.apple.com/tutorials/data/design/human-interface-guidelines/<slug>.json`.
I converted each page to plain text with a script and read it there. Raw files are in
`/private/tmp/claude-501/s/610839717150/scratchpad/apple/raw-hig/` and the text in
`/private/tmp/claude-501/s/610839717150/scratchpad/apple/txt-hig/`.

Labels used below:
- **VERIFIED**: I read the rule in today's page text. Every rule below is stated in my own words. Quotes are short examples taken from Apple.
- **UNVERIFIED**: my own inference, or a point the HIG does not state directly. Each one is marked.

One bug, already fixed: my first text extractor showed some links under the target page's title instead of the link text. That turned "title-style" into "sentence-style" on the Alerts page. I fixed the extractor, ran it on every page again, and every quote here comes from the corrected text.

## Pages obtained (slug, then last change-log date; "none" means the page shows no change log)

Read in full:
- writing (Dec 16, 2025: clarified language patterns, added possessive-pronoun guidance)
- alerts (Feb 2, 2024)
- action-sheets (none)
- modality (Dec 5, 2023)
- sheets (Mar 24, 2026)
- popovers (none)
- buttons (Dec 16, 2025)
- menus (Jun 8, 2026)
- context-menus (Dec 5, 2023)
- pull-down-buttons (Sep 14, 2022)
- pop-up-buttons (Oct 24, 2023)
- labels (Jun 5, 2023)
- text-fields (Jun 5, 2023)
- toggles (Mar 29, 2024)
- segmented-controls (Jun 21, 2023)
- pickers (Jun 5, 2023)
- tab-bars (Jun 8, 2026; best practices only)
- tab-views (Jun 5, 2023)
- sidebars (Jun 8, 2026; best practices only)
- lists-and-tables (Jun 21, 2023)
- disclosure-controls (none)
- notifications (Oct 24, 2023)
- managing-notifications (none)
- onboarding (Jun 10, 2024)
- launching (Jun 10, 2024)
- loading (Jun 9, 2025)
- feedback (none)
- settings (Jun 10, 2024)
- searching (Jun 8, 2026)
- entering-data (Jun 21, 2023)
- offering-help (Dec 5, 2023)
- undo-and-redo (none)
- managing-accounts (none)
- privacy (Jun 21, 2023)
- accessibility (Jun 9, 2025)
- voiceover (Mar 7, 2025)
- inclusion (none)
- generative-ai (Jun 8, 2026: added guidance on refining results and on feedback during generation)
- machine-learning (Jun 8, 2026)
- ratings-and-reviews (Sep 12, 2023)
- file-management (Jun 10, 2024)
- collaboration-and-sharing (Dec 5, 2023)
- progress-indicators (Sep 12, 2023)
- charting-data (Sep 23, 2022)
- charts (Sep 23, 2022; descriptive-content and accessibility sections)
- branding (Sep 9, 2026)

Downloaded and searched only for wording rules:
- search-fields (Jun 8, 2026)
- toolbars (Dec 16, 2025)
- activity-views (none)
- status-bars (none; nothing about words)
- right-to-left (none; rules on numerals and alignment only)
- typography (Dec 16, 2025; no capitalization or wording rules found)
- the-menu-bar (Jun 9, 2025)
- widgets (Oct 13, 2026)
- windows (Jun 9, 2025)
- panels (none)
- live-activities, keyboards, text-views, edit-menus, sign-in-with-apple (downloaded, but nothing used from them)

Count: 47 pages read in full, 15 searched. The index lists 129 pages.

Supplementary pages from Apple's developer documentation (not the HIG), read because the current HIG no longer gives wording rules for accessibility labels:
- UIAccessibilityElement `accessibilityLabel`
- UIAccessibilityElement `accessibilityHint`
- UIAccessibilityElement `accessibilityValue`
- the article "Supporting VoiceOver in your app"

Topics with no dedicated HIG page under these names: "Tips" (tips are covered in Offering help), "Status" (only a section index), and "Content unavailable" (empty states are covered in Writing and Tab bars).

---

## Buttons and links

- Label buttons and links with a verb in almost every case. Prefer plain words to cute ones: "Send" works better than a playful line. (HIG: Writing) VERIFIED
- Don't use "Click here" as link text. Use a descriptive phrase such as "Learn more about UX Writing". This matters most for screen-reader users. (HIG: Writing) VERIFIED
- A text button is a few words that say what the button does. Consider starting with a verb, as in "Add to Cart", and use title-style capitalization. (HIG: Buttons) VERIFIED
- Alert buttons, and in Apple's words "all button titles", use title-style capitalization and no ending punctuation. (HIG: Alerts) VERIFIED
- macOS push buttons: add a trailing ellipsis when the button opens another window, view or app. Across the system, an ellipsis in a control title means more input follows. (HIG: Buttons) VERIFIED
- A button can show a spinner and change its label while work runs. Apple's example changes "Checkout" to "Checking out…". (HIG: Buttons) VERIFIED
- Give the primary (default) role to the button people are most likely to choose. Never give it to a destructive button, because people sometimes press the prominent button without reading it. (HIG: Buttons) VERIFIED
- Use at most one or two prominent buttons per view. Show the preferred choice with style, not with size. (HIG: Buttons) VERIFIED
- In visionOS, a button that contains text usually doesn't need a tooltip, because the label already says what it does. (HIG: Buttons) VERIFIED
- Don't write text that introduces a help button or a square button; people know what these do. (HIG: Buttons) VERIFIED
- In multistep flows, start with something like "Get Started". Choose either a hint of the next step or a generic "Continue"/"Next", and use that choice everywhere. End with "Done". (HIG: Writing) VERIFIED
- Name the sign-in method on a sign-in button: "Sign In with Face ID", not a bare "Sign In". Mention only methods the device actually has. (HIG: Managing accounts) VERIFIED
- Toolbars: use the standard Back and Close symbols, not text labels that say Back or Close. Prefer symbols to text, except for actions like Edit that symbols don't express well. (HIG: Toolbars) VERIFIED
- Custom share-sheet actions: titles are a single verb or a short verb phrase, with no company or product name. (HIG: Activity views) VERIFIED

## Menus

- A menu item that starts an action is a verb or verb phrase, such as View, Close or Select. (HIG: Menus) VERIFIED
- Use title-style capitalization "to be consistent with platform experiences". That means every word capitalized except articles, coordinating conjunctions and short prepositions, and the last word always capitalized. (HIG: Menus) VERIFIED
- Drop articles to save space: "View Settings", not "View the Settings". (HIG: Menus) VERIFIED
- Add an ellipsis (…) when the item needs more information before it can finish. (HIG: Menus) VERIFIED
- The macOS File menu follows the same rule: Rename…, Move To…, Export As…, Print…, and Settings…. Open takes an ellipsis only when a separate chooser appears. (HIG: The menu bar) VERIFIED
- Put the most important or most frequent items first, and keep related commands together. (HIG: Menus) VERIFIED
- Toggled items:
  - A label can change with state, such as Show Map and Hide Map.
  - Add a verb when a bare state is unclear: "Turn HDR On", not "HDR On".
  - A checkmark can show an attribute that is in effect.
  (HIG: Menus) VERIFIED
- If a term repeats across items, make a submenu and put the repeated words in the parent label, as in "Sort by" → Date, Score, Time. (HIG: Menus) VERIFIED
- Context menus:
  - They rarely need a title. Add one only when it clarifies the effect, for example the number of selected items.
  - Hide unavailable items; don't dim them.
  - Put destructive items such as Delete or Remove last and mark them destructive.
  (HIG: Context menus) VERIFIED
- Pull-down menus: show a short title only if it adds meaning. When someone chooses a destructive item, confirm it. (HIG: Pull-down buttons) VERIFIED

## Labels and toggles

- Segment labels and tab labels are nouns or noun phrases in title-style capitalization. Tab views allow a verb phrase in some cases. A segmented control with text labels needs no introductory text. (HIG: Segmented controls; Tab views) VERIFIED
- Tab bar labels: use one word when possible. Don't hide or disable a tab when its section is empty; explain why the content is missing. (HIG: Tab bars) VERIFIED
- Table column headings are nouns or short noun phrases in title-style capitalization, with no ending punctuation. (HIG: Lists and tables) VERIFIED
- Keep row text short to avoid truncation. Truncating in the middle can keep both the start and the end readable. (HIG: Lists and tables) VERIFIED
- Disclosure triangles need a label that names what is shown or hidden, such as "Advanced Options". (HIG: Disclosure controls) VERIFIED
- When two levels of sidebar hierarchy are needed, group titles are short and descriptive; cut unneeded words. (HIG: Sidebars) VERIFIED
- Toggles:
  - The surrounding context usually says what is being turned on or off.
  - A switch in an iOS list row needs no separate label; the row's text is the label.
  - Don't show state with color alone.
  (HIG: Toggles) VERIFIED
- A lone on/off setting is best as a checkbox. Use paired radio buttons only when the checkbox can't make the two states clear, and then give each a label that names the state it sets. (HIG: Toggles) VERIFIED
- Panel titles are a noun or noun phrase in title-style capitalization, such as "Inspector". (HIG: Panels) VERIFIED
- Make useful label text, such as an error message, selectable so people can copy it. (HIG: Labels) VERIFIED
- Window and view titles:
  - Say what the view is for in a word or short phrase, under 15 characters.
  - Don't use the app name as a window title.
  (HIG: Toolbars) VERIFIED
- Don't use "my" or "your" unless needed: "Favorites" says the same as "Your Favorites". If you do use possessives, stay consistent and don't switch perspective. (HIG: Writing) VERIFIED

## Text fields and hints

- Give every field a clear label. Use hint or placeholder text to show the format, either as an example ("name@example.com") or as a description ("Your name"). (HIG: Writing) VERIFIED
- Placeholder text disappears when typing starts, so a separate label that stays visible can help. (HIG: Text fields) VERIFIED
- The prompt can be an example such as "username@company.com", or a label can describe the data, such as "Email". Prefill reasonable defaults. (HIG: Entering data) VERIFIED
- Place field errors next to the field and say how to fix the entry, not what rule was broken:
  - "Use only letters for your name" beats "Don't use numbers or symbols".
  - Avoid robotic messages like "Invalid name".
  (HIG: Writing) VERIFIED
- Validate as people type, and report a problem as soon as you find it. (HIG: Entering data) VERIFIED
- Timing depends on the field: check an email address when people leave the field, and a username or password before they leave it. (HIG: Text fields) VERIFIED
- When data is required, keep Next or Continue unavailable until people enter it. (HIG: Entering data) VERIFIED
- Search placeholder text can say what can be searched, or what the current scope is. (HIG: Search fields; Searching) VERIFIED
- Placeholder text can also suggest what an automated feature can do. Apple's example is "Photos, People, Places…". (HIG: Machine learning) VERIFIED

## Alerts and confirmations

- Use alerts sparingly, and never just to inform. If nothing can be done, show the information in context instead. (HIG: Alerts) VERIFIED
- Don't show an alert at launch. For a startup problem such as no network, show cached data plus a quiet label that describes the problem. (HIG: Alerts) VERIFIED
- Don't confirm common actions that can be undone, even destructive ones. Do confirm uncommon destructive actions that can't be undone. (HIG: Alerts; Feedback) VERIFIED
- Tone: be direct, neutral and approachable. Don't be vague or accusatory, and don't play down how serious the problem is. (HIG: Alerts) VERIFIED
- Title: say clearly and briefly what happened, in what context, and why. Never a bare "Error" or an error number. Never longer than two lines. (HIG: Alerts) VERIFIED
- Title form:
  - A complete-sentence title takes sentence-style capitalization and ending punctuation.
  - A fragment takes title-style capitalization and no ending punctuation.
  (HIG: Alerts) VERIFIED
- The HIG gives no rule on when a title should be a question. It only covers sentence versus fragment. (HIG: Alerts) VERIFIED (nothing found)
- Message: add one only if it adds value. Keep it as short as possible, in complete sentences with sentence-style capitalization and punctuation. (HIG: Alerts) VERIFIED
- Don't explain the buttons in the message. If you must, say "choose", and name the button by its exact title without quotes. (HIG: Alerts) VERIFIED
- Button titles:
  - One or two words that describe the result, using verbs tied to the alert text, such as "View All", "Reply" or "Ignore".
  - "OK" only in purely informational alerts. Never "Yes" or "No".
  (HIG: Alerts) VERIFIED
- Use a specific verb instead of OK when confirming: Erase, Convert, Clear, Delete. (HIG: Alerts) VERIFIED
- The button that cancels is always titled "Cancel". Never make Cancel the default. (HIG: Alerts) VERIFIED
- If there is only one button and it is the default, title it "Done", not "Cancel". (HIG: Alerts) VERIFIED
- Mark a button destructive only when it destroys something the person didn't choose to destroy. If they chose the action deliberately, such as Empty Trash, the confirm button isn't styled destructive. (HIG: Alerts) VERIFIED
- If any action is destructive, include Cancel. To make people read the alert, give it no default button. (HIG: Alerts) VERIFIED
- Placement: the likeliest button goes on the trailing side or at the top; Cancel goes leading or at the bottom. Escape also cancels. (HIG: Alerts) VERIFIED
- Offer choices about an action the person started in an action sheet, not an alert. Keep action-sheet titles to one line, add a message only if needed, and put destructive choices at the top. (HIG: Action sheets; Alerts) VERIFIED
- Show one alert at a time, and don't stack modals. (HIG: Modality) VERIFIED
- Title a modal view after its task so people keep their place. (HIG: Modality) VERIFIED
- Ask before closing a modal that would lose content the person wrote. (HIG: Modality) VERIFIED
- Never use a popover for a warning; use an alert. (HIG: Popovers) VERIFIED
- Sheets:
  - Cancel (or Close) dismisses without saving; Done finishes the task.
  - Always pair Done with Cancel or Back, and never show all three.
  (HIG: Sheets) VERIFIED
- Assistive Access mode asks for confirmation twice before an action that is hard to recover from, such as deleting a file. (HIG: Accessibility) VERIFIED

## Errors and banners

- Prevent errors first. When one is needed:
  - Show it as close to the problem as possible.
  - Don't blame the person.
  - Say what they can do to fix it.
  (HIG: Writing) VERIFIED
- Leave out interjections like "oops!" or "uh-oh"; they can sound insincere. (HIG: Writing) VERIFIED
- If words alone can't fix an error many people will hit, redesign the interaction. (HIG: Writing) VERIFIED
- Avoid "we". Prefer "Unable to load content" to the "We're having trouble…" style. (HIG: Writing) VERIFIED
- Show error messages in an alert, not a notification. (HIG: Notifications) VERIFIED
- When something can't be done, say so and help people understand why. Apple's example is Maps explaining it can't route to and from the same place. (HIG: Feedback) VERIFIED
- Put status near the thing it describes and make it passive, as Mail does with its last-updated line. Interrupt only for critical, preferably actionable, information. (HIG: Feedback) VERIFIED
- Connection problems: show a small indicator that people can choose to learn more. Startup problems: cached or placeholder data with a quiet label. (HIG: Alerts) VERIFIED
- If progress stalls, say what the problem is and what people can do. (HIG: Progress indicators) VERIFIED
- Never imply something is wrong with the person or that they are at fault, and always give a clear next step. (HIG: Machine learning, calibration) VERIFIED
- Avoid technical detail. The HIG has no explicit rule about showing technical details or error codes in errors. Its closest statements are "no error numbers as alert titles" and "avoid technical jargon". (HIG: Alerts; Inclusion; Machine learning) VERIFIED for those statements; nothing further found
- "Banner" in the HIG means a notification style. It has no in-app banner component. In-app status follows the Feedback and Alerts rules above. (HIG: Notifications; Feedback) VERIFIED

## Empty states and first run

- Give clear next steps on any blank screen. An empty state, such as a finished to-do list, can welcome people and teach them about the app in the app's voice, but must stay useful and fit the context. (HIG: Writing) VERIFIED
- Say which actions people can take, and add a button or link for them when possible. (HIG: Writing) VERIFIED
- Empty states are temporary, so never put crucial information only there. (HIG: Writing) VERIFIED
- An empty tab still appears; explain why its content isn't available. (HIG: Tab bars) VERIFIED
- Instead of showing no results, suggest other ways to reach the goal. (HIG: Machine learning) VERIFIED
- The first screen should be ready immediately. Defer nonessential setup and use good defaults. (HIG: Onboarding; Launching) VERIFIED
- Don't put text on a launch screen; it can't be localized. (HIG: Launching) VERIFIED
- Explain in a short, friendly line why an account is required and what it gives people, and show it in the sign-in view. Ask for sign-in as late as possible. (HIG: Managing accounts) VERIFIED

## Loading and progress

- Show something right away, such as placeholder text or graphics. A blank screen reads as a fault. (HIG: Loading) VERIFIED
- Say that content is loading and, if possible, how long it will take. Use a determinate indicator when the duration is known. (HIG: Loading; Progress indicators) VERIFIED
- A description next to a progress indicator should be accurate and brief. Avoid vague words like "loading" or "authenticating"; they add little. (HIG: Progress indicators) VERIFIED
- For AI work, describe what is actually happening: "Summarizing key themes from your notes", not "Processing…". If it fails, say what happened in plain words and give a next step. (HIG: Generative AI) VERIFIED
- Report progress honestly; uneven jumps can feel deceptive. (HIG: Progress indicators) VERIFIED
- Offer Cancel when stopping is safe, and Pause plus Cancel when stopping loses work. If cancelling loses progress, confirm. (HIG: Progress indicators) VERIFIED
- A refresh control's title should give useful information, such as when content last updated. It should never explain how to refresh. (HIG: Progress indicators) VERIFIED
- Refresh content automatically; don't make people start every update. (HIG: Progress indicators) VERIFIED
- macOS spinners usually need no label. (HIG: Progress indicators) VERIFIED

## Notifications and toasts

- Notifications: concise, timely, valuable. Never send several for one thing, and never send one that just tells people to do something in the app. (HIG: Notifications) VERIFIED
- Title:
  - Short, and only if it adds context, such as a headline, event name or subject.
  - In title-style capitalization with no ending punctuation.
  - If the only possible title is generic ("New Document"), let the system show the app name instead.
  (HIG: Notifications) VERIFIED
- Body: complete sentences, sentence case and proper punctuation. Don't truncate it yourself; the system does that. (HIG: Notifications) VERIFIED
- Never include the app name or icon; the system adds them. (HIG: Notifications) VERIFIED
- Hidden-preview text is a generic description in sentence case, such as "New comment" or "Reminder". (HIG: Notifications) VERIFIED
- Never include sensitive or private information. (HIG: Notifications) VERIFIED
- Action buttons: a short title-case term or phrase that names the result. No app name, kept short enough to avoid truncation, and written with localization in mind. (HIG: Notifications) VERIFIED
- Don't add an action that only opens the app. Prefer nondestructive actions. (HIG: Notifications) VERIFIED
- Badges count only unread notifications. (HIG: Notifications) VERIFIED
- Represent urgency honestly. Never send marketing in a notification without explicit opt-in, and offer an in-app setting to change it. (HIG: Managing notifications) VERIFIED
- The HIG has no "toast" component. The closest rules:
  - For completions, confirm only significant successes.
  - Avoid views that close on a timer; prefer an explicit action to dismiss.
  (HIG: Feedback; Accessibility) VERIFIED

## Onboarding and tours

- Onboarding should be fast, fun and optional. It comes after launch. (HIG: Onboarding) VERIFIED
- Teach by doing rather than by showing instructions. Prefer tips shown in context near the relevant UI. (HIG: Onboarding) VERIFIED
- If a required flow is unavoidable, keep it short and don't make people memorize much. (HIG: Onboarding) VERIFIED
- A skipped tutorial isn't shown again, but stays easy to find in help or settings. (HIG: Onboarding) VERIFIED
- Teach the app, not the system or device. Keep license text out. (HIG: Onboarding) VERIFIED
- Ask for permissions during onboarding only if the app can't work without them, and then explain why and what people gain. Otherwise ask when the feature is first used. (HIG: Onboarding; Privacy) VERIFIED
- Let people use the app before asking for ratings or purchases. (HIG: Onboarding) VERIFIED
- Tips:
  - Only for simple features of three steps or fewer.
  - One or two sentences of direct, action-oriented language that says what the feature does and how to use it.
  - Nothing promotional, and nothing about another feature.
  (HIG: Offering help) VERIFIED
- Show tips only to people who would benefit, and not too often, for example once a day. (HIG: Offering help) VERIFIED
- A tip can include a button to settings or further information. (HIG: Offering help) VERIFIED

## Settings

- Label settings as plainly as possible. If the label isn't enough, add an explanation. (HIG: Writing) VERIFIED
- Describe what the setting does when it is on; people infer the off state. Apple's example is the Handwashing Timer. (HIG: Writing) VERIFIED
- To send someone to a setting, give a direct link or button rather than describing where it is. (HIG: Writing; Settings) VERIFIED
- Keep settings few and defaults good. Don't ask for information you can detect. (HIG: Settings) VERIFIED
- Put task-specific options in the view they affect, not in Settings. (HIG: Settings) VERIFIED
- A macOS settings window title names the current pane, or "App Name Settings" if there is one pane. (HIG: Settings) VERIFIED
- Footers: the HIG has no rule on settings footers. (HIG: Settings; Writing) VERIFIED (nothing found)
- Deleting an account:
  - Make it easy to find.
  - Say when deletion will be complete, then confirm when it is.
  - Explain billing consequences.
  (HIG: Managing accounts) VERIFIED
- Never call app authentication a "passcode". (HIG: Managing accounts) VERIFIED

## Tooltips and help

- A tooltip describes only the control people point at. It says what the control does, often starting with a verb, such as "Restore default settings". (HIG: Offering help) VERIFIED
- Don't repeat the control's name in its tooltip. (HIG: Offering help) VERIFIED
- 60–75 characters at most. A fragment without articles is fine. (HIG: Offering help) VERIFIED
- Sentence case. Complete sentences drop the ending period unless the app's style needs it. (HIG: Offering help) VERIFIED
- Tooltips can change with the control's state. (HIG: Offering help) VERIFIED
- Don't explain standard components in help. Match the terms to the device: don't say "click" on iPhone or "tap" on a Mac. (HIG: Offering help; Writing) VERIFIED
- Don't use the word "popover" in help; name the task or button. (HIG: Popovers) VERIFIED

## Accessibility text

- Give alternative labels to all key elements and keep them current. Describe meaningful images, but only what the image itself conveys. Hide purely decorative images. (HIG: VoiceOver) VERIFIED
- Give every page a unique, short title and accurate section headings. (HIG: VoiceOver) VERIFIED
- Announce visible content or layout changes to assistive technology. (HIG: VoiceOver) VERIFIED
- Label elements properly so Voice Control works. (HIG: Accessibility) VERIFIED
- Don't rely on color alone. (HIG: Accessibility) VERIFIED
- Chart labels:
  - Give context such as a date, then the value.
  - No subjective words like "rapidly" or "almost"; use actual values.
  - No ambiguous formats: "June 6", not "6/6"; "60 minutes", not "60m".
  - Describe what a series means, not its color.
  - Refer to axes in the same order everywhere.
  - Hide visible axis labels from assistive technology.
  (HIG: Charts) VERIFIED
- A label leaves out the control type: "Save", not "Save button". (Apple developer docs: accessibilityLabel; not HIG) VERIFIED
- A hint describes the result of the action without naming the element or gesture: "Selects the message", not a sentence starting "Tap this row…". (Apple developer docs: accessibilityHint; not HIG) VERIFIED
- Use a value only when the label doesn't already carry it: label "Volume", value the current level. (Apple developer docs: accessibilityValue; not HIG) VERIFIED
- Labels are short and informative. If a label grows long, move text to the hint; hints aren't always needed. (Apple developer docs: Supporting VoiceOver in your app) VERIFIED
- Older HIG rules said labels start with a capital and have no period, and hints are third-person sentences ending in a period. These are **not on the current HIG pages** (VoiceOver was rewritten 2025-03-07) or in the developer pages I read. UNVERIFIED (remembered, not found today)

## AI features

- Say clearly when and where the app uses AI. Never let people think AI content was written by a person. Follow regional disclosure laws. (HIG: Generative AI) VERIFIED
- The HIG gives no prescribed disclosure wording. (HIG: Generative AI) VERIFIED (nothing found)
- Set expectations about what the feature can and can't do. State known limitations up front, show how to get good results, and explain why weak results happen. (HIG: Generative AI; Machine learning) VERIFIED
- Say plainly that AI content may contain errors. Avoid asking for facts unless verified data is available. (HIG: Generative AI) VERIFIED
- Keep people in control. Offer Edit, Undo, Retry or Adjust next to results, and confirm when a correction has taken effect. (HIG: Generative AI) VERIFIED
- Never automate destructive or hard-to-undo actions; confirm significant actions first. (HIG: Generative AI) VERIFIED
- Coach people after a blocked result. Image Playground's "Unable to use that description." is the example, plus suggested requests. (HIG: Generative AI) VERIFIED
- Privacy:
  - Say when data goes to a server and show what is shared.
  - Say whether data is stored or used for training.
  - Ask before using personal data, and offer an opt-out.
  - Explain benefits briefly and specifically.
  (HIG: Generative AI) VERIFIED
- Feedback is voluntary and shouldn't interrupt; thumbs up and down is the simple form. (HIG: Generative AI) VERIFIED
- Word feedback options by their consequence, such as "Suggest less pop music". Avoid vague words like "dislike". (HIG: Machine learning) VERIFIED
- Attributions:
  - Factual and objective, without claiming to know feelings: "Because you've read nonfiction", not "Because you love nonfiction".
  - Neither too specific nor too vague.
  (HIG: Machine learning) VERIFIED
- Confidence:
  - Turn numbers into ideas people already understand. A raw "97% match" helps less than a reason.
  - If you must show confidence, use categories like "high chance".
  - Avoid statistical jargon unless the result is itself statistical.
  (HIG: Machine learning) VERIFIED
- Offer a non-AI fallback when possible. (HIG: Generative AI) VERIFIED
- Show empathy in proportion to how serious a mistake is, and make corrections easy. (HIG: Machine learning) VERIFIED
- Sources: the HIG says nothing about citing external sources in AI output. Its "attribution" means the reason behind a result. (HIG: Machine learning) VERIFIED (nothing found)

## Privacy and permissions

- Ask only for data you need, as late as possible: when the feature is used, not at launch unless the app can't run without it. (HIG: Privacy) VERIFIED
- Purpose strings:
  - One short, complete sentence that is plain, specific and easy to understand.
  - Sentence case, active voice, ending in a period.
  - Say how and why the data is used.
  (HIG: Privacy) VERIFIED
- Apple's three purpose-string examples:
  - Good: an active sentence saying what is recorded and why ("…to detect snoring sounds.").
  - Bad: a passive, vague justification ("…needed for a better experience.").
  - Bad: a bare command with no reason ("Turn on microphone access.").
  (HIG: Privacy) VERIFIED
- Screens shown before the system alert:
  - Have only one button, titled "Continue" or "Next".
  - Never title it "Allow" or a look-alike.
  - Include no close or cancel option and no other actions, except for legal consent.
  (HIG: Privacy) VERIFIED
- Never mislead before a tracking prompt: no incentives and no fake alerts. (HIG: Privacy) VERIFIED
- Search history: think before showing it, and offer a way to clear it. (HIG: Searching) VERIFIED
- Collect only essential information, and focus on what the feature does, not how. (HIG: Machine learning, calibration) VERIFIED

## Ratings

- Ask only after real engagement, for example after a significant task. Never at first launch or during onboarding. (HIG: Ratings and reviews) VERIFIED
- Ask at a natural pause, never in the middle of a task. (HIG: Ratings and reviews) VERIFIED
- Don't pester; leave at least a week or two between requests. (HIG: Ratings and reviews) VERIFIED
- Prefer the system prompt, which is limited to 3 times a year. (HIG: Ratings and reviews) VERIFIED
- The HIG gives no wording for a custom request. (HIG: Ratings and reviews) VERIFIED (nothing found)

## Undo

- Help people predict what undo will do by naming it: "Undo Typing", "Redo Bold", and on iPhone alert titles such as "Undo Name" or "Redo Address Change" (the system adds the "Undo " prefix). (HIG: Undo and redo) VERIFIED
- Show the result of undo, scrolling to it if needed. Allow many undos. (HIG: Undo and redo) VERIFIED
- Don't warn about actions that can be undone. (HIG: Alerts; Feedback) VERIFIED

## Voice and tone

- Choose a voice based on your audience. Keep a list of common terms and use it so language stays consistent. (HIG: Writing) VERIFIED
- Adjust tone to the situation: serious and direct for problems, light for successes. (HIG: Writing) VERIFIED
- Be clear. Check that every word is needed, use fewer where possible, and read the text aloud. (HIG: Writing) VERIFIED
- Write in plain, simple language for everyone. Avoid jargon and gendered terms, and keep localization in mind. (HIG: Writing; Inclusion) VERIFIED
- Put the most important information first. Split separate ideas across screens. (HIG: Writing) VERIFIED
- Use active voice. (HIG: Writing; Privacy) VERIFIED
- Address people as "you/your", not "the user". Reserve "we/our" for the company, or avoid "we" entirely; Writing says to avoid it altogether. (HIG: Inclusion; Writing) VERIFIED
- Define technical terms or avoid them. Replace idioms with plain language. Be careful with humor. An academic tone can exclude people. (HIG: Inclusion) VERIFIED
- Avoid unnecessary gender references, for example by rewriting to plural nouns. Put the person first when writing about disability. (HIG: Inclusion) VERIFIED
- Reading level: the HIG gives no numeric reading level. (HIG: Writing; Inclusion) VERIFIED (nothing found)
- A brand can use its own voice, including "occasional exclamation marks and emoji" in plain sentences. Branding should always defer to content, and the logo shouldn't repeat everywhere. (HIG: Branding) VERIFIED
- Keep terms consistent with the platform and the device. (HIG: Offering help; Writing) VERIFIED

## Capitalization and punctuation

- General rule: choose a capitalization style per element type that fits the app's style, and use it everywhere, "for example, title case for all alerts or sentence case for all headlines". Title case feels formal; sentence case feels casual. Some components, like button labels, have their own guidelines. (HIG: Writing) VERIFIED
- **Title-style**:
  - buttons, all button titles, and alert buttons (Buttons; Alerts)
  - menu items (Menus)
  - menu titles (The menu bar)
  - tab labels (Tab views)
  - segment labels (Segmented controls)
  - column headings (Lists and tables)
  - panel titles (Panels)
  - notification titles and notification action buttons (Notifications)
  - alert titles that are fragments (Alerts)
  VERIFIED
- **Sentence-style**:
  - alert titles that are full sentences, and alert messages (Alerts)
  - notification bodies and hidden-preview text (Notifications)
  - tooltips (Offering help)
  - purpose strings (Privacy)
  - widget descriptions (Widgets)
  VERIFIED
- **Ending punctuation**:
  - None on button titles, fragment alert titles, notification titles or column headings.
  - A period on sentence alert titles, alert messages, notification bodies and purpose strings.
  - Tooltips leave the period off even on full sentences, unless the app's style says otherwise.
  (HIG: as listed) VERIFIED
- **Ellipsis**: the "…" character on a menu item or macOS push button that needs more input or opens another view. It also appears in progress labels such as "Checking out…". (HIG: Menus; Buttons) VERIFIED
- Refer to a button by its exact title, without quotes. (HIG: Alerts) VERIFIED
- Description text that starts with a verb, with no "This widget shows…" opener. (HIG: Widgets) VERIFIED

## Anything else

- Sharing permission summaries are short phrases like "Only invited people can edit". (HIG: Collaboration and sharing) VERIFIED
- Charts get a headline or summary that states the main point, plus titles and subtitles that say what the chart is for. (HIG: Charting data; Charts) VERIFIED
- Right-to-left: never reverse the digits within a number. (HIG: Right to left) VERIFIED
- Save work automatically; avoid making people press Save. (HIG: File management) VERIFIED
- Close a popover without losing work. Discard work only on an explicit Cancel. (HIG: Popovers) VERIFIED
- Choose how to deliver a message by its urgency and importance: notification, alert, action sheet or inline. (HIG: Writing) VERIFIED

---

## Checklist for an interface string (yes is good)

1. Does it put the most important information first?
2. Does every word earn its place, with fewer words where possible?
3. Is it plain language, free of jargon, idioms and undefined terms?
4. Does it avoid "we", and use "you/your" only where needed and consistently?
5. Is the tone right for the moment: direct for problems, light only for successes, without "oops"?
6. If it is a button or link, does it start with a verb (or is it a standard term like Cancel, Done or OK in a purely informational alert)?
7. If it is a link, does it describe the destination instead of saying "Click here"?
8. Does its capitalization match the style chosen for that element type, used the same way everywhere?
9. Does ending punctuation follow the rule: none on titles and labels, periods on full-sentence messages?
10. If it opens a view that asks for more input, does it end with "…"?
11. If it confirms an action, is the confirm button a specific verb (Delete, Erase), with "Cancel" exactly for the way out?
12. If it is a confirmation, is the action uncommon, destructive and impossible to undo? Otherwise, drop the confirmation.
13. Does an alert title say what happened, never just "Error" or a code, in two lines or fewer?
14. Does the alert message add something the title doesn't, without explaining the buttons?
15. Does an error appear next to its cause, without blame, saying how to fix it rather than which rule was broken?
16. Does an empty state say what to do next, with a button or link, and hold nothing crucial?
17. Does a loading line say specifically what is happening, rather than "Loading…" or "Processing…"?
18. Does a setting's description say what happens when it is on?
19. Does it send people to a setting with a direct link instead of directions?
20. Is a tooltip 60–75 characters at most, starting with a verb and not repeating the control's name?
21. Does a tip fit in one or two action-oriented sentences with nothing promotional?
22. Does an accessibility label name the thing without the control type, and a hint state the result without the gesture?
23. Does chart or data text use real values and unambiguous dates and units, with no subjective adverbs?
24. Does AI text say it is AI, state that it may be wrong, and offer a way to retry, edit or revert?
25. Is an AI reason stated factually, without claiming to know feelings, and without raw percentages?
26. Does a permission explanation fit in one active sentence that says what is used and why, ending in a period?
27. Does a screen shown before a permission prompt have a single "Continue" or "Next", with no "Allow" and no way out?
28. Does an Undo label or line name what will be undone?
29. Is a rating request shown only after real engagement, at a natural pause, and rarely?
30. Is the same term used for the same thing everywhere, matching the terms list, with correct device verbs (click or tap)?
