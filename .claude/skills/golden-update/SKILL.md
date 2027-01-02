---
name: "golden-update"
description: "Re-pin golden hashes when a change legitimately moves them: merge main, run make golden-update on a clean tree, commit alone. Use when tests/golden fails after a sim, AI or data change."
---

# Re-pin golden hashes

`tests/golden/hashes.json` changes only through `make golden-update` (`scripts/golden-update.sh`). The guard-edits hook (`.claude/hooks/guard-edits.mjs`) blocks Write and Edit on it: do not try to get around it.

1. Confirm the move is intended: a hashed column or system must have changed. An unexplained move is a bug; fix the code instead of re-pinning.
2. Commit everything else first. The target refuses a dirty working tree, and refuses to run when `CI` is set.
3. `git fetch origin main`, then merge `origin/main` and resolve. Re-pin after the merge so the hashes match the merged code.
4. `make golden-update`. It reruns the tests that call `expectGolden`, prints the moved ids and shows the diff. On failure it restores the file.
5. Read the moved ids. `control.*` pins should move only when a hashed column or system changed; if one moved unexpectedly, stop and find out why.
6. Commit `tests/golden/hashes.json` alone, in its own commit whose message says why the hashes moved.
7. `make test ARGS="tests/golden"` to confirm, and put the moved ids in the PR body.

When `make overlap` shows a shared golden test file, the second PR merges `origin/main` and re-pins this way, then needs green CI and a fresh QA round.
