#!/usr/bin/env bash
set -euo pipefail
# Usage: orphan.sh <dir> <name>
# Starts an idle process called <name> in <dir> whose parent exits at once, and prints its pid.
mkdir -p "$1"
cd "$1"
(exec -a "$2" node -e "setTimeout(() => {}, 60000)") >/dev/null 2>&1 &
echo $!
