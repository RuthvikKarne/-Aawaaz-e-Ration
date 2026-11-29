// ──────────────────────────────────────────────
// Aawaaz-e-Ration  —  Self-Test Health Check
// ──────────────────────────────────────────────

const TESTS = [
  { id: 'server',          name: 'Server Reachable',                  icon: '🌐' },
  { id: 'db-read',         name: 'Database Read',                     icon: '🗄️' },
  { id: 'voice-beneficiary', name: 'Voice Processing (Beneficiary)', icon: '🎤' },
  { id: 'voice-dealer',    name: 'Voice Processing (Dealer)',         icon: '🏪' },
  { id: 'noise',           name: 'Noise Recovery',                    icon: '🔇' },
  { id: 'speech-api',      name: 'Web Speech API Available',          icon: '🗣️' },
  { id: 'synthesis',       name: 'Speech Synthesis Available',        icon: '🔊' },
  { id: 'db-reset',        name: 'Database Reset',                    icon: '♻️' },
  { id: 'docker',          name: 'Docker Environment',                icon: '🐳' },
];

const TOTAL = TESTS.length;

// ── State ───────────────────────────────────
let running   = false;
let completed = 0;
let passed    = 0;
let failed    = 0;
let warnings  = 0;
let envData   = {};

// ── DOM Helpers ─────────────────────────────
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

function card(id) { return $(`#card-${id}`); }

// ── Render Initial Cards ────────────────────
function renderGrid() {
  const grid = $('#test-grid');
  grid.innerHTML = '';
  TESTS.forEach((t, i) => {
    const el = document.createElement('div');
    el.id = `card-${t.id}`;
    el.className = 'rounded-2xl border border-slate-800 bg-slate-900/60 shadow-xl p-5 opacity-0';
    el.innerHTML = `
      <div class="flex items-start justify-between mb-3">
        <div class="flex items-center gap-2">
          <span class="text-xl">${t.icon}</span>
          <h3 class="font-semibold text-sm">${t.name}</h3>
        </div>
        <span class="status-badge text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">⏳ Pending</span>
      </div>
      <div class="detail text-xs text-slate-500 min-h-[2.5rem]">Waiting…</div>
      <div class="time-row text-[11px] text-slate-600 mt-3 flex justify-end">—</div>
    `;
    grid.appendChild(el);
  });
}

// ── Card State Updates ──────────────────────
function setCardRunning(id) {
  const c = card(id);
  c.classList.remove('opacity-0');
  c.classList.add('card-animate', 'running-card');
  c.querySelector('.status-badge').textContent = '⏳ Running…';
  c.querySelector('.status-badge').className =
    'status-badge text-xs px-2 py-0.5 rounded-full bg-indigo-900/60 text-indigo-300';
  c.querySelector('.detail').textContent = 'Executing…';
}

function setCardPass(id, detail, ms) {
  const c = card(id);
  c.classList.remove('running-card');
  c.style.borderColor = '#22c55e';
  c.querySelector('.status-badge').textContent = '✅ Pass';
  c.querySelector('.status-badge').className =
    'status-badge text-xs px-2 py-0.5 rounded-full bg-green-900/40 text-green-400';
  c.querySelector('.detail').textContent = detail;
  c.querySelector('.detail').classList.replace('text-slate-500', 'text-slate-400');
  c.querySelector('.time-row').textContent = `${ms} ms`;
  passed++;
}

function setCardFail(id, detail, ms) {
  const c = card(id);
  c.classList.remove('running-card');
  c.style.borderColor = '#ef4444';
  c.querySelector('.status-badge').textContent = '❌ Fail';
  c.querySelector('.status-badge').className =
    'status-badge text-xs px-2 py-0.5 rounded-full bg-red-900/40 text-red-400';
  c.querySelector('.detail').textContent = detail;
  c.querySelector('.detail').classList.replace('text-slate-500', 'text-red-400/80');
  c.querySelector('.time-row').textContent = `${ms} ms`;
  failed++;
}

function setCardWarn(id, detail, ms) {
  const c = card(id);
  c.classList.remove('running-card');
  c.style.borderColor = '#eab308';
  c.querySelector('.status-badge').textContent = '⚠️ Warning';
  c.querySelector('.status-badge').className =
    'status-badge text-xs px-2 py-0.5 rounded-full bg-yellow-900/40 text-yellow-400';
  c.querySelector('.detail').textContent = detail;
  c.querySelector('.detail').classList.replace('text-slate-500', 'text-yellow-400/80');
  c.querySelector('.time-row').textContent = `${ms} ms`;
  warnings++;
}

// ── Progress ────────────────────────────────
function bumpProgress() {
  completed++;
  const pct = Math.round((completed / TOTAL) * 100);
  $('#progress-label').textContent = `${completed} / ${TOTAL} tests completed`;
  $('#progress-pct').textContent   = `${pct}%`;
  $('#progress-bar').style.width   = `${pct}%`;

  // color progress bar based on failures
  if (failed > 0) {
    $('#progress-bar').classList.replace('bg-indigo-500', 'bg-red-500');
  }
}

// ── Timing Helper ───────────────────────────
function timer() {
  const t0 = performance.now();
  return () => Math.round(performance.now() - t0);
}

// ── Delay ───────────────────────────────────
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

// ── Individual Test Runners ─────────────────

async function testServerReachable() {
  const id = 'server';
  setCardRunning(id);
  const elapsed = timer();
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    const ms = elapsed();
    envData.mode = data.mode || 'unknown';
    envData.wisprKey = data.wisprKeySet;
    envData.openaiKey = data.openaiKeySet;
    if (data.ok) {
      setCardPass(id, `Service: ${data.service || 'aawaaz-e-ration'} | Mode: ${data.mode || '—'}`, ms);
    } else {
      setCardFail(id, 'Server responded but ok=false', ms);
    }
  } catch (e) {
    setCardFail(id, `Fetch failed: ${e.message}`, elapsed());
  }
  bumpProgress();
}

async function testDatabaseRead() {
  const id = 'db-read';
  setCardRunning(id);
  const elapsed = timer();
  try {
    const res = await fetch('/api/state');
    const data = await res.json();
    const ms = elapsed();
    const benCount = data.beneficiaries ? Object.keys(data.beneficiaries).length : 0;
    const shopCount = data.shops ? Object.keys(data.shops).length : 0;
    if (benCount > 0) {
      setCardPass(id, `${benCount} beneficiaries, ${shopCount} shops loaded`, ms);
    } else {
      setCardFail(id, 'No beneficiaries found in database', ms);
    }
  } catch (e) {
    setCardFail(id, `Fetch failed: ${e.message}`, elapsed());
  }
  bumpProgress();
}

async function testVoiceBeneficiary() {
  const id = 'voice-beneficiary';
  setCardRunning(id);
  const elapsed = timer();
  try {
    const res = await fetch('/api/process-voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: 'Mera ration card 4821 hai',
        user_type: 'BENEFICIARY',
        confidence: 0.95,
        language: 'hi-IN',
      }),
    });
    const data = await res.json();
    const ms = elapsed();
    if (data.status === 'SUCCESS' && data.tts_response) {
      setCardPass(id, `Intent: ${data.intent || '—'} | TTS: "${truncate(data.tts_response, 60)}"`, ms);
    } else {
      setCardFail(id, `status=${data.status}, tts_response=${!!data.tts_response}`, ms);
    }
  } catch (e) {
    setCardFail(id, `Fetch failed: ${e.message}`, elapsed());
  }
  bumpProgress();
}

async function testVoiceDealer() {
  const id = 'voice-dealer';
  setCardRunning(id);
  const elapsed = timer();
  try {
    const res = await fetch('/api/process-voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: 'Card 1024 ko 10 kilo gehun de diya, fingerprint complete',
        user_type: 'DEALER',
        confidence: 0.96,
        language: 'hi-IN',
      }),
    });
    const data = await res.json();
    const ms = elapsed();
    if (data.status === 'SUCCESS' && data.intent === 'LOG_TRANSACTION') {
      setCardPass(id, `Intent: LOG_TRANSACTION confirmed`, ms);
    } else {
      setCardFail(id, `status=${data.status}, intent=${data.intent || 'none'}`, ms);
    }
  } catch (e) {
    setCardFail(id, `Fetch failed: ${e.message}`, elapsed());
  }
  bumpProgress();
}

async function testNoiseRecovery() {
  const id = 'noise';
  setCardRunning(id);
  const elapsed = timer();
  try {
    const res = await fetch('/api/process-voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: 'shor... card...',
        user_type: 'BENEFICIARY',
        confidence: 0.48,
        language: 'hi-IN',
      }),
    });
    const data = await res.json();
    const ms = elapsed();
    if (data.status === 'LOW_CONFIDENCE') {
      setCardPass(id, 'Correctly detected low-confidence input', ms);
    } else {
      setCardFail(id, `Expected LOW_CONFIDENCE, got ${data.status}`, ms);
    }
  } catch (e) {
    setCardFail(id, `Fetch failed: ${e.message}`, elapsed());
  }
  bumpProgress();
}

async function testSpeechAPI() {
  const id = 'speech-api';
  setCardRunning(id);
  const elapsed = timer();
  await delay(100);
  const ms = elapsed();
  const available = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  if (available) {
    setCardPass(id, 'SpeechRecognition API is available', ms);
  } else {
    setCardWarn(id, 'Not available (expected in Docker / headless environments)', ms);
  }
  bumpProgress();
}

async function testSpeechSynthesis() {
  const id = 'synthesis';
  setCardRunning(id);
  const elapsed = timer();
  await delay(100);
  const ms = elapsed();
  const available = !!window.speechSynthesis;
  if (available) {
    setCardPass(id, 'SpeechSynthesis API is available', ms);
  } else {
    setCardWarn(id, 'Not available (expected in Docker / headless environments)', ms);
  }
  bumpProgress();
}

async function testDatabaseReset() {
  const id = 'db-reset';
  setCardRunning(id);
  const elapsed = timer();
  try {
    const res = await fetch('/api/reset', { method: 'POST' });
    const data = await res.json();
    if (data.status === 'SUCCESS') {
      // verify the reset by checking state
      const stateRes = await fetch('/api/state');
      const state = await stateRes.json();
      const ms = elapsed();
      const benCount = state.beneficiaries ? Object.keys(state.beneficiaries).length : 0;
      if (benCount > 0) {
        setCardPass(id, `Reset OK — ${benCount} beneficiaries in clean state`, ms);
      } else {
        setCardFail(id, 'Reset succeeded but state is empty', ms);
      }
    } else {
      setCardFail(id, `Reset returned status=${data.status}`, elapsed());
    }
  } catch (e) {
    setCardFail(id, `Fetch failed: ${e.message}`, elapsed());
  }
  bumpProgress();
}

async function testDockerEnv() {
  const id = 'docker';
  setCardRunning(id);
  const elapsed = timer();
  try {
    const res = await fetch('/api/health');
    const ms = elapsed();
    const serverHeader = res.headers.get('x-powered-by') || '—';
    // If we got here all prior server tests worked → pass
    const serverTestsPassed = !card('server').style.borderColor.includes('ef4444');
    if (serverTestsPassed) {
      setCardPass(id, `Server on ${location.host} | x-powered-by: ${serverHeader}`, ms);
    } else {
      setCardFail(id, 'Prior server tests failed; environment may be misconfigured', ms);
    }
    envData.port = location.port || (location.protocol === 'https:' ? '443' : '80');
    envData.poweredBy = serverHeader;
  } catch (e) {
    setCardFail(id, `Fetch failed: ${e.message}`, elapsed());
  }
  bumpProgress();
}

// ── Utilities ───────────────────────────────
function truncate(str, len) {
  if (!str) return '';
  return str.length > len ? str.slice(0, len) + '…' : str;
}

function showSummary() {
  const banner = $('#summary-banner');
  banner.classList.remove('hidden');
  if (failed === 0 && warnings === 0) {
    banner.textContent = 'All Tests Passed ✅';
    banner.className = 'rounded-2xl border border-green-700/50 bg-green-900/20 px-6 py-4 text-center font-medium text-sm text-green-400';
  } else if (failed === 0) {
    banner.textContent = `${passed}/${TOTAL} Passed, ${warnings} Warning(s) ⚠️`;
    banner.className = 'rounded-2xl border border-yellow-700/50 bg-yellow-900/20 px-6 py-4 text-center font-medium text-sm text-yellow-400';
  } else {
    banner.textContent = `${passed}/${TOTAL} Passed, ${failed} Failed ❌` + (warnings ? `, ${warnings} Warning(s)` : '');
    banner.className = 'rounded-2xl border border-red-700/50 bg-red-900/20 px-6 py-4 text-center font-medium text-sm text-red-400';
  }
}

function showEnvironment() {
  const section = $('#env-section');
  section.classList.remove('hidden');
  const dl = $('#env-list');
  const info = [
    ['Browser',       navigator.userAgent.split(' ').pop()],
    ['User Agent',    navigator.userAgent],
    ['Engine Mode',   envData.mode || '—'],
    ['Port',          envData.port || location.port || '—'],
    ['Whisper Key',   envData.wisprKey ? '✅ Set' : '❌ Not set'],
    ['OpenAI Key',    envData.openaiKey ? '✅ Set' : '❌ Not set'],
    ['X-Powered-By',  envData.poweredBy || '—'],
  ];
  dl.innerHTML = info.map(([k, v]) => `
    <div class="flex gap-2 py-1.5 border-b border-slate-800/60">
      <dt class="text-slate-500 w-32 shrink-0">${k}</dt>
      <dd class="text-slate-300 break-all">${v}</dd>
    </div>
  `).join('');
}

// ── Main Runner ─────────────────────────────
async function runAllTests() {
  if (running) return;
  running = true;

  // Reset
  completed = 0; passed = 0; failed = 0; warnings = 0;
  envData = {};
  $('#summary-banner').classList.add('hidden');
  $('#env-section').classList.add('hidden');
  $('#progress-wrapper').classList.remove('hidden');
  $('#timer-display').classList.remove('hidden');
  $('#progress-bar').className = 'progress-fill h-full rounded-full bg-indigo-500';
  $('#progress-bar').style.width = '0%';
  $('#progress-label').textContent = `0 / ${TOTAL} tests completed`;
  $('#progress-pct').textContent = '0%';
  $('#total-time').textContent = '—';

  // Disable button
  const btn = $('#btn-run');
  btn.disabled = true;
  btn.classList.add('opacity-50', 'cursor-not-allowed');

  renderGrid();

  const t0 = performance.now();

  // Staggered-start sequential execution
  const runners = [
    testServerReachable,
    testDatabaseRead,
    testVoiceBeneficiary,
    testVoiceDealer,
    testNoiseRecovery,
    testSpeechAPI,
    testSpeechSynthesis,
    testDatabaseReset,
    testDockerEnv,
  ];

  for (let i = 0; i < runners.length; i++) {
    // stagger: make the card visible with a slight delay
    const c = card(TESTS[i].id);
    c.classList.remove('opacity-0');
    c.classList.add('card-animate');
    await delay(120);
    await runners[i]();
  }

  const totalMs = Math.round(performance.now() - t0);
  $('#total-time').textContent = `${totalMs} ms`;

  showSummary();
  showEnvironment();

  btn.disabled = false;
  btn.classList.remove('opacity-50', 'cursor-not-allowed');
  running = false;
}
