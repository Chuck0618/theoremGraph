#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
PORT="${THEOREMGRAPH_PORT:-8082}"
HOST="${THEOREMGRAPH_HOST:-127.0.0.1}"
mkdir -p "$ROOT/logs"
if [[ -f "$ROOT/logs/server.pid" ]]; then
  PID="$(cat "$ROOT/logs/server.pid")"
  if kill -0 "$PID" 2>/dev/null && grep -aq 'http.server' "/proc/$PID/cmdline" 2>/dev/null; then
    echo "Already running: PID $PID, $HOST:$PORT"
    exit 0
  fi
fi
nohup python3 -m http.server "$PORT" --bind "$HOST" --directory "$ROOT" >>"$ROOT/logs/server.log" 2>&1 &
echo $! >"$ROOT/logs/server.pid"
sleep 1
kill -0 "$(cat "$ROOT/logs/server.pid")"
echo "TheoremGraph: http://$HOST:$PORT/"
