/**
 * Web Speech API wrapper. Never imported by dialog.js (tests stay headless).
 */

export function isSpeechSupported() {
  return !!(
    (typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition)) ||
    (typeof window !== 'undefined' && window.speechSynthesis)
  );
}

function normalizeLangTag(tag) {
  return String(tag || '').replace(/_/g, '-').toLowerCase();
}

export function pickVoice(voices, targetLang) {
  if (!voices || !voices.length) return null;
  const want = normalizeLangTag(targetLang); // 'hi-in' or 'en-in'
  const prefix = want.split('-')[0]; // 'hi' or 'en'

  const exact = voices.filter((v) => normalizeLangTag(v.lang) === want);
  const byPrefix = voices.filter((v) =>
    normalizeLangTag(v.lang).startsWith(prefix + '-') || normalizeLangTag(v.lang) === prefix
  );
  const pool = exact.length ? exact : byPrefix;
  if (!pool.length) return null;

  // Prefer natural Google / Apple voices when multiple exist
  const preferredNames =
    prefix === 'hi'
      ? ['google हिन्दी', 'google hindi', 'lekha', 'neel', 'kalpana']
      : ['rishi', 'google english', 'veena', 'sangeeta'];
  for (const name of preferredNames) {
    const match = pool.find((v) => v.name.toLowerCase().includes(name));
    if (match) return match;
  }
  return pool[0];
}

export function createSpeechController(opts = {}) {
  const SpeechRecognition =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;

  let recognition = null;
  let listening = false;
  let speaking = false;
  let rate = 0.9;
  let lang = 'hi-IN';
  let silenceTimer = null;
  let ambientHigh = false;
  let cachedVoices = [];

  function refreshVoices() {
    if (typeof window !== 'undefined' && window.speechSynthesis?.getVoices) {
      const list = window.speechSynthesis.getVoices();
      if (list && list.length) cachedVoices = list;
    }
    return cachedVoices;
  }

  if (typeof window !== 'undefined' && window.speechSynthesis) {
    refreshVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
  }

  function setRate(r) {
    rate = r;
  }

  function setLang(uiLang) {
    lang = uiLang === 'en' ? 'en-IN' : 'hi-IN';
  }

  function clearSilence() {
    if (silenceTimer) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  }

  function armSilence() {
    clearSilence();
    silenceTimer = setTimeout(() => {
      if (opts.onSilence) opts.onSilence();
    }, 7000);
  }

  async function checkAmbient() {
    if (!navigator.mediaDevices?.getUserMedia) return false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      await new Promise((r) => setTimeout(r, 300));
      analyser.getByteFrequencyData(data);
      const avg = data.reduce((a, b) => a + b, 0) / data.length;
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
      ambientHigh = avg > 40;
      return ambientHigh;
    } catch {
      return false;
    }
  }

  function stopListening() {
    clearSilence();
    if (recognition && listening) {
      try {
        recognition.stop();
      } catch {
        /* ignore */
      }
    }
    listening = false;
    if (opts.onState) opts.onState({ listening: false, speaking });
  }

  function startListening() {
    if (speaking) return; // never listen while speaking
    if (!SpeechRecognition) {
      if (opts.onError) opts.onError('no_recognition');
      return;
    }
    stopListening();
    recognition = new SpeechRecognition();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      listening = true;
      if (opts.onState) opts.onState({ listening: true, speaking });
      armSilence();
    };

    recognition.onresult = (event) => {
      let interim = '';
      let finalText = '';
      let confidence = 0;
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0].transcript;
        confidence = res[0].confidence;
        if (res.isFinal) finalText += transcript;
        else interim += transcript;
      }
      if (interim || finalText) {
        armSilence(); // reset silence on any interim text
        if (opts.onTranscript) {
          opts.onTranscript({
            interim,
            final: finalText,
            confidence: confidence || 0,
          });
        }
      }
      if (finalText) {
        clearSilence();
        listening = false;
        if (opts.onState) opts.onState({ listening: false, speaking });
        if (opts.onFinal) {
          opts.onFinal({ text: finalText.trim(), confidence: confidence || 0 });
        }
      }
    };

    recognition.onerror = (ev) => {
      listening = false;
      clearSilence();
      if (opts.onState) opts.onState({ listening: false, speaking });
      if (ev?.error && ev.error !== 'aborted' && ev.error !== 'no-speech' && opts.onError) {
        opts.onError(ev.error);
      }
    };

    recognition.onend = () => {
      listening = false;
      clearSilence();
      if (opts.onState) opts.onState({ listening: false, speaking });
    };

    try {
      recognition.start();
    } catch {
      /* already started */
    }
  }

  function speak(text, speakOpts = {}) {
    return new Promise((resolve) => {
      if (typeof window === 'undefined' || !window.speechSynthesis || !text) {
        resolve();
        return;
      }
      stopListening();
      window.speechSynthesis.cancel();

      const voices = refreshVoices();
      const voice = pickVoice(voices, lang);

      // Avoid feeding Devanagari to an English-only fallback voice (which speaks only "?")
      const hasDevanagari = /[\u0900-\u097F]/.test(text);
      if (hasDevanagari && voices.length > 0 && !voice) {
        resolve();
        return;
      }

      const u = new SpeechSynthesisUtterance(text);
      u.lang = voice?.lang || lang;
      if (voice) u.voice = voice;
      u.rate = speakOpts.rate ?? rate;

      let settled = false;
      let autoplayWatch = null;
      let maxTimer = null;

      const finish = () => {
        if (settled) return;
        settled = true;
        if (autoplayWatch) clearTimeout(autoplayWatch);
        if (maxTimer) clearTimeout(maxTimer);
        speaking = false;
        if (opts.onState) opts.onState({ listening: false, speaking: false });
        resolve();
      };

      speaking = true;
      if (opts.onState) opts.onState({ listening: false, speaking: true });
      u.onend = finish;
      u.onerror = finish;

      // Guard against Chrome autoplay block before first user gesture
      autoplayWatch = setTimeout(() => {
        if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
          finish();
        }
      }, 300);

      maxTimer = setTimeout(finish, Math.max(5000, String(text).length * 220));

      try {
        window.speechSynthesis.speak(u);
      } catch {
        finish();
      }
    });
  }

  function stopSpeaking() {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    speaking = false;
    if (opts.onState) opts.onState({ listening: false, speaking: false });
  }

  return {
    startListening,
    stopListening,
    speak,
    stopSpeaking,
    setRate,
    setLang,
    checkAmbient,
    isListening: () => listening,
    isSpeaking: () => speaking,
    isAmbientHigh: () => ambientHigh,
  };
}
