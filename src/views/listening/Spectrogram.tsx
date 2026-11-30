import { useEffect, useRef } from 'react';
import { usePageVisible, useReducedMotion } from '../../hooks/media';

/**
 * Illustrative spectrogram. Procedurally generated from a seed — it does not
 * represent any real audio. Scrolls slowly while on screen; still otherwise.
 */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const STOPS: [number, [number, number, number]][] = [
  [0, [6, 14, 26]],
  [0.35, [14, 52, 74]],
  [0.6, [34, 128, 122]],
  [0.82, [122, 214, 200]],
  [1, [230, 248, 244]],
];
export function color(v: number): [number, number, number] {
  v = Math.max(0, Math.min(1, v));
  for (let i = 1; i < STOPS.length; i++) {
    if (v <= STOPS[i][0]) {
      const [a, ca] = STOPS[i - 1];
      const [b, cb] = STOPS[i];
      const t = (v - a) / (b - a);
      return [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t];
    }
  }
  return STOPS[STOPS.length - 1][1];
}

export function Spectrogram({ seed, active, label }: { seed: number; active: boolean; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();
  const pageVisible = usePageVisible();
  const onScreen = useRef(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const H = 64;
    const W = 240;
    canvas.width = W;
    canvas.height = H;
    const rand = rng(seed);
    const img = ctx.createImageData(1, H);
    let call: { start: number; len: number; f0: number; slope: number; harmonics: number } | null = null;
    let t = 0;

    const column = () => {
      t++;
      if (!call && active && rand() < 0.018) {
        call = { start: t, len: 18 + Math.floor(rand() * 30), f0: 0.18 + rand() * 0.2, slope: (rand() - 0.4) * 0.006, harmonics: 2 + Math.floor(rand() * 2) };
      }
      const click = active && rand() < 0.03;
      for (let y = 0; y < H; y++) {
        const f = 1 - y / H; // 0 bottom .. 1 top
        let v = 0.22 * Math.exp(-f * 3.2) + rand() * 0.16 + 0.05; // ocean noise floor, stronger at low frequency
        if (click) v += 0.3 * (0.6 + rand() * 0.4);
        if (call) {
          const k = t - call.start;
          const fund = call.f0 + call.slope * k + 0.02 * Math.sin(k / 4);
          for (let h = 1; h <= call.harmonics; h++) {
            const d = Math.abs(f - fund * h);
            v += Math.max(0, 0.75 / h - d * 22);
          }
        }
        const [r, g, b] = color(v);
        img.data[y * 4] = r;
        img.data[y * 4 + 1] = g;
        img.data[y * 4 + 2] = b;
        img.data[y * 4 + 3] = 255;
      }
      if (call && t - call.start > call.len) call = null;
      ctx.drawImage(canvas, -1, 0);
      ctx.putImageData(img, W - 1, 0);
    };

    for (let i = 0; i < W; i++) column(); // fill once
    const animate = !reduced && pageVisible;
    let id = 0;
    const io = new IntersectionObserver(([e]) => (onScreen.current = e.isIntersecting));
    io.observe(canvas);
    if (animate) {
      id = window.setInterval(() => onScreen.current && column(), 90);
    }
    return () => {
      window.clearInterval(id);
      io.disconnect();
    };
  }, [seed, active, reduced, pageVisible]);

  return <canvas ref={ref} className="spectro" role="img" aria-label={label} />;
}
