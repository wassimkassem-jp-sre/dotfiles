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
#   WAYVE_NPM_TOKEN  Artifactory npm token; read by npm from ~/.npmrc at install time
set -euo pipefail

DOTFILES_DIR="${DOTFILES_DIR:-$HOME/workspace/dotfiles}"
DOTFILES_REMOTE="${DOTFILES_REMOTE:-git@github.com:wassimkassem-jp-sre/dotfiles.git}"
DOTFILES_BRANCH="${DOTFILES_BRANCH:-macos}"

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
# in WayveCode rewrites it in place, and the token itself must not reach git.
# Only the scope -> registry mapping and an env-var reference live here; npm
# expands ${WAYVE_NPM_TOKEN} at install time.
auth_line="//${ARTIFACTORY_HOST}/artifactory/api/npm/manual-ui-releases/:_authToken=\${WAYVE_NPM_TOKEN}"
registry_line="${NPM_SCOPE}:registry=${NPM_REGISTRY}"
touch "$NPMRC" && chmod 600 "$NPMRC"
for line in "$registry_line" "$auth_line"; do
  grep -qxF "$line" "$NPMRC" || printf '%s\n' "$line" >> "$NPMRC"
done

if [[ -z ${WAYVE_NPM_TOKEN:-} ]] && ! grep -q "_authToken=[^$]" "$NPMRC"; then
  warn "WAYVE_NPM_TOKEN is not set, so Pi cannot install ${NPM_SCOPE}/pi-bifrost."
  cat >&2 <<EOF
  Get a token from https://${ARTIFACTORY_HOST} (profile -> Generate Identity Token),
  then keep it out of git, in the machine-local file this repo's zshrc sources:

    echo 'export WAYVE_NPM_TOKEN="paste-token-here"' >> ~/.zshrc.local
    exec zsh

  Re-run this script afterwards.
EOF
fi

# ---------------------------------------------------------------- bifrost ----
# pi/.pi/agent/settings.json declares npm:${NPM_SCOPE}/pi-bifrost, so Pi installs
# the gateway extension itself on the next start. No WayveCode clone needed.
if command -v npm >/dev/null && [[ -n ${WAYVE_NPM_TOKEN:-} ]]; then
  if npm view "${NPM_SCOPE}/pi-bifrost" version >/dev/null 2>&1; then
    say "bifrost package reachable: $(npm view "${NPM_SCOPE}/pi-bifrost" version)"
  else
    warn "cannot resolve ${NPM_SCOPE}/pi-bifrost from ${NPM_REGISTRY}"
    warn "if it is not published yet, install from a WayveCode checkout instead:"
    warn "  pi install ./wayve/agents/harness-extensions/pi-bifrost"
  fi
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
