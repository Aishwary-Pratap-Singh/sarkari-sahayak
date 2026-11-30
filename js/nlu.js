/**
 * On-device understander. Returns { intent, language, facts, unknownWord }.
 * Each fact is { value, confidence } with confidence 0–1.
 */

const DEVANAGARI_DIGITS = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

function normalizeText(text) {
  return String(text || '')
    .replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] || d)
    .replace(/\u093C/g, ''); // strip Devanagari nukta (ज़ -> ज, फ़ -> फ)
}

const NUMBER_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
  // Hindi 0–100
  शून्य: 0, एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, पाँच: 5, छह: 6, छः: 6, सात: 7, आठ: 8, नौ: 9, दस: 10,
  ग्यारह: 11, बारह: 12, तेरह: 13, चौदह: 14, पंद्रह: 15, पन्द्रह: 15, सोलह: 16, सत्रह: 17, अठारह: 18, उन्नीस: 19, बीस: 20,
  इक्कीस: 21, बाईस: 22, तेईस: 23, चौबीस: 24, पच्चीस: 25, छब्बीस: 26, सत्ताईस: 27, अट्ठाईस: 28, उनतीस: 29, तीस: 30,
  इकतीस: 31, बत्तीस: 32, तैंतीस: 33, चौंतीस: 34, पैंतीस: 35, छत्तीस: 36, सैंतीस: 37, अड़तीस: 38, उनतालीस: 39, चालीस: 40,
  इकतालीस: 41, बयालीस: 42, तैंतालीस: 43, चवालीस: 44, पैंतालीस: 45, छियालीस: 46, सैंतालीस: 47, अड़तालीस: 48, उनचास: 49, पचास: 50,
  इक्यावन: 51, बावन: 52, तिरपन: 53, चौवन: 54, पचपन: 55, छप्पन: 56, सत्तावन: 57, अट्ठावन: 58, अठावन: 58, उनसठ: 59, साठ: 60,
  इकसठ: 61, बासठ: 62, तिरसठ: 63, चौंसठ: 64, पैंसठ: 65, छियासठ: 66, सड़सठ: 67, अड़सठ: 68, उनहत्तर: 69, सत्तर: 70,
  इकहत्तर: 71, बहत्तर: 72, तिहत्तर: 73, चौहत्तर: 74, पचहत्तर: 75, छिहत्तर: 76, सतहत्तर: 77, अठहत्तर: 78, उनासी: 79, अस्सी: 80,
  इक्यासी: 81, बयासी: 82, तिरासी: 83, चौरासी: 84, पचासी: 85, छियासी: 86, सत्तासी: 87, अठासी: 88, नवासी: 89, नब्बे: 90,
  इक्यानवे: 91, बानवे: 92, तिरानवे: 93, चौरानवे: 94, पचानवे: 95, छियानवे: 96, सत्तानवे: 97, अट्ठानवे: 98, निन्यानवे: 99, सौ: 100,
};

const TENS_EN = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const ONES_EN = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };

// Avoid \b after Devanagari characters since JS \b only treats ASCII [a-zA-Z0-9_] as word chars.
const END_BOUND = '(?=$|[\\s।.,!?;:])';
const YES_RE = new RegExp(
  `^(?:जी\\s+हाँ|जी\\s+हां|हाँ\\s+है|हां\\s+है|हाँ|हां|हा|जी|सही\\s+है|सही|ठीक\\s+है|ठीक|yes|yeah|yep|haan|ha|ji|sahi|ok|okay)${END_BOUND}`,
  'i'
);
const NO_RE = new RegExp(
  `^(?:नहीं\\s+है|नही\\s+है|नहीं|नही|ना|गलत\\s+है|गलत|no|nope|nahi|nahin)${END_BOUND}`,
  'i'
);

const REPEAT_RE = /(दोबारा|फिर से|repeat|again)/i;
const SLOWER_RE = /(धीरे बोलो|धीरे|slow|slower)/i;
const BACK_RE = /(वापस|पीछे|\bback\b)/i;
const RESTART_RE = /(शुरू से|शुरु से|\brestart\b|start over|फिर से शुरू)/i;
const STATUS_RE = /(स्टेटस|\bstatus\b|मेरा आवेदन|मेरी अर्जी|आवेदन जांच|check\s*status)/i;
const REF_CODE_RE = /\bSS[-\s]?(\d{4})\b/i;
const DONT_KNOW_RE =
  /(पता नहीं|पता नही|मालूम नहीं|मालूम नही|नहीं पता|नही पता|don't know|dont know|do not know|\bunknown\b)/i;

const KNOWN_STOPWORDS = new Set([
  'नमस्ते', 'नमस्कार', 'हेलो', 'hello', 'hi', 'hey', 'हाँ', 'हां', 'हा', 'जी', 'नहीं', 'नही', 'ना',
  'मैं', 'हम', 'मेरा', 'मेरी', 'मेरे', 'हमारा', 'हमारी', 'आप', 'तुम', 'वह', 'यह', 'ये', 'वो',
  'हूँ', 'हूं', 'है', 'हैं', 'था', 'थी', 'थे', 'हो', 'गा', 'गी', 'गे', 'रहे', 'रही', 'रहा',
  'का', 'की', 'के', 'को', 'में', 'से', 'पर', 'ने', 'और', 'या', 'तो', 'भी', 'ही', 'न', 'मत',
  'क्या', 'कैसे', 'कहाँ', 'कहां', 'कब', 'कौन', 'कितना', 'कितनी', 'कितने', 'कोई', 'कुछ', 'सब',
  'पास', 'घर', 'परिवार', 'बात', 'यहाँ', 'यहा', 'वहाँ', 'वहा', 'कृपया', 'धन्यवाद', 'शुक्रिया',
  'अच्छा', 'ठीक', 'सही', 'गलत', 'सर', 'महोदय', 'भाई', 'बहन', 'दीदी', 'माता', 'पिता',
  'मरद', 'मर्द', 'घरवाला', 'मेहरारू', 'पति', 'पत्नी', 'साल', 'वर्ष', 'बरस', 'उम्र',
  'please', 'thank', 'thanks', 'sir', 'madam', 'i', 'am', 'my', 'me', 'we', 'is', 'are', 'in',
  'at', 'from', 'of', 'the', 'a', 'an', 'and', 'or', 'yes', 'no', 'have', 'has', 'do', 'not',
  'card', 'ration', 'scheme', 'schemes', 'yojana', 'योजना', 'पेंशन', 'पिंसिन', 'राशन', 'कार्ड',
  'बोलिए', 'बताइए', 'मदद', 'करो', 'करें', 'चाहिए', 'मिलता', 'मिलती', 'लगता', 'लगती',
]);

function detectLanguage(text) {
  const devanagari = (text.match(/[\u0900-\u097F]/g) || []).length;
  const latin = (text.match(/[a-zA-Z]/g) || []).length;
  if (devanagari >= latin) return 'hi';
  return 'en';
}

function parseNumberToken(token) {
  const t = String(token || '').toLowerCase().replace(/[।.,!?;:]/g, '');
  if (!t) return null;
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  if (NUMBER_WORDS[t] !== undefined) return NUMBER_WORDS[t];
  const cleanOrig = String(token || '').replace(/[।.,!?;:]/g, '');
  if (NUMBER_WORDS[cleanOrig] !== undefined) return NUMBER_WORDS[cleanOrig];
  return null;
}

function extractCompoundEnglishAge(text) {
  const m = text
    .toLowerCase()
    .match(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-]+(one|two|three|four|five|six|seven|eight|nine)\b/);
  if (m) return TENS_EN[m[1]] + ONES_EN[m[2]];
  return null;
}

function extractAge(text, opts = {}) {
  // Prefer "उम्र 45" / "age 45" over land measures like "2 बीघा"
  let m = text.match(/(?:उम्र|age)\s*[:=]?\s*(\d{1,3})/i);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= 120) return { value: n, confidence: 0.95 };
  }

  m = text.match(
    new RegExp(`(\\d{1,3})\\s*(?:साल|वर्ष|बरस|years?\\s*old|yrs?)${END_BOUND}`, 'i')
  );
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= 120) return { value: n, confidence: 0.95 };
  }

  // "मैं 45 का हूँ" / "58 की हूँ"
  m = text.match(/\b(\d{1,3})\s*(?:का|की|के)\s*(?:हूँ|हूं|हैं|है)/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 10 && n <= 120) return { value: n, confidence: 0.9 };
  }

  // Correction: "उम्र गलत है। 62 है।" or "age is wrong, 62"
  if (/उम्र\s*(?:गलत|नहीं)|age\s*(?:is\s*)?wrong/i.test(text)) {
    const nums = [...text.matchAll(/\b(\d{1,3})\b/g)].map((x) => parseInt(x[1], 10));
    const ageNums = nums.filter((n) => n >= 1 && n <= 120);
    if (ageNums.length) {
      return { value: ageNums[ageNums.length - 1], confidence: 0.95 };
    }
  }

  const compound = extractCompoundEnglishAge(text);
  if (compound && (/(?:age|years?|yrs?|old|उम्र|साल)/i.test(text) || opts.expectedFact === 'age')) {
    return { value: compound, confidence: 0.9 };
  }

  // Word numbers near age (साठ साल, उम्र बहत्तर, seventy two)
  const tokens = text.split(/\s+/);
  for (let i = 0; i < tokens.length; i++) {
    const n = parseNumberToken(tokens[i]);
    if (n !== null && n >= 1 && n <= 120) {
      const prev = i > 0 ? tokens[i - 1] : '';
      const next = i + 1 < tokens.length ? tokens[i + 1] : '';
      if (/(बीघा|बिघा|कट्ठा|कठ्ठा|एकड़)/i.test(next)) continue;
      if (/(उम्र|age)/i.test(prev) || /(साल|वर्ष|बरस|years?)/i.test(next)) {
        return { value: n, confidence: 0.95 };
      }
      const win = tokens.slice(Math.max(0, i - 2), i + 3).join(' ');
      if (/(उम्र|साल|वर्ष|बरस|age|years?\s*old)/i.test(win)) {
        return { value: n, confidence: 0.9 };
      }
    }
  }

  // "I am 32" / "I'm 32"
  m = text.match(/\b(?:i\s*am|i'm|im)\s+(\d{1,3})\b/i);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 10 && n <= 120) return { value: n, confidence: 0.9 };
  }

  // Bare number or number word when expecting age (or standalone "62 है")
  m = text.match(/^\s*(?:नहीं\s*[,।]?\s*)?(\d{1,3})\s*(?:है|हैं|ही|only)?\s*[।.]?\s*$/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= 120) return { value: n, confidence: 0.85 };
  }

  if (opts.expectedFact === 'age') {
    for (const tok of tokens) {
      const n = parseNumberToken(tok);
      if (n !== null && n >= 1 && n <= 120) {
        return { value: n, confidence: 0.88 };
      }
    }
  }

  return null;
}

function extractGenderAndMarital(text, facts) {
  const t = text;

  if (
    /विधवा|बेवा|\bwidow\b|मर्द नहीं रहे|मर्द नही रहे|मरद नहीं रहे|मरद नही रहे|घरवाला नहीं रहे|घर वाले नहीं रहे|पति नहीं रहे|पति नहीं|पति गुजर|पति की मृत्यु|मर्द नइखे|मरद नइखे|आदमी नहीं रहे/i.test(
      t
    )
  ) {
    facts.maritalStatus = { value: 'widow', confidence: 0.95 };
    facts.gender = { value: 'female', confidence: 0.95 };
  }

  if (/मेहरारू|पत्नी|\bwife\b/i.test(t) && !facts.maritalStatus) {
    // Talking about wife implies married (speaker may be male)
    facts.maritalStatus = { value: 'married', confidence: 0.85 };
  }

  if (
    /(?:मैं|हम)\s*(?:एक\s*)?(?:औरत|महिला|स्त्री|लड़की)|\b(woman|female|lady|girl)\b|महिला हूँ|महिला हूं|औरत हूँ|औरत हूं/i.test(
      t
    )
  ) {
    facts.gender = { value: 'female', confidence: 0.92 };
  }

  if (
    /(?:मैं|हम)\s*(?:एक\s*)?(?:आदमी|पुरुष|मर्द|मरद|लड़का)|\b(man|male|gentleman|boy)\b|आदमी हूँ|आदमी हूं|पुरुष हूँ|पुरुष हूं/i.test(
      t
    ) &&
    !facts.gender
  ) {
    facts.gender = { value: 'male', confidence: 0.9 };
  }

  if (/शादीशुदा|\bmarried\b|विवाहित|शादी हो गई/i.test(t) && !facts.maritalStatus) {
    facts.maritalStatus = { value: 'married', confidence: 0.85 };
  }
  if (/कुंवारी|कुँवारा|कुंवारा|\bunmarried\b|\bsingle\b|शादी नहीं हुई/i.test(t) && !facts.maritalStatus) {
    facts.maritalStatus = { value: 'unmarried', confidence: 0.85 };
  }

  if (/घरवाला नहीं|घर वाला नहीं|मरद नहीं|पति नहीं रहे/i.test(t) && !facts.maritalStatus) {
    facts.maritalStatus = { value: 'widow', confidence: 0.9 };
    facts.gender = { value: 'female', confidence: 0.9 };
  }
}

function extractFarmland(text, facts) {
  if (/(\d+)\s*(बीघा|बिघा|कट्ठा|कठ्ठा|एकड़)/i.test(text)) {
    facts.ownsFarmland = { value: true, confidence: 0.95 };
    return;
  }
  if (
    /जमीन नहीं|खेत नहीं|कोई जमीन नहीं|खेती नहीं|भूमिहीन|no\s*(?:farm)?land|जमीन नइखे/i.test(text)
  ) {
    facts.ownsFarmland = { value: false, confidence: 0.92 };
    return;
  }
  if (
    /बीघा|बिघा|कट्ठा|कठ्ठा|एकड़|जमीन है|खेत है|farmland|own(?:s)?\s+(?:farm)?land|\bfarmer\b|किसान|खेती/i.test(
      text
    )
  ) {
    facts.ownsFarmland = { value: true, confidence: 0.92 };
  }
}

function extractGovJob(text, facts) {
  if (
    /सरकारी\s*(?:नौकरी|कर्मचारी|जाब|job)|government\s*(?:job|employee|servant)|tax\s*payer|taxpayer|टैक्स|आयकर/i.test(
      text
    )
  ) {
    if (
      new RegExp(`(?:नहीं|नही|नइखे|कोई\\s+सरकारी\\s+नहीं|सरकारी\\s+नहीं|\\bno\\b|\\bnot\\b|ना${END_BOUND})`, 'i').test(
        text
      )
    ) {
      facts.govEmployeeOrTaxpayer = { value: false, confidence: 0.9 };
    } else {
      facts.govEmployeeOrTaxpayer = { value: true, confidence: 0.85 };
    }
  }
}

function extractRation(text, facts) {
  if (DONT_KNOW_RE.test(text) && /राशन|ration|card|कार्ड/i.test(text)) {
    facts.rationCard = { value: 'unknown', confidence: 0.95 };
    return;
  }
  if (/\bAAY\b|अंत्योदय|antyodaya/i.test(text)) {
    facts.rationCard = { value: 'AAY', confidence: 0.95 };
    return;
  }
  if (/\bBPL\b|बीपीएल|below\s*poverty/i.test(text)) {
    facts.rationCard = { value: 'BPL', confidence: 0.95 };
    return;
  }
  if (/\bAPL\b|एपीएल|above\s*poverty/i.test(text)) {
    facts.rationCard = { value: 'APL', confidence: 0.95 };
    return;
  }
  if (
    /राशन\s*कार्ड\s*नहीं|कोई\s*राशन\s*नहीं|no\s*ration\s*card|कार्ड नहीं|राशन\s*कार्ड\s*नहीं\s*बना/i.test(text)
  ) {
    facts.rationCard = { value: 'none', confidence: 0.9 };
  }
}

function extractLpg(text, facts) {
  if (
    /गैस नहीं|cylinder नहीं|सिलेंडर नहीं|एलपीजी नहीं|no\s*(?:gas|lpg|cylinder)|गैस नइखे|कनेक्शन नहीं/i.test(
      text
    )
  ) {
    facts.hasLpg = { value: false, confidence: 0.95 };
    return;
  }
  if (
    /गैस है|cylinder है|सिलेंडर है|एलपीजी है|has\s*(?:gas|lpg|cylinder)|have\s*(?:gas|lpg|cylinder)|\bcylinder\b/i.test(
      text
    )
  ) {
    facts.hasLpg = { value: true, confidence: 0.9 };
  }
}

function extractAnyone70(text, facts) {
  if (/सत्तर|70\+|70\s*(?:साल|से ऊपर|above|plus)|seventy|बुज़ुर्ग|बुजुर्ग/i.test(text)) {
    if (/नहीं|नही|\bno\b|कोई नहीं/i.test(text)) {
      facts.anyone70Plus = { value: false, confidence: 0.85 };
    } else {
      facts.anyone70Plus = { value: true, confidence: 0.85 };
    }
  }
}

function extractState(text, facts) {
  const states = [
    ['उत्तर प्रदेश', 'UP'], ['उप्र', 'UP'], ['यूपी', 'UP'], ['UP', 'UP'], ['Uttar Pradesh', 'UP'],
    ['बिहार', 'Bihar'], ['Bihar', 'Bihar'],
    ['राजस्थान', 'Rajasthan'], ['Rajasthan', 'Rajasthan'],
    ['मध्य प्रदेश', 'MP'], ['MP', 'MP'], ['मप्र', 'MP'], ['एमपी', 'MP'], ['Madhya Pradesh', 'MP'],
    ['झारखंड', 'Jharkhand'], ['Jharkhand', 'Jharkhand'],
    ['छत्तीसगढ़', 'Chhattisgarh'], ['Chhattisgarh', 'Chhattisgarh'],
    ['हरियाणा', 'Haryana'], ['Haryana', 'Haryana'],
    ['पंजाब', 'Punjab'], ['Punjab', 'Punjab'],
    ['महाराष्ट्र', 'Maharashtra'], ['Maharashtra', 'Maharashtra'],
    ['गुजरात', 'Gujarat'], ['Gujarat', 'Gujarat'],
    ['उत्तराखंड', 'Uttarakhand'], ['Uttarakhand', 'Uttarakhand'],
    ['ओडिशा', 'Odisha'], ['Odisha', 'Odisha'],
    ['दिल्ली', 'Delhi'], ['Delhi', 'Delhi'],
    ['पश्चिम बंगाल', 'West Bengal'], ['बंगाल', 'West Bengal'], ['West Bengal', 'West Bengal'],
    ['तमिलनाडु', 'Tamil Nadu'], ['Tamil Nadu', 'Tamil Nadu'],
    ['कर्नाटक', 'Karnataka'], ['Karnataka', 'Karnataka'],
    ['केरल', 'Kerala'], ['Kerala', 'Kerala'],
    ['तेलंगाना', 'Telangana'], ['Telangana', 'Telangana'],
    ['आंध्र प्रदेश', 'Andhra Pradesh'], ['Andhra Pradesh', 'Andhra Pradesh'],
    ['असम', 'Assam'], ['Assam', 'Assam'],
    ['हिमाचल प्रदेश', 'Himachal Pradesh'], ['Himachal', 'Himachal Pradesh'],
  ];
  for (const [pat, val] of states) {
    const isAscii = /^[a-zA-Z\s]+$/.test(pat);
    if (isAscii) {
      if (new RegExp(`\\b${pat}\\b`, 'i').test(text)) {
        facts.state = { value: val, confidence: 0.85 };
        return;
      }
    } else if (text.includes(pat)) {
      facts.state = { value: val, confidence: 0.85 };
      return;
    }
  }
}

function keywordIntent(text) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (REPEAT_RE.test(trimmed) && trimmed.length < 40) return 'repeat';
  if (SLOWER_RE.test(trimmed) && trimmed.length < 40) return 'slower';
  if (BACK_RE.test(trimmed) && trimmed.length < 30) return 'back';
  if (RESTART_RE.test(trimmed)) return 'restart';
  if (YES_RE.test(trimmed)) return 'yes';
  if (NO_RE.test(trimmed)) return 'no';
  if (/हिंदी|hindi/i.test(trimmed) && trimmed.length < 60) return 'language_choice';
  if (/english|अंग्रेज़ी|अंग्रेजी/i.test(trimmed) && trimmed.length < 60)
    return 'language_choice';
  return null;
}

function findUnknownDialectWord(text) {
  const tokens = text
    .split(/[\s।.,!?;:]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  // Only ask about an isolated unmapped word (1-2 tokens), not full conversational sentences
  if (tokens.length === 0 || tokens.length > 2) return null;
  for (const tok of tokens) {
    if (/^\d+$/.test(tok)) continue;
    if (NUMBER_WORDS[tok] !== undefined || NUMBER_WORDS[tok.toLowerCase()] !== undefined) continue;
    if (KNOWN_STOPWORDS.has(tok) || KNOWN_STOPWORDS.has(tok.toLowerCase())) continue;
    return tok;
  }
  return null;
}

/**
 * @param {string} text
 * @param {object} [opts]
 * @param {string} [opts.expectedFact] hint for bare yes/no/don't know
 * @param {string} [opts.state] optional dialog state hint
 * @param {number} [opts.sttConfidence] browser STT confidence; 0 = not provided
 */
export function understand(text, opts = {}) {
  const raw = normalizeText((text || '').trim());
  const language = detectLanguage(raw);
  const facts = {};

  if (!raw) {
    return { intent: 'unknown', language, facts, unknownWord: null };
  }

  // Check global commands (repeat, slower, back, restart, status) first
  const kw = keywordIntent(raw);
  if (kw === 'repeat' || kw === 'slower' || kw === 'back' || kw === 'restart') {
    return { intent: kw, language, facts, unknownWord: null };
  }
  const refMatch = raw.match(REF_CODE_RE);
  if (STATUS_RE.test(raw) || refMatch) {
    return {
      intent: 'check_status',
      language,
      facts,
      unknownWord: null,
      refCode: refMatch ? `SS-${refMatch[1]}` : null,
    };
  }

  // Pure language choice when no facts are mentioned
  if (kw === 'language_choice') {
    const lang = /english|अंग्रे/i.test(raw) ? 'en' : 'hi';
    return {
      intent: 'language_choice',
      language: lang,
      facts,
      unknownWord: null,
      chosenLanguage: lang,
    };
  }

  // Extract all facts before falling back to bare yes/no
  const age = extractAge(raw, opts);
  if (age) facts.age = age;
  extractGenderAndMarital(raw, facts);
  extractFarmland(raw, facts);
  extractGovJob(raw, facts);
  extractRation(raw, facts);
  extractLpg(raw, facts);
  extractAnyone70(raw, facts);
  extractState(raw, facts);

  if (/^(AAY|BPL|APL)$/i.test(raw)) {
    facts.rationCard = { value: raw.toUpperCase(), confidence: 0.98 };
  }

  if (opts.expectedFact === 'gender') {
    if (/महिला|औरत|female|woman|स्त्री/i.test(raw)) {
      facts.gender = { value: 'female', confidence: 0.95 };
    } else if (/पुरुष|आदमी|male|man|मर्द|मरद/i.test(raw)) {
      facts.gender = { value: 'male', confidence: 0.95 };
    }
  }

  if (opts.expectedFact === 'maritalStatus') {
    if (/विधवा|बेवा|widow/i.test(raw)) {
      facts.maritalStatus = { value: 'widow', confidence: 0.95 };
      facts.gender = { value: 'female', confidence: 0.95 };
    } else if (/शादी|married|विवाहित/i.test(raw)) {
      facts.maritalStatus = { value: 'married', confidence: 0.9 };
    } else if (/कुंवार|unmarried|single/i.test(raw)) {
      facts.maritalStatus = { value: 'unmarried', confidence: 0.9 };
    }
  }

  // Handle "don't know" for any expected fact or ration card
  if (DONT_KNOW_RE.test(raw)) {
    if (/राशन|ration|card|कार्ड/i.test(raw)) {
      facts.rationCard = { value: 'unknown', confidence: 0.95 };
    } else if (opts.expectedFact && !facts[opts.expectedFact]) {
      facts[opts.expectedFact] = { value: 'unknown', confidence: 0.95 };
    }
  }

  const hasFacts = Object.keys(facts).length > 0;

  // Map bare yes/no onto boolean expectedFact when no explicit fact was extracted
  if (!hasFacts && (kw === 'yes' || kw === 'no')) {
    if (opts.expectedFact === 'govEmployeeOrTaxpayer') {
      facts.govEmployeeOrTaxpayer = { value: kw === 'yes', confidence: 0.95 };
      return { intent: 'provide_facts', language, facts, unknownWord: null };
    }
    if (opts.expectedFact === 'ownsFarmland') {
      facts.ownsFarmland = { value: kw === 'yes', confidence: 0.95 };
      return { intent: 'provide_facts', language, facts, unknownWord: null };
    }
    if (opts.expectedFact === 'hasLpg') {
      facts.hasLpg = { value: kw === 'yes', confidence: 0.95 };
      return { intent: 'provide_facts', language, facts, unknownWord: null };
    }
    if (opts.expectedFact === 'anyone70Plus') {
      facts.anyone70Plus = { value: kw === 'yes', confidence: 0.95 };
      return { intent: 'provide_facts', language, facts, unknownWord: null };
    }
    return { intent: kw, language, facts, unknownWord: null };
  }

  // Scheme selection: number or scheme/pension name
  const schemeWordRe = /योजना|scheme|पेंशन|पिंसिन|किसान|kisan|आयुष्मान|ayushman|उज्ज्वला|ujjwala|old age|widow/i;
  const numSelectRe = new RegExp(`^(?:एक|दो|तीन|चार|पांच|पाँच|पहला|दूसरा|तीसरा|चौथा|पांचवा|one|two|three|four|five|[1-5])${END_BOUND}`, 'i');
  if (
    schemeWordRe.test(raw) ||
    (numSelectRe.test(raw) && opts.state === 'S4') ||
    /^[1-5]$/.test(raw)
  ) {
    if (!hasFacts || schemeWordRe.test(raw) || /^[1-5]$/.test(raw) || opts.state === 'S4') {
      return {
        intent: 'select_scheme',
        language,
        facts,
        unknownWord: null,
        selection: raw,
      };
    }
  }

  // Check if user requested a language alongside facts (e.g. "I am 32... Please speak in English")
  const chosenLanguage = /english|अंग्रेज़ी|अंग्रेजी/i.test(raw)
    ? 'en'
    : /हिंदी|hindi/i.test(raw)
      ? 'hi'
      : undefined;

  if (hasFacts) {
    return {
      intent: 'provide_facts',
      language: chosenLanguage || language,
      facts,
      unknownWord: null,
      ...(chosenLanguage ? { chosenLanguage } : {}),
    };
  }

  const unknownWord = findUnknownDialectWord(raw);
  return {
    intent: unknownWord ? 'unknown_word' : 'unknown',
    language,
    facts,
    unknownWord,
  };
}

export { detectLanguage, parseNumberToken, DONT_KNOW_RE };
