# ~/.zshrc — managed in the dotfiles repo, linux branch (zsh package, linked
# with GNU stow). Used on Linux dev machines such as Coder VMs.

# Enable Powerlevel10k instant prompt. Should stay close to the top of ~/.zshrc.
# Initialization code that may require console input (password prompts, [y/n]
# confirmations, etc.) must go above this block; everything else may go below.
if [[ -r "${XDG_CACHE_HOME:-$HOME/.cache}/p10k-instant-prompt-${(%):-%n}.zsh" ]]; then
  source "${XDG_CACHE_HOME:-$HOME/.cache}/p10k-instant-prompt-${(%):-%n}.zsh"
fi

# Tools installed by ./bootstrap.sh live in ~/.local/bin (nvim, lazygit, gh, ...).
typeset -U path
path=("$HOME/.local/bin" $path)

# Set the directory we want to store zinit and plugins
ZINIT_HOME="${XDG_DATA_HOME:-${HOME}/.local/share}/zinit/zinit.git"

# Download Zinit, if it's not there yet
if [ ! -d "$ZINIT_HOME" ]; then
   mkdir -p "$(dirname $ZINIT_HOME)"
   git clone https://github.com/zdharma-continuum/zinit.git "$ZINIT_HOME"
fi

# Source/Load zinit
source "${ZINIT_HOME}/zinit.zsh"

# Add in Powerlevel10k
zinit ice depth=1; zinit light romkatv/powerlevel10k

# Add in zsh plugins
zinit light zsh-users/zsh-syntax-highlighting
zinit light zsh-users/zsh-completions
zinit light zsh-users/zsh-autosuggestions
zinit light Aloxaf/fzf-tab

# Add in snippets
zinit snippet OMZP::git
zinit snippet OMZP::sudo
zinit snippet OMZP::aws
zinit snippet OMZP::kubectl
zinit snippet OMZP::kubectx
zinit snippet OMZP::command-not-found

# Load completions
autoload -Uz compinit && compinit

zinit cdreplay -q

# To customize prompt, run `p10k configure` or edit ~/.p10k.zsh.
[[ ! -f ~/.p10k.zsh ]] || source ~/.p10k.zsh

# Keybindings
bindkey -e
bindkey '^p' history-search-backward
bindkey '^n' history-search-forward
bindkey '^[w' kill-region

# Up/Down search history for commands starting with what's already typed
# (type "git", press Up to step through earlier git commands; cursor goes to
# the end). Both escape codes: terminals send either, depending on mode.
autoload -U up-line-or-beginning-search down-line-or-beginning-search
zle -N up-line-or-beginning-search
zle -N down-line-or-beginning-search
bindkey '^[[A' up-line-or-beginning-search
bindkey '^[OA' up-line-or-beginning-search
bindkey '^[[B' down-line-or-beginning-search
bindkey '^[OB' down-line-or-beginning-search

# History (same file and size as the Coder VM template's own .zshrc, so the
# existing history carries over)
mkdir -p ~/.config/zsh
HISTSIZE=1000000
HISTFILE=~/.config/zsh/history
SAVEHIST=$HISTSIZE
HISTDUP=erase
setopt appendhistory
setopt sharehistory
setopt hist_ignore_space
setopt hist_ignore_all_dups
setopt hist_save_no_dups
setopt hist_ignore_dups
setopt hist_find_no_dups

# Completion styling
zstyle ':completion:*' matcher-list 'm:{a-z}={A-Za-z}'
zstyle ':completion:*' list-colors "${(s.:.)LS_COLORS}"
zstyle ':completion:*' menu no
zstyle ':fzf-tab:complete:cd:*' fzf-preview 'ls --color $realpath'
zstyle ':fzf-tab:complete:__zoxide_z:*' fzf-preview 'ls --color $realpath'

# Editor
export EDITOR=nvim
export VISUAL=nvim

# Aliases (t / tf match the macos branch)
alias ls='ls --color'
alias vim='nvim'
alias g=git   # also defined by the OMZP::git snippet; kept here so it never goes missing
alias c='clear'
alias t='tmux new-session -A -s main'   # attach to (or create) the "main" session
alias tf='tmux-sessionizer'             # pick a project, jump to its session

# tmux-sessionizer (prefix f) offers the folders inside these directories.
export TMUX_SESSIONIZER_DIRS="$HOME/workspace $HOME"

# Shell integrations: Ctrl-r history search, Ctrl-t file picker, Alt-c cd.
if command -v fzf >/dev/null && fzf --zsh >/dev/null 2>&1; then
  source <(fzf --zsh)
fi
# zoxide drives cd: `cd foo` jumps to the best match for "foo" (plain paths
# still work), `cdi` picks with fzf, `z` is the same as cd. (`zi` is zinit's
# command here, so the picker is only `cdi`.) Same as the macos branch.
eval "$(zoxide init --cmd cd zsh)"
alias z=cd

# Load a few important annexes, without Turbo
# (this is currently required for annexes)
zinit light-mode for \
    zdharma-continuum/zinit-annex-as-monitor \
    zdharma-continuum/zinit-annex-bin-gem-node \
    zdharma-continuum/zinit-annex-patch-dl \
    zdharma-continuum/zinit-annex-rust

### End of Zinit's installer chunk

export GPG_TTY=$(tty)

# CUDA
if [[ -d "/usr/local/cuda" ]]; then
  export LD_LIBRARY_PATH=${LD_LIBRARY_PATH}:/usr/local/cuda/lib64
fi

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

# Machine-specific settings that should not be committed.
[[ -f ~/.zshrc.local ]] && source ~/.zshrc.local
