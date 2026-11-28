# Aawaaz-e-Ration (आवाज़-ए-राशन)

**Voice-First PDS Ration Assistant & Hands-Free Dealer Ledger Engine for India**  
*Scaler × Wispr Flow Hackathon — Round 2 Prototype*

---

## Key Highlights

- **Zero-Key Local Fallback Engine**: Starts and runs 100% locally out-of-the-box with **no API keys required**. Automatically falls back to the browser-native Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition` + `speechSynthesis`) and a local Node.js rule-parsing engine.
- **Dual Voice Workflows**:
  - **Beneficiary Inquiry (Consumer Mode)**: Check ration card quota (Rice, Wheat, Sugar) and local Fair Price Shop status & queue count in Hindi/Hinglish (`hi-IN`), Telugu (`te-IN`), or English (`en-IN`).
  - **Dealer Hands-Free Ledger (Merchant Mode)**: Log biometric/fingerprint ration distributions by voice with double audio chime confirmation and live green-flash ledger updates.
- **Noise Recovery & Numeric Confirmation Safeguards**:
  - Confidence `< 0.65` triggers an automatic noise-recovery prompt and 4-digit fallback keypad.
  - Ambiguous or unconfirmed quantities trigger a spoken confirmation loop with oversized `[ HAAN (YES) ]` and `[ NA (NO) ]` touch buttons.

---

## Quick Start

### Option 1: Docker Compose (Recommended)
```bash
docker compose up --build
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser.

### Option 2: Local Node.js
```bash
npm install
npm start
```
Open **[http://localhost:3000](http://localhost:3000)** in your browser.

---

## Environment Variables (Optional)

No `.env` file is needed to run the application. If you wish to configure cloud keys, copy `.env.example` to `.env`:

```env
WISPR_FLOW_API_KEY=KEY_NOT_SET
OPENAI_API_KEY=KEY_NOT_SET
PORT=3000
```

---

## Architecture

```text
aawaaz-e-ration/
├── docker-compose.yml   # Single-command container orchestration (port 3000)
├── Dockerfile           # Node 18 Alpine production image
├── .env.example         # Optional environment variable template
├── package.json         # Express server dependencies
├── server.js            # Express API + Zero-Key Local Voice Rule Engine
├── data/
│   └── mockDb.json      # Persistent PDS beneficiaries, shops, and ledger state
└── public/
    ├── index.html       # High-contrast, low-literacy accessible UI
    ├── styles.css       # Custom animations, waveform bars, and flash effects
    └── app.js           # Web Speech API (STT/TTS), AudioContext chime & state sync
```
