---
name: "golden-update"
description: "Re-pin golden hashes after a change that legitimately moves them, with make golden-update on a clean tree. Use when a test that calls expectGolden fails in tests/unit or tests/integration."
---

# Re-pin golden hashes

Rules: CLAUDE.md, "Tests" (merge `origin/main` first, re-pin in its own commit that says why). `tests/golden/hashes.json` changes only through `make golden-update` (`scripts/golden-update.sh`). The guard-edits hook (`.claude/hooks/guard-edits.mjs`) blocks Write and Edit on it; never edit it by hand.

The pins are checked by the tests that call `expectGolden`, found in `tests/unit` and `tests/integration`. `tests/golden/golden.test.ts` only tests the helper against temp fixtures.

1. Decide the move is intended. An unexplained move is a bug: fix the code.
2. Commit everything else. The script refuses a dirty tree and refuses to run when `CI` is set.
3. `git fetch origin main`, then `git merge origin/main` only: never merge another branch into yours.
4. `make golden-update`. It reruns every file that calls `expectGolden`, prints `scenarios moved:` with each id (`none` when nothing moved) and the diff, and restores the file on failure.
5. Read the moved ids; it flags `control.*` moves.
6. Commit `tests/golden/hashes.json` alone, with a message saying why the hashes moved.
7. Confirm with `make test-changed`, and put the moved ids in the PR body.
