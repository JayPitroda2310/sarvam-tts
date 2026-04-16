/* =========================================================
   Sarvam TTS — app.js
   Wires up every control and calls the Sarvam AI REST API.
   ========================================================= */

(() => {
  'use strict';

  /* ── DOM refs ─────────────────────────────────────────── */
  const apiKeyEl        = document.getElementById('api-key');
  const toggleKeyBtn    = document.getElementById('toggle-key');
  const eyeIcon         = document.getElementById('eye-icon');
  const textInput       = document.getElementById('text-input');
  const charCount       = document.getElementById('char-count');
  const langSelect      = document.getElementById('language');
  const voiceSelect     = document.getElementById('voice');
  const modelSelect     = document.getElementById('model');
  const sampleRateEl    = document.getElementById('sample-rate');
  const paceSlider      = document.getElementById('pace');
  const paceVal         = document.getElementById('pace-val');
  const tempSlider      = document.getElementById('temperature');
  const tempVal         = document.getElementById('temperature-val');
  const generateBtn     = document.getElementById('generate-btn');
  const btnInner        = document.getElementById('btn-inner');
  const statusBox       = document.getElementById('status-box');
  const audioWrapper    = document.getElementById('audio-player-wrapper');
  const audioPlayer     = document.getElementById('audio-player');
  const downloadBtn     = document.getElementById('download-btn');
  const copyBtn         = document.getElementById('copy-btn');
  const codeContent     = document.getElementById('code-content');

  /* ── API endpoints ────────────────────────────────────── */
  // Proxy routes served by server.js → avoids CORS when calling api.sarvam.ai
  // If loaded directly from the filesystem (file:// protocol), point to localhost:8080 explicitly
  const TTS_URL = window.location.protocol === 'file:' 
    ? 'http://localhost:8080/proxy/tts' 
    : '/proxy/tts';

  /* ── State ────────────────────────────────────────────── */
  let lastAudioBlob = null;

  /* ── Character counter ────────────────────────────────── */
  textInput.addEventListener('input', () => {
    const n = textInput.value.length;
    charCount.textContent = `${n} / 2500`;
    charCount.style.color = n > 2200 ? '#f87171' : '';
  });

  /* ── Slider live values ───────────────────────────────── */
  paceSlider.addEventListener('input', () => {
    paceVal.textContent = parseFloat(paceSlider.value).toFixed(1);
  });
  tempSlider.addEventListener('input', () => {
    tempVal.textContent = parseFloat(tempSlider.value).toFixed(2);
  });

  /* ── API key visibility toggle ────────────────────────── */
  toggleKeyBtn.addEventListener('click', () => {
    const isPassword = apiKeyEl.type === 'password';
    apiKeyEl.type = isPassword ? 'text' : 'password';
    eyeIcon.innerHTML = isPassword
      ? /* eye-off */
        `<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
         <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
         <line x1="1" y1="1" x2="23" y2="23"/>`
      : /* eye */
        `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
         <circle cx="12" cy="12" r="3"/>`;
  });

  /* ── Status helpers ───────────────────────────────────── */
  function setStatus(msg, type = '') {
    statusBox.textContent = msg;
    statusBox.className = 'status-box' + (type ? ` ${type}` : '');
  }

  function clearStatus() {
    statusBox.textContent = '';
    statusBox.className = 'status-box';
  }

  /* ── Button loading state ─────────────────────────────── */
  function setBusy(busy) {
    generateBtn.disabled = busy;
    generateBtn.classList.toggle('loading', busy);
    btnInner.innerHTML = busy
      ? `<svg class="btn-icon-svg spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
           <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
         </svg> Generating…`
      : `<svg class="btn-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
             xmlns="http://www.w3.org/2000/svg">
           <polygon points="5 3 19 12 5 21 5 3"/>
         </svg> Generate Speech`;
  }

  /* ── Spinner keyframe (injected once) ─────────────────── */
  const styleTag = document.createElement('style');
  styleTag.textContent = `
    @keyframes spin { to { transform: rotate(360deg); } }
    .spin { animation: spin 0.8s linear infinite; transform-origin: center; }
  `;
  document.head.appendChild(styleTag);



  /* ── Code snippet generator ───────────────────────────── */
  function buildSnippet(text, lang, voice, model, sampleRate, pace, temp) {
    return `// Sarvam AI — Text to Speech (Bulbul)
// docs: https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert

const response = await fetch('https://api.sarvam.ai/text-to-speech', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'api-subscription-key': '<YOUR_API_KEY>',
  },
  body: JSON.stringify({
    inputs:              [${JSON.stringify(text)}],
    target_language_code: ${JSON.stringify(lang)},
    speaker:             ${JSON.stringify(voice)},
    model:               ${JSON.stringify(model)},
    speech_sample_rate:  ${sampleRate},
    pace:                ${pace},
    enable_preprocessing: true,
    audio_format:        'wav',
  }),
});

const { audios } = await response.json();
// audios[0] is a base-64 encoded WAV string
const audioBytes = Uint8Array.from(atob(audios[0]), c => c.charCodeAt(0));
const blob = new Blob([audioBytes], { type: 'audio/wav' });
const url  = URL.createObjectURL(blob);

const audio = new Audio(url);
audio.play();`;
  }

  /* ── Main generate handler ────────────────────────────── */
  generateBtn.addEventListener('click', async () => {
    clearStatus();

    const apiKey = apiKeyEl.value.trim();
    const text   = textInput.value.trim();

    if (!apiKey) { setStatus('⚠ Please enter your Sarvam AI API key.', 'error'); return; }
    if (!text)   { setStatus('⚠ Please enter some text to convert.', 'error'); return; }
    if (text.length > 2500) { setStatus('⚠ Text exceeds 2500 characters.', 'error'); return; }

    setBusy(true);
    audioWrapper.style.display  = 'none';
    lastAudioBlob = null;

    try {
      /* Chunk text to < 500 length blocks to satisfy limits */
      const chunks = [];
      const sentences = text.match(/[^.!?]+(?:[.!?]+[\s]*|$)|[^.!?]+$/g) || [text];
      let curr = '';
      for (const sent of sentences) {
        if ((curr + sent).length <= 480) {
          curr += sent;
        } else {
          if (curr) chunks.push(curr.trim());
          if (sent.length > 480) {
            let words = sent.split(/\s+/);
            let tw = '';
            for (const w of words) {
              if ((tw + ' ' + w).length <= 480) tw += (tw ? ' ' : '') + w;
              else { if (tw) chunks.push(tw.trim()); tw = w; }
            }
            curr = tw;
          } else curr = sent;
        }
      }
      if (curr) chunks.push(curr.trim());

      const allAudioBuffers = [];

      for (let i = 0; i < chunks.length; i++) {
        const chunkText = chunks[i];
        if (chunks.length > 1) {
          setStatus(`🔊 Generating speech (Part ${i + 1} of ${chunks.length})…`, 'loading');
        } else {
          setStatus('🔊 Generating speech…', 'loading');
        }

        const ttsBody = {
          inputs:               [chunkText],
          target_language_code: langSelect.value,
          speaker:              voiceSelect.value,
          model:                modelSelect.value,
          speech_sample_rate:   parseInt(sampleRateEl.value, 10),
          pace:                 parseFloat(paceSlider.value),
          enable_preprocessing: true,
          audio_format:         'wav',
        };

        let ttsRes;
        try {
          // Attempt the proxy endpoint (handles CORS and avoids browser strictness policies if running via server)
          ttsRes = await fetch(TTS_URL, {
            method:  'POST',
            headers: {
              'Content-Type':          'application/json',
              'api-subscription-key':  apiKey,
            },
            body: JSON.stringify(ttsBody),
          });
          
          if (ttsRes.status === 502) {
             throw new Error('Proxy error (502) - falling back to direct API');
          }
        } catch (e) {
          console.warn('[Sarvam TTS] Proxy fetch failed. Attempting direct API fetch. Error:', e.message);
          try {
             ttsRes = await fetch('https://api.sarvam.ai/text-to-speech', {
              method:  'POST',
              headers: {
                'Content-Type':          'application/json',
                'api-subscription-key':  apiKey,
              },
              body: JSON.stringify(ttsBody),
            });
          } catch (directError) {
             throw new Error('Network Error: Failed to fetch from API. Please ensure you are connected to the internet, disable strict ad-blockers, or start the local proxy via `node server.js` and use `http://localhost:8080`.');
          }
        }

        if (!ttsRes.ok) {
          const errData = await ttsRes.json().catch(() => ({}));
          const errMsg = errData.message || (errData.error && errData.error.message) || `API error ${ttsRes.status}: ${ttsRes.statusText}`;
          throw new Error(errMsg);
        }

        const ttsData = await ttsRes.json();
        if (!ttsData.audios || !ttsData.audios[0]) {
          throw new Error('No audio returned from the API. Check your API key and inputs.');
        }

        const b64    = ttsData.audios[0];
        const binary = atob(b64);
        const bytes  = new Uint8Array(binary.length);
        for (let j = 0; j < binary.length; j++) bytes[j] = binary.charCodeAt(j);
        
        allAudioBuffers.push(bytes);
      }

      /* Stitch WAV buffers */
      let totalAudioBytes = 0;
      for (let i = 0; i < allAudioBuffers.length; i++) {
        if (i === 0) totalAudioBytes += allAudioBuffers[i].length;
        else totalAudioBytes += (allAudioBuffers[i].length - 44);
      }
      
      const combined = new Uint8Array(totalAudioBytes);
      let offset = 0;
      for (let i = 0; i < allAudioBuffers.length; i++) {
        const b = allAudioBuffers[i];
        if (i === 0) {
          combined.set(b, 0);
          offset += b.length;
        } else {
          combined.set(b.slice(44), offset);
          offset += (b.length - 44);
        }
      }
      
      // Update WAV header payload lengths
      const view = new DataView(combined.buffer);
      view.setUint32(4, totalAudioBytes - 8, true);
      view.setUint32(40, totalAudioBytes - 44, true);

      lastAudioBlob = new Blob([combined], { type: 'audio/wav' });
      const url = URL.createObjectURL(lastAudioBlob);

      audioPlayer.src = url;
      audioWrapper.style.display = 'block';
      audioPlayer.play().catch(() => {});  // autoplay if allowed

      /* 4 – Update code snippet */
      codeContent.textContent = buildSnippet(
        text,
        langSelect.value,
        voiceSelect.value,
        modelSelect.value,
        parseInt(sampleRateEl.value, 10),
        parseFloat(paceSlider.value),
        parseFloat(tempSlider.value),
      );

      setStatus('✓ Speech generated successfully.', 'success');

    } catch (err) {
      console.error('[Sarvam TTS]', err);
      setStatus(`✗ ${err.message}`, 'error');
    } finally {
      setBusy(false);
    }
  });

  /* ── Download ─────────────────────────────────────────── */
  downloadBtn.addEventListener('click', () => {
    if (!lastAudioBlob) return;
    const a   = document.createElement('a');
    a.href    = URL.createObjectURL(lastAudioBlob);
    a.download= `sarvam-tts-${langSelect.value}-${voiceSelect.value}.wav`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  /* ── Copy code snippet ────────────────────────────────── */
  copyBtn.addEventListener('click', async () => {
    const code = codeContent.textContent;
    if (!code || code.startsWith('//')) {
      try {
        await navigator.clipboard.writeText(code);
        flashCopy();
      } catch {
        fallbackCopy(code);
      }
    } else {
      try {
        await navigator.clipboard.writeText(code);
      } catch {
        fallbackCopy(code);
      }
      flashCopy();
    }
  });

  function flashCopy() {
    const orig = copyBtn.innerHTML;
    copyBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
        stroke-linecap="round" stroke-linejoin="round" width="14" height="14">
        <polyline points="20 6 9 17 4 12"/>
      </svg> Copied!`;
    copyBtn.style.color = 'var(--cyan)';
    setTimeout(() => {
      copyBtn.innerHTML = orig;
      copyBtn.style.color = '';
    }, 1800);
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }

  /* ── Restore saved API key from sessionStorage ────────── */
  const savedKey = sessionStorage.getItem('sarvam_api_key');
  if (savedKey) apiKeyEl.value = savedKey;

  apiKeyEl.addEventListener('change', () => {
    if (apiKeyEl.value.trim()) sessionStorage.setItem('sarvam_api_key', apiKeyEl.value.trim());
  });

})();
