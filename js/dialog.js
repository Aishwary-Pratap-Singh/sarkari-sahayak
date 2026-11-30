/**
 * Dialog state machine S0–S6.
 * No speech imports — tests call processTurn with transcripts.
 */

import { understand, DONT_KNOW_RE } from './nlu.js';
import {
  evaluateEligibility,
  flattenFacts,
  partitionResults,
} from './eligibility.js';
import { SCHEMES, getSchemeByNameOrNumber } from './schemes.js';
import { COPY, factSummary, speakDigitsGrouped, speakRefDigits } from './copy.js';

const CUTOFFS = [40, 60, 70, 79];
const MAX_FOLLOWUPS = 6;

function val(store, key) {
  const f = store[key];
  if (f == null) return undefined;
  return typeof f === 'object' && 'value' in f ? f.value : f;
}

function conf(store, key) {
  const f = store[key];
  if (f == null) return 0;
  return typeof f === 'object' && 'confidence' in f ? f.confidence : 1;
}

function setFact(store, key, fact) {
  if (!fact || fact.value === undefined) return;
  store[key] = {
    value: fact.value,
    confidence: fact.confidence ?? 0.9,
  };
}

function mergeFacts(store, incoming) {
  for (const [k, f] of Object.entries(incoming || {})) {
    setFact(store, k, f);
  }
}

function ageNearCutoff(age) {
  if (typeof age !== 'number' || Number.isNaN(age)) return false;
  return CUTOFFS.some((c) => Math.abs(age - c) <= 2);
}

function needsLowConfidenceConfirm(store) {
  const keys = [
    'age',
    'gender',
    'maritalStatus',
    'rationCard',
    'ownsFarmland',
    'govEmployeeOrTaxpayer',
    'hasLpg',
    'anyone70Plus',
  ];
  for (const k of keys) {
    if (store[k] && conf(store, k) < 0.8 && !store[k]._confirmed) {
      return k;
    }
  }
  if (
    store.age &&
    ageNearCutoff(val(store, 'age')) &&
    !store.age._cutoffConfirmed
  ) {
    return 'age_cutoff';
  }
  return null;
}

function markAgeCutoffConfirmed(store) {
  if (store.age && typeof store.age === 'object') {
    store.age._cutoffConfirmed = true;
  }
}

/**
 * Follow-up order per spec.
 */
export function nextMissingFact(store, followUpCount) {
  if (followUpCount >= MAX_FOLLOWUPS) return null;

  if (val(store, 'age') == null) return 'age';
  if (val(store, 'gender') == null) return 'gender';
  if (val(store, 'maritalStatus') == null) return 'maritalStatus';
  if (val(store, 'rationCard') == null) return 'rationCard';
  if (val(store, 'ownsFarmland') == null) return 'ownsFarmland';
  if (val(store, 'ownsFarmland') === true && val(store, 'govEmployeeOrTaxpayer') == null) {
    return 'govEmployeeOrTaxpayer';
  }
  if (val(store, 'gender') === 'female' && val(store, 'hasLpg') == null) {
    return 'hasLpg';
  }
  // anyone 70+ only if Ayushman not already decided
  const flat = flattenFacts(store);
  const results = evaluateEligibility(flat);
  const ayu = results.find((r) => r.id === 'ayushman');
  const ageVal = val(store, 'age');
  const age70 = typeof ageVal === 'number' && ageVal >= 70;
  if (
    ayu &&
    (ayu.status === 'unknown' || ayu.status === 'maybe') &&
    val(store, 'anyone70Plus') == null &&
    !age70
  ) {
    return 'anyone70Plus';
  }
  if (val(store, 'state') == null && followUpCount < MAX_FOLLOWUPS) {
    return 'state';
  }
  return null;
}

function askCopy(factKey, lang) {
  const map = {
    age: COPY.askAge,
    gender: COPY.askGender,
    maritalStatus: COPY.askMarital,
    rationCard: COPY.askRation,
    ownsFarmland: COPY.askFarmland,
    govEmployeeOrTaxpayer: COPY.askGovJob,
    hasLpg: COPY.askLpg,
    anyone70Plus: COPY.askAnyone70,
    state: COPY.askState,
  };
  return (map[factKey] || COPY.askAge)[lang];
}

function detectNamedFact(text) {
  if (/उम्र|साल|age/i.test(text)) return 'age';
  if (/राशन|ration|card|कार्ड/i.test(text)) return 'rationCard';
  if (/जमीन|खेत|किसान|farmland|land/i.test(text)) return 'ownsFarmland';
  if (/सरकारी|नौकरी|टैक्स|gov|tax/i.test(text)) return 'govEmployeeOrTaxpayer';
  if (/गैस|cylinder|lpg/i.test(text)) return 'hasLpg';
  if (/महिला|पुरुष|gender/i.test(text)) return 'gender';
  if (/विधवा|शादी|marital/i.test(text)) return 'maritalStatus';
  if (/70|सत्तर|बुजुर्ग/i.test(text)) return 'anyone70Plus';
  if (/राज्य|state/i.test(text)) return 'state';
  return null;
}

function createInitialState() {
  return {
    state: 'S0',
    lang: 'hi',
    facts: {},
    followUpCount: 0,
    expectedFact: null,
    pendingRestart: false,
    preRestartPrompt: '',
    pendingFix: false,
    pendingLangSwitch: false,
    lastPrompt: '',
    speakRate: 0.9,
    englishTurnsInHindi: 0,
    _offeredSwitch: false,
    _confirmingCutoff: false,
    sttFailCount: 0,
    silenceStep: 0,
    awaitingTap: false,
    results: [],
    selectedScheme: null,
    form: {
      step: 0,
      fields: ['name', 'fatherHusband', 'village', 'mobile', 'aadhaarLast4'],
      values: {},
      awaitingConfirm: false,
    },
    applicationRef: null,
    lastApplication: null,
    history: [],
    messages: [],
  };
}

export function createDialog(hooks = {}) {
  let session = createInitialState();
  const inMemoryApps = [];

  function allSavedApps() {
    if (hooks.loadApplications) return hooks.loadApplications();
    return inMemoryApps;
  }

  function persistApp(record) {
    inMemoryApps.push(record);
    if (hooks.saveApplication) hooks.saveApplication(record);
  }

  function maybeAppendSwitchOffer(prompt) {
    if (
      session.englishTurnsInHindi >= 2 &&
      session.lang === 'hi' &&
      !session._offeredSwitch
    ) {
      session._offeredSwitch = true;
      session.pendingLangSwitch = true;
      return `${prompt} ${COPY.offerSwitchEn.hi}`;
    }
    return prompt;
  }

  function emit(prompt, extra = {}) {
    const finalPrompt = extra.skipSwitchOffer ? prompt : maybeAppendSwitchOffer(prompt);
    session.lastPrompt = finalPrompt;
    session.messages.push({ role: 'assistant', text: finalPrompt });
    const payload = {
      prompt: finalPrompt,
      state: session.state,
      lang: session.lang,
      facts: { ...session.facts },
      results: session.results,
      selectedScheme: session.selectedScheme,
      speakRate: session.speakRate,
      awaitingTap: session.awaitingTap,
      applicationRef: session.applicationRef,
      applicationSummary: session.lastApplication,
      form: { ...session.form, values: { ...session.form.values } },
      ...extra,
    };
    if (hooks.onUpdate) hooks.onUpdate(payload);
    return payload;
  }

  function say(keyOrText) {
    if (typeof keyOrText === 'string' && COPY[keyOrText]) {
      return COPY[keyOrText][session.lang] || COPY[keyOrText].hi;
    }
    return keyOrText;
  }

  function pushHistory() {
    session.history.push({
      state: session.state,
      expectedFact: session.expectedFact,
      lastPrompt: session.lastPrompt,
      followUpCount: session.followUpCount,
      results: [...session.results],
      selectedScheme: session.selectedScheme,
      pendingFix: session.pendingFix,
      _confirmingCutoff: session._confirmingCutoff,
    });
    if (session.history.length > 20) session.history.shift();
  }

  function goFollowUpOrConfirm() {
    const missing = nextMissingFact(session.facts, session.followUpCount);
    if (missing) {
      session.state = 'S2';
      session.expectedFact = missing;
      session.followUpCount += 1;
      return emit(askCopy(missing, session.lang));
    }

    const low = needsLowConfidenceConfirm(session.facts);
    if (low === 'age_cutoff') {
      session.expectedFact = 'age';
      session._confirmingCutoff = true;
      session.state = 'S2';
      return emit(say('confirmAgeNear'));
    }
    if (low) {
      session.expectedFact = low;
      session.state = 'S2';
      return emit(`${say('lowConfidenceFact')} ${askCopy(low, session.lang)}`);
    }

    session.state = 'S3';
    session.expectedFact = null;
    const summary = factSummary(session.facts, session.lang);
    return emit(`${say('confirmPrefix')} ${summary}. ${say('confirmAsk')}`);
  }

  function buildResults() {
    const flat = flattenFacts(session.facts);
    const all = evaluateEligibility(flat);
    const { eligible, maybe } = partitionResults(all);
    session.results = [
      ...eligible.map((r) => ({
        ...r,
        badge: r.id === 'ayushman' || r.likely ? 'likely' : 'eligible',
      })),
      ...maybe.map((r) => ({
        ...r,
        badge: 'maybe',
      })),
    ];
    return { eligible, maybe, all };
  }

  function speakResults() {
    const { eligible, maybe } = buildResults();
    if (eligible.length === 0 && maybe.length === 0) {
      session.state = 'S0';
      return emit(say('resultNone'));
    }
    const lines = [];
    if (eligible.length > 0) {
      lines.push(COPY.resultPrefix(eligible.length, session.lang));
    } else {
      lines.push(COPY.resultMaybeOnlyPrefix(maybe.length, session.lang));
    }
    let n = 1;
    for (const r of eligible) {
      const s = SCHEMES[r.id];
      const benefit = s.benefit[session.lang];
      const tag =
        r.id === 'ayushman' || r.likely
          ? session.lang === 'hi'
            ? 'संभावित'
            : 'likely'
          : session.lang === 'hi'
            ? 'योग्य'
            : 'eligible';
      lines.push(`${n}. ${s.name}: ${benefit} [${tag}]`);
      n += 1;
    }
    for (const r of maybe) {
      const s = SCHEMES[r.id];
      const check =
        r.check === 'ration_card'
          ? say('maybeCheckRation')
          : say('maybeCheckGeneric');
      lines.push(
        `${n}. ${s.name}: ${session.lang === 'hi' ? 'शायद' : 'maybe'} — ${check}`
      );
      n += 1;
    }
    lines.push(say('askSchemeDetail'));
    session.state = 'S4';
    return emit(lines.join(' '), { schemeCards: session.results });
  }

  function startForm() {
    session.state = 'S6';
    session.form.step = 0;
    session.form.values = {};
    session.form.awaitingConfirm = false;
    return emit(say('askName'));
  }

  function formFieldPrompt(step) {
    const keys = [
      'askName',
      'askFatherHusband',
      'askVillage',
      'askMobile',
      'askAadhaarLast4',
    ];
    return say(keys[step]);
  }

  function handleForm(text, nluResult) {
    if (session.form.awaitingConfirm) {
      if (nluResult.intent === 'yes') {
        session.form.awaitingConfirm = false;
        session.form.step += 1;
        if (session.form.step >= session.form.fields.length) {
          const digits = String(Math.floor(1000 + Math.random() * 9000));
          session.applicationRef = `SS-${digits}`;
          const scheme = SCHEMES[session.selectedScheme?.id] || null;
          const record = {
            ref: session.applicationRef,
            schemeId: scheme?.id || null,
            schemeName: scheme?.name || 'Scheme',
            values: { ...session.form.values },
            documents: scheme ? (scheme.documents[session.lang] || []).slice(0, 4) : [],
            where: scheme ? scheme.where[session.lang] : '',
            status: 'saved_draft',
            createdAt: new Date().toISOString(),
          };
          session.lastApplication = record;
          persistApp(record);
          const spoken = speakRefDigits(session.applicationRef);
          session.state = 'S4';
          return emit(
            COPY.refDone(`${session.applicationRef} (${spoken})`, session.lang),
            { applicationSummary: record }
          );
        }
        return emit(formFieldPrompt(session.form.step));
      }
      if (nluResult.intent === 'no') {
        session.form.awaitingConfirm = false;
        return emit(formFieldPrompt(session.form.step));
      }
    }

    const field = session.form.fields[session.form.step];
    let value = text.trim();
    if (field === 'mobile') {
      value = value.replace(/\D/g, '');
      if (value.length < 10) {
        return emit(say('askMobile'));
      }
      value = value.slice(0, 10);
    }
    if (field === 'aadhaarLast4') {
      const digits = value.replace(/\D/g, '');
      if (digits.length !== 4) {
        return emit(say('askAadhaarLast4'));
      }
      value = digits;
    }
    session.form.values[field] = value;
    session.form.awaitingConfirm = true;
    const readBack = field === 'mobile' ? speakDigitsGrouped(value) : value;
    return emit(COPY.heardBack(readBack, session.lang));
  }

  function handleGlobal(nluResult) {
    if (nluResult.intent === 'repeat') {
      return emit(session.lastPrompt || say('greet'), { skipSwitchOffer: true });
    }
    if (nluResult.intent === 'slower') {
      session.speakRate = 0.5;
      return emit(session.lastPrompt || say('greet'), {
        speakRate: 0.5,
        skipSwitchOffer: true,
      });
    }
    if (nluResult.intent === 'back') {
      const prev = session.history.pop();
      if (prev) {
        session.state = prev.state;
        session.expectedFact = prev.expectedFact;
        session.followUpCount = prev.followUpCount;
        session.results = prev.results;
        session.selectedScheme = prev.selectedScheme;
        session.pendingFix = prev.pendingFix;
        session._confirmingCutoff = prev._confirmingCutoff;
        return emit(prev.lastPrompt || say('greet'), { skipSwitchOffer: true });
      }
      return emit(say('greet'), { skipSwitchOffer: true });
    }
    if (nluResult.intent === 'restart') {
      session.preRestartPrompt = session.lastPrompt;
      session.pendingRestart = true;
      return emit(say('restartConfirm'), { skipSwitchOffer: true });
    }
    if (nluResult.intent === 'check_status') {
      const list = allSavedApps();
      const target = nluResult.refCode
        ? list.find((a) => a.ref.toUpperCase() === nluResult.refCode.toUpperCase())
        : list[list.length - 1];
      if (!target) {
        return emit(say('statusNotFound'), { skipSwitchOffer: true });
      }
      session.lastApplication = target;
      session.applicationRef = target.ref;
      return emit(COPY.statusFound(target.ref, target.schemeName, session.lang), {
        skipSwitchOffer: true,
        applicationSummary: target,
      });
    }
    return null;
  }

  function formatSchemeDetail(sel) {
    const s = SCHEMES[sel.id];
    const docs = (s.documents[session.lang] || []).slice(0, 4).join(', ');
    return [
      s.benefit[session.lang],
      `${session.lang === 'hi' ? 'दस्तावेज़' : 'Documents'}: ${docs}.`,
      s.where[session.lang],
      say('helpForm'),
    ].join(' ');
  }

  /**
   * Process one user turn.
   * @param {string} text
   * @param {{ sttConfidence?: number, skipNlu?: object }} opts
   *   sttConfidence: 0 means not provided; <0.6 rejects (except 0).
   */
  function processTurn(text, opts = {}) {
    session.awaitingTap = false;
    session.messages.push({ role: 'user', text });

    // STT confidence gate
    const stt = opts.sttConfidence;
    if (stt !== undefined && stt !== null && stt > 0 && stt < 0.6) {
      session.sttFailCount += 1;
      if (session.sttFailCount >= 2) {
        return emit(say('useButtons'), {
          rejected: true,
          sttLow: true,
          skipSwitchOffer: true,
        });
      }
      return emit(say('unclear'), {
        rejected: true,
        sttLow: true,
        skipSwitchOffer: true,
      });
    }
    session.sttFailCount = 0;

    // During restart confirmation, don't map yes/no onto an underlying fact
    if (session.pendingRestart) {
      const restartNlu =
        opts.skipNlu || understand(text, { expectedFact: null, state: session.state });
      if (restartNlu.intent === 'yes') {
        session = createInitialState();
        return emit(say('greet'), { skipSwitchOffer: true });
      }
      session.pendingRestart = false;
      if (restartNlu.intent === 'no') {
        return emit(session.preRestartPrompt || say('greet'), {
          skipSwitchOffer: true,
        });
      }
    }

    const nluResult =
      opts.skipNlu ||
      understand(text, {
        expectedFact: session.expectedFact,
        state: session.state,
      });

    // Handle pending offer to switch to English
    if (session.pendingLangSwitch) {
      session.pendingLangSwitch = false;
      if (nluResult.intent === 'yes' || nluResult.chosenLanguage === 'en') {
        session.lang = 'en';
        if (session.state === 'S2' && session.expectedFact) {
          return emit(askCopy(session.expectedFact, 'en'), { skipSwitchOffer: true });
        }
        if (session.state === 'S3') {
          const summary = factSummary(session.facts, 'en');
          return emit(`${say('confirmPrefix')} ${summary}. ${say('confirmAsk')}`, {
            skipSwitchOffer: true,
          });
        }
        if (session.state === 'S4') {
          return speakResults();
        }
        return emit(say('open'), { skipSwitchOffer: true });
      }
    }

    // Track English turns while in Hindi mode (after S0)
    if (session.state !== 'S0' && session.lang === 'hi' && nluResult.language === 'en') {
      session.englishTurnsInHindi += 1;
    }

    const global = handleGlobal(nluResult);
    if (global) return global;

    pushHistory();

    switch (session.state) {
      case 'S0': {
        if (nluResult.chosenLanguage) {
          session.lang = nluResult.chosenLanguage;
        } else if (nluResult.intent === 'language_choice') {
          session.lang = nluResult.language || 'hi';
        } else if (/english|अंग्रे/i.test(text)) {
          session.lang = 'en';
        } else if (/हिंदी|hindi/i.test(text)) {
          session.lang = 'hi';
        }
        if (Object.keys(nluResult.facts || {}).length > 0) {
          mergeFacts(session.facts, nluResult.facts);
          return goFollowUpOrConfirm();
        }
        session.state = 'S1';
        return emit(say('open'));
      }

      case 'S1': {
        if (nluResult.chosenLanguage) {
          session.lang = nluResult.chosenLanguage;
        }
        if (
          nluResult.intent === 'provide_facts' ||
          Object.keys(nluResult.facts || {}).length > 0
        ) {
          mergeFacts(session.facts, nluResult.facts);
        }
        return goFollowUpOrConfirm();
      }

      case 'S2': {
        // Confirmation of near-cutoff age via bare "हाँ"
        if (
          session._confirmingCutoff &&
          session.expectedFact === 'age' &&
          nluResult.intent === 'yes'
        ) {
          markAgeCutoffConfirmed(session.facts);
          session._confirmingCutoff = false;
          if (session.facts.age) session.facts.age._confirmed = true;
          session.expectedFact = null;
          return goFollowUpOrConfirm();
        }

        // Bare "don't know" on current follow-up
        if (DONT_KNOW_RE.test(text) && session.expectedFact && !nluResult.facts?.[session.expectedFact]) {
          setFact(session.facts, session.expectedFact, {
            value: 'unknown',
            confidence: 0.95,
          });
          session.facts[session.expectedFact]._confirmed = true;
          session.expectedFact = null;
          return goFollowUpOrConfirm();
        }

        if (
          nluResult.intent === 'provide_facts' ||
          Object.keys(nluResult.facts || {}).length > 0
        ) {
          mergeFacts(session.facts, nluResult.facts);
          if (
            session.expectedFact &&
            (nluResult.facts[session.expectedFact] ||
              val(session.facts, session.expectedFact) != null)
          ) {
            if (session.expectedFact === 'age' && session._confirmingCutoff) {
              markAgeCutoffConfirmed(session.facts);
              session._confirmingCutoff = false;
            }
            if (session.facts[session.expectedFact]) {
              session.facts[session.expectedFact]._confirmed = true;
            }
            session.expectedFact = null;
          }
          return goFollowUpOrConfirm();
        }

        if (
          nluResult.intent === 'unknown_word' &&
          nluResult.unknownWord &&
          !session._askedUnknownWord
        ) {
          session._askedUnknownWord = true;
          return emit(COPY.askAboutWord(nluResult.unknownWord, session.lang));
        }
        session._askedUnknownWord = false;

        return emit(askCopy(session.expectedFact || 'age', session.lang));
      }

      case 'S3': {
        if (session.pendingFix) {
          if (Object.keys(nluResult.facts || {}).length > 0) {
            mergeFacts(session.facts, nluResult.facts);
            session.pendingFix = false;
            session.expectedFact = null;
            return speakResults();
          }
          const named = detectNamedFact(text);
          if (named) {
            session.expectedFact = named;
            return emit(askCopy(named, session.lang));
          }
          return emit(say('whatWrong'));
        }
        if (nluResult.intent === 'yes') {
          return speakResults();
        }
        if (nluResult.intent === 'no' || /गलत/i.test(text)) {
          if (Object.keys(nluResult.facts || {}).length > 0) {
            mergeFacts(session.facts, nluResult.facts);
            return speakResults();
          }
          session.pendingFix = true;
          return emit(say('whatWrong'));
        }
        if (nluResult.intent === 'provide_facts' && Object.keys(nluResult.facts || {}).length > 0) {
          mergeFacts(session.facts, nluResult.facts);
          return speakResults();
        }
        return emit(say('confirmAsk'));
      }

      case 'S4': {
        const sel = getSchemeByNameOrNumber(
          nluResult.selection || text,
          session.results
        );
        if (sel) {
          session.selectedScheme = sel;
          session.state = 'S5';
          return emit(formatSchemeDetail(sel), { selectedScheme: sel });
        }
        return emit(say('askSchemeDetail'));
      }

      case 'S5': {
        if (nluResult.intent === 'yes') {
          return startForm();
        }
        if (nluResult.intent === 'no') {
          session.state = 'S4';
          return emit(say('askSchemeDetail'));
        }
        return emit(say('helpForm'));
      }

      case 'S6': {
        return handleForm(text, nluResult);
      }

      default:
        session.state = 'S0';
        return emit(say('greet'));
    }
  }

  function start() {
    session = createInitialState();
    return emit(say('greet'), { skipSwitchOffer: true });
  }

  function onSilence() {
    session.silenceStep += 1;
    if (session.silenceStep === 1) {
      return emit(say('silenceShort'), { skipSwitchOffer: true });
    }
    if (session.silenceStep === 2) {
      return emit(say('silenceExample'), { skipSwitchOffer: true });
    }
    session.awaitingTap = true;
    return emit(say('silenceTap'), { awaitingTap: true, skipSwitchOffer: true });
  }

  function resetSilence() {
    session.silenceStep = 0;
  }

  function getSession() {
    return session;
  }

  function injectYes() {
    return processTurn('हाँ');
  }

  function injectNo() {
    return processTurn('नहीं');
  }

  return {
    start,
    processTurn,
    onSilence,
    resetSilence,
    getSession,
    injectYes,
    injectNo,
    nextMissingFact,
  };
}

export { createInitialState, needsLowConfidenceConfirm };
