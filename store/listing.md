# Easel on the Chrome Web Store: what to upload and what to type

Everything the developer dashboard asks for, in its order. The texts themselves are in
`listing.json` (the packaging script puts the name and summary into the manifest, so they
cannot drift apart). Nothing here has been submitted; that step is yours.

## Before you start

The dashboard has to be filled in by hand: Chrome does not let any extension, an
assistant's included, read or click on Web Store pages. Everything below is ready to paste.

1. `node store/package.js` writes `store/build/easel-<version>.zip` and
   `store/build/privacy-policy.html`. It refuses if anything in the package would get the
   upload rejected.
2. The privacy policy is published at
   <https://torty9.github.io/canvas-monitor/privacy.html> (since 2026-12-01). It has the
   same words as the page that ships inside the extension: the script writes it to
   `store/build/privacy-policy.html` from that page, without the header and the links
   into the extension, so that it stands alone. It lives on the repository's `gh-pages`
   branch, which holds that page and a one-line front page and nothing else; GitHub Pages
   serves that branch. If the policy changes, see "When the privacy policy changes" at
   the end.
3. Search the store for "Easel" once more. If the name is taken in a way that would
   confuse, change `name` in `listing.json` and run the script again. Seen on 2026-12-13:
   another extension, "Easel - your Canvas dashboard in every new tab" (1.0.0, updated
   2026-09-23), comes up beside this one for "easel". Nothing was changed for it; give
   people the direct link (below, under "Found in search") rather than "search for Easel".

## Decisions that are yours

- **The name.** Since 2026-12-13: "Easel: To-do list and grades dashboard for Canvas", as in
  `listing.json` (from 2026-12-01 until then, "Easel: Coursework Dashboard for Canvas"; why
  it changed is under "Found in search"). Naming what an extension works with is common in
  the store, but "Canvas" is Instructure's trademark; if that is ever objected to, "Easel:
  To-do list and grades dashboard" is the fallback, and the summary and description still
  say what it works with.
- **The version.** The first upload was `1.0.0`, and the store only takes a later upload
  with a higher number: `1.0.1` is the second (the welcome and tour, Mark done on each row,
  and a fix for a calculated grade lost on a fresh install), and `1.0.2` the third (ChatGPT
  next to Claude for the optional AI, what a score would do to a grade, the reworked pages,
  and the final logo). `1.0.3`, built on 2026-12-03, was never uploaded: each class's modules
  are read (their pages and the text of their files, and every announcement of the term),
  searched for "Found elsewhere in Canvas" and answered from by Ask Easel. `1.1.0` (decided on
  2026-12-07, built from main after `387a32d`) is the fourth upload: everything above, plus the
  new look (glass over a quiet colour field), every word in one voice with the tagline "Put
  your Canvas where you can see it.", the line under the greeting that knows the day, and
  the Claude helper in the same words (helper build `d8c2930c73df`, published on gh-pages).
  The fifth changes how Easel is found and nothing about what it reads: the name, summary
  and description in the words students type into the store's search, "Rate Easel" at the
  foot of each tab, on the Nothing due card and in Settings, and "Copy link" in Settings
  (2026-12-13). It is `1.1.1`.
  The sixth is `1.2.0` (2026-12-19): every word brought to one written standard
  (`docs/voice/APPLE.md`), a line wherever AI wrote something saying that it may contain
  mistakes, and four changes to what Easel does, each making a sentence of the policy true
  to the letter. A read of Canvas stops when the last page of Easel is closed. "Test AI"
  works only while AI is on. Turning AI off stops an Ask Easel answer that is being written.
  "Erase everything" removes the Ask Easel conversation first, so closing the tab early
  leaves none of it. The privacy policy was rewritten with it (see "When the privacy policy
  changes"). The helper download did not change: it is still build `d8c2930c73df`.
  Before it was uploaded, on 2026-12-20, six reviews went through it (wording, the listing,
  accessibility, the code, the privacy claims, the look). With them: three bugs that broke a
  promise of the policy (a ChatGPT answer went on after a switch to Claude; an erase did not stop
  reads under way; an open tab could write the erased conversation back), a list of each class's
  finished work with its score, the policy said in full about what Ask Easel sends and about ages
  and schools, keyboard and screen-reader fixes, one meaning per colour, and captioned pictures.
  Change it in `extension-only/manifest.json` and `package.json` before each new upload.
- **Contact.** The privacy policy names the repository's issue page. The dashboard also
  requires a support email on your account, which is shown publicly on the listing. Use
  one you are content to publish.
- **Visibility.** Decided: "Unlisted" first, so the reviewed build can be installed from
  the store and tried before it is switched to "Public" (which needs no new upload).
- **Trader declaration.** The dashboard asks whether you are a trader under EU law. If
  Easel is a free personal project, the usual answer is "non-trader"; that is your
  statement to make, not something this file can decide.

## Store listing tab

| Field | What to enter |
|---|---|
| Title | From the manifest: `name` in `listing.json` |
| Summary | From the manifest: `summary` in `listing.json` (128 characters; 132 allowed) |
| Description | `description` in `listing.json`; the packaging script also writes it as plain text to `store/build/description.txt`, ready to paste |
| Category | Education |
| Language | English |
| Store icon | `store/store-icon-128.png`: the same logo with the 16-pixel transparent margin the store's image guidelines ask for (a 96-pixel tile). The extension's own icons are edge to edge so they do not look shrunk in the toolbar; this one is only for the listing. Made with `scripts/make-icons.js` (`png(128, raster(128, { pad: 16 }))`) |
| Screenshots | `store/screenshots/1-to-do.png`, `2-assignment.png`, `3-ask-easel.png`, `4-classes.png`, `5-updates.png`, in that order, 1280×800, each under a caption band (a headline and one line, written in `store/screenshots.js`), taken from the extension itself running against made-up classes: no real names or grades, no Canvas logo. Pictures 2, 3 and 4 show the optional AI features turned on (an assignment's summary, Ask Easel, the calculated grade; caption 3 says "With AI on"); the sentences AI wrote in them were written for the pictures. Picture 5 is taken with AI off, and 1 shows nothing written by AI (only the Ask Easel button), so if you would rather show only what works without AI, use 1 and 5. Retaken on 2026-12-20 for `1.2.0` after its review (captions, a new order, the class colours; before that on 2026-12-19 and on 2026-12-07 for `1.1.0`, the new look). Upload all five again: the old files 2 to 5 had other names and other pictures. From that day on they always show the same made-up week, Tuesday, December 1, 2026, whenever they are taken, so the dates the classes name in words fit the due dates beside them with `node store/screenshots.js`, which makes all six again; see the top of that file for what it needs |
| Small promo tile | `store/screenshots/promo-440x280.png` (optional), made by the same script from `extension-only/icons/easel.svg` and two lines of its own (See what's due. / See where you stand.), white on a full colour field taken from the dashboard's own (the store asks for little white or light grey, and for words that read at half size). Upload it again |
| Homepage URL | The repository, or leave empty |
| Support URL | The repository's issue page, or leave empty |

## Found in search

Looked at on 2026-12-13, with 7 users and 2 ratings: Easel was first for "coursework
dashboard", 19th for "canvas dashboard", 74th for "canvas grades", 77th for "canvas due
dates", and not among the 150 or so the store returns for "canvas", "canvas to do list",
"canvas student" or "canvas grade calculator". Two causes, and what was done about each:

- **The words.** For the smaller searches the store puts the extensions whose name and
  summary hold the words first, even with a handful of users. So the name and summary now
  carry what a student types (to-do list, grades, dashboard, assignments, due dates,
  students), and the description says once each, where it is true: homework, missing,
  deadline, what-if grade calculator, Chrome extension, Canvas LMS. A test keeps each at
  five or fewer, the store's own line for keyword spam, and keeps out what Easel is not (a
  planner, a tracker, a reminder, a GPA).
- **Ratings and users.** Google's pages say the order also follows the number and average
  of ratings and installs against uninstalls. Easel now asks, as a link and nowhere as a
  pop-up: "Rate Easel" at the foot of each tab, on the Nothing due card and in Settings,
  and "Copy link" in Settings for a classmate.

The link to give out, which holds whatever the listing is called:
<https://chromewebstore.google.com/detail/ifibpaanljflbcnfpdohkpmcmoaofpek>

The name and the summary are in the package, so they change with each upload (the summary
changed again in `1.2.0`: 128 characters, with the serial comma). The description does
not: paste `store/build/description.txt` into the Store listing tab again, and upload the
six pictures in `store/screenshots/` again when they were retaken. The Featured badge is not worth a request: Google closed nominations on 2026-08-20.

## Privacy tab

**Single purpose**

> Brings a student's own Canvas coursework into one place: what is due, what their teachers posted, and how their grade is built, with optional AI answers about it that the student turns on.

**Permission justifications**

| Permission | Justification |
|---|---|
| `storage` | Keeps what was read from the student's Canvas, the student's own marks and added items, and, if the student turns on the optional AI, their ChatGPT sign-in and what AI wrote for them, in the browser on their device. |
| Host permission `https://*.instructure.com/*` | Reads the signed-in student's own courses, assignments, grades, announcements, syllabus, and the modules, pages and files of those courses from their school's Canvas, with GET requests only. A wildcard is needed because every school has its own subdomain. |
| Host permission `https://*.inscloudgate.net/*` | Canvas serves file downloads (a syllabus PDF, an assignment's template, lecture slides in a module) from this domain. |
| Optional host permission `https://*/*` | Some schools run Canvas on their own domain, for example canvas.school.edu. The student types that address once and the extension asks for access to that one site. A student who chooses to run the optional AI features on their own ChatGPT plan presses "Continue with ChatGPT", and the extension asks for access to OpenAI's sign-in and API (auth.openai.com and api.openai.com), where it sends, under the student's own account, what each AI feature works with: course text to summarize, the syllabus to calculate a grade, and for a question the question and the student's grades. It never requests access to all sites. |
| Optional host permission `http://127.0.0.1/*` | Asked for together with the two OpenAI sites, and only when the student presses "Continue with ChatGPT". OpenAI's sign-in for open-source apps finishes by sending the browser to an address on the student's own computer, and accepts no other kind. The extension needs this permission to see that the sign-in tab has arrived there and read the answer from its address. The sign-in tab itself loads that address at the end of the sign-in; the extension fetches nothing from it, and nothing listens there. |
| Optional permission `nativeMessaging` | Not asked for at install. Chrome asks for it when a student presses "Set up Claude" under AI in Settings, or presses "Allow" where Easel says that Chrome no longer lets it reach Claude (under AI in Settings and in Ask Easel); never by itself. It lets a student who uses Claude Code have it write summaries and answer questions on their own computer, through a small helper program the student installs themselves with one setup command shown there. The extension only ever talks to that one helper (`com.easel.ai`), which accepts this extension alone. Without the helper the permission does nothing, and the extension works fully without either. The extension gives the permission back when the student switches to ChatGPT or erases everything. |

The dashboard has one box for all host permissions (1,000 characters). Paste this (976):

```
https://*.instructure.com/*: reads the signed-in student's own courses, assignments, grades, announcements, syllabus, modules, pages and files from their school's Canvas, with GET requests only. A wildcard is needed because every school has its own subdomain.
https://*.inscloudgate.net/*: Canvas serves file downloads (a syllabus PDF, lecture slides in a module) from this domain.
Optional https://*/*: some schools run Canvas on their own domain; the student types it once and the extension asks for that one site. A student who turns on the optional AI with their own ChatGPT plan is asked for auth.openai.com and api.openai.com, to sign in and send course text, questions and grades to OpenAI under their own account. It never requests all sites.
Optional http://127.0.0.1/*: asked for with the OpenAI sites only. OpenAI's sign-in ends with the tab loading an address on the student's computer; the extension reads the answer from that address and fetches nothing from it.
```

**Are you using remote code?** No. Every script is in the package, including pdf.js
(Mozilla's published build, unmodified, under `vendor/pdfjs/` with its license).

**Data usage: what the extension collects**

Tick **Website content** (the student's course pages, assignments and grades, and the
text of the documents in their courses' modules, are read and kept on their device). Tick **Personal communications** (the student's Ask Easel messages are kept on their device and, with AI on, sent to the AI service they chose). Tick **Personally identifiable information** and
**Authentication information** as well: a student who connects ChatGPT has their name
and email address, and the sign-in token OpenAI issues, kept in the browser on their
device (the email is shown under AI in Settings; the token is what keeps them signed
in). Nothing else applies: no health, financial, location, web history or activity data. Web history stays unticked: the addresses of open instructure.com tabs are looked at only to offer the student's Canvas by name on the first page, and none is kept.

Then the three certifications, all true:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

On transfer to third parties, if the form or a reviewer asks: none to the makers of Easel
or to anyone the student did not choose. With the optional AI feature turned on by the
student, course text, the student's questions and their grades go to the AI service of the student's choice, under the student's
own account: with Claude, the extension hands it to Claude Code, a program on the
student's own computer, which sends it to Anthropic; with ChatGPT, the extension sends it
to OpenAI's API itself, using the sign-in the student gave on OpenAI's own page (OpenAI's
"Sign in with ChatGPT" for open-source apps). That is a transfer at the user's request
and for the item's single purpose. The description and the privacy policy both say so.

**Privacy policy URL**: `https://torty9.github.io/canvas-monitor/privacy.html`

## Distribution tab

Free. All regions, unless you want to limit it. Visibility as decided above.

## Notes for the reviewer (the "test instructions" box)

Instructure ended Canvas "Free for Teacher" in 2026, so the reviewer can no longer make a Canvas account of their own: give them a test student on a Canvas you control, with made-up classes, and fill in the three <> before pasting (keep it under 500).

The box (Test instructions, "Additional instructions") takes 500 characters. Paste this (475):

> Easel needs a Canvas login. Test student, made-up classes: <Canvas link>, user <name>, password <password>. Open Easel from the toolbar and paste that link; if Chrome asks about that site, choose Allow. On its first page Easel checks up to three open instructure.com tabs for Canvas. It only sends GET requests, to Canvas and *.inscloudgate.net (files). AI is optional and off: ChatGPT uses OpenAI's sign-in; Claude uses a helper the user installs (optional nativeMessaging).

The longer version below explains the same in full, for a reviewer who asks.

> Easel needs a Canvas login to show data. Its dashboard opens once by itself right after
> installing, and from the toolbar icon after that. Without a Canvas login, the first page
> is what appears: it asks for the link to a Canvas site and reads no class data until one
> is given. It does check, without a click, up to three open instructure.com tabs to see whether they are Canvas, so it can offer one by name. The test student given above, on a Canvas with made-up classes, is enough to see it
> work: open the extension and paste that Canvas link.
> The extension only issues GET requests to that Canvas site and to
> *.inscloudgate.net, where Canvas serves files. The optional AI features are off by
> default and are not needed to review the extension. They run on the user's own account:
> with ChatGPT, after a sign-in on OpenAI's own page and with nothing installed; with
> Claude, through a separate helper program that the user installs on their own computer
> (the reason for the nativeMessaging permission, which is optional: Chrome asks for it
> when the user presses "Set up Claude", or "Allow" if Chrome has to ask again; never at
> install).

## After approval

- Install it from the store in a Chrome profile without the unpacked folder, and go
  through the first page once with your own Canvas.
- The store's id differs from the unpacked folder's. The helper for Claude answers only
  the ids it was set up for, so set it up again with the store's id: in the installed
  copy, open Settings, press "Set up Claude" and run the setup command it shows (the
  command carries that copy's id), or run
  `node scripts/install-ai-helper.js --id <the store's id>` in this folder.
- If you want an unpacked development copy with the same id as the published one, the
  developer dashboard shows the public key to put into a development-only manifest.

## When the privacy policy changes

Change `extension-only/pages/privacy.html` (and the date in it), build a new package with
`node store/package.js`, and put `store/build/privacy-policy.html` on the `gh-pages` branch
as `privacy.html`. That file, not the page from the folder: the page in the folder loads
Easel's stylesheet and header, which the published one has no way to load. From a
checkout of that branch (`git worktree add ../easel-pages gh-pages` makes one without
disturbing this one): copy the file over `privacy.html`, commit, and push `gh-pages`. The
page updates a minute or so later. The address stays the same, so the listing needs no
change.

Last published on 2026-12-02, from the package for `1.0.2`: the policy that covers ChatGPT
next to Claude. The setup command's script and the helper it downloads (built by
`node helper/build.js`) were published to the same branch in the same commit.

Published again on 2026-12-03, from the package for `1.0.3`: the policy now names the
modules, pages and files that are read, says that reading them goes on while the dashboard
is open, and says that their text is part of what a question to the AI hands over. Only
`privacy.html` changed on the branch; the helper did not change and needed no new build.

Later on 2026-12-03 the helper was published again by itself, built from main at `f0186b9`:
the download now holds only the four files the helper runs (`host/ai-host.js` and three
files of `lib/`). `connect.sh` is the same but for the download's checksum, and the policy
did not change. A helper installed before keeps working; running the setup command again
replaces it.

Published a third time that day, after the audit's fixes, built from main at `2847787`
(`gh-pages` is at `68b41f2`): the policy with the Limited Use statement and the corrected
sentences on when Canvas is read, what is kept, what a summary sends and what erasing does
for Claude users; helper version 3 (its files private to the account, a forget command);
and the first folder that never changes, `h/84137b330a14/`, which the setup command of
every Easel from this commit on names. What GitHub Pages serves was compared with the
build: the folder's `connect.sh` has the checksum `extension-only/lib/helper-setup.js`
carries, and the policy is the built page byte for byte. Not uploaded to the store: the
Easel that names the folder is `1.0.3` as built from this commit, and no upload was made.

Published on 2026-12-07, built from main at `387a32d` (`gh-pages` is at `1ce9474`): helper
build `d8c2930c73df`, the helper in Easel's new words, with Ask Easel's instructions matching
the ChatGPT side. The policy did not change. What GitHub Pages serves was compared with a
fresh build: the folder's `connect.sh` has the checksum `extension-only/lib/helper-setup.js`
carries, and both archives and the top `connect.sh` are the built files byte for byte. The
folder `h/84137b330a14/` is unchanged. The Easel that names the new folder is `1.1.0`.

## When the helper changes

The helper for Claude and its setup script are not in the store package: a student's
computer downloads them from the `gh-pages` branch when the student runs the setup command.
The store checks what it hands out; GitHub Pages checks nothing. So the command Easel shows
(every version that has `extension-only/lib/helper-setup.js`) downloads the script to a file, compares its SHA-256 with
the one that version of Easel carries, and runs it only if they are the same; the script
then checks the helper it downloads in the same way. Whoever could change the branch can
no longer change what a student runs.

For that, each build of the helper is published in a folder of its own that never changes.
`node helper/build.js` writes into `store/build/pages/`:

- `connect.sh` and `easel-helper.tar.gz`, at the top. These two are replaced on every
  publish. The versions of Easel from before the checked command fetch this `connect.sh`
  and pipe it into bash as it comes, so the address has to keep working for as long as
  those versions are in use.
- `h/<build>/connect.sh` and `h/<build>/easel-helper.tar.gz`, where `<build>` is the
  first 12 characters of the SHA-256 of the `connect.sh` at the top. That script has the
  helper archive's checksum written into it, so a change to the script or to the helper
  gives a folder of another name. The folder's `connect.sh` downloads the archive from
  its own folder. The build gives the same bytes every time from the same source, so the
  folder's name and the script's checksum follow from the source alone.

**Never delete or change anything under `h/` on the branch.** Every Easel that was ever
published names one of these folders and the checksum of its script. If a folder is gone,
or its script differs by one byte, the setup command of every copy of that Easel stops with
"the setup script that was downloaded is not the one Easel expects", and those students
cannot set up Claude until they have a newer Easel. A new build adds a folder; it never
replaces one, because any change gives the folder another name. The build also refuses,
before it writes anything, to write into a folder under `h/` that is there already with
other bytes. The folders are a few kilobytes each.

When `host/`, `lib/` or `helper/connect.sh` has changed:

1. Run `npm test`. `test/fix-setup-command.test.js` fails and prints the two values to
   put into `extension-only/lib/helper-setup.js`: `HELPER_BUILD` (the folder's name) and
   `HELPER_SCRIPT_SHA256` (the checksum of that folder's `connect.sh`). Both are new
   every time, whichever of the files changed. Put them in, and the tests pass again.
   `node helper/build.js` prints the same two values.
2. Run `node helper/build.js`. On the `gh-pages` branch, put the two files from the top
   of `store/build/pages/` over the old ones, and add the one new folder
   `h/<HELPER_BUILD>/` next to the folders that are there. Do not copy `h/` as a whole
   over the branch's `h/`, and touch none of the folders already there: `git status` on
   the branch should show two changed files at the top and one new folder. Commit and push.
3. Check what is served: `curl -fsSL https://torty9.github.io/canvas-monitor/h/<build>/connect.sh | shasum -a 256`
   prints `HELPER_SCRIPT_SHA256`.
4. Only then upload the Easel that carries the new values. Uploaded first, its setup
   command would name a folder that is not there yet.

A change to the extension alone needs none of this: the two values stay as they are.

## What has and has not been checked

Checked in Chromium 153 with the folder loaded as it is: the store-shaped manifest (its
content security policy, the minimum version, and the install-time permissions as they
were then, `storage` and `nativeMessaging`), every page, a full run against a stand-in
Canvas, and the package built by this script loaded as an unpacked folder. Since then
`nativeMessaging` has become optional: the manifest now has `storage` as the install-time
permission and `nativeMessaging` as the one asked for later (see the end of this section).

Not checked, and worth one try in your own Chrome before you submit: Chrome's own
permission prompts cannot be clicked in an automated run. That is the prompt for a
school's own domain (on the first page, and behind "Change" under Canvas in Settings),
the prompt behind "Continue with ChatGPT", and the prompt behind "Set up Claude". Also
not checked: a real Canvas login, Windows and Linux, a real run of Claude Code, the setup command run from the published address,
and a real sign-in with ChatGPT (it needs a ChatGPT account to press the button with).

Changed on 2026-12-02, after that run: Settings (one page for Canvas, AI, Your data and
Help), the privacy and syllabus pages' header, "Set up Claude", the dashboard opening once
after install, and "Erase everything" also clearing what the dashboard page keeps. These
were looked at in Chrome for Testing 153, headless, with the folder loaded as it is and a
fresh profile: the dashboard opened by itself on install; Settings, Privacy and the
syllabus page drew in light and dark with no error in the console; "Set up Claude" showed
the two steps and "Waiting for Terminal…" with AI still off; "Not now" took it back;
erase left nothing in either storage; the two old pages led on to Settings. Not part of
that look: a Canvas to connect to (so "Change" was only tried as far as its refusal of an
email address), the helper and Claude Code, ChatGPT, the export's download, and the
dashboard's own links to Settings, which are another change. The screenshots in
`store/screenshots/` were retaken after these changes, on the evening of 2026-12-02.

Changed on 2026-12-03, for `1.0.3`: each class's modules, pages and files are read. Looked
at the same way (Chrome for Testing 153, headless, a copy of the folder, a fresh profile, a
stand-in Canvas with two modules, a page, a text file, a PDF, a recording and an
announcement from 40 days ago): after connecting, the modules of all four classes were read
with GET requests only; the text file and the PDF were downloaded and their text kept, the
recording was not downloaded; the assignment sheet showed the old announcement and the page
under "Found elsewhere in Canvas"; the export for Ask Easel held the outline and both
texts; a second Refresh read no module again; no error in the console. Not part of that
look: a real Canvas, a class with hundreds of files (how long the first read takes there,
and how much it downloads), `.docx` and `.pptx` files in a module (their readers are the
ones the syllabus log uses), and a real answer from either AI about a file's contents.

Changed later on 2026-12-03: `nativeMessaging` is an optional permission, asked for when
the student presses "Set up Claude", and the setup command checks the script it downloads
(see "When the helper changes"). Looked at in Chrome for Testing 153, headless, with a
small extension made for the question (not Easel, and with no helper installed):

- Without the permission, the two calls that reach a helper (`chrome.runtime.sendNativeMessage`
  and `connectNative`) do not exist, neither in the background script nor on a page.
- An extension that had the permission at install, loaded again in the same profile with
  the permission moved to `optional_permissions`, still has it: `chrome.permissions.contains`
  says yes and the calls work. So a student who updates from an Easel where Claude worked
  should notice nothing. That was an unpacked folder loaded again, not an update from the
  store, which could not be tried here. If Chrome does not carry the permission over,
  Easel says so under AI in Settings and in Ask Easel, each with an "Allow" button.
- After `chrome.permissions.remove`, the calls are refused. Asking again brought Chrome's
  prompt there, where the permission had come with the install; Chrome's documentation
  says that one the student gave at the prompt is given again without asking, which is
  the case for a student who goes from Claude to ChatGPT and back.

Not checked, because the prompt cannot be clicked in an automated run: whether a
background script that is already running gets the two calls at the moment the student
says yes. Other extensions restart themselves at that point, which suggests it does not.
Easel copes with both: if the calls are not there after the yes, AI in Settings says that
Easel has to start again once and offers "Restart Easel". That press leaves a note and
restarts the extension, which closes its pages; the background script opens Settings
again the next time it starts, if that is within five minutes. Whether Chrome starts it
right after the restart, or only at the next click on the toolbar icon, could not be
tried either (in the automated browser an unpacked copy does not come back from a restart
at all), so the page says what to do if Settings does not come back by itself. The
restart is offered once: if the calls are still missing afterwards, the page says to quit
Chrome completely and open it again. Worth one try in your own Chrome before
you submit, with a fresh profile: press "Set up Claude", choose Allow, and see whether
the steps for Terminal appear at once or the sentence about starting again does; if it
does, press "Restart Easel" and see whether Settings comes back.

The setup command itself was run for real in made-up home folders, in bash and in zsh,
against a stand-in for the web pages (`test/extension-only-connect.test.js`): with the
right script it sets everything up, and with one byte of the script changed it stops
before anything is run. Not checked: the command against the published address, which
needs the new build to be published first.

Changed on 2026-12-19, for `1.2.0`: the policy in the words of
`docs/voice/APPLE.md`, with every sentence checked against the code that day
(`docs/voice/apple/PRIVACY-POLICY-PROPOSAL.md` is where it started). It now says what the
old one left out or overstated: which files are read and how large, that a read stops when
Easel is closed, what a question hands over, when each thing is handed over, what stays
after signing out of ChatGPT, what the setup command for Claude downloads, and where
erasing has limits. The package for `1.2.0` carries it, and `store/build/privacy-policy.html`
is the copy to publish as `privacy.html`. Only `privacy.html` changes on the branch: the
helper did not change.

Changed again on 2026-12-20, after the review of `1.2.0` (dated December 20, 2026): what Ask
Easel sends with every question (an overview with each class's grade), who Easel is for and
the minimum ages of the AI accounts, Easel and your school, how the data is protected, how
long things are kept, and what erasing cannot reach. **Published on 2026-12-21** at the owner's
word, from main at `c83d8b0` (`gh-pages` at `9280813`, only `privacy.html` changed), checked
live at the address above. It went up before `1.2.0` was uploaded: the store's reviewer reads
the address in the listing, and it should already say what `1.2.0` does. Until `1.2.0` is
approved, the page inside the store's `1.1.0` is the older text.
