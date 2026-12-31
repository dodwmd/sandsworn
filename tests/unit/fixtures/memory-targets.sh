#!/usr/bin/env bash
set -euo pipefail
# Usage: memory-targets.sh <dir> <run-target script>
# Builds <dir>/scripts with run-target.sh and three fake targets: options (prints NODE_OPTIONS),
# heap-hog (grows the JS heap without end) and buffer-hog (holds 1 GB of typed arrays).
mkdir -p "$1/scripts"
cp "$2" "$1/scripts/run-target.sh"
cd "$1/scripts"
printf '#!/usr/bin/env bash\necho "$NODE_OPTIONS"\n' >options.sh
printf '#!/usr/bin/env bash\nexec node -e "const a = []; for (;;) a.push({ n: [1, 2, 3] });"\n' >heap-hog.sh
printf '#!/usr/bin/env bash\nexec node -e "const a = []; for (let i = 0; i < 16; i++) a.push(new Float64Array(8388608).fill(1));"\n' >buffer-hog.sh
chmod +x ./*.sh
