# dotfiles

macOS dev setup (`macos` branch; Linux lives on `linux`): **AeroSpace** (windows) + **tmux** (sessions/panes) + **nvim** (editor) + **zsh**.
Each top-level directory is a [GNU stow](https://www.gnu.org/software/stow/) package that mirrors `$HOME`.

| Package     | Links to                                   |
|-------------|--------------------------------------------|
| `zsh`       | `~/.zshrc`, `~/.zprofile`, `~/.p10k.zsh`   |
| `tmux`      | `~/.config/tmux/tmux.conf`                 |
| `aerospace` | `~/.config/aerospace/aerospace.toml`, `quay-workspace.sh` (workspace Q: quay + calendar as tab-less Chrome app windows on the laptop screen) |
| `nvim`      | `~/.config/nvim` (NvChad v2.5 starter)     |
| `bin`       | `~/.local/bin/tmux-sessionizer`, `review`  |
| `pi`        | `~/.pi/agent/settings.json`, `~/.pi/agent/extensions/` (`streams`, `quay`) |
| `agents`    | `~/.agents/skills/` (AI agent skills)        |

## Install on a new Mac

```bash
curl -fsSL https://raw.githubusercontent.com/wassimkassem-jp-sre/dotfiles/macos/bootstrap.sh | bash
brew bundle --file ~/workspace/dotfiles/Brewfile
~/workspace/dotfiles/build-apps.sh    # Spotlight launchers in ~/Applications (Coder VM.app)
```

`bootstrap.sh` clones this repo, stows every package and wires up Pi's Bifrost
extension; it is safe to re-run. To stow only, use `install.sh` as before.

oh-my-zsh and powerlevel10k are installed separately (see their docs).
If a real file already exists where a link should go, `install.sh` moves it to
`~/dotfiles-backup-<date>/` first. `./install.sh -n` shows what would change.

Optional tmux plugins (session restore after reboot):

```bash
git clone https://github.com/tmux-plugins/tpm ~/.config/tmux/plugins/tpm
# then inside tmux: Ctrl-Space I
```

## One-time macOS settings

- **Free up Ctrl-Space** for tmux: System Settings → Keyboard → Keyboard Shortcuts →
  Input Sources → untick "Select the previous input source" (and "next source").
  On a JIS keyboard, 英数 / かな already switch input.
- **Quit Rectangle** (and remove it from Login Items): it fights AeroSpace over window placement.
- Recommended by AeroSpace: System Settings → Desktop & Dock → Mission Control →
  turn on "Group windows by application".

## Key map

Printable, searchable version: [`cheatsheet.html`](cheatsheet.html) (run `keys` in a shell to open it).

Modifier ownership: **Option** = AeroSpace, **Ctrl-Space** = tmux prefix, **Space** = nvim leader.

### AeroSpace (Option)

| Keys                        | Action                                         |
|-----------------------------|------------------------------------------------|
| `⌥ h/j/k/l`                 | focus window                                   |
| `⌥ ⇧ h/j/k/l`               | move window                                    |
| `⌥ 1-5`, `⌥ c/a/s/t/e/b/n/o/v` | workspace (Chrome, clAude, Slack, Terminal, Editor, safari/Browser, Notion, cOder VM, reView) |
| `⌥ ⇧ <ws>`                  | send window to workspace and follow            |
| `⌥ tab`                     | previous workspace                             |
| `⌥ f` / `⌥ ⇧ f`             | fullscreen / float toggle                      |
| `⌥ /` / `⌥ ,`               | tiles / accordion layout                       |
| `⌥ -` / `⌥ ^`               | shrink / grow (JIS `^` = US `=`)               |
| `⌥ r`                       | resize mode (h/j/k/l, b balance, esc)          |
| `⌥ enter`                   | new iTerm window                               |
| `⌥ ⇧ ;`                     | service mode (esc reload, r reset, f float)    |

Every new window is sent to its app's workspace when it opens: Chrome → C, Claude → A, Slack → S,
iTerm/Terminal → T, Cursor/VS Code → E, Safari → B, Notion → N.
V holds a PR review (Chrome above nvim), put there by the `review` script.
O holds the Coder VM's iTerm window: the `vm` shell function moves it there (a rule can't tell
it apart from other iTerm windows).
Workspaces take the app's first letter; on a collision, the next free letter
(Claude: C is Chrome's and L is focus-right, so A).

Monitors: with any external display connected, every workspace lives on it and the laptop screen
shows a spare, empty one. Undocked, all workspaces fall back to the laptop.
If the Option shortcuts ever stop working (e.g. after granting Accessibility), quit AeroSpace from
its menu-bar icon and reopen it; `reload-config` alone doesn't fix that.
If a window misses its rule (e.g. it was off-screen at startup), re-run the rules with
`aerospace run-callback --for-every-window on-window-detected`.

### tmux (prefix `Ctrl-Space`)

| Keys              | Action                                        |
|-------------------|-----------------------------------------------|
| `v` or `\|`       | split side by side                            |
| `s` or `-`        | split stacked                                 |
| `h/j/k/l`         | select pane                                   |
| `H/J/K/L`         | move pane: swap with its neighbour (like `⌥ ⇧ h/j/k/l`) |
| `/`               | retile: all panes side by side ↔ stacked (like `⌥ /`) |
| `Space`           | cycle all tmux layouts (incl. one big + stack) |
| `r`               | resize mode: h/j/k/l, `=` even out, Esc (like `⌥ r`) |
| `@` / `!`         | pull a pane in from another window / push this pane out |
| `Ctrl-h/j/k/l`    | move between panes *and nvim splits* (no prefix) |
| `z`               | zoom pane                                     |
| `x` / `X`         | kill pane / window                            |
| `c`, `n`, `p`     | new / next / previous window                  |
| `f`               | fuzzy session picker (zoxide dirs + ~/workspace) |
| `S`               | session tree · `Tab` last session             |
| `[`               | copy mode (`v` select, `y` copy to clipboard) |
| `R`               | reload config                                 |
| `Ctrl-Space` ×2   | send Ctrl-Space to the app (nvim completion)  |
| `Ctrl-l`          | clear the shell screen                        |

Shell aliases: `t` attaches to a `main` session, `tf` runs the session picker.

## Reviewing a PR

```bash
review https://github.com/wayveai/WayveCode/pull/155853   # or: review 155853
review -n 155853                                         # worktree only, no windows
```

or ⌘Space → "review" (`Review PR.app`, prefilled from the clipboard or Chrome's current tab).
On workspace V (⌥V) you get Chrome with the PR on top and nvim below, in a worktree of the PR
branch showing just the PR's changes (diffview: file list left, side-by-side diff right;
`Space g q` closes it, `:DiffviewOpen origin/main...HEAD` reopens it).

- Worktrees: `~/workspace/pr-<n>` for WayveCode, `~/workspace/<repo>-pr-<n>` otherwise. A branch
  that's already checked out (your own PR, an earlier review) reuses that worktree.
- Every run fetches the latest push and fast-forwards the worktree; local commits or a force-push
  are reported, never overwritten.
- Windows already on V go back to C (Chrome) / T (iTerm) first, so V is always one review.
- Done with a review: `git -C ~/workspace/WayveCode worktree remove ~/workspace/pr-<n>`.

## Coder VM (nvim instead of Cursor)

Code runs on the Coder VM, so nvim does too: SSH in from iTerm and run tmux + nvim there.
The VM uses the `linux` branch, which shares this branch's `nvim`, `tmux` and `bin` packages
(see its README for the setup).

```bash
coder config-ssh     # once: adds <workspace>.coder hosts
vm                   # VM's tmux in its own iTerm window on workspace O (⌥O)
vm beige-jay-52      # same for another workspace (default: $CODER_VM, green-sturgeon-38)
```

From Spotlight: ⌘Space, type "coder", Enter. That runs `Coder VM.app`, which `./build-apps.sh`
builds into `~/Applications` (re-run it after changing the script). The first launch asks
whether "Coder VM" may control iTerm; allow it.

- `vm` runs `ssh <workspace>.coder -t tmux new -A -s main` in a fresh iTerm window, outside
  local tmux, so the two tmuxes never fight over Ctrl-Space. If workspace O already has a
  window, `vm` just switches there. Detaching (`Ctrl-Space d`) closes the window; the VM's
  tmux keeps running.
- Copying (`y` in tmux copy mode, `y` in nvim) reaches the Mac clipboard over SSH via OSC 52 once
  iTerm → Settings → General → Selection → "Applications in terminal may access clipboard" is on.
- Web apps on the VM: `coder port-forward green-sturgeon-38 --tcp 8080`.
- Keep the shared packages identical on both branches: change them on one branch, then
  `git checkout <other-branch> -- nvim tmux bin install.sh` on the other.

## Local, untracked files

- `~/host_aliases` — host shortnames exported by `.zshrc`
- `~/.zshrc.local` — machine-specific settings or secrets, sourced last

## AI tooling (Pi, Claude, agent skills)

| What | Where it lives | Why |
|---|---|---|
| Pi user settings | `pi/.pi/agent/settings.json` | linked to `~/.pi/agent/settings.json` |
| Agent skills | `agents/.agents/skills/<name>/SKILL.md` | linked into `~/.agents/skills/`, and symlinked on to `~/.claude/skills/` by `bootstrap.sh` for Claude Code |
| Bifrost extension | not in this repo | `~/.pi/agent/packages/pi-bifrost`, a gitignored symlink created by `bootstrap.sh` |

Everything else under `~/.pi/agent` (`auth.json`, `mcp-auth.json`, `trust.json`,
`sessions/`, `install/`, `npm/`) is machine state and is gitignored. `install.sh`
pre-creates `~/.pi/agent` so stow links the single settings file instead of
folding the whole directory into this repo.

Bifrost is the organisation's gateway to models and MCP tools, so Pi is useless
without it. The intended source is the published npm package
`@wayve-agents/pi-bifrost`, which would make these dotfiles independent of where
(or whether) WayveCode is cloned. **It is not published yet**, and Pi warns on
every start about a package it cannot install, so `settings.json` points at
`./packages/pi-bifrost` instead: a gitignored symlink into a WayveCode checkout,
created by `bootstrap.sh` (override the location with `WAYVECODE_DIR`). Pi does
not expand environment variables in settings paths, which is why the symlink
exists at all. Each run re-checks the registry and prints the switch when the
package appears:

```bash
pi install npm:@wayve-agents/pi-bifrost@^0.1.0 && pi remove ./packages/pi-bifrost
```

`~/.npmrc` is written (not stowed) by `bootstrap.sh`, which reads the Artifactory
token from 1Password (`op://Employee/Artifactory/credential`) so no secret lands
in a shell profile; `WAYVE_NPM_TOKEN` overrides it for headless machines. It
stays a real 0600 file because WayveCode's `artifactory_login.py` rewrites it in
place and the token must never reach git.

To add a skill, drop a directory with a `SKILL.md` into `agents/.agents/skills/`
and re-run `./install.sh agents`.
