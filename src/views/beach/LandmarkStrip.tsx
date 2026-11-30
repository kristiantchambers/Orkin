import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Beach } from '../../lib/beachScore';
import { landmarksFrom } from '../../lib/describe';
import { compassPoint, curvatureDropM, distanceLabel } from '../../lib/geo';
import type { Population } from '../../data/types';

export interface Skyline { id: string; step: number; skyDeg: number[]; skyKm: number[] }

export interface StripMark {
  id: string;
  kind: 'report' | 'estimate';
  bearing: number;
  /** Bearing range for estimates (slowest → fastest pace). */
  spread?: [number, number];
  distanceM: number;
  population: Population;
  label: string;
  onSelect?: () => void;
}

const H = 210;
const HORIZON = 132;
/** Vertical exaggeration of the land, like a panorama painter. Bearings stay exact. */
const EXAG = 5;

const wrap = (d: number) => ((d % 360) + 540) % 360 - 180;

/**
 * A thin, labelled skyline for one beach: the real ridgelines from the
 * elevation data, named landmarks at their true bearings, and the reports
 * and estimates as marks on the water. Drag (or use the arrow keys) to look
 * around; with the compass on, it follows the phone.
 */
export function LandmarkStrip({ beach, skyline, marks, center, onCenter, fov, heading }: {
  beach: Beach;
  skyline: Skyline | null;
  marks: StripMark[];
  center: number;
  onCenter: (b: number) => void;
  fov: number;
  /** Phone compass heading, when on. */
  heading: number | null;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; c: number } | null>(null);
  const [width, setWidth] = useState(360);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth || 360));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const W = Math.max(300, width);
  const pxPerDeg = W / fov;
  const x = (b: number) => W / 2 + wrap(b - center) * pxPerDeg;
  const yAngle = (deg: number) => HORIZON - deg * Math.min(pxPerDeg, 9) * EXAG * 0.5;
  const inView = (b: number) => Math.abs(wrap(b - center)) <= fov / 2 + 1;

  const columns = useMemo(() => {
    if (!skyline) return [];
    const out: { x: number; w: number; top: number; tone: number; inland: boolean }[] = [];
    const step = skyline.step;
    const colW = step * pxPerDeg + 1.2;
    for (let i = 0; i < skyline.skyDeg.length; i++) {
      const b = i * step;
      if (!inView(b)) continue;
      const deg = skyline.skyDeg[i];
      const km = skyline.skyKm[i];
      if (deg <= -89) continue; // open sea to the horizon
      const first = beach.firstLandM[Math.round(b) % 360];
      const inland = first === 0;
      const top = inland ? Math.min(yAngle(Math.max(deg, 4)), HORIZON - 70) : Math.min(HORIZON - 1.5, yAngle(Math.max(deg, 0.05)));
      // nearer land is darker; distant ranges fade into the sky
      // three depth bands (near / mid / far), like a painted panorama's planes
      const tone = inland ? 1 : km < 4 ? 1 : km < 15 ? 0.62 : 0.34;
      out.push({ x: x(b) - colW / 2, w: colW, top, tone, inland });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skyline, center, fov, beach, W]);

  const landmarks = useMemo(() => {
    const vis = landmarksFrom(beach, { minShoreM: 900, maxShoreM: 30_000 });
    return vis
      .filter((l) => inView(l.bearing))
      .map((l) => {
        const isPeak = l.landmark.kind === 'peak';
        const ang = isPeak ? (Math.atan2((l.landmark.elevM ?? 0) - beach.eyeM - curvatureDropM(l.distanceM), l.distanceM) * 180) / Math.PI : null;
        const i = Math.round(l.bearing / (skyline?.step ?? 0.5)) % (skyline?.skyDeg.length ?? 720);
        const sky = skyline ? skyline.skyDeg[i] : -90;
        // a peak is drawn only if it rises above the nearer skyline
        if (isPeak && (ang === null || ang < sky + 0.05)) return null;
        // a shore landmark behind nearer land (e.g. across an island) is skipped
        if (!isPeak) {
          const first = beach.firstLandM[Math.round(l.bearing) % 360];
          if (first > 0 && l.distanceM > first * 1.6 + 1500) return null;
        }
        const top = isPeak ? yAngle(ang!) : skyline ? Math.min(HORIZON - 4, yAngle(Math.max(0.05, sky))) : HORIZON - 4;
        return { ...l, isPeak, top };
      })
      .filter(Boolean)
      .sort((a, b) => a!.distanceM - b!.distanceM) as ({ isPeak: boolean; top: number } & ReturnType<typeof landmarksFrom>[number])[];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beach, skyline, center, fov, W]);

  // keep labels from overlapping: greedy by distance, nearest first
  const minGap = 72;
  const placed: { x: number; row: number }[] = [];
  const labels = landmarks.flatMap((l) => {
    const lx = x(l.bearing);
    for (let row = 0; row < 3; row++) {
      if (!placed.some((p) => p.row === row && Math.abs(p.x - lx) < minGap)) {
        placed.push({ x: lx, row });
        return [{ l, lx, row }];
      }
    }
    return [];
  });

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (heading !== null) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, c: center };
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    onCenter((drag.current.c - (dx / W) * fov + 360) % 360);
  };
  const onPointerUp = () => { drag.current = null; };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); onCenter((center - 5 + 360) % 360); }
    if (e.key === 'ArrowRight') { e.preventDefault(); onCenter((center + 5) % 360); }
  };

  const ticks: { b: number; label: string }[] = [];
  for (let b = 0; b < 360; b += 15) if (inView(b)) ticks.push({ b, label: b % 45 === 0 ? compassPoint(b, 8) : '' });

  return (
    <figure className="strip">
      <svg
        ref={ref}
        className="strip__svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Skyline from ${beach.name}, looking ${compassPoint(center)}. ${marks.length ? marks.map((m) => `${m.label} at ${compassPoint(m.bearing)}`).join('; ') : 'No reports in view.'}`}
        tabIndex={0}
        onKeyDown={onKey}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <defs>
          <linearGradient id="strip-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="strip__sky-top" />
            <stop offset="1" className="strip__sky-low" />
          </linearGradient>
          <linearGradient id="strip-sea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="strip__sea-top" />
            <stop offset="1" className="strip__sea-low" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width={W} height={HORIZON} fill="url(#strip-sky)" />
        <rect x="0" y={HORIZON} width={W} height={H - HORIZON} fill="url(#strip-sea)" />
        {columns.map((c, i) => (
          <rect key={i} x={c.x} y={c.top} width={c.w} height={(c.inland ? H : HORIZON + 1) - c.top} className={c.inland ? 'strip__inland' : 'strip__land'} style={{ opacity: c.tone }} shapeRendering="crispEdges" />
        ))}
        <line x1="0" x2={W} y1={HORIZON} y2={HORIZON} className="strip__horizon" />

        {labels.map(({ l, lx, row }) => (
          <g key={l.landmark.id} className={`strip__lm${l.isPeak ? ' strip__lm--peak' : ''}`}>
            <line x1={lx} x2={lx} y1={l.top - 2} y2={18 + row * 17 + 4} />
            {l.isPeak && <path d={`M${lx - 6} ${l.top + 5} L${lx} ${l.top - 1} L${lx + 6} ${l.top + 5}`} className="strip__peak" />}
            <text x={lx} y={14 + row * 17} textAnchor="middle">{l.landmark.short ?? l.landmark.name}</text>
          </g>
        ))}

        {marks.filter((m) => inView(m.bearing) || (m.spread && (inView(m.spread[0]) || inView(m.spread[1])))).map((m) => {
          const mx = x(m.bearing);
          // closer marks sit lower on the water
          const my = HORIZON + 10 + Math.max(0, Math.min(1, 1 - m.distanceM / 8000)) * (H - HORIZON - 30);
          return (
            <g key={m.id} className={`strip__mark strip__mark--${m.kind} strip__mark--${m.population}`} onClick={m.onSelect} style={{ cursor: m.onSelect ? 'pointer' : undefined }}>
              {m.spread && <line x1={x(m.spread[0])} x2={x(m.spread[1])} y1={my} y2={my} className="strip__spread" />}
              <line x1={mx} x2={mx} y1={HORIZON} y2={my} className="strip__stem" />
              <circle cx={mx} cy={my} r={m.kind === 'report' ? 7 : 6} />
              <text x={mx} y={m.kind === 'estimate' ? my - 12 : my + 20} textAnchor="middle">{m.kind === 'estimate' ? 'Could be here now' : distanceLabel(m.distanceM)}</text>
            </g>
          );
        })}

        {heading !== null && (
          <g className="strip__facing">
            <line x1={W / 2} x2={W / 2} y1={0} y2={H} />
          </g>
        )}
        {ticks.map((t) => (
          <g key={t.b} className="strip__tick">
            <line x1={x(t.b)} x2={x(t.b)} y1={H - 8} y2={H} />
            {t.label && <text x={x(t.b)} y={H - 11} textAnchor="middle">{t.label}</text>}
          </g>
        ))}
      </svg>
      <figcaption className="strip__cap">
        Skyline from public elevation data, drawn {EXAG}× taller than life; bearings are exact. {heading === null ? 'Drag to look around.' : 'Following your phone’s compass.'}
      </figcaption>
    </figure>
  );
}
