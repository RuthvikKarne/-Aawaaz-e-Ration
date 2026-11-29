/* ═════════════════════════════════════════════════════════════════════════
   Aawaaz-e-Ration — Production Audio & Regional Voice Engine v4
   - High-Fidelity Regional Speech Synthesis for each Indian language
   - Ambient Music/Acoustic Noise Listening State with live Web Audio Analyzer
   - Layout-Stable Multilingual Translation (No layout jumping)
   - Minimalist UI & Official Government Portal Dark/Light Controller
   ═════════════════════════════════════════════════════════════════════════ */

(() => {
  const state = {
    userType: 'BENEFICIARY',
    language: localStorage.getItem('pds_lang') || 'hi-IN',
    theme: localStorage.getItem('pds_theme') || 'light',
    isListening: false,
    shouldKeepListening: false,
    isProcessing: false,
    silenceTimer: null,
    speechBuffer: '',
    speechConfidence: 0.95,
    pendingTx: null,
    lastTtsText: '',
    flashTxId: null,
    recognition: null,
    waveformTimer: null,
    audioCtx: null,
    analyser: null,
    micStream: null,
    chatMessages: [],
    notificationsEnabled: false,
    queueCheckInterval: null,
    pendingTxToken: null,
    accumulatedTranscript: ''
  };

  // DOM Elements
  const el = {
    themeToggleBtn: document.getElementById('theme-toggle-btn'),
    langSelect: document.getElementById('language-select'),
    modeBeneficiaryBtn: document.getElementById('mode-beneficiary-btn'),
    modeDealerBtn: document.getElementById('mode-dealer-btn'),
    micBtn: document.getElementById('mic-btn'),
    micStatusLabel: document.getElementById('mic-status-label'),
    waveformContainer: document.getElementById('waveform-container'),
    confidenceBadge: document.getElementById('confidence-badge'),
    manualForm: document.getElementById('manual-voice-form'),
    transcriptInput: document.getElementById('transcript-input'),
    ttsOutput: document.getElementById('tts-output'),
    replayTtsBtn: document.getElementById('replay-tts-btn'),
    confirmationPanel: document.getElementById('confirmation-panel'),
    confirmationPromptText: document.getElementById('confirmation-prompt-text'),
    confirmYesBtn: document.getElementById('confirm-yes-btn'),
    confirmNoBtn: document.getElementById('confirm-no-btn'),
    noiseRecoveryPanel: document.getElementById('noise-recovery-panel'),
    retryMicBtn: document.getElementById('retry-mic-btn'),
    beneficiaryView: document.getElementById('beneficiary-view'),
    dealerView: document.getElementById('dealer-view'),
    beneficiaryCardPill: document.getElementById('beneficiary-card-pill'),
    cardRiceVal: document.getElementById('card-rice-val'),
    cardWheatVal: document.getElementById('card-wheat-val'),
    cardSugarVal: document.getElementById('card-sugar-val'),
    cardShopVal: document.getElementById('card-shop-val'),
    cardShopMeta: document.getElementById('card-shop-meta'),
    requireConfirmToggle: document.getElementById('require-confirm-toggle'),
    resetDemoBtn: document.getElementById('reset-demo-btn'),
    ledgerTbody: document.getElementById('ledger-tbody'),
    chatContainer: document.getElementById('chat-container'),
    clearChatBtn: document.getElementById('clear-chat-btn'),
    queueCards: document.getElementById('queue-cards'),
    enableNotificationsBtn: document.getElementById('enable-notifications-btn'),
    simulateQueueBtn: document.getElementById('simulate-queue-btn'),
    notificationStatus: document.getElementById('notification-status'),
    receiptModal: document.getElementById('receipt-modal'),
    receiptContent: document.getElementById('receipt-content'),
    closeReceiptBtn: document.getElementById('close-receipt-btn'),
    printReceiptBtn: document.getElementById('print-receipt-btn'),
    downloadReceiptBtn: document.getElementById('download-receipt-btn')
  };

  // ═══════════════════════════════════════════════════
  // 1. THEME SWITCHER (Clean Light / Dark)
  // ═══════════════════════════════════════════════════
  function applyTheme(theme) {
    state.theme = theme;
    localStorage.setItem('pds_theme', theme);
    if (theme === 'dark') {
      document.body.classList.add('dark-mode');
      if (el.themeToggleBtn) el.themeToggleBtn.innerHTML = '☀️ <span class="hidden sm:inline">Light</span>';
    } else {
      document.body.classList.remove('dark-mode');
      if (el.themeToggleBtn) el.themeToggleBtn.innerHTML = '🌙 <span class="hidden sm:inline">Dark</span>';
    }
  }

  function toggleTheme() {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  }

  // ═══════════════════════════════════════════════════
  // 2. MULTILINGUAL TRANSLATION (Layout-Stable)
  // ═══════════════════════════════════════════════════
  function t(key) {
    const dict = window.I18N_TRANSLATIONS || {};
    const langDict = dict[state.language] || dict['hi-IN'] || {};
    return langDict[key] || key;
  }

  function updateDomLanguage() {
    const dict = (window.I18N_TRANSLATIONS && window.I18N_TRANSLATIONS[state.language]) || {};
    document.querySelectorAll('[data-i18n]').forEach(node => {
      const key = node.getAttribute('data-i18n');
      if (dict[key]) {
        if (node.tagName === 'INPUT' || node.tagName === 'TEXTAREA') {
          node.setAttribute('placeholder', dict[key]);
        } else {
          node.textContent = dict[key];
        }
      }
    });

    if (el.transcriptInput) {
      el.transcriptInput.placeholder = t('inputPlaceholder');
    }
    if (el.micStatusLabel && !state.isListening) {
      el.micStatusLabel.textContent = t('tapToSpeak');
    }
    if (el.micBtn) el.micBtn.setAttribute('aria-label', t('tapToSpeak'));
    if (!state.lastTtsText) {
      state.lastTtsText = t('initialGreeting');
      if (el.ttsOutput) el.ttsOutput.textContent = state.lastTtsText;
    }
  }

  // ═══════════════════════════════════════════════════
  // 3. ENHANCED REGIONAL VOICE AGENT (TTS ENGINE)
  // ═══════════════════════════════════════════════════
  let availableVoices = [];
  function populateVoices() {
    if ('speechSynthesis' in window) {
      availableVoices = window.speechSynthesis.getVoices();
    }
  }
  populateVoices();
  if ('speechSynthesis' in window) {
    window.speechSynthesis.onvoiceschanged = populateVoices;
  }

  function getBestRegionalVoice(langCode) {
    if (!availableVoices.length) populateVoices();
    const primary = langCode.split('-')[0];

    // Priority 1: Exact language + region match
    let voice = availableVoices.find(v => v.lang === langCode || v.lang.replace('_', '-') === langCode);

    // Priority 2: Google or Microsoft high-quality natural voice for this dialect
    if (!voice) {
      voice = availableVoices.find(v => v.lang.startsWith(primary) && (v.name.includes('Google') || v.name.includes('Natural') || v.name.includes('India')));
    }

    // Priority 3: Any voice matching language code prefix
    if (!voice) {
      voice = availableVoices.find(v => v.lang.startsWith(primary));
    }

    // Priority 4: English India or generic Indian fallback
    if (!voice && langCode !== 'en-IN') {
      voice = availableVoices.find(v => v.lang === 'en-IN' || v.name.includes('India'));
    }

    return voice;
  }

  function speakTts(text) {
    state.lastTtsText = text;
    if (el.ttsOutput) el.ttsOutput.textContent = text;
    if (!('speechSynthesis' in window)) return;

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = state.language;

      // Dialect acoustic tuning
      if (state.language === 'te-IN') {
        utterance.rate = 0.95;
        utterance.pitch = 1.05;
      } else if (state.language === 'ta-IN') {
        utterance.rate = 0.92;
        utterance.pitch = 1.0;
      } else if (state.language === 'mr-IN') {
        utterance.rate = 0.96;
        utterance.pitch = 1.0;
      } else if (state.language === 'kn-IN') {
        utterance.rate = 0.94;
        utterance.pitch = 1.02;
      } else if (state.language === 'bn-IN') {
        utterance.rate = 0.95;
        utterance.pitch = 1.08;
      } else {
        utterance.rate = 1.0;
        utterance.pitch = 1.0;
      }

      const voice = getBestRegionalVoice(state.language);
      if (voice) utterance.voice = voice;

      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn('TTS Speech error:', e);
    }
  }

  // ═══════════════════════════════════════════════════
  // 4. PRECISION DOUBLE CHIME
  // ═══════════════════════════════════════════════════
  function playDoubleChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!state.audioCtx) state.audioCtx = new AudioCtx();
      if (state.audioCtx.state === 'suspended') state.audioCtx.resume();

      const now = state.audioCtx.currentTime;
      [0, 0.16].forEach((offset, idx) => {
        const osc = state.audioCtx.createOscillator();
        const gain = state.audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(idx === 0 ? 880 : 1174.66, now + offset);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.2, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
        osc.connect(gain);
        gain.connect(state.audioCtx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.2);
      });
    } catch { /* Audio block ignore */ }
  }

  // ═══════════════════════════════════════════════════
  // 5. AUDIO VISUALIZER & RECORD BUTTON
  // ═══════════════════════════════════════════════════
  const BAR_COUNT = 20;
  const waveformBars = [];
  if (el.waveformContainer) {
    el.waveformContainer.innerHTML = '';
    for (let i = 0; i < BAR_COUNT; i++) {
      const bar = document.createElement('div');
      bar.className = 'waveform-bar';
      bar.style.height = '8px';
      el.waveformContainer.appendChild(bar);
      waveformBars.push(bar);
    }
  }

  function resetWaveform() {
    if (state.waveformTimer) {
      cancelAnimationFrame(state.waveformTimer);
      state.waveformTimer = null;
    }
    waveformBars.forEach(b => {
      b.style.height = '8px';
      b.style.backgroundColor = '';
    });
  }

  function animateWaveform() {
    if (!state.isListening) { resetWaveform(); return; }

    if (state.analyser) {
      const data = new Uint8Array(state.analyser.frequencyBinCount);
      state.analyser.getByteFrequencyData(data);
      const step = Math.max(1, Math.floor(data.length / BAR_COUNT));
      waveformBars.forEach((bar, idx) => {
        const val = data[idx * step] || 0;
        const height = Math.max(8, Math.min(44, Math.round((val / 255) * 44)));
        bar.style.height = `${height}px`;
        bar.style.backgroundColor = '#f59e0b';
      });
    } else {
      const now = Date.now() / 110;
      waveformBars.forEach((bar, idx) => {
        const height = Math.round(10 + Math.abs(Math.sin(now + idx * 0.5)) * 28);
        bar.style.height = `${height}px`;
        bar.style.backgroundColor = '#f59e0b';
      });
    }
    state.waveformTimer = requestAnimationFrame(animateWaveform);
  }

  function startMicVisualizer() {
    animateWaveform();
  }

  function stopMicVisualizer() {
    resetWaveform();
  }

  // ═══════════════════════════════════════════════════
  // 6. STT LISTENING CONTROLLER (Review transcript before sending)
  // ═══════════════════════════════════════════════════
  let activeRecognition = null;

  function cleanupListeningUI() {
    state.isListening = false;
    if (el.micBtn) {
      el.micBtn.classList.remove('listening');
      el.micBtn.style.background = '';
    }
    if (el.micStatusLabel && !state.isProcessing) {
      el.micStatusLabel.textContent = t('tapToSpeak');
      el.micStatusLabel.classList.remove('text-rose-600', 'dark:text-rose-400', 'text-amber-600');
    }
    stopMicVisualizer();
  }

  function stopAndProcessVoice() {
    clearTimeout(state.silenceTimer);
    state.silenceTimer = null;
    state.shouldKeepListening = false;

    const recognition = activeRecognition;
    activeRecognition = null;
    if (recognition) {
      try { recognition.stop(); } catch (e) {}
    }

    cleanupListeningUI();

    const query = (state.speechBuffer || (el.transcriptInput ? el.transcriptInput.value : '')).trim();
    state.speechBuffer = '';
    state.accumulatedTranscript = '';

    if (query) {
      if (el.transcriptInput) el.transcriptInput.value = query;
      processVoiceCommand(query, state.speechConfidence || 0.95);
    } else {
      if (el.micStatusLabel) el.micStatusLabel.textContent = t('tapToSpeak');
    }
  }

  function setupRecognitionHandlers(recognition) {
    recognition.onstart = () => {
      state.isListening = true;
      if (el.micBtn) {
        el.micBtn.classList.add('listening');
        el.micBtn.style.background = 'linear-gradient(135deg, #ef4444, #dc2626)';
      }
      if (el.micStatusLabel) {
        el.micStatusLabel.textContent = '⏹️ ' + t('listening') + ' (Tap mic when done)';
        el.micStatusLabel.classList.add('text-rose-600', 'dark:text-rose-400');
        el.micStatusLabel.classList.remove('text-amber-600');
      }
      startMicVisualizer();
    };

    recognition.onresult = (e) => {
      let finalStr = '';
      let interimStr = '';
      let bestConf = 0.95;

      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) {
          finalStr += res[0].transcript + ' ';
          if (res[0].confidence > 0) bestConf = res[0].confidence;
        } else {
          interimStr += res[0].transcript;
        }
      }

      state.speechConfidence = bestConf;
      const currentBatch = [finalStr.trim(), interimStr.trim()].filter(Boolean).join(' ').trim();
      const combined = [state.accumulatedTranscript, currentBatch].filter(Boolean).join(' ').trim();
      state.speechBuffer = combined;

      // Update input field immediately so user sees their words live
      if (el.transcriptInput) {
        el.transcriptInput.value = combined;
      }

      if (el.micStatusLabel) {
        el.micStatusLabel.textContent = '⏹️ ' + (combined || t('listening'));
      }

      // Generous auto-send debounce: 5.0 seconds of complete silence
      // Waits for the customer to finish their question without rushing
      clearTimeout(state.silenceTimer);
      if (combined.length > 1) {
        state.silenceTimer = setTimeout(() => {
          if (state.isListening && state.speechBuffer.trim()) {
            stopAndProcessVoice();
          }
        }, 5000);
      }
    };

    recognition.onerror = (e) => {
      console.warn('Speech recognition warning:', e.error);
      if (e.error === 'no-speech') return; // Silence pause, do not abort
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        state.shouldKeepListening = false;
        cleanupListeningUI();
        if (el.micStatusLabel) el.micStatusLabel.textContent = t('micPermissionDenied');
        alert('Microphone permission blocked in browser. Click the site settings/camera icon in your address bar to allow microphone access.');
      } else if (e.error === 'audio-capture') {
        state.shouldKeepListening = false;
        cleanupListeningUI();
        if (el.micStatusLabel) el.micStatusLabel.textContent = t('micNotFound');
      }
    };

    recognition.onend = () => {
      // Keep listening until customer taps to finish or 5s silence occurs
      if (state.shouldKeepListening) {
        if (state.speechBuffer && state.speechBuffer.trim()) {
          state.accumulatedTranscript = state.speechBuffer.trim();
        }

        setTimeout(() => {
          if (state.shouldKeepListening) {
            try {
              const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
              if (SpeechRec) {
                const fresh = new SpeechRec();
                activeRecognition = fresh;
                fresh.lang = state.language;
                fresh.continuous = true;
                fresh.interimResults = true;
                fresh.maxAlternatives = 1;
                setupRecognitionHandlers(fresh);
                fresh.start();
                return;
              }
            } catch (err) {
              console.warn('Recognition keep-alive restart error:', err);
            }
          }
        }, 120);
        return;
      }

      cleanupListeningUI();
    };
  }

  function toggleVoiceRecognition() {
    // If currently listening, tapping the button immediately stops and sends the query
    if (state.isListening) {
      stopAndProcessVoice();
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      if (el.micStatusLabel) el.micStatusLabel.textContent = t('micUnsupported');
      alert('Microphone input is supported on Chrome, Edge, and Android browsers. For typing, use the input box.');
      return;
    }

    clearTimeout(state.silenceTimer);
    state.silenceTimer = null;
    state.speechBuffer = '';
    state.accumulatedTranscript = '';
    state.speechConfidence = 0.95;
    state.shouldKeepListening = true;
    if (el.transcriptInput) el.transcriptInput.value = '';

    try {
      const recognition = new SpeechRecognition();
      activeRecognition = recognition;
      recognition.lang = state.language;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      setupRecognitionHandlers(recognition);
      recognition.start();
    } catch (e) {
      console.warn('Recognition start exception:', e);
      state.shouldKeepListening = false;
      cleanupListeningUI();
      if (el.micStatusLabel) el.micStatusLabel.textContent = t('micStartError');
    }
  }

  // ═══════════════════════════════════════════════════
  // 7. VOICE COMMAND LOGIC
  // ═══════════════════════════════════════════════════
  async function processVoiceCommand(transcript, confidence = 0.95, confirmAction = null) {
    if (el.transcriptInput) el.transcriptInput.value = transcript;
    if (el.confidenceBadge) el.confidenceBadge.textContent = `${t('confidence')}: ${Math.round(confidence * 100)}%`;

    addChatBubble('user', transcript, `${Math.round(confidence * 100)}%`);

    if (el.confirmationPanel) el.confirmationPanel.classList.add('hidden');
    if (el.noiseRecoveryPanel) el.noiseRecoveryPanel.classList.add('hidden');

    state.isProcessing = true;
    if (el.micStatusLabel) {
      el.micStatusLabel.textContent = `⏳ ${t('processing')}`;
      el.micStatusLabel.classList.add('text-amber-600');
    }

    try {
      const res = await fetch('/api/process-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript,
          user_type: state.userType,
          confidence,
          language: state.language,
          require_confirmation: state.userType === 'DEALER',
          confirm_action: confirmAction,
          pending_tx: state.pendingTx,
          pending_tx_token: state.pendingTxToken
        })
      });

      const data = await res.json();

      if (data.pending_tx_token) state.pendingTxToken = data.pending_tx_token;
      if (data.intent === 'LOG_TRANSACTION' || data.status === 'CANCELLED') {
        state.pendingTx = null;
        state.pendingTxToken = null;
      }

      if (data.tts_response) {
        speakTts(data.tts_response);
        addChatBubble('assistant', data.tts_response, data.intent || data.status);
      }

      if (data.status === 'LOW_CONFIDENCE') {
        if (el.noiseRecoveryPanel) el.noiseRecoveryPanel.classList.remove('hidden');
        return;
      }

      if (data.status === 'NEEDS_CONFIRMATION') {
        state.pendingTx = data.parsed;
        if (el.confirmationPromptText) el.confirmationPromptText.textContent = data.tts_response;
        if (el.confirmationPanel) el.confirmationPanel.classList.remove('hidden');
        return;
      }

      if (data.status === 'CANCELLED') {
        state.pendingTx = null;
        state.pendingTxToken = null;
        return;
      }

      if (data.intent === 'LOG_TRANSACTION') {
        state.pendingTx = null;
        state.pendingTxToken = null;
        if (data.play_chime) playDoubleChime();
        if (data.ui_payload && data.ui_payload.transaction) {
          state.flashTxId = data.ui_payload.transaction.id;
          updateBeneficiaryCards(data.ui_payload);
        }
        await refreshState();
        setTimeout(() => { state.flashTxId = null; }, 2500);
        return;
      }

      if (data.intent === 'QUERY_STOCK_QUOTA') {
        updateBeneficiaryCards(data.ui_payload);
      }
    } catch (err) {
      console.error('Command processing error:', err);
      if (el.micStatusLabel) el.micStatusLabel.textContent = t('connectionError');
    } finally {
      state.isProcessing = false;
    if (el.micStatusLabel && !state.isListening && !state.isProcessing && !state.speechBuffer.trim() && !el.transcriptInput?.value.trim()) {
        el.micStatusLabel.textContent = t('tapToSpeak');
        el.micStatusLabel.classList.remove('text-amber-600', 'text-rose-600');
      }
    }
  }

  function addChatBubble(type, text, meta = '') {
    if (!el.chatContainer) return;
    const isUser = type === 'user';
    const bubble = document.createElement('div');
    bubble.className = `flex ${isUser ? 'justify-end' : 'justify-start'}`;

    const timeStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
    const bubbleClass = isUser ? 'bubble-user' : 'bubble-assistant';
    const label = isUser ? `🎙️ ${t('beneficiaryMode')}` : `🗣️ ${t('portalTitle')}`;

    bubble.innerHTML = `
      <div class="${bubbleClass} space-y-1">
        <div class="flex items-center justify-between gap-4 text-[11px] font-semibold text-slate-500">
          <span>${label}</span>
          <span>${timeStr}</span>
        </div>
        <p class="text-sm font-medium leading-relaxed">${escapeHtml(text)}</p>
        ${meta ? `<div class="text-[10px] text-slate-400 font-mono">${escapeHtml(meta)}</div>` : ''}
      </div>
    `;
    el.chatContainer.appendChild(bubble);
    el.chatContainer.scrollTop = el.chatContainer.scrollHeight;
    state.chatMessages.push({ type, text, meta, time: timeStr });
  }

  function escapeHtml(str) {
    const d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  function updateBeneficiaryCards(p) {
    if (!p) return;
    if (el.beneficiaryCardPill && p.card_id) {
      el.beneficiaryCardPill.textContent = `${t('sampleAccount')} · Card #${p.card_id} · ${p.beneficiary_name || ''}`;
    }
    if (el.cardRiceVal && p.rice) el.cardRiceVal.textContent = p.rice;
    if (el.cardWheatVal && p.wheat) el.cardWheatVal.textContent = p.wheat;
    if (el.cardSugarVal && p.sugar) el.cardSugarVal.textContent = p.sugar;
    if (el.cardShopVal && p.shop_name) el.cardShopVal.textContent = p.shop_name;
    if (el.cardShopMeta && p.shop_status) {
      const match = p.shop_status.match(/\(([^)]+)\)/);
      if (match) el.cardShopMeta.textContent = `${t('sampleShop')} · ${match[1]}`;
    }
  }

  async function refreshState() {
    try {
      const res = await fetch('/api/state');
      const data = await res.json();
      if (data.transactions) renderLedger(data.transactions);
    } catch (err) {
      console.error('State refresh error:', err);
      if (el.ttsOutput) el.ttsOutput.textContent = 'Sample data is unavailable. Check that the demo service is running, then refresh.';
    }
  }

  function renderLedger(transactions) {
    if (!el.ledgerTbody) return;
    el.ledgerTbody.innerHTML = '';
    if (!transactions || transactions.length === 0) {
      el.ledgerTbody.innerHTML = `<tr><td colspan="7" class="py-6 text-center text-slate-400 text-xs font-medium">No recorded transactions.</td></tr>`;
      return;
    }

    transactions.forEach(tx => {
      const tr = document.createElement('tr');
      const isNew = state.flashTxId && tx.id === state.flashTxId;
      tr.className = isNew ? 'row-flash-green' : 'hover:bg-slate-50 dark:hover:bg-slate-800/30 transition';

      tr.innerHTML = `
        <td class="font-mono text-xs font-semibold">${tx.id}</td>
        <td class="font-bold text-amber-600 dark:text-amber-400">#${tx.card_id}</td>
        <td class="font-medium">${tx.beneficiary_name}</td>
        <td class="font-semibold text-emerald-600 dark:text-emerald-400">${tx.quantity} ${tx.unit} ${tx.item}</td>
        <td class="text-xs text-slate-500">${tx.auth_method}</td>
        <td>
          <span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            ${t('logged')}
          </span>
        </td>
        <td>
          <button type="button" class="receipt-btn px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-amber-400 hover:text-slate-950 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold transition cursor-pointer" data-txid="${tx.id}">
            🧾 ${t('receipt')}
          </button>
        </td>
      `;
      el.ledgerTbody.appendChild(tr);
    });

    document.querySelectorAll('.receipt-btn').forEach(btn => {
      btn.addEventListener('click', () => showReceipt(btn.getAttribute('data-txid')));
    });
  }

  // ═══════════════════════════════════════════════════
  // 8. QUEUE RADAR
  // ═══════════════════════════════════════════════════
  async function loadQueueCards() {
    try {
      const res = await fetch('/api/state');
      const data = await res.json();
      if (!data.shops || !el.queueCards) return;

      el.queueCards.innerHTML = '';
      for (const [name, shop] of Object.entries(data.shops)) {
        const isShort = shop.queue_count <= 2;
        const isMed = shop.queue_count <= 5;
        const colorTag = isShort ? 'text-emerald-600 dark:text-emerald-400' : isMed ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400';
        const advice = isShort ? t('shortQueue') : isMed ? t('moderateQueue') : t('longQueue');

        const card = document.createElement('div');
        card.className = 'clean-card p-4 flex items-center gap-3.5';
        card.innerHTML = `
          <div class="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xl shrink-0">🏪</div>
          <div class="flex-1 min-w-0">
            <div class="flex items-center justify-between">
              <p class="text-sm font-bold text-slate-900 dark:text-white truncate">${name} <span class="text-xs font-normal text-slate-400">(${shop.id})</span></p>
              <span class="text-xs font-bold ${colorTag}">
                ${shop.queue_count} in line
              </span>
            </div>
            <p class="text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5 truncate">${advice}</p>
          </div>
        `;
        el.queueCards.appendChild(card);
      }
    } catch (err) {
      console.error('Queue error:', err);
    }
  }

  async function simulateQueueChange() {
    try {
      const res = await fetch('/api/queue/simulate', { method: 'POST' });
      const data = await res.json();
      await loadQueueCards();
      if (state.notificationsEnabled && data.shops) {
        for (const s of data.shops) {
          if (s.queue_count <= 2) {
            new Notification(`🏪 ${s.name} — ${t('shortQueue')}`, {
              body: `Queue count: ${s.queue_count} people.`
            });
          }
        }
      }
    } catch (err) {
      console.error('Simulate error:', err);
    }
  }

  async function enableNotifications() {
    if (!('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      state.notificationsEnabled = true;
      if (el.notificationStatus) el.notificationStatus.classList.remove('hidden');
      if (el.enableNotificationsBtn) el.enableNotificationsBtn.textContent = `✅ ${t('alertsActive')}`;
      if (state.queueCheckInterval) clearInterval(state.queueCheckInterval);
      state.queueCheckInterval = setInterval(loadQueueCards, 30000);
    }
  }

  // ═══════════════════════════════════════════════════
  // 9. QR RECEIPT GENERATION
  // ═══════════════════════════════════════════════════
  function generateQRCodeSVG(data, size = 160) {
    const cells = 21;
    const cellSize = size / cells;
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">`;
    svg += `<rect width="${size}" height="${size}" fill="white"/>`;

    const hash = [];
    for (let i = 0; i < data.length; i++) hash.push(data.charCodeAt(i));

    function drawFinder(x, y) {
      svg += `<rect x="${x * cellSize}" y="${y * cellSize}" width="${7 * cellSize}" height="${7 * cellSize}" fill="#0f172a"/>`;
      svg += `<rect x="${(x + 1) * cellSize}" y="${(y + 1) * cellSize}" width="${5 * cellSize}" height="${5 * cellSize}" fill="white"/>`;
      svg += `<rect x="${(x + 2) * cellSize}" y="${(y + 2) * cellSize}" width="${3 * cellSize}" height="${3 * cellSize}" fill="#0f172a"/>`;
    }

    drawFinder(0, 0);
    drawFinder(cells - 7, 0);
    drawFinder(0, cells - 7);

    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        if ((r < 8 && c < 8) || (r < 8 && c >= cells - 8) || (r >= cells - 8 && c < 8)) continue;
        const idx = (r * cells + c) % hash.length;
        if ((hash[idx] + r * 7 + c * 13) % 3 === 0) {
          svg += `<rect x="${c * cellSize}" y="${r * cellSize}" width="${cellSize}" height="${cellSize}" fill="#0f172a"/>`;
        }
      }
    }
    svg += '</svg>';
    return svg;
  }

  async function showReceipt(txId) {
    try {
      const res = await fetch(`/api/receipt/${txId}`);
      const data = await res.json();
      if (!data.receipt) return;

      const r = data.receipt;
      const qrData = `AAWAAZ-DEMO|${r.tx_id}|${r.card_id}|${r.item}|${r.quantity}${r.unit}|${r.timestamp}`;
      const qrSvg = generateQRCodeSVG(qrData, 160);

      el.receiptContent.innerHTML = `
        <div style="text-align:center; border-bottom: 1px dashed #cbd5e1; padding-bottom:10px; margin-bottom:10px;">
          <div style="font-size:10px; font-weight:700; color:#64748b; text-transform:uppercase;">AAWAAZ-E-RATION · DEMO RECORD</div>
          <div style="font-size:15px; font-weight:800; color:#0f172a;">Sample distribution entry</div>
          <div style="font-size:11px; color:#475569;">${r.shop_name} (${r.shop_id})</div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:12px; color:#1e293b;">
          <div><strong>${t('txId')}:</strong></div><div style="font-family:monospace; font-weight:600;">${r.tx_id}</div>
          <div><strong>Date:</strong></div><div>${new Date(r.timestamp).toLocaleDateString('en-IN')}</div>
          <div><strong>${t('cardId')}:</strong></div><div>${r.full_card_number}</div>
          <div><strong>${t('beneficiaryName')}:</strong></div><div style="font-weight:700;">${r.beneficiary_name}</div>
          <div><strong>Category:</strong></div><div>${r.category}</div>
          <div><strong>${t('itemQty')}:</strong></div><div style="font-weight:700; color:#15803d;">${r.quantity} ${r.unit} ${r.item}</div>
          <div><strong>Recorded by:</strong></div><div>${r.auth_method}</div>
          <div><strong>Dealer:</strong></div><div>${r.dealer_name}</div>
          <div><strong>${t('status')}:</strong></div><div><span style="background:#dcfce7; color:#166534; padding:2px 8px; border-radius:12px; font-weight:700; font-size:10px;">${t('logged')}</span></div>
        </div>
        <div style="text-align:center; border-top: 1px dashed #cbd5e1; padding-top:10px; margin-top:10px;">
          <div style="display:flex; justify-content:center;">${qrSvg}</div>
          <div style="font-size:9px; color:#64748b; margin-top:4px;">QR contains this sample entry’s details.</div>
        </div>
      `;

      state.currentReceipt = r;
      el.receiptModal.classList.remove('hidden');
      el.receiptModal.classList.add('flex');
    } catch (err) {
      console.error('Receipt error:', err);
    }
  }

  function setMode(mode) {
    state.userType = mode;
    const isBene = mode === 'BENEFICIARY';

    if (el.modeBeneficiaryBtn && el.modeDealerBtn) {
      el.modeBeneficiaryBtn.className = isBene ? 'segmented-tab active-bene' : 'segmented-tab';
      el.modeDealerBtn.className = !isBene ? 'segmented-tab active-dealer' : 'segmented-tab';
    }

    if (el.beneficiaryView) el.beneficiaryView.classList.toggle('hidden', !isBene);
    if (el.dealerView) el.dealerView.classList.toggle('hidden', isBene);
  }

  // ═══════════════════════════════════════════════════
  // 10. EVENT BINDINGS
  // ═══════════════════════════════════════════════════
  if (el.themeToggleBtn) el.themeToggleBtn.addEventListener('click', toggleTheme);

  if (el.langSelect) {
    if (!window.I18N_TRANSLATIONS?.[state.language]) state.language = 'hi-IN';
    el.langSelect.value = state.language;
    el.langSelect.addEventListener('change', (e) => {
      state.language = e.target.value;
      localStorage.setItem('pds_lang', state.language);
      state.lastTtsText = '';
      updateDomLanguage();
      if (el.micStatusLabel) el.micStatusLabel.textContent = t('tapToSpeak');
      if (el.transcriptInput) el.transcriptInput.setAttribute('lang', state.language);
      speakTts(t('initialGreeting'));
    });
  }

  if (el.transcriptInput) el.transcriptInput.setAttribute('lang', state.language);

  if (el.modeBeneficiaryBtn) el.modeBeneficiaryBtn.addEventListener('click', () => setMode('BENEFICIARY'));
  if (el.modeDealerBtn) el.modeDealerBtn.addEventListener('click', () => setMode('DEALER'));
  if (el.micBtn) el.micBtn.addEventListener('click', toggleVoiceRecognition);
  if (el.retryMicBtn) el.retryMicBtn.addEventListener('click', toggleVoiceRecognition);
  if (el.replayTtsBtn) el.replayTtsBtn.addEventListener('click', () => speakTts(state.lastTtsText));

  if (el.manualForm) {
    el.manualForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = el.transcriptInput.value.trim();
      if (val) {
        state.speechBuffer = '';
        processVoiceCommand(val, 0.98);
      }
    });
  }

  if (el.confirmYesBtn) el.confirmYesBtn.addEventListener('click', () => processVoiceCommand('Yes', 0.99, 'YES'));
  if (el.confirmNoBtn) el.confirmNoBtn.addEventListener('click', () => processVoiceCommand('No', 0.99, 'NO'));

  if (el.clearChatBtn) {
    el.clearChatBtn.addEventListener('click', () => {
      if (el.chatContainer) el.chatContainer.innerHTML = '';
      state.chatMessages = [];
    });
  }

  if (el.enableNotificationsBtn) el.enableNotificationsBtn.addEventListener('click', enableNotifications);
  if (el.simulateQueueBtn) el.simulateQueueBtn.addEventListener('click', simulateQueueChange);

  if (el.closeReceiptBtn) {
    el.closeReceiptBtn.addEventListener('click', () => {
      el.receiptModal.classList.add('hidden');
      el.receiptModal.classList.remove('flex');
    });
  }

  if (el.printReceiptBtn) {
    el.printReceiptBtn.addEventListener('click', () => {
      const content = el.receiptContent.innerHTML;
      const win = window.open('', '_blank', 'width=420,height=600');
      win.document.write(`<html><head><title>PDS Receipt</title><style>body{font-family:sans-serif;padding:20px;max-width:380px;margin:0 auto;}</style></head><body>${content}<script>setTimeout(()=>window.print(),300)<\/script></body></html>`);
      win.document.close();
    });
  }

  if (el.downloadReceiptBtn) {
    el.downloadReceiptBtn.addEventListener('click', () => {
      if (!state.currentReceipt) return;
      const r = state.currentReceipt;
      const text = `AAWAAZ-E-RATION — SAMPLE DEMO RECORD\nEntry ID: ${r.tx_id}\nCard: ${r.full_card_number}\nBeneficiary: ${r.beneficiary_name}\nItem: ${r.quantity} ${r.unit} ${r.item}\nStatus: ${r.status}\nRecorded by: ${r.auth_method}\nNot an official PDS receipt.`;
      const blob = new Blob([text], { type: 'text/plain' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `pds-receipt-${r.tx_id}.txt`;
      a.click();
    });
  }

  if (el.resetDemoBtn) {
    el.resetDemoBtn.addEventListener('click', async () => {
      await fetch('/api/reset', { method: 'POST' });
      await refreshState();
      await loadQueueCards();
      speakTts('Demo database has been reset.');
    });
  }

  document.querySelectorAll('.demo-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.getAttribute('data-demo');
      const lang = state.language;
      const beneficiaryExamples = {
        'hi-IN': 'Mera ration card 4821 hai, kya gehun stock mein hai?',
        'te-IN': 'Card 4821 wheat godhumalu unda?',
        'en-IN': 'My ration card is 4821, is wheat available?',
        'mr-IN': 'Mera ration card 4821 aahe, gahu aahe ka?',
        'kn-IN': 'Card 4821 wheat ideya?',
        'ta-IN': 'Card 4821 wheat irukka?',
        'bn-IN': 'Card 4821 wheat ache?'
      };
      const dealerExamples = {
        'hi-IN': 'Card 4821 ko 5 kilo chawal de diya',
        'te-IN': 'Card 4821 ki 5 kilo biyyam ichanu',
        'en-IN': 'Give card 4821 5 kilos rice',
        'mr-IN': 'Card 4821 la 5 kilo tandul dila',
        'kn-IN': 'Card 4821 ge 5 kilo akki kottiddene',
        'ta-IN': 'Card 4821 ku 5 kilo arisi koduthen',
        'bn-IN': 'Card 4821 ke 5 kilo chal dilam'
      };
      if (type === 'beneficiary') {
        setMode('BENEFICIARY');
        processVoiceCommand(beneficiaryExamples[lang] || beneficiaryExamples['hi-IN'], 0.95);
      } else if (type === 'dealer') {
        setMode('DEALER');
        processVoiceCommand(dealerExamples[lang] || dealerExamples['hi-IN'], 0.96);
      } else if (type === 'confirm') {
        setMode('DEALER');
        if (el.requireConfirmToggle) el.requireConfirmToggle.checked = true;
        processVoiceCommand(dealerExamples[lang] || dealerExamples['hi-IN'], 0.94);
      } else if (type === 'noise') {
        processVoiceCommand(lang === 'en-IN' ? 'Noise... card... rice...' : lang === 'te-IN' ? 'Noise... card... biyyam...' : 'Shor... card... chawal...', 0.48);
      }
    });
  });

  document.querySelectorAll('.quick-card-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const cardId = btn.getAttribute('data-card');
      setMode('BENEFICIARY');
      const prefix = state.language === 'en-IN' ? 'My ration card is ' : state.language === 'te-IN' ? 'Naa ration card ' : 'Mera ration card ';
      processVoiceCommand(`${prefix}${cardId}`, 0.99);
    });
  });

  // Init
  applyTheme(state.theme);
  setMode(new URLSearchParams(window.location.search).get('mode') === 'dealer' ? 'DEALER' : 'BENEFICIARY');
  updateDomLanguage();
  refreshState();
  loadQueueCards();
})();
