# The extension-only version

There are two Easels in this repository.

- **The current Easel** is what the [README](../README.md) sets up: a small server on your Mac
  (`server.js`, `lib/`, `public/`) and the Easel Sync extension (`extension/`) that reads
  Canvas for it.
- **The extension-only Easel** is Easel as one Chrome extension, with no server, no Node and no
  Terminal step. It lives in [`extension-only/`](../extension-only/), reads Canvas itself and
  keeps what it reads in the browser. It is the version meant for the Chrome Web Store, and it
  works on any computer that runs Chrome.

The two are separate extensions with separate data. They can be installed next to each other,
and neither reads or writes what the other keeps.

## Where to read on

- [`extension-only/README.md`](../extension-only/README.md): how to load it next to the current
  Easel, what works and what does not yet, how its AI is set up (ChatGPT or Claude), and where
  its code lives.
- [`store/listing.md`](../store/listing.md): what goes into the Chrome Web Store listing.
  `node store/package.js` checks the folder and writes the ZIP that is uploaded.
- [`docs/extension-only-plan.md`](extension-only-plan.md): the plan it was built from, with the
  owner's decisions.
- Its tests are `test/extension-only-*.test.js` and run with `npm test`.

## The older preview in `extension/standalone/`

Before `extension-only/` existed, one piece of the plan was tried inside the current extension:
a To Do page at `standalone/todo.html` that reads Canvas itself and keeps what it read in
Chrome's own storage, under its own names (`standalone.*` in `chrome.storage.local`). It shows
the To Do list only, does not use the dashboard on localhost, and the dashboard does not use it.

It is still there and still loaded by `extension/background.js`, but it is the older proof of
concept. To try Easel without the server, use `extension-only/`.
