import { useEffect, useRef } from 'react';

/** Animated audio bars. getBars(n) returns n values between 0 and 1. */
export default function Waveform({ getBars, mode }) {
  const cv = useRef(null); const modeRef = useRef(mode); modeRef.current = mode;
  useEffect(() => {
    const c = cv.current; if (!c) return;
    const ctx = c.getContext('2d'); let raf; const N = 36;
    const smooth = new Array(N).fill(0);
    const draw = (now) => {
      const dpr = window.devicePixelRatio || 1; const w = c.clientWidth; const h = c.clientHeight;
      if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      const live = getBars(N) || [];
      const t = now / 1000; const m = modeRef.current;
      const g = ctx.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#4f8cff'); g.addColorStop(0.5, '#9b6bff'); g.addColorStop(1, '#2ee6c5');
      ctx.fillStyle = g;
      const bw = w / N;
      for (let i = 0; i < N; i++) {
        const idle = 0.07 + 0.04 * Math.sin(t * 1.4 + i * 0.5);
        const target = live[i] != null ? 0.08 + live[i] * 0.92 : m === 'thinking' ? 0.1 + 0.14 * (0.5 + 0.5 * Math.sin(t * 4 - i * 0.45)) : idle;
        smooth[i] += (target - smooth[i]) * 0.3;
        const bh = Math.max(3, smooth[i] * h); const x = i * bw + bw * 0.2; const y = (h - bh) / 2;
        ctx.globalAlpha = m === 'idle' ? 0.45 : 0.95;
        ctx.beginPath(); ctx.roundRect(x, y, bw * 0.6, bh, bw * 0.3); ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [getBars]);
  return <canvas ref={cv} className="wave" aria-hidden="true" />;
}
