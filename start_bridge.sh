#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
LOG_FILE="${LOG_FILE:-/tmp/qwen5050.log}"
PORT="${PORT:-5050}"
HOST="${HOST:-0.0.0.0}"

cd "$ROOT_DIR"

if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "bridge already listening on :$PORT"
else
  nohup "$ROOT_DIR/env/bin/python" -m uvicorn server:app --host "$HOST" --port "$PORT" >"$LOG_FILE" 2>&1 &
  echo "bridge started, pid=$!, log=$LOG_FILE"
fi

for _ in {1..30}; do
  if curl -fsS "http://127.0.0.1:${PORT}/health" >/dev/null 2>&1; then
    echo "bridge healthy at http://127.0.0.1:${PORT}/health"
    exit 0
  fi
  sleep 1
done

echo "bridge failed health check, see $LOG_FILE"
exit 1
