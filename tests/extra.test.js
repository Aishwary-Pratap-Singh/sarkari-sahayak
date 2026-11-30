import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { understand } from '../js/nlu.js';
import { createDialog } from '../js/dialog.js';
import { getSchemeByNameOrNumber } from '../js/schemes.js';
import { understandTurn } from '../js/llm.js';
import { speakDigitsGrouped, speakRefDigits } from '../js/copy.js';
import { pickVoice } from '../js/speech.js';

describe('Scheme selection and S4–S6 flow', () => {
  it('selects correct scheme by name and completes S6 form with SS- ref', () => {
    const d = createDialog();
    d.start();
    d.processTurn('हिंदी');
    d.processTurn('हम 58 साल के हैं। मर्द नहीं रहे। BPL card है। गैस नहीं है।');
    while (d.getSession().state === 'S2') {
      const exp = d.getSession().expectedFact;
      if (exp === 'ownsFarmland') d.processTurn('नहीं');
      else if (exp === 'state') d.processTurn('उत्तर प्रदेश');
      else if (exp === 'age') d.processTurn('58');
      else d.processTurn('नहीं');
    }
    assert.equal(d.getSession().state, 'S3');
    d.processTurn('हाँ');
    assert.equal(d.getSession().state, 'S4');

    // Select Ayushman specifically (must not match widow_pension first)
    const s5 = d.processTurn('आयुष्मान');
    assert.equal(s5.state, 'S5');
    assert.equal(s5.selectedScheme.id, 'ayushman');

    // Decline form -> back to S4
    const backS4 = d.processTurn('नहीं');
    assert.equal(backS4.state, 'S4');

    // Select Widow Pension by name, accept form
    const s5b = d.processTurn('विधवा पेंशन');
    assert.equal(s5b.state, 'S5');
    assert.equal(s5b.selectedScheme.id, 'widow_pension');

    const s6 = d.processTurn('हाँ');
    assert.equal(s6.state, 'S6');

    // Name + confirm
    d.processTurn('कमला देवी');
    d.processTurn('हाँ');
    // Father/husband + confirm
    d.processTurn('राम लाल');
    d.processTurn('हाँ');
    // Village + confirm
    d.processTurn('रामपुर');
    d.processTurn('हाँ');
    // Mobile + check 2-digit grouping + confirm
    const mobRead = d.processTurn('9876543210');
    assert.ok(mobRead.prompt.includes('98, 76, 54, 32, 10'));
    d.processTurn('हाँ');
    // Reject 12-digit full Aadhaar
    const rej = d.processTurn('123456789012');
    assert.equal(rej.state, 'S6');
    assert.equal(d.getSession().form.values.aadhaarLast4, undefined);
    // Accept 4-digit Aadhaar + confirm -> S4 with SS- ref & summary
    d.processTurn('4321');
    const done = d.processTurn('हाँ');
    assert.equal(done.state, 'S4');
    assert.match(done.applicationRef, /^SS-\d{4}$/);
    assert.equal(done.applicationSummary.ref, done.applicationRef);
    assert.equal(done.applicationSummary.schemeId, 'widow_pension');
    assert.equal(done.applicationSummary.values.name, 'कमला देवी');
    assert.equal(done.applicationSummary.values.aadhaarLast4, '4321');

    // Voice status lookup by "status" and by explicit ref code
    const st1 = d.processTurn('मेरा स्टेटस बताओ');
    assert.ok(st1.prompt.includes(done.applicationRef));
    assert.equal(st1.applicationSummary.ref, done.applicationRef);

    const st2 = d.processTurn(done.applicationRef);
    assert.ok(st2.prompt.includes(done.applicationRef));

    const stMiss = d.processTurn('SS-0000');
    assert.match(stMiss.prompt, /कोई सेव आवेदन नहीं मिला/);
  });

  it('getSchemeByNameOrNumber differentiates schemes', () => {
    const results = [
      { id: 'widow_pension', status: 'eligible' },
      { id: 'ayushman', status: 'eligible' },
      { id: 'ujjwala', status: 'eligible' },
    ];
    assert.equal(getSchemeByNameOrNumber('ayushman', results).id, 'ayushman');
    assert.equal(getSchemeByNameOrNumber('उज्ज्वला', results).id, 'ujjwala');
    assert.equal(getSchemeByNameOrNumber('दो', results).id, 'ayushman');
  });

  it('transitions S4 -> S0 when no schemes qualify', () => {
    const d = createDialog();
    d.start();
    d.processTurn('English');
    d.processTurn('I am a 32 year old man, married, APL card, no farmland.');
    while (d.getSession().state === 'S2') {
      const exp = d.getSession().expectedFact;
      if (exp === 'anyone70Plus') d.processTurn('no');
      else if (exp === 'state') d.processTurn('Bihar');
      else d.processTurn('no');
    }
    assert.equal(d.getSession().state, 'S3');
    const out = d.processTurn('yes');
    assert.equal(out.state, 'S0');
    assert.match(out.prompt, /panchayat|CSC/i);
  });
});

describe('Global commands, unknown word, and copy helpers', () => {
  it('handles repeat, slower, back, and restart requiring yes', () => {
    const d = createDialog();
    const s0 = d.start();
    const s1 = d.processTurn('हिंदी');
    assert.equal(s1.state, 'S1');

    const rep = d.processTurn('दोबारा');
    assert.equal(rep.prompt, s1.prompt);

    const slow = d.processTurn('धीरे बोलो');
    assert.equal(slow.speakRate, 0.5);

    const back = d.processTurn('वापस');
    assert.equal(back.state, 'S0');
    assert.equal(back.prompt, s0.prompt);

    // Restart asks confirmation, cancels on नहीं, resets on हाँ
    d.processTurn('हिंदी');
    const askR = d.processTurn('शुरू से');
    assert.match(askR.prompt, /शुरू से शुरू करें/);
    const cancelR = d.processTurn('नहीं');
    assert.equal(cancelR.state, 'S1');

    d.processTurn('शुरू से');
    const doR = d.processTurn('हाँ');
    assert.equal(doR.state, 'S0');
  });

  it('asks about an unmapped dialect content word when spoken alone, not full sentences', () => {
    const r = understand('खतौनी');
    assert.equal(r.intent, 'unknown_word');
    assert.equal(r.unknownWord, 'खतौनी');

    const sent = understand('मैं गांव में मजदूरी करता हूँ');
    assert.notEqual(sent.intent, 'unknown_word');
  });

  it('handles nukta text, spoken Hindi language choice, and का हूँ age', () => {
    const lang = understand('कि मैं हिंदी में बात करूंगा');
    assert.equal(lang.intent, 'language_choice');
    assert.equal(lang.chosenLanguage, 'hi');

    const facts = understand('मैं 45 का हूँ और मेरे पास ज़मीन नहीं है');
    assert.equal(facts.facts.age.value, 45);
    assert.equal(facts.facts.ownsFarmland.value, false);
  });

  it('picks Hindi and Indian English voices explicitly', () => {
    const voices = [
      { name: 'Samantha', lang: 'en-US' },
      { name: 'Lekha', lang: 'hi_IN' },
      { name: 'Rishi', lang: 'en_IN' },
    ];
    assert.equal(pickVoice(voices, 'hi-IN')?.name, 'Lekha');
    assert.equal(pickVoice(voices, 'en-IN')?.name, 'Rishi');
    assert.equal(pickVoice([{ name: 'Samantha', lang: 'en-US' }], 'hi-IN'), null);
  });

  it('formats mobile in pairs and SS ref digit by digit', () => {
    assert.equal(speakDigitsGrouped('9876543210'), '98, 76, 54, 32, 10');
    assert.equal(speakRefDigits('SS-1234'), 'S S, 1 2 3 4');
  });
});

describe('Optional LLM call (js/llm.js)', () => {
  it('makes no network call when no key is saved', async () => {
    globalThis.localStorage = { getItem: () => null, setItem: () => {} };
    let called = 0;
    const res = await understandTurn('उम्र 45 है', {
      fetchImpl: async () => {
        called += 1;
        throw new Error('should not fetch');
      },
    });
    assert.equal(called, 0);
    assert.equal(res.usedLlm, false);
    assert.equal(res.result.facts.age.value, 45);
    delete globalThis.localStorage;
  });

  it('notifies slow network, retries once on timeout/error, then falls back to NLU', async () => {
    globalThis.localStorage = {
      getItem: (k) => (k === 'ss_llm_key' ? 'test-key' : null),
      setItem: () => {},
    };
    let calls = 0;
    let slowNotified = 0;
    const res = await understandTurn('हम 58 साल के हैं। BPL card है।', {
      timeoutMs: 30,
      onSlow: () => {
        slowNotified += 1;
      },
      fetchImpl: async (_url, init) => {
        calls += 1;
        await new Promise((_, reject) => {
          init.signal.addEventListener('abort', () => reject(new Error('aborted')));
        });
      },
    });
    assert.equal(calls, 2);
    assert.equal(slowNotified, 1);
    assert.equal(res.usedLlm, false);
    assert.equal(res.networkSlow, true);
    assert.equal(res.result.facts.age.value, 58);
    assert.equal(res.result.facts.rationCard.value, 'BPL');
    delete globalThis.localStorage;
  });
});
