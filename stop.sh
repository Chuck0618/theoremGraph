#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
PID_FILE="$ROOT/logs/server.pid"
if [[ ! -f "$PID_FILE" ]]; then
  echo "No PID file"
  exit 0
fi
PID="$(cat "$PID_FILE")"
if kill -0 "$PID" 2>/dev/null; then
  if ! grep -aq 'http.server' "/proc/$PID/cmdline" 2>/dev/null; then
    echo "Refusing to stop an unrelated process" >&2
    exit 1
  fi
  kill "$PID"
fi
rm -f "$PID_FILE"
echo "Stopped"
