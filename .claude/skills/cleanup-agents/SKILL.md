---
name: "cleanup-agents"
description: "Clean up after builder, QA and devops agents: leftover vitest, chromium, tsserver and eslint processes, busy loops, finished worktrees and merged local branches. Use after an agent returns, after a PR merges, or when the host load is high."
---

# Clean up after agents

Leftovers of finished agents keep running: vitest workers at 13-17 GB each, headless Chromium from smoke runs, `while :; do :; done` loops, `tsserver`, `eslint`. Worktrees under `.claude/worktrees` pile up the same way.

"No live `claude` ancestor" does not mean orphan. Background commands start in their own session, so when the wrapper shell exits they are re-parented to the systemd user manager while their agent still runs. Chromium's crashpad handler always double-forks to the user manager. Age does not separate the two either: smoke loops run for many minutes.

Work from the main checkout (`git worktree list | head -1`). Kill by PID, never with a blanket `pkill`. List first, then act.

## 1. See the load

```bash
uptime; free -g | sed -n 2p
ps -eo pid,ppid,pcpu,rss,etimes,args --sort=-pcpu | head -25 | cut -c1-200
```

## 2. List detached trees

Run `.claude/skills/cleanup-agents/orphans.sh`. It is read-only. It prints one `ROOT` line per detached tree under this repo, then the tree's processes indented. A `ROOT` line gives the verdict, cwd, worktree name, lock state, pgid, sid, whether a live group or session leader exists outside the tree (`live_leader_outside_tree`), and age. Trees whose cwd is outside the repo, or that contain blender, flutter or adb, are left out. With no `claude` process it says so and lists nothing.

## 3. Decide

Kill a tree only when ALL hold:

1. No live `claude` ancestor (the script already filters this).
2. No live process-group or session leader outside the tree (`live_leader_outside_tree=no`).
3. The cwd, or the cwd of the topmost ancestor below the user manager, is outside every worktree of an agent the orchestrator still has running. A cwd ending in `(deleted)` is a leftover. A cwd in the main checkout (`OWNER`) is never killed, unless the orchestrator started that process itself and knows it has finished.
4. It is not an owner process (blender, flutter_tester, editors, anything outside the repo and its worktrees).

Age is only an extra check. `LEFTOVER` means 1, 2 and a deleted or missing cwd. `REVIEW` means the worktree exists: check rule 3 against the agents you have running, and keep it if one owns that worktree (this includes its crashpad handlers). `KEEP` means a live leader exists outside the tree. `OWNER` means the cwd is the main checkout.

Busy loops (`pgrep -f '^sh -c while :; do :; done$'`) follow the same rules.

## 4. Kill

Only trees that passed step 3, and only whole trees from the orphan root: `pgrep -P` finds direct children only, so kill every PID listed under the `ROOT` line.

```bash
kill <pid> ...            # SIGTERM, children first
kill -9 <pid> ...         # only those still alive, in a later call
```

Never run `sleep` in the foreground. Re-check with `ps` in a later call.

## 5. Remove finished worktrees

For each directory in `.claude/worktrees` of a finished QA review or a merged builder PR:

1. Skip it when a process has its cwd there: `for p in /proc/[0-9]*; do readlink $p/cwd; done | grep <abs path>`.
2. Skip it when `git -C <dir> status --porcelain` shows anything.
3. Skip worktrees of open PRs (`gh pr list --state open --json headRefName`). A lock records the pid of the `claude` session, which outlives the agent, so a lock means only that the session is alive. A single `git worktree remove --force` refuses a locked worktree: leave it.
4. Skip any branch with unpushed work: `git rev-list --count <branch>@{u}..<branch>` above 0, or no upstream. After a squash merge the remote branch is gone: judge those by step 6 instead. A pushed branch without a PR is not deleted either, because step 6 needs a merged PR. A detached `qa-*` worktree with local commits: push or note them, then remove.
5. `git worktree remove --force <dir>`, then `git worktree prune`.

## 6. Delete merged branches

1. `gh pr list --state all --head <branch> --json number,state,headRefOid`: the PR must be merged.
2. The local tip (`git rev-parse <branch>`) must equal `headRefOid`; otherwise later commits would be lost.
3. `git branch -D <branch>`. Delete leftover `qa-*` branches the same way once their worktree is gone.

Once PR #369 is merged with its fixes, `make clean-procs` and `make clean-worktrees` may help: run the dry run, check each entry against step 3 and step 5, and only then add `ARGS=--yes`.

## 7. Confirm

```bash
uptime; free -g | sed -n 2p; git worktree list | wc -l
```

Report what was killed (PID, what it was, age, memory) and what was removed. Never touch the owner's processes or the main checkout.

## When to run

- After an agent returns, before starting its replacement.
- After every merge.
- When the owner reports high CPU or memory.

## Proposed agent rules (owner decision)

Standing rules belong in `.claude/agents/*.md`, not in briefs. Proposed for `builder.md`, `qa.md` and `devops.md` through a devops change: wrap long or property tests in `timeout` (never raise a test timeout); no artificial CPU hogs; before returning, list and kill your own background processes by PID and remove your own scratch worktrees; report anything you could not stop.
