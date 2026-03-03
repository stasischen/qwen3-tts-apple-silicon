(function () {
  'use strict';

  const LOG_PREFIX = '[sentence-stream-mvp]';

  const state = {
    controller: null,
    queue: [],
    audio: null,
    urls: [],
    activeMessageId: null,
    streamDone: false,
  };
  const voicePatchState = {
    voices: null,
    config: null,
    lastPatchAt: 0,
    // Default to pinned so panel is visible after upgrades/reloads unless user explicitly chose auto-hide.
    pinMode: localStorage.getItem('sentenceStreamVoicePanelMode') !== 'auto',
    autoPlayEnabled: localStorage.getItem('sentenceStreamAutoPlay') === 'enabled',
  };

  function log(...args) {
    console.log(LOG_PREFIX, ...args);
  }

  async function fetchAudioConfig() {
    const res = await fetch('/api/v1/audio/config', {
      method: 'GET',
      credentials: 'include'
    });
    if (!res.ok) throw new Error(`audio/config ${res.status}`);
    return res.json();
  }

  async function fetchVoices() {
    const res = await fetch('/api/v1/audio/voices', {
      method: 'GET',
      credentials: 'include'
    });
    if (!res.ok) throw new Error(`audio/voices ${res.status}`);
    const data = await res.json();
    return Array.isArray(data.voices) ? data.voices : [];
  }

  async function updateVoiceInConfig(nextVoice) {
    if (!voicePatchState.config) {
      voicePatchState.config = await fetchAudioConfig();
    }
    const payload = JSON.parse(JSON.stringify(voicePatchState.config));
    payload.tts = payload.tts || {};
    payload.tts.VOICE = nextVoice;
    const res = await fetch('/api/v1/audio/config/update', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error(`audio/config/update ${res.status}`);
    voicePatchState.config = payload;
  }

  function looksLikeTtsVoiceSelect(el) {
    if (!el || el.tagName !== 'SELECT') return false;
    const id = (el.id || '').toLowerCase();
    const name = (el.name || '').toLowerCase();
    if (id.includes('voice') || name.includes('voice')) return true;
    const scope = (el.closest('div,section,form') || el.parentElement || el);
    const text = (scope.textContent || '').toLowerCase();
    return text.includes('tts') && (text.includes('voice') || text.includes('聲音') || text.includes('文字轉語音'));
  }

  function patchVoiceSelectElement(el, voices, selectedVoice) {
    if (!looksLikeTtsVoiceSelect(el)) return false;
    if (!voices || voices.length === 0) return false;

    const currentOptions = Array.from(el.options || []).map((o) => o.value);
    const expected = voices.map((v) => v.id);
    const isSame =
      currentOptions.length === expected.length &&
      currentOptions.every((v, idx) => v === expected[idx]);

    if (!isSame) {
      while (el.options.length > 0) el.remove(0);
      for (const v of voices) {
        const opt = document.createElement('option');
        opt.value = v.id;
        opt.textContent = v.name || v.id;
        el.appendChild(opt);
      }
    }

    if (selectedVoice && expected.includes(selectedVoice)) {
      el.value = selectedVoice;
    }

    if (el.disabled) el.disabled = false;
    el.removeAttribute('disabled');

    if (!el.dataset.sentenceStreamVoicePatched) {
      el.dataset.sentenceStreamVoicePatched = '1';
      el.addEventListener('change', async () => {
        try {
          await updateVoiceInConfig(el.value);
          log('voice updated via patched select:', el.value);
        } catch (err) {
          console.warn(LOG_PREFIX, 'failed to update voice from patched select', err);
        }
      });
    }
    return true;
  }

  function isElementVisible(el) {
    if (!el) return false;
    if (el.id === 'sentence-stream-floating-voice-panel') return false;
    if (el.closest && el.closest('#sentence-stream-floating-voice-panel')) return false;
    const style = window.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden') return false;
    return el.getClientRects && el.getClientRects().length > 0;
  }

  function isAudioSettingsVisible() {
    const roots = Array.from(
      document.querySelectorAll('dialog,[role="dialog"],.modal,section,main,form')
    ).filter(isElementVisible);

    const candidates = roots.length ? roots : [document.body];
    for (const root of candidates) {
      const text = (root.innerText || '').toLowerCase();
      const hasTts =
        text.includes('文字轉語音') ||
        text.includes('text-to-speech') ||
        text.includes('tts');
      const hasVoice =
        text.includes('聲音') ||
        text.includes('voice');
      const hasStt =
        text.includes('語音轉文字') ||
        text.includes('speech-to-text') ||
        text.includes('stt');
      // Require settings-context signals to avoid false positives in chat page.
      if (hasTts && hasVoice && hasStt) {
        return true;
      }
    }
    return false;
  }

  function findVoiceRowContainer() {
    const selectors = ['label', 'div', 'span', 'p', 'h3', 'h4'];
    for (const sel of selectors) {
      const nodes = document.querySelectorAll(sel);
      for (const n of nodes) {
        const t = (n.textContent || '').trim().toLowerCase();
        if (!t) continue;
        if (
          t.includes('文字轉語音') && t.includes('聲音') ||
          t.includes('tts') && t.includes('voice') ||
          t.includes('text-to-speech') && t.includes('voice')
        ) {
          return n.closest('div,section,form') || n.parentElement || n;
        }
      }
    }
    return null;
  }

  function ensureInlineVoiceSelector(container, voices, selectedVoice) {
    if (!container || !voices || voices.length === 0) return false;
    let wrapper = container.querySelector('#sentence-stream-inline-voice-wrapper');
    let select = container.querySelector('#sentence-stream-inline-voice');
    if (!wrapper) {
      wrapper = document.createElement('div');
      wrapper.id = 'sentence-stream-inline-voice-wrapper';
      wrapper.style.cssText = [
        'margin-top:8px',
        'padding:8px',
        'border:1px solid rgba(148,163,184,.35)',
        'border-radius:8px',
        'background:rgba(2,6,23,.03)'
      ].join(';');
      container.appendChild(wrapper);
    }
    if (!select) {
      const title = document.createElement('div');
      title.textContent = 'Voice Selector (patched)';
      title.style.cssText = 'font-size:12px;opacity:.75;margin-bottom:6px;';
      wrapper.appendChild(title);

      select = document.createElement('select');
      select.id = 'sentence-stream-inline-voice';
      select.style.cssText = 'width:100%;padding:6px 8px;border-radius:6px;';
      wrapper.appendChild(select);

      select.addEventListener('change', async () => {
        try {
          await updateVoiceInConfig(select.value);
          log('voice updated via inline selector:', select.value);
        } catch (err) {
          console.warn(LOG_PREFIX, 'inline voice update failed', err);
        }
      });
    }

    const currentOptions = Array.from(select.options || []).map((o) => o.value);
    const expected = voices.map((v) => v.id);
    const isSame =
      currentOptions.length === expected.length &&
      currentOptions.every((v, idx) => v === expected[idx]);
    if (!isSame) {
      while (select.options.length > 0) select.remove(0);
      for (const v of voices) {
        const opt = document.createElement('option');
        opt.value = v.id;
        opt.textContent = v.name || v.id;
        select.appendChild(opt);
      }
    }
    if (selectedVoice && expected.includes(selectedVoice)) {
      select.value = selectedVoice;
    }
    return true;
  }

  function ensureFloatingVoiceSelector(voices, selectedVoice) {
    if (!voices || voices.length === 0) return false;
    let panel = document.getElementById('sentence-stream-floating-voice-panel');
    let select = document.getElementById('sentence-stream-floating-voice');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'sentence-stream-floating-voice-panel';
      panel.style.cssText = [
        'position:fixed',
        'right:16px',
        'bottom:16px',
        'z-index:99998',
        'padding:10px',
        'border-radius:10px',
        'background:rgba(15,23,42,.92)',
        'border:1px solid rgba(148,163,184,.45)',
        'color:#fff',
        'width:260px',
        'box-shadow:0 10px 24px rgba(0,0,0,.35)',
      ].join(';');
      const title = document.createElement('div');
      title.textContent = 'TTS Voice (patched)';
      title.style.cssText = 'font-size:12px;opacity:.85;margin-bottom:8px;';
      panel.appendChild(title);

      const controlsRow = document.createElement('div');
      controlsRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px 12px;font-size:12px;opacity:.9;margin-bottom:8px;';

      const modeRow = document.createElement('label');
      modeRow.style.cssText = 'display:flex;align-items:center;gap:6px;cursor:pointer;';
      const modeCheckbox = document.createElement('input');
      modeCheckbox.type = 'checkbox';
      modeCheckbox.id = 'sentence-stream-floating-voice-pin';
      modeCheckbox.checked = !!voicePatchState.pinMode;
      const modeText = document.createElement('span');
      modeText.id = 'sentence-stream-floating-voice-mode-text';
      modeText.textContent = voicePatchState.pinMode ? 'Always show' : 'Auto-hide';
      modeRow.appendChild(modeCheckbox);
      modeRow.appendChild(modeText);

      const autoPlayRow = document.createElement('label');
      autoPlayRow.style.cssText = 'display:flex;align-items:center;gap:6px;cursor:pointer;';
      const autoPlayCheckbox = document.createElement('input');
      autoPlayCheckbox.type = 'checkbox';
      autoPlayCheckbox.id = 'sentence-stream-floating-voice-autoplay';
      autoPlayCheckbox.checked = !!voicePatchState.autoPlayEnabled;
      const autoPlayText = document.createElement('span');
      autoPlayText.id = 'sentence-stream-floating-voice-autoplay-text';
      autoPlayText.textContent = 'Auto-play';
      autoPlayRow.appendChild(autoPlayCheckbox);
      autoPlayRow.appendChild(autoPlayText);

      controlsRow.appendChild(modeRow);
      controlsRow.appendChild(autoPlayRow);
      panel.appendChild(controlsRow);

      const currentText = document.createElement('div');
      currentText.id = 'sentence-stream-floating-voice-current';
      currentText.style.cssText = 'font-size:12px;color:#e2e8f0;margin-bottom:6px;';
      currentText.textContent = 'Current: -';
      panel.appendChild(currentText);

      modeCheckbox.addEventListener('change', () => {
        voicePatchState.pinMode = !!modeCheckbox.checked;
        localStorage.setItem(
          'sentenceStreamVoicePanelMode',
          voicePatchState.pinMode ? 'pinned' : 'auto'
        );
        modeText.textContent = voicePatchState.pinMode ? 'Always show' : 'Auto-hide';
      });

      autoPlayCheckbox.addEventListener('change', () => {
        voicePatchState.autoPlayEnabled = !!autoPlayCheckbox.checked;
        localStorage.setItem(
          'sentenceStreamAutoPlay',
          voicePatchState.autoPlayEnabled ? 'enabled' : 'disabled'
        );
      });

      select = document.createElement('select');
      select.id = 'sentence-stream-floating-voice';
      select.style.cssText = [
        'width:100%',
        'padding:6px 8px',
        'border-radius:6px',
        'border:1px solid #94a3b8',
        'background:#0f172a',
        'color:#f8fafc',
        'font-weight:600',
      ].join(';');
      panel.appendChild(select);
      document.body.appendChild(panel);
      select.addEventListener('change', async () => {
        try {
          await updateVoiceInConfig(select.value);
          const currentEl = document.getElementById('sentence-stream-floating-voice-current');
          if (currentEl) currentEl.textContent = `Current: ${select.value}`;
          log('voice updated via floating selector:', select.value);
        } catch (err) {
          console.warn(LOG_PREFIX, 'floating voice update failed', err);
        }
      });
    }

    const currentOptions = Array.from(select.options || []).map((o) => o.value);
    const expected = voices.map((v) => v.id);
    const isSame =
      currentOptions.length === expected.length &&
      currentOptions.every((v, idx) => v === expected[idx]);
    if (!isSame) {
      while (select.options.length > 0) select.remove(0);
      for (const v of voices) {
        const opt = document.createElement('option');
        opt.value = v.id;
        opt.textContent = v.name || v.id;
        select.appendChild(opt);
      }
    }
    if (selectedVoice && expected.includes(selectedVoice)) {
      select.value = selectedVoice;
    }
    const currentEl = document.getElementById('sentence-stream-floating-voice-current');
    if (currentEl) {
      currentEl.textContent = `Current: ${select.value || selectedVoice || '-'}`;
    }
    return true;
  }

  function hideFloatingVoiceSelector() {
    const panel = document.getElementById('sentence-stream-floating-voice-panel');
    if (panel && !voicePatchState.pinMode) {
      panel.style.display = 'none';
    }
  }

  async function patchTtsVoiceSelects() {
    const now = Date.now();
    if (now - voicePatchState.lastPatchAt < 1200) return;
    if (!isAudioSettingsVisible()) {
      hideFloatingVoiceSelector();
      return;
    }
    voicePatchState.lastPatchAt = now;
    try {
      const [config, voices] = await Promise.all([
        fetchAudioConfig(),
        fetchVoices()
      ]);
      voicePatchState.config = config;
      voicePatchState.voices = voices;

      const selectedVoice = (((config || {}).tts || {}).VOICE || '').trim();
      const selects = Array.from(document.querySelectorAll('select'));
      let patchedCount = 0;
      for (const sel of selects) {
        if (patchVoiceSelectElement(sel, voices, selectedVoice)) patchedCount++;
      }
      const rowContainer = findVoiceRowContainer();
      if (ensureInlineVoiceSelector(rowContainer, voices, selectedVoice)) {
        patchedCount++;
      }
      if (ensureFloatingVoiceSelector(voices, selectedVoice)) {
        patchedCount++;
      }
      const panel = document.getElementById('sentence-stream-floating-voice-panel');
      if (panel) panel.style.display = '';
      if (patchedCount > 0) {
        log('patched TTS voice selects:', patchedCount, 'selected=', selectedVoice);
      }
    } catch (err) {
      console.warn(LOG_PREFIX, 'patchTtsVoiceSelects failed:', err);
    }
  }

  function ensureAudio() {
    if (state.audio) return state.audio;
    state.audio = new Audio();
    state.audio.onended = playNext;
    state.audio.onerror = function () {
      playNext();
    };
    return state.audio;
  }

  function stopPlayback() {
    if (state.controller) {
      try {
        state.controller.abort();
      } catch (_) {}
    }
    state.controller = null;
    state.streamDone = false;
    state.activeMessageId = null;
    state.queue = [];

    if (state.audio) {
      try {
        state.audio.pause();
      } catch (_) {}
      state.audio.removeAttribute('src');
      try {
        state.audio.load();
      } catch (_) {}
    }

    for (const url of state.urls) {
      try {
        URL.revokeObjectURL(url);
      } catch (_) {}
    }
    state.urls = [];
  }

  function playNext() {
    const audio = ensureAudio();
    if (!state.queue.length) {
      if (state.streamDone) {
        stopPlayback();
      }
      return;
    }

    const nextUrl = state.queue.shift();
    audio.src = nextUrl;
    audio
      .play()
      .catch((err) => {
        console.warn(LOG_PREFIX, 'audio.play failed:', err);
        playNext();
      });
  }

  function b64ToBlobUrl(base64, mime) {
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime || 'audio/mpeg' });
    const url = URL.createObjectURL(blob);
    state.urls.push(url);
    return url;
  }

  function extractMessageText(messageId, btn) {
    const byId = [
      document.getElementById(`message-${messageId}`),
      document.querySelector(`[data-message-id="${messageId}"]`),
      btn.closest(`#message-${messageId}`),
      btn.closest('[id^="message-"]'),
      btn.closest('.group')
    ].filter(Boolean);

    for (const node of byId) {
      const markdown = node.querySelector('.markdown-prose, .markdown-prose-sm, .markdown-prose-xs');
      const candidate = (markdown ? markdown.innerText : node.innerText || '').trim();
      if (candidate && candidate.length > 2) {
        return candidate;
      }
    }

    return '';
  }

  function showStreamError(message) {
    const text = `${LOG_PREFIX} stream failed: ${message}`;
    console.warn(text);
    const prev = document.getElementById('sentence-stream-mvp-error');
    if (prev) prev.remove();
    const el = document.createElement('div');
    el.id = 'sentence-stream-mvp-error';
    el.textContent = text;
    el.style.cssText = [
      'position:fixed',
      'left:16px',
      'right:16px',
      'bottom:16px',
      'z-index:99999',
      'padding:10px 12px',
      'border-radius:8px',
      'background:#7f1d1d',
      'color:#fff',
      'font-size:12px',
      'font-family:monospace',
      'box-shadow:0 8px 24px rgba(0,0,0,.35)',
    ].join(';');
    document.body.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 6000);
  }

  function isAbortLikeError(err) {
    if (!err) return false;
    const msg = String(err && err.message ? err.message : err).toLowerCase();
    return (
      msg.includes('aborted') ||
      msg.includes('aborterror') ||
      msg.includes('bodystreambuffer was aborted') ||
      msg.includes('the user aborted a request')
    );
  }

  function fallbackClick(btn) {
    if (!btn) return;
    btn.dataset.sentenceStreamBypass = '1';
    try {
      btn.click();
    } finally {
      setTimeout(() => {
        delete btn.dataset.sentenceStreamBypass;
      }, 0);
    }
  }

  async function streamSpeech(messageId, text) {
    const token = localStorage.getItem('token');
    if (!token) {
      throw new Error('No auth token in localStorage.token');
    }

    const controller = new AbortController();
    state.controller = controller;
    state.activeMessageId = messageId;
    state.streamDone = false;

    const res = await fetch('/api/v1/audio/speech/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ input: text }),
      signal: controller.signal,
      credentials: 'include'
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`stream endpoint failed: ${res.status} ${body}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const messages = buffer.split('\n\n');
      buffer = messages.pop() || '';

      for (const msg of messages) {
        const lines = msg.split('\n');
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const payload = line.slice(6);
          let data;
          try {
            data = JSON.parse(payload);
          } catch (_) {
            continue;
          }

          if (data.type === 'chunk' && data.audio) {
            const url = b64ToBlobUrl(data.audio, data.audio_content_type || 'audio/wav');
            state.queue.push(url);
            if (ensureAudio().paused && state.queue.length === 1) {
              playNext();
            }
          } else if (data.type === 'done') {
            state.streamDone = true;
            if (state.queue.length === 0 && ensureAudio().paused) {
              stopPlayback();
            }
          } else if (data.type === 'error') {
            throw new Error(data.error || 'stream error');
          }
        }
      }
    }

    state.streamDone = true;
    if (state.queue.length === 0 && ensureAudio().paused) {
      stopPlayback();
    }
  }

  async function handleSpeakClick(btn, event) {
    const id = (btn.id || '').replace('speak-button-', '').trim();
    if (!id) {
      return;
    }

    if (state.activeMessageId === id) {
      stopPlayback();
      return;
    }

    const text = extractMessageText(id, btn);
    if (!text) {
      throw new Error('Cannot extract message text from DOM');
    }

    stopPlayback();
    await streamSpeech(id, text);
  }

  function clickHandler(event) {
    const target = event.target;
    if (!target || !(target instanceof Element)) return;

    const btn = target.closest('button[id^="speak-button-"]');
    if (!btn) return;

    if (btn.dataset.sentenceStreamBypass === '1') return;

    // Disable auto-triggered TTS playback after message generation.
    // Only allow trusted user clicks to start playback.
    if (!event.isTrusted && !voicePatchState.autoPlayEnabled) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();

    handleSpeakClick(btn, event).catch((err) => {
      stopPlayback();
      if (isAbortLikeError(err)) {
        return;
      }
      showStreamError(err && err.message ? err.message : String(err));
      fallbackClick(btn);
    });
  }

  document.addEventListener('click', clickHandler, true);
  const observer = new MutationObserver(() => {
    patchTtsVoiceSelects();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  setInterval(() => {
    patchTtsVoiceSelects();
  }, 8000);
  patchTtsVoiceSelects();

  window.__openWebuiSentenceStreamMvp = {
    stop: stopPlayback
  };
  log('loaded');
})();
