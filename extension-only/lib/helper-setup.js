// The setup command for Claude, shown under AI in Settings (pages/ai-page.js).
//
// Easel comes from the Chrome Web Store, which checks what it hands out. The setup script
// (helper/connect.sh in Easel's repository) comes from the project's web pages, which check
// nothing. So Easel carries the SHA-256 of the one script it means, and the command downloads
// the script to a file, compares, and runs it only if it is that script. The script then checks
// the helper it downloads in the same way.
//
// HELPER_BUILD names the folder that script and its helper were published in (h/<build>/, made
// by helper/build.js); what is in such a folder is never changed. Both values belong to one
// build: when the helper or connect.sh changes, both change, and `npm test` fails and says what
// to write here (store/listing.md, "When the helper changes", has the rest).
//
// The Easel versions before this one show a command that pipes connect.sh from the top of the
// same site into bash, unchecked. That address keeps working, for them.
(function (root) {
const HELPER_PAGES = 'https://torty9.github.io/canvas-monitor';
const HELPER_BUILD = 'd8c2930c73df';
const HELPER_SCRIPT_SHA256 = '1c02160d52219ecc38a057f4f898263a9784239cc2949d45f06d226d93e57b8e';

// One line for Terminal on a Mac or a Linux computer, in bash or zsh. It ends with the id of
// this copy of Easel, so the helper answers this Easel only. A computer with neither of the
// two programs that work out a checksum is told that, not that the script is the wrong one.
function setupCommand(id) {
  const script = `${HELPER_PAGES}/h/${HELPER_BUILD}/connect.sh`;
  return `(f=$(mktemp) && curl --proto '=https' --tlsv1.2 -fsSL ${script} -o "$f" && `
    + `case "$( (shasum -a 256 "$f" || sha256sum "$f") 2>/dev/null)" in "${HELPER_SCRIPT_SHA256} "*) bash "$f" ${id};; `
    + '"") echo "Easel: the setup script could not be checked, because this computer has neither shasum nor sha256sum. Nothing was run.";; '
    + '*) echo "Easel: the setup script that was downloaded is not the one Easel expects. Nothing was run.";; esac; rm -f "$f")';
}

const api = { HELPER_PAGES, HELPER_BUILD, HELPER_SCRIPT_SHA256, setupCommand };
if (typeof module !== 'undefined') module.exports = api;
else Object.assign(root, api);
})(globalThis);
