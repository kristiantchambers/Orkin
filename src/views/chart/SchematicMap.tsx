import { useEffect, useMemo, useState } from 'react';
import { PLACES, REGIONS, STUDY_BOUNDS } from '../../data/geography';
import type { RegionId } from '../../data/types';
import type { Connection } from '../../lib/reports';
import { POPULATION_GLYPH, isAreaPrecision } from '../../lib/labels';
import { POP_COLORS } from './mapStyle';
import { markerLabel } from './markers';
import type { Observation } from './MapView';

/**
 * Non-WebGL fallback: an SVG plot of the same reports over a simplified water
 * outline cached from OpenStreetMap. No invented coastline is drawn: if the
 * outline fails to load, only a coordinate grid is shown.
 */
type BBox = [number, number, number, number];
const K = 1000;
const MID_LAT = 48;
const COS = Math.cos((MID_LAT * Math.PI) / 180);
const px = (lon: number) => (lon - STUDY_BOUNDS[0]) * COS * K;
const py = (lat: number) => (STUDY_BOUNDS[3] - lat) * K;

export function SchematicMap({ observations, connections, selectedId, now, onSelect, reason }: {
  observations: Observation[];
  connections: Connection[];
  selectedId: string | null;
  now: number;
  onSelect: (id: string) => void;
  reason: string;
}) {
  const [waterPath, setWaterPath] = useState<string | null>(null);
  const [outlineFailed, setOutlineFailed] = useState(false);
  const [region, setRegion] = useState<RegionId | 'all'>('all');

  useEffect(() => {
    import('../../data/offline/salish-water.json')
      .then((m) => {
        const fc = m.default as unknown as GeoJSON.FeatureCollection;
        const parts: string[] = [];
        for (const f of fc.features) {
          const g = f.geometry as GeoJSON.Polygon;
          for (const ring of g.coordinates) {
            parts.push('M' + ring.map(([x, y]) => `${px(x).toFixed(1)},${py(y).toFixed(1)}`).join('L') + 'Z');
          }
        }
        setWaterPath(parts.join(''));
      })
      .catch(() => setOutlineFailed(true));
  }, []);

  const box: BBox = region === 'all' ? STUDY_BOUNDS : REGIONS.find((r) => r.id === region)!.bounds;
  const vb = `${px(box[0])} ${py(box[3])} ${px(box[2]) - px(box[0])} ${py(box[1]) - py(box[3])}`;
  const scale = (px(box[2]) - px(box[0])) / 800; // marker size relative to view

  const grid = useMemo(() => {
    const lines: { d: string; label: string; x: number; y: number }[] = [];
    for (let lat = 47.25; lat <= 48.75; lat += 0.25) lines.push({ d: `M${px(STUDY_BOUNDS[0])},${py(lat)}H${px(STUDY_BOUNDS[2])}`, label: `${lat.toFixed(2)}°N`, x: px(STUDY_BOUNDS[0]) + 4, y: py(lat) - 4 });
    for (let lon = -123.25; lon <= -122.25; lon += 0.25) lines.push({ d: `M${px(lon)},${py(STUDY_BOUNDS[3])}V${py(STUDY_BOUNDS[1])}`, label: `${Math.abs(lon).toFixed(2)}°W`, x: px(lon) + 4, y: py(STUDY_BOUNDS[1]) - 6 });
    return lines;
  }, []);

  return (
    <div className="schematic">
      <div className="map-notice map-notice--top" role="status">
        <strong>Simplified map.</strong> The interactive map couldn’t start ({reason}). Showing report positions over a simplified OpenStreetMap water outline{outlineFailed ? ' — outline unavailable, coordinate grid only' : ''}.
      </div>
      <div className="schematic__regions" role="group" aria-label="Zoom to region">
        <button className="chip" aria-pressed={region === 'all'} onClick={() => setRegion('all')}>Whole area</button>
        {REGIONS.map((r) => (
          <button key={r.id} className="chip" aria-pressed={region === r.id} onClick={() => setRegion(r.id)}>{r.short}</button>
        ))}
      </div>
      <svg className="schematic__svg" viewBox={vb} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Simplified plot of sighting report positions">
        <rect x={px(STUDY_BOUNDS[0]) - 500} y={py(STUDY_BOUNDS[3]) - 500} width="5000" height="5000" fill="#070e1a" />
        {waterPath && <path d={waterPath} fill="#113452" />}
        {grid.map((g, i) => (
          <g key={i}>
            <path d={g.d} stroke="rgba(170,205,230,0.08)" strokeWidth={scale} fill="none" />
            <text x={g.x} y={g.y} fontSize={9 * scale} fill="#6f8296">{g.label}</text>
          </g>
        ))}
        {connections.map((c, i) => (
          <polyline key={i} points={c.coordinates.map(([x, y]) => `${px(x)},${py(y)}`).join(' ')} fill="none" stroke={POP_COLORS[c.population]} strokeOpacity={0.55} strokeWidth={1.4 * scale} strokeDasharray={`${2 * scale} ${3 * scale}`} />
        ))}
        {PLACES.map((p) => (
          <g key={p.name}>
            <circle cx={px(p.lon)} cy={py(p.lat)} r={1.6 * scale} fill="#8fa2b5" />
            <text x={px(p.lon) + 4 * scale} y={py(p.lat) + 3 * scale} fontSize={10 * scale} fill="#aebccb">{p.name}</text>
          </g>
        ))}
        {observations.map((o) => {
          const r = o.report;
          const sel = !!selectedId && o.ids.includes(selectedId);
          const area = isAreaPrecision(r.locationPrecision, r.precisionRadiusM);
          const color = POP_COLORS[r.population];
          const rr = (r.precisionRadiusM / 111_320) * K;
          const filled = r.verificationStatus === 'confirmed' || r.verificationStatus === 'corroborated';
          return (
            <g
              key={o.ids[0]}
              role="button"
              tabIndex={0}
              aria-pressed={sel}
              aria-label={markerLabel(r, now, o.ids.length)}
              className="schematic__mk"
              onClick={() => onSelect(r.id)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect(r.id))}
            >
              {area && <circle cx={px(r.longitude)} cy={py(r.latitude)} r={rr} fill={color} fillOpacity={sel ? 0.16 : 0.07} stroke={color} strokeOpacity={0.5} strokeWidth={scale} strokeDasharray={`${2 * scale} ${2 * scale}`} />}
              {sel && <circle cx={px(r.longitude)} cy={py(r.latitude)} r={11 * scale} fill="none" stroke="#7ff3df" strokeWidth={1.6 * scale} />}
              <circle cx={px(r.longitude)} cy={py(r.latitude)} r={6.5 * scale} fill={filled ? color : '#0a1526'} stroke={color} strokeWidth={1.5 * scale} strokeDasharray={r.verificationStatus === 'machine-flagged' ? `${1.5 * scale} ${1.5 * scale}` : undefined} />
              <text x={px(r.longitude)} y={py(r.latitude) + 3 * scale} textAnchor="middle" fontSize={8 * scale} fontWeight={700} fill={filled ? '#04101a' : color}>{POPULATION_GLYPH[r.population]}</text>
            </g>
          );
        })}
      </svg>
      <p className="schematic__credit note">Water outline simplified from © OpenStreetMap contributors. Not for navigation.</p>
    </div>
  );
}
