import { useEffect, useRef } from 'react';
import { reducedMotion } from '../services/util.js';

/** Audio visualization. `stream` = real microphone input; otherwise animates only while `active` is true. */
export default function SoundWaves({ active = false, stream = null, color = '#00D6A0' }) {
  const ref = useRef();
  useEffect(() => {
    const cv = ref.current; const ctx = cv?.getContext?.('2d'); if (!ctx) return undefined;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => { cv.width = cv.clientWidth * dpr; cv.height = cv.clientHeight * dpr; };
    resize(); window.addEventListener('resize', resize);
    let analyser, audio, data, raf, t = 0;
    if (stream) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); const src = audio.createMediaStreamSource(stream); analyser = audio.createAnalyser(); analyser.fftSize = 128; src.connect(analyser); data = new Uint8Array(analyser.frequencyBinCount); } catch { /* visual only */ } }
    const bars = 48;
    const draw = () => {
      const { width: w, height: h } = cv; ctx.clearRect(0, 0, w, h);
      if (analyser) analyser.getByteFrequencyData(data);
      t += 0.06;
      const live = !!analyser || active;
      for (let i = 0; i < bars; i++) {
        let v;
        if (analyser) v = data[Math.floor((i / bars) * data.length * 0.8)] / 255;
        else if (active) v = 0.25 + 0.75 * Math.abs(Math.sin(t + i * 0.35) * Math.cos(t * 0.7 + i * 0.12));
        else v = 0.04;
        const bh = Math.max(3 * dpr, v * h * 0.9), x = (i + 0.5) * (w / bars);
        ctx.fillStyle = live ? color : 'rgba(169,192,183,.35)'; ctx.globalAlpha = live ? 0.35 + v * 0.65 : 1;
        const bx = x - (w / bars) * 0.3, bw = (w / bars) * 0.6; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx, (h - bh) / 2, bw, bh, 4 * dpr); else ctx.rect(bx, (h - bh) / 2, bw, bh); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (live && !reducedMotion()) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); audio?.close?.(); };
  }, [active, stream, color]);
  return <canvas ref={ref} className="waves" aria-hidden="true" />;
}
