#!/usr/bin/env bash
# Fresh-machine bootstrap for a Wayve laptop.
#
#   curl -fsSL https://raw.githubusercontent.com/wassimkassem-jp-sre/dotfiles/macos/bootstrap.sh | bash
#   # or, once the repo is cloned:  ./bootstrap.sh
#
# Clones this repo, stows every package, and wires up the Bifrost extension
# that Pi needs for any model access inside the organisation. Safe to re-run.
#
# Environment:
#   DOTFILES_DIR     where to clone/find this repo   (default ~/workspace/dotfiles)
#   DOTFILES_REMOTE  git remote to clone from
#   DOTFILES_BRANCH  branch to clone                 (default macos)
#   WAYVE_NPM_TOKEN  Artifactory npm token; otherwise read from 1Password
#   WAYVECODE_DIR    WayveCode checkout, used only until pi-bifrost is published
set -euo pipefail

DOTFILES_DIR="${DOTFILES_DIR:-$HOME/workspace/dotfiles}"
DOTFILES_REMOTE="${DOTFILES_REMOTE:-git@github.com:wassimkassem-jp-sre/dotfiles.git}"
DOTFILES_BRANCH="${DOTFILES_BRANCH:-macos}"

WAYVECODE_DIR="${WAYVECODE_DIR:-$HOME/workspace/WayveCode}"
OP_ACCOUNT="${OP_ACCOUNT:-wayve.1password.eu}"
OP_TOKEN_REF="${OP_TOKEN_REF:-op://Employee/Artifactory/credential}"

ARTIFACTORY_HOST="artifactory.sso.azr.wayve.ai"
NPM_REGISTRY="https://${ARTIFACTORY_HOST}/artifactory/api/npm/manual-ui-releases/"
NPM_SCOPE="@wayve-agents"
NPMRC="$HOME/.npmrc"

say() { printf '\033[1m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[33mwarning:\033[0m %s\n' "$*" >&2; }

# ------------------------------------------------------------------ repo ----
for c in git stow; do
  command -v "$c" >/dev/null || { echo "missing required command: $c" >&2; exit 1; }
done

if [[ -d $DOTFILES_DIR/.git ]]; then
  say "updating $DOTFILES_DIR"
  git -C "$DOTFILES_DIR" pull --ff-only || warn "pull skipped (local changes?)"
else
  say "cloning dotfiles into $DOTFILES_DIR"
  git clone -b "$DOTFILES_BRANCH" "$DOTFILES_REMOTE" "$DOTFILES_DIR"
fi

# ------------------------------------------------------------------ stow ----
# These must exist as real directories before stow runs. Otherwise stow folds
# the whole directory into a single symlink into this repo, and the tools then
# write their credentials, sessions and caches inside a git working tree.
mkdir -p "$HOME/.pi/agent" "$HOME/.agents/skills" "$HOME/.claude/skills"

say "linking packages with stow"
"$DOTFILES_DIR/install.sh"

# ------------------------------------------------- artifactory npm access ----
# ~/.npmrc stays a real, 0600 file and is never stowed: `artifactory_login.py`
# in WayveCode rewrites it in place, and the token must not reach git. The
# token comes from 1Password so nothing secret is stored in a shell profile;
# $WAYVE_NPM_TOKEN still wins when it is set, for CI and headless machines.
token="${WAYVE_NPM_TOKEN:-}"
if [[ -z $token ]] && command -v op >/dev/null; then
  say "reading the Artifactory token from 1Password"
  token="$(op read --account "$OP_ACCOUNT" --no-newline "$OP_TOKEN_REF" 2>/dev/null || true)"
fi

registry_line="${NPM_SCOPE}:registry=${NPM_REGISTRY}"
auth_path="//${ARTIFACTORY_HOST}/artifactory/api/npm/manual-ui-releases/:_authToken="
touch "$NPMRC" && chmod 600 "$NPMRC"
if [[ -n $token ]]; then
  # Replace any previous value rather than appending a second auth line.
  tmp="$(mktemp)"; chmod 600 "$tmp"
  grep -v -e "^${NPM_SCOPE}:registry=" -e "^${auth_path}" "$NPMRC" > "$tmp" || true
  printf '%s\n%s%s\n' "$registry_line" "$auth_path" "$token" >> "$tmp"
  mv "$tmp" "$NPMRC"
else
  grep -qxF "$registry_line" "$NPMRC" || printf '%s\n' "$registry_line" >> "$NPMRC"
  warn "no Artifactory token, so Pi cannot install ${NPM_SCOPE}/pi-bifrost from npm."
  cat >&2 <<EOF
  Install the 1Password CLI and sign in (the token lives at ${OP_TOKEN_REF}):

    brew install --cask 1password-cli && op signin

  Or export WAYVE_NPM_TOKEN yourself, then re-run this script.
EOF
fi

# ---------------------------------------------------------------- bifrost ----
# pi/.pi/agent/settings.json declares npm:${NPM_SCOPE}/pi-bifrost, so Pi installs
# the gateway extension itself on the next start. No WayveCode clone needed.
# settings.json points at ./packages/pi-bifrost, a gitignored symlink into a
# WayveCode checkout, because @wayve-agents/pi-bifrost is not published yet.
# Pi warns on every start about a package it cannot install, so the npm source
# is left out of settings.json until the registry can actually serve it; this
# script checks on each run and prints the one-line switch when that happens.
local_link="$HOME/.pi/agent/packages/pi-bifrost"
local_src="$WAYVECODE_DIR/wayve/agents/harness-extensions/pi-bifrost"
mkdir -p "$(dirname "$local_link")"

if [[ -d $local_src ]]; then
  say "linking bifrost from $WAYVECODE_DIR"
  ln -sfn "$local_src" "$local_link"
  command -v pnpm >/dev/null &&
    pnpm -C "$WAYVECODE_DIR/wayve/agents" install --frozen-lockfile --ignore-scripts >/dev/null
else
  warn "no bifrost source: no WayveCode checkout at $WAYVECODE_DIR"
  warn "clone it and re-run this script, or Pi starts without model access"
fi

if [[ -n $token ]] && command -v npm >/dev/null &&
   version="$(npm view "${NPM_SCOPE}/pi-bifrost" version 2>/dev/null)" && [[ -n $version ]]; then
  say "${NPM_SCOPE}/pi-bifrost ${version} is published now - drop the checkout dependency:"
  printf '      pi install npm:%s/pi-bifrost@^%s && pi remove ./packages/pi-bifrost\n' \
    "$NPM_SCOPE" "$version"
fi

if command -v pi >/dev/null; then
  say "reconciling pi packages"
  pi update --extensions || warn "pi package install failed; see the message above"
  say "run 'pi' then '/login bifrost' to sign in with SSO"
else
  warn "pi is not installed yet; install it, then re-run this script"
fi

# ------------------------------------------------------------- ai skills ----
# Skills live once in ~/.agents/skills (the Agent Skills location Pi reads
# natively). Claude Code only looks in ~/.claude/skills, so link each one
# across instead of keeping a second copy.
for skill in "$HOME"/.agents/skills/*/; do
  [[ -d $skill ]] || continue
  name="$(basename "$skill")"
  ln -sfn "$skill" "$HOME/.claude/skills/$name"
done

say "done"
