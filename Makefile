SHELL := /usr/bin/env bash
.DEFAULT_GOAL := help

TARGETS := setup run preview build smoke test bench coverage typecheck lint format format-check deps dead dup quality ci clean clean-procs clean-worktrees overlap package golden-update

.PHONY: help $(TARGETS)

help:
	@echo "Targets: $(TARGETS)"
	@echo "Example: make test build run"

$(TARGETS):
	@./scripts/$@.sh $(ARGS)
