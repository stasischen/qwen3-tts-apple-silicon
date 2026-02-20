# Dual-Project Submission Guide (No Upstream Merge Required)

這份指南給「要提交成果，但不一定要併回原專案 upstream」的情境。

涵蓋兩個專案：
- Project A: `Qwen3-TTS-MLX-WebUI-Enhanced`（bridge）
- Project B: `Open WebUI`（frontend/backend）

## 目標
- 保持可審查（reviewable）
- 可重現（reproducible）
- 不強制 upstream merge

---

## 推薦交付方式（不併回 upstream）

### 方法 1: Fork PR（最推薦）
1. fork 原專案到自己帳號。
2. 在 fork 建分支並推送。
3. 開 PR 到 upstream（可標記為 Draft）。
4. 就算 upstream 不 merge，也可保留完整討論與 diff。

適合：希望保留 issue/PR 討論、CI、可視化 diff。

### 方法 2: Patch 交付（不開 PR）
1. 產生 patch：
   - `git format-patch -N <base_commit> --stdout > feature.patch`
2. 交給維護者。
3. 維護者用 `git am feature.patch` 套用。

適合：上游不收外部 PR、或只接受 mail/patch。

### 方法 3: Mirror Branch（只提供分支）
1. push 到你的 mirror repo。
2. 提供分支名 + commit hash + 測試步驟。
3. 維護者 cherry-pick 或手動挑 commit。

適合：只要可引用版本，不一定進入 upstream。

---

## Project A (bridge) 建議提交內容

### 建議包含
- `POST /v1/audio/speech/stream`（SSE）
- `GET/POST /api/v1/openai/tts/preferences`（MVP 開關）
- fallback `POST /v1/audio/speech` 保持可用
- README/curl/UI 驗證步驟

### 不建議提交
- 本機狀態檔：`model_preferences.json`, `openai_tts_preferences.json`
- 本機 symlink：`models`
- 本機輸出/快取檔

### 提交訊息範例
- `feat: add openai-compatible sentence streaming endpoint`
- `docs: add curl and UI validation steps`
- `fix: enforce per-sentence chunking for stream`
- `chore: add per-chunk timing logs`

---

## Project B (Open WebUI) 建議提交內容

### 建議包含
- backend: `POST /api/v1/audio/speech/stream`
- frontend: chunk queue 播放（收到 chunk 就播）
- stream 失敗時 fallback
- 清楚錯誤訊息（避免 silent failure）

### 注意
- 避免只用 runtime 注入腳本（上游通常較難收）
- 優先做成正式 code path + feature flag
- 保留舊行為，預設可關閉

### 提交訊息範例
- `feat(audio): add sentence-stream endpoint for openai tts`
- `feat(ui): play tts chunks progressively`
- `fix(ui): fallback to legacy tts on stream failure`

---

## 一次提及兩專案的提交方式（建議模板）

可在 Issue/Discussion/PR 說明中附：

1. Bridge repo branch / commit
- Repo: `<your-bridge-repo-url>`
- Branch: `<branch-name>`
- Key commits:
  - `<hash1>` `feat: ...`
  - `<hash2>` `fix: ...`

2. Open WebUI repo branch / commit
- Repo: `<your-openwebui-repo-url>`
- Branch: `<branch-name>`
- Key commits:
  - `<hash3>` `feat: ...`
  - `<hash4>` `fix: ...`

3. Repro steps
- bridge 啟動命令
- Open WebUI 設定（base URL / engine / model / voice）
- curl 驗證
- UI 驗證

4. Compatibility statement
- fallback 路徑仍保留
- stream 可由開關控制
- 預設行為不破壞

---

## 建議最小驗證清單

1. `curl /v1/audio/speech/stream` 可得到 `start -> chunk* -> done`
2. `curl /v1/audio/speech` fallback 可輸出完整音檔
3. Open WebUI 可成功呼叫 `/api/v1/audio/speech/stream`
4. stream 失敗時可 fallback 到 legacy 路徑
5. log 可看到每句 chunk 的生成/送出耗時

---

## 快速命令範例

```bash
# 產生 patch（給 maintainer 不走 PR）
git format-patch -5 --stdout > sentence-streaming.patch

# 列出可引用的 commit
git log --oneline -n 10
```

