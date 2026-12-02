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
   <https://torty9.github.io/canvas-monitor/privacy.html> (since 2026-12-01). It is the
   same page that ships inside the extension. It lives on the repository's `gh-pages`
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
  and a fix for a calculated grade lost on a fresh install). Change it in
  `extension-only/manifest.json` before each new upload.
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
| Store icon | `extension-only/icons/icon-128.png` |
| Screenshots | `store/screenshots/1-to-do.png` to `5-ask-easel.png`, 1280×800, taken from the extension itself running against made-up classes: no real names or grades, no Canvas logo. Pictures 2, 4 and 5 show the optional AI features turned on (the calculated grade, an assignment's summary, Ask Easel); the sentences in them were written for the pictures. If you would rather show only what works without Claude Code, use 1 and 3 |
| Small promo tile | `store/screenshots/promo-440x280.png` (optional) |
| Homepage URL | The repository, or leave empty |
| Support URL | The repository's issue page, or leave empty |

## Privacy tab

**Single purpose**

> Shows a student what is due in their Canvas courses and how their grade is built.

**Permission justifications**

| Permission | Justification |
|---|---|
| `storage` | Keeps what was read from the student's Canvas, and the student's own marks and added items, in the browser on their device. |
| Host permission `https://*.instructure.com/*` | Reads the signed-in student's own courses, assignments, grades, announcements and syllabus from their school's Canvas, with GET requests only. A wildcard is needed because every school has its own subdomain. |
| Host permission `https://*.inscloudgate.net/*` | Canvas serves file downloads (a syllabus PDF, an assignment's template) from this domain. |
| Optional host permission `https://*/*` | Some schools run Canvas on their own domain, for example canvas.school.edu. The student types that address once and the extension asks for access to that one site. It never requests access to all sites. |
| `nativeMessaging` | Lets a student who uses Claude Code have it write summaries and answer questions on their own computer, through a small helper program the student installs themselves with one command shown on the AI settings page. The extension only ever talks to that one helper (`com.easel.ai`), which accepts this extension alone. Without the helper the permission does nothing, and the extension works fully without it. It is a required permission, not an optional one, so that connecting takes the student one step: asked for later, Chrome needs a second prompt and a restart of the extension before it takes effect. |

**Are you using remote code?** No. Every script is in the package, including pdf.js
(Mozilla's published build, unmodified, under `vendor/pdfjs/` with its license).

**Data usage: what the extension collects**

Tick **Website content** (the student's course pages, assignments and grades are read
and kept on their device). Whether grades count as "Personally identifiable information"
is a judgment call; ticking it as well is the cautious answer. Nothing else applies: no
health, financial, authentication, location, web history or activity data, and no
personal communications.

Then the three certifications, all true:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

On transfer to third parties, if the form or a reviewer asks: the extension makes none.
With the optional AI feature turned on by the student, it hands course text to Claude
Code, a program on the student's own computer, which sends it to Anthropic under the
student's own account. The description and the privacy policy both say so.

**Privacy policy URL**: `https://torty9.github.io/canvas-monitor/privacy.html`

## Distribution tab

Free. All regions, unless you want to limit it. Visibility as decided above.

## Notes for the reviewer (the "test instructions" box)

> Easel needs a Canvas login to show data. Without one, the first page ("Connect Easel to
> your Canvas") is what appears: it asks for the address of a Canvas site and reads
> nothing until one is given. A free Canvas account at canvas.instructure.com ("Free for
> Teacher") is enough to see it work: sign in there, create a course and enrol a student
> account, then open the extension and enter https://canvas.instructure.com.
> The extension only issues GET requests to that Canvas site and to
> *.inscloudgate.net, where Canvas serves files. The optional AI features are off by
> default and require a separate helper program on the user's computer; they are not
> needed to review the extension.

## After approval

- Install it from the store in a Chrome profile without the unpacked folder, and go
  through the first page once with your own Canvas.
- The store's id differs from the unpacked folder's. The AI helper answers only the ids
  it was set up for, so set it up again with the store's id:
  `node scripts/install-ai-helper.js --id <the store's id>`.
- If you want an unpacked development copy with the same id as the published one, the
  developer dashboard shows the public key to put into a development-only manifest.

## When the privacy policy changes

Change `extension-only/pages/privacy.html` (and the date in it), build a new package, and
put the same file on the `gh-pages` branch as `privacy.html`. From a checkout of that
branch (`git worktree add ../easel-pages gh-pages` makes one without disturbing this one):
copy the file over `privacy.html`, commit, and push `gh-pages`. The page updates a minute
or so later. The address stays the same, so the listing needs no change.

## What has and has not been checked

Checked in Chromium 153 with the folder loaded as it is: the store-shaped manifest (its
content security policy, the minimum version, `storage` as the only install-time
permission), every page, a full run against a stand-in Canvas, and the package built by
this script loaded as an unpacked folder.

Not checked, and worth one try in your own Chrome before you submit: Chrome's own
permission prompts cannot be clicked in an automated run. That is the prompt for a
school's own domain on the first page, and the prompt behind "Look for Claude Code" on
the AI settings page. Also not checked: a real Canvas login, Windows and Linux, and a
real run of Claude Code.
