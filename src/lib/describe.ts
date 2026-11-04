/**
 * Where to look, in words a person on the beach can use:
 * "just left of Blake Island, about 2 km out".
 */
import { LANDMARKS, type Landmark } from '../data/landmarks.ts';
import { bearingDeg, compassPoint, distanceM } from './geo.ts';

export interface Viewpoint { lat: number; lon: number }

export interface VisibleLandmark {
  landmark: Landmark;
  bearing: number;
  distanceM: number;
}

const angDelta = (a: number, b: number) => ((b - a + 540) % 360) - 180;

/** Landmarks worth naming from a viewpoint: near shores and islands within 25 km, peaks within 200 km. */
export function landmarksFrom(v: Viewpoint, opts: { maxShoreM?: number; minShoreM?: number } = {}): VisibleLandmark[] {
  const maxShore = opts.maxShoreM ?? 25_000;
  const minShore = opts.minShoreM ?? 700;
  return LANDMARKS.map((l) => ({ landmark: l, bearing: bearingDeg(v.lat, v.lon, l.lat, l.lon), distanceM: distanceM(v.lat, v.lon, l.lat, l.lon) }))
    .filter((x) => (x.landmark.kind === 'peak' ? x.distanceM < 200_000 : x.distanceM >= minShore && x.distanceM <= maxShore));
}

const kmText = (d: number) => (d < 950 ? `${Math.max(100, Math.round(d / 100) * 100)} m` : `about ${Math.max(1, Math.round(d / 500) / 2)} km`);

/**
 * Describe a bearing/distance from the viewpoint against the nearest
 * landmark in direction (within 25°). Shore landmarks win over peaks.
 */
export function describeBearing(v: Viewpoint, bearing: number, distM: number, visible?: VisibleLandmark[]): string {
  const marks = visible ?? landmarksFrom(v);
  const candidates = marks
    .map((m) => ({ m, delta: angDelta(m.bearing, bearing) }))
    .filter((c) => Math.abs(c.delta) <= 25)
    .sort((a, b) => (a.m.landmark.kind === 'peak' ? 1 : 0) - (b.m.landmark.kind === 'peak' ? 1 : 0) || Math.abs(a.delta) - Math.abs(b.delta));
  const out = `${kmText(distM)} out`;
  const c = candidates[0];
  if (!c) return `${compassPoint(bearing)}, ${out}`;
  const name = c.m.landmark.name;
  const d = c.delta;
  const nearer = distM < c.m.distanceM * 0.85;
  const peak = c.m.landmark.kind === 'peak';
  let rel: string;
  if (peak) rel = Math.abs(d) < 4 ? `below ${name}` : `${Math.abs(d) < 12 ? 'just ' : ''}${d < 0 ? 'left' : 'right'} of ${name} on the skyline`;
  else if (Math.abs(d) < 3) rel = nearer ? `in line with ${name}, this side of it` : `toward ${name}`;
  else if (Math.abs(d) < 10) rel = `just ${d < 0 ? 'left' : 'right'} of ${name}`;
  else rel = `${d < 0 ? 'left' : 'right'} of ${name}`;
  return `${rel}, ${out} (${compassPoint(bearing)})`;
}

/** "Turn 20° left" / "Straight ahead" for the compass pointer. */
export function turnInstruction(phoneHeading: number, target: number): { text: string; delta: number } {
  const delta = angDelta(phoneHeading, target);
  if (Math.abs(delta) < 6) return { text: 'Straight ahead', delta };
  return { text: `Turn ${Math.round(Math.abs(delta) / 5) * 5}° ${delta < 0 ? 'left' : 'right'}`, delta };
}
