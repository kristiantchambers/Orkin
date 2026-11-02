import { useEffect, useRef, useState } from 'react';
import maplibregl, { type GeoJSONSource, type Map as MLMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { SightingReport } from '../../data/types';
import { PLACES, REGION_BY_ID, STUDY_BOUNDS } from '../../data/geography';

const INITIAL_BOUNDS: [[number, number], [number, number]] = [[-123.28, 47.24], [-122.28, 48.76]];
import type { Connection } from '../../lib/reports';
import { isAreaPrecision } from '../../lib/labels';
import { useReducedMotion } from '../../hooks/media';
import { buildMapStyle, buildOfflineStyle, POP_COLORS } from './mapStyle';
import { circlePolygon, markerClass, markerLabel, markerSvg } from './markers';
import type { RegionId } from '../../data/types';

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
}

type MapMode = 'tiles' | 'offline';

const DATA_BEFORE = 'water-name';

export function MapView(props: Props) {
  const { observations, connections, selectedId, selectedGroupId, now, onSelect, focusRequest, bottomPadding, onFail } = props;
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

  // ── offline fallback: a fully local style with a cached OSM water outline ──
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== 'offline') return;
    let cancelled = false;
    import('../../data/offline/salish-water.json').then((m) => {
      if (cancelled || !mapRef.current) return;
      const water = m.default as unknown as GeoJSON.FeatureCollection;
      map.setStyle(buildOfflineStyle(water), { diff: false });
      placeMarkers.current = PLACES.map((p) => {
        const d = document.createElement('div');
        d.className = `map-place map-place--${p.kind}`;
        d.textContent = p.name;
        return new maplibregl.Marker({ element: d, anchor: 'left', offset: [-2, 0] }).setLngLat([p.lon, p.lat]).addTo(map);
      });
    });
    return () => {
      cancelled = true;
      placeMarkers.current.forEach((pm) => pm.remove());
      placeMarkers.current = [];
    };
  }, [mode]);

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
    const lines: GeoJSON.Feature[] = connections.map((c) => ({
      type: 'Feature',
      properties: { color: POP_COLORS[c.population], selected: c.groupId === selectedGroupId },
      geometry: { type: 'LineString', coordinates: c.coordinates },
    }));
    (map.getSource('areas') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: areas });
    (map.getSource('connections') as GeoJSONSource | undefined)?.setData({ type: 'FeatureCollection', features: lines });
  }, [observations, connections, selectedId, selectedGroupId, styleVersion]);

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
          <strong>Offline map.</strong> Live basemap tiles are unavailable, so Orkin is showing a simplified water outline cached from OpenStreetMap. Report positions are unchanged.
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
