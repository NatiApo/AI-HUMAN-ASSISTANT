// Speech helpers: text clean-up for the voice, mouth shapes for lip sync, the speaker (browser text-to-speech) and the recognizer (speech-to-text).
export const BCP47 = { en: 'en-US', am: 'am-ET', om: 'om-ET', ar: 'ar-SA', fr: 'fr-FR', es: 'es-ES', sw: 'sw-KE' };
export const hasEthiopic = (s) => /[\u1200-\u137F]/.test(s);

/** Ethiopic script means Amharic; everything else keeps the language the user selected. */
export function detectLang(text, fallback = 'en') {
  const letters = String(text).replace(/[\s\d\p{P}\p{S}]/gu, '');
  if (!letters) return fallback;
  const eth = (letters.match(/[\u1200-\u137F]/g) || []).length;
  return eth / letters.length > 0.3 ? 'am' : fallback;
}

/** What the voice should say: no markdown symbols, no links, no code. */
export function speakable(text) {
  return String(text)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__|\*)/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\[\d+\]/g, '')
    .replace(/[|>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitSentences(text, max = 180) {
  const parts = String(text).split(/(?<=[.!?።፧؟])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  const out = [];
  for (let p of parts) {
    while (p.length > max) {
      let cut = p.lastIndexOf(', ', max); if (cut < 40) cut = p.lastIndexOf(' ', max); if (cut < 40) cut = max;
      out.push(p.slice(0, cut + 1).trim()); p = p.slice(cut + 1).trim();
    }
    if (p) out.push(p);
  }
  return out;
}

/* ---- lip sync: a mouth shape for each letter ---- */
const V = { a: [1, 0.4, 0], e: [0.55, 0.9, 0], i: [0.3, 1, 0], o: [0.7, 0, 0.85], u: [0.3, 0, 1] };
const ETH = [[0.6, 0.3, 0], [0.35, 0, 1], [0.3, 1, 0], [1, 0.4, 0], [0.55, 0.9, 0], [0.25, 0.3, 0], [0.7, 0, 0.85], [0.45, 0, 0.8]];
const shape = (o, w, r, teeth = false) => ({ open: o, wide: w, round: r, teeth });
export function charShape(ch) {
  const c = String(ch ?? ' ').toLowerCase();
  if (V[c]) return shape(...V[c]);
  const code = c.codePointAt(0) || 32;
  if (code >= 0x1200 && code <= 0x139f) return shape(...ETH[(code - 0x1200) % 8]);
  if ('mbp'.includes(c)) return shape(0, 0.2, 0.2);
  if ('fv'.includes(c)) return shape(0.12, 0.5, 0, true);
  if (' .,!?;:\n።፧'.includes(c)) return shape(0.04, 0.3, 0);
  if (/[a-z]/.test(c)) return shape(0.22, 0.45, 0.1);
  return shape(0.15, 0.3, 0);
}

/* ---- speaker (text to speech) ---- */
export class Speaker {
  constructor() {
    this.queue = []; this.cur = null; this.speaking = false; this.voices = []; this.token = 0; this.listeners = new Set(); this.onIdle = null; this.startTimer = null;
    if (this.supported) {
      const load = () => { this.voices = window.speechSynthesis.getVoices(); this.emit(); };
      load();
      window.speechSynthesis.addEventListener?.('voiceschanged', load);
    }
  }
  get supported() { return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'; }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.listeners.forEach((f) => f()); }
  voicesFor(lang) { const p = (BCP47[lang] || lang).split('-')[0].toLowerCase(); return this.voices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith(p)); }
  canSpeak(lang) { return this.supported && this.voicesFor(lang).length > 0; }
  pick(lang, name, gender) {
    const list = this.voicesFor(lang);
    if (name) { const exact = this.voices.find((v) => v.name === name); if (exact) return exact; }
    const female = /female|zira|aria|jenny|samantha|susan|hazel|libby|sonia|emma|mekdes|google uk english female/i;
    const male = /\bmale\b|david|guy|mark|daniel|george|ryan|alex|google uk english male|ermias/i;
    return list.find((v) => (gender === 'male' ? male : female).test(v.name)) || list.find((v) => v.localService) || list[0] || null;
  }
  enqueue(text, opts = {}) {
    if (!this.supported) return;
    for (const s of splitSentences(speakable(text))) this.queue.push({ text: s, opts });
    if (!this.speaking && !this.cur) this.next();
  }
  next() {
    const item = this.queue.shift();
    clearTimeout(this.startTimer);
    if (!item) { this.speaking = false; this.cur = null; this.emit(); this.onIdle?.(); return; }
    const token = this.token; const { lang = 'en', voice, rate = 1, volume = 1, gender } = item.opts;
    const u = new SpeechSynthesisUtterance(item.text);
    u.lang = BCP47[lang] || lang; const v = this.pick(lang, voice, gender); if (v) u.voice = v;
    u.rate = Math.min(2, Math.max(0.5, rate)); u.volume = Math.min(1, Math.max(0, volume)); u.pitch = 1;
    this.cur = { text: item.text, t0: performance.now(), bIdx: null, bT: 0, cps: 13 * u.rate, u };
    u.onstart = () => { if (token !== this.token) return; clearTimeout(this.startTimer); this.cur && (this.cur.t0 = performance.now()); this.speaking = true; this.emit(); };
    u.onboundary = (e) => { if (token !== this.token || !this.cur || (e.name && e.name !== 'word')) return; this.cur.bIdx = e.charIndex; this.cur.bT = performance.now(); };
    u.onend = () => { if (token === this.token) this.next(); };
    u.onerror = (e) => { if (token !== this.token || e.error === 'canceled' || e.error === 'interrupted') return; this.next(); };
    this.startTimer = setTimeout(() => { if (token === this.token && !this.speaking) { this.cancelCurrent(); this.next(); } }, 5000);   // a voice that never starts must not block the queue
    try { window.speechSynthesis.speak(u); } catch { this.next(); }
  }
  cancelCurrent() { this.token++; try { window.speechSynthesis.cancel(); } catch { /* ignore */ } }
  cancel() {
    this.queue = []; clearTimeout(this.startTimer); this.cancelCurrent();
    const was = this.speaking || !!this.cur; this.speaking = false; this.cur = null; this.emit();
    if (was) this.onIdle?.();
  }
  /** The mouth shape right now (used every frame by the avatar). */
  getMouth(now = performance.now()) {
    if (!this.speaking || !this.cur) return null;
    const c = this.cur;
    const pos = c.bIdx != null ? c.bIdx + ((now - c.bT) * c.cps) / 1000 : ((now - c.t0) * c.cps) / 1000;
    return charShape(c.text[Math.min(c.text.length - 1, Math.max(0, Math.floor(pos)))]);
  }
}

/* ---- recognizer (speech to text) ---- */
export const srSupported = () => typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
export function createRecognizer(lang, continuous) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const rec = new SR();
  rec.lang = BCP47[lang] || lang; rec.continuous = !!continuous; rec.interimResults = true; rec.maxAlternatives = 1;
  return rec;
}

/** Test helper: what can this browser actually do for a language? */
export async function checkLanguage(speaker, lang) {
  return { speak: speaker.canSpeak(lang), listen: srSupported(), voices: speaker.voicesFor(lang).map((v) => v.name) };
}
