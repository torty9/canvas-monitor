# Easel: what was uploaded, published, and checked

The dated record that used to stand in `listing.md`. It is history: what to do is in that file.

## Versions

`1.1.0` went live in the store about 2026-12-10. `1.1.1` was never live. `1.2.0` has not been live
(as of 2026-12-23). The notes below were written at the time; where one reads as if a version had been
in the store, the line above is what happened.

The first upload was `1.0.0`, and the store only takes a later upload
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
On 2026-12-21 the whole project was audited once more: 140 findings, 136 fixed and two in part
(dates, grades, what is read and when, erasing, keyboard and narrow windows). `1.2.0` was built
again with them on 2026-12-23, from `961014e`; a package of that number from before is not the one
to upload. Tried in Chrome for Testing 153 against a stand-in Canvas: the package as a new
install, and the package of `1.1.0` updated to it, which kept the classes, marks, own items and
grade readings. Not tried: a real Canvas.

A package was rejected on 2026-12-23: "Code Readability Requirements", reference "Red Titanium",
obfuscated code. The notice quotes `vendor/pdfjs/pdf.min.mjs` and `pdf.worker.min.mjs`, both of
them Mozilla's own minified files, in the lines that stand in for an old Internet Explorer. It does
not say which version was looked at. The packages from `1.0.1` on all had these files, and `1.1.0`
stayed in the store with them. The store's rules allow minified code, but the readable files answer
the notice for good, so there was no appeal. The seventh is `1.2.1`: `1.2.0` with Mozilla's readable
standard build of the same pdf.js, and `lib/pdf-needs.mjs` for older Chromes. 393 PDFs gave the same
text with both, letter for letter.

## Store pictures

Retaken on 2026-12-20 for `1.2.0` after its review (captions, a new order, the class colours; before that on 2026-12-19 and on 2026-12-07 for `1.1.0`, the new look). Upload all five again: the old files 2 to 5 had other names and other pictures.

## The privacy policy and the helper on the web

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

Published on 2026-12-23, from the package for `1.2.0` built from `961014e` (`gh-pages` is at
`b2d0501`): the policy, dated December 21, 2026, says more exactly what each AI feature sends.
Only `privacy.html` changed on the branch, and what GitHub Pages serves is the built page byte
for byte. The helper did not change: it is still build `d8c2930c73df`.

## What was checked, and when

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
(see "When the helper changes" in `listing.md`). Looked at in Chrome for Testing 153, headless, with a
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
`docs/voice/APPLE.md`, with every sentence checked against the code that day.
It now says what the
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
