import { createDialog } from './dialog.js';
import { createSpeechController } from './speech.js';
import { understandTurn, saveLlmConfig, loadLlmConfig } from './llm.js';
import { SCHEMES } from './schemes.js';
import { COPY } from './copy.js';

const promptEl = document.getElementById('prompt');
const transcriptEl = document.getElementById('transcript');
const micBtn = document.getElementById('micBtn');
const yesBtn = document.getElementById('yesBtn');
const noBtn = document.getElementById('noBtn');
const cardsEl = document.getElementById('cards');
const summaryCardEl = document.getElementById('summaryCard');
const savedRefsEl = document.getElementById('savedRefs');
const statusPill = document.getElementById('statusPill');

const APPS_STORAGE_KEY = 'ss_applications';

function loadSavedApplications() {
  try {
    const raw = localStorage.getItem(APPS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveApplicationToStorage(record) {
  try {
    const list = loadSavedApplications().filter((r) => r.ref !== record.ref);
    list.push(record);
    localStorage.setItem(APPS_STORAGE_KEY, JSON.stringify(list.slice(-10)));
    renderSavedRefs();
  } catch {
    /* ignore storage quota errors */
  }
}

const EXAMPLES = {
  kamla: 'हम 58 साल के हैं। मर्द नहीं रहे। BPL card है। गैस नहीं है।',
  ramesh: 'मैं किसान हूँ। 2 बीघा जमीन। उम्र 45।',
  shabana: 'I am 32, from Bihar. Please speak in English.',
  babulal: 'मेरी उम्र बहत्तर साल है। राशन कार्ड पता नहीं।',
};

let busy = false;
let ambientChecked = false;

function setStatus({ listening, speaking }) {
  const lang = dialog?.getSession()?.lang || 'hi';
  micBtn.classList.toggle('listening', !!listening);
  micBtn.classList.toggle('speaking', !!speaking);
  if (speaking) {
    statusPill.textContent = lang === 'en' ? 'Speaking' : 'बोल रहा हूँ';
    statusPill.className = 'status-pill speaking';
    micBtn.textContent = '…';
  } else if (listening) {
    statusPill.textContent = lang === 'en' ? 'Listening' : 'सुन रहा हूँ';
    statusPill.className = 'status-pill listening';
    micBtn.textContent = lang === 'en' ? 'Listening' : 'सुन रहा';
  } else {
    statusPill.textContent = lang === 'en' ? 'Ready' : 'तैयार';
    statusPill.className = 'status-pill';
    micBtn.textContent = lang === 'en' ? 'Mic' : 'माइक';
  }
}

function renderCards(results, lang, state) {
  cardsEl.innerHTML = '';
  if (!results || !results.length) return;
  if (state && !['S4', 'S5', 'S6'].includes(state)) return;

  for (const r of results) {
    if (r.status !== 'eligible' && r.status !== 'maybe') continue;
    const s = SCHEMES[r.id];
    const btn = document.createElement('button');
    btn.type = 'button';
    const badge =
      r.badge === 'maybe' ? 'maybe' : r.badge === 'likely' ? 'likely' : 'eligible';
    btn.className = `card ${badge}`;
    const badgeText =
      badge === 'maybe'
        ? lang === 'en'
          ? 'शायद · maybe'
          : 'शायद'
        : badge === 'likely'
          ? lang === 'en'
            ? 'संभावित · likely'
            : 'संभावित'
          : lang === 'en'
            ? 'योग्य · eligible'
            : 'योग्य';
    btn.innerHTML = `
      <span class="badge">${badgeText}</span>
      <h3>${s.name}</h3>
      <div class="card-benefit">${s.benefit[lang] || s.benefit.hi}</div>
    `;
    btn.addEventListener('click', () => {
      if (busy || speech.isSpeaking()) return;
      if (dialog.getSession().state === 'S4') {
        handleUserText(s.name, 1);
      }
    });
    cardsEl.appendChild(btn);
  }
}

const speech = createSpeechController({
  onState: setStatus,
  onTranscript: ({ interim, final }) => {
    const text = final || interim;
    transcriptEl.innerHTML = final
      ? `<span class="final">${escapeHtml(final)}</span>`
      : `<span>${escapeHtml(interim)}</span>`;
    if (text) dialog.resetSilence();
  },
  onFinal: async ({ text, confidence }) => {
    await handleUserText(text, confidence);
  },
  onSilence: async () => {
    const out = dialog.onSilence();
    await speakPrompt(out.prompt, out.speakRate);
    if (!out.awaitingTap) {
      speech.startListening();
    }
  },
  onError: (err) => {
    const lang = dialog.getSession().lang || 'hi';
    if (err === 'no_recognition') {
      promptEl.textContent =
        (lang === 'en'
          ? 'Voice recognition unavailable here. Use the examples or Yes/No buttons.'
          : 'इस ब्राउज़र में माइक उपलब्ध नहीं है। उदाहरण या हाँ/नहीं दबाएँ।') +
        ' ' +
        (dialog.getSession().lastPrompt || '');
    } else if (err === 'not-allowed' || err === 'audio-capture') {
      promptEl.textContent =
        lang === 'en'
          ? 'Microphone permission denied. Please allow mic access or use examples.'
          : 'माइक की अनुमति नहीं मिली। कृपया माइक चालू करें या उदाहरण चुनें।';
    }
  },
});

function renderSummaryCard(record, lang) {
  if (!record) {
    summaryCardEl.hidden = true;
    summaryCardEl.innerHTML = '';
    return;
  }
  const v = record.values || {};
  const docs = (record.documents || [])
    .map((d) => `<li>${escapeHtml(d)}</li>`)
    .join('');
  const mobileFormatted = v.mobile
    ? String(v.mobile).replace(/(\d{2})(?=\d)/g, '$1 ').trim()
    : '—';
  summaryCardEl.hidden = false;
  summaryCardEl.innerHTML = `
    <div class="summary-head">
      <span class="summary-ref">${escapeHtml(record.ref)}</span>
      <span class="summary-status">${lang === 'en' ? 'Draft Saved (Demo)' : 'ड्राफ्ट सेव (Demo)'}</span>
    </div>
    <h3>${escapeHtml(record.schemeName || 'Scheme')}</h3>
    <dl class="summary-grid">
      <dt>${lang === 'en' ? 'Name' : 'नाम'}</dt>
      <dd>${escapeHtml(v.name || '—')}</dd>
      <dt>${lang === 'en' ? 'Father / Husband' : 'पिता / पति'}</dt>
      <dd>${escapeHtml(v.fatherHusband || '—')}</dd>
      <dt>${lang === 'en' ? 'Village' : 'गाँव'}</dt>
      <dd>${escapeHtml(v.village || '—')}</dd>
      <dt>${lang === 'en' ? 'Mobile' : 'मोबाइल'}</dt>
      <dd>${escapeHtml(mobileFormatted)}</dd>
      <dt>Aadhaar</dt>
      <dd>XXXX-XXXX-${escapeHtml(v.aadhaarLast4 || '----')}</dd>
    </dl>
    ${docs ? `<ul class="summary-docs">${docs}</ul>` : ''}
    ${record.where ? `<div class="summary-where">${escapeHtml(record.where)}</div>` : ''}
    <div class="summary-actions">
      <button type="button" class="primary" id="printSlipBtn">${lang === 'en' ? 'Print / Save Slip' : 'प्रिंट / सेव करें'}</button>
      <button type="button" id="checkStatusBtn">${lang === 'en' ? 'Hear Status' : 'Status सुनें'}</button>
    </div>
  `;
  document.getElementById('printSlipBtn')?.addEventListener('click', () => {
    window.print();
  });
  document.getElementById('checkStatusBtn')?.addEventListener('click', () => {
    if (!busy && !speech.isSpeaking()) {
      handleUserText(record.ref, 1);
    }
  });
}

function renderSavedRefs() {
  const list = loadSavedApplications();
  const lang = dialog?.getSession()?.lang || 'hi';
  if (!list.length) {
    savedRefsEl.hidden = true;
    savedRefsEl.innerHTML = '';
    return;
  }
  savedRefsEl.hidden = false;
  savedRefsEl.innerHTML = `<span>${lang === 'en' ? 'Saved:' : 'सेव आवेदन:'}</span>`;
  for (const app of list.slice(-4).reverse()) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = app.ref;
    btn.addEventListener('click', () => {
      if (!busy && !speech.isSpeaking()) {
        handleUserText(app.ref, 1);
      }
    });
    savedRefsEl.appendChild(btn);
  }
}

const dialog = createDialog({
  loadApplications: loadSavedApplications,
  saveApplication: saveApplicationToStorage,
  onUpdate: (payload) => {
    promptEl.textContent = payload.prompt;
    renderCards(payload.schemeCards || payload.results, payload.lang, payload.state);
    renderSummaryCard(payload.applicationSummary, payload.lang);
    renderSavedRefs();
    speech.setLang(payload.lang);
    if (payload.speakRate) speech.setRate(payload.speakRate);
  },
});

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function speakPrompt(text, rate) {
  if (rate) speech.setRate(rate);
  await speech.speak(text, { rate });
}

async function handleUserText(text, sttConfidence = 0) {
  if (busy) return;
  busy = true;
  try {
    transcriptEl.innerHTML = `<span class="final">${escapeHtml(text)}</span>`;
    const session = dialog.getSession();
    const { result } = await understandTurn(text, {
      expectedFact: session.expectedFact,
      state: session.state,
      onSlow: async () => {
        const slowMsg = COPY.networkSlow[session.lang || 'hi'];
        promptEl.textContent = slowMsg;
        await speakPrompt(slowMsg);
      },
    });
    const out = dialog.processTurn(text, {
      sttConfidence,
      skipNlu: result,
    });
    await speakPrompt(out.prompt, out.speakRate);
  } finally {
    busy = false;
  }
}

micBtn.addEventListener('click', async () => {
  if (speech.isSpeaking() || busy) return;
  if (speech.isListening()) {
    speech.stopListening();
    return;
  }
  if (!ambientChecked) {
    ambientChecked = true;
    const high = await speech.checkAmbient();
    if (high) {
      const lang = dialog.getSession().lang || 'hi';
      promptEl.textContent = COPY.holdCloser[lang];
      await speakPrompt(COPY.holdCloser[lang]);
    }
  }
  dialog.resetSilence();
  speech.startListening();
});

yesBtn.addEventListener('click', async () => {
  if (busy || speech.isSpeaking()) return;
  await handleUserText('हाँ', 1);
});

noBtn.addEventListener('click', async () => {
  if (busy || speech.isSpeaking()) return;
  await handleUserText('नहीं', 1);
});

document.querySelectorAll('[data-example]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    if (busy) return;
    if (speech.isSpeaking()) speech.stopSpeaking();
    const key = btn.getAttribute('data-example');
    const text = EXAMPLES[key];
    if (!text) return;
    // Examples go through the same path as a transcript
    await handleUserText(text, 1);
  });
});

// LLM settings
const cfg = loadLlmConfig();
document.getElementById('llmBase').value = cfg.baseUrl;
document.getElementById('llmKey').value = cfg.key;
document.getElementById('llmModel').value = cfg.model;
document.getElementById('saveLlm').addEventListener('click', () => {
  saveLlmConfig({
    baseUrl: document.getElementById('llmBase').value.trim(),
    key: document.getElementById('llmKey').value.trim(),
    model: document.getElementById('llmModel').value.trim(),
  });
  promptEl.textContent =
    (dialog.getSession().lang === 'en' ? 'Model key saved.' : 'Model key सेव हो गई।') +
    ' ' +
    (dialog.getSession().lastPrompt || '');
});

// Boot
const start = dialog.start();
setStatus({ listening: false, speaking: false });
speakPrompt(start.prompt);
