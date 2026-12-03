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
#   curl -fsSL https://torty9.github.io/canvas-monitor/connect.sh | bash -s -- <Easel's id>
#   ... | bash -s -- --remove      takes the helper and the browser's note away again
#   ... | bash -s -- --verbose <Easel's id>   also says where each browser's note was written
#
# Mac and Linux. Built by helper/build.js, which fills in the helper's checksum.
set -euo pipefail

BASE="${EASEL_HELPER_BASE:-https://torty9.github.io/canvas-monitor}"
HELPER_SHA="${EASEL_HELPER_SHA:-a00e4d8773b6f72165e3ef727a24fd3207995e066a3683057a30244385195502}"
NAME="com.easel.ai"
VERBOSE=""
ROOT="$HOME/.easel/helper"
NODE_VERSION="v26.13.1"
NODE_DIST="${EASEL_NODE_DIST:-https://nodejs.org/dist}"
CLAUDE_INSTALL="${EASEL_CLAUDE_INSTALL:-https://claude.ai/install.sh}"

say() { printf '%s\n' "$*"; }
step() { printf '\n• %s\n' "$*"; }
fail() { printf '\nEasel could not finish: %s\n' "$*" >&2; exit 1; }

sha256() {
  if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | cut -d' ' -f1
  else sha256sum "$1" | cut -d' ' -f1; fi
}

# The checksum nodejs.org publishes for each download of this version.
node_sha() {
  if [ -n "${EASEL_NODE_SHA:-}" ]; then say "$EASEL_NODE_SHA"; return; fi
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
  local dir
  while IFS= read -r dir; do rm -f "$dir/NativeMessagingHosts/$NAME.json"; done <<EOF
$(browser_dirs)
EOF
  rm -rf "$ROOT"
  say "Easel's helper is removed from this computer. Claude Code itself is left as it is."
}

main() {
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
    if ! printf '%s' "$arg" | grep -Eq '^[a-p]{32}$'; then
      fail "\"$arg\" is not Easel's id. Copy the setup command from Easel's Settings again; it ends with 32 letters."
    fi
    ids="$ids $arg"
  done
  [ -n "$ids" ] || fail "the setup command is missing Easel's id at the end. Copy it from Easel's Settings again."

  say "Connecting Easel to Claude on this computer."
  local tmp
  tmp="$(mktemp -d "${TMPDIR:-/tmp}/easel-connect.XXXXXX")"
  WORK="$tmp"
  trap 'rm -rf "$WORK"' EXIT
  mkdir -p "$ROOT"

  # 1. The helper.
  step "Easel's helper"
  curl -fsSL "$BASE/easel-helper.tar.gz" -o "$tmp/helper.tar.gz" || fail "the helper could not be downloaded. Check the internet connection and run the setup command again."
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
        say "  using the one on this computer ($("$node" --version))"
      fi
    fi
  fi
  if [ -z "$node" ]; then
    local platform="$OS-$ARCH" file
    file="node-$NODE_VERSION-$platform.tar.gz"
    say "  downloading a private copy from nodejs.org (about 60 MB, used only by Easel's helper)"
    curl -fSL --progress-bar "$NODE_DIST/$NODE_VERSION/$file" -o "$tmp/$file" || fail "Node could not be downloaded. Check the internet connection and run the setup command again."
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
    curl -fsSL "$CLAUDE_INSTALL" | bash || fail "Claude Code's installer did not finish. See https://claude.com/claude-code, install it, then run the setup command again."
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
  local dir hosts manifest all origins id
  while IFS= read -r dir; do
    hosts="$dir/NativeMessagingHosts"
    manifest="$hosts/$NAME.json"
    mkdir -p "$hosts"
    # Extensions allowed before stay allowed (a developer's copy of Easel, say), next to this one.
    all="$ids"
    if [ -f "$manifest" ]; then all="$all $(grep -Eo 'chrome-extension://[a-p]{32}/' "$manifest" | sed -E 's#chrome-extension://([a-p]{32})/#\1#' | tr '\n' ' ')"; fi
    origins=""
    for id in $(printf '%s\n' $all | sort -u); do origins="$origins${origins:+, }\"chrome-extension://$id/\""; done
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

  printf '\n%s\n' "$last"
}

main "$@"
