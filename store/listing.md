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
   confuse, change `name` in `listing.json` and run the script again.

## Decisions that are yours

- **The name.** Decided on 2026-12-01: "Easel: Coursework Dashboard for Canvas", as in
  `listing.json`. Naming what an extension works with is common in the store, but
  "Canvas" is Instructure's trademark; if that is ever objected to, "Easel: Coursework
  Dashboard" is the fallback, and the summary and description still say what it works with.
- **The version.** The first upload was `1.0.0`, and the store only takes a later upload
  with a higher number: `1.0.1` is the second (the welcome and tour, Mark done on each row,
  and a fix for a calculated grade lost on a fresh install), and `1.0.2` the third (ChatGPT
  next to Claude for the optional AI, what a score would do to a grade, the reworked pages,
  and the final logo). `1.0.3`, built on 2026-12-03 and not uploaded yet, is the fourth: each
  class's modules are read (their pages and the text of their files, and every announcement
  of the term), searched for "Found elsewhere in Canvas" and answered from by Ask Easel.
  Change it in `extension-only/manifest.json` before each new upload.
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
| Summary | From the manifest: `summary` in `listing.json` (129 characters; 132 allowed) |
| Description | `description` in `listing.json`; the packaging script also writes it as plain text to `store/build/description.txt`, ready to paste |
| Category | Education |
| Language | English |
| Store icon | `store/store-icon-128.png`: the same logo with the 16-pixel transparent margin the store's image guidelines ask for (a 96-pixel tile). The extension's own icons are edge to edge so they do not look shrunk in the toolbar; this one is only for the listing. Made with `scripts/make-icons.js` (`png(128, raster(128, { pad: 16 }))`) |
| Screenshots | `store/screenshots/1-to-do.png` to `5-ask-easel.png`, 1280×800, taken from the extension itself running against made-up classes: no real names or grades, no Canvas logo. Pictures 2, 4 and 5 show the optional AI features turned on (the calculated grade, an assignment's summary, Ask Easel); the sentences in them were written for the pictures. Picture 3 is taken with AI off, and 1 shows nothing written by AI (only the Ask Easel button), so if you would rather show only what works without AI, use 1 and 3. Retaken on 2026-12-02 for `1.0.2` (the reworked pages and the final logo) with `node store/screenshots.js`, which makes all six again; see the top of that file for what it needs |
| Small promo tile | `store/screenshots/promo-440x280.png` (optional), made by the same script from `extension-only/icons/easel.svg` and the slogan |
| Homepage URL | The repository, or leave empty |
| Support URL | The repository's issue page, or leave empty |

## Privacy tab

**Single purpose**

> Shows a student what is due in their Canvas courses and how their grade is built.

**Permission justifications**

| Permission | Justification |
|---|---|
| `storage` | Keeps what was read from the student's Canvas, and the student's own marks and added items, in the browser on their device. |
| Host permission `https://*.instructure.com/*` | Reads the signed-in student's own courses, assignments, grades, announcements, syllabus, and the modules, pages and files of those courses from their school's Canvas, with GET requests only. A wildcard is needed because every school has its own subdomain. |
| Host permission `https://*.inscloudgate.net/*` | Canvas serves file downloads (a syllabus PDF, an assignment's template, lecture slides in a module) from this domain. |
| Optional host permission `https://*/*` | Some schools run Canvas on their own domain, for example canvas.school.edu. The student types that address once and the extension asks for access to that one site. A student who chooses to run the optional AI features on their own ChatGPT plan presses "Continue with ChatGPT", and the extension asks for access to OpenAI's sign-in and API (auth.openai.com and api.openai.com), where it sends the course text to be summarized under the student's own account. It never requests access to all sites. |
| Optional host permission `http://127.0.0.1/*` | Asked for together with the two OpenAI sites, and only when the student presses "Continue with ChatGPT". OpenAI's sign-in for open-source apps finishes by sending the browser to an address on the student's own computer, and accepts no other kind. The extension needs this permission to see that the sign-in tab has arrived there and read the answer from its address. The sign-in tab itself loads that address at the end of the sign-in; the extension fetches nothing from it, and nothing listens there. |
| `nativeMessaging` | Lets a student who uses Claude Code have it write summaries and answer questions on their own computer, through a small helper program the student installs themselves with one setup command shown under AI in Settings. The extension only ever talks to that one helper (`com.easel.ai`), which accepts this extension alone. Without the helper the permission does nothing, and the extension works fully without it. It is a required permission, not an optional one, so that connecting takes the student one step: asked for later, Chrome needs a second prompt and a restart of the extension before it takes effect. |

The dashboard has one box for all host permissions (1,000 characters). Paste this (979):

```
https://*.instructure.com/*: reads the signed-in student's own courses, assignments, grades, announcements, syllabus, modules, pages and files from their school's Canvas, with GET requests only. A wildcard is needed because every school has its own subdomain.
https://*.inscloudgate.net/*: Canvas serves file downloads (a syllabus PDF, lecture slides in a module) from this domain.
Optional https://*/*: some schools run Canvas on their own domain (e.g. canvas.school.edu); the student types it once and the extension asks for that one site. A student who turns on the optional AI with their own ChatGPT plan is asked for auth.openai.com and api.openai.com, to sign in and send course text to OpenAI under their own account. It never requests all sites.
Optional http://127.0.0.1/*: asked for with the OpenAI sites only. OpenAI's sign-in ends with the tab loading an address on the student's computer; the extension reads the answer from that address and fetches nothing from it.
```

**Are you using remote code?** No. Every script is in the package, including pdf.js
(Mozilla's published build, unmodified, under `vendor/pdfjs/` with its license).

**Data usage: what the extension collects**

Tick **Website content** (the student's course pages, assignments and grades, and the
text of the documents in their courses' modules, are read and kept on their device). Tick **Personally identifiable information** and
**Authentication information** as well: a student who connects ChatGPT has their name
and email address, and the sign-in token OpenAI issues, kept in the browser on their
device (the email is shown under AI in Settings; the token is what keeps them signed
in). Nothing else applies: no health, financial, location, web history or activity data,
and no personal communications.

Then the three certifications, all true:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

On transfer to third parties, if the form or a reviewer asks: none to the makers of Easel
or to anyone the student did not choose. With the optional AI feature turned on by the
student, course text goes to the AI service of the student's choice, under the student's
own account: with Claude, the extension hands it to Claude Code, a program on the
student's own computer, which sends it to Anthropic; with ChatGPT, the extension sends it
to OpenAI's API itself, using the sign-in the student gave on OpenAI's own page (OpenAI's
"Sign in with ChatGPT" for open-source apps). That is a transfer at the user's request
and for the item's single purpose. The description and the privacy policy both say so.

**Privacy policy URL**: `https://torty9.github.io/canvas-monitor/privacy.html`

## Distribution tab

Free. All regions, unless you want to limit it. Visibility as decided above.

## Notes for the reviewer (the "test instructions" box)

The box (Test instructions, "Additional instructions") takes 500 characters. Paste this (498):

> Easel needs a Canvas login. A free account at canvas.instructure.com ("Free for Teacher") works: create a course, enrol a student account, open Easel from the toolbar and enter https://canvas.instructure.com. On its first page Easel checks, without a click, up to three open instructure.com tabs for Canvas. It only sends GET requests, to Canvas and *.inscloudgate.net (files). AI is optional, off by default: ChatGPT uses OpenAI's sign-in; Claude uses a helper the user installs (nativeMessaging).

The longer version below explains the same in full, for a reviewer who asks.

> Easel needs a Canvas login to show data. Its dashboard opens once by itself right after
> installing, and from the toolbar icon after that. Without a Canvas login, the first page
> is what appears: it asks for the link to a Canvas site and reads no class data until one
> is given. It does check, without a click, up to three open instructure.com tabs to see whether they are Canvas, so it can offer one by name. A free Canvas account at canvas.instructure.com ("Free for Teacher") is enough to
> see it work: sign in there, create a course and enrol a student account, then open the
> extension and enter https://canvas.instructure.com.
> The extension only issues GET requests to that Canvas site and to
> *.inscloudgate.net, where Canvas serves files. The optional AI features are off by
> default and are not needed to review the extension. They run on the user's own account:
> with ChatGPT, after a sign-in on OpenAI's own page and with nothing installed; with
> Claude, through a separate helper program that the user installs on their own computer
> (the reason for the nativeMessaging permission).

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

## What has and has not been checked

Checked in Chromium 153 with the folder loaded as it is: the store-shaped manifest (its
content security policy, the minimum version, `storage` and `nativeMessaging` as the
install-time permissions), every page, a full run against a stand-in Canvas, and the
package built by this script loaded as an unpacked folder.

Not checked, and worth one try in your own Chrome before you submit: Chrome's own
permission prompts cannot be clicked in an automated run. That is the prompt for a
school's own domain (on the first page, and behind "Change" under Canvas in Settings)
and the prompt behind "Continue with ChatGPT". Claude has no prompt of its own:
`nativeMessaging` is granted at install. Also not checked: a real Canvas login, Windows
and Linux, a real run of Claude Code, the setup command run from the published address,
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
