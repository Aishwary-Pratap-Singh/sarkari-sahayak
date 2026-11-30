/** Short Hindi / English lines. Hindi under 15 words. Keep scheme names in English. */

export const COPY = {
  greet: {
    hi: 'नमस्ते, मैं सरकारी सहायक हूँ। हिंदी में बात करेंगे या English में?',
    en: 'Namaste. I am Sarkari Sahayak. Hindi or English?',
  },
  open: {
    hi: 'अपने बारे में बताइए। उम्र, परिवार, काम, कहाँ रहते हैं?',
    en: 'Tell me about yourself. Age, family, work, and where you live.',
  },
  askAge: {
    hi: 'आपकी उम्र कितनी है?',
    en: 'What is your age?',
  },
  askGender: {
    hi: 'आप महिला हैं या पुरुष?',
    en: 'Are you a woman or a man?',
  },
  askMarital: {
    hi: 'आपकी वैवाहिक स्थिति क्या है?',
    en: 'What is your marital status?',
  },
  askRation: {
    hi: 'राशन कार्ड AAY, BPL, APL है या नहीं?',
    en: 'Is your ration card AAY, BPL, APL, or none?',
  },
  askFarmland: {
    hi: 'क्या आपके पास खेती की जमीन है?',
    en: 'Do you own farmland?',
  },
  askGovJob: {
    hi: 'घर में कोई सरकारी नौकरी या टैक्स देता है?',
    en: 'Does anyone in the family have a government job or pay tax?',
  },
  askLpg: {
    hi: 'घर में गैस cylinder है क्या?',
    en: 'Do you have an LPG cylinder at home?',
  },
  askAnyone70: {
    hi: 'घर में कोई सत्तर साल से ऊपर है?',
    en: 'Is anyone at home seventy or older?',
  },
  askState: {
    hi: 'आप किस राज्य में रहते हैं?',
    en: 'Which state do you live in?',
  },
  confirmPrefix: {
    hi: 'मैंने समझा।',
    en: 'I understood.',
  },
  confirmAsk: {
    hi: 'ये बातें सही हैं?',
    en: 'Is this correct?',
  },
  whatWrong: {
    hi: 'कौन सी बात गलत है?',
    en: 'Which fact is wrong?',
  },
  resultPrefix: (n, lang) =>
    lang === 'en'
      ? `You seem eligible for ${n} schemes.`
      : `आप ${n} योजनाओं के लिए योग्य लगते हैं।`,
  resultMaybeOnlyPrefix: (n, lang) =>
    lang === 'en'
      ? `No firm match yet, ${n} possible schemes.`
      : `पक्की योजना नहीं, पर ${n} संभावित हैं।`,
  resultNone: {
    hi: 'अभी कोई पक्की योजना नहीं मिली। ग्राम पंचायत या CSC जाइए।',
    en: 'No clear scheme yet. Please visit the gram panchayat or CSC.',
  },
  askSchemeDetail: {
    hi: 'जानने के लिए नंबर या नाम बोलिए।',
    en: 'Say the number or name to know more.',
  },
  maybeCheckRation: {
    hi: 'राशन कार्ड पर छपा प्रकार देखें।',
    en: 'Check the type printed on the ration card.',
  },
  maybeCheckGeneric: {
    hi: 'यह जानकारी जांच लें।',
    en: 'Please verify this detail.',
  },
  helpForm: {
    hi: 'क्या form भरने में मदद करूँ?',
    en: 'Shall I help fill the form?',
  },
  askName: {
    hi: 'आपका नाम क्या है?',
    en: 'What is your name?',
  },
  askFatherHusband: {
    hi: 'पिता या पति का नाम बोलिए।',
    en: 'Say your father or husband name.',
  },
  askVillage: {
    hi: 'गाँव का नाम बताइए।',
    en: 'What is your village name?',
  },
  askMobile: {
    hi: 'दस अंक का मोबाइल नंबर बोलिए।',
    en: 'Say your ten digit mobile number.',
  },
  askAadhaarLast4: {
    hi: 'Aadhaar के सिर्फ आखिरी चार अंक बोलिए।',
    en: 'Say only the last four digits of Aadhaar.',
  },
  heardBack: (value, lang) =>
    lang === 'en' ? `I heard ${value}. Correct?` : `मैंने सुना ${value}। सही है?`,
  refDone: (ref, lang) =>
    lang === 'en'
      ? `Your reference is ${ref}. Keep it safe.`
      : `आपका reference ${ref} है। संभाल कर रखिए।`,
  silenceShort: {
    hi: 'फिर से बोलिए।',
    en: 'Please speak again.',
  },
  silenceExample: {
    hi: 'जैसे बोलें: मेरी उम्र साठ साल है।',
    en: 'For example say: I am sixty years old.',
  },
  silenceTap: {
    hi: 'माइक दबाकर बोलें या हाँ नहीं दबाएं।',
    en: 'Tap the mic to speak, or use Yes No buttons.',
  },
  holdCloser: {
    hi: 'फोन मुंह के पास रखिए।',
    en: 'Please hold the phone closer.',
  },
  unclear: {
    hi: 'आवाज़ साफ़ नहीं आई। फिर से बोलिए।',
    en: 'Voice was not clear. Please say again.',
  },
  useButtons: {
    hi: 'बटन दबाकर हाँ या नहीं चुनिए।',
    en: 'Please use the Yes or No buttons.',
  },
  networkSlow: {
    hi: 'नेटवर्क धीमा है। एक बार फिर कोशिश।',
    en: 'Network is slow. Trying once more.',
  },
  offerSwitchEn: {
    hi: 'English में बात करें क्या?',
    en: 'Shall we continue in English?',
  },
  restartConfirm: {
    hi: 'शुरू से शुरू करें? हाँ बोलिए।',
    en: 'Start over? Please say yes.',
  },
  askAboutWord: (word, lang) =>
    lang === 'en'
      ? `What does ${word} mean here?`
      : `${word} का मतलब क्या है?`,
  confirmAgeNear: {
    hi: 'उम्र एक बार और बताइए।',
    en: 'Please say your age once more.',
  },
  lowConfidenceFact: {
    hi: 'यह बात एक बार और बताइए।',
    en: 'Please say that once more.',
  },
  statusFound: (ref, scheme, lang) =>
    lang === 'en'
      ? `${ref} for ${scheme} is saved. Show documents at CSC.`
      : `${ref} (${scheme}) सेव है। CSC पर दस्तावेज़ दिखाएं।`,
  statusNotFound: {
    hi: 'कोई सेव आवेदन नहीं मिला। पहले योजना चुनें।',
    en: 'No saved application found. Please choose a scheme first.',
  },
};

export function t(key, lang, ...args) {
  const entry = COPY[key];
  if (typeof entry === 'function') return entry(...args, lang);
  if (!entry) return key;
  return entry[lang] || entry.hi || key;
}

export function factSummary(facts, lang) {
  const parts = [];
  const f = facts;
  const v = (k) => (f[k] && typeof f[k] === 'object' ? f[k].value : f[k]);

  if (v('age') != null) {
    parts.push(lang === 'en' ? `age ${v('age')}` : `उम्र ${v('age')}`);
  }
  if (v('gender') === 'female') parts.push(lang === 'en' ? 'woman' : 'महिला');
  if (v('gender') === 'male') parts.push(lang === 'en' ? 'man' : 'पुरुष');
  if (v('maritalStatus') === 'widow')
    parts.push(lang === 'en' ? 'widow' : 'विधवा');
  if (v('maritalStatus') === 'married')
    parts.push(lang === 'en' ? 'married' : 'शादीशुदा');
  if (v('rationCard') != null) {
    const c = v('rationCard');
    parts.push(
      c === 'unknown'
        ? lang === 'en'
          ? 'ration unknown'
          : 'राशन पता नहीं'
        : `ration ${c}`
    );
  }
  if (v('ownsFarmland') === true)
    parts.push(lang === 'en' ? 'has farmland' : 'जमीन है');
  if (v('ownsFarmland') === false)
    parts.push(lang === 'en' ? 'no farmland' : 'जमीन नहीं');
  if (v('govEmployeeOrTaxpayer') === true)
    parts.push(lang === 'en' ? 'gov job in family' : 'सरकारी नौकरी');
  if (v('govEmployeeOrTaxpayer') === false)
    parts.push(lang === 'en' ? 'no gov job' : 'सरकारी नौकरी नहीं');
  if (v('hasLpg') === false) parts.push(lang === 'en' ? 'no LPG' : 'गैस नहीं');
  if (v('hasLpg') === true) parts.push(lang === 'en' ? 'has LPG' : 'गैस है');
  if (v('anyone70Plus') === true) parts.push(lang === 'en' ? '70+ at home' : 'घर में 70+');
  if (v('state') && v('state') !== 'unknown') parts.push(String(v('state')));
  return parts.join(', ');
}

export function speakDigitsGrouped(numStr) {
  const digits = String(numStr).replace(/\D/g, '');
  const groups = [];
  for (let i = 0; i < digits.length; i += 2) {
    groups.push(digits.slice(i, i + 2));
  }
  return groups.join(', ');
}

export function speakRefDigits(ref) {
  // SS-1234 → S S, 1 2 3 4
  return ref
    .split('')
    .map((ch) => (ch === '-' ? ',' : ch))
    .join(' ')
    .replace(/\s+,/g, ',');
}
