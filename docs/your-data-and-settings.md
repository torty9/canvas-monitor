# Your data and settings

Reference for the current Easel (the one that runs on your Mac). The short version is in the
[README](../README.md).

## What you need, in full

- A Mac with Google Chrome. Easel reads Canvas through Chrome, and reads syllabus PDFs with
  tools that ship with macOS.
- [Node.js](https://nodejs.org) 22 or newer. Nothing else is installed: there are no packages
  to download.
- A school that uses Canvas, and your normal Canvas login in Chrome.
- Optional, for the AI features (summaries, the calculated grade, Ask Easel):
  [Claude Code](https://claude.com/claude-code), signed in with a paid Claude plan.
  Everything else works without it. See [What the AI features use](ai.md#what-the-ai-features-use).

## Your own data (`data/`)

- `overrides.json`: assignments you marked done yourself. Dropped once Canvas agrees.
- `custom.json`: items you added yourself.
- `last-sync.json`: the last thing Canvas said. The dashboard's view is rebuilt from it on every start.
- `classes.json`: every class seen so far, used to notice a new one.
- `chat/`: the export Ask Easel reads. Rewritten before every question; safe to delete.
- `materials/`: each class's modules, pages, announcements and the text of its files.
  Safe to delete; it is read again from Canvas.
- `usage.json`: what each run of Claude Code used (see [What the AI features use](ai.md#what-the-ai-features-use)).
- `assignment-packages/`: locally collected assignment context and original attachment data.

The syllabus files and the course materials are described in
[How Easel reads Canvas](how-it-reads-canvas.md).

## Settings (`.env`)

`npm run setup` writes `.env` with your Canvas link; the server will not start
without `CANVAS_BASE_URL`. Everything else is optional:

    CANVAS_BASE_URL=https://school.instructure.com
    POLL_MINUTES=5          # how old the data may get before the dashboard warns
    PORT=4747
    CHAT_MODEL=sonnet       # model for Ask Easel (default: sonnet)
    CHAT_EFFORT=medium      # how long Ask Easel thinks before answering: low, medium or high (default: medium)
    SUMMARY_MODEL=haiku     # model for the summaries (default: haiku)
    GRADE_MODEL=sonnet      # model that reads the grading scheme from a syllabus (default: sonnet)
    CLAUDE_BIN=/path/to/claude   # only if Easel cannot find Claude Code
    DATA_DIR=data           # where Easel keeps what it has read

Restart Easel after changing `.env`. Changing the port also means changing it in
`extension/manifest.json`, `extension/background.js`, `extension/connect.js` and `host/host.js`.

## Setup, and the helper that starts Easel

`npm run setup` asks for your Canvas link (paste it from your browser, for example
`https://school.instructure.com` or `https://canvas.school.edu`), saves it in `.env`, registers
the helper that lets the toolbar button start Easel, and tells you whether it found Claude Code.
Run it again any time to change the link, or after moving the folder.
`npm run setup -- --canvas school.instructure.com` does the same without asking.

Click the **Easel Sync** button in Chrome's toolbar. It starts the dashboard,
opens it, and reads Canvas. When you close the last dashboard tab, the dashboard switches itself
off about 12 seconds later.

This works through a small helper registered with Chrome (`host/host.js`), which
`npm run setup` registers. `npm run install-launcher` registers it on its own and
`npm run uninstall-launcher` removes it. Only this extension is allowed to call it,
and all it does is start `server.js`. Run setup again if the project folder moves or
Node is reinstalled somewhere else. Output from a dashboard started this way goes to
`data/server.log`.

When the toolbar button cannot start Easel it opens a page, "Easel could not start", with the
fix for the reason: the helper is not set up (`npm run setup`), or Easel did not start
(`npm start` in the Easel folder shows why; a missing Canvas link is one such reason, and
`npm run setup` fixes it). Its **Try again** button does what the toolbar button does.

To keep the dashboard running regardless of tabs, start it by hand instead:

    npm start

and open http://localhost:4747.

## Icon

The icons in `extension/icons/` and `extension-only/icons/` are the files of the final logo
package: `easel.svg` plus the PNG sizes Chrome needs. `scripts/make-icons.js` draws the same
logo; to change it, change the geometry there and run `npm run icons`, which writes both folders.

## Tests

    npm test

Needs Node 22 or newer and nothing else. The tests cover the grading rules, the syllabus
log, the Ask Easel export, the extension's Canvas readers (against a fake Canvas), setup, the usage
log and the server itself, which is started on a spare port with an empty data folder. They never touch `data/`,
Canvas, or Claude Code.
