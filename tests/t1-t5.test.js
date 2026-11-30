import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { understand } from '../js/nlu.js';
import { createDialog } from '../js/dialog.js';
import {
  evaluateEligibility,
  flattenFacts,
  partitionResults,
} from '../js/eligibility.js';

function eligibleIds(dialog) {
  const flat = flattenFacts(dialog.getSession().facts);
  const { eligible, maybe } = partitionResults(evaluateEligibility(flat));
  return {
    eligible: eligible.map((r) => r.id),
    maybe: maybe.map((r) => r.id),
    facts: flat,
  };
}

describe('T1 Kamla widow BPL no gas', () => {
  it('widow pension + ujjwala eligible, ayushman likely, not old age', () => {
    const d = createDialog();
    d.start();
    d.processTurn('हिंदी');
    d.processTurn(
      'हम 58 साल के हैं। मर्द नहीं रहे। BPL card है। गैस नहीं है।'
    );

    // May still ask farmland / other follow-ups — answer through until S3/S4
    let guard = 0;
    while (d.getSession().state === 'S2' && guard < 10) {
      const exp = d.getSession().expectedFact;
      if (exp === 'ownsFarmland') d.processTurn('नहीं');
      else if (exp === 'govEmployeeOrTaxpayer') d.processTurn('नहीं');
      else if (exp === 'state') d.processTurn('उत्तर प्रदेश');
      else if (exp === 'anyone70Plus') d.processTurn('नहीं');
      else if (exp === 'gender') d.processTurn('महिला');
      else if (exp === 'maritalStatus') d.processTurn('विधवा');
      else if (exp === 'rationCard') d.processTurn('BPL');
      else if (exp === 'hasLpg') d.processTurn('नहीं');
      else if (exp === 'age') d.processTurn('58');
      else break;
      guard += 1;
    }

    if (d.getSession().state === 'S3') {
      d.processTurn('हाँ');
    }

    const { eligible, facts } = eligibleIds(d);
    assert.equal(facts.age, 58);
    assert.equal(facts.maritalStatus, 'widow');
    assert.equal(facts.gender, 'female');
    assert.equal(facts.rationCard, 'BPL');
    assert.equal(facts.hasLpg, false);
    assert.ok(eligible.includes('widow_pension'), 'widow pension');
    assert.ok(eligible.includes('ujjwala'), 'ujjwala');
    assert.ok(eligible.includes('ayushman'), 'ayushman');
    assert.ok(!eligible.includes('old_age_pension'), 'not old age');
    assert.ok(!eligible.includes('pm_kisan'), 'pm kisan not firm yes');
  });
});

describe('T2 Ramesh farmer', () => {
  it('asks gov job and ration; APL → only PM Kisan', () => {
    const d = createDialog();
    d.start();
    d.processTurn('हिंदी');
    d.processTurn('मैं किसान हूँ। 2 बीघा जमीन। उम्र 45।');

    const asked = [];
    let guard = 0;
    while (d.getSession().state === 'S2' && guard < 12) {
      const exp = d.getSession().expectedFact;
      asked.push(exp);
      if (exp === 'govEmployeeOrTaxpayer') d.processTurn('नहीं');
      else if (exp === 'rationCard') d.processTurn('APL');
      else if (exp === 'gender') d.processTurn('पुरुष');
      else if (exp === 'maritalStatus') d.processTurn('शादीशुदा');
      else if (exp === 'hasLpg') d.processTurn('हाँ');
      else if (exp === 'anyone70Plus') d.processTurn('नहीं');
      else if (exp === 'state') d.processTurn('राजस्थान');
      else if (exp === 'age') d.processTurn('45');
      else if (exp === 'ownsFarmland') d.processTurn('हाँ');
      else break;
      guard += 1;
    }

    assert.ok(
      asked.includes('govEmployeeOrTaxpayer'),
      'must ask government job because farmland'
    );
    assert.ok(asked.includes('rationCard'), 'must ask ration card');

    if (d.getSession().state === 'S3') d.processTurn('हाँ');

    const { eligible, maybe, facts } = eligibleIds(d);
    assert.equal(facts.ownsFarmland, true);
    assert.equal(facts.govEmployeeOrTaxpayer, false);
    assert.equal(facts.rationCard, 'APL');
    assert.deepEqual(eligible, ['pm_kisan']);
    assert.ok(!eligible.includes('widow_pension'));
    assert.ok(!eligible.includes('ujjwala'));
    assert.ok(!maybe.includes('old_age_pension'));
  });
});

describe('T3 age 72 ration unknown', () => {
  it('ayushman eligible/likely, old age pension maybe', () => {
    const d = createDialog();
    d.start();
    d.processTurn('हिंदी');
    d.processTurn('मेरी उम्र बहत्तर साल है। राशन कार्ड पता नहीं।');

    let guard = 0;
    while (d.getSession().state === 'S2' && guard < 12) {
      const exp = d.getSession().expectedFact;
      if (exp === 'rationCard') d.processTurn('पता नहीं');
      else if (exp === 'gender') d.processTurn('पुरुष');
      else if (exp === 'maritalStatus') d.processTurn('शादीशुदा');
      else if (exp === 'ownsFarmland') d.processTurn('नहीं');
      else if (exp === 'hasLpg') d.processTurn('हाँ');
      else if (exp === 'anyone70Plus') d.processTurn('हाँ');
      else if (exp === 'state') d.processTurn('मध्य प्रदेश');
      else if (exp === 'age') d.processTurn('72');
      else if (exp === 'govEmployeeOrTaxpayer') d.processTurn('नहीं');
      else break;
      guard += 1;
    }

    if (d.getSession().state === 'S3') d.processTurn('हाँ');

    const { eligible, maybe, facts } = eligibleIds(d);
    assert.equal(facts.age, 72);
    assert.equal(facts.rationCard, 'unknown');
    assert.ok(eligible.includes('ayushman'), 'ayushman from age 70+');
    assert.ok(maybe.includes('old_age_pension'), 'old age maybe');
  });
});

describe('T4 low STT confidence', () => {
  it('asks again and stores nothing for age', () => {
    const d = createDialog();
    d.start();
    d.processTurn('हिंदी');
    // Skip open with empty-ish path to age question
    d.processTurn('नमस्ते'); // S1 → may go follow-ups
    // Force to age question
    let guard = 0;
    while (
      d.getSession().state === 'S2' &&
      d.getSession().expectedFact !== 'age' &&
      guard < 8
    ) {
      // shouldn't happen if no facts
      break;
    }

    // Ensure we are asking age
    if (d.getSession().state === 'S1' || d.getSession().expectedFact === 'age' || d.getSession().state === 'S2') {
      const before = { ...d.getSession().facts };
      const out = d.processTurn('साठ', { sttConfidence: 0.4 });
      assert.ok(out.rejected || /साफ़|clear|फिर से/i.test(out.prompt));
      assert.equal(d.getSession().facts.age, undefined);
      assert.deepEqual(Object.keys(d.getSession().facts), Object.keys(before));
    }
  });
});

describe('T5 confirm age fix only', () => {
  it('only age changes to 62; no restart', () => {
    const d = createDialog();
    d.start();
    d.processTurn('हिंदी');
    d.processTurn(
      'हम 58 साल के हैं। मर्द नहीं रहे। BPL card है। गैस नहीं है।'
    );

    let guard = 0;
    while (d.getSession().state === 'S2' && guard < 10) {
      const exp = d.getSession().expectedFact;
      if (exp === 'ownsFarmland') d.processTurn('नहीं');
      else if (exp === 'state') d.processTurn('उत्तर प्रदेश');
      else if (exp === 'anyone70Plus') d.processTurn('नहीं');
      else if (exp === 'age') d.processTurn('58');
      else break;
      guard += 1;
    }

    assert.equal(d.getSession().state, 'S3');
    const rationBefore = d.getSession().facts.rationCard.value;
    const maritalBefore = d.getSession().facts.maritalStatus.value;

    d.processTurn('उम्र गलत है। 62 है।');

    const session = d.getSession();
    assert.notEqual(session.state, 'S0');
    assert.equal(session.facts.age.value, 62);
    assert.equal(session.facts.rationCard.value, rationBefore);
    assert.equal(session.facts.maritalStatus.value, maritalBefore);
    assert.ok(
      session.state === 'S4' || session.results.length > 0,
      'results updated'
    );
  });
});

describe('NLU dialect and numbers', () => {
  it('maps widow phrase and digit age', () => {
    const r = understand(
      'हम 58 साल के हैं। मर्द नहीं रहे। BPL card है। गैस नहीं है।'
    );
    assert.equal(r.facts.age.value, 58);
    assert.equal(r.facts.maritalStatus.value, 'widow');
    assert.equal(r.facts.gender.value, 'female');
    assert.equal(r.facts.rationCard.value, 'BPL');
    assert.equal(r.facts.hasLpg.value, false);
  });

  it('maps बीघा to farmland', () => {
    const r = understand('मैं किसान हूँ। 2 बीघा जमीन। उम्र 45।');
    assert.equal(r.facts.ownsFarmland.value, true);
    assert.equal(r.facts.age.value, 45);
  });

  it('maps बहत्तर and पता नहीं ration', () => {
    const r = understand('मेरी उम्र बहत्तर साल है। राशन कार्ड पता नहीं।');
    assert.equal(r.facts.age.value, 72);
    assert.equal(r.facts.rationCard.value, 'unknown');
  });
});
