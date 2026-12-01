import { useEffect, useId, useRef } from 'react';

/**
 * An illustrated digital human drawn in SVG. It is animated every frame:
 * blinking, eye gaze that follows the pointer, breathing, head movement, expressions per state,
 * and a mouth shaped by the letters currently being spoken (lip sync).
 * It is a stylised character, not a photo or video of a real person.
 */
const PAL = {
  female: { skinA: '#e2ae80', skinB: '#c4895d', skinC: '#9c6a46', hairA: '#3a2a22', hairB: '#17100d', lip: '#b8505a', lipLow: '#c9626b', iris: '#5a3320', outfit: '#243a6b', outfitB: '#16254a', accent: '#d9b25f' },
  male: { skinA: '#d9a074', skinB: '#bb8057', skinC: '#926140', hairA: '#2a201b', hairB: '#0f0a08', lip: '#a05a4c', lipLow: '#b06b5b', iris: '#3f2616', outfit: '#26376b', outfitB: '#141f45', accent: '#4f8cff' }
};
const lerp = (a, b, k) => a + (b - a) * k;
const rand = (a, b) => a + Math.random() * (b - a);

export default function Avatar({ gender = 'female', mode = 'idle', speaker, onClick, greetKey = 0 }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const root = useRef(null); const el = useRef({});
  const modeRef = useRef(mode); modeRef.current = mode;
  const greetRef = useRef(0);
  useEffect(() => { if (greetKey) greetRef.current = performance.now() + 2600; }, [greetKey]);
  const p = PAL[gender] || PAL.female; const female = gender !== 'male';
  const r = (k) => (n) => { el.current[k] = n; };

  useEffect(() => {
    const S = { gx: 0, gy: 0, tx: 0, ty: 0, nextSacc: 0, nextBlink: performance.now() + 1800, blinkT: -1, dbl: false, open: 0, wide: 0.3, round: 0, smile: 0.4, teeth: 0, brL: 0, brR: 0, aura: 0.5, hx: 0, hy: 0, rot: 0, ptr: null, ptrAt: 0 };
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const amp = reduce ? 0.3 : 1;
    const onMove = (e) => { const b = root.current?.getBoundingClientRect(); if (!b) return; S.ptr = [Math.max(-1, Math.min(1, (e.clientX - (b.left + b.width / 2)) / (window.innerWidth * 0.5))), Math.max(-1, Math.min(1, (e.clientY - (b.top + b.height * 0.4)) / (window.innerHeight * 0.5)))]; S.ptrAt = performance.now(); };
    window.addEventListener('pointermove', onMove, { passive: true });
    let raf; let last = performance.now();
    const set = (k, a, v) => el.current[k]?.setAttribute(a, v);

    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; const t = now / 1000;
      const m = modeRef.current; const speaking = m === 'speaking';
      const k = (rate) => 1 - Math.exp(-dt * rate);

      // --- gaze: follows the pointer, otherwise small natural eye movements; looks up when thinking
      if (m === 'thinking') { S.tx = -3.5; S.ty = -3.5; }
      else if (S.ptr && now - S.ptrAt < 5000) { S.tx = S.ptr[0] * 5; S.ty = S.ptr[1] * 3.5; }
      else if (now > S.nextSacc) { S.tx = rand(-1.6, 1.6); S.ty = rand(-1, 1); S.nextSacc = now + rand(1200, 3800); }
      S.gx = lerp(S.gx, S.tx, k(14)); S.gy = lerp(S.gy, S.ty, k(14));

      // --- blink (sometimes twice)
      if (S.blinkT < 0 && now > S.nextBlink) { S.blinkT = 0; S.dbl = Math.random() < 0.18; }
      let lid = 0.02;
      if (S.blinkT >= 0) { S.blinkT += dt; const d = 0.16; const x = S.blinkT / d; lid = x < 1 ? Math.sin((x * Math.PI)) : 0.02; if (x >= 1) { if (S.dbl) { S.dbl = false; S.blinkT = 0; } else { S.blinkT = -1; S.nextBlink = now + rand(2200, 5200); } } }
      lid = Math.max(0.02, Math.min(1, lid));

      // --- mouth: shaped by the letters being spoken
      const sh = speaking && speaker ? speaker.getMouth(now) : null;
      const tgt = sh || { open: 0, wide: 0.3, round: 0, teeth: false };
      const mk = k(sh ? 24 : 12);
      S.open = lerp(S.open, tgt.open, mk); S.wide = lerp(S.wide, tgt.wide, mk); S.round = lerp(S.round, tgt.round, mk); S.teeth = lerp(S.teeth, tgt.teeth ? 1 : 0, mk);
      const greet = greetRef.current > now;
      const smileT = greet ? 0.95 : m === 'speaking' ? 0.3 : m === 'listening' ? 0.55 : m === 'thinking' ? 0.08 : 0.42;
      S.smile = lerp(S.smile, smileT, k(4));

      // --- brows, head, breathing
      const browT = m === 'listening' ? 3 : m === 'thinking' ? 4.5 : greet ? 4 : 0;
      S.brL = lerp(S.brL, browT + (m === 'thinking' ? 4 : 0) - S.open * 2.5 * (speaking ? 1 : 0), k(6));
      S.brR = lerp(S.brR, browT - (m === 'thinking' ? 1 : 0) - S.open * 2.5 * (speaking ? 1 : 0), k(6));
      const sway = (Math.sin(t * 0.55) * 2.2 + Math.sin(t * 1.3) * 0.9) * amp;
      const nod = speaking ? Math.sin(t * 2.6) * 1.4 * amp + S.open * 2 : Math.sin(t * 0.5) * 1.2 * amp;
      const tilt = (m === 'listening' ? 3.2 : m === 'thinking' ? -2.4 : 0) + Math.sin(t * 0.43) * 1.1 * amp + (speaking ? Math.sin(t * 1.9) * 0.9 * amp : 0);
      S.hx = lerp(S.hx, sway + S.gx * 0.5, k(5)); S.hy = lerp(S.hy, nod, k(6)); S.rot = lerp(S.rot, tilt, k(4));
      const breathe = Math.sin(t * 1.15) * 0.0045 * amp;
      S.aura = lerp(S.aura, m === 'speaking' ? 0.85 + S.open * 0.15 : m === 'listening' ? 0.75 : m === 'thinking' ? 0.45 + Math.sin(t * 3) * 0.12 : 0.4 + Math.sin(t * 1.2) * 0.05, k(5));

      set('head', 'transform', `translate(${S.hx.toFixed(2)} ${S.hy.toFixed(2)}) rotate(${S.rot.toFixed(2)} 200 395)`);
      set('hairBack', 'transform', `translate(${(S.hx * 0.5).toFixed(2)} ${(S.hy * 0.5).toFixed(2)}) rotate(${(S.rot * 0.5).toFixed(2)} 200 395)`);
      set('body', 'transform', `translate(0 ${(-breathe * 480).toFixed(2)}) scale(1 ${(1 + breathe).toFixed(4)})`);
      set('aura', 'opacity', S.aura.toFixed(3));
      for (const side of ['L', 'R']) {
        set('iris' + side, 'transform', `translate(${S.gx.toFixed(2)} ${S.gy.toFixed(2)})`);
        set('lid' + side, 'transform', `translate(0 -11) scale(1 ${lid.toFixed(3)}) translate(0 11)`);
        set('lash' + side, 'transform', `translate(0 ${(lid * 9.5).toFixed(2)})`);
      }
      set('browL', 'transform', `translate(0 ${(-S.brL).toFixed(2)}) rotate(${(-S.brL * 0.5).toFixed(2)} 186 172)`);
      set('browR', 'transform', `translate(0 ${(-S.brR).toFixed(2)}) rotate(${(S.brR * 0.5).toFixed(2)} 214 172)`);

      // --- draw the mouth from its parameters
      const cx = 200; const cy = 283;
      const w = (23 + S.wide * 8 + S.smile * 3) * (1 - S.round * 0.34);
      const cornerY = cy - S.smile * 6.5;
      const oh = S.open * 21; const yU = cy - oh * 0.28; const yL = cy + oh * 0.72;
      const lx = cx - w; const rx = cx + w;
      const top = `C ${rx - w * 0.45} ${yU} ${lx + w * 0.45} ${yU} ${lx} ${cornerY}`;
      const opening = `M ${lx} ${cornerY} C ${lx + w * 0.45} ${yU} ${rx - w * 0.45} ${yU} ${rx} ${cornerY} C ${cx + w * 0.62} ${yL + 4} ${cx - w * 0.62} ${yL + 4} ${lx} ${cornerY} Z`;
      const lipT = female ? 10.5 : 9;
      const upper = `M ${lx} ${cornerY} C ${cx - w * 0.55} ${yU - lipT * 0.95} ${cx - 6} ${yU - lipT - 3} ${cx} ${yU - lipT + 2.5} C ${cx + 6} ${yU - lipT - 3} ${cx + w * 0.55} ${yU - lipT * 0.95} ${rx} ${cornerY} ${top} Z`;
      const lipB = female ? 12.5 : 11;
      const lower = `M ${lx} ${cornerY} C ${cx - w * 0.62} ${yL + 4} ${cx + w * 0.62} ${yL + 4} ${rx} ${cornerY} C ${cx + w * 0.5} ${yL + 4 + lipB} ${cx - w * 0.5} ${yL + 4 + lipB} ${lx} ${cornerY} Z`;
      set('opening', 'd', opening); set('clipOpen', 'd', opening); set('upper', 'd', upper); set('lower', 'd', lower);
      set('teeth', 'y', (yU - 1).toFixed(1)); set('teeth', 'height', Math.min(8.5, 1 + S.open * 10).toFixed(1)); set('teeth', 'opacity', (S.open > 0.08 ? 1 : 0).toString());
      set('teeth', 'x', (lx + 3).toFixed(1)); set('teeth', 'width', (w * 2 - 6).toFixed(1));
      set('tongue', 'cy', (yL - 0.5).toFixed(1)); set('tongue', 'rx', (w * 0.46).toFixed(1)); set('tongue', 'ry', Math.max(0.1, S.open * 6.5).toFixed(1));
      set('gloss', 'cy', (yL + 4 + lipB * 0.5).toFixed(1)); set('gloss', 'rx', (w * 0.3).toFixed(1));
      set('dimpleL', 'opacity', (S.smile * 0.35).toFixed(2)); set('dimpleR', 'opacity', (S.smile * 0.35).toFixed(2));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('pointermove', onMove); };
  }, [speaker, gender]);

  const eye = (side, x) => (
    <g key={side} transform={`translate(${x} 205) scale(1.14)`}>
      <ellipse cx="0" cy="-1" rx="25" ry="14" fill="#000" opacity="0.06" />
      <clipPath id={`${uid}clip${side}`}><path d="M -19 0 C -12 -11.5 12 -11.5 19 0 C 12 9.5 -12 9.5 -19 0 Z" /></clipPath>
      <path d="M -19 0 C -12 -11.5 12 -11.5 19 0 C 12 9.5 -12 9.5 -19 0 Z" fill="#f7f2ed" />
      <g clipPath={`url(#${uid}clip${side})`}>
        <g ref={r('iris' + side)}>
          <circle r="10.6" fill={`url(#${uid}iris)`} /><circle r="5.2" fill="#0f0806" />
          <circle cx="3.2" cy="-3.3" r="2.4" fill="#fff" opacity="0.92" /><circle cx="-3.4" cy="2.6" r="1.1" fill="#fff" opacity="0.5" />
        </g>
        <path d="M -19 0 C -12 -11.5 12 -11.5 19 0 L 19 -14 L -19 -14 Z" fill="#000" opacity="0.1" />
        <g ref={r('lid' + side)}><path d="M -22 -1 C -13 -14 13 -14 22 -1 C 13 11 -13 11 -22 -1 Z" fill={`url(#${uid}skin)`} /></g>
      </g>
      <g ref={r('lash' + side)}>
        <path d="M -20 -0.5 C -12 -12.5 12 -12.5 20 -0.5" fill="none" stroke={p.hairB} strokeWidth={female ? 3 : 2.4} strokeLinecap="round" />
        {female && <path d={side === 'L' ? 'M -20 -1 l -5 -3.5 M -17 -5 l -4 -4' : 'M 20 -1 l 5 -3.5 M 17 -5 l 4 -4'} stroke={p.hairB} strokeWidth="1.8" strokeLinecap="round" fill="none" />}
      </g>
      <path d="M -14 5 C -6 9.5 6 9.5 14 5" fill="none" stroke="#000" strokeWidth="1" opacity="0.14" />
    </g>
  );

  return (
    <svg ref={root} className="avatar-svg" viewBox="0 0 400 480" role="img" aria-label="AI assistant" onClick={onClick}>
      <defs>
        <radialGradient id={`${uid}aura`} cx="50%" cy="46%" r="52%"><stop offset="0" stopColor={p.accent} stopOpacity="0.55" /><stop offset="0.6" stopColor={p.accent} stopOpacity="0.14" /><stop offset="1" stopColor={p.accent} stopOpacity="0" /></radialGradient>
        <radialGradient id={`${uid}skin`} cx="42%" cy="34%" r="75%"><stop offset="0" stopColor={p.skinA} /><stop offset="0.62" stopColor={p.skinB} /><stop offset="1" stopColor={p.skinC} /></radialGradient>
        <linearGradient id={`${uid}hair`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={p.hairA} /><stop offset="1" stopColor={p.hairB} /></linearGradient>
        <linearGradient id={`${uid}suit`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={p.outfit} /><stop offset="1" stopColor={p.outfitB} /></linearGradient>
        <radialGradient id={`${uid}iris`} cx="40%" cy="35%" r="70%"><stop offset="0" stopColor="#9a6a3e" /><stop offset="0.6" stopColor={p.iris} /><stop offset="1" stopColor="#1a0d07" /></radialGradient>
        <linearGradient id={`${uid}neck`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={p.skinC} /><stop offset="1" stopColor={p.skinB} /></linearGradient>
        <clipPath id={`${uid}mouth`}><path ref={r('clipOpen')} d="M 175 283 L 225 283 Z" /></clipPath>
      </defs>

      <circle ref={r('aura')} cx="200" cy="225" r="205" fill={`url(#${uid}aura)`} />

      <g ref={r('hairBack')}>
        {female
          ? <path d="M200 66 C108 66 82 150 88 232 C92 300 76 362 64 440 L336 440 C324 362 308 300 312 232 C318 150 292 66 200 66 Z" fill={`url(#${uid}hair)`} />
          : <path d="M200 76 C128 76 108 130 112 190 L288 190 C292 130 272 76 200 76 Z" fill={`url(#${uid}hair)`} />}
      </g>

      <g ref={r('body')}>
        <path d="M30 480 C36 424 92 396 152 386 L248 386 C308 396 364 424 370 480 Z" fill={`url(#${uid}suit)`} />
        <path d="M150 386 C150 396 176 410 200 410 C224 410 250 396 250 386 L232 300 L168 300 Z" fill={`url(#${uid}neck)`} />
        <path d="M168 312 C186 340 214 340 232 312 L232 336 C214 360 186 360 168 336 Z" fill="#000" opacity="0.16" />
        {female ? <>
          <path d="M156 388 L200 450 L244 388 L236 384 C224 404 176 404 164 384 Z" fill="#f4efe8" />
          <path d="M150 386 L196 470 L172 480 L120 420 Z" fill="#000" opacity="0.14" /><path d="M250 386 L204 470 L228 480 L280 420 Z" fill="#000" opacity="0.14" />
          <path d="M172 398 C184 424 216 424 228 398" fill="none" stroke={p.accent} strokeWidth="2.2" strokeLinecap="round" /><circle cx="200" cy="420" r="3.4" fill={p.accent} />
        </> : <>
          <path d="M160 386 L200 440 L240 386 L232 382 C220 402 180 402 168 382 Z" fill="#f4f6fb" />
          <path d="M150 386 L192 478 L168 480 L116 420 Z" fill="#000" opacity="0.22" /><path d="M250 386 L208 478 L232 480 L284 420 Z" fill="#000" opacity="0.22" />
          <path d="M192 398 L208 398 L211 412 L218 478 L200 490 L182 478 L189 412 Z" fill={p.accent} /><path d="M192 398 L208 398 L210 408 L190 408 Z" fill="#000" opacity="0.22" />
        </>}
      </g>

      <g ref={r('head')}>
        <ellipse cx="121" cy="218" rx="11" ry="21" fill={`url(#${uid}skin)`} /><ellipse cx="279" cy="218" rx="11" ry="21" fill={`url(#${uid}skin)`} />
        <path d="M200 100 C262 100 286 148 284 206 C282 266 250 322 200 326 C150 322 118 266 116 206 C114 148 138 100 200 100 Z" fill={`url(#${uid}skin)`} />
        <path d="M120 238 C128 290 158 322 200 326 C242 322 272 290 280 238 C268 286 238 308 200 308 C162 308 132 286 120 238 Z" fill="#000" opacity="0.1" />
        <ellipse cx="200" cy="140" rx="46" ry="22" fill="#fff" opacity="0.07" />
        <ellipse cx="150" cy="252" rx="21" ry="12" fill="#e0705f" opacity="0.2" /><ellipse cx="250" cy="252" rx="21" ry="12" fill="#e0705f" opacity="0.2" />
        {!female && <path d="M128 246 C132 304 160 330 200 330 C240 330 268 304 272 246 C264 288 238 308 200 308 C162 308 136 288 128 246 Z" fill="#120c0a" opacity="0.17" />}

        <g fill="none" stroke="#000" strokeLinecap="round" strokeLinejoin="round">
          <path d="M200 220 C199 234 192 241 188 247 C194 254 206 254 212 247 C209 240 201 230 200 208" strokeWidth="1.5" opacity="0.2" />
          <ellipse cx="193" cy="249" rx="3.4" ry="2" fill="#000" stroke="none" opacity="0.28" /><ellipse cx="207" cy="249" rx="3.4" ry="2" fill="#000" stroke="none" opacity="0.28" />
        </g>
        <ellipse cx="197" cy="236" rx="3" ry="6" fill="#fff" opacity="0.1" />

        {eye('L', 164)}{eye('R', 236)}
        <path ref={r('browL')} d={female ? 'M139 180 C150 168 172 166 188 173' : 'M138 181 C150 168 172 167 190 174'} fill="none" stroke={p.hairB} strokeWidth={female ? 5 : 7.5} strokeLinecap="round" />
        <path ref={r('browR')} d={female ? 'M261 180 C250 168 228 166 212 173' : 'M262 181 C250 168 228 167 210 174'} fill="none" stroke={p.hairB} strokeWidth={female ? 5 : 7.5} strokeLinecap="round" />

        <path ref={r('dimpleL')} d="M168 276 C163 282 163 290 168 296" fill="none" stroke="#000" strokeWidth="1.6" strokeLinecap="round" opacity="0" />
        <path ref={r('dimpleR')} d="M232 276 C237 282 237 290 232 296" fill="none" stroke="#000" strokeWidth="1.6" strokeLinecap="round" opacity="0" />
        <path ref={r('opening')} d="M175 283 L225 283 Z" fill="#3b0f1a" />
        <g clipPath={`url(#${uid}mouth)`}>
          <rect ref={r('teeth')} x="175" y="282" width="50" height="2" rx="2" fill="#f8f4ee" opacity="0" />
          <ellipse ref={r('tongue')} cx="200" cy="290" rx="12" ry="1" fill="#c4546a" />
        </g>
        <path ref={r('lower')} d="M175 283 L225 283 Z" fill={p.lipLow} />
        <ellipse ref={r('gloss')} cx="200" cy="294" rx="8" ry="1.6" fill="#fff" opacity="0.2" />
        <path ref={r('upper')} d="M175 283 L225 283 Z" fill={p.lip} />

        {female
          ? <path d="M114 222 C108 140 146 84 200 82 C254 84 292 140 286 222 C280 172 266 142 240 128 C218 152 172 152 152 130 C134 146 120 178 114 222 Z" fill={`url(#${uid}hair)`} />
          : <path d="M114 196 C106 116 148 82 200 80 C252 82 294 116 286 196 C282 162 268 136 248 126 C216 120 170 122 150 138 C132 152 118 170 114 196 Z" fill={`url(#${uid}hair)`} />}
        <path d={female ? 'M150 120 C170 96 214 90 250 112' : 'M156 106 C178 90 220 88 246 104'} fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.05" />
        {female && <><circle cx="119" cy="241" r="3.6" fill={p.accent} /><circle cx="281" cy="241" r="3.6" fill={p.accent} /></>}
      </g>
    </svg>
  );
}
