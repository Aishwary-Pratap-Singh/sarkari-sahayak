/** Scheme catalog: benefit text, documents, where to apply. Eligibility lives in eligibility.js. */

export const SCHEMES = {
  pm_kisan: {
    id: 'pm_kisan',
    name: 'PM Kisan',
    nameHi: 'पीएम किसान',
    benefit: {
      hi: 'साल में छह हजार रुपये मिलते हैं।',
      en: 'You get six thousand rupees a year.',
    },
    documents: {
      hi: ['Aadhaar कार्ड', 'जमीन के कागज़', 'बैंक पासबुक', 'मोबाइल नंबर'],
      en: ['Aadhaar card', 'Land papers', 'Bank passbook', 'Mobile number'],
    },
    where: {
      hi: 'नज़दीकी CSC या ग्राम पंचायत में form भरें।',
      en: 'Apply at the nearest CSC or gram panchayat.',
    },
    aliases: ['pm kisan', 'kisan', 'पीएम किसान', 'किसान'],
  },
  old_age_pension: {
    id: 'old_age_pension',
    name: 'Old Age Pension',
    nameHi: 'वृद्धा पेंशन',
    benefit: {
      hi: 'हर महीने पेंशन मिलती है।',
      en: 'You get a monthly pension.',
    },
    documents: {
      hi: ['Aadhaar कार्ड', 'राशन कार्ड', 'उम्र का प्रमाण', 'बैंक पासबुक'],
      en: ['Aadhaar card', 'Ration card', 'Age proof', 'Bank passbook'],
    },
    where: {
      hi: 'ग्राम पंचायत या ब्लॉक ऑफिस में आवेदन करें।',
      en: 'Apply at the gram panchayat or block office.',
    },
    aliases: ['old age', 'वृद्धा', 'बुढ़ापा', 'बुजुर्ग पेंशन', 'old_age_pension'],
  },
  widow_pension: {
    id: 'widow_pension',
    name: 'Widow Pension',
    nameHi: 'विधवा पेंशन',
    benefit: {
      hi: 'हर महीने पेंशन मिलती है।',
      en: 'You get a monthly pension.',
    },
    documents: {
      hi: ['Aadhaar कार्ड', 'राशन कार्ड', 'पति की मृत्यु प्रमाण', 'बैंक पासबुक'],
      en: ['Aadhaar card', 'Ration card', 'Husband death certificate', 'Bank passbook'],
    },
    where: {
      hi: 'ग्राम पंचायत या ब्लॉक ऑफिस में आवेदन करें।',
      en: 'Apply at the gram panchayat or block office.',
    },
    aliases: ['widow', 'विधवा', 'बेवा', 'widow_pension'],
  },
  ayushman: {
    id: 'ayushman',
    name: 'Ayushman Bharat',
    nameHi: 'आयुष्मान भारत',
    benefit: {
      hi: 'अस्पताल में पांच लाख तक इलाज मुफ्त।',
      en: 'Up to five lakh rupees hospital cover.',
    },
    documents: {
      hi: ['Aadhaar कार्ड', 'राशन कार्ड', 'मोबाइल नंबर'],
      en: ['Aadhaar card', 'Ration card', 'Mobile number'],
    },
    where: {
      hi: 'नज़दीकी अस्पताल या CSC में कार्ड बनाएं।',
      en: 'Get the card at a nearby hospital or CSC.',
    },
    aliases: ['ayushman', 'आयुष्मान', 'आयुष्मान भारत'],
  },
  ujjwala: {
    id: 'ujjwala',
    name: 'Ujjwala',
    nameHi: 'उज्ज्वला',
    benefit: {
      hi: 'मुफ्त गैस कनेक्शन मिलता है।',
      en: 'You get a free LPG connection.',
    },
    documents: {
      hi: ['Aadhaar कार्ड', 'राशन कार्ड', 'फोटो', 'पता प्रमाण'],
      en: ['Aadhaar card', 'Ration card', 'Photo', 'Address proof'],
    },
    where: {
      hi: 'नज़दीकी गैस एजेंसी या CSC में आवेदन करें।',
      en: 'Apply at the nearest gas agency or CSC.',
    },
    aliases: ['ujjwala', 'उज्ज्वला', 'उज्वला', 'गैस योजना'],
  },
};

export const SCHEME_ORDER = [
  'pm_kisan',
  'old_age_pension',
  'widow_pension',
  'ayushman',
  'ujjwala',
];

const ORDINALS = {
  1: 1, one: 1, first: 1, एक: 1, पहला: 1, पहली: 1,
  2: 2, two: 2, second: 2, दो: 2, दूसरा: 2, दूसरी: 2,
  3: 3, three: 3, third: 3, तीन: 3, तीसरा: 3, तीसरी: 3,
  4: 4, four: 4, fourth: 4, चार: 4, चौथा: 4, चौथी: 4,
  5: 5, five: 5, fifth: 5, पांच: 5, पाँच: 5, पांचवा: 5,
};

export function getSchemeByNameOrNumber(query, results) {
  if (!query || !results || !results.length) return null;
  const q = String(query).trim().toLowerCase();

  // Numeric or ordinal selection
  const digitMatch = q.match(/\b([1-5])\b/);
  if (digitMatch) {
    const num = parseInt(digitMatch[1], 10);
    if (num >= 1 && num <= results.length) return results[num - 1];
  }
  for (const [word, num] of Object.entries(ORDINALS)) {
    if (q === word || q.split(/\s+/).includes(word)) {
      if (num >= 1 && num <= results.length) return results[num - 1];
    }
  }

  // Exact/alias match per scheme
  for (const r of results) {
    const scheme = SCHEMES[r.id];
    if (!scheme) continue;
    const names = [
      scheme.name.toLowerCase(),
      scheme.nameHi,
      scheme.id.replace(/_/g, ' '),
      ...(scheme.aliases || []),
    ];
    if (names.some((n) => q.includes(n.toLowerCase()))) {
      return r;
    }
  }

  // Fallback for generic "pension" / "पेंशन" / "पिंसिन" when only one pension scheme is in results
  if (/(pension|पेंशन|पिंसिन)/i.test(q)) {
    const pensions = results.filter(
      (r) => r.id === 'old_age_pension' || r.id === 'widow_pension'
    );
    if (pensions.length === 1) return pensions[0];
  }
  return null;
}
