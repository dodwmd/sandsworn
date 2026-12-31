---
name: "cleanup-agents"
description: "Clean up after builder, QA and devops agents: leftover vitest, chromium, tsserver and eslint processes, busy loops, finished worktrees and merged local branches. Use after an agent returns, after a PR merges, or when the host load is high."
---

# Clean up after agents

Leftovers of finished agents keep running: vitest workers at 13-17 GB each, headless Chromium from smoke runs, `while :; do :; done` loops, `tsserver`, `eslint`. Worktrees under `.claude/worktrees` pile up the same way.

Run it after an agent returns, after a PR merges, and when the host load is high.

Work from the main checkout (`git worktree list | head -1`). Kill by PID, never with a blanket `pkill`. List first, then act.

## Safety rule

"No live `claude` ancestor" is not proof of an orphan. Claude Code background commands are re-parented to the systemd user manager while their agent still runs, and Chromium crashpad handlers always double-fork to it. Age does not separate the two: smoke loops run for many minutes.

Kill a process tree only when ALL hold:

1. No live `claude` ancestor.
2. The process-group and session leaders are dead or inside the tree. No live leader outside it.
3. The cwd of every process in the tree, including the root, is in a removed worktree or in a finished agent of your own, and is not the main checkout. Decide from one `git worktree list --porcelain` snapshot. A worktree is RUNNING, and nothing in it is killed, when its lock names a live `claude` pid other than your own session, or when you did not create it (another session on this host holds locks on its own worktrees). A cwd in the main checkout is never killed unless you started that process yourself and know it has finished. A deleted cwd inside a worktree that still exists is not a leftover (a rebuild can remove a subdirectory): only a cwd whose worktree root is gone is.
4. It is not an owner process (blender, flutter_tester, editors, anything outside the repo and its worktrees).

Age is only an extra check. Kill whole trees from the orphan root, children and grandchildren included.

## 1. See the load

```bash
uptime; free -g | sed -n 2p
ps -eo pid,ppid,pcpu,rss,etimes,args --sort=-pcpu | head -25 | cut -c1-200
```

## 2. Inspect detached trees by hand

This covers only trees detached from the live `claude`. Background jobs still under the live orchestrator `claude` belong to a running agent: leave them, unless step 1 shows a heavy one whose cwd is in the worktree of an agent of your own that has finished. That is the one exception to rule 1: stop it by PID after the other rules hold, or report it to the owner.

For a suspect PID `<pid>`:

```bash
ps -o pid,ppid,pgid,sid,etimes,args -p <pid>
readlink /proc/<pid>/cwd
ps -o pid,ppid,pgid,sid,args --ppid <pid>
ps -o pid= -p <pgid>,<sid>
git worktree list --porcelain
```

The last two show whether the group and session leaders are alive and which worktrees exist and are locked. Walk `ppid` up to the topmost process below the user manager (`ps -o pid,ppid,args -p <ppid>`) and check rules 1 to 4 for that root. Busy loops: `pgrep -f '^sh -c while :; do :; done$'`, then the same checks.

## 3. Kill

Only trees that passed the safety rule, from the orphan root down: `pgrep -P` finds direct children only, so list every descendant and kill each PID.

```bash
kill <pid> ...            # SIGTERM, children first
kill -9 <pid> ...         # only those still alive, in a later call
```

Never run `sleep` in the foreground. Re-check with `ps` in a later call.

## 4. Remove finished worktrees

For each directory in `.claude/worktrees` of a finished QA review or a merged builder PR:

1. Skip it when a process has its cwd there: `for p in /proc/[0-9]*; do readlink $p/cwd; done | grep <abs path>`.
2. Skip it when `git -C <dir> status --porcelain` shows anything.
3. Skip worktrees of open PRs (`gh pr list --state open --json headRefName`). A lock records the pid of a `claude` session, which outlives its agent, so a lock held by your own session does not mean the agent runs. A lock naming another live `claude` pid means that session runs: leave the worktree. Plain `git worktree remove` refuses a locked worktree: leave it.
4. Skip any branch with unpushed work: `git rev-list --count <branch>@{u}..<branch>` above 0, or no upstream. After a squash merge the remote branch is gone: judge those by step 5 instead. A pushed branch without a PR is not deleted either, because step 5 needs a merged PR. A detached `qa-*` worktree has no branch to compare: remove it only when its HEAD is an ancestor of `origin/main` or of a merged PR's `headRefOid` (`git merge-base --is-ancestor`); otherwise leave it and report it.
5. `git worktree remove <dir>` without `--force` (it refuses untracked files and anything written after the check in 2), then `git worktree prune`.

## 5. Delete merged branches

1. `gh pr list --state all --head <branch> --json number,state,headRefOid`: the PR must be merged.
2. The local tip (`git rev-parse <branch>`) must equal `headRefOid`; otherwise later commits would be lost.
3. `git branch -D <branch>`. A `qa-*` branch has no PR: delete it only when its tip is an ancestor of `origin/main` or of a merged PR's `headRefOid`, otherwise leave it and report it.

## 6. Use the make targets once PR #369 has merged

PR #369 adds `make clean-procs` and `make clean-worktrees`. It is still open, so until it merges do not rely on them and never use `ARGS=--yes`. Once it has merged, run both without arguments first (listing mode), check each listed entry against the safety rule, and add `ARGS=--yes` only after reading the list.

## 7. Confirm

```bash
uptime; free -g | sed -n 2p; git worktree list | wc -l
```

Report what was killed (PID, what it was, age, memory) and what was removed. Never touch the owner's processes or the main checkout.

## Proposed agent rules (owner decision)

Standing rules belong in `.claude/agents/*.md`, not in briefs. Proposed for `builder.md`, `qa.md` and `devops.md` through a devops change: wrap long or property tests in `timeout` (never raise a test timeout); no artificial CPU hogs; before returning, list and kill your own background processes by PID and remove your own scratch worktrees; report anything you could not stop.
