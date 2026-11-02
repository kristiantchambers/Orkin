import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Diorama, DioramaMarker, DioramaTrail } from '../../scene/Diorama';
import { REGIONS, REGION_BY_ID } from '../../data/geography';
import type { RegionId, SightingReport } from '../../data/types';
import { useStore } from '../../state/store';
import { hasWebGL, useIsMobile, usePageVisible, useReducedMotion } from '../../hooks/media';
import { buildConnections, buildSummary, countIndependent, observationKey, primaryReports, applyFilters } from '../../lib/reports';
import { isAreaPrecision, POPULATION_LABEL } from '../../lib/labels';
import { DEMO_NOW, formatAgo, toMs } from '../../lib/time';
import { Icon } from '../../components/Icon';
import { Timeline } from './Timeline';
import { StoryCard } from './StoryCard';

const LABELS: { name: string; lon: number; lat: number; kind: 'city' | 'water' | 'land'; minor?: boolean }[] = [
  { name: 'Seattle', lon: -122.335, lat: 47.606, kind: 'city' },
  { name: 'Tacoma', lon: -122.444, lat: 47.253, kind: 'city' },
  { name: 'Victoria', lon: -123.366, lat: 48.428, kind: 'city' },
  { name: 'Bellingham', lon: -122.479, lat: 48.75, kind: 'city' },
  { name: 'Port Townsend', lon: -122.76, lat: 48.117, kind: 'city', minor: true },
  { name: 'Friday Harbor', lon: -123.013, lat: 48.535, kind: 'city', minor: true },
  { name: 'Point Defiance', lon: -122.54, lat: 47.307, kind: 'land', minor: true },
  { name: 'Puget Sound', lon: -122.44, lat: 47.74, kind: 'water' },
  { name: 'Strait of Juan de Fuca', lon: -123.25, lat: 48.24, kind: 'water' },
  { name: 'Haro Strait', lon: -123.2, lat: 48.5, kind: 'water' },
  { name: 'Rosario Strait', lon: -122.75, lat: 48.47, kind: 'water', minor: true },
  { name: 'Admiralty Inlet', lon: -122.66, lat: 48.06, kind: 'water' },
  { name: 'Dalco Passage', lon: -122.5, lat: 47.327, kind: 'water', minor: true },
  { name: 'Colvos Passage', lon: -122.525, lat: 47.44, kind: 'water', minor: true },
  { name: 'East Passage', lon: -122.37, lat: 47.42, kind: 'water', minor: true },
  { name: 'Hood Canal', lon: -122.9, lat: 47.6, kind: 'water', minor: true },
  { name: 'San Juan Islands', lon: -122.98, lat: 48.6, kind: 'land' },
  { name: 'Vashon Island', lon: -122.46, lat: 47.43, kind: 'land', minor: true },
  { name: 'Olympic Mountains', lon: -123.42, lat: 47.78, kind: 'land' },
];

const PLACES: { id: RegionId | 'all'; label: string }[] = [
  { id: 'all', label: 'Whole sea' },
  ...REGIONS.map((r) => ({ id: r.id, label: r.short })),
];

export function SeaView() {
  const { state, dispatch, visible, simulateReport, remainingSimulated, resetSimulation } = useStore();
  const host = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const dio = useRef<Diorama | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(hasWebGL() ? 'loading' : 'failed');
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const reduced = useReducedMotion();
  const pageVisible = usePageVisible();
  const mobile = useIsMobile();
  const active = state.view === 'explore' && state.exploreMode === 'sea' && !state.impressionId && !state.introOpen;

  const observations = useMemo(() => {
    const ids = new Map<string, string[]>();
    for (const r of visible) ids.set(observationKey(r), [...(ids.get(observationKey(r)) ?? []), r.id]);
    return primaryReports(visible).map((report) => ({ report, ids: ids.get(observationKey(report)) ?? [report.id] }));
  }, [visible]);
  const connections = useMemo(() => buildConnections(visible), [visible]);
  const summary = useMemo(() => buildSummary(visible, state.cursor), [visible, state.cursor]);
  const selected = state.selectedId ? state.reports.find((r) => r.id === state.selectedId) ?? null : null;
  const timelineReports = useMemo(
    () => applyFilters(state.reports, { ...state.filters, window: 'all' }, DEMO_NOW, state.prefs.bookmarks),
    [state.reports, state.filters, state.prefs.bookmarks],
  );

  const placeLabels = useCallback(() => {
    const d = dio.current;
    const root = labelsRef.current;
    if (!d || !root) return;
    const dist = d.cameraDistance();
    const kids = root.children;
    const placed: [number, number, number, number][] = [];
    // major labels first, then minor; skip any that would overlap an earlier one
    const order = LABELS.map((_, i) => i).sort((a, b) => Number(!!LABELS[a].minor) - Number(!!LABELS[b].minor));
    for (const i of order) {
      const l = LABELS[i];
      const el = kids[i] as HTMLElement;
      const p = d.toScreen(l.lon, l.lat, l.kind === 'land' ? 1.2 : 0.2);
      const maxDist = l.minor ? 70 : 320;
      let show = !!p && dist < maxDist && p.x > -40 && p.y > 40 && p.x < root.clientWidth + 40 && p.y < root.clientHeight - 40;
      if (show && p) {
        const w = el.offsetWidth || 80;
        const h = el.offsetHeight || 16;
        const r: [number, number, number, number] = [p.x - w / 2 - 6, p.y - h / 2 - 3, p.x + w / 2 + 6, p.y + h / 2 + 3];
        if (placed.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1])) show = false;
        else placed.push(r);
      }
      if (!show) {
        el.style.opacity = '0';
        continue;
      }
      el.style.opacity = String(Math.min(1, (maxDist - dist) / (maxDist * 0.3)));
      el.style.transform = `translate(${p!.x}px, ${p!.y}px) translate(-50%, -50%)`;
    }
  }, []);

  // create the diorama
  useEffect(() => {
    const el = host.current;
    if (!el || status === 'failed') return;
    let cancelled = false;
    let ro: ResizeObserver | null = null;
    Promise.all([import('../../scene/Diorama'), import('../../scene/relief')])
      .then(async ([{ Diorama }, { loadRelief }]) => {
        const relief = await loadRelief();
        if (cancelled) return;
        const d = new Diorama(el, relief, {
          lowPower: Math.min(window.innerWidth, window.innerHeight) < 700,
          reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          onSelect: (id) => dispatch({ type: 'select', id }),
          onHover: (id, x, y) => setHover(id ? { id, x, y } : null),
          onCamera: () => requestAnimationFrame(placeLabels),
        });
        dio.current = d;
        ro = new ResizeObserver(() => {
          d.resize();
          placeLabels();
        });
        ro.observe(el);
        d.renderer.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          setStatus('failed');
        });
        setStatus('ready');
        placeLabels();
      })
      .catch(() => !cancelled && setStatus('failed'));
    return () => {
      cancelled = true;
      ro?.disconnect();
      dio.current?.dispose();
      dio.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // without WebGL, or if the relief fails, fall back to the map & data view
  useEffect(() => {
    if (status === 'failed' && state.exploreMode === 'sea') dispatch({ type: 'exploreMode', mode: 'map' });
  }, [status, state.exploreMode, dispatch]);

  useEffect(() => {
    const d = dio.current;
    if (!d) return;
    d.setRunning(active && pageVisible && !reduced);
    if (!(active && pageVisible && !reduced)) d.renderOnce();
  }, [active, pageVisible, reduced, status]);

  // data → scene
  useEffect(() => {
    const d = dio.current;
    if (!d) return;
    const markers: DioramaMarker[] = observations.map(({ report: r, ids }) => ({
      id: r.id,
      ids,
      lon: r.longitude,
      lat: r.latitude,
      population: r.population,
      verification: r.verificationStatus,
      ageHours: (state.cursor - toMs(r.observedAt)) / 3_600_000,
      areaKm: isAreaPrecision(r.locationPrecision, r.precisionRadiusM) ? r.precisionRadiusM / 1000 : null,
      label: r.locationLabel,
    }));
    const trails: DioramaTrail[] = connections.map((c) => ({ key: `${c.fromId}>${c.toId}`, groupId: c.groupId, population: c.population, coords: c.coordinates }));
    d.setMarkers(markers);
    d.setTrails(trails);
    d.requestRender();
  }, [observations, connections, state.cursor, status]);

  // selection → scene & camera
  const lastFlown = useRef<string | null>(null);
  useEffect(() => {
    const d = dio.current;
    if (!d) return;
    const obs = selected ? observations.find((o) => o.ids.includes(selected.id)) : null;
    d.setSelected(obs?.report.id ?? null, selected?.groupId ?? null);
    if (selected && lastFlown.current !== selected.id) {
      lastFlown.current = selected.id;
      d.flyToLonLat(selected.longitude, selected.latitude, mobile ? 34 : 24, 0.88);
    }
    if (!selected) lastFlown.current = null;
    d.requestRender();
  }, [selected, observations, status, mobile]);

  // region focus requests (place chips, saved region)
  useEffect(() => {
    const d = dio.current;
    if (!d || state.focusRequest.n === 0 && !state.focusRequest.regionId) return;
    if (state.focusRequest.regionId) d.flyToBounds(REGION_BY_ID[state.focusRequest.regionId].bounds);
    else d.overview();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.focusRequest.n, status]);

  const hoverReport: SightingReport | null = hover ? state.reports.find((r) => r.id === hover.id) ?? null : null;
  const nIndependent = countIndependent(visible);

  return (
    <div className={`sea${selected ? ' has-story' : ''}`}>
      <div className="sea__stage" ref={host} role="img" aria-label="Three-dimensional night view of the Salish Sea with glowing sighting reports. Use the story list or Map and data view for a keyboard-accessible list." />
      <div className="sea__labels" ref={labelsRef} aria-hidden="true">
        {LABELS.map((l) => (
          <span key={l.name} className={`sea-label sea-label--${l.kind}`}>{l.name}</span>
        ))}
      </div>

      {status === 'loading' && (
        <div className="sea__loading" role="status">
          <span className="sea__loading-ring" aria-hidden="true" />
          Charting the Salish Sea…
        </div>
      )}

      {hover && hoverReport && (
        <div className="sea-tip" style={{ transform: `translate(${hover.x + 14}px, ${hover.y - 14}px)` }} role="tooltip">
          <strong>{POPULATION_LABEL[hoverReport.population]}{hoverReport.podLabel ? ` · ${hoverReport.podLabel}` : ''}</strong>
          <span>{hoverReport.locationLabel}</span>
          <span className="muted">{formatAgo(toMs(hoverReport.observedAt), state.cursor)}</span>
        </div>
      )}

      <nav className="sea__places" aria-label="Fly to a place">
        {PLACES.map((p) => (
          <button
            key={p.id}
            className="sea-chip"
            onClick={() => {
              dispatch({ type: 'select', id: null });
              dispatch({ type: 'focusRegion', regionId: p.id === 'all' ? null : p.id });
            }}
          >
            {p.label}
            {p.id !== 'all' && state.prefs.savedRegion === p.id && <Icon name="star" size={11} filled />}
          </button>
        ))}
      </nav>

      <div className="sea__tools">
        <div className="sea-mode" role="radiogroup" aria-label="Explore view">
          <button role="radio" aria-checked="true" className="sea-mode__btn">Sea</button>
          <button role="radio" aria-checked="false" className="sea-mode__btn" onClick={() => dispatch({ type: 'exploreMode', mode: 'map' })}>Map &amp; data</button>
        </div>
        <div className="sea-zoom">
          <button className="sea-icon" aria-label="Zoom in" onClick={() => dio.current?.zoom(0.6)}><Icon name="plus" size={16} /></button>
          <button className="sea-icon" aria-label="Zoom out" onClick={() => dio.current?.zoom(1.6)}><span aria-hidden="true" className="sea-minus" /></button>
          <button className="sea-icon" aria-label="Show the whole sea" onClick={() => { dispatch({ type: 'select', id: null }); dio.current?.overview(); }}><Icon name="target" size={15} /></button>
        </div>
      </div>

      {!selected && state.status === 'ready' && (
        <section className="sea-story" aria-labelledby="sea-story-title">
          <p className="eyebrow" id="sea-story-title">On the water · demo time</p>
          {summary ? (
            <>
              <p className="sea-story__headline serif">{summary.headline}</p>
              {!mobile && summary.details.slice(0, 1).map((d) => <p key={d} className="sea-story__detail">{d}</p>)}
            </>
          ) : (
            <p className="sea-story__headline serif">Quiet water in this window. Try a wider time range, or press play to watch the week unfold.</p>
          )}
          <div className="sea-story__actions">
            <button className="btn btn--sm" onClick={() => dispatch({ type: 'exploreMode', mode: 'map' })}>
              <Icon name="list" size={14} /> {visible.length} reports · {nIndependent} observations
            </button>
            {mobile ? null : remainingSimulated > 0 ? (
              <button className="btn btn--ghost btn--sm" onClick={simulateReport} title="Demo action: inserts a predefined simulated report">
                <Icon name="sparkle" size={14} /> Simulate a report
              </button>
            ) : (
              <button className="btn btn--ghost btn--sm" onClick={resetSimulation}>Reset demo reports</button>
            )}
          </div>
        </section>
      )}

      {selected && <StoryCard report={selected} onClose={() => dispatch({ type: 'select', id: null })} />}

      <div className="sea__timeline">
        <Timeline reports={timelineReports} compact={mobile} variant="sea" />
      </div>

      <ul className="sr-only" aria-label="Reports shown in the sea view">
        {observations.map(({ report: r }) => (
          <li key={r.id}>
            <button onClick={() => dispatch({ type: 'select', id: r.id })}>
              {POPULATION_LABEL[r.population]}, {r.locationLabel}, {formatAgo(toMs(r.observedAt), state.cursor)}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
