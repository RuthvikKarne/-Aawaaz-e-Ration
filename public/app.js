/* Aawaaz-e-Ration Client Engine: Web Speech API (STT + TTS), AudioContext Chime & State Sync */

(() => {
  const state = {
    userType: 'BENEFICIARY', // 'BENEFICIARY' | 'DEALER'
    language: 'hi-IN',
    isListening: false,
    pendingTx: null,
    lastTtsText: 'Namaste! Aawaaz-e-Ration taiyaar hai. Kripya apna ration card number ya sawal bolein.',
    flashTxId: null,
    recognition: null,
    waveformTimer: null,
    audioCtx: null,
    analyser: null,
    micStream: null
  };

  // DOM Elements
  const el = {
    engineBadge: document.getElementById('engine-badge-text'),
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
    ledgerTbody: document.getElementById('ledger-tbody')
  };

  // Build 18 waveform bars
  const BAR_COUNT = 18;
  const waveformBars = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    const bar = document.createElement('div');
    bar.className = 'waveform-bar bg-slate-700';
    bar.style.height = '10px';
    el.waveformContainer.appendChild(bar);
    waveformBars.push(bar);
  }

  function resetWaveform() {
    if (state.waveformTimer) {
      cancelAnimationFrame(state.waveformTimer);
      state.waveformTimer = null;
    }
    waveformBars.forEach((bar) => {
      bar.style.height = '10px';
      bar.className = 'waveform-bar bg-slate-700';
    });
  }

  function animateWaveform() {
    if (!state.isListening) {
      resetWaveform();
      return;
    }

    if (state.analyser) {
      const data = new Uint8Array(state.analyser.frequencyBinCount);
      state.analyser.getByteFrequencyData(data);
      const step = Math.max(1, Math.floor(data.length / BAR_COUNT));
      waveformBars.forEach((bar, idx) => {
        const val = data[idx * step] || 0;
        const height = Math.max(10, Math.min(46, Math.round((val / 255) * 46)));
        bar.style.height = `${height}px`;
        bar.className = 'waveform-bar bg-amber-400';
      });
    } else {
      // Smooth fallback animation if analyser isn't attached
      const now = Date.now() / 130;
      waveformBars.forEach((bar, idx) => {
        const height = Math.round(12 + Math.abs(Math.sin(now + idx * 0.55)) * 30);
        bar.style.height = `${height}px`;
        bar.className = 'waveform-bar bg-amber-400';
      });
    }

    state.waveformTimer = requestAnimationFrame(animateWaveform);
  }

  async function startMicVisualizer() {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
      state.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!state.audioCtx) state.audioCtx = new AudioContextClass();
      const source = state.audioCtx.createMediaStreamSource(state.micStream);
      state.analyser = state.audioCtx.createAnalyser();
      state.analyser.fftSize = 64;
      source.connect(state.analyser);
    } catch {
      // Fallback to simulated waveform if mic stream is unavailable
      state.analyser = null;
    }
  }

  function stopMicVisualizer() {
    if (state.micStream) {
      state.micStream.getTracks().forEach((t) => t.stop());
      state.micStream = null;
    }
    state.analyser = null;
    resetWaveform();
  }

  // Synthesize crisp double audio chime for Dealer Ledger confirmation
  function playDoubleChime() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!state.audioCtx) state.audioCtx = new AudioContextClass();
      if (state.audioCtx.state === 'suspended') state.audioCtx.resume();

      const now = state.audioCtx.currentTime;
      [0, 0.16].forEach((offset, idx) => {
        const osc = state.audioCtx.createOscillator();
        const gain = state.audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(idx === 0 ? 880 : 1174.66, now + offset);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.22, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.18);
        osc.connect(gain);
        gain.connect(state.audioCtx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.2);
      });
    } catch {
      // Ignore audio errors on headless/restricted browsers
    }
  }

  // Localized Text-to-Speech (Web Speech API)
  function speakTts(text) {
    state.lastTtsText = text;
    el.ttsOutput.textContent = text;
    if (!('speechSynthesis' in window)) return;

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = state.language;
      utterance.rate = 1.0;
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore TTS errors if speechSynthesis is blocked
    }
  }

  function setMode(mode) {
    state.userType = mode;
    const isBeneficiary = mode === 'BENEFICIARY';

    el.modeBeneficiaryBtn.className = isBeneficiary
      ? 'py-3.5 px-4 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 transition bg-amber-400 text-slate-950 shadow-lg cursor-pointer'
      : 'py-3.5 px-4 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 transition bg-slate-800/70 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer';

    el.modeDealerBtn.className = !isBeneficiary
      ? 'py-3.5 px-4 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 transition bg-emerald-400 text-slate-950 shadow-lg cursor-pointer'
      : 'py-3.5 px-4 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center gap-2.5 transition bg-slate-800/70 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer';

    el.beneficiaryView.classList.toggle('hidden', !isBeneficiary);
    el.dealerView.classList.toggle('hidden', isBeneficiary);
  }

  function updateConfidenceBadge(confidence) {
    const pct = Math.round(confidence * 100);
    el.confidenceBadge.textContent = `Confidence: ${pct}%`;
    if (confidence < 0.65) {
      el.confidenceBadge.className = 'text-xs font-bold px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/50';
    } else {
      el.confidenceBadge.className = 'text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
    }
  }

  function renderLedger(transactions) {
    el.ledgerTbody.innerHTML = '';
    if (!transactions || transactions.length === 0) {
      el.ledgerTbody.innerHTML = '<tr><td colspan="6" class="py-6 text-center text-slate-500">No transactions logged yet.</td></tr>';
      return;
    }

    transactions.forEach((tx) => {
      const tr = document.createElement('tr');
      const isNew = state.flashTxId && tx.id === state.flashTxId;
      tr.className = isNew ? 'row-flash-green' : 'hover:bg-slate-800/40 transition';

      tr.innerHTML = `
        <td class="py-3.5 px-4 font-mono text-xs text-slate-300">${tx.id}</td>
        <td class="py-3.5 px-4 font-bold text-amber-300">#${tx.card_id}</td>
        <td class="py-3.5 px-4 font-medium text-white">${tx.beneficiary_name}</td>
        <td class="py-3.5 px-4 font-bold text-emerald-300">${tx.quantity} ${tx.unit} ${tx.item}</td>
        <td class="py-3.5 px-4 text-xs text-slate-300">${tx.auth_method}</td>
        <td class="py-3.5 px-4">
          <span class="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
            ${tx.status}
          </span>
        </td>
      `;
      el.ledgerTbody.appendChild(tr);
    });
  }

  function updateBeneficiaryCards(payload) {
    if (!payload) return;
    if (payload.card_id) {
      const nameSuffix = payload.beneficiary_name ? ` • ${payload.beneficiary_name}` : '';
      el.beneficiaryCardPill.textContent = `Card #${payload.card_id}${nameSuffix}`;
    }
    if (payload.rice) el.cardRiceVal.textContent = payload.rice;
    if (payload.wheat) el.cardWheatVal.textContent = payload.wheat;
    if (payload.sugar) el.cardSugarVal.textContent = payload.sugar;
    if (payload.shop_name) el.cardShopVal.textContent = payload.shop_name;
    if (payload.shop_status) {
      const match = payload.shop_status.match(/\(([^)]+)\)/);
      if (match) el.cardShopMeta.textContent = match[1];
    }
  }

  async function refreshState() {
    try {
      const res = await fetch('/api/state');
      const data = await res.json();
      if (data.engine && data.engine.key_notice) {
        el.engineBadge.textContent = data.engine.key_notice;
      }
      if (data.transactions) {
        renderLedger(data.transactions);
      }
    } catch (err) {
      console.error('Failed to load initial state:', err);
    }
  }

  async function processVoiceCommand(transcript, confidence = 0.95, confirmAction = null) {
    el.transcriptInput.value = transcript;
    updateConfidenceBadge(confidence);

    // Hide safeguard panels unless re-triggered by response
    el.confirmationPanel.classList.add('hidden');
    el.noiseRecoveryPanel.classList.add('hidden');

    try {
      const res = await fetch('/api/process-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript,
          user_type: state.userType,
          confidence,
          language: state.language,
          require_confirmation: el.requireConfirmToggle.checked,
          confirm_action: confirmAction,
          pending_tx: state.pendingTx
        })
      });

      const data = await res.json();
      if (data.key_notice) {
        el.engineBadge.textContent = data.key_notice;
      }

      if (data.tts_response) {
        speakTts(data.tts_response);
      }

      if (data.status === 'LOW_CONFIDENCE') {
        el.noiseRecoveryPanel.classList.remove('hidden');
        return;
      }

      if (data.status === 'NEEDS_CONFIRMATION') {
        state.pendingTx = data.parsed;
        el.confirmationPromptText.textContent = data.tts_response;
        el.confirmationPanel.classList.remove('hidden');
        return;
      }

      if (data.status === 'CANCELLED') {
        state.pendingTx = null;
        return;
      }

      if (data.intent === 'LOG_TRANSACTION') {
        state.pendingTx = null;
        if (data.play_chime) playDoubleChime();
        if (data.ui_payload && data.ui_payload.transaction) {
          state.flashTxId = data.ui_payload.transaction.id;
        }
        await refreshState();
        setTimeout(() => {
          state.flashTxId = null;
        }, 2500);
        return;
      }

      if (data.intent === 'QUERY_STOCK_QUOTA') {
        updateBeneficiaryCards(data.ui_payload);
      }
    } catch (err) {
      console.error('Error processing voice command:', err);
      speakTts('Server se sampark nahi ho paya. Kripya dobara koshish karein.');
    }
  }

  // Web Speech API (STT) setup
  function toggleVoiceRecognition() {
    if (state.isListening && state.recognition) {
      state.recognition.stop();
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      el.micStatusLabel.textContent = 'Web Speech API unavailable — Use text or presets';
      speakTts('Browser microphone support nahi mila. Kripya neeche diye gaye presets ya text box ka upyog karein.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = state.language;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      state.isListening = true;
      el.micBtn.classList.add('mic-pulse-active');
      el.micStatusLabel.textContent = 'Listening... Speak Now';
      startMicVisualizer().then(() => animateWaveform());
    };

    recognition.onresult = (event) => {
      const result = event.results[0][0];
      const transcript = result.transcript || '';
      const confidence = typeof result.confidence === 'number' && result.confidence > 0
        ? result.confidence
        : 0.92;
      processVoiceCommand(transcript, confidence);
    };

    recognition.onerror = (event) => {
      el.micStatusLabel.textContent = `Mic Error: ${event.error}`;
    };

    recognition.onend = () => {
      state.isListening = false;
      el.micBtn.classList.remove('mic-pulse-active');
      el.micStatusLabel.textContent = 'Tap Mic to Speak';
      stopMicVisualizer();
    };

    state.recognition = recognition;
    recognition.start();
  }

  // Event Listeners
  el.langSelect.addEventListener('change', (e) => {
    state.language = e.target.value;
  });

  el.modeBeneficiaryBtn.addEventListener('click', () => setMode('BENEFICIARY'));
  el.modeDealerBtn.addEventListener('click', () => setMode('DEALER'));
  el.micBtn.addEventListener('click', toggleVoiceRecognition);
  el.retryMicBtn.addEventListener('click', toggleVoiceRecognition);

  el.replayTtsBtn.addEventListener('click', () => {
    speakTts(state.lastTtsText);
  });

  el.manualForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = el.transcriptInput.value.trim();
    if (!text) return;
    processVoiceCommand(text, 0.96);
  });

  el.confirmYesBtn.addEventListener('click', () => {
    processVoiceCommand('Haan', 0.99, 'YES');
  });

  el.confirmNoBtn.addEventListener('click', () => {
    processVoiceCommand('Na', 0.99, 'NO');
  });

  el.resetDemoBtn.addEventListener('click', async () => {
    try {
      const res = await fetch('/api/reset', { method: 'POST' });
      const data = await res.json();
      state.pendingTx = null;
      state.flashTxId = null;
      el.confirmationPanel.classList.add('hidden');
      el.noiseRecoveryPanel.classList.add('hidden');
      if (data.transactions) renderLedger(data.transactions);
      speakTts('Demo ledger reset ho gaya hai.');
    } catch (err) {
      console.error('Reset failed:', err);
    }
  });

  // Quick Demo Presets
  document.querySelectorAll('.demo-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.getAttribute('data-demo');
      if (type === 'beneficiary') {
        setMode('BENEFICIARY');
        processVoiceCommand('Mera ration card 4821 hai, kya Sita shop pe gehun stock mein hai?', 0.95);
      } else if (type === 'dealer') {
        setMode('DEALER');
        processVoiceCommand('Card 4821 ko 15 kilo chawal de diya, fingerprint complete', 0.96);
      } else if (type === 'confirm') {
        setMode('DEALER');
        el.requireConfirmToggle.checked = true;
        processVoiceCommand('Card 1024 ko 10 kilo gehun de diya', 0.94);
      } else if (type === 'noise') {
        processVoiceCommand('Mera card... shor... chawal...', 0.48);
      }
    });
  });

  // Quick Card Fallback Buttons (Noise Recovery)
  document.querySelectorAll('.quick-card-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cardId = btn.getAttribute('data-card');
      setMode('BENEFICIARY');
      processVoiceCommand(`Mera ration card ${cardId} hai`, 0.99);
    });
  });

  // Initialize
  refreshState();
})();
