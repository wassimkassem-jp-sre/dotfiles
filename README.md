# dotfiles

Linux dev setup (`linux` branch; the Mac lives on `macos`): **tmux** + **nvim** + **zsh**,
used on Coder VMs so nvim can replace Cursor. Each top-level directory is a
[GNU stow](https://www.gnu.org/software/stow/) package that mirrors `$HOME`.

| Package  | Links to                                           | Shared with `macos` |
|----------|----------------------------------------------------|---------------------|
| `nvim`   | `~/.config/nvim` (NvChad v2.5)                     | yes, identical      |
| `tmux`   | `~/.config/tmux/tmux.conf`                         | yes, identical      |
| `bin`    | `~/.local/bin/tmux-sessionizer`                    | yes, identical      |
| `zsh`    | `~/.zshrc`, `~/.p10k.zsh` (zinit + powerlevel10k)  | no, Linux only      |
| `gnupg`  | `~/.gnupg/gpg-agent.conf` (terminal pinentry)      | no, Linux only      |
| `pi`     | `~/.pi/agent/settings.json`, `~/.pi/agent/extensions/` (`streams`, `quay`) | yes, identical |
| `agents` | `~/.agents/skills/` (AI agent skills)              | yes, identical      |

## Set up a Coder VM

From the Mac, connect without going through local tmux:

```bash
coder config-ssh                    # once: adds <workspace>.coder SSH hosts
ssh green-sturgeon-38.coder
```

On the VM:

```bash
git clone -b linux https://github.com/wassimkassem-jp-sre/dotfiles.git ~/workspace/dotfiles
cd ~/workspace/dotfiles
./bootstrap.sh     # apt: stow tmux zsh ripgrep; ~/.local: nvim lazygit gh fzf zoxide node
./install.sh       # stow every package; existing files move to ~/dotfiles-backup-<date>/
exec zsh           # zinit downloads its plugins on first start (takes a minute)
nvim               # lazy.nvim installs the plugins on first start
gh auth login      # for Octo (PRs inside nvim)
```

Plugins must match the versions pinned in `lazy-lock.json` (the same ones the Mac runs).
If `git status` ever shows `lazy-lock.json` modified, the plugins have drifted to newer
commits; newer NvChad `ui`/`base46` break with "Failed to run `config` for
indent-blankline ... No highlight group 'IblChar'". Put them back and rebuild the theme cache:

```bash
git checkout -- nvim/.config/nvim/lazy-lock.json
nvim --headless "+Lazy! restore" +qa
nvim --headless -c 'lua require("base46").load_all_highlights()' +qa
```

`bootstrap.sh` is safe to re-run; `./bootstrap.sh -u` upgrades the `~/.local` tools.
It makes zsh the login shell when it has sudo.

From then on, one command from the Mac lands in the VM's tmux:

```bash
ssh green-sturgeon-38.coder -t tmux new -A -s main
```

tmux keeps running on the VM, so a dropped connection or a sleeping laptop loses nothing:
reconnect and you're back where you were.

## Clipboard

`y` in tmux copy mode and yanks in nvim reach the Mac clipboard over SSH (OSC 52).
On the Mac, turn on iTerm → Settings → General → Selection →
"Applications in terminal may access clipboard".

## Keeping the branches in sync

`nvim`, `tmux`, `bin`, `pi`, `agents` and `install.sh` are the same files on both branches.
After changing them on one branch, copy them to the other:

```bash
git checkout macos -- nvim tmux bin pi agents install.sh   # run on the linux branch
```

The `ssh` / `scp` functions in `zsh/.zshrc` (`proxy+<vehicle>`, terminal reset) are also
the same on both branches; copy that block by hand.

The `ssh` / `scp` functions in `zsh/.zshrc` (`proxy+<vehicle>`, terminal reset) are also
the same on both branches; copy that block by hand.

## Vehicles

`ssh proxy+<vehicle>` / `scp file proxy+<vehicle>:path` go through the vehicle ssh proxy. The
key stays in 1Password on the Mac and is forwarded (`Host coder.* ForwardAgent yes` in the
Mac's `~/.ssh/config`), so this only works while connected from the Mac. `bootstrap.sh`
installs the public key (`ssh/id_wassim.pub`), the `~/.ssh/config` entry and
`VEHICLE_SSH_USER` in `~/.zshrc.local`. In a tmux session that outlived the connection:
`export SSH_AUTH_SOCK=$(ls -t /tmp/auth-agent*/listener.sock | head -1)`.

## Pi

`pi/` holds Pi's `settings.json` and `agents/` the agent skills; `./install.sh` links both.
`settings.json` loads `./packages/pi-bifrost`, a link `bootstrap.sh` makes into a WayveCode
checkout (`/workspace/WayveCode` on Coder, else `~/workspace/WayveCode`; override with
`WAYVECODE_DIR`). Pi itself is not installed by `bootstrap.sh`. After installing it, run
`pi` and then `/login bifrost`. Everything else under `~/.pi/agent` is machine state and
is gitignored.

## Coder notes

- `~/.zprofile` is written by Coder (git author, `CLAUDE_CONFIG_DIR`, ...), so this repo
  doesn't manage it. Tools from `/workspace/WayveCode/tools` (gh, rg, claude) come in via
  `/etc/environment`; `bootstrap.sh` skips anything already on `PATH`.
- The home directory is on NFS, so `~/.local` (nvim, node, lazygit, ...) and the stow links
  survive VM rebuilds; apt packages don't. stow is only needed to relink, so after a rebuild
  just re-run `./bootstrap.sh` before the next `./install.sh`.

## Local, untracked files

- `~/.zshrc.local` — machine-specific settings or secrets, sourced last
- `TMUX_SESSIONIZER_DIRS` (set in `.zshrc`) — folders the `prefix f` picker lists
