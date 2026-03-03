#!/usr/bin/env bash
set -euo pipefail

CONTAINER_NAME="${1:-open-webui}"
PATCH_DIR="$(cd "$(dirname "$0")" && pwd)"
TMP_ORIG="/tmp/openwebui_audio.orig.py"
TMP_MOD="/tmp/openwebui_audio.mod.py"
INDEX_TMP="/tmp/openwebui_index.html"
FRONTEND_HOOK_VERSION="${FRONTEND_HOOK_VERSION:-autoplay-panel-2}"

# Copy current file from container
docker cp "${CONTAINER_NAME}:/app/backend/open_webui/routers/audio.py" "$TMP_ORIG"
cp "$TMP_ORIG" "$TMP_MOD"

# Apply backend patch idempotently (skip if already applied)
patch -N "$TMP_MOD" "$PATCH_DIR/0001-audio-sentence-streaming.patch" >/dev/null || true
if ! grep -q '@router.post("/speech/stream")' "$TMP_MOD"; then
  echo "ERROR: backend patch did not apply as expected"
  exit 1
fi

# Copy back and restart
docker cp "$TMP_MOD" "${CONTAINER_NAME}:/app/backend/open_webui/routers/audio.py"
docker exec "${CONTAINER_NAME}" python -m py_compile /app/backend/open_webui/routers/audio.py

# Install runtime frontend hook for chunk-by-chunk playback
docker cp "$PATCH_DIR/audio-sentence-streaming-mvp.js" "${CONTAINER_NAME}:/app/build/audio-sentence-streaming-mvp.js"
docker cp "${CONTAINER_NAME}:/app/build/index.html" "$INDEX_TMP"
if ! grep -q "audio-sentence-streaming-mvp.js" "$INDEX_TMP"; then
  sed -i '' "s|</head>|  <script defer src=\\\"/audio-sentence-streaming-mvp.js?v=${FRONTEND_HOOK_VERSION}\\\"></script>\n</head>|" "$INDEX_TMP"
else
  # cache-busting: always pin the current hook version query string
  sed -i '' "s|/audio-sentence-streaming-mvp.js\\([^\\\"]*\\)|/audio-sentence-streaming-mvp.js?v=${FRONTEND_HOOK_VERSION}|g" "$INDEX_TMP"
fi
docker cp "$INDEX_TMP" "${CONTAINER_NAME}:/app/build/index.html"

docker restart "${CONTAINER_NAME}" >/dev/null

echo "Applied backend+frontend sentence streaming patch to ${CONTAINER_NAME} and restarted container."
echo "Frontend hook version: ${FRONTEND_HOOK_VERSION}"
