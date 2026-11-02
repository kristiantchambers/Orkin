import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Panorama, PanoManifest } from '../../shoreline/panorama/Panorama';
import { useStore } from '../../state/store';
import { hasWebGL, useIsMobile, usePageVisible, useReducedMotion } from '../../hooks/media';
import { DIRECTION_DEG, isAreaPrecision } from '../../lib/labels';
import { compassPoint, distanceLabel } from '../../lib/geo';
import { formatDuration } from '../../lib/time';
import { useVantageReports, vantageSummary, clusterLine, type VantageReport } from './useVantageReports';
import { CompassRibbon } from './CompassRibbon';
import { LightRibbon } from './LightRibbon';
import { StorySheet } from './StorySheet';
import { VantagePicker } from './VantagePicker';

const POP_TINT: Record<string, [number, number, number]> = {
  'southern-resident': [0.62, 0.95, 0.88],
  biggs: [0.9, 0.84, 1.0],
  unknown: [0.96, 0.94, 0.88],
};

let manifestPromise: Promise<PanoManifest> | null = null;
const loadManifest = () => (manifestPromise ??= fetch(`${import.meta.env.BASE_URL}shoreline/manifest.json`).then((r) => r.json()));

export function ShorelineView() {
  const { state, dispatch, visible, setView } = useStore();
  const host = useRef<HTMLDivElement>(null);
  const pinsRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<Panorama | null>(null);
  const [manifest, setManifest] = useState<PanoManifest | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(() => (hasWebGL() ? 'loading' : 'failed'));
  const [progress, setProgress] = useState({ f: 0, label: 'Walking down to the water' });
  const [heading, setHeading] = useState(8);
  const [hfov, setHfov] = useState(80);
  const [sunAlt, setSunAlt] = useState(12);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [weather, setWeather] = useState('');
  const reduced = useReducedMotion();
  const pageVisible = usePageVisible();
  const mobile = useIsMobile();
  const active = state.view === 'shore' && pageVisible && status === 'ready';

  useEffect(() => {
    loadManifest().then(setManifest).catch(() => setStatus('failed'));
  }, []);
  const vantage = manifest?.vantages[state.vantageId] ?? (manifest ? Object.values(manifest.vantages)[0] : null);

  const reports = useVantageReports(visible, vantage?.lat ?? 47.31, vantage?.lon ?? -122.53, state.cursor);
  const summary = useMemo(() => (vantage ? vantageSummary(reports, vantage.name, state.cursor) : null), [reports, vantage, state.cursor]);
  const selected = state.selectedId ? reports.find((r) => r.ids.includes(state.selectedId!)) ?? null : null;
  const selectedReport = state.selectedId ? state.reports.find((r) => r.id === state.selectedId) ?? null : null;

  // ── build the scene for this vantage ──
  useEffect(() => {
    const el = host.current;
    if (!el || !manifest || !vantage || status === 'failed') return;
    let cancelled = false;
    let ro: ResizeObserver | null = null;
    setStatus('loading');
    import('../../shoreline/panorama/Panorama')
      .then(async ({ Panorama }) => {
        const scene = new Panorama(el, {
          lowPower: Math.min(window.innerWidth, window.innerHeight) < 700 || (navigator.hardwareConcurrency ?? 8) <= 4,
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          onProgress: (f, label) => !cancelled && setProgress({ f, label }),
        });
        await scene.init(manifest, vantage.id);
        if (cancelled) return scene.dispose();
        sceneRef.current = scene;
        ro = new ResizeObserver(() => scene.resize());
        ro.observe(el);
        scene.canvas.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          setStatus('failed');
        });
        setStatus('ready');
      })
      .catch((e) => {
        console.warn('shoreline unavailable', e);
        if (!cancelled) setStatus('failed');
      });
    return () => {
      cancelled = true;
      ro?.disconnect();
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest, vantage?.id]);

  // ── time of day follows the demo clock (drag the light) ──
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || status !== 'ready') return;
    s.setTime(state.cursor);
    setSunAlt(s.sunAlt);
    setWeather(s.weather.label);
  }, [state.cursor, status]);

  // ── run only when visible; still frames for reduced motion ──
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    s.setRunning(active && !reduced);
    if (active && reduced) void s.renderStill();
  }, [active, reduced, status]);

  // ── report areas on the water ──
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || status !== 'ready') return;
    s.setAreas(
      reports
        .filter((r) => r.distance < 30_000)
        .map((r) => ({
          id: r.report.id,
          lat: r.report.latitude,
          lon: r.report.longitude,
          radius: isAreaPrecision(r.report.locationPrecision, r.report.precisionRadiusM) ? r.report.precisionRadiusM * 0.85 : Math.max(70, r.distance * 0.03),
          color: POP_TINT[r.report.population],
        })),
    );
    for (const r of reports) {
      const recency = r.ageMs < 2 * 3_600_000 ? 1 : r.ageMs < 12 * 3_600_000 ? 0.7 : 0.45;
      s.setAreaState(r.report.id, !!selected && selected.report.id === r.report.id, recency);
    }
    if (reduced) s.render();
  }, [reports, selected, status, reduced]);

  // ── binoculars: turn to the report and show an artistic impression ──
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || status !== 'ready') return;
    if (state.binocular && selected) {
      const r = selected.report;
      const heading = DIRECTION_DEG[r.direction] ?? (r.direction === 'milling' ? 300 : 0);
      s.showPod(r.latitude, r.longitude, heading, Math.max(1, Math.min(5, r.animalCount?.max ?? 3)));
      // frame the pod with the far shore and a strip of sky above it (whales in the lower third)
      const n = Math.max(1, Math.min(5, r.animalCount?.max ?? 3));
      const span = (n - 1) * 9 + 22;
      const aspect = s.aspect;
      const waterEl = (Math.atan2(-2.7 - (selected.distance * selected.distance) / (2 * 7_323_000), selected.distance) * 180) / Math.PI;
      const ridge = Math.max(waterEl + 0.3, s.landTop(selected.bearing));
      const vNeed = (ridge - waterEl) / 0.48;                 // water line at ~30% from the bottom, a band of sky above the ridge
      const podFov = (2 * Math.atan(span / 2 / selected.distance) * 180) / Math.PI / (mobile ? 1 : 0.8);
      // show the far treeline when it fits, but never let the pod shrink below about a fifth of the frame
      const hfov = Math.max(0.6, Math.min(16, Math.max(podFov, Math.min(vNeed * aspect, podFov * 1.7))));
      const vfov = hfov / aspect;
      // on wide screens the story sheet covers the right; keep the pod in the open part of the view
      const shift = !mobile ? hfov * 0.16 : 0;
      s.look(selected.bearing + shift, hfov, waterEl + vfov * 0.2);
    } else {
      s.hidePod();
      if (s.hfov < 30) s.look(s.heading, s.defaultFov(), 2.0);
    }
    if (reduced) void s.renderStill();
  }, [state.binocular, selected, status, reduced, mobile]);

  // turn gently toward a newly selected report (without zooming)
  const lastTurn = useRef<string | null>(null);
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || status !== 'ready' || !selected || state.binocular) return;
    if (lastTurn.current === selected.report.id) return;
    lastTurn.current = selected.report.id;
    const off = Math.abs(((selected.bearing - s.heading + 540) % 360) - 180);
    if (off > 22) s.look(selected.bearing, undefined, undefined);
  }, [selected, status, state.binocular]);

  // ── per-frame overlay placement (pins) without React renders ──
  const reportsRef = useRef<VantageReport[]>(reports);
  reportsRef.current = reports;
  const lastUi = useRef(0);
  const place = useCallback(() => {
    const s = sceneRef.current;
    const root = pinsRef.current;
    if (!s || !root) return;
    const list = reportsRef.current;
    const placed: { el: HTMLElement; x: number; y: number; sel: boolean }[] = [];
    for (const el of Array.from(root.children) as HTMLElement[]) {
      const r = list.find((x) => x.report.id === el.dataset.id);
      if (!r || r.distance > 30_000) { el.style.opacity = '0'; continue; }
      const p = s.project(r.report.latitude, r.report.longitude, 0.5);
      const w = root.clientWidth, h = root.clientHeight;
      const on = p.visible && p.x > 36 && p.x < w - 36 && p.y > 40 && p.y < h - 40;
      el.style.opacity = on ? '' : '0';
      el.style.pointerEvents = on ? '' : 'none';
      if (on) placed.push({ el, x: p.x, y: p.y, sel: el.classList.contains('is-selected') });
    }
    // stack labels that would overlap: nearer-in-time (DOM order) keeps the lowest row
    const rows: { x: number }[][] = [];
    for (const it of placed) {
      let row = 0;
      while (rows[row]?.some((o) => Math.abs(o.x - it.x) < 118)) row++;
      (rows[row] ??= []).push({ x: it.x });
      it.el.style.setProperty('--lift', `${row * 40}px`);
      // keep labels inside the frame near its edges (the stem stays on the report)
      const w = root.clientWidth;
      it.el.style.setProperty('--nudge', `${Math.max(64 - it.x, Math.min(0, w - 64 - it.x))}px`);
      it.el.style.transform = `translate3d(${it.x.toFixed(1)}px, ${it.y.toFixed(1)}px, 0)`;
    }
    const now = performance.now();
    if (now - lastUi.current > 90) {
      lastUi.current = now;
      setHeading(s.heading);
      setHfov(s.hfov);
    }
  }, []);
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    s.onFrame = place;
    place();
  }, [status, place]);
  useEffect(() => { place(); }, [reports, place]);

  // ── drag to look, wheel/pinch to zoom, arrows for keyboard ──
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);
  const pinch = useRef<Map<number, { x: number; y: number }>>(new Map());
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a, [role="slider"]')) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = sceneRef.current;
    if (!s || !drag.current) return;
    const prev = pinch.current.get(e.pointerId);
    if (pinch.current.size === 2 && prev) {
      const [a, b] = [...pinch.current.values()];
      const d0 = Math.hypot(a.x - b.x, a.y - b.y);
      pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [c, d] = [...pinch.current.values()];
      const d1 = Math.hypot(c.x - d.x, c.y - d.y);
      if (d0 > 0) s.zoomBy(d0 / d1);
      return;
    }
    if (e.pointerId !== drag.current.id) return;
    const k = s.hfov / Math.max(1, (e.currentTarget as HTMLElement).clientWidth);
    s.nudge(-(e.clientX - drag.current.x) * k, (e.clientY - drag.current.y) * k);
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
    pinch.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    place();
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pinch.current.delete(e.pointerId);
    if (drag.current?.id === e.pointerId) drag.current = null;
  };
  const onWheel = (e: React.WheelEvent) => {
    sceneRef.current?.zoomBy(Math.exp(e.deltaY * 0.0012));
  };
  const onKey = (e: React.KeyboardEvent) => {
    const s = sceneRef.current;
    if (!s) return;
    const map: Record<string, () => void> = {
      ArrowLeft: () => s.nudge(-5, 0),
      ArrowRight: () => s.nudge(5, 0),
      ArrowUp: () => s.nudge(0, 1.5),
      ArrowDown: () => s.nudge(0, -1.5),
      '+': () => s.zoomBy(0.8),
      '=': () => s.zoomBy(0.8),
      '-': () => s.zoomBy(1.25),
    };
    if (map[e.key]) {
      e.preventDefault();
      map[e.key]();
      place();
    }
  };

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || state.view !== 'shore') return;
      if (state.binocular) dispatch({ type: 'binocular', on: false });
      else if (state.selectedId) dispatch({ type: 'select', id: null });
    };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [state.binocular, state.selectedId, state.view, dispatch]);

  const nearReports = reports.filter((r) => r.distance < 30_000);
  const inView = (b: number) => Math.abs(((b - heading + 540) % 360) - 180) <= hfov / 2;
  const viewCluster = nearReports.filter((r) => inView(r.bearing));
  const viewCount = viewCluster.reduce((n, r) => n + r.ids.length, 0);

  const phase = sunAlt > 20 ? 'Daylight' : sunAlt > 4 ? 'Golden hour' : sunAlt > -6 ? 'Blue hour' : 'Night';

  if (status === 'failed') {
    return (
      <main id="main" className="shore shore--failed">
        <div className="shore-fail">
          <p className="eyebrow">Shoreline</p>
          <h1 className="serif">The view from the beach needs WebGL 2.</h1>
          <p>Your browser couldn’t start WebGL 2 here, so the painted view can’t be drawn. Every report is still available on the chart.</p>
          <button className="btn btn--primary" onClick={() => setView('chart')}>Open the chart</button>
        </div>
      </main>
    );
  }

  return (
    <main id="main" className={`shore${state.binocular ? ' is-binocular' : ''}${selected ? ' has-sheet' : ''}`}>
      <div
        className="shore__stage"
        ref={host}
        tabIndex={0}
        role="application"
        aria-roledescription="shoreline view"
        aria-label={`View from ${vantage?.name ?? 'the shore'}, facing ${compassPoint(heading)}. Drag or use arrow keys to look around; plus and minus to zoom. Reports are listed below.`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        onKeyDown={onKey}
      />
      <div className="shore__veil" aria-hidden="true" />

      {status === 'loading' && (
        <div className="shore-loading" role="status">
          <p className="shore-loading__label serif">{progress.label}…</p>
          <div className="shore-loading__bar"><span style={{ transform: `scaleX(${progress.f})` }} /></div>
        </div>
      )}

      <div className="shore__pins" ref={pinsRef}>
        {nearReports.map((r) => {
          const isSel = selected?.report.id === r.report.id;
          return (
            <button
              key={r.report.id}
              data-id={r.report.id}
              className={`pin pin--${r.report.population}${isSel ? ' is-selected' : ''}${r.ageMs < 2 * 3_600_000 ? ' is-recent' : ''}`}
              onClick={() => dispatch({ type: 'select', id: r.report.id })}
              aria-label={`${r.report.locationLabel}, ${distanceLabel(r.distance)} ${compassPoint(r.bearing)}, ${formatDuration(r.ageMs)} ago`}
              style={{ opacity: 0 }}
            >
              <span className="pin__stem" aria-hidden="true" />
              <span className="pin__label">
                <span className="pin__who">{r.report.podLabel?.replace(' (reported)', '') ?? (r.report.population === 'unknown' ? 'Orcas' : r.report.population === 'biggs' ? 'Bigg’s' : 'Residents')}</span>
                <span className="pin__when">{formatDuration(r.ageMs)}</span>
              </span>
            </button>
          );
        })}
      </div>

      {vantage && (
        <header className="shore__title">
          <button className="shore__place" onClick={() => setPickerOpen(true)} aria-haspopup="dialog">
            <span className="serif shore__place-name">{vantage.name}</span>
            <span className="shore__place-area">{vantage.area} · facing {compassPoint(heading)}</span>
          </button>
          {summary && !state.binocular && (
            <div className="shore__story">
              <p className="shore__headline serif">{summary.headline}</p>
              <p className="shore__note">{summary.note} <span className="shore__demo">Demo reports</span></p>
            </div>
          )}
        </header>
      )}

      {state.binocular && selectedReport && (
        <div className="binocular" aria-live="polite">
          <div className="binocular__mask" aria-hidden="true" />
          <p className="binocular__caption">
            <span className="binocular__tag">Artistic impression · not a live view</span>
            <span className="serif">{selectedReport.locationLabel}</span>
          </p>
          <button className="shore-btn binocular__close" onClick={() => dispatch({ type: 'binocular', on: false })}>Lower the binoculars</button>
        </div>
      )}

      <div className="shore__bottom">
        {!state.binocular && (
          <CompassRibbon
            heading={heading}
            hfov={hfov}
            reports={nearReports}
            selectedId={selected?.report.id ?? null}
            summary={viewCount ? clusterLine(viewCluster, viewCount) : nearReports.length ? 'Turn to find nearby reports' : 'No reports within 30 km in this window'}
            onPick={(id) => dispatch({ type: 'select', id })}
            onTurn={(deg) => sceneRef.current?.look(deg)}
            compact={mobile}
          />
        )}
        <LightRibbon phase={phase} sunAlt={sunAlt}>
          {weather && (
            <span className="light__wx" title="The weather is an illustrative sequence for the demo week, not an observation.">
              {weather} <span className="light__wx-tag">illustrative sky</span>
            </span>
          )}
        </LightRibbon>
      </div>

      {selectedReport && selected && <StorySheet report={selectedReport} vr={selected} onClose={() => dispatch({ type: 'select', id: null })} />}
      {pickerOpen && manifest && <VantagePicker manifest={manifest} onClose={() => setPickerOpen(false)} />}

      <section className="sr-only" aria-label="Reports near this shoreline">
        <ul>
          {nearReports.map((r) => (
            <li key={r.report.id}>
              <button onClick={() => dispatch({ type: 'select', id: r.report.id })}>
                {r.report.locationLabel}: {distanceLabel(r.distance)} {compassPoint(r.bearing)} of {vantage?.name}, {formatDuration(r.ageMs)} ago
              </button>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
