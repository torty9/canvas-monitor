# Easel

**The tool that holds up your Canvas.** Easel puts the graded and extra-credit work from all
your Canvas classes on one page, sorted by day, and shows how each grade is built.
It runs on your Mac and reads Canvas with the login Chrome already has.
It never changes anything in Canvas, and what it reads stays on your computer.

![Easel's To Do tab: what is due, by day](store/screenshots/1-to-do.png)

## Set up

About five minutes, once. You need:

- A Mac
- Google Chrome
- [Node.js](https://nodejs.org) 22 or newer
- git
- A Canvas login in Chrome

In Terminal:

    git clone https://github.com/torty9/canvas-monitor.git easel
    cd easel
    npm run setup

Setup asks for your Canvas link: open Canvas in Chrome and copy it from the bar at the top.
It also sets up the helper that lets Chrome start Easel.

Then, in Chrome:

1. Open `chrome://extensions` and turn on "Developer mode" (top right).
2. Click "Load unpacked" and choose the `extension` folder inside `easel`. Setup prints the
   full path. In the file picker, press ⌘⇧G and paste the path.
3. Sign in to Canvas. Then open the puzzle-piece menu in Chrome's toolbar, pin **Easel Sync**
   and click it. Easel starts and opens your dashboard.

If your school's Canvas is not at an `instructure.com` address, the first click opens a page
that asks Chrome to let Easel read it. Click **Allow** once.

From then on, the toolbar button is how you open Easel. Close its last tab and it switches
itself off a few seconds later.

## If something's off

- **The toolbar button opens "Easel could not start".** The page gives the fix: run
  `npm run setup` if the helper isn't set up, or `npm start` in the Easel folder to see why
  Easel didn't start. Then press **Try again**.
- **The dashboard keeps showing "Reading your Canvas…".** Check that Chrome is signed in to
  Canvas, and that Easel Sync is turned on at `chrome://extensions`.
- **"You're signed out of Canvas."** Press **Sign in to Canvas**. The page updates by itself
  after you sign in.
- **Summaries, the calculated grade and Ask Easel are off.** They need
  [Claude Code](https://claude.com/claude-code) and a paid Claude plan. Install it, run
  `claude` once in Terminal to sign in, then start Easel again.
- **You moved the folder, or updated Node.** Run `npm run setup` again. Do the same to change
  your Canvas link.

## Using it

**To Do** lists what is due, by day. Click a row's circle when it's done, and click it again
to undo. Optional and 0-point items wait under "Not shown above", each with the reason.

**The assignment sheet** opens when you click a row. It says what you need to do, shows
details that live elsewhere in Canvas, and works out what a score would do to your grade.
**Open in Canvas** is at the top of the sheet and **Mark done** in its footer.

**Classes** has a card per class. It shows the grade Canvas reports and, with AI on, the one
Easel calculates from the syllabus. A sentence under them says what you need to average on
what is left to reach the grade you pick.

**Updates** shows the announcements that mention a date. Under **What changed** it lists
news such as a new class or a changed syllabus.

**Add item** is for an exam or deadline Canvas doesn't list. **Ask Easel** answers questions
about your classes when AI is on. The gear in the bar opens **Settings**: your Canvas link,
AI and the tour. Easel follows the light or dark setting of your Mac.

## More

- [How Easel reads Canvas](docs/how-it-reads-canvas.md): what is read, the syllabus, how
  items are classified.
- [The AI features](docs/ai.md): summaries, the calculated grade, Ask Easel, what they cost,
  the prompt for your own AI.
- [Your data and settings](docs/your-data-and-settings.md): `data/`, `.env`, the helper, tests.
- [The extension-only version](docs/extension-only.md): Easel as one Chrome extension, with
  no server.

## Notes

Easel is an independent project, not affiliated with or endorsed by Instructure. Canvas is a
trademark of Instructure, Inc.

Easel was called Canvas Monitor before. If you set it up under that name, run
`npm run install-launcher` once more so the toolbar button can start the dashboard again.
