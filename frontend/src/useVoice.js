import { useCallback, useEffect, useRef, useState } from 'react';
import { createRecognizer, srSupported } from './speech.js';

/**
 * Microphone input. Push-to-talk: one sentence, then it sends. Live mode: keeps listening, sends each sentence,
 * and (unless "interrupt" is on) pauses while the assistant is answering so it never hears itself.
 */
export function useVoice({ lang, live, interrupt, speaker, onFinal }) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const cfg = useRef({}); cfg.current = { lang, live, interrupt, onFinal };
  const rec = useRef(null); const want = useRef(false); const paused = useRef(false);
  const ctxRef = useRef(null); const analyser = useRef(null); const streamRef = useRef(null);

  const stopMeter = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; ctxRef.current?.close().catch(() => {}); ctxRef.current = null; analyser.current = null; };
  const startMeter = async () => {
    if (analyser.current || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (!want.current) { s.getTracks().forEach((t) => t.stop()); return; }
      streamRef.current = s; const ctx = new (window.AudioContext || window.webkitAudioContext)(); ctxRef.current = ctx;
      const an = ctx.createAnalyser(); an.fftSize = 128; ctx.createMediaStreamSource(s).connect(an); analyser.current = an;
    } catch { /* the waveform falls back to a gentle animation */ }
  };

  const begin = useCallback(() => {
    if (rec.current || !want.current || paused.current) return;
    const r = createRecognizer(cfg.current.lang, cfg.current.live);
    rec.current = r;
    r.onstart = () => { setListening(true); setError(''); };
    r.onresult = (e) => {
      let it = ''; let fin = '';
      for (let i = e.resultIndex; i < e.results.length; i++) { const res = e.results[i]; if (res.isFinal) fin += res[0].transcript; else it += res[0].transcript; }
      if (cfg.current.interrupt && speaker.speaking && (it + fin).trim().length > 2) speaker.cancel();   // talk over the assistant
      setInterim(it || fin);
      if (fin.trim()) { setInterim(''); if (cfg.current.live && !cfg.current.interrupt) { paused.current = true; try { r.stop(); } catch { /* ignore */ } } cfg.current.onFinal(fin.trim()); }
    };
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      want.current = false;
      setError(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'blocked' : e.error === 'network' ? 'network' : e.error === 'language-not-supported' ? 'lang' : e.error || 'error');
    };
    r.onend = () => {
      rec.current = null; setListening(false); setInterim('');
      if (want.current && cfg.current.live && !paused.current) setTimeout(begin, 250);   // the browser ends sessions now and then
      else if (!cfg.current.live && !paused.current) { want.current = false; stopMeter(); }
    };
    try { r.start(); } catch { rec.current = null; }
  }, [speaker]);

  const start = useCallback(() => {
    if (!srSupported()) { setError('unsupported'); return false; }
    setError(''); want.current = true; paused.current = false; startMeter(); begin(); return true;
  }, [begin]);
  const stop = useCallback(() => { want.current = false; paused.current = false; try { rec.current?.abort(); } catch { /* ignore */ } rec.current = null; setListening(false); setInterim(''); stopMeter(); }, []);
  const pause = useCallback(() => { paused.current = true; try { rec.current?.stop(); } catch { /* ignore */ } }, []);
  const resume = useCallback(() => { if (want.current && cfg.current.live) { paused.current = false; begin(); } }, [begin]);

  useEffect(() => () => { want.current = false; try { rec.current?.abort(); } catch { /* ignore */ } stopMeter(); }, []);
  /** Frequency bars (0..1) from the microphone, or null when it is not open. */
  const bars = useCallback((n) => {
    const an = analyser.current; if (!an) return null;
    const d = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(d);
    return Array.from({ length: n }, (_, i) => d[Math.floor((i / n) * d.length * 0.7)] / 255);
  }, []);

  return { supported: srSupported(), listening, interim, error, start, stop, pause, resume, bars, active: () => want.current };
}
