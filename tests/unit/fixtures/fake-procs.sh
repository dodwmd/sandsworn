#!/usr/bin/env bash
set -euo pipefail
# Usage: fake-procs.sh <dir> <cwd> <kind>
# Starts one harmless idle fake process of <kind> with working directory <cwd> and prints its pid;
# for a live kind it prints the child's pid, then its launcher's (a node script at the vitest main's
# path whose second argument is the role it plays). Fakes live under <dir>: node scripts at the
# paths vitest and the smoke use, and copies of bash named chromium and vim.
dir="$1"
kind="$3"
idle='setInterval(() => {}, 1000);'
loop='while :; do sleep 1; done'
mkdir -p "$2" "$dir/vitest/dist/workers" "$dir/decoy/vitest/dist/workers" "$dir/bin"
mkdir -p "$dir/profiles/ssw-AbC123"
worker="$dir/vitest/dist/workers/forks.js"
echo "$idle" >"$worker"
echo "$loop" >"$dir/decoy/vitest/dist/workers/forks.js"
for name in chromium vim; do
  [[ -x "$dir/bin/$name" ]] || cp "$(readlink -f "$(command -v bash)")" "$dir/bin/$name"
done
browser=("$dir/bin/chromium" -c "$loop" chromium "--user-data-dir=$dir/profiles/ssw-AbC123")
launcher="$dir/vitest/vitest.mjs"
printf '%s\n' "import { spawn } from 'node:child_process';" \
  "const c = spawn(process.argv[3], process.argv.slice(4), { stdio: 'ignore' });" \
  "console.log(c.pid); console.log(process.pid); $idle" >"$launcher"
launch() {
  local out="$dir/launch.$$"
  node "$launcher" "$@" >"$out" 2>/dev/null &
  for _ in {1..200}; do
    [[ ! -s "$out" || $(wc -l <"$out") -lt 2 ]] || break
    sleep 0.05
  done
  cat "$out"
}
cd "$2"
case "$kind" in
  worker-live) launch vitest node "$worker" ;;
  browser-live) launch "$dir/tests/smoke/smoke.ts" "${browser[@]}" ;;
  *)
    case "$kind" in
      worker-orphan) exec node "$worker" ;;
      browser-orphan) exec "${browser[@]}" ;;
      browser-leader) exec setsid "${browser[@]}" ;;
      browser-renderer) exec "${browser[@]}" --type=renderer ;;
      decoy-editor) exec "$dir/bin/vim" "$dir/decoy/vitest/dist/workers/forks.js" ;;
      decoy-shell) exec bash -c "true $worker; $loop" ;;
      decoy-node-arg) exec node -e "$idle" "$worker" ;;
    esac >/dev/null 2>&1 &
    echo $!
    ;;
esac
