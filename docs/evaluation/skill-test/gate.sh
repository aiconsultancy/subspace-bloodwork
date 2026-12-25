#!/bin/sh
# usage: gate.sh PATH...
# Runs blood check, lint and test for the paths under the shared build lock, and prints a short result.
[ $# -gt 0 ] || { echo "usage: gate.sh PATH..." >&2; exit 2; }
export BLOOD_JOBS=2
log=$(mktemp); trap 'rm -f "$log"' EXIT; failed=0
for step in check lint test; do
  flock /tmp/opencode/blood-build.lock blood --all-errors "$step" "$@" > "$log" 2>&1; code=$?
  echo "== $step: exit $code"
  if [ $code -eq 0 ]; then grep -E '^ok|listed=' "$log"; continue; fi
  failed=1; grep -v ': advice ' "$log" | tail -30
  [ $step = check ] && exit 1
done
exit $failed
