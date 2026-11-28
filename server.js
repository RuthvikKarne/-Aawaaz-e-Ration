const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'data', 'mockDb.json');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Serve landing page at root
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'landing.html'));
});

// Initial fallback seed in case mockDb.json is missing or unreadable
const DEFAULT_SEED = {
  beneficiaries: {
    "4821": {
      card_id: "4821",
      full_card_number: "2841 9032 4821",
      name: "Ramesh Kumar",
      category: "PHH (Priority Household)",
      family_members: 5,
      rice_kg: 15,
      wheat_kg: 10,
      sugar_kg: 2,
      shop: "Sita Shop"
    },
    "1024": {
      card_id: "1024",
      full_card_number: "2841 7740 1024",
      name: "Sita Devi",
      category: "AAY (Antyodaya)",
      family_members: 6,
      rice_kg: 20,
      wheat_kg: 5,
      sugar_kg: 3,
      shop: "Sita Shop"
    },
    "7392": {
      card_id: "7392",
      full_card_number: "2841 5519 7392",
      name: "Lakshmi Narayana",
      category: "PHH (Priority Household)",
      family_members: 4,
      rice_kg: 12,
      wheat_kg: 8,
      sugar_kg: 1,
      shop: "Ram Ration Kendra"
    }
  },
  shops: {
    "Sita Shop": {
      id: "FPS-104",
      status: "Open",
      queue_count: 4,
      stock: { rice_kg: 420, wheat_kg: 285, sugar_kg: 60 },
      dealer_name: "Sita Ram Verma"
    },
    "Ram Ration Kendra": {
      id: "FPS-209",
      status: "Open",
      queue_count: 2,
      stock: { rice_kg: 310, wheat_kg: 190, sugar_kg: 45 },
      dealer_name: "Ram Prasad"
    }
  },
  transactions: [
    {
      id: "TX-1001",
      timestamp: new Date().toISOString(),
      card_id: "1024",
      beneficiary_name: "Sita Devi",
      item: "Wheat",
      quantity: 5,
      unit: "kg",
      auth_method: "Biometric Fingerprint",
      status: "Logged"
    }
  ]
};

function loadDb() {
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.warn('Could not read mockDb.json, using in-memory seed:', err.message);
  }
  return JSON.parse(JSON.stringify(DEFAULT_SEED));
}

let mockDb = loadDb();

function saveDb() {
  try {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(mockDb, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist mockDb.json (continuing in-memory):', err.message);
  }
}

function getEngineStatus() {
  const wisprKeySet = Boolean(
    process.env.WISPR_FLOW_API_KEY && process.env.WISPR_FLOW_API_KEY !== 'KEY_NOT_SET'
  );
  const openaiKeySet = Boolean(
    process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== 'KEY_NOT_SET'
  );
  return {
    wisprKeySet,
    openaiKeySet,
    mode: wisprKeySet ? 'CLOUD_ACTIVE' : 'ZERO_KEY_LOCAL_FALLBACK',
    key_notice: wisprKeySet
      ? 'Wispr Flow Cloud Engine Active'
      : 'Wispr Flow Key Not Set — Local Web Speech Engine Active'
  };
}

function extractCardId(text) {
  // Match 12-digit card number (with optional spaces) and take last 4 digits
  const twelveDigit = text.match(/(\d{4})[\s-]*(\d{4})[\s-]*(\d{4})/);
  if (twelveDigit) {
    return twelveDigit[3];
  }
  // Match 4-digit card ID
  const fourDigit = text.match(/\b(\d{4})\b/);
  if (fourDigit && mockDb.beneficiaries[fourDigit[1]]) {
    return fourDigit[1];
  }
  if (fourDigit) {
    return fourDigit[1];
  }
  // Match by beneficiary name
  if (text.includes('sita devi')) return '1024';
  if (text.includes('lakshmi')) return '7392';
  if (text.includes('ramesh')) return '4821';
  return '4821';
}

function extractItem(text) {
  if (/gehun|gehu|wheat|godhumai|atta/i.test(text)) {
    return { key: 'wheat_kg', label: 'Wheat', hindi: 'gehun' };
  }
  if (/chini|sugar|shakkar|panchadara/i.test(text)) {
    return { key: 'sugar_kg', label: 'Sugar', hindi: 'chini' };
  }
  // Default to Rice (chawal / biyyam)
  return { key: 'rice_kg', label: 'Rice', hindi: 'chawal' };
}

function extractQuantity(text, cardId) {
  // Look for number followed by kg/kilo/kilogram
  const qtyMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:kg|kilo|kilogram|किलो)/i);
  if (qtyMatch) {
    return Math.max(1, Math.round(Number(qtyMatch[1])));
  }
  // Fallback: look for standalone 1-2 digit number that is NOT the card ID
  const numbers = text.match(/\b(\d{1,2})\b/g) || [];
  for (const num of numbers) {
    if (num !== cardId) {
      return Math.max(1, Number(num));
    }
  }
  return 15;
}

function extractShop(text, defaultShop) {
  if (/ram\s*ration|ram\s*shop/i.test(text)) return 'Ram Ration Kendra';
  if (/sita\s*shop|sita\s*ration/i.test(text)) return 'Sita Shop';
  return defaultShop || 'Sita Shop';
}

function buildBeneficiaryTts(lang, cardId, record, shopName, shopInfo) {
  if (lang === 'te-IN') {
    return `Namaskaram! Card ${cardId} verify ayyindi. Mee account lo ${record.rice_kg} kilo biyyam mariyu ${record.wheat_kg} kilo godhumai undi. ${shopName} ${shopInfo.status} ga undi, queue lo ${shopInfo.queue_count} mandi unnaru.`;
  }
  if (lang === 'en-IN') {
    return `Hello! Card ${cardId} is verified. You have ${record.rice_kg} kg rice and ${record.wheat_kg} kg wheat remaining. ${shopName} is ${shopInfo.status} with ${shopInfo.queue_count} people in the queue.`;
  }
  return `Namaste! Card ${cardId} verified. Aapke account mein ${record.rice_kg} kilo chawal aur ${record.wheat_kg} kilo gehun bacha hai. ${shopName} ${shopInfo.status.toLowerCase()} hai, line mein ${shopInfo.queue_count} log hain.`;
}

function commitDealerTransaction(cardId, itemObj, quantity, authMethod) {
  const record = mockDb.beneficiaries[cardId];
  if (record) {
    record[itemObj.key] = Math.max(0, (record[itemObj.key] || 0) - quantity);
    const shop = mockDb.shops[record.shop];
    if (shop && shop.stock && typeof shop.stock[itemObj.key] === 'number') {
      shop.stock[itemObj.key] = Math.max(0, shop.stock[itemObj.key] - quantity);
    }
  }

  const tx = {
    id: `TX-${1000 + mockDb.transactions.length + 1}`,
    timestamp: new Date().toISOString(),
    card_id: cardId,
    beneficiary_name: record ? record.name : `Beneficiary #${cardId}`,
    item: itemObj.label,
    quantity,
    unit: 'kg',
    auth_method: authMethod || 'Biometric Fingerprint',
    status: 'Logged'
  };

  mockDb.transactions.unshift(tx);
  saveDb();
  return { tx, record };
}

// Health & engine status
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    service: 'Aawaaz-e-Ration',
    ...getEngineStatus()
  });
});

// Get full live state for UI hydration
app.get('/api/state', (req, res) => {
  res.json({
    engine: getEngineStatus(),
    beneficiaries: mockDb.beneficiaries,
    shops: mockDb.shops,
    transactions: mockDb.transactions
  });
});

// Reset demo database to clean state
app.post('/api/reset', (req, res) => {
  mockDb = JSON.parse(JSON.stringify(DEFAULT_SEED));
  saveDb();
  res.json({
    status: 'SUCCESS',
    message: 'Demo database reset to initial state.',
    beneficiaries: mockDb.beneficiaries,
    shops: mockDb.shops,
    transactions: mockDb.transactions
  });
});

// Pure Local Voice Parsing Endpoint (Zero-Key Guarded)
app.post('/api/process-voice', (req, res) => {
  const {
    transcript = '',
    user_type = 'BENEFICIARY',
    confidence = 0.95,
    language = 'hi-IN',
    require_confirmation = false,
    confirm_action = null,
    pending_tx = null
  } = req.body || {};

  const engine = getEngineStatus();
  const text = String(transcript).trim().toLowerCase();

  // 1. Handle explicit YES / NO confirmation responses (touch button or voice)
  if (pending_tx && (confirm_action === 'YES' || /\b(haan|ha|yes|sahi|ok|confirm|theek)\b/i.test(text))) {
    const itemObj = pending_tx.itemObj || extractItem(pending_tx.item || 'rice');
    const { tx, record } = commitDealerTransaction(
      pending_tx.card_id,
      itemObj,
      pending_tx.quantity,
      pending_tx.auth_method || 'Voice Confirmed'
    );

    return res.json({
      status: 'SUCCESS',
      key_notice: engine.key_notice,
      intent: 'LOG_TRANSACTION',
      play_chime: true,
      parsed: {
        card_id: pending_tx.card_id,
        item: itemObj.label,
        quantity: pending_tx.quantity
      },
      tts_response: `Card ${pending_tx.card_id} logged. ${pending_tx.quantity} kilo ${itemObj.hindi} deducted successfully.`,
      ui_payload: {
        card_id: pending_tx.card_id,
        item: `${pending_tx.quantity}kg ${itemObj.label}`,
        status: 'Logged',
        transaction: tx,
        updated_record: record || null,
        shops: mockDb.shops
      }
    });
  }

  if (pending_tx && (confirm_action === 'NO' || /\b(na|nahi|no|cancel|galat|wrong)\b/i.test(text))) {
    return res.json({
      status: 'CANCELLED',
      key_notice: engine.key_notice,
      intent: 'CANCEL_TRANSACTION',
      tts_response: 'Transaction radd kar diya gaya hai. Kripya sahi jaankari dobara bolein.',
      ui_payload: {
        status: 'Cancelled'
      }
    });
  }

  // 2. Noise Recovery Safeguard (Confidence < 0.65)
  if (typeof confidence === 'number' && confidence < 0.65) {
    return res.json({
      status: 'LOW_CONFIDENCE',
      key_notice: engine.key_notice,
      intent: 'NOISE_RECOVERY',
      confidence,
      tts_response: 'Shor ke wajah se card number nahi suna. Kripya 12-digit card number dobara bolein?',
      ui_payload: {
        reason: `Low speech confidence (${Math.round(confidence * 100)}%)`,
        prompt: 'Please repeat your card number or tap a quick card below.'
      }
    });
  }

  // 3. Extract entities
  const cardId = extractCardId(text);
  const record = mockDb.beneficiaries[cardId] || mockDb.beneficiaries['4821'];
  const effectiveCardId = mockDb.beneficiaries[cardId] ? cardId : '4821';

  // 4. Workflow B: Dealer Hands-Free Ledger (Merchant Mode)
  if (user_type === 'DEALER') {
    const itemObj = extractItem(text);
    const quantity = extractQuantity(text, effectiveCardId);
    const hasFingerprintOrConfirm = /fingerprint|biometric|angootha|complete|done|confirm/i.test(text);

    // Trigger Numeric Confirmation Loop if confirmation is enabled or fingerprint wasn't explicitly completed
    if (require_confirmation && !hasFingerprintOrConfirm) {
      return res.json({
        status: 'NEEDS_CONFIRMATION',
        key_notice: engine.key_notice,
        intent: 'CONFIRM_TRANSACTION',
        parsed: {
          card_id: effectiveCardId,
          item: itemObj.label,
          quantity,
          itemObj
        },
        tts_response: `Aapne ${quantity} kilo ${itemObj.hindi} kaha. Sahi hai? Haan ya Na bolein.`,
        ui_payload: {
          card_id: effectiveCardId,
          beneficiary_name: record.name,
          item: `${quantity} kg ${itemObj.label}`,
          prompt: `Aapne ${quantity} kilo ${itemObj.hindi} kaha. Sahi hai?`
        }
      });
    }

    const authMethod = hasFingerprintOrConfirm ? 'Biometric Fingerprint' : 'Hands-Free Voice';
    const { tx, record: updatedRecord } = commitDealerTransaction(
      effectiveCardId,
      itemObj,
      quantity,
      authMethod
    );

    return res.json({
      status: 'SUCCESS',
      key_notice: engine.key_notice,
      intent: 'LOG_TRANSACTION',
      play_chime: true,
      parsed: {
        card_id: effectiveCardId,
        item: itemObj.label,
        quantity
      },
      tts_response: `Card ${effectiveCardId} logged. ${quantity} kilo ${itemObj.hindi} deducted successfully.`,
      ui_payload: {
        card_id: effectiveCardId,
        item: `${quantity}kg ${itemObj.label}`,
        status: 'Logged',
        transaction: tx,
        updated_record: updatedRecord,
        shops: mockDb.shops
      }
    });
  }

  // 5. Workflow A: Beneficiary Inquiry (Consumer Mode)
  const shopName = extractShop(text, record.shop);
  const shopInfo = mockDb.shops[shopName] || mockDb.shops['Sita Shop'];
  const ttsResponse = buildBeneficiaryTts(language, effectiveCardId, record, shopName, shopInfo);

  return res.json({
    status: 'SUCCESS',
    key_notice: engine.key_notice,
    intent: 'QUERY_STOCK_QUOTA',
    parsed: {
      card_id: effectiveCardId,
      shop: shopName
    },
    tts_response: ttsResponse,
    ui_payload: {
      card_id: effectiveCardId,
      beneficiary_name: record.name,
      category: record.category,
      rice: `${record.rice_kg} kg`,
      wheat: `${record.wheat_kg} kg`,
      sugar: `${record.sugar_kg} kg`,
      shop_name: shopName,
      shop_status: `${shopName} (${shopInfo.status} • Queue: ${shopInfo.queue_count})`
    }
  });
});

app.listen(PORT, () => {
  const status = getEngineStatus();
  console.log(`Aawaaz-e-Ration live on http://localhost:${PORT} (${status.key_notice})`);
});
