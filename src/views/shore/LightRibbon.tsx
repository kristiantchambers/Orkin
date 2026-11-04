import { useMemo, useRef } from 'react';
import { IS_DEMO, useStore } from '../../state/store';
import { sunPosition } from '../../lib/astro';
import { clock, HOUR, MINUTE, formatDay, formatTimeTz, localDayKey, toMs } from '../../lib/time';
import { Icon } from '../../components/Icon';

const SPAN = clock.now() - clock.start();
const LAT = 47.31, LON = -122.53;

function skyColor(alt: number) {
  // night → blue hour → golden → day, as an sRGB hex-ish string
  const stops: [number, [number, number, number]][] = [
    [-18, [14, 20, 38]], [-6, [44, 58, 104]], [-1, [176, 120, 138]], [4, [236, 170, 104]], [14, [238, 214, 168]], [30, [214, 226, 236]],
  ];
  let c = stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (alt <= stops[i][0]) {
      const [a0, c0] = stops[i - 1], [a1, c1] = stops[i];
      const t = Math.max(0, Math.min(1, (alt - a0) / (a1 - a0)));
      c = [0, 1, 2].map((k) => Math.round(c0[k] + (c1[k] - c0[k]) * t)) as [number, number, number];
      break;
    }
    c = stops[i][1];
  }
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** Time as light: drag the sun (or moon) along a ribbon coloured by the real sky. */
export function LightRibbon({ phase, sunAlt, children }: { phase: string; sunAlt: number; children?: React.ReactNode }) {
  const { state, dispatch, visible } = useStore();
  const track = useRef<HTMLDivElement>(null);
  const cursor = state.cursor;
  const pct = ((cursor - clock.start()) / SPAN) * 100;
  const atLatest = cursor >= clock.now();

  const gradient = useMemo(() => {
    const stops: string[] = [];
    for (let t = clock.start(); t <= clock.now(); t += HOUR) {
      stops.push(`${skyColor(sunPosition(t, LAT, LON).altitude)} ${(((t - clock.start()) / SPAN) * 100).toFixed(2)}%`);
    }
    return `linear-gradient(90deg, ${stops.join(', ')})`;
  }, []);
  const days = useMemo(() => {
    const out: { t: number; label: string }[] = [];
    let last = '';
    for (let t = clock.start(); t <= clock.now(); t += HOUR) {
      const k = localDayKey(t);
      if (k !== last) { if (last) out.push({ t, label: formatDay(t) }); last = k; }
    }
    return out;
  }, []);

  const setFromX = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    dispatch({ type: 'cursor', cursor: Math.round((clock.start() + f * SPAN) / (5 * MINUTE)) * 5 * MINUTE });
  };
  const onKey = (e: React.KeyboardEvent) => {
    const step: Record<string, number> = { ArrowRight: 15 * MINUTE, ArrowLeft: -15 * MINUTE, ArrowUp: HOUR, ArrowDown: -HOUR, PageUp: 6 * HOUR, PageDown: -6 * HOUR };
    if (e.key in step) { e.preventDefault(); dispatch({ type: 'cursor', cursor: cursor + step[e.key] }); }
    if (e.key === 'Home') { e.preventDefault(); dispatch({ type: 'cursor', cursor: clock.start() }); }
    if (e.key === 'End') { e.preventDefault(); dispatch({ type: 'cursor', cursor: clock.now() }); }
  };
  const night = sunAlt < -6;

  return (
    <div className="light">
      <div className="light__row">
        <button className="light__play" onClick={() => dispatch({ type: 'play', playing: !state.playing })} aria-label={state.playing ? 'Pause' : 'Play the week'}>
          <Icon name={state.playing ? 'pause' : 'play'} size={12} />
        </button>
        <span className="light__time">
          {formatDay(cursor)} · {formatTimeTz(cursor)} <span className="light__phase">{phase}</span>
        </span>
        {IS_DEMO && <span className="light__demo">Demo time</span>}
        {!atLatest && (
          <button className="light__now" onClick={() => dispatch({ type: 'cursor', cursor: clock.now() })}>Back to now</button>
        )}
        <span className="light__end">{children}</span>
      </div>
      <div
        className="light__track"
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Time of day. Drag the light to move through the week."
        aria-valuemin={clock.start()}
        aria-valuemax={clock.now()}
        aria-valuenow={cursor}
        aria-valuetext={`${formatDay(cursor)}, ${formatTimeTz(cursor)}, ${phase}`}
        onKeyDown={onKey}
        onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); if (state.playing) dispatch({ type: 'play', playing: false }); setFromX(e.clientX); }}
        onPointerMove={(e) => { if (e.buttons) setFromX(e.clientX); }}
      >
        <span className="light__band" style={{ background: gradient }} aria-hidden="true" />
        {days.map((d) => <span key={d.t} className="light__day" style={{ left: `${((d.t - clock.start()) / SPAN) * 100}%` }} aria-hidden="true"><span>{d.label}</span></span>)}
        {visible.length >= 0 && state.reports.filter((r) => r.sourceType !== 'social-repost').map((r) => (
          <span key={r.id} className={`light__tick light__tick--${r.population}${toMs(r.observedAt) > cursor ? ' is-future' : ''}`} style={{ left: `${((toMs(r.observedAt) - clock.start()) / SPAN) * 100}%` }} aria-hidden="true" />
        ))}
        <span className={`light__orb${night ? ' is-moon' : ''}`} style={{ left: `${pct}%` }} aria-hidden="true" />
      </div>
    </div>
  );
}
