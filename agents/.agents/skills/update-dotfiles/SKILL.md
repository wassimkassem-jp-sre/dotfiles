---
name: update-dotfiles
description: Add, change or remove something in my dotfiles repo (~/workspace/dotfiles) — shell config, tmux, nvim, scripts in ~/.local/bin, Pi settings/extensions, AI agent skills — and keep the macos and linux branches in sync. Use when I say "add this to my dotfiles", "track X in dotfiles", "save this config", "put this skill/extension in dotfiles", "sync dotfiles", or whenever a new skill or pi extension is created and should persist across machines.
---

# Update my dotfiles

`~/workspace/dotfiles` is a set of [GNU stow](https://www.gnu.org/software/stow/) packages that mirror `$HOME`.
It has **two long-lived branches that never merge**: `macos` (the Mac) and `linux` (Coder VMs).
Shared content is kept identical by **cherry-picking** commits from one branch to the other.
`origin` is my fork (`wassimkassem-jp-sre/dotfiles`); `upstream` is read-only.

**Both branches are checked out at once as git worktrees** — never `git switch` between them:

| Branch | Worktree |
|---|---|
| `macos` | `~/workspace/dotfiles` (the stow links in `$HOME` point here) |
| `linux` | `~/workspace/dotfiles-linux` |

Check with `git worktree list` if in doubt.

## Package map

| Package | Links to | Branches |
|---|---|---|
| `nvim` | `~/.config/nvim` | both, identical |
| `tmux` | `~/.config/tmux/tmux.conf` | both, identical |
| `bin` | `~/.local/bin/*` | both, identical |
| `pi` | `~/.pi/agent/settings.json`, `~/.pi/agent/extensions/<name>/` | both, identical |
| `agents` | `~/.agents/skills/<name>/` (harness-agnostic AI skills) | both, identical |
| `zsh` | `~/.zshrc`, `~/.zprofile`, `~/.p10k.zsh` | both, **different per platform** |
| `aerospace`, `Brewfile`, `build-apps.sh`, `cheatsheet.html` | macOS window manager / apps | `macos` only |
| `gnupg`, `ssh` | gpg pinentry, public key | `linux` only |
| `README.md`, `bootstrap.sh`, `install.sh`, `.gitignore` | docs / setup | both, README and bootstrap differ per platform; install.sh and .gitignore should match |

`~/.pi/agent` is a real directory (pi writes auth, sessions, installs there); only `settings.json` and `extensions/`
are stowed. Never commit `auth.json`, `sessions/`, `trust.json`, `*-store.json`, `packages/`, `streams/` — `.gitignore` already blocks them.

## Workflow

1. **Classify the change** with the table: shared package, platform-specific package, or platform-specific file.
   If unsure, ask: "would this also make sense on a Coder VM / on the Mac?"

2. **Put the file in the package, not in `$HOME`.** The repo path is `<package>/<path relative to $HOME>`, e.g.
   - skill: `agents/.agents/skills/<name>/SKILL.md`
   - pi extension: `pi/.pi/agent/extensions/<name>/index.ts` (+ other files, README.md)
   - script: `bin/.local/bin/<name>` (chmod +x)
   If the file already exists as a real file in `$HOME`, **move** it into the package (`mv`), then restow:
   `cd ~/workspace/dotfiles && ./install.sh <package>`. Verify with `ls -la` that `$HOME` now has a symlink into the repo.
   `install.sh` backs up conflicting real files to `~/dotfiles-backup-<date>/`; `./install.sh -n` is a dry run.

3. **Update docs that mention the package** if the package's contents changed category (new package, package now
   covers a new path): the package table in `README.md`. `bootstrap.sh` only if first-time setup needs a new step.

4. **Commit on the current branch** (usually `macos`). Imperative mood, one logical change per commit,
   no co-author lines. Do not bundle unrelated `settings.json` noise (e.g. `lastChangelogVersion` bumps) with real changes;
   commit those separately or leave them.

5. **Propagate to the other branch — mandatory for anything in a "both" package.**
   ```bash
   cd ~/workspace/dotfiles-linux                   # or ~/workspace/dotfiles when going linux -> macos
   git pull --ff-only origin linux
   git cherry-pick <sha>...                        # the commit(s) from step 4 (no -q flag; it is not accepted)
   ```
   - If the commit also touched a platform-specific file (`README.md`, `bootstrap.sh`, `zsh/*`), the cherry-pick
     will usually conflict there. Resolve by taking that branch's version (`git checkout HEAD -- README.md`, or `-n` first),
     then re-apply the same *intent* by hand (e.g. add the same row to the linux README package table, which has a
     third "Shared with macos" column), `git add -A`, and commit/continue with the same message.
   - For conflicts in shared packages, the incoming change wins (`git checkout --theirs`), then re-check the file.
   - `install.sh` and `.gitignore` should stay byte-identical across branches; if they drift, fix both.
   - Platform-only changes (aerospace, gnupg, Brewfile…) are **not** cherry-picked.

6. **Verify both branches**: `git diff macos linux --stat -- nvim tmux bin pi agents install.sh .gitignore` must be empty.
   Switching branches with stow links in place is safe: the links point at paths, and both branches have the same
   layout for shared packages.

7. **Push both**: `git push origin macos linux`. Say so explicitly if a push was skipped.

## Removing something

Remove from the package, `./install.sh -D <package>` is *not* needed (restow drops dead links): run `./install.sh <package>`
and check `$HOME` for a dangling symlink. Commit, cherry-pick, verify, push as above.

## Checklist to report back

- repo path(s) of what was added/changed and the `$HOME` symlink that now points there
- commit sha on each branch
- whether both branches were pushed
