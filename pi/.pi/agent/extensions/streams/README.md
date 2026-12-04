# streams

Orchestrate several unrelated work streams from one pi TUI, without extra terminals or tmux panes.

Each **stream** is a normal, persistent pi session that runs in its own **git worktree**
(`<repo>-streams/<name>`, branch `streams/<name>`), driven in the background by a `pi --mode rpc`
child. The session you are sitting in is the **hub**.

## Use

Talk to the hub in natural language:

```
start a stream called auth-tests that adds unit tests for wayve/auth and runs them
spawn two streams in parallel: one fixing the flaky lints in X, one upgrading dep Y
tell auth-tests to also cover the refresh-token path
stop the dep-upgrade stream
```

The hub model calls the `stream` tool (`start` / `send` / `interrupt` / `stop` / `remove` / `list`).
Nothing flows back into the hub's context; you inspect streams yourself.

### Dashboard

`/streams` or `ctrl+shift+s`:

| Key | Action |
|---|---|
| `↑`/`↓` `j`/`k` | move |
| `enter` | **drop in**: stop the background child (interrupting it if busy, after a confirm) and switch the TUI into that session. You get the full native pi experience: reply, `Esc` to interrupt, `/tree`, etc. |
| `h` / `← hub` row | go back to the hub. The stream you leave is re-attached to an idle background child so the hub can still `send` to it. |
| `i` | interrupt the stream's current run (stays attached) |
| `s` | stop the background child (session is kept; `enter` resumes it) |
| `d` | remove the stream, optionally deleting its worktree (branch is always kept) |
| `esc` / `q` | close |

The footer shows a badge: `streams 2● 1? 1✓` = running / waiting for you / finished since you last looked.
When you are inside a stream it says `in stream <name>`.

Streams that ask a question or need a permission answer (`?`) are forwarded to the hub as a real dialog
prefixed with `[name]`, so you can answer without leaving.

### Per-stream config

Inline: "start a stream ... using gpt-5 with thinking high and only read/grep tools".

Profiles: drop `~/.pi/agent/agents/<name>.md` files (same format as pi's subagent example):

```markdown
---
name: reviewer
description: Read-only code reviewer
tools: read, grep, find, ls
model: anthropic/claude-sonnet-4-5
thinking: medium
---
You review code and report findings. Never edit files.
```

Then: "start a stream with the reviewer agent that reviews PR 123".

### Lifetime

- Children die when you quit pi (no daemon). Sessions and worktrees stay on disk.
- The registry (`~/.pi/agent/streams/registry.json`) is reloaded on startup; old streams show as `stopped`
  and `enter` resumes them in the TUI. They can also be opened from any terminal with `pi --resume`.
- Worktrees are never deleted unless you choose "delete worktree" on `d`; branches are never deleted.

## Files

| File | Role |
|---|---|
| `index.ts` | extension entry: tool, `/streams`, shortcut, footer badge, child guard |
| `manager.ts` | spawn / track / hand-over logic |
| `rpc.ts` | minimal RPC child client (orderly shutdown, dialog forwarding) |
| `overlay.ts` | dashboard component |
| `worktree.ts` | git worktree helpers |
| `agents.ts` | agent profile discovery |
| `state.ts` | process-global registry (survives session switches) + persistence |
