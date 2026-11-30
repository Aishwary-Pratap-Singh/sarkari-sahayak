/**
 * Plain-code eligibility. Never call a model from here.
 * status: 'eligible' | 'maybe' | 'ineligible' | 'unknown'
 * Ayushman is always presented as "likely" (संभावित) even when eligible.
 */

import { SCHEME_ORDER } from './schemes.js';

function hasCard(facts, types) {
  const card = facts.rationCard;
  if (card === undefined || card === null) return null;
  if (card === 'unknown') return 'unknown';
  return types.includes(card);
}

function isPoorCard(facts) {
  return hasCard(facts, ['AAY', 'BPL']);
}

/**
 * @param {object} facts flat values (not {value,confidence})
 * @returns {Array<{id, status, reason, check}>}
 */
export function evaluateEligibility(facts) {
  const results = [];

  // PM Kisan: farmland AND no gov employee/taxpayer
  {
    const id = 'pm_kisan';
    if (facts.ownsFarmland === undefined || facts.ownsFarmland === null) {
      results.push({ id, status: 'unknown', reason: 'farmland', check: null });
    } else if (facts.ownsFarmland === 'unknown') {
      results.push({ id, status: 'maybe', reason: 'farmland_unknown', check: 'farmland' });
    } else if (facts.ownsFarmland === false) {
      results.push({ id, status: 'ineligible', reason: 'no_farmland', check: null });
    } else if (
      facts.govEmployeeOrTaxpayer === undefined ||
      facts.govEmployeeOrTaxpayer === null
    ) {
      results.push({ id, status: 'unknown', reason: 'gov_job', check: null });
    } else if (facts.govEmployeeOrTaxpayer === 'unknown') {
      results.push({ id, status: 'maybe', reason: 'gov_job_unknown', check: 'gov_job' });
    } else if (facts.govEmployeeOrTaxpayer === true) {
      results.push({ id, status: 'ineligible', reason: 'gov_job', check: null });
    } else {
      results.push({ id, status: 'eligible', reason: null, check: null });
    }
  }

  // Old age pension: age 60+ AND AAY/BPL
  {
    const id = 'old_age_pension';
    const age = facts.age;
    const card = isPoorCard(facts);
    if (age === undefined || age === null) {
      results.push({ id, status: 'unknown', reason: 'age', check: null });
    } else if (age === 'unknown') {
      if (card === false) {
        results.push({ id, status: 'ineligible', reason: 'ration', check: null });
      } else {
        results.push({ id, status: 'maybe', reason: 'age_unknown', check: 'age' });
      }
    } else if (age < 60) {
      results.push({ id, status: 'ineligible', reason: 'age', check: null });
    } else if (card === null) {
      results.push({ id, status: 'unknown', reason: 'ration', check: null });
    } else if (card === 'unknown') {
      results.push({
        id,
        status: 'maybe',
        reason: 'ration_unknown',
        check: 'ration_card',
      });
    } else if (card === false) {
      results.push({ id, status: 'ineligible', reason: 'ration', check: null });
    } else {
      results.push({ id, status: 'eligible', reason: null, check: null });
    }
  }

  // Widow pension: widow, age 40–79, AAY/BPL
  {
    const id = 'widow_pension';
    const age = facts.age;
    const marital = facts.maritalStatus;
    const card = isPoorCard(facts);
    if (marital === undefined || marital === null) {
      results.push({ id, status: 'unknown', reason: 'marital', check: null });
    } else if (marital === 'unknown') {
      results.push({ id, status: 'maybe', reason: 'marital_unknown', check: 'marital' });
    } else if (marital !== 'widow') {
      results.push({ id, status: 'ineligible', reason: 'not_widow', check: null });
    } else if (age === undefined || age === null) {
      results.push({ id, status: 'unknown', reason: 'age', check: null });
    } else if (age === 'unknown') {
      if (card === false) {
        results.push({ id, status: 'ineligible', reason: 'ration', check: null });
      } else {
        results.push({ id, status: 'maybe', reason: 'age_unknown', check: 'age' });
      }
    } else if (age < 40 || age > 79) {
      results.push({ id, status: 'ineligible', reason: 'age', check: null });
    } else if (card === null) {
      results.push({ id, status: 'unknown', reason: 'ration', check: null });
    } else if (card === 'unknown') {
      results.push({
        id,
        status: 'maybe',
        reason: 'ration_unknown',
        check: 'ration_card',
      });
    } else if (card === false) {
      results.push({ id, status: 'ineligible', reason: 'ration', check: null });
    } else {
      results.push({ id, status: 'eligible', reason: null, check: null });
    }
  }

  // Ayushman: AAY/BPL OR anyone 70+
  {
    const id = 'ayushman';
    const age = facts.age;
    const anyone70 = facts.anyone70Plus;
    const card = isPoorCard(facts);
    const ageOk = typeof age === 'number' && age >= 70;
    const family70 = anyone70 === true;
    const family70Missing = anyone70 === undefined || anyone70 === null;

    if (card === true || ageOk || family70) {
      results.push({ id, status: 'eligible', reason: null, check: null, likely: true });
    } else if (card === 'unknown') {
      results.push({
        id,
        status: 'maybe',
        reason: 'ration_unknown',
        check: 'ration_card',
        likely: true,
      });
    } else if (card === false) {
      if (anyone70 === 'unknown' || age === 'unknown') {
        results.push({
          id,
          status: 'maybe',
          reason: 'anyone70_unknown',
          check: 'anyone70Plus',
          likely: true,
        });
      } else if (family70Missing) {
        results.push({ id, status: 'unknown', reason: 'anyone70', check: null, likely: true });
      } else {
        results.push({ id, status: 'ineligible', reason: 'not_covered', check: null, likely: true });
      }
    } else {
      // card null (missing)
      results.push({ id, status: 'unknown', reason: 'ration_or_age', check: null, likely: true });
    }
  }

  // Ujjwala: woman 18+, no LPG, AAY/BPL
  {
    const id = 'ujjwala';
    const gender = facts.gender;
    const age = facts.age;
    const lpg = facts.hasLpg;
    const card = isPoorCard(facts);

    if (gender === undefined || gender === null) {
      results.push({ id, status: 'unknown', reason: 'gender', check: null });
    } else if (gender === 'unknown') {
      results.push({ id, status: 'maybe', reason: 'gender_unknown', check: 'gender' });
    } else if (gender !== 'female') {
      results.push({ id, status: 'ineligible', reason: 'not_woman', check: null });
    } else if (age === undefined || age === null) {
      results.push({ id, status: 'unknown', reason: 'age', check: null });
    } else if (age === 'unknown') {
      if (lpg === true || card === false) {
        results.push({ id, status: 'ineligible', reason: lpg === true ? 'has_lpg' : 'ration', check: null });
      } else {
        results.push({ id, status: 'maybe', reason: 'age_unknown', check: 'age' });
      }
    } else if (age < 18) {
      results.push({ id, status: 'ineligible', reason: 'age', check: null });
    } else if (lpg === undefined || lpg === null) {
      results.push({ id, status: 'unknown', reason: 'lpg', check: null });
    } else if (lpg === 'unknown') {
      if (card === false) {
        results.push({ id, status: 'ineligible', reason: 'ration', check: null });
      } else {
        results.push({ id, status: 'maybe', reason: 'lpg_unknown', check: 'lpg' });
      }
    } else if (lpg === true) {
      results.push({ id, status: 'ineligible', reason: 'has_lpg', check: null });
    } else if (card === null) {
      results.push({ id, status: 'unknown', reason: 'ration', check: null });
    } else if (card === 'unknown') {
      results.push({
        id,
        status: 'maybe',
        reason: 'ration_unknown',
        check: 'ration_card',
      });
    } else if (card === false) {
      results.push({ id, status: 'ineligible', reason: 'ration', check: null });
    } else {
      results.push({ id, status: 'eligible', reason: null, check: null });
    }
  }

  // Preserve scheme order
  return SCHEME_ORDER.map((id) => results.find((r) => r.id === id)).filter(Boolean);
}

/** Flat facts from dialog store { key: { value, confidence } } */
export function flattenFacts(store) {
  const out = {};
  for (const [k, v] of Object.entries(store || {})) {
    if (v && typeof v === 'object' && 'value' in v) {
      out[k] = v.value;
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function partitionResults(results) {
  const eligible = results.filter((r) => r.status === 'eligible');
  const maybe = results.filter((r) => r.status === 'maybe');
  return { eligible, maybe, all: results };
}
