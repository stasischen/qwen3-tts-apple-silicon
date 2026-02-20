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

  function log(...args) {
    console.log(LOG_PREFIX, ...args);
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

    event.preventDefault();
    event.stopImmediatePropagation();

    handleSpeakClick(btn, event).catch((err) => {
      stopPlayback();
      showStreamError(err && err.message ? err.message : String(err));
      fallbackClick(btn);
    });
  }

  document.addEventListener('click', clickHandler, true);
  window.__openWebuiSentenceStreamMvp = {
    stop: stopPlayback
  };
  log('loaded');
})();
