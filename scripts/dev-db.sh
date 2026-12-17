#!/usr/bin/env bash
# Start a local PGlite wire-protocol server so the web app and coordinator share one database.
# Usage: ./scripts/dev-db.sh [start|stop]
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
PIDFILE="/tmp/opencode/audit-pglite-server.pid"
DATADIR="$DIR/.data/pglite-server"
PORT="${PGLITE_PORT:-5432}"

case "${1:-start}" in
  start)
    mkdir -p "$DATADIR"
    if [ -f "$PIDFILE" ] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
      echo "already running (pid $(cat "$PIDFILE")) on port $PORT"
      exit 0
    fi
    (setsid "$DIR/node_modules/.bin/pglite-server" --db "$DATADIR" --port "$PORT" --max-connections 8 > /tmp/opencode/audit-pglite-server.log 2>&1 & echo $! > "$PIDFILE")
    sleep 2
    echo "pglite server started on port $PORT (pid $(cat "$PIDFILE"))"
    ;;
  stop)
    if [ -f "$PIDFILE" ]; then kill "$(cat "$PIDFILE")" 2>/dev/null || true; rm -f "$PIDFILE"; echo stopped; fi
    ;;
esac
