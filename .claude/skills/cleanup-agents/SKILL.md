---
name: "cleanup-agents"
description: "Inspect and report leftover agent processes, and safely remove finished worktrees and merged local branches after builder, QA and devops agents. Use after an agent returns, after a PR merges, or when the host load is high."
---

# Clean up after agents

Leftovers of finished agents can keep running: vitest workers at 13-17 GB each, headless Chromium from smoke runs, `while :; do :; done` loops, `tsserver`, `eslint`. Worktrees under `.claude/worktrees` pile up the same way.

Run it after an agent returns, after a PR merges, and when the host load is high. Work from the main checkout (`git worktree list | head -1`).

## Why we do not kill by rule

Processes are inspected and reported, not killed by a heuristic. Every rule tried for "this belongs to a finished agent" failed on this host:

- No live `claude` ancestor is not proof of an orphan. Background commands are re-parented to the systemd user manager while their agent still runs, and Chromium crashpad handlers always double-fork to it.
- Every Bash command leads its own session, so group and session leaders say little.
- A lock outlives its agent, and a fix builder reuses the first builder's worktree, so a worktree does not identify one agent.
- Age does not help: smoke loops run for many minutes.

Process cleanup is therefore:

- Each agent stops its own background processes by PID before it returns.
- Once PR #369 has merged, `make clean-procs` and `make clean-worktrees` in listing mode, with the owner or orchestrator reading each entry before `ARGS=--yes`. PR #369 is still open: until it merges, do not rely on them and never use `ARGS=--yes`.
- Never use a blanket `pkill`. Anything stopped by hand is stopped by PID after reading what it is.

## 1. See the load

```bash
uptime; free -g | sed -n 2p
ps -eo pid,ppid,pcpu,rss,etimes,args --sort=-pcpu | head -25 | cut -c1-200
```

## 2. Inspect and report

For a suspect PID `<pid>`:

```bash
ps -o pid,ppid,pgid,sid,etimes,args -p <pid>
readlink /proc/<pid>/cwd
ps -o pid,ppid,pgid,sid,args --ppid <pid>
git worktree list --porcelain
```

Report each heavy or suspicious process with its PID, age, memory, cwd, the worktree it sits in and whether that worktree is locked. A cwd in the main checkout, or a process that is not the repo's (blender, flutter_tester, editors), is the owner's: do not touch it. Busy loops: `pgrep -f '^sh -c while :; do :; done$'`. Give the list to the owner, or to the agent that owns the worktree.

## 3. Remove finished worktrees

Only worktrees you created yourself whose agent has finished. Never another session's `qa-*` or `-main` worktrees, and never one with a process in it. For each:

1. Skip it when a process has its cwd there: `for p in /proc/[0-9]*; do readlink $p/cwd; done | grep <abs path>`.
2. Skip it when `git -C <dir> status --porcelain` shows anything.
3. Skip worktrees of open PRs (`gh pr list --state open --json headRefName`) and locked worktrees.
4. Skip any branch with unpushed work: `git rev-list --count <branch>@{u}..<branch>` above 0, or no upstream. After a squash merge the remote branch is gone: judge those by step 4 instead.
5. A detached worktree is removed only when its HEAD is an ancestor of `origin/main` or of a merged PR's `headRefOid` (`git merge-base --is-ancestor`); otherwise leave it and report it.
6. `git worktree remove <dir>` without `--force`, then `git worktree prune`.

## 4. Delete merged branches

1. `gh pr list --state all --head <branch> --json number,state,headRefOid`: a merged PR must exist.
2. The local tip (`git rev-parse <branch>`) must equal `headRefOid`; otherwise later commits would be lost.
3. `git branch -D <branch>`. A branch with no merged PR (including `qa-*`) is left and reported.

## 5. Confirm

```bash
uptime; free -g | sed -n 2p; git worktree list | wc -l
```

Report what was found, what was removed and what was left. Never touch the owner's processes or the main checkout.

## Proposed agent rules (owner decision)

Standing rules belong in `.claude/agents/*.md`, not in briefs. Proposed for `builder.md`, `qa.md` and `devops.md` through a devops change: wrap long or property tests in `timeout` (never raise a test timeout); no artificial CPU hogs; before returning, list and kill your own background processes by PID and remove your own scratch worktrees; report anything you could not stop.
