# Easel

**Put your Canvas where you can see it.**

Easel is a Chrome extension for students whose classes are in Canvas. It puts the graded
and extra-credit work from every class on one page, by day, shows what each grade is made
of, and brings together what the syllabus, the announcements and the files say about each
assignment.

It only reads. Easel uses the login your browser already has, never changes anything in
Canvas, and keeps what it reads in your browser, on your computer.

![Easel's To Do tab: everything due, from every class, by day](store/screenshots/1-to-do.png)

## Get Easel

[Add Easel to Chrome](https://chromewebstore.google.com/detail/easel-coursework-dashboar/ifibpaanljflbcnfpdohkpmcmoaofpek) from the Chrome Web Store. Easel opens by itself.
Paste the link to your school's Canvas, and stay signed in to Canvas in the same Chrome.

## Set up from this folder (for development)

This is for running Easel from this folder, for example to work on it. A student does not need it.

You need Google Chrome on a computer and a Canvas login in it. Nothing is installed besides
the extension.

1. Get the folder: `git clone https://github.com/torty9/canvas-monitor.git easel`
2. Open `chrome://extensions` and turn on "Developer mode" (top right).
3. Click "Load unpacked" and choose the `extension-only` folder inside `easel`.
4. Easel's dashboard opens by itself. Paste the link to your school's Canvas, and stay
   signed in to Canvas in the same Chrome. Pin Easel in the puzzle-piece menu; its toolbar
   button opens the dashboard again.

If your school's Canvas link doesn't end in `instructure.com`, Chrome asks once whether
Easel may read that site. Choose **Allow**.

A copy loaded this way is called "Easel (extension-only)" on `chrome://extensions`. It is
separate from an Easel installed from the Chrome Web Store, with its own data.

## If something's off

- **It keeps saying "Reading your Canvas…".** Make sure you're signed in to Canvas in the
  same Chrome, then press **Refresh**.
- **"You're signed out of Canvas."** Press **Sign in to Canvas**. The page updates by itself
  after you sign in.
- **Summaries, the calculated grade and Ask Easel are off.** They are off until you turn AI
  on, under AI in Settings.

## Using it

**To Do** lists what's due from every class, by day. Click a row's circle to mark it done,
and click it again to undo. Work that doesn't count, such as optional and 0-point items,
waits under **Not shown above**, each with its reason.

**An assignment** opens when you click its row. It says what you need to do, and under
**Found elsewhere in Canvas** it shows what the rest of the class says about it: the
syllabus, the announcements, the pages and files in your modules. **Try a score** shows
what a score would do to your grade. **Open in Canvas** is at the top, **Mark done** at
the bottom.

**Classes** has a card for each class: the grade in Canvas and the categories it's made of.
With AI on, the card also shows the grade Easel calculates from the syllabus, and what you
need to average on what's left for the grade you pick.

**Updates** shows the announcements that mention a date, or every announcement of the last
three weeks. Under **What changed** it lists news such as a new class or a changed syllabus.

**Add item** is for an exam or deadline Canvas doesn't list. **Ask Easel** answers questions
about your classes when AI is on. The gear in the bar opens **Settings**: your Canvas link,
AI, your data and the tour. Easel follows the light or dark setting of your computer.

Easel reads Canvas when you open it and when you press **Refresh**. A class's modules and
files take longer, so Easel keeps reading them for as long as its tab is open, even behind
other tabs. It reads only while its page is open, never when it is closed.

## AI, if you want it

AI is off until you turn it on, and runs on your own account with one of two services:

- **ChatGPT**: nothing to install. You sign in on OpenAI's own page.
- **Claude**: runs through [Claude Code](https://claude.com/claude-code) on your computer
  (Mac or Linux). Settings shows one setup command to paste into Terminal.

The text the AI works with goes to OpenAI or Anthropic under your own account, and to no
one else. [`extension-only/README.md`](extension-only/README.md) describes both in full.

## Your data

Everything Easel reads is kept in this browser. **Your data** in Settings lists what's
kept, exports it as a ZIP and erases it. Removing Easel from Chrome removes all of it.
If you use Claude, a copy of your class data is also kept in `.easel` in your home folder.
**Erase everything** asks Easel's helper to delete that copy, and tells you if it couldn't.
If it couldn't, you delete the folder yourself. Removing Easel from Chrome doesn't remove it.

## For whoever works on it

- [`extension-only/`](extension-only/) is the extension;
  [its README](extension-only/README.md) says what is where.
- `helper/`, `host/` and `lib/` are the helper that lets the extension use Claude Code:
  `helper/connect.sh` is the setup command, and `node helper/build.js` builds what it
  downloads.
- [`store/`](store/) is the Chrome Web Store listing. `node store/package.js` checks the
  extension and writes the ZIP that is uploaded; [`store/listing.md`](store/listing.md)
  goes through the developer dashboard field by field.
- `npm test` runs the tests (Node 22.2 or newer; there are no packages to install).
- [`docs/extension-only-plan.md`](docs/extension-only-plan.md) is the plan the extension was
  built from, with the decisions made along the way.

## Notes

Easel is released under the MIT license (see [`LICENSE`](LICENSE)).

Easel is an independent project, not affiliated with or endorsed by Instructure (the maker
of Canvas), OpenAI or Anthropic. Canvas is a trademark of Instructure, Inc.

Easel was called Canvas Monitor before, and until December 2026 it ran as a small server on
a Mac next to a second extension, "Easel Sync". That version is no longer part of this
repository; it is in the git history.
