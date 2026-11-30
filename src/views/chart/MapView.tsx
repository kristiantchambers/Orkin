import { useEffect, useRef, useState } from 'react';
import maplibregl, { type GeoJSONSource, type Map as MLMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { SightingReport } from '../../data/types';
import { REGION_BY_ID, STUDY_BOUNDS } from '../../data/geography';

const INITIAL_BOUNDS: [[number, number], [number, number]] = [[-123.28, 47.24], [-122.28, 48.76]];
import type { Connection } from '../../lib/reports';
import { isAreaPrecision } from '../../lib/labels';
import { useReducedMotion } from '../../hooks/media';
import { buildMapStyle, buildOfflineStyle, POP_COLORS } from './mapStyle';
import { circlePolygon, markerClass, markerLabel, markerSvg } from './markers';
import type { RegionId } from '../../data/types';
import type { ProjectedTrack } from '../../lib/projection';
import type { Chance } from '../../lib/beachScore';

export interface MapBeach { id: string; name: string; lat: number; lon: number; chance: Chance | null }

export interface Observation {
  report: SightingReport;
  /** all report ids describing this observation (reposts included) */
  ids: string[];
}

interface Props {
  observations: Observation[];
  connections: Connection[];
  selectedId: string | null;
  selectedGroupId: string | null;
  now: number;
  onSelect: (id: string) => void;
  focusRequest: { regionId: RegionId | null; n: number };
  bottomPadding: number;
  onFail: (reason: string) => void;
  /** Projected tracks ("where they could be"), drawn as fading stretches of water. */
  tracks?: ProjectedTrack[];
  /** Beaches to mark, coloured by their outlook. */
  beaches?: MapBeach[];
  onBeach?: (id: string) => void;
  /** Fit the map to these bounds whenever the key changes. */
  fit?: { key: string; bounds: [[number, number], [number, number]] } | null;
}

type MapMode = 'tiles' | 'offline';

const DATA_BEFORE = 'place-town';

const CHART_LABELS: { name: string; lon: number; lat: number; kind: 'city' | 'water' | 'sea' | 'land'; minZoom?: number }[] = [
  { name: 'Seattle', lon: -122.335, lat: 47.606, kind: 'city' },
  { name: 'Tacoma', lon: -122.444, lat: 47.253, kind: 'city' },
  { name: 'Victoria', lon: -123.366, lat: 48.428, kind: 'city' },
  { name: 'Bellingham', lon: -122.479, lat: 48.75, kind: 'city' },
  { name: 'Port Townsend', lon: -122.76, lat: 48.117, kind: 'city', minZoom: 8.6 },
  { name: 'Friday Harbor', lon: -123.013, lat: 48.535, kind: 'city', minZoom: 9 },
  { name: 'Puget Sound', lon: -122.43, lat: 47.74, kind: 'sea' },
  { name: 'Strait of Juan de Fuca', lon: -123.2, lat: 48.24, kind: 'sea' },
  { name: 'Haro Strait', lon: -123.21, lat: 48.47, kind: 'water', minZoom: 8.4 },
  { name: 'Rosario Strait', lon: -122.75, lat: 48.47, kind: 'water', minZoom: 8.8 },
  { name: 'Admiralty Inlet', lon: -122.66, lat: 48.07, kind: 'water', minZoom: 8.4 },
  { name: 'Dalco Passage', lon: -122.5, lat: 47.328, kind: 'water', minZoom: 10.5 },
  { name: 'Colvos Passage', lon: -122.528, lat: 47.44, kind: 'water', minZoom: 10 },
  { name: 'East Passage', lon: -122.368, lat: 47.415, kind: 'water', minZoom: 10 },
  { name: 'Hood Canal', lon: -122.92, lat: 47.62, kind: 'water', minZoom: 8.6 },
  { name: 'Elliott Bay', lon: -122.37, lat: 47.6, kind: 'water', minZoom: 10.5 },
  { name: 'San Juan Islands', lon: -122.98, lat: 48.62, kind: 'land' },
  { name: 'Vashon Island', lon: -122.46, lat: 47.42, kind: 'land', minZoom: 9.5 },
  { name: 'Olympic Mountains', lon: -123.42, lat: 47.78, kind: 'land' },
];

export function MapView(props: Props) {
  const { observations, connections, selectedId, selectedGroupId, now, onSelect, focusRequest, bottomPadding, onFail, tracks, beaches, onBeach, fit } = props;
  const onBeachRef = useRef(onBeach);
  onBeachRef.current = onBeach;
  const beachMarkers = useRef(new Map<string, { marker: maplibregl.Marker; el: HTMLButtonElement }>());
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const markers = useRef(new Map<string, { marker: maplibregl.Marker; el: HTMLButtonElement; key: string }>());
  const placeMarkers = useRef<maplibregl.Marker[]>([]);
  const [styleVersion, setStyleVersion] = useState(0);
  const ready = styleVersion > 0;
  const [mode, setMode] = useState<MapMode>(() => (new URLSearchParams(location.search).has('offline') ? 'offline' : 'tiles'));
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const reduced = useReducedMotion();
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // ── create map once ──
  useEffect(() => {
    if (!el.current) return;
    let map: MLMap;
    try {
      map = new maplibregl.Map({
        container: el.current,
        style: buildMapStyle(),
        bounds: INITIAL_BOUNDS,
        fitBoundsOptions: { padding: { top: 70, bottom: 30, left: 30, right: el.current.clientWidth > 700 ? 250 : 30 } },
        minZoom: 6.5,
        maxZoom: 15,
        maxBounds: [
          [STUDY_BOUNDS[0] - 1.2, STUDY_BOUNDS[1] - 0.6],
          [STUDY_BOUNDS[2] + 1.2, STUDY_BOUNDS[3] + 0.6],
        ],
        attributionControl: false,
        pitchWithRotate: false,
        dragRotate: false,
        cooperativeGestures: false,
        fadeDuration: 150,
      });
    } catch (e) {
      onFail(e instanceof Error ? e.message : 'Map could not start');
      return;
    }
    mapRef.current = map;
    if (import.meta.env.DEV) (window as unknown as { __orkinMap: MLMap }).__orkinMap = map;
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    map.addControl(new maplibregl.ScaleControl({ unit: 'imperial', maxWidth: 110 }), 'bottom-left');

    // Data layers are (re)installed on every style load, including the offline style.
    map.on('style.load', () => {
      installDataLayers(map);
      setStyleVersion((v) => v + 1);
    });

    let tileErrors = 0;
    const goOffline = () => {
      if (modeRef.current !== 'offline') setMode('offline');
    };
    map.on('error', (e) => {
      const msg = String((e as { error?: Error }).error?.message ?? '');
      const sourceId = (e as { sourceId?: string }).sourceId;
      if (import.meta.env.DEV) console.warn('[orkin map]', sourceId, msg);
      if (modeRef.current === 'offline' || sourceId === 'relief-dem') return;
      if (sourceId === 'openmaptiles' || /openfreemap|Failed to fetch|NetworkError|AJAXError|Load failed/i.test(msg)) {
        tileErrors++;
        if (tileErrors >= 2) goOffline();
      }
    });
    // If the remote style or its tiles have not arrived in time, use the local fallback.
    const tileTimer = window.setTimeout(() => {
      try {
        const src = map.getSource('openmaptiles');
        if (!map.isStyleLoaded() || !src || !src.loaded()) goOffline();
      } catch {
        goOffline();
      }
    }, 8000);
    map.on('webglcontextlost', () => onFail('the map lost its graphics context'));

    return () => {
      window.clearTimeout(tileTimer);
      markers.current.forEach((m) => m.marker.remove());
      markers.current.clear();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── offline fallback: the baked chart without remote tiles ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== 'offline') return;
    map.setStyle(buildOfflineStyle(), { diff: false });
  }, [mode]);

  // ── engraved serif labels (HTML, so they can use the editorial typeface) ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    placeMarkers.current = CHART_LABELS.map((p) => {
      const d = document.createElement('div');
      d.className = `chart-label chart-label--${p.kind}`;
      d.textContent = p.name;
      d.dataset.min = String(p.minZoom ?? 0);
      return new maplibregl.Marker({ element: d, anchor: 'center' }).setLngLat([p.lon, p.lat]).addTo(map);
    });
    const vis = () => {
      const z = map.getZoom();
      for (const m of placeMarkers.current) {
        const el = m.getElement();
        el.style.opacity = z >= Number(el.dataset.min) ? '' : '0';
      }
    };
    vis();
    map.on('zoom', vis);
    return () => {
      map.off('zoom', vis);
      placeMarkers.current.forEach((pm) => pm.remove());
      placeMarkers.current = [];
    };
  }, []);

  // ── markers ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const live = new Set<string>();
    for (const obs of observations) {
      const r = obs.report;
      const key = r.duplicateClusterId ?? r.id;
      live.add(key);
      const isSelected = !!selectedId && obs.ids.includes(selectedId);
      let entry = markers.current.get(key);
      if (!entry) {
        const wrap = document.createElement('div');
        wrap.className = 'mk-wrap';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          onSelectRef.current(btn.dataset.id!);
        });
        wrap.appendChild(btn);
        const marker = new maplibregl.Marker({ element: wrap, anchor: 'center' }).setLngLat([r.longitude, r.latitude]).addTo(map);
        entry = { marker, el: btn, key };
        markers.current.set(key, entry);
      }
      entry.el.dataset.id = r.id;
      const html = markerSvg(r) + (obs.ids.length > 1 ? `<span class="mk-dup" aria-hidden="true">${obs.ids.length}</span>` : '');
      if (entry.el.dataset.html !== html) {
        entry.el.innerHTML = html;
        entry.el.dataset.html = html;
      }
      entry.el.className = markerClass(r, now, isSelected, obs.ids.length);
      entry.el.setAttribute('aria-label', markerLabel(r, now, obs.ids.length));
      entry.el.setAttribute('aria-pressed', String(isSelected));
      entry.marker.getElement().style.zIndex = isSelected ? '10' : '';
    }
    for (const [key, entry] of markers.current) {
      if (!live.has(key)) {
        entry.marker.remove();
        markers.current.delete(key);
      }
    }
  }, [observations, selectedId, now]);

  // ── areas + connections data ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const areas: GeoJSON.Feature[] = observations
      .filter((o) => isAreaPrecision(o.report.locationPrecision, o.report.precisionRadiusM))
      .map((o) => ({
        type: 'Feature',
        properties: { color: POP_COLORS[o.report.population], selected: !!selectedId && o.ids.includes(selectedId) },
        geometry: { type: 'Polygon', coordinates: [circlePolygon(o.report.longitude, o.report.latitude, o.report.precisionRadiusM)] },
      }));
    (map.getSource('areas') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: areas });

    // journeys are drawn in ink: links that newly appear (e.g. during playback) are traced over ~1 s
    const keyOf = (c: Connection) => `${c.fromId}>${c.toId}`;
    const fresh = new Set(connections.filter((c) => !drawnRef.current.has(keyOf(c))).map(keyOf));
    drawnRef.current = new Set(connections.map(keyOf));
    const animate = fresh.size > 0 && connections.length > fresh.size && !reduced;
    const build = (f: number): GeoJSON.Feature[] =>
      connections.map((c) => ({
        type: 'Feature',
        properties: { color: POP_COLORS[c.population], selected: c.groupId === selectedGroupId },
        geometry: { type: 'LineString', coordinates: fresh.has(keyOf(c)) && animate ? partialLine(c.coordinates, f) : c.coordinates },
      }));
    const src = map.getSource('connections') as GeoJSONSource | undefined;
    cancelAnimationFrame(inkRaf.current);
    if (!animate) {
      src?.setData({ type: 'FeatureCollection', features: build(1) });
      return;
    }
    const t0 = performance.now();
    const step = () => {
      const f = Math.min(1, (performance.now() - t0) / 1100);
      src?.setData({ type: 'FeatureCollection', features: build(1 - Math.pow(1 - f, 3)) });
      if (f < 1) inkRaf.current = requestAnimationFrame(step);
    };
    step();
  }, [observations, connections, selectedId, selectedGroupId, styleVersion, reduced]);

  // ── projected tracks ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const list = tracks ?? [];
    const paths: GeoJSON.Feature[] = [];
    const segs: GeoJSON.Feature[] = [];
    const areas: GeoJSON.Feature[] = [];
    for (const t of list) {
      const color = POP_COLORS[t.report.population];
      const selected = !!selectedId && (t.report.id === selectedId || (!!t.report.groupId && t.report.groupId === selectedGroupId));
      if (t.kind === 'area') {
        const s = t.steps[1] ?? t.steps[0];
        areas.push({ type: 'Feature', properties: { color, selected }, geometry: { type: 'Polygon', coordinates: [circlePolygon(t.path[0][0], t.path[0][1], s.radiusM)] } });
        continue;
      }
      paths.push({ type: 'Feature', properties: { color, selected }, geometry: { type: 'LineString', coordinates: [[t.report.longitude, t.report.latitude], ...t.path] } });
      t.steps.forEach((s, i) => {
        if (s.segment.length < 2) return;
        segs.push({ type: 'Feature', properties: { color, selected, step: i, t: s.tPlusMin }, geometry: { type: 'LineString', coordinates: s.segment } });
      });
    }
    (map.getSource('track-path') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: paths });
    (map.getSource('track-seg') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: segs });
    (map.getSource('track-area') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: areas });
  }, [tracks, ready, styleVersion, selectedId, selectedGroupId]);

  // ── beaches ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const live = new Set<string>();
    for (const b of beaches ?? []) {
      live.add(b.id);
      let entry = beachMarkers.current.get(b.id);
      if (!entry) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.addEventListener('click', (e) => { e.stopPropagation(); onBeachRef.current?.(b.id); });
        const marker = new maplibregl.Marker({ element: btn, anchor: 'left' }).setLngLat([b.lon, b.lat]).addTo(map);
        entry = { marker, el: btn };
        beachMarkers.current.set(b.id, entry);
      }
      entry.el.className = `bmk${b.chance ? ` bmk--${b.chance}` : ''}`;
      entry.el.textContent = b.name;
      entry.el.setAttribute('aria-label', `${b.name}${b.chance ? `: ${b.chance === 'in-view' ? 'could be in view now' : b.chance}` : ''}. Open beach.`);
    }
    for (const [id, e] of beachMarkers.current) if (!live.has(id)) { e.marker.remove(); beachMarkers.current.delete(id); }
  }, [beaches]);
  useEffect(() => () => { beachMarkers.current.forEach((e) => e.marker.remove()); beachMarkers.current.clear(); }, []);

  // ── fit to the area of interest when it changes ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !fit) return;
    map.fitBounds(fit.bounds, { padding: { top: 60, bottom: 30 + bottomPadding, left: 30, right: map.getContainer().clientWidth > 700 ? 60 : 30 }, maxZoom: 11.5, duration: reduced ? 0 : 800 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit?.key, ready]);

  const drawnRef = useRef(new Set<string>());
  const inkRaf = useRef(0);

  // ── bring the selected report into view ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedId) return;
    const obs = observations.find((o) => o.ids.includes(selectedId));
    if (!obs) return;
    const ll: [number, number] = [obs.report.longitude, obs.report.latitude];
    const p = map.project(ll);
    const c = map.getContainer();
    const margin = 70;
    const inView = p.x > margin && p.x < c.clientWidth - margin && p.y > margin && p.y < c.clientHeight - margin - bottomPadding;
    if (!inView) {
      map.easeTo({ center: ll, zoom: Math.max(map.getZoom(), 9.5), padding: { top: 40, bottom: bottomPadding, left: 0, right: 0 }, duration: reduced ? 0 : 700 });
    }
    // only when the selection changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // ── explicit "center on map" requests from the detail view ──
  const obsRef = useRef(observations);
  obsRef.current = observations;
  useEffect(() => {
    const on = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      const obs = obsRef.current.find((o) => o.ids.includes(id));
      if (obs) mapRef.current?.easeTo({ center: [obs.report.longitude, obs.report.latitude], zoom: Math.max(mapRef.current.getZoom(), 11), padding: { top: 40, bottom: bottomPadding, left: 0, right: 0 }, duration: reduced ? 0 : 700 });
    };
    window.addEventListener('orkin:center', on);
    return () => window.removeEventListener('orkin:center', on);
  }, [bottomPadding, reduced]);

  // ── region focus requests ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!focusRequest.regionId) {
      if (focusRequest.n > 0) map.fitBounds(INITIAL_BOUNDS, { padding: { top: 70, bottom: 30 + bottomPadding, left: 30, right: map.getContainer().clientWidth > 700 ? 250 : 30 }, duration: reduced ? 0 : 900 });
      return;
    }
    const b = REGION_BY_ID[focusRequest.regionId].bounds;
    map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: { top: 70, bottom: 40 + bottomPadding, left: 40, right: map.getContainer().clientWidth > 700 ? 260 : 40 }, duration: reduced ? 0 : 900 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest.n, ready]);

  return (
    <div className="mapview">
      <div ref={el} className="mapview__canvas" role="region" aria-label="Map of sighting reports. Use the report list for a full keyboard alternative." />
      {mode === 'offline' && (
        <div className="map-notice" role="status">
          <strong>Offline chart.</strong> Live map tiles are unavailable, so Orkin is showing the chart baked into the app: depths, contours and coastline from public data. Report positions are unchanged.
        </div>
      )}
    </div>
  );
}

const DATA_LAYER_BEFORE = (map: MLMap) => (map.getLayer(DATA_BEFORE) ? DATA_BEFORE : undefined);

function installDataLayers(map: MLMap) {
  if (map.getSource('areas')) return;
  const before = DATA_LAYER_BEFORE(map);
  map.addSource('areas', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addSource('connections', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  for (const id of ['track-path', 'track-seg', 'track-area']) map.addSource(id, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({
    id: 'track-area-fill', type: 'fill', source: 'track-area',
    paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['get', 'selected'], 0.14, 0.08] },
  }, before);
  map.addLayer({
    id: 'track-area-line', type: 'line', source: 'track-area',
    paint: { 'line-color': ['get', 'color'], 'line-opacity': 0.5, 'line-width': 1, 'line-dasharray': [1, 2.5] },
  }, before);
  map.addLayer({
    id: 'track-path-line', type: 'line', source: 'track-path',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-opacity': 0.35, 'line-width': 1, 'line-dasharray': [0.6, 2.4] },
  }, before);
  // the stretch they could reach at each time: strongest now, fading further out
  map.addLayer({
    id: 'track-seg-line', type: 'line', source: 'track-seg',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-opacity': ['interpolate', ['linear'], ['get', 'step'], 0, 0.55, 3, 0.18],
      'line-width': ['interpolate', ['linear'], ['zoom'], 8, ['case', ['==', ['get', 'step'], 0], 7, 4], 12, ['case', ['==', ['get', 'step'], 0], 16, 9]],
      'line-blur': 2,
    },
  }, before);
  map.addLayer({
    id: 'areas-fill', type: 'fill', source: 'areas',
    paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['get', 'selected'], 0.16, 0.06] },
  }, before);
  map.addLayer({
    id: 'areas-line', type: 'line', source: 'areas',
    paint: {
      'line-color': ['get', 'color'],
      'line-opacity': ['case', ['get', 'selected'], 0.85, 0.4],
      'line-width': ['case', ['get', 'selected'], 1.5, 1],
      'line-dasharray': [2, 2],
    },
  }, before);
  map.addLayer({
    id: 'connections-line', type: 'line', source: 'connections',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-opacity': ['case', ['get', 'selected'], 0.9, 0.45],
      'line-width': ['case', ['get', 'selected'], 2, 1.3],
      'line-dasharray': [1.2, 2.2],
    },
  }, before);
}

/** The first fraction f of a polyline, by length. */
function partialLine(coords: [number, number][], f: number): [number, number][] {
  if (f >= 1 || coords.length < 2) return coords;
  const seg: number[] = [];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const d = Math.hypot(coords[i][0] - coords[i - 1][0], coords[i][1] - coords[i - 1][1]);
    seg.push(d);
    total += d;
  }
  let left = Math.max(1e-9, f * total);
  const out: [number, number][] = [coords[0]];
  for (let i = 1; i < coords.length; i++) {
    if (left >= seg[i - 1]) { out.push(coords[i]); left -= seg[i - 1]; continue; }
    const t = left / seg[i - 1];
    out.push([coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t, coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t]);
    break;
  }
  if (out.length < 2) out.push(coords[0]);
  return out;
}
