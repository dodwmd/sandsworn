#!/usr/bin/env bash
set -euo pipefail
# Usage: memory-targets.sh <dir> <run-target script>
# Builds <dir>/scripts with run-target.sh and fake targets: options (prints NODE_OPTIONS),
# heap-hog (grows the JS heap without end), buffer-hog (bash runs node, whose child node holds
# 1 GB of typed arrays) and leaves-child (starts a detached sleep, prints its pid once detached, then
# waits, or exits at once with the argument exit).
mkdir -p "$1/scripts"
cp "$2" "$1/scripts/run-target.sh"
cd "$1/scripts"
printf '#!/usr/bin/env bash\necho "$NODE_OPTIONS"\n' >options.sh
printf '#!/usr/bin/env bash\nexec node -e "const a = []; for (;;) a.push({ n: [1, 2, 3] });"\n' >heap-hog.sh
cat >buffer-hog.sh <<'HOG'
#!/usr/bin/env bash
hog='const a = []; for (let i = 0; i < 16; i++) a.push(new Float64Array(8388608).fill(1));'
node -e 'require("node:child_process").spawnSync(process.execPath, ["-e", process.argv[1]], { stdio: "inherit" });' "$hog"
echo "buffer-hog: survived" >&2
HOG
cat >leaves-child.sh <<'LEAVE'
#!/usr/bin/env bash
pidfile="child-$$.pid"
setsid bash -c 'echo $$ >"$1"; exec sleep 300' _ "$pidfile" </dev/null >/dev/null 2>&1 &
until [[ -s "$pidfile" ]]; do sleep 0.05; done
child="$(<"$pidfile")"
rm "$pidfile"
echo "$child"
[[ "${1:-}" == exit ]] || sleep 300
LEAVE
chmod +x ./*.sh
