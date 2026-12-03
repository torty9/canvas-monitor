#!/bin/bash
# Easel: connect Claude.
#
# The setup command shown under AI in Easel's Settings runs this. It sets up, for one student
# on one computer, what the Easel extension needs to use Claude Code:
#
#   1. Easel's helper, in ~/.easel/helper (a few small script files);
#   2. something to run it with: the Node this computer already has, or a private copy of
#      Node from nodejs.org, kept in the same folder and used by nothing else;
#   3. Claude Code, with Anthropic's own installer, if it is not on this computer yet;
#   4. the note that tells the browser the Easel extension, and only it, may start the helper;
#   5. Claude Code's own sign-in, if it is signed out (it opens Claude's page in the browser).
#
# Nothing needs an administrator password, and nothing is sent anywhere by this script.
#
#   bash connect.sh <Easel's id>
#   bash connect.sh --remove                 takes the helper, its copy of the class data and the browser's note away again
#   bash connect.sh --verbose <Easel's id>   also says where each browser's note was written
#
# Mac and Linux. Built by helper/build.js, which fills in the helper's checksum and makes two
# copies. The one Easel's setup command uses is in a folder named after the build (h/<build>/),
# next to its helper, and is never changed afterwards: Easel carries its checksum, and the
# command checks the download against it before running it. The other is at the top of the
# site, where earlier versions of Easel fetch it and pipe it into bash unchecked
# (curl -fsSL .../connect.sh | bash -s -- <Easel's id>); it always holds the newest build.
set -euo pipefail

BASE="https://torty9.github.io/canvas-monitor"
HELPER_SHA="@HELPER_SHA@"
NAME="com.easel.ai"
VERBOSE=""
ROOT="$HOME/.easel/helper"
AI_DIR="$HOME/.easel/ai"
NODE_VERSION="v26.13.1"
NODE_DIST="https://nodejs.org/dist"
NODE_SHA=""
CLAUDE_INSTALL="https://claude.ai/install.sh"
PROTO="=https"
# <tests> Switches for test/extension-only-connect.test.js only: helper/build.js leaves them out of what it publishes.
BASE="${EASEL_HELPER_BASE:-$BASE}"
HELPER_SHA="${EASEL_HELPER_SHA:-$HELPER_SHA}"
NODE_DIST="${EASEL_NODE_DIST:-$NODE_DIST}"
NODE_SHA="${EASEL_NODE_SHA:-}"
CLAUDE_INSTALL="${EASEL_CLAUDE_INSTALL:-$CLAUDE_INSTALL}"
PROTO="=https,file"
# </tests>

say() { printf '%s\n' "$*"; }
# Every download is over HTTPS, also after a redirect, and with no older TLS than 1.2.
fetch() { curl --proto "$PROTO" --tlsv1.2 "$@"; }
# A path that goes into the helper's launcher and the browser's note as it is: nothing in it
# that a script or JSON would read as more than a letter.
plain_path() {
  case "$1" in
    *[\"\$\`\\]* | *[[:cntrl:]]*) return 1 ;;
  esac
  return 0
}
step() { printf '\n• %s\n' "$*"; }
fail() { printf '\nEasel could not finish: %s\n' "$*" >&2; exit 1; }

sha256() {
  if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | cut -d' ' -f1
  else sha256sum "$1" | cut -d' ' -f1; fi
}

# The checksum nodejs.org publishes for each download of this version.
node_sha() {
  if [ -n "$NODE_SHA" ]; then say "$NODE_SHA"; return; fi
  case "$1" in
    darwin-arm64) say aec2514ea1ceb2ba52455e9ec65986f6749a06dd759e5db2a72e6889668c9735 ;;
    darwin-x64) say 82bb96078a24ca50b9c9a38f2379e6be6d87171fcd400fc14c8934b3bce96e2f ;;
    linux-arm64) say 80a330b35415382878df18d41afbd106ea89bfb3be0087d6608e289a14c5cc7d ;;
    linux-x64) say 518674de2b621728a5e4486f5fb3b7d2900bb3cc4aa97969edaa463db99f9778 ;;
  esac
}

# Where each browser looks for the note. Chrome's is always written; the others only if
# that browser has been used on this computer.
browser_dirs() {
  if [ "$OS" = darwin ]; then
    local support="$HOME/Library/Application Support"
    say "$support/Google/Chrome"
    local other
    for other in "Google/Chrome Beta" "Google/Chrome for Testing" "Chromium" "Microsoft Edge" "BraveSoftware/Brave-Browser" "Arc/User Data" "Vivaldi"; do
      if [ -d "$support/$other" ]; then say "$support/$other"; fi
    done
  else
    local config="${XDG_CONFIG_HOME:-$HOME/.config}"
    say "$config/google-chrome"
    local other
    for other in "google-chrome-beta" "chromium" "microsoft-edge" "BraveSoftware/Brave-Browser" "vivaldi"; do
      if [ -d "$config/$other" ]; then say "$config/$other"; fi
    done
  fi
}

# What the student calls the browser whose folder this is.
browser_name() {
  case "$1" in
    *"Chrome Beta" | *google-chrome-beta) say "Chrome Beta" ;;
    *"Chrome for Testing") say "Chrome for Testing" ;;
    *Google/Chrome | *google-chrome) say "Chrome" ;;
    *Chromium | *chromium) say "Chromium" ;;
    *"Microsoft Edge" | *microsoft-edge) say "Microsoft Edge" ;;
    *Brave-Browser) say "Brave" ;;
    *"Arc/User Data") say "Arc" ;;
    *Vivaldi | *vivaldi) say "Vivaldi" ;;
    *) say "$(basename "$1")" ;;
  esac
}

find_claude() {
  local candidate
  for candidate in "$(command -v claude 2>/dev/null || true)" "$HOME/.local/bin/claude" "$HOME/.claude/local/claude" /opt/homebrew/bin/claude /usr/local/bin/claude; do
    if [ -n "$candidate" ] && [ -x "$candidate" ] && [ ! -d "$candidate" ]; then say "$candidate"; return 0; fi
  done
  return 1
}

remove() {
  local dir notes=""
  while IFS= read -r dir; do
    if [ -f "$dir/NativeMessagingHosts/$NAME.json" ]; then rm -f "$dir/NativeMessagingHosts/$NAME.json"; notes=1; fi
  done <<EOF
$(browser_dirs)
EOF
  local removed=""
  if [ -e "$ROOT" ]; then rm -rf "$ROOT"; removed="$removed
  - Easel's helper, in $ROOT"; fi
  if [ -e "$AI_DIR" ]; then rm -rf "$AI_DIR"; removed="$removed
  - the copy of your class data the helper kept for Claude, in $AI_DIR"; fi
  if [ -n "$notes" ]; then removed="$removed
  - the browser's note that let Easel start the helper"; fi
  rmdir "$HOME/.easel" 2>/dev/null || true
  if [ -n "$removed" ]; then say "Removed from this computer:$removed"; else say "Easel's helper was not on this computer. Nothing was removed."; fi
  say "Claude Code itself is left as it is. It keeps its own history of your conversations"
  say "with Ask Easel, in its own folder (~/.claude); Easel does not touch that."
}

main() {
  # Run as root, everything would belong to the administrator and later runs could not replace it.
  [ "$(id -u)" -ne 0 ] || fail "run the setup command as yourself, not as the administrator (root)."
  case "$(uname -s)" in
    Darwin) OS=darwin ;;
    Linux) OS=linux ;;
    *) fail "the setup command is for a Mac or a Linux computer." ;;
  esac
  case "$(uname -m)" in
    arm64 | aarch64) ARCH=arm64 ;;
    x86_64 | amd64) ARCH=x64 ;;
    *) fail "this kind of processor ($(uname -m)) is not one Easel's helper runs on." ;;
  esac

  local ids="" arg
  for arg in "$@"; do
    if [ "$arg" = "--remove" ]; then remove; return 0; fi
    if [ "$arg" = "--verbose" ]; then VERBOSE=1; continue; fi
    if ! [[ $arg =~ ^[a-p]{32}$ ]]; then
      fail "\"$arg\" is not Easel's id. Copy the setup command from Easel's Settings again; it ends with 32 letters."
    fi
    ids="$ids $arg"
  done
  [ -n "$ids" ] || fail "the setup command is missing Easel's id at the end. Copy it from Easel's Settings again."
  plain_path "$ROOT" || fail "the path of your home folder ($HOME) has a quote, a dollar sign, a backtick, a backslash or a control character in it, and the helper cannot be set up there."

  say "Connecting Easel to Claude on this computer."
  local tmp
  tmp="$(mktemp -d "${TMPDIR:-/tmp}/easel-connect.XXXXXX")"
  WORK="$tmp"
  trap 'rm -rf "$WORK"' EXIT
  mkdir -p "$ROOT"

  # 1. The helper.
  step "Easel's helper"
  fetch -fsSL "$BASE/easel-helper.tar.gz" -o "$tmp/helper.tar.gz" || fail "the helper could not be downloaded. Check the internet connection and run the setup command again."
  [ "$(sha256 "$tmp/helper.tar.gz")" = "$HELPER_SHA" ] || fail "the helper that was downloaded is not the one the setup command expects. Nothing was installed. Try again in a few minutes."
  mkdir "$tmp/app"
  tar -xzf "$tmp/helper.tar.gz" -C "$tmp/app"
  [ -f "$tmp/app/host/ai-host.js" ] || fail "the helper that was downloaded is incomplete. Nothing was installed."
  rm -rf "$ROOT/app"
  mv "$tmp/app" "$ROOT/app"
  say "  in $ROOT"

  # 2. Something to run it with.
  step "Node, which runs the helper"
  local node="" found major
  if [ -x "$ROOT/node/bin/node" ] && [ "$("$ROOT/node/bin/node" --version 2>/dev/null)" = "$NODE_VERSION" ]; then
    node="$ROOT/node/bin/node"
    say "  Easel's own copy is already here"
  else
    found="$(command -v node 2>/dev/null || true)"
    if [ -n "$found" ]; then
      major="$("$found" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
      if [ "$major" -ge 22 ] 2>/dev/null; then
        node="$("$found" -p 'process.execPath')"
        # A path the launcher could not hold as it is: the private copy below is used instead.
        if plain_path "$node"; then say "  using the one on this computer ($("$node" --version))"; else node=""; fi
      fi
    fi
  fi
  if [ -z "$node" ]; then
    local platform="$OS-$ARCH" file
    file="node-$NODE_VERSION-$platform.tar.gz"
    say "  downloading a private copy from nodejs.org (about 60 MB, used only by Easel's helper)"
    fetch -fSL --progress-bar "$NODE_DIST/$NODE_VERSION/$file" -o "$tmp/$file" || fail "Node could not be downloaded. Check the internet connection and run the setup command again."
    [ "$(sha256 "$tmp/$file")" = "$(node_sha "$platform")" ] || fail "the copy of Node that was downloaded does not match what nodejs.org published. Nothing was installed."
    mkdir "$tmp/node"
    tar -xzf "$tmp/$file" -C "$tmp/node" --strip-components 1
    rm -rf "$ROOT/node"
    mv "$tmp/node" "$ROOT/node"
    node="$ROOT/node/bin/node"
    "$node" --version >/dev/null || fail "the copy of Node that was downloaded does not start on this computer."
  fi

  # 3. Claude Code.
  step "Claude Code"
  local claude
  if claude="$(find_claude)"; then
    say "  already on this computer"
  else
    say "  not here yet: running Anthropic's installer"
    # Downloaded whole first: a download cut off halfway is never run.
    fetch -fsSL "$CLAUDE_INSTALL" -o "$tmp/install-claude.sh" || fail "Claude Code's installer could not be downloaded. Check the internet connection and run the setup command again."
    bash "$tmp/install-claude.sh" </dev/null || fail "Claude Code's installer did not finish. See https://claude.com/claude-code, install it, then run the setup command again."
    claude="$(find_claude)" || fail "Claude Code's installer finished, but Claude Code was not found afterwards. Open a new Terminal window and run the setup command again."
  fi

  # 4. The note for the browser: which program the helper is, and that only Easel may start it.
  step "Telling the browser about the helper"
  local wrapper="$ROOT/easel-ai-host"
  cat >"$wrapper" <<EOF
#!/bin/bash
# Started by the browser when the Easel extension asks. Written by Easel's connect.sh.
for node in "$node" "$ROOT/node/bin/node"; do
  if [ -x "\$node" ]; then exec "\$node" "$ROOT/app/host/ai-host.js"; fi
done
exit 1
EOF
  chmod 755 "$wrapper"
  local dir hosts manifest all origins id allowed=""
  while IFS= read -r dir; do
    hosts="$dir/NativeMessagingHosts"
    manifest="$hosts/$NAME.json"
    mkdir -p "$hosts"
    # Extensions allowed before stay allowed (a developer's copy of Easel, say), next to this one.
    all="$ids"
    # A note that names no extension (emptied, damaged) is simply written afresh.
    if [ -f "$manifest" ]; then all="$all $(grep -Eo 'chrome-extension://[a-p]{32}/' "$manifest" | sed -E 's#chrome-extension://([a-p]{32})/#\1#' | tr '\n' ' ' || true)"; fi
    origins=""
    for id in $(printf '%s\n' $all | sort -u); do
      origins="$origins${origins:+, }\"chrome-extension://$id/\""
      allowed="$allowed $id"
    done
    cat >"$manifest" <<EOF
{
  "name": "$NAME",
  "description": "Lets the Easel extension use Claude Code on this computer",
  "path": "$wrapper",
  "type": "stdio",
  "allowed_origins": [$origins]
}
EOF
    say "  Connected to $(browser_name "$dir")."
    if [ -n "$VERBOSE" ]; then say "    $manifest"; fi
  done <<EOF
$(browser_dirs)
EOF

  # 5. Claude Code's own sign-in, if it is signed out.
  step "Your Claude account"
  # Only a setup with nothing left to do ends with "Done."
  local status last="Done. Go back to Easel."
  status="$("$claude" auth status --json 2>/dev/null </dev/null || true)"
  if printf '%s' "$status" | grep -Eq '"loggedIn": *true'; then
    say "  Claude Code is signed in"
  elif printf '%s' "$status" | grep -Eq '"loggedIn": *false'; then
    say "  Claude Code is not signed in. Its sign-in page is opening in your browser:"
    say "  sign in there with your Claude account (your school's, if it gave you one)."
    # The keyboard, so a code can be pasted if the browser asks for that instead.
    if (exec </dev/tty) 2>/dev/null; then "$claude" auth login </dev/tty || true; else "$claude" auth login </dev/null || true; fi
    status="$("$claude" auth status --json 2>/dev/null </dev/null || true)"
    if ! printf '%s' "$status" | grep -Eq '"loggedIn": *true'; then
      say "  The sign-in was not finished. That is fine: Easel's Settings has a"
      say "  \"Sign in with Claude\" button that does the same thing."
      last="Almost done. Finish signing in under AI in Easel's Settings."
    fi
  else
    say "  This Claude Code cannot say whether it is signed in. If Easel says it is not,"
    say "  run \"claude\" here once and sign in."
    last="Almost done. Go back to Easel to see if anything is left to do."
  fi

  # Every run says which extensions may start the helper, so one that should not is noticed.
  say ""
  say "Extensions that may start Easel's helper:"
  for id in $(printf '%s\n' $allowed | sort -u); do say "  $id"; done
  if [ "$(printf '%s\n' $allowed | sort -u | wc -l)" -gt 1 ]; then
    say "To allow only one, run the setup command with --remove, then again with that one's id."
  fi

  printf '\n%s\n' "$last"
}

main "$@"
