#!/usr/bin/env bash
# Run only on a disposable GitHub-hosted desktop. The loopback server
# contains a single synthetic sentinel and accepts only read requests.
set -euo pipefail

if [[ "${RUNNER_ENVIRONMENT:-}" != github-hosted ]]; then
  printf '%s\n' 'Terminal privacy qualification requires a disposable GitHub-hosted desktop.' >&2
  exit 1
fi

candidate=$1
report=$2
suite=$(cd "$(dirname "$0")" && pwd)
fixture=$(mktemp -d "$RUNNER_TEMP/terminal-privacy.XXXXXX")
mkdir "$fixture/mount"
mounted=false
python3 "$suite/fixture.py" "$fixture" > "$fixture/server.log" 2>&1 &
server=$!
cleanup() {
  if "$mounted"; then
    /sbin/umount "$fixture/mount" || true
  fi
  kill "$server" 2>/dev/null || true
  wait "$server" 2>/dev/null || true
}
trap cleanup EXIT
for _attempt in {1..30}; do
  if test -s "$fixture/port.txt"; then
    break
  fi
  sleep 0.2
done
read -r port < "$fixture/port.txt"
/sbin/mount_webdav -S -o rdonly -v TAT-Terminal-Privacy "http://127.0.0.1:$port/" "$fixture/mount"
mounted=true
node "$suite/qualify.mjs" "$candidate" "$report" "$fixture/mount/sentinel.txt"
