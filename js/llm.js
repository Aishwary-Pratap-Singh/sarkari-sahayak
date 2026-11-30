/**
 * Optional OpenAI-compatible call per turn.
 * On missing key, timeout (>8s), or failure → notify slow network, retry once, then on-device NLU.
 */

import { understand } from './nlu.js';

export const TIMEOUT_MS = 8000;

const ALLOWED_INTENTS = new Set([
  'provide_facts',
  'yes',
  'no',
  'repeat',
  'slower',
  'back',
  'restart',
  'select_scheme',
  'language_choice',
  'unknown_word',
  'unknown',
]);

const ALLOWED_FACT_KEYS = new Set([
  'age',
  'gender',
  'maritalStatus',
  'ownsFarmland',
  'govEmployeeOrTaxpayer',
  'rationCard',
  'hasLpg',
  'anyone70Plus',
  'state',
]);

function getConfig() {
  if (typeof localStorage === 'undefined') return null;
  const key = (localStorage.getItem('ss_llm_key') || '').trim();
  if (!key) return null;
  return {
    key,
    baseUrl: localStorage.getItem('ss_llm_base') || 'https://api.openai.com/v1',
    model: localStorage.getItem('ss_llm_model') || 'gpt-4o-mini',
  };
}

export function saveLlmConfig({ key, baseUrl, model }) {
  if (typeof localStorage === 'undefined') return;
  if (key != null) localStorage.setItem('ss_llm_key', key);
  if (baseUrl != null) localStorage.setItem('ss_llm_base', baseUrl);
  if (model != null) localStorage.setItem('ss_llm_model', model);
}

export function loadLlmConfig() {
  if (typeof localStorage === 'undefined') {
    return { key: '', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' };
  }
  return {
    key: localStorage.getItem('ss_llm_key') || '',
    baseUrl: localStorage.getItem('ss_llm_base') || 'https://api.openai.com/v1',
    model: localStorage.getItem('ss_llm_model') || 'gpt-4o-mini',
  };
}

const SYSTEM_PROMPT = `You extract welfare-scheme facts from Indian speech transcripts.
Return ONLY JSON with this shape:
{"intent":"provide_facts|yes|no|repeat|slower|back|restart|select_scheme|language_choice|unknown_word",
 "language":"hi"|"en",
 "facts":{"age":{"value":58,"confidence":0.9}},
 "unknownWord":null,
 "chosenLanguage":null,
 "selection":null}
Facts keys: age, gender (male|female), maritalStatus (widow|married|unmarried),
ownsFarmland (bool), govEmployeeOrTaxpayer (bool), rationCard (none|AAY|BPL|APL|unknown),
hasLpg (bool), anyone70Plus (bool), state (string).
Never decide eligibility. Never ask for or return full Aadhaar, bank, caste, or religion.
Dialect: मरद/घरवाला=husband, मेहरारू=wife, विधवा=widow, बीघा/कट्ठा=land, cylinder=LPG, पिंसिन=pension.
"मर्द नहीं रहे" means widow + female.`;

function parseModelJson(content) {
  const cleaned = String(content || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  return JSON.parse(cleaned);
}

function sanitizeResult(parsed, local) {
  const intent = ALLOWED_INTENTS.has(parsed?.intent) ? parsed.intent : local.intent;
  const language = parsed?.language === 'en' ? 'en' : parsed?.language === 'hi' ? 'hi' : local.language;
  const facts = {};

  if (parsed?.facts && typeof parsed.facts === 'object') {
    for (const [k, raw] of Object.entries(parsed.facts)) {
      if (!ALLOWED_FACT_KEYS.has(k) || raw == null) continue;
      if (typeof raw === 'object' && 'value' in raw) {
        if (raw.value === undefined || raw.value === null) continue;
        const c = Number(raw.confidence);
        facts[k] = {
          value: raw.value,
          confidence: Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : 0.85,
        };
      } else {
        facts[k] = { value: raw, confidence: 0.85 };
      }
    }
  }

  // Always preserve deterministic keyword facts if the model missed them
  for (const [k, v] of Object.entries(local.facts || {})) {
    if (facts[k] === undefined) {
      facts[k] = v;
    }
  }

  return {
    intent:
      local.intent === 'repeat' ||
      local.intent === 'slower' ||
      local.intent === 'back' ||
      local.intent === 'restart'
        ? local.intent
        : intent,
    language,
    facts,
    unknownWord: parsed?.unknownWord ?? local.unknownWord ?? null,
    ...(parsed?.chosenLanguage || local.chosenLanguage
      ? { chosenLanguage: parsed?.chosenLanguage || local.chosenLanguage }
      : {}),
    ...(parsed?.selection || local.selection
      ? { selection: parsed?.selection || local.selection }
      : {}),
  };
}

async function callModelOnce(text, expectedFact, config, signal, fetchFn) {
  const url = `${config.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const res = await fetchFn(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.key}`,
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: `expectedFact=${expectedFact || 'none'}\ntranscript=${text}`,
        },
      ],
    }),
    signal,
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('empty LLM content');
  const parsed = parseModelJson(content);
  if (!parsed || typeof parsed !== 'object' || !parsed.intent) {
    throw new Error('bad LLM JSON');
  }
  return parsed;
}

function withTimeout(fn, ms) {
  const ctrl = new AbortController();
  let abortTimer = null;
  let raceTimer = null;
  const cleanup = () => {
    if (abortTimer) clearTimeout(abortTimer);
    if (raceTimer) clearTimeout(raceTimer);
  };
  abortTimer = setTimeout(() => ctrl.abort(), ms);
  return Promise.race([
    fn(ctrl.signal).finally(cleanup),
    new Promise((_, reject) => {
      raceTimer = setTimeout(() => {
        ctrl.abort();
        reject(new Error('timeout'));
      }, ms);
    }),
  ]);
}

/**
 * One understander call per turn (plus at most one retry on failure/timeout).
 * @returns {Promise<{result: object, usedLlm: boolean, networkSlow: boolean}>}
 */
export async function understandTurn(text, opts = {}) {
  const local = understand(text, opts);
  const config = getConfig();
  if (!config) {
    return { result: local, usedLlm: false, networkSlow: false };
  }

  const timeoutMs = opts.timeoutMs ?? TIMEOUT_MS;
  const fetchFn = opts.fetchImpl || fetch;

  const attempt = () =>
    withTimeout(
      (signal) => callModelOnce(text, opts.expectedFact, config, signal, fetchFn),
      timeoutMs
    );

  try {
    const remote = await attempt();
    return { result: sanitizeResult(remote, local), usedLlm: true, networkSlow: false };
  } catch {
    if (opts.onSlow) {
      try {
        await opts.onSlow();
      } catch {
        /* ignore notification error */
      }
    }
    try {
      const remote = await attempt();
      return { result: sanitizeResult(remote, local), usedLlm: true, networkSlow: true };
    } catch {
      return { result: local, usedLlm: false, networkSlow: true };
    }
  }
}
