---
name: cleanup-agents
description: Clean up after builder, QA and devops agents: orphaned vitest/chromium/tsserver/eslint processes, stray CPU hogs, finished worktrees and merged local branches. Use after an agent returns, after a PR merges, or when the host load is high.
---

# Clean up after agents

Agents run as children of the orchestrator's `claude` process. When an agent returns without stopping what it started, the leftovers are re-parented to the systemd user manager and keep running: vitest workers at 13-17 GB each, headless Chromium from smoke runs, `while :; do :; done` hogs, `tsserver`, `eslint`. Worktrees under `.claude/worktrees` pile up the same way.

Run these steps in order. Always start from `/home/dodwmd/code/dune`. Kill by PID, never with a blanket `pkill`. List first, then act.

## 1. See the load

```bash
uptime; free -g | sed -n 2p
ps -eo pid,ppid,pcpu,rss,etimes,args --sort=-pcpu | head -25 | cut -c1-200
```

## 2. Find orphans (processes with no live `claude` ancestor)

Run `.claude/skills/cleanup-agents/orphans.sh`. It only lists (read-only) and says so when no `claude` process is found. It lists vitest, chromium, tsserver, eslint, smoke and repo-path processes whose parent chain does not reach a live `claude` process. Each line has PID, PPID, age in minutes and RSS in MB.

Young entries (a few minutes) may belong to an agent that is still running: check the age and the worktree path before killing. Anything under the live `claude` tree belongs to a running agent: leave it. Anything the owner started (Blender renders, `flutter_tester`, editors) is not an agent's: leave it.

## 3. Kill orphans

Only the ones step 2 listed, and only agent leftovers (vitest workers, headless Chromium, tsserver or eslint on a `.claude/worktrees/...` path, `while :; do :; done` loops).

```bash
kill <pid> ...            # SIGTERM, children first
kill -9 <pid> ...         # only for those still alive, in a later call
```

Never run `sleep` in the foreground. Re-check with `ps` in a later call.

For a headless Chromium root, also stop its children: `kill $(pgrep -P <root>) <root>`.

CPU hogs: `pgrep -f '^sh -c while :; do :; done$'`. Artificial CPU hogs are never needed; kill them all.

## 4. Remove finished worktrees

For each directory in `.claude/worktrees` of a finished QA review or a merged builder PR:

1. Skip it when a process has its cwd there: `for p in /proc/[0-9]*; do readlink $p/cwd; done | grep <abs path>`.
2. Skip it when `git -C <dir> status --porcelain` shows anything other than `node_modules`.
3. Skip worktrees of open PRs (`gh pr list --state open --json headRefName`), locked ones (an agent is alive), and any branch with no PR whose work is unpushed (for example `feat/purity-lint-light`).
4. `git worktree remove --force <dir>`, then `git worktree prune`.
5. Delete the local branch only when its PR is merged: `gh pr list --state all --head <branch> --json number,state`, then `git branch -D <branch>`. Delete leftover `qa-*` branches.

When the Makefile has `clean-procs` and `clean-worktrees` (PR #369), prefer them. They list what they would do; `ARGS=--yes` applies.

## 5. Confirm

```bash
uptime; free -g | sed -n 2p; git worktree list | wc -l
```

Report what was killed (PID, what it was, age, memory) and what was removed. Never touch the owner's own processes or the main checkout.

## When to run

- Every time an agent returns, before starting its replacement.
- After every merge.
- When the owner reports high CPU or memory.

## Briefing agents so they leave nothing behind

Add to every builder, QA and devops brief: put a hard `timeout` on long or property tests; do not run smoke or tests under artificial CPU hogs; before returning, list and kill your own background processes by PID and remove your own scratch worktrees; report anything you could not stop.
