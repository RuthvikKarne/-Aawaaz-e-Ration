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

  return null; // Return null if not identified
}

function extractItem(text) {
  if (/gehun|gehu|wheat|godhuma|godhumai|atta|gom|गेहूं|गेहू|गहू|గోధుమ|கோதுமை|গম/i.test(text)) {
    return { key: 'wheat_kg', label: 'Wheat', hindi: 'gehun', telugu: 'godhumalu', marathi: 'gahu' };
  }
  if (/chini|sugar|shakkar|panchadara|sakhar|चीनी|शक्कर|साखर|చక్కెర|சர்க்கரை|চিনি/i.test(text)) {
    return { key: 'sugar_kg', label: 'Sugar', hindi: 'chini', telugu: 'panchadara', marathi: 'sakhar' };
  }
  if (/chawal|rice|biyyam|tandul|arisi|chal|चावल|तांदूळ|బియ్యం|அரிசி|চাল/i.test(text)) {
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
  const q = text.toLowerCase();

  // 1. Timing / Opening hours
  if (/time|timing|kab khulta|kab band|hours|samay|समय|टाइम|वक़्त|वेळ|opening|when open|eppudu|velalu|వేళలు|సమయం|ಸಮಯ|நேரம்|সময়/i.test(q)) {
    if (lang === 'te-IN') return 'రేషన్ దుకాణం ఉదయం 8:00 నుండి మధ్యాహ్నం 1:00 వరకు, సాయంత్రం 4:00 నుండి రాత్రి 8:00 వరకు తెరిచి ఉంటుంది.';
    if (lang === 'mr-IN') return 'रेशन दुकान सकाळी ८:०० ते दुपारी १:०० आणि संध्याकाळी ४:०० ते रात्री ८:०० पर्यंत उघडे असते.';
    if (lang === 'kn-IN') return 'ರೇಷನ್ ಅಂಗಡಿಯು ಬೆಳಿಗ್ಗೆ 8:00 ರಿಂದ ಮಧ್ಯಾಹ್ನ 1:00 ರವರೆಗೆ ಮತ್ತು ಸಂಜೆ 4:00 ರಿಂದ ರಾತ್ರಿ 8:00 ರವರೆಗೆ ತೆರೆದಿರುತ್ತದೆ.';
    if (lang === 'ta-IN') return 'நியாயவிலைக் கடை காலை 8:00 மணி முதல் மதியம் 1:00 மணி வரையிலும், மாலை 4:00 மணி முதல் இரவு 8:00 மணி வரையிலும் செயல்படும்.';
    if (lang === 'bn-IN') return 'রেশন দোকান সকাল ৮:০০ থেকে দুপুর ১:০০ এবং বিকেল ৪:০০ থেকে রাত ৮:০০ পর্যন্ত খোলা থাকে।';
    if (lang === 'en-IN') return 'Fair price ration shops operate from 8:00 AM to 1:00 PM and 4:00 PM to 8:00 PM on all working days.';
    return 'राशन दुकान सुबह 8:00 बजे से दोपहर 1:00 बजे तक, और शाम 4:00 बजे से रात 8:00 बजे तक खुली रहती है।';
  }

  // 2. Documents required / पात्रता / Documents / New Card / eKYC
  if (/document|kaagaz|kagaz|कागज़|कागजात|दस्तावेज|पात्रता|proof|aadhaar|आधार|patrata|documents|patramulu|పత్రాలు|ఆధార్|apply|new card|naya card|नया कार्ड|ekyc|e-kyc/i.test(q)) {
    if (lang === 'te-IN') return 'రేషన్ తీసుకోవడానికి మీ ఆధార్ కార్డు మరియు రేషన్ కార్డు నంబరు సరిపోతుంది. ఈ-కేవైసీ కోసం బయోమెట్రిక్ వేలిముద్ర తప్పనిసరి.';
    if (lang === 'mr-IN') return 'रेशन घेण्यासाठी आपले आधार कार्ड आणि रेशन कार्ड आवश्यक आहे. ई-केवायसीसाठी बायोमेट्रिक अंगठा अनिवार्य आहे.';
    if (lang === 'kn-IN') return 'ರೇಷನ್ ಪಡೆಯಲು ಆಧಾರ್ ಕಾರ್ಡ್ ಮತ್ತು ರೇಷನ್ ಕಾರ್ಡ್ ಸಂಖ್ಯೆ ಅಗತ್ಯವಿದೆ. ಬಯೋಮೆಟ್ರಿಕ್ ದೃಢೀಕರಣ ಕಡ್ಡಾಯವಾಗಿದೆ.';
    if (lang === 'ta-IN') return 'ரேஷன் பெற ஆதார் அட்டை மற்றும் குடும்ப அட்டை எண் அவசியம். பயோமெட்ரிக் கைரேகை சரிபார்ப்பு கட்டாயமாகும்.';
    if (lang === 'bn-IN') return 'রেশন তোলার জন্য আধার কার্ড এবং রেশন কার্ড প্রয়োজন। বায়োমেট্রিক আঙুলের ছাপ যাচাইকরণ বাধ্যতামূলক।';
    if (lang === 'en-IN') return 'This local demo cannot verify identity or eligibility. Please check your state public distribution portal or ask your fair price shop for current requirements.';
    return 'यह स्थानीय डेमो पहचान या पात्रता की पुष्टि नहीं कर सकता। वर्तमान जानकारी के लिए अपने राज्य के सार्वजनिक वितरण पोर्टल या उचित मूल्य दुकान से पूछें।';
  }

  // 3. Price / Cost / Rate / Free
  if (/price|cost|rate|paisa|kitna rupay|daam|kimat|कीमत|दाम|रुपये|मुफ्त|फ्री|dharalu|ధర|ఉచితం|free|charges|muft|sulka|இலவசம்|বিনামূল্যে/i.test(q)) {
    if (lang === 'te-IN') return 'NFSA మరియు పిఎంజికెఎవై పథకం కింద అర్హులైన లబ్ధిదారులకు బియ్యం మరియు గోధుమలు ఉచితంగా పంపిణీ చేయబడుతున్నాయి.';
    if (lang === 'mr-IN') return 'NFSA व पीएमजीकेएवाय योजनेअंतर्गत पात्र लाभार्थ्यांना तांदूळ आणि गहू मोफत वितरित केले जातात.';
    if (lang === 'kn-IN') return 'NFSA ಯೋಜನೆಯಡಿ ಅರ್ಹ ಫಲಾನುಭವಿಗಳಿಗೆ ಅಕ್ಕಿ ಮತ್ತು ಗೋಧಿಯನ್ನು ಸಂಪೂರ್ಣವಾಗಿ ಉಚಿತವಾಗಿ ನೀಡಲಾಗುತ್ತದೆ.';
    if (lang === 'ta-IN') return 'தேசிய உணவுப் பாதுகாப்புச் சட்டத்தின் கீழ் தகுதியுள்ள அட்டைதாரர்களுக்கு அரிசி மற்றும் கோதுமை முற்றிலும் இலவசமாக வழங்கப்படுகிறது.';
    if (lang === 'bn-IN') return 'এনএফএসএ প্রকল্পের আওতায় যোগ্য পরিবারগুলোকে চাল ও গম বিনামূল্যে বিতরণ করা হয়।';
    if (lang === 'en-IN') return 'This prototype does not confirm current prices or eligibility. Check your state public distribution portal or ask your fair price shop.';
    return 'यह प्रोटोटाइप मौजूदा कीमत या पात्रता की पुष्टि नहीं करता। अपने राज्य के सार्वजनिक वितरण पोर्टल या उचित मूल्य दुकान से जानकारी लें।';
  }

  // 4. Complaint / Helpline / Toll-free
  if (/complaint|shikayat|शिकायत|हेल्पलाइन|कॉल|helpline|toll free|officer|number|phone|call|problem|ఫిర్యాదు|హెల్ప్‌లైన్|புகார்/i.test(q)) {
    if (lang === 'te-IN') return 'ఏదైనా సమస్య లేదా ఫిర్యాదు కోసం జాతీయ టోల్ ఫ్రీ హెల్ప్‌లైన్ నంబర్ 1967 కు కాల్ చేయవచ్చు.';
    if (lang === 'mr-IN') return 'कोणत्याही तक्रारीसाठी राष्ट्रीय टोल-फ्री क्रमांक १९६७ किंवा १८००-२२-४९५० वर संपर्क साधा.';
    if (lang === 'kn-IN') return 'ಯಾವುದೇ ದೂರು ಅಥವಾ ಸಹಾಯಕ್ಕಾಗಿ ರಾಷ್ಟ್ರೀಯ ಟೋಲ್-ಫ್ರೀ ಸಂಖ್ಯೆ 1967 ಕ್ಕೆ ಕರೆ ಮಾಡಿ.';
    if (lang === 'ta-IN') return 'ஏதேனும் புகார் அல்லது உதவிக்கு தேசிய கட்டணமில்லா உதவி எண் 1967 ஐ தொடர்பு கொள்ளவும்.';
    if (lang === 'bn-IN') return 'যেকোনো অভিযোগ বা সহায়তার জন্য জাতীয় টোল-ফ্রি হেল্পলাইন নম্বর ১৯৬৭-এ কল করুন।';
    if (lang === 'en-IN') return 'This demo cannot file a complaint. Use the grievance contact listed by your state public distribution department.';
    return 'यह डेमो शिकायत दर्ज नहीं कर सकता। अपने राज्य के सार्वजनिक वितरण विभाग की शिकायत सेवा का उपयोग करें।';
  }

  // 5. Portability / One Nation One Ration Card (ONORC)
  if (/dusre|other city|onorc|one nation|gaon|shahar|portability|migration|पोर्टेबिलिटी|दूसरा शहर/i.test(q)) {
    if (lang === 'te-IN') return 'అవును, వన్ నేషన్ వన్ రేషన్ కార్డ్ ద్వారా మీరు భారతదేశంలోని ఏ రేషన్ దుకాణం నుండైనా మీ కోటాను పొందవచ్చు.';
    if (lang === 'mr-IN') return 'होय, वन नेशन वन रेशन कार्ड द्वारे आपण देशभरात कोणत्याही अधिकृत दुकानातून रेशन घेऊ शकता.';
    if (lang === 'kn-IN') return 'ಹೌದು, ಒನ್ ನೇಷನ್ ಒನ್ ರೇಷನ್ ಕಾರ್ಡ್ ಮೂಲಕ ನೀವು ದೇಶದ ಯಾವುದೇ ನ್ಯಾಯಬೆಲೆ ಅಂಗಡಿಯಿಂದ ನಿಮ್ಮ ಪಡಿತರವನ್ನು ಪಡೆಯಬಹುದು.';
    if (lang === 'ta-IN') return 'ஆம், ஒரே நாடு ஒரே குடும்ப அட்டை திட்டம் மூலம் நீங்கள் இந்தியாவில் உள்ள எந்த ஒரு நியாயவிலைக் கடையிலும் ரேஷன் பெற்றுக்கொள்ளலாம்.';
    if (lang === 'bn-IN') return 'হ্যাঁ, ওয়ান নেশন ওয়ান রেশন কার্ডের মাধ্যমে আপনি ভারতের যেকোনো রেশন দোকান থেকে খাদ্যশস্য সংগ্রহ করতে পারেন।';
    if (lang === 'en-IN') return 'This prototype cannot confirm portability or shop eligibility. Check with an authorised fair price shop or your state public distribution portal.';
    return 'यह प्रोटोटाइप पोर्टेबिलिटी या दुकान की पात्रता की पुष्टि नहीं कर सकता। अधिकृत दुकान या अपने राज्य के सार्वजनिक वितरण पोर्टल से जांचें।';
  }

  // 6. Biometric failure / Fingerprint
  if (/fingerprint|angootha|अंगूठा|बायोमेट्रिक|biometric|match nahi|failed|వేలిముద్ర|கைரேகை/i.test(q)) {
    if (lang === 'te-IN') return 'వేలిముద్ర రాకపోతే ఐరిస్ స్కానర్ లేదా ఆధార్ ఓటీపీ ద్వారా ధృవీకరణ చేసి రేషన్ పొందవచ్చు.';
    if (lang === 'mr-IN') return 'अंगठ्याचा ठसा न आल्यास आयरीस स्कॅन किंवा आधार ओटीपी द्वारे रेशन प्राप्त करता येते.';
    if (lang === 'kn-IN') return 'ಬಯೋಮೆಟ್ರಿಕ್ ಹೊಂದಾಣಿಕೆಯಾಗದಿದ್ದರೆ ಐರಿಸ್ ಸ್ಕ್ಯಾನ್ ಅಥವಾ ಒಟಿಪಿ ಮೂಲಕ ಪಡಿತರ ಪಡೆಯಬಹುದು.';
    if (lang === 'ta-IN') return 'கைரேகை சரியாகப் பொருந்தாவிட்டால் கண் கருவிழி ஸ்கேன் அல்லது ஓடிபி மூலம் ரேஷன் பெறலாம்.';
    if (lang === 'bn-IN') return 'আঙুলের ছাপ না মিললে আইরিস স্ক্যান বা আধার ওটিপির মাধ্যমে রেশন পাওয়া সম্ভব।';
    if (lang === 'en-IN') return 'This demo does not verify biometrics. Ask your fair price shop about approved authentication alternatives.';
    return 'यह डेमो बायोमेट्रिक जांच नहीं करता। मान्य दूसरे तरीकों के लिए उचित मूल्य दुकान से पूछें।';
  }

  // 7. Generic greeting / What is this?
  if (/namaste|नमस्ते|hello|hi|kaun ho|कौन हो|क्या है|kya hai|help|madad|मदद|bagunnara|బాగున్నారా|vanakkam|வணக்கம்|namaskara|ನಮಸ್ಕಾರ|kem cho/i.test(q)) {
    if (lang === 'te-IN') return 'నమస్కారం! నేను ఆవాజ్-ఎ-రేషన్ వాయిస్ అసిస్టెంట్‌ని. మీ రేషన్ కార్డ్ కోటా, దుకాణం సమాచారం లేదా ఏదైనా ప్రశ్న అడగండి.';
    if (lang === 'mr-IN') return 'नमस्कार! मी आवाझ-ए-रेशन व्हॉइस असिस्टंट आहे. आपला रेशन कार्ड नंबर, शिल्लक किंवा कोणताही प्रश्न विचारा.';
    if (lang === 'kn-IN') return 'ನಮಸ್ಕಾರ! ನಾನು ಆವಾಜ್-ಎ-ರೇಷನ್ ಧ್ವನಿ ಸಹಾಯಕ. ನಿಮ್ಮ ಪಡಿತರ ಕೋಟಾ, ಅಂಗಡಿ ಸಮಯ ಅಥವಾ ಯಾವುದೇ ಪ್ರಶ್ನೆ ಕೇಳಿ.';
    if (lang === 'ta-IN') return 'வணக்கம்! நான் ஆவாஸ்-இ-ரேஷன் குரல் உதவியாளர். உங்கள் குடும்ப அட்டை விவரங்கள் அல்லது ஏதேனும் கேள்விகளைக் கேட்கலாம்.';
    if (lang === 'bn-IN') return 'নমস্কার! আমি আওয়াজ-ই-রেশন ভয়েস সহকারী। আপনার রেশন কোটা বা যেকোনো প্রশ্ন জিজ্ঞাসা করতে পারেন।';
    if (lang === 'en-IN') return 'Hello! I am Aawaaz-e-Ration voice assistant. You can ask about your monthly food quota, depot queues, or any PDS welfare question.';
    return 'नमस्ते! मैं आवाज़-ए-राशन वॉयस सहायक हूँ। आप अपने राशन कार्ड का कोटा, दुकान की कतार, या योजना संबंधी कोई भी प्रश्न पूछ सकते हैं।';
  }

  // 8. Dynamic Context-Aware Intelligent Response
  const cleanQ = (text || '').replace(/[?।!.,]/g, '').trim();
  if (lang === 'te-IN') {
    return `మీరు అడిగిన "${cleanQ}" ప్రశ్నకు: ఆవాజ్-ఎ-రేషన్ ప్రభుత్వ పోర్టల్ ద్వారా మీ రేషన్ కోటా, దుకాణ సమయాలు, ఉచిత ఆహార భద్రత పథకాలు లేదా 1967 హెల్ప్‌లైన్ వివరాలు తెలుసుకోవచ్చు. మీ కోటా చూడటానికి "కార్డ్ 1024 కోటా" అనండి.`;
  }
  if (lang === 'mr-IN') {
    return `आपण विचारलेला प्रश्न "${cleanQ}": आवाझ-ए-रेशन पोर्टलवर आपण रेशन कोटा, दुकानाची वेळ, मोफत धान्य योजना किंवा 1967 हेल्पलाइनची माहिती मिळवू शकता. शिल्लक पाहण्यासाठी "कार्ड 1024" म्हणा.`;
  }
  if (lang === 'kn-IN') {
    return `ನೀವು ಕೇಳಿದ "${cleanQ}" ಪ್ರಶ್ನೆಗೆ: ಆವಾಜ್-ಎ-ರೇಷನ್ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ನಿಮ್ಮ ಪಡಿತರ ಕೋಟಾ, ಅಂಗಡಿ ಸಮಯ ಮತ್ತು 1967 ಸಹಾಯವಾಣಿ ಮಾಹಿತಿ ಲಭ್ಯವಿದೆ. ನಿಮ್ಮ ಕೋಟಾ ತಿಳಿಯಲು "ಕಾರ್ಡ್ 1024" ಎಂದು ಹೇಳಿ.`;
  }
  if (lang === 'ta-IN') {
    return `நீங்கள் கேட்ட "${cleanQ}" கேள்விக்கு: ஆவாஸ்-இ-ரேஷன் மூலம் உங்கள் மாத ரேஷன் அளவு, கடை வேலை நேரம், இலவச உணவு திட்டங்கள் அல்லது 1967 உதவி எண் விவரங்களை அறியலாம். உங்கள் அளவை அறிய "அட்டை 1024" எனக் கூறவும்.`;
  }
  if (lang === 'bn-IN') {
    return `আপনার প্রশ্ন "${cleanQ}"-এর প্রেক্ষিতে: আওয়াজ-ই-রেশন পোর্টালে আপনার খাদ্যশস্যের কোটা, দোকানের সময় ও ১৯৬৭ হেল্পলাইন তথ্য পাবেন। ব্যালেন্স দেখতে "কার্ড 1024" বলুন।`;
  }
  if (lang === 'en-IN') {
    return `Regarding your inquiry "${cleanQ}": Aawaaz-e-Ration helps you check your balance grain quota, depot shop timings, PMGKAY free food scheme, and the 1967 national helpline. To view your quota, say "Check Card 1024".`;
  }
  return `आपके प्रश्न "${cleanQ}" के संबंध में: आवाज़-ए-राशन पर आप राशन कार्ड कोटा, दुकान का समय, प्रधानमंत्री गरीब कल्याण मुफ्त अन्न योजना, या 1967 हेल्पलाइन की जानकारी ले सकते हैं। अपना कोटा जांचने के लिए "कार्ड 1024" बोलें।`;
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
  if (lang === 'te-IN') {
    return `నమస్కారం! కార్డ్ ${cardId} ధృవీకరించబడింది. మీ ఖాతాలో ${record.rice_kg} కిలోల బియ్యం, ${record.wheat_kg} కిలోల గోధుమలు మిగిలి ఉన్నాయి. ${shopName} తెరిచి ఉంది, క్యూలో ${shopInfo.queue_count} మంది ఉన్నారు.`;
  }
  if (lang === 'mr-IN') {
    return `नमस्कार! कार्ड ${cardId} तपासले गेले. आपल्या खात्यात ${record.rice_kg} किलो तांदूळ आणि ${record.wheat_kg} किलो गहू शिल्लक आहे. ${shopName} उघडे आहे, रांगेत ${shopInfo.queue_count} लोक आहेत.`;
  }
  if (lang === 'kn-IN') {
    return `ನಮಸ್ಕಾರ! ಕಾರ್ಡ್ ${cardId} ದೃಢೀಕರಿಸಲಾಗಿದೆ. ನಿಮ್ಮ ಖಾತೆಯಲ್ಲಿ ${record.rice_kg} ಕೆಜಿ ಅಕ್ಕಿ, ${record.wheat_kg} ಕೆಜಿ ಗೋಧಿ ಉಳಿದಿದೆ. ${shopName} ತೆರೆದಿದೆ, ಸಾಲಿನಲ್ಲಿ ${shopInfo.queue_count} ಜನರಿದ್ದಾರೆ.`;
  }
  if (lang === 'ta-IN') {
    return `வணக்கம்! குடும்ப அட்டை ${cardId} சரிபார்க்கப்பட்டது. உங்கள் கணக்கில் ${record.rice_kg} கிலோ அரிசி, ${record.wheat_kg} கிலோ கோதுமை உள்ளது. ${shopName} திறந்துள்ளது, வரிசையில் ${shopInfo.queue_count} பேர் உள்ளனர்.`;
  }
  if (lang === 'bn-IN') {
    return `নমস্কার! কার্ড ${cardId} যাচাই করা হয়েছে। আপনার অ্যাকাউন্টে ${record.rice_kg} কেজি চাল এবং ${record.wheat_kg} কেজি গম বাকি আছে। ${shopName} খোলা আছে, লাইने ${shopInfo.queue_count} জন আছেন।`;
  }
  if (lang === 'en-IN') {
    return `Hello! Ration card ${cardId} verified. Your account has ${record.rice_kg} kg rice and ${record.wheat_kg} kg wheat remaining. ${shopName} is open with ${shopInfo.queue_count} people in queue.`;
  }
  return `नमस्ते! कार्ड ${cardId} सत्यापित। आपके खाते में ${record.rice_kg} किलो चावल और ${record.wheat_kg} किलो गेहूं शेष है। ${shopName} खुली है, लाइन में ${shopInfo.queue_count} लोग हैं।`;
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
        shops: mockDb.shops
      }
    });
  }

  if (pendingRecord && (confirm_action === 'NO' || /\b(na|nahi|no|cancel|galat|kaadhu|nako|illai|नहीं|गलत|కాదు|లేదు|இல்லை|வேண்டாம்|না|নয়)\b/i.test(text))) {
    pendingDealerTransactions.delete(pending_tx_token);
    return res.json({
      status: 'CANCELLED',
      intent: 'CANCEL_TRANSACTION',
      tts_response: language === 'te-IN'
        ? 'లావాదేవీ రద్దు చేయబడింది. దయచేసి సరైన సమాచారాన్ని మళ్ళీ చెప్పండి.'
        : 'लेनदेन रद्द कर दिया गया है। कृपया सही जानकारी दोबारा बोलें।',
      ui_payload: { status: 'Cancelled' }
    });
  }

  // 2. Noise Detection
  if (typeof confidence === 'number' && confidence < 0.65) {
    return res.json({
      status: 'LOW_CONFIDENCE',
      intent: 'NOISE_RECOVERY',
      confidence,
      tts_response: language === 'te-IN'
        ? 'శబ్దం వల్ల కార్డు నంబరు స్పష్టంగా వినబడలేదు. దయచేసి మళ్ళీ చెప్పండి.'
        : 'शोर के कारण स्पष्ट नहीं सुन सके। कृपया दोबारा बोलें।',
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
      const askCardMsg = language === 'te-IN'
        ? 'లావాదేవీ నమోదు చేయడానికి దయచేసి లబ్ధిదారుని రేషన్ కార్డు నంబరు (ఉదా: 1024 లేదా 4821) చెప్పండి.'
        : (language === 'en-IN'
            ? 'Please specify the beneficiary ration card number (e.g. 1024 or 4821) to log this transaction.'
            : 'लेनदेन दर्ज करने के लिए कृपया लाभार्थी का राशन कार्ड नंबर (जैसे 1024 या 4821) बताएं।');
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
      tts_response: language === 'te-IN'
        ? `మీరు కార్డ్ ${cardId} కొరకు ${quantity} కిలోల ${itemObj.telugu || itemObj.label} అన్నారు. సరైనదేనా? అవును లేదా కాదు అని చెప్పండి.`
        : language === 'en-IN'
          ? `You said ${quantity} kilos of ${itemObj.label} for card ${cardId}. Is that correct? Say yes or no.`
          : `आपने कार्ड ${cardId} के लिए ${quantity} किलो ${itemObj.hindi || itemObj.label} कहा। सही है? हाँ या ना बोलें।`,
      ui_payload: {
        card_id: cardId,
        beneficiary_name: record.name,
        item: `${quantity} kg ${itemObj.label}`
      }
    });
  }

  // 4. BENEFICIARY QUOTA CHECK (Explicit inquiry with Card ID or Quota terms)
  const isExplicitQuotaQuery = extractedCardId || /\b(quota|balance|mera card|check|kitna bacha|kitna baki|kitna milna|shillak|entha undi)\b/i.test(text);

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
          shop_status: `${shopName} (${shopInfo.status} • Queue: ${shopInfo.queue_count})`
        }
      });
    } else {
      const notFoundMsg = language === 'te-IN'
        ? `కార్డ్ నంబరు ${cardId} కనుగొనబడలేదు. దయచేసి సరైన రేషన్ కార్డు నంబరు చెప్పండి.`
        : `राशन कार्ड #${cardId} रिकॉर्ड में नहीं मिला। कृपया 1024, 4821 या 7392 जांचें।`;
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
