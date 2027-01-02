---
name: "run-affected-tests"
description: "Choose the smallest real test command for a change: a named file, test-changed, the fast or slow tier, then make ci once at the end. Use while iterating on a change."
---

# Run affected tests

Targets come from `make help`; each calls a script in `scripts/`.

- One file: `make test ARGS="tests/unit/fixed.test.ts"`. A run that names only `*.test.ts` files starts at once; any other run waits for a vitest slot.
- Everything affected since the merge-base with `origin/main`: `make test-changed` (`scripts/test-changed.sh`). Run `git fetch origin main` first. The affected set can be most of the suite.
- A tier: `make test-fast` (all but the globs in `scripts/slow-tests.txt`), `make test-slow`, or `make test` for both.
- Lint only what changed: `make lint-changed`. Single gates: `make typecheck`, `make lint`, `make format-check`, `make deps`, `make dead`, `make dup`; `make quality` runs them together.
- Once, at the end: `make ci` (`scripts/ci.sh`: quality without the ESLint cache, coverage, bundle, smoke). Run long gates with `run_in_background`.

Never raise a test timeout: shrink a slow test. Never loosen a threshold or disable a lint rule. Stop your own background processes by PID before you return (see `cleanup-agents`).
