const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Load environment variables from .env if present
try {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    lines.forEach(line => {
      const match = line.match(/^\s*([\w_]+)\s*=\s*(.*)?\s*$/);
      if (match && !match[1].startsWith('#')) {
        const key = match[1];
        let val = (match[2] || '').trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    });
  }
} catch (e) {
  console.warn('Could not load .env file:', e.message);
}

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'data', 'mockDb.json');

app.use(express.json());
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) {
    console.log(`[${new Date().toLocaleTimeString('en-IN')}] ${req.method} ${req.url} | Body:`, req.body ? JSON.stringify(req.body) : '{}');
  }
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

// Serve routes
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'landing.html'));
});

app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
});

app.get('/test', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'test.html'));
});

// Seed data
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
      auth_method: "Sample record",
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
const pendingDealerTransactions = new Map();
const pendingDealerExpiryTimer = setInterval(() => {
  const cutoff = Date.now() - 5 * 60 * 1000;
  for (const [token, pending] of pendingDealerTransactions) {
    if (pending.created_at < cutoff) pendingDealerTransactions.delete(token);
  }
}, 60 * 1000);
if (pendingDealerExpiryTimer.unref) pendingDealerExpiryTimer.unref();

function saveDb() {
  try {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(mockDb, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist mockDb.json:', err.message);
  }
}

function getEngineStatus() {
  const wisprKeySet = Boolean(process.env.WISPR_FLOW_API_KEY && process.env.WISPR_FLOW_API_KEY !== 'KEY_NOT_SET');
  const openaiKeySet = Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== 'KEY_NOT_SET');
  return {
    wisprKeySet,
    openaiKeySet,
    mode: wisprKeySet ? 'CLOUD_ACTIVE' : 'ZERO_KEY_LOCAL_FALLBACK',
    key_notice: wisprKeySet ? 'Wispr Flow Cloud Active' : 'Zero-Key Local Engine Active'
  };
}

// Extract card ID strictly
function extractCardId(text) {
  // 12-digit format
  const twelveDigit = text.match(/(\d{4})[\s-]*(\d{4})[\s-]*(\d{4})/);
  if (twelveDigit) return twelveDigit[3];

  // 4-digit standalone
  const fourDigits = text.match(/\b(\d{4})\b/g);
  if (fourDigits) {
    for (const d of fourDigits) {
      if (mockDb.beneficiaries[d]) return d;
    }
    return fourDigits[0];
  }

  // Name matches
  if (/sita|devi/i.test(text)) return '1024';
  if (/lakshmi|narayana/i.test(text)) return '7392';
  if (/ramesh|kumar/i.test(text)) return '4821';
  if (/सीता|देवी|సీత|దేవి|சீதா|சிதா|সীতা|ಸೀತಾ/i.test(text)) return '1024';
  if (/లక్ష్మి|லட்சுமி|লক্ষ্মী|ಲಕ್ಷ್ಮಿ/i.test(text)) return '7392';
  if (/रमेश|रमेश|రమేష్|ரமேஷ்|রমেশ|ರಮೇಶ್/i.test(text)) return '4821';

  return null; // Return null if not identified
}

function extractItem(text) {
  if (/gehun|gehu|wheat|godhuma|godhumai|atta|gom|गेहूं|गेहू|गहू|గోధుమ|கோதுமை|গম|ಗೋಧಿ/i.test(text)) {
    return { key: 'wheat_kg', label: 'Wheat', hindi: 'gehun', telugu: 'godhumalu', marathi: 'gahu' };
  }
  if (/chini|sugar|shakkar|panchadara|sakhar|चीनी|शक्कर|साखर|చక్కెర|சர்க்கரை|চিনি/i.test(text)) {
    return { key: 'sugar_kg', label: 'Sugar', hindi: 'chini', telugu: 'panchadara', marathi: 'sakhar' };
  }
  if (/chawal|rice|biyyam|tandul|arisi|chal|चावल|तांदूळ|బియ్యం|அரிசி|চাল|ಅಕ್ಕಿ/i.test(text)) {
    return { key: 'rice_kg', label: 'Rice', hindi: 'chawal', telugu: 'biyyam', marathi: 'tandul' };
  }
  return null;
}

function extractQuantity(text, cardId) {
  const qtyMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:kg|kilo|kilogram|किलो|కిలో|केजी)/i);
  if (qtyMatch) return Math.max(1, Math.round(Number(qtyMatch[1])));

  const numbers = text.match(/\b(\d{1,2})\b/g) || [];
  for (const num of numbers) {
    if (num !== cardId) return Math.max(1, Number(num));
  }
  return null;
}

function extractShop(text, defaultShop) {
  if (/ram\s*ration|ram\s*shop|ram/i.test(text)) return 'Ram Ration Kendra';
  if (/sita\s*shop|sita\s*ration|sita/i.test(text)) return 'Sita Shop';
  return defaultShop || 'Sita Shop';
}

function answerGeneralQuery(text, lang) {
  const q = String(text || '').toLowerCase();
  const replies = {
    'hi-IN': { details: 'यह डेमो पात्रता, पहचान, कीमत, दुकान के समय या उपलब्धता की पुष्टि नहीं कर सकता। सही जानकारी के लिए अपने राज्य के सार्वजनिक वितरण पोर्टल या अधिकृत राशन दुकान से संपर्क करें।', greeting: 'नमस्ते! मैं आवाज़-ए-राशन का नमूना वॉइस सहायक हूँ। आप डेमो कार्ड का शेष राशन पूछ सकते हैं या डीलर मोड में नमूना वितरण दर्ज कर सकते हैं।', general: 'मैं इस डेमो में कार्ड का नमूना शेष दिखा सकता हूँ और वितरण प्रविष्टि तैयार कर सकता हूँ। कार्ड नंबर बोलें या अपने राज्य का सार्वजनिक वितरण पोर्टल देखें।' },
    'te-IN': { details: 'ఈ డెమో అర్హత, గుర్తింపు, ధర, దుకాణ సమయాలు లేదా నిల్వను నిర్ధారించదు. సరైన సమాచారం కోసం మీ రాష్ట్ర ప్రజా పంపిణీ పోర్టల్ లేదా అధీకృత రేషన్ దుకాణాన్ని సంప్రదించండి.', greeting: 'నమస్కారం! నేను ఆవాజ్-ఎ-రేషన్ నమూనా వాయిస్ సహాయకుడిని. డెమో కార్డు నిల్వను అడగండి లేదా డీలర్ మోడ్‌లో నమూనా పంపిణీని నమోదు చేయండి.', general: 'ఈ డెమోలో కార్డు నమూనా నిల్వను చూపగలను, పంపిణీ నమోదును సిద్ధం చేయగలను. కార్డు నంబరు చెప్పండి లేదా మీ రాష్ట్ర ప్రజా పంపిణీ పోర్టల్‌ను చూడండి.' },
    'en-IN': { details: 'This demo cannot confirm eligibility, identity, prices, shop hours, or availability. Check your state public distribution portal or an authorised fair price shop.', greeting: 'Hello! I’m the Aawaaz-e-Ration sample voice assistant. Ask for a demo card balance or record a sample distribution in dealer mode.', general: 'In this demo, I can show a sample card balance or prepare a distribution entry. Say a card number, or check your state public distribution portal.' },
    'mr-IN': { details: 'हा डेमो पात्रता, ओळख, किंमत, दुकानाची वेळ किंवा उपलब्धता तपासू शकत नाही. योग्य माहितीसाठी राज्याच्या सार्वजनिक वितरण पोर्टलवर किंवा अधिकृत रेशन दुकानात विचारा.', greeting: 'नमस्कार! मी आवाज-ए-रेशनचा नमुना व्हॉइस सहाय्यक आहे. डेमो कार्डची शिल्लक विचारा किंवा डीलर मोडमध्ये नमुना वितरण नोंदवा.', general: 'या डेमोमध्ये मी कार्डची नमुना शिल्लक दाखवू शकतो किंवा वितरण नोंद तयार करू शकतो. कार्ड क्रमांक सांगा किंवा राज्याचे सार्वजनिक वितरण पोर्टल पहा.' },
    'kn-IN': { details: 'ಈ ಡೆಮೊ ಅರ್ಹತೆ, ಗುರುತು, ಬೆಲೆ, ಅಂಗಡಿ ಸಮಯ ಅಥವಾ ಲಭ್ಯತೆಯನ್ನು ಖಚಿತಪಡಿಸುವುದಿಲ್ಲ. ಸರಿಯಾದ ಮಾಹಿತಿಗಾಗಿ ನಿಮ್ಮ ರಾಜ್ಯದ ಸಾರ್ವಜನಿಕ ವಿತರಣಾ ಪೋರ್ಟಲ್ ಅಥವಾ ಅಧಿಕೃತ ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.', greeting: 'ನಮಸ್ಕಾರ! ನಾನು ಆವಾಜ್-ಎ-ರೇಷನ್ ಮಾದರಿ ಧ್ವನಿ ಸಹಾಯಕ. ಮಾದರಿ ಕಾರ್ಡ್ ಬಾಕಿ ಕೇಳಿ ಅಥವಾ ಡೀಲರ್ ಮೋಡ್‌ನಲ್ಲಿ ಮಾದರಿ ವಿತರಣೆಯನ್ನು ದಾಖಲಿಸಿ.', general: 'ಈ ಡೆಮೊದಲ್ಲಿ ಮಾದರಿ ಕಾರ್ಡ್ ಬಾಕಿಯನ್ನು ತೋರಿಸಬಹುದು ಅಥವಾ ವಿತರಣಾ ದಾಖಲೆಯನ್ನು ಸಿದ್ಧಪಡಿಸಬಹುದು. ಕಾರ್ಡ್ ಸಂಖ್ಯೆಯನ್ನು ಹೇಳಿ ಅಥವಾ ನಿಮ್ಮ ರಾಜ್ಯದ ಸಾರ್ವಜನಿಕ ವಿತರಣಾ ಪೋರ್ಟಲ್ ನೋಡಿ.' },
    'ta-IN': { details: 'இந்த டெமோ தகுதி, அடையாளம், விலை, கடை நேரம் அல்லது இருப்பை உறுதிப்படுத்தாது. சரியான தகவலுக்கு உங்கள் மாநில பொது விநியோக இணையதளம் அல்லது அங்கீகரிக்கப்பட்ட நியாயவிலைக் கடையை அணுகுங்கள்.', greeting: 'வணக்கம்! நான் ஆவாஸ்-இ-ரேஷன் மாதிரி குரல் உதவியாளர். மாதிரி அட்டை இருப்பைக் கேளுங்கள் அல்லது விற்பனையாளர் முறையில் மாதிரி விநியோகத்தைப் பதிவு செய்யுங்கள்.', general: 'இந்த டெமோவில் மாதிரி அட்டை இருப்பைக் காட்டலாம் அல்லது விநியோகப் பதிவைத் தயார் செய்யலாம். அட்டை எண்ணைக் கூறுங்கள் அல்லது உங்கள் மாநில பொது விநியோக இணையதளத்தைப் பாருங்கள்.' },
    'bn-IN': { details: 'এই ডেমো যোগ্যতা, পরিচয়, দাম, দোকানের সময় বা মজুত নিশ্চিত করতে পারে না। সঠিক তথ্যের জন্য রাজ্যের গণবণ্টন পোর্টাল বা অনুমোদিত রেশন দোকানে যোগাযোগ করুন।', greeting: 'নমস্কার! আমি আওয়াজ-ই-রেশনের নমুনা ভয়েস সহকারী। নমুনা কার্ডের অবশিষ্ট পরিমাণ জিজ্ঞাসা করুন বা ডিলার মোডে নমুনা বিতরণ নথিভুক্ত করুন।', general: 'এই ডেমোতে নমুনা কার্ডের অবশিষ্ট পরিমাণ দেখাতে বা বিতরণের নথি তৈরি করতে পারি। কার্ড নম্বর বলুন অথবা রাজ্যের গণবণ্টন পোর্টাল দেখুন।' }
  };
  const copy = replies[lang] || replies['hi-IN'];
  if (/time|timing|hours|samay|समय|दुकान|దుకాణం|సమయం|ಅಂಗಡಿ|ಸಮಯ|கடை|நேரம்|দোকান|সময়/i.test(q)) return copy.details;
  if (/document|दस्तावेज|कागज|आधार|ಪತ್ರ|ஆதார்|নথি|patramulu/i.test(q)) return copy.details;
  if (/price|cost|rate|कीमत|दाम|मुफ्त|ధర|விலை|দাম|ಬೆಲೆ/i.test(q)) return copy.details;
  if (/complaint|शिकायत|हेल्पलाइन|ఫిర్యాదు|புகார்|অভিযোগ|ದೂರು/i.test(q)) return copy.details;
  if (/portability|onorc|migration|दूसरा शहर|పోర్టబిలిటీ|இடமாற்றம்|স্থানান্তর/i.test(q)) return copy.details;
  if (/fingerprint|biometric|बायोमेट्रिक|వేలిముద్ర|கைரேகை|আঙুলের ছাপ|ಬಯೋಮೆಟ್ರಿಕ್/i.test(q)) return copy.details;
  if (/namaste|नमस्ते|hello|hi|help|मदद|నమస్కారం|வணக்கம்|নমস্কার|ನಮಸ್ಕಾರ/i.test(q)) return copy.greeting;
  return copy.general;
}
async function getSmartAawaazResponse(transcript, lang) {
  // If OpenAI API key is present and configured, attempt OpenAI response with 3.5s timeout
  if (process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY !== 'KEY_NOT_SET') {
    try {
      const langNames = {
        'hi-IN': 'Hindi',
        'te-IN': 'Telugu',
        'mr-IN': 'Marathi',
        'kn-IN': 'Kannada',
        'ta-IN': 'Tamil',
        'bn-IN': 'Bengali',
        'en-IN': 'Indian English'
      };
      const langName = langNames[lang] || 'Hindi';

      console.log(`[OPENAI] Calling gpt-4o-mini for "${transcript}" (${langName})...`);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            {
              role: 'system',
              content: `You are Aawaaz-e-Ration, a sample prototype for ration related questions. You are not an official government service and cannot verify eligibility, prices, stock, identity, or transactions.
Respond helpfully, politely, and concisely in 1 to 2 clear sentences suitable for speech synthesis.
You MUST reply strictly in ${langName} language using its native script (or English if requested).
For eligibility, prices, identity checks, biometric authentication, complaints, shop hours, or portability, explain that this prototype cannot confirm those details and direct the user to their state public distribution portal or authorised fair price shop.`
            },
            {
              role: 'user',
              content: transcript
            }
          ],
          max_tokens: 120,
          temperature: 0.6
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        const reply = data.choices?.[0]?.message?.content?.trim();
        if (reply) {
          console.log(`[OPENAI SUCCESS] Reply: "${reply}"`);
          return reply;
        }
      } else {
        const errJson = await res.json().catch(() => ({}));
        console.warn(`[OPENAI HTTP ${res.status}] ${errJson.error?.message || res.statusText}. Using localized intelligent engine.`);
      }
    } catch (err) {
      console.warn(`[OPENAI ERROR] ${err.message}. Using localized intelligent engine.`);
    }
  }

  // Robust Zero-Key Local Knowledge Engine Fallback
  return answerGeneralQuery(transcript, lang);
}

function buildBeneficiaryTts(lang, cardId, record, shopName, shopInfo) {
  const rice = record.rice_kg;
  const wheat = record.wheat_kg;
  const sugar = record.sugar_kg;
  const replies = {
    'hi-IN': `यह डेमो कार्ड ${cardId} का नमूना शेष है: चावल ${rice} किलो, गेहूं ${wheat} किलो और चीनी ${sugar} किलो। यह सरकारी रिकॉर्ड या लाइव दुकान की जानकारी नहीं है।`,
    'te-IN': `ఇది డెమో కార్డు ${cardId} నమూనా నిల్వ: బియ్యం ${rice} కిలోలు, గోధుమలు ${wheat} కిలోలు, చక్కెర ${sugar} కిలోలు. ఇది ప్రభుత్వ రికార్డు లేదా ప్రత్యక్ష దుకాణ సమాచారం కాదు.`,
    'en-IN': `Sample balance for demo card ${cardId}: ${rice} kilograms of rice, ${wheat} kilograms of wheat, and ${sugar} kilograms of sugar. This is not a government record or live shop information.`,
    'mr-IN': `डेमो कार्ड ${cardId} चा नमुना शिल्लक: तांदूळ ${rice} किलो, गहू ${wheat} किलो आणि साखर ${sugar} किलो. ही सरकारी नोंद किंवा थेट दुकानाची माहिती नाही.`,
    'kn-IN': `ಡೆಮೋ ಕಾರ್ಡ್ ${cardId} ಮಾದರಿ ಬಾಕಿ: ಅಕ್ಕಿ ${rice} ಕೆಜಿ, ಗೋಧಿ ${wheat} ಕೆಜಿ ಮತ್ತು ಸಕ್ಕರೆ ${sugar} ಕೆಜಿ. ಇದು ಸರ್ಕಾರಿ ದಾಖಲೆ ಅಥವಾ ನೇರ ಅಂಗಡಿ ಮಾಹಿತಿ ಅಲ್ಲ.`,
    'ta-IN': `டெமோ அட்டை ${cardId} மாதிரி இருப்பு: அரிசி ${rice} கிலோ, கோதுமை ${wheat} கிலோ, சர்க்கரை ${sugar} கிலோ. இது அரசு பதிவு அல்லது நேரடி கடைத் தகவல் அல்ல.`,
    'bn-IN': `ডেমো কার্ড ${cardId}-এর নমুনা অবশিষ্ট: চাল ${rice} কেজি, গম ${wheat} কেজি এবং চিনি ${sugar} কেজি। এটি সরকারি রেকর্ড বা দোকানের সরাসরি তথ্য নয়।`
  };
  return replies[lang] || replies['hi-IN'];

}

function buildDealerTts(lang, cardId, itemObj, qty) {
  const itemName = itemObj.label;
  if (lang === 'te-IN') {
    return `కార్డ్ ${cardId} నమోదు చేయబడింది. ${qty} కిలోల ${itemObj.telugu || 'సరుకు'} విజయవంతంగా తగ్గించబడింది.`;
  }
  if (lang === 'mr-IN') {
    return `कार्ड ${cardId} नोंदवले गेले. ${qty} किलो ${itemObj.marathi || 'धान्य'} यशस्वीरित्या वजा केले.`;
  }
  if (lang === 'kn-IN') {
    return `ಕಾರ್ಡ್ ${cardId} ದಾಖಲಿಸಲಾಗಿದೆ. ${qty} ಕೆಜಿ ಧಾನ್ಯವನ್ನು ಯಶಸ್ವಿಯಾಗಿ ಕಡಿತಗೊಳಿಸಲಾಗಿದೆ.`;
  }
  if (lang === 'ta-IN') {
    return `குடும்ப அட்டை ${cardId} பதிவு செய்யப்பட்டது. ${qty} கிலோ தானியம் வெற்றிகரமாக வழங்கப்பட்டது.`;
  }
  if (lang === 'bn-IN') {
    return `কার্ড ${cardId} নথিভুক্ত হয়েছে। ${qty} কেজি খাদ্যশস্য সফলভাবে বিতরণ করা হয়েছে।`;
  }
  if (lang === 'en-IN') {
    return `Card ${cardId} logged. ${qty} kg ${itemName} deducted successfully.`;
  }
  return `कार्ड ${cardId} दर्ज हुआ। ${qty} किलो ${itemObj.hindi || 'अनाज'} सफलतापूर्वक घटाया गया।`;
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
    id: `TX-${Date.now().toString(36).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    card_id: cardId,
    beneficiary_name: record ? record.name : `Beneficiary #${cardId}`,
    item: itemObj.label,
    quantity,
    unit: 'kg',
    auth_method: authMethod || 'Voice demo',
    status: 'Logged'
  };

  mockDb.transactions.unshift(tx);
  saveDb();
  return { tx, record };
}

// Health check
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'Aawaaz-e-Ration', ...getEngineStatus() });
});

// App State
app.get('/api/state', (req, res) => {
  res.json({
    engine: getEngineStatus(),
    beneficiaries: mockDb.beneficiaries,
    shops: mockDb.shops,
    transactions: mockDb.transactions
  });
});

// Reset
app.post('/api/reset', (req, res) => {
  mockDb = JSON.parse(JSON.stringify(DEFAULT_SEED));
  saveDb();
  res.json({
    status: 'SUCCESS',
    beneficiaries: mockDb.beneficiaries,
    shops: mockDb.shops,
    transactions: mockDb.transactions
  });
});

// Main Voice Processing Engine
app.post('/api/process-voice', async (req, res) => {
  const {
    transcript = '',
    user_type = 'BENEFICIARY',
    confidence = 0.95,
    language = 'hi-IN',
    require_confirmation = false,
    confirm_action = null,
  pending_tx = null,
  pending_tx_token = null
  } = req.body || {};

  const engine = getEngineStatus();
  const text = String(transcript).trim().toLowerCase();

  // 1. Confirmation Action Handling (Haan / Na)
  const pendingRecord = pending_tx_token && pendingDealerTransactions.get(pending_tx_token);
  const isConfirmed = confirm_action === 'YES' || /\b(haan|han|ha|yes|correct|sahi|ok|theek|avunu|hoy|hou|हाँ|हां|सही|అవును|சரி|ஆம்|হ্যাঁ)\b/i.test(text);
  if (pendingRecord && isConfirmed) {
    pendingDealerTransactions.delete(pending_tx_token);
    const itemObj = pendingRecord.itemObj || { key: 'rice_kg', label: 'Rice', hindi: 'chawal', telugu: 'biyyam' };
    const { tx, record } = commitDealerTransaction(
      pendingRecord.card_id,
      itemObj,
      pendingRecord.quantity,
      'Voice confirmed'
    );

    return res.json({
      status: 'SUCCESS',
      intent: 'LOG_TRANSACTION',
      play_chime: true,
      parsed: { card_id: pendingRecord.card_id, item: itemObj.label, quantity: pendingRecord.quantity },
      tts_response: buildDealerTts(language, pendingRecord.card_id, itemObj, pendingRecord.quantity),
      ui_payload: {
        card_id: pendingRecord.card_id,
        beneficiary_name: record?.name || `Card #${pendingRecord.card_id}`,
        rice: record ? `${record.rice_kg} kg` : 'Sample account',
        wheat: record ? `${record.wheat_kg} kg` : 'Sample account',
        sugar: record ? `${record.sugar_kg} kg` : 'Sample account',
        shop_name: record?.shop || '',
        shop_status: record ? `${record.shop} (Sample queue)` : 'Sample account',
        item: `${pendingRecord.quantity}kg ${itemObj.label}`,
        status: 'Logged',
        transaction: tx,
        updated_record: record || null,
        rice: record ? `${record.rice_kg} kg` : 'Sample account',
        wheat: record ? `${record.wheat_kg} kg` : 'Sample account',
        sugar: record ? `${record.sugar_kg} kg` : 'Sample account',
        shops: mockDb.shops
      }
    });
  }

  if (pendingRecord && (confirm_action === 'NO' || /\b(na|nahi|no|cancel|galat|kaadhu|nako|illai|नहीं|गलत|కాదు|లేదు|இல்லை|வேண்டாம்|না|নয়)\b/i.test(text))) {
    pendingDealerTransactions.delete(pending_tx_token);
    return res.json({
      status: 'CANCELLED',
      intent: 'CANCEL_TRANSACTION',
      tts_response: ({
        'hi-IN': 'डेमो प्रविष्टि रद्द की गई। चाहें तो सही जानकारी फिर से बोलें।',
        'te-IN': 'డెమో నమోదు రద్దు చేయబడింది. కావాలంటే సరైన వివరాలను మళ్లీ చెప్పండి.',
        'en-IN': 'Demo entry cancelled. Speak the corrected details if you want to try again.',
        'mr-IN': 'डेमो नोंद रद्द केली. हवे असल्यास योग्य माहिती पुन्हा सांगा.',
        'kn-IN': 'ಮಾದರಿ ದಾಖಲೆ ರದ್ದಾಗಿದೆ. ಬೇಕಿದ್ದರೆ ಸರಿಯಾದ ವಿವರಗಳನ್ನು ಮತ್ತೆ ಹೇಳಿ.',
        'ta-IN': 'டெமோ பதிவு ரத்து செய்யப்பட்டது. விரும்பினால் சரியான விவரங்களை மீண்டும் சொல்லுங்கள்.',
        'bn-IN': 'নমুনা নথিভুক্তি বাতিল হয়েছে। চাইলে সঠিক তথ্য আবার বলুন।'
      })[language] || 'डेमो प्रविष्टि रद्द की गई।',
      ui_payload: { status: 'Cancelled' }
    });
  }

  // 2. Noise Detection
  if (typeof confidence === 'number' && confidence < 0.65) {
    return res.json({
      status: 'LOW_CONFIDENCE',
      intent: 'NOISE_RECOVERY',
      confidence,
      tts_response: ({
        'hi-IN': 'आवाज़ साफ़ नहीं मिली। कृपया फिर से बोलें।',
        'te-IN': 'మాటలు స్పష్టంగా వినిపించలేదు. దయచేసి మళ్లీ చెప్పండి.',
        'en-IN': 'I could not hear that clearly. Please try again.',
        'mr-IN': 'आवाज स्पष्ट ऐकू आली नाही. कृपया पुन्हा बोला.',
        'kn-IN': 'ಮಾತು ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಹೇಳಿ.',
        'ta-IN': 'தெளிவாகக் கேட்கவில்லை. மீண்டும் சொல்லுங்கள்.',
        'bn-IN': 'কথাটি স্পষ্ট শোনা যায়নি। আবার বলুন।'
      })[language] || 'आवाज़ साफ़ नहीं मिली। कृपया फिर से बोलें।',
      ui_payload: { reason: 'Low confidence' }
    });
  }

  const extractedCardId = extractCardId(text);

  // 3. DEALER TRANSACTION WORKFLOW
  // Only trigger transaction logging if user is DEALER AND explicitly spoke a distribution action verb (de diya, deduct, log, vitran, given)
  const isDealerAction = user_type === 'DEALER' && (
    /de\s*diya|diya|dedo|dediya|log|deduct|baanta|baat|issue|given|distribute|vitran|vitaran/i.test(text) ||
    /दे\s*दिया|दिया|देदो|देना|बांट|वितरण|काट|काटो/i.test(text) ||
    /ఇచ్చాను|ఇచ్చాం|పంపిణీ|నమోదు/i.test(text)
  );

  if (isDealerAction) {
    if (!extractedCardId) {
      const askCardMsg = ({
        'hi-IN': 'डेमो प्रविष्टि के लिए कार्ड नंबर बताएं, जैसे 1024 या 4821।',
        'te-IN': 'డెమో నమోదు కోసం కార్డు నంబరు చెప్పండి. ఉదాహరణకు 1024 లేదా 4821.',
        'en-IN': 'Say a card number for the demo entry, such as 1024 or 4821.',
        'mr-IN': 'डेमो नोंदीसाठी कार्ड क्रमांक सांगा, उदा. 1024 किंवा 4821.',
        'kn-IN': 'ಮಾದರಿ ದಾಖಲೆಗಾಗಿ ಕಾರ್ಡ್ ಸಂಖ್ಯೆಯನ್ನು ಹೇಳಿ. ಉದಾಹರಣೆಗೆ 1024 ಅಥವಾ 4821.',
        'ta-IN': 'டெமோ பதிவுக்கான அட்டை எண்ணைச் சொல்லுங்கள். உதாரணம்: 1024 அல்லது 4821.',
        'bn-IN': 'নমুনা নথির জন্য কার্ড নম্বর বলুন, যেমন 1024 বা 4821।'
      })[language] || 'डेमो प्रविष्टि के लिए कार्ड नंबर बताएं।';
      return res.json({
        status: 'SUCCESS',
        intent: 'NEED_CARD_NUMBER',
        tts_response: askCardMsg,
        ui_payload: { prompt: askCardMsg }
      });
    }

    const cardId = extractedCardId;
    const record = mockDb.beneficiaries[cardId] || { name: `Card #${cardId}`, rice_kg: 20, wheat_kg: 10, sugar_kg: 2, shop: 'Sita Shop' };
    const itemObj = extractItem(text) || { key: 'rice_kg', label: 'Rice', hindi: 'chawal', telugu: 'biyyam', marathi: 'tandul' };
    const quantity = extractQuantity(text, cardId) || 5;
    const confirmationToken = crypto.randomBytes(24).toString('hex');
    pendingDealerTransactions.set(confirmationToken, {
      card_id: cardId,
      itemObj,
      quantity,
      created_at: Date.now()
    });
    return res.json({
      status: 'NEEDS_CONFIRMATION',
      intent: 'CONFIRM_TRANSACTION',
      parsed: { card_id: cardId, item: itemObj.label, quantity, itemObj },
      pending_tx_token: confirmationToken,
      tts_response: ({
        'hi-IN': `डेमो: कार्ड ${cardId} के लिए ${quantity} किलो ${itemObj.hindi || itemObj.label}। क्या यह सही है? हाँ या नहीं कहें।`,
        'te-IN': `డెమో: కార్డు ${cardId} కోసం ${quantity} కిలోల ${itemObj.telugu || itemObj.label}. ఇది సరైనదా? అవును లేదా కాదు చెప్పండి.`,
        'en-IN': `Demo: ${quantity} kilograms of ${itemObj.label} for card ${cardId}. Is that correct? Say yes or no.`,
        'mr-IN': `डेमो: कार्ड ${cardId} साठी ${quantity} किलो ${itemObj.marathi || itemObj.label}. हे बरोबर आहे का? हो किंवा नाही सांगा.`,
        'kn-IN': `ಮಾದರಿ: ಕಾರ್ಡ್ ${cardId} ಗೆ ${quantity} ಕೆಜಿ ${itemObj.label}. ಇದು ಸರಿಯೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಎಂದು ಹೇಳಿ.`,
        'ta-IN': `டெமோ: அட்டை ${cardId}-க்கு ${quantity} கிலோ ${itemObj.label}. இது சரியா? ஆம் அல்லது இல்லை என்று சொல்லுங்கள்.`,
        'bn-IN': `নমুনা: কার্ড ${cardId}-এর জন্য ${quantity} কেজি ${itemObj.label}। ঠিক আছে? হ্যাঁ বা না বলুন।`
      })[language] || `डेमो: कार्ड ${cardId} के लिए ${quantity} किलो ${itemObj.label}। सही है?`,
      ui_payload: {
        card_id: cardId,
        beneficiary_name: record.name,
        item: `${quantity} kg ${itemObj.label}`
      }
    });
  }

  // 4. BENEFICIARY QUOTA CHECK (Explicit inquiry with Card ID or Quota terms)
  const isExplicitQuotaQuery = extractedCardId || /\b(quota|balance|mera card|check|kitna bacha|kitna baki|kitna milna|shillak|entha undi)\b|कोटा|बाकी|शिल्लक|ಮಿಕ್ಕ|மீதம்|বাকি|బాకీ/i.test(text);

  if (isExplicitQuotaQuery && extractedCardId) {
    const cardId = extractedCardId;
    const record = mockDb.beneficiaries[cardId];
    if (record) {
      const shopName = extractShop(text, record.shop);
      const shopInfo = mockDb.shops[shopName] || mockDb.shops['Sita Shop'];
      const ttsResponse = buildBeneficiaryTts(language, cardId, record, shopName, shopInfo);

      return res.json({
        status: 'SUCCESS',
        intent: 'QUERY_STOCK_QUOTA',
        parsed: { card_id: cardId, shop: shopName },
        tts_response: ttsResponse,
        ui_payload: {
          card_id: cardId,
          beneficiary_name: record.name,
          category: record.category,
          rice: `${record.rice_kg} kg`,
          wheat: `${record.wheat_kg} kg`,
          sugar: `${record.sugar_kg} kg`,
          shop_name: shopName,
          shop_status: `${shopName} (Demo only)`
        }
      });
    } else {
      const notFoundMsg = ({
        'hi-IN': `डेमो कार्ड ${cardId} नहीं मिला। उपलब्ध नमूना नंबर 1024, 4821 और 7392 हैं।`,
        'te-IN': `డెమో కార్డు ${cardId} కనబడలేదు. అందుబాటులో ఉన్న నమూనా నంబర్లు 1024, 4821, 7392.`,
        'en-IN': `Demo card ${cardId} was not found. Sample numbers are 1024, 4821, and 7392.`,
        'mr-IN': `डेमो कार्ड ${cardId} सापडले नाही. उपलब्ध नमुना क्रमांक 1024, 4821 आणि 7392 आहेत.`,
        'kn-IN': `ಡೆಮೋ ಕಾರ್ಡ್ ${cardId} ಸಿಗಲಿಲ್ಲ. ಲಭ್ಯ ಮಾದರಿ ಸಂಖ್ಯೆಗಳು 1024, 4821 ಮತ್ತು 7392.`,
        'ta-IN': `டெமோ அட்டை ${cardId} கிடைக்கவில்லை. மாதிரி எண்கள் 1024, 4821, 7392.`,
        'bn-IN': `ডেমো কার্ড ${cardId} পাওয়া যায়নি। নমুনা নম্বর ১০২৪, ৪৮২১ এবং ৭৩৯২।`
      })[language] || `डेमो कार्ड ${cardId} नहीं मिला।`;
      return res.json({
        status: 'SUCCESS',
        intent: 'GENERAL_QUERY',
        tts_response: notFoundMsg,
        ui_payload: { question: transcript, answer: notFoundMsg }
      });
    }
  }

  // 5. GENERAL & RANDOM QUESTIONS (Conversational AI with Polish)
  const polishedResponse = await getSmartAawaazResponse(transcript, language);
  return res.json({
    status: 'SUCCESS',
    intent: 'GENERAL_QUERY',
    parsed: { query: transcript },
    tts_response: polishedResponse,
    ui_payload: {
      question: transcript,
      answer: polishedResponse,
      type: 'Aawaaz Intelligent Assistance'
    }
  });
});

// Forecast API
app.get('/api/forecast', (req, res) => {
  const txList = mockDb.transactions || [];
  const now = new Date();
  const forecast = {};

  for (const shopName in mockDb.shops) {
    const shop = mockDb.shops[shopName];
    forecast[shopName] = {};
    for (const commodity of ['rice_kg', 'wheat_kg', 'sugar_kg']) {
      const currentStock = shop.stock[commodity] || 0;
      const days = Math.round(currentStock / 15);
      const label = commodity.replace('_kg', '').charAt(0).toUpperCase() + commodity.replace('_kg', '').slice(1);
      forecast[shopName][commodity] = {
        label,
        current_stock: currentStock,
        avg_daily_rate: 15,
        days_remaining: days,
        severity: days < 5 ? 'CRITICAL' : days < 15 ? 'WARNING' : 'OK'
      };
    }
  }

  res.json({ forecast, calculated_at: now.toISOString() });
});

// Alerts
app.get('/api/alerts', (req, res) => {
  const alerts = [];
  for (const shopName in mockDb.shops) {
    const shop = mockDb.shops[shopName];
    for (const commodity of ['rice_kg', 'wheat_kg', 'sugar_kg']) {
      const stock = shop.stock[commodity] || 0;
      const label = commodity.replace('_kg', '').charAt(0).toUpperCase() + commodity.replace('_kg', '').slice(1);
      if (stock < 50) {
        alerts.push({
          shop: shopName,
          commodity: label,
          stock_remaining: stock,
          message: `${label} at ${shopName} is low: ${stock} kg remaining`
        });
      }
    }
  }
  res.json({ alerts, count: alerts.length });
});

// Queue
app.get('/api/queue/:shopName', (req, res) => {
  const shopName = decodeURIComponent(req.params.shopName);
  const shop = mockDb.shops[shopName];
  if (!shop) return res.status(404).json({ error: 'Shop not found' });
  res.json({ shop: shopName, queue_count: shop.queue_count, status: shop.status });
});

app.post('/api/queue/simulate', (req, res) => {
  for (const shopName in mockDb.shops) {
    const change = Math.floor(Math.random() * 5) - 2;
    mockDb.shops[shopName].queue_count = Math.max(0, mockDb.shops[shopName].queue_count + change);
  }
  saveDb();
  res.json({ status: 'SIMULATED', shops: Object.entries(mockDb.shops).map(([name, s]) => ({ name, queue_count: s.queue_count })) });
});

// Receipts
app.get('/api/receipt/:txId', (req, res) => {
  const tx = mockDb.transactions.find(t => t.id === req.params.txId);
  if (!tx) return res.status(404).json({ error: 'Transaction not found' });
  const bene = mockDb.beneficiaries[tx.card_id];
  const shopName = bene ? bene.shop : 'Unknown';
  const shop = mockDb.shops[shopName];

  res.json({
    receipt: {
      tx_id: tx.id,
      timestamp: tx.timestamp,
      card_id: tx.card_id,
      full_card_number: bene ? bene.full_card_number : `XXXX XXXX ${tx.card_id}`,
      beneficiary_name: tx.beneficiary_name,
      category: bene ? bene.category : 'Unknown',
      item: tx.item,
      quantity: tx.quantity,
      unit: tx.unit,
      auth_method: tx.auth_method,
      status: tx.status,
      shop_name: shopName,
      shop_id: shop ? shop.id : 'FPS-101',
      dealer_name: shop ? shop.dealer_name : 'Authorized Dealer',
    verification_hash: null
    }
  });
});

// Dashboard statistics
app.get('/api/dashboard/stats', (req, res) => {
  const totalBeneficiaries = Object.keys(mockDb.beneficiaries).length;
  const totalTransactions = mockDb.transactions.length;
  const openShops = Object.values(mockDb.shops).filter(s => s.status === 'Open').length;
  const totalShops = Object.keys(mockDb.shops).length;

  res.json({
    summary: {
      total_beneficiaries: totalBeneficiaries,
      total_transactions: totalTransactions,
      open_shops: openShops,
      total_shops: totalShops,
      low_stock_alerts: 1
    },
    category_breakdown: { "PHH (Priority Household)": 2, "AAY (Antyodaya)": 1 },
    total_distributed: { rice: 15, wheat: 10, sugar: 2 },
    transactions_by_day: { "2026-11-29": 1 },
    shops: mockDb.shops
  });
});

app.listen(PORT, () => {
  console.log(`Aawaaz-e-Ration live on http://localhost:${PORT}`);
});
