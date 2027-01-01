#!/usr/bin/env bash
set -euo pipefail
# Prints the vitest worker count of one SANDSWORN_VITEST_SLOTS (default 2) share of the CPUs.
slots="${SANDSWORN_VITEST_SLOTS:-2}"
workers=1
[[ ! "$slots" =~ ^[1-9][0-9]*$ ]] || workers=$(($(nproc) / slots))
echo "$((workers > 0 ? workers : 1))"
