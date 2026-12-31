#!/usr/bin/env bash
# Read-only: lists dev-tool processes of the current user with no live claude ancestor.
set -u

claude_pids=$(ps -u "$(id -u)" -o pid=,comm= | awk '$2==".claude-unwrapp"||$2=="claude"{print $1}')
if [ -z "$claude_pids" ]; then
  echo "no claude process found: nothing listed"
  exit 0
fi

declare -A parent
while read -r pid ppid; do parent[$pid]=$ppid; done < <(ps -u "$(id -u)" -o pid=,ppid=)

has_claude_ancestor() {
  local pid=$1 claude
  while [ -n "$pid" ] && [ "$pid" -gt 1 ]; do
    for claude in $claude_pids; do
      [ "$pid" = "$claude" ] && return 0
    done
    pid=${parent[$pid]:-}
  done
  return 1
}

pattern='vitest|chromium|tsserver|eslint|tsc |smoke|dune/'
while read -r pid ppid etimes rss args; do
  [ "$pid" = "$$" ] && continue
  has_claude_ancestor "$pid" && continue
  printf '%s ppid=%s age_min=%d rss_mb=%d %s\n' "$pid" "$ppid" $((etimes / 60)) $((rss / 1024)) "${args:0:110}"
done < <(ps -u "$(id -u)" -o pid=,ppid=,etimes=,rss=,args= | awk -v re="$pattern" '$0 ~ re && $0 !~ /grep|orphans.sh/')
