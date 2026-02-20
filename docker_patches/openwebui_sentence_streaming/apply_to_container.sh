#!/usr/bin/env bash
set -euo pipefail

CONTAINER_NAME="${1:-open-webui}"
PATCH_DIR="$(cd "$(dirname "$0")" && pwd)"
TMP_ORIG="/tmp/openwebui_audio.orig.py"
TMP_MOD="/tmp/openwebui_audio.mod.py"

# Copy current file from container
docker cp "${CONTAINER_NAME}:/app/backend/open_webui/routers/audio.py" "$TMP_ORIG"
cp "$TMP_ORIG" "$TMP_MOD"

# Apply patch
patch "$TMP_MOD" "$PATCH_DIR/0001-audio-sentence-streaming.patch"

# Copy back and restart
docker cp "$TMP_MOD" "${CONTAINER_NAME}:/app/backend/open_webui/routers/audio.py"
docker exec "${CONTAINER_NAME}" python -m py_compile /app/backend/open_webui/routers/audio.py

docker restart "${CONTAINER_NAME}" >/dev/null

echo "Applied patch to ${CONTAINER_NAME} and restarted container."
