# Easel

**Put your Canvas where you can see it.**

Easel is a Chrome extension for students whose classes are in Canvas. It puts the graded
and extra-credit work from every class on one page, by day, shows what each grade is made
of, and brings together what the syllabus, the announcements, and the files say about each
assignment.

It only reads. Easel uses the login your browser already has, never changes anything in
Canvas, and keeps what it reads in your browser, on your computer.

![The To Do tab in Easel: everything due, from every class, by day](store/screenshots/1-to-do.png)

## Get Easel

[Add Easel to Chrome](https://chromewebstore.google.com/detail/ifibpaanljflbcnfpdohkpmcmoaofpek) from the Chrome Web Store. Easel opens automatically.
Paste the link to your school's Canvas, and stay signed in to Canvas in the same browser.

## Set up from this folder (for development)

This is for running Easel from this folder, for example to work on it. A student does not need it.

You need Google Chrome on a computer, signed in to your school's Canvas. Nothing is
installed besides the extension.

1. Get the folder: `git clone https://github.com/torty9/canvas-monitor.git easel`
2. Open `chrome://extensions` and turn on "Developer mode" (top right).
3. Click "Load unpacked" and choose the `extension-only` folder inside `easel`.
4. The dashboard opens automatically. Paste the link to your school's Canvas, and stay
   signed in to Canvas in the same browser. Pin Easel in the puzzle-piece menu. Its toolbar
   button opens the dashboard again.

If your school's Canvas link doesn't end in `instructure.com`, Chrome asks once whether
Easel may read that site. Choose Allow.

A copy loaded this way is called "Easel (extension-only)" on `chrome://extensions`. It is
separate from an Easel installed from the Chrome Web Store, with its own data.

## If something isn't working

- **"Reading" with your school's Canvas address doesn't go away.** Make sure you're signed in to Canvas in the
  same browser, then click Refresh.
- **The page says "You're signed out of Canvas."** Click "Sign in to Canvas." The page
  updates automatically after you sign in.
- **Summaries, the calculated grade, and Ask Easel are off.** They are off until you turn
  AI on, under AI in Settings.

## Using it

**To Do** lists what's due from every class, by day. Click a row's circle to mark it done;
the toast that follows has Undo, and Command-Z (Ctrl+Z) does the same. Work that doesn't count toward your grade, such as ungraded
and 0-point items, waits under "Not shown above," each with its reason.

**An assignment** opens when you click its row. It says what you need to do, and under
"Found elsewhere in Canvas" it shows what the rest of the class says about it: the
syllabus, the class calendar, the announcements, and the pages and files in your modules.
"Try a score" shows what a score would do to your grade. "Open in Canvas" is at the top,
and "Mark done" is at the bottom.

**Classes** has a card for each class: the grade in Canvas and the categories it's made of.
With AI on, the card also shows the grade Easel calculates from the syllabus, and what you
need to average on everything left for the grade you choose. "Done in Canvas" lists the
class's graded and submitted work, newest first, with each score; open one to try another score.

**Updates** shows the recent announcements that mention a date, or every announcement of the
last 3 weeks. Under "What changed" it lists news such as a new class or a changed syllabus.

**Add item** is for an exam or deadline Canvas doesn't list.

**Ask Easel** answers questions about your classes when AI is on.

**Settings** opens from the gear in the bar. It has your Canvas link, AI, your data, and the
tour. Easel follows the light or dark setting of your computer.

Easel reads Canvas when you connect your Canvas link, when you open Easel or an assignment in
it, and when you click Refresh. A class's modules and files take longer, so Easel keeps
reading them for as long as its tab is open, even behind other tabs. It reads only while its
page is open, never when it is closed.

## AI, if you want it

AI is off until you turn it on, and runs on your own account with one of two services:

- **Claude**: runs through [Claude Code](https://claude.com/claude-code) on your computer
  (Mac or Linux). Settings shows one setup command to paste into Terminal.
- **ChatGPT**: nothing to install. You sign in on OpenAI's own page.

The text the AI works with goes to Anthropic or OpenAI under your own account, and to no
one else. [`extension-only/README.md`](extension-only/README.md) describes both in full.

## Your data

Everything Easel reads is kept in your browser. "Your data" in Settings lists what's
kept, exports it as a ZIP, and erases it. Removing Easel from Chrome removes all of it.
If you use Claude, a copy of your class data is also kept in `.easel` in your home folder.
"Erase everything" asks Easel's helper to delete that copy, and tells you if it couldn't.
If it couldn't, you delete the folder yourself. Removing Easel from Chrome doesn't remove it.

## For whoever works on it

- [`extension-only/`](extension-only/) is the extension.
  [Its README](extension-only/README.md) says what is where.
- `helper/`, `host/`, and `lib/` are the helper that lets the extension use Claude Code.
  `helper/connect.sh` is the script the setup command runs, and `node helper/build.js`
  builds what it downloads.
- [`store/`](store/) is the Chrome Web Store listing. `node store/package.js` checks the
  extension and writes the ZIP that is uploaded. [`store/listing.md`](store/listing.md)
  goes through the developer dashboard field by field.
- `npm test` runs the tests (Node 22.2 or newer; there are no packages to install). The
  store package is made of what git knows, so in a copy without git (GitHub's "Download
  ZIP") the packaging tests are skipped.
- [`docs/voice/APPLE.md`](docs/voice/APPLE.md) is the standard every word on screen follows,
  and [`docs/liquid-glass/README.md`](docs/liquid-glass/README.md) the rules of the design.

## Notes

Easel is released under the MIT license (see [`LICENSE`](LICENSE)).

Easel is an independent project, not affiliated with or endorsed by Instructure (the maker
of Canvas), OpenAI, or Anthropic. Canvas is a trademark of Instructure, Inc.

Easel was called Canvas Monitor before, and until December 2026 it ran as a small server on
a Mac next to a second extension, "Easel Sync." That version is no longer part of this
repository. It is in the git history.
