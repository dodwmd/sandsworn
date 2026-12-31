#!/usr/bin/env bash
set -euo pipefail
# Usage: fake-procs.sh <dir> <cwd> <kind>; run kind "setup" once first to write the fakes.
# Starts one harmless idle fake of <kind> with working directory <cwd> and prints its pid, then the
# pids of the launchers and session leaders started for it (for the caller to stop later). Fakes
# copy the shapes clean-procs looks for: a vitest worker is node with vitest's worker flags, the
# forks.js path last, and VITEST plus an IPC channel (NODE_CHANNEL_FD) in its environment; a smoke
# browser is a copy of bash named chromium with one --user-data-dir=<dir>/ssw-XXXXXX argument.
# Kinds that end in -orphan lose their launcher and session leader. The live-launcher kinds keep
# their launcher but lose their session leader; worker-agent-session loses its launcher but keeps
# its session leader. Launchers and leaders move to / so <cwd> alone never protects a fake.
unset NODE_CHANNEL_FD NODE_CHANNEL_SERIALIZATION_MODE VITEST
dir="$1"
kind="$3"
idle='setInterval(() => {}, 1000);'
loop='trap exit TERM; while :; do sleep 60 & wait $!; done'
mkdir -p "$2"
if [[ "$kind" == setup ]]; then
  mkdir -p "$dir/vitest/dist/workers" "$dir/bin" "$dir/profiles/ssw-AbC123"
  echo "$idle" >"$dir/vitest/dist/workers/forks.js"
  : >"$dir/vitest/suppress-warnings.cjs"
  for name in chromium vim; do cp "$(readlink -f "$(command -v bash)")" "$dir/bin/$name"; done
  printf '%s\n' "import { spawn } from 'node:child_process';" \
    "const [stay, ipc, command, ...args] = process.argv.slice(2);" \
    "const io = ipc === '1' ? ['ignore', 'ignore', 'ignore', 'ipc'] : 'ignore';" \
    "const env = { ...process.env, ...(ipc === '1' ? { VITEST: 'true' } : {}) };" \
    "const child = spawn(command, args, { stdio: io, env });" \
    "console.log(child.pid); console.log(process.pid); process.chdir('/');" \
    "if (stay === '1') { $idle } else { process.exit(0); }" >"$dir/launch.mjs"
  printf '%s\n' '"$@" &' 'cd /' 'printf "%s\\n%s\\n" $! $$ >"$OUT"' 'wait' >"$dir/sh-launch.sh"
  exit 0
fi
worker=(node --experimental-import-meta-resolve --require "$dir/vitest/suppress-warnings.cjs"
  --conditions node --conditions development "$dir/vitest/dist/workers/forks.js")
browser=("$dir/bin/chromium" -c "$loop" chromium "--user-data-dir=$dir/profiles/ssw-AbC123")
out="$(mktemp "$dir/pid.XXXXXX")"
launch() { setsid node "$dir/launch.mjs" "$@" >"$out" 2>/dev/null & }
cd "$2"
case "$kind" in
  worker-orphan) launch 0 1 "${worker[@]}" ;;
  worker-live-launcher) setsid bash -c "node $dir/launch.mjs 1 1 ${worker[*]} >$out &" >/dev/null 2>&1 ;;
  worker-agent-session) setsid bash -c "node $dir/launch.mjs 0 1 ${worker[*]} >$out; cd /; sleep 60" >/dev/null 2>&1 & ;;
  browser-orphan) launch 0 0 "${browser[@]}" ;;
  browser-leader) setsid "${browser[@]}" >/dev/null 2>&1 & echo $! >"$out" ;;
  browser-live-launcher) OUT="$out" setsid bash -c '"$@" &' bash sh "$dir/sh-launch.sh" "${browser[@]}" >/dev/null 2>&1 ;;
  browser-renderer) launch 0 0 "${browser[@]}" --type=renderer ;;
  decoy-editor) launch 0 0 "$dir/bin/vim" -c "$loop" vim "$dir/vitest/dist/workers/forks.js" ;;
  decoy-node-arg) launch 0 0 node -e "$idle" "$dir/vitest/dist/workers/forks.js" ;;
esac
helper="${!:-}"
reparented() {
  local stat
  stat="$(<"/proc/$1/stat")" && read -r _ ppid _ <<<"${stat##*) }" && [[ "$(<"/proc/$ppid/comm")" == systemd || "$ppid" == 1 ]]
}
for _ in {1..200}; do
  pid="$(head -1 "$out")"
  if [[ -n "$pid" && ( "$kind" != *-orphan && "$kind" != *-session ) ]] || { [[ -n "$pid" ]] && reparented "$pid"; }; then
    break
  fi
  sleep 0.05
done
sleep 0.1
cat "$out"
echo "$helper"
