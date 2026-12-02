# ~/.zshrc — managed in ~/workspace/dotfiles, macos branch (zsh package, linked with GNU stow)

# Powerlevel10k instant prompt. Keep near the top; anything that needs console
# input (password prompts, y/n) must go above this block.
if [[ -r "${XDG_CACHE_HOME:-$HOME/.cache}/p10k-instant-prompt-${(%):-%n}.zsh" ]]; then
  source "${XDG_CACHE_HOME:-$HOME/.cache}/p10k-instant-prompt-${(%):-%n}.zsh"
fi

# Keep PATH/FPATH free of duplicates.
typeset -U path fpath

# ------------------------------------------------------------- oh-my-zsh ----
export ZSH="$HOME/.oh-my-zsh"
ZSH_THEME="powerlevel10k/powerlevel10k"
plugins=(git httpie)

# Homebrew completions must be on FPATH before oh-my-zsh runs compinit
# (previously compinit ran a second time after oh-my-zsh, slowing startup).
# $HOMEBREW_PREFIX is set by `brew shellenv` in ~/.zprofile.
[[ -n $HOMEBREW_PREFIX ]] && fpath=("$HOMEBREW_PREFIX/share/zsh-completions" $fpath)

source "$ZSH/oh-my-zsh.sh"

# To customize prompt, run `p10k configure` or edit ~/.p10k.zsh.
[[ -f ~/.p10k.zsh ]] && source ~/.p10k.zsh

# ------------------------------------------------------------------ PATH ----
path=(
  "$HOME/.local/bin"
  /opt/homebrew/opt/libpq/bin
  /opt/homebrew/opt/make/libexec/gnubin
  /opt/homebrew/opt/coreutils/libexec/gnubin
  /opt/homebrew/bin
  $path
)

# ------------------------------------------------------------- toolchain ----
export PYTHON3=/opt/homebrew/bin/python3

# OpenSSL (static path instead of 3x `brew --prefix`, which slowed startup)
_openssl=/opt/homebrew/opt/openssl
export LDFLAGS="-L$_openssl/lib"
export CPPFLAGS="-I$_openssl/include"
export LIBRARY_PATH="$_openssl/lib${LIBRARY_PATH:+:$LIBRARY_PATH}"   # fallback if the linker ignores LDFLAGS
unset _openssl

# --------------------------------------------------------------- editors ----
# Do not set VIMRUNTIME: nvim finds its own runtime, and a pinned Cellar path
# (previously 0.12.5_1) breaks nvim on every `brew upgrade`.
export EDITOR=nvim
export VISUAL=nvim
alias vim=nvim
alias g=git   # also defined by oh-my-zsh's git plugin; kept here so it never goes missing

# --------------------------------------------------------------- history ----
# Up/Down search history for commands starting with what's already typed
# (type "git", press Up to step through earlier git commands). Both escape
# codes: terminals send either, depending on mode. Same as the linux branch.
autoload -U up-line-or-beginning-search down-line-or-beginning-search
zle -N up-line-or-beginning-search
zle -N down-line-or-beginning-search
bindkey '^[[A' up-line-or-beginning-search
bindkey '^[OA' up-line-or-beginning-search
bindkey '^[[B' down-line-or-beginning-search
bindkey '^[OB' down-line-or-beginning-search

# ------------------------------------------------------------------ tmux ----
# `t` attaches to (or creates) a "main" session; `tf` opens the fuzzy session picker.
alias t='tmux new-session -A -s main'
alias tf='tmux-sessionizer'

# Open the key cheatsheet (tmux / AeroSpace / nvim)
alias keys='open ~/workspace/dotfiles/cheatsheet.html'

# ------------------------------------------------------------- Coder VM ----
# `vm [workspace]` opens the Coder VM's tmux session ("main") in its own iTerm
# window on AeroSpace workspace O (⌥O). If that window already exists it just
# switches there. The window is always a fresh one outside local tmux, so the
# two tmuxes never fight over Ctrl-Space. Detach (Ctrl-Space d) or exit to
# close it; the VM's tmux keeps running.
CODER_VM=${CODER_VM:-green-sturgeon-38}
vm() {
  local ws=${1:-$CODER_VM} iterm=com.googlecode.iterm2 before id i
  # Already open: an iTerm window on O. (Other apps' windows there don't count.)
  if (( $(aerospace list-windows --workspace O --app-bundle-id $iterm --count 2>/dev/null || echo 0) > 0 )); then
    aerospace workspace O
    return
  fi
  # Open a new iTerm window (this also starts iTerm if it isn't running), then
  # find it by its new window id, not by focus: a just-launched iTerm isn't
  # focused yet, so "the focused window" could be anything.
  before=$(aerospace list-windows --monitor all --app-bundle-id $iterm --format '%{window-id}' 2>/dev/null)
  osascript -e "tell application \"iTerm\" to create window with default profile command \"/bin/zsh -lic '_vm_attach $ws'\"" >/dev/null
  for i in {1..50}; do
    id=$(aerospace list-windows --monitor all --app-bundle-id $iterm --format '%{window-id}' 2>/dev/null |
      grep -vxF -f <(print -r -- "$before") | head -1)
    [[ -n $id ]] && break
    sleep 0.2
  done
  [[ -n $id ]] || { print -u2 "vm: the iTerm window didn't appear"; return 1; }
  aerospace move-node-to-workspace --window-id "$id" O
  aerospace workspace O
  aerospace focus --window-id "$id"
}
# Runs inside the new window: attach to the VM's tmux over ssh. If the
# connection drops (not a normal detach), offer to reconnect.
_vm_attach() {
  local rc key
  while true; do
    ssh "$1.coder" -t tmux new -A -s main
    rc=$?
    (( rc == 0 )) && return
    print -n "\nConnection lost (ssh exited with $rc). Enter to reconnect, q to close: "
    read -rk1 key
    [[ $key == [qQ] ]] && return
  done
}

# When ssh drops, the remote tmux never gets to switch off the terminal modes
# it turned on (mouse reporting, keyboard protocols, ...), so mouse clicks and
# keys print escape codes. Switch them off after every ssh.
# Nothing here may move the cursor or change screens: that would wipe ssh's
# own error message off the screen. (Leaving the alternate screen, \e[?1049l,
# restores an old cursor position and the prompt then overwrites the error.)
_term_reset() {
  printf '\e[?1000l\e[?1002l\e[?1003l\e[?1005l\e[?1006l\e[?1015l'  # mouse reporting
  printf '\e[?1004l\e[?2004l'                                      # focus events, bracketed paste
  printf '\e[<99u\e[>4;0m'                                        # kitty keyboard protocol, modifyOtherKeys
  printf '\e[?1l\e>\e[?25h\e[0m'                                   # cursor keys, keypad, show cursor, colours
  stty sane 2>/dev/null
}

# `ssh proxy+<vehicle>` connects to a car through the vehicle SSH proxy, which
# routes on the username (<you>:<vehicle>). ssh_config can't build that name
# from the host, so any `proxy+<vehicle>` argument is rewritten here. Other
# settings for the proxy host (IdentityFile, ...) still come from ~/.ssh/config.
# The proxy wants the Wayve user name (first.last); where the local account is
# called something else (Coder VMs: firstlast), set VEHICLE_SSH_USER in
# ~/.zshrc.local.
VEHICLE_SSH_PROXY_HOST=vehicle-ssh.azr.internal.wayve.ai
: ${VEHICLE_SSH_USER:=$USER}
_vehicle_ssh_args() {
  local arg
  REPLY=()
  for arg in "$@"; do
    if [[ $arg == proxy+?* ]]; then
      REPLY+=("${VEHICLE_SSH_USER}:${arg#proxy+}@${VEHICLE_SSH_PROXY_HOST}")
    else
      REPLY+=("$arg")
    fi
  done
}
ssh() {
  _vehicle_ssh_args "$@"
  command ssh "${REPLY[@]}"
  local rc=$?
  [[ -t 1 ]] && _term_reset
  return $rc
}

# `scp file proxy+<vehicle>:/path` (and the reverse) through the same proxy.
# scp can't take <you>:<vehicle>@host:path (it splits at the first colon and
# looks for a host called <you>), so the user name goes in -o User= instead.
# One vehicle per command.
scp() {
  local arg vehicle= rest
  local -a args
  for arg in "$@"; do
    if [[ $arg == proxy+?*:* ]]; then
      rest=${arg#proxy+}
      if [[ -n $vehicle && $vehicle != ${rest%%:*} ]]; then
        print -u2 "scp: only one proxy+<vehicle> per command"; return 2
      fi
      vehicle=${rest%%:*}
      args+=("${VEHICLE_SSH_PROXY_HOST}:${rest#*:}")
    else
      args+=("$arg")
    fi
  done
  if [[ -n $vehicle ]]; then
    command scp -o "User=${VEHICLE_SSH_USER}:${vehicle}" "${args[@]}"
  else
    command scp "$@"
  fi
}

# ------------------------------------------------------------ local only ----
# Host shortnames (kept out of the dotfiles repo).
[[ -f ~/host_aliases ]] && export $(grep -v '^[[:space:]]*#' ~/host_aliases | xargs)
# Machine-specific overrides / secrets, never committed.
[[ -f ~/.zshrc.local ]] && source ~/.zshrc.local

# zoxide drives cd (keep last: it hooks the prompt): `cd foo` jumps to the
# best match for "foo" (plain paths still work), `cdi` picks with fzf.
# `z` / `zi` are the same commands, as on the linux branch (where zi is zinit's).
eval "$(zoxide init --cmd cd zsh)"
alias z=cd zi=cdi
export PATH=/opt/homebrew/opt/openssl@3/bin:$PATH
export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
