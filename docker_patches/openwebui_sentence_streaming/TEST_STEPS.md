# Open WebUI Sentence Streaming (Docker) Test Steps

## 1) Apply patch to running container

```bash
cd /Users/ywchen/Dev/tools/pinokio/api/Qwen3-TTS-MLX-WebUI-Enhanced.git/app/docker_patches/openwebui_sentence_streaming
./apply_to_container.sh open-webui
```

## 2) Get Open WebUI auth token

Use browser DevTools on your Open WebUI page and copy `localStorage.token`.

## 3) Enable MVP toggle (Audio config API)

```bash
TOKEN="<paste_token_here>"

curl -X GET http://127.0.0.1:3000/api/v1/audio/config \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  > /tmp/ow_audio_config.json
```

Edit `/tmp/ow_audio_config.json` and set:
- `tts.SENTENCE_STREAMING_ENABLED = true`
- `tts.MAX_SENTENCE_CHARS = 180`
- `tts.PREBUFFER_CHUNKS = 1`

Then update config:

```bash
curl -X POST http://127.0.0.1:3000/api/v1/audio/config/update \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  --data @/tmp/ow_audio_config.json
```

## 4) Curl test for sentence stream endpoint

```bash
curl -N -X POST http://127.0.0.1:3000/api/v1/audio/speech/stream \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"input":"First sentence. Second sentence. Third sentence.","voice":"Vivian"}'
```

Expected SSE order:
- `start`
- `chunk` (one or more)
- `done`

## 5) Fallback test (unchanged full-audio path)

```bash
curl -X POST http://127.0.0.1:3000/api/v1/audio/speech \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"input":"Fallback test in one shot.","voice":"Vivian"}' \
  --output /tmp/openwebui_fallback.mp3
```

## 6) Open WebUI UI test

1. Open WebUI settings and keep TTS engine as `openai`.
2. Use multi-sentence prompt and enable response auto playback.
3. Open browser Network tab and verify calls/events for `/api/v1/audio/speech/stream` when sentence streaming is enabled.
4. Click a message speaker button (`speak-button-*`) and confirm audio starts before full text would finish (chunk-by-chunk).
5. Set `tts.SENTENCE_STREAMING_ENABLED=false` through config API and verify UI falls back to original `/api/v1/audio/speech` path.

## 7) Frontend hook smoke check

```bash
curl -s http://127.0.0.1:3000 | grep -n \"audio-sentence-streaming-mvp.js\"
```
