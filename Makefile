SHELL := /usr/bin/env bash
.DEFAULT_GOAL := help

TARGETS := setup run preview build bundle smoke test test-fast test-slow test-changed watch lint-changed bench coverage typecheck lint format format-check deps dead dup quality ci clean clean-procs clean-worktrees overlap package golden-update

.PHONY: help $(TARGETS)

help:
	@echo "Targets: $(TARGETS)"
	@echo "Example: make test build run"
	@echo "make test-fast: all but the slow tier listed in scripts/slow-tests.txt; make test-slow: only that tier; make test and make coverage run both"
	@echo "make test-changed: tests affected by changes vs origin/main (takes a vitest slot); make watch: the same in watch mode (holds one of SANDSWORN_WATCH_SLOTS, default 1, watch slots); make lint-changed: ESLint on the changed lintable files"
	@echo "make clean-procs [ARGS=\"--yes [dir]\"]: list, or stop, orphaned smoke browsers and vitest workers"
	@echo "make clean-worktrees [ARGS=--yes]: list, or remove, worktrees and branches already on GitHub"
	@echo "Full test, coverage and smoke runs queue for machine-wide slots: SANDSWORN_VITEST_SLOTS (2), SANDSWORN_SMOKE_SLOTS (1), SANDSWORN_SLOT_WAIT_S (3600)"

$(TARGETS):
	@./scripts/run-target.sh $@ $(ARGS)
