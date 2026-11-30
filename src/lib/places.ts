/** Plain-language names for a spot on the water, from the landmark list. */
import { SHORE_REFERENCES, type Landmark } from '../data/landmarks.ts';
import { bearingDeg, compassPoint, distanceM } from './geo.ts';

export function nearestReference(lat: number, lon: number, refs: Landmark[] = SHORE_REFERENCES) {
  let best: Landmark = refs[0];
  let bestD = Infinity;
  for (const l of refs) {
    const d = distanceM(lat, lon, l.lat, l.lon);
    if (d < bestD) { bestD = d; best = l; }
  }
  return { landmark: best, distanceM: bestD };
}

/** "Off Bush Point", "3 km NE of Point No Point", "Near Victoria". */
export function placeLabel(lat: number, lon: number) {
  const { landmark, distanceM: d } = nearestReference(lat, lon);
  if (d < 1500) return `Off ${landmark.name}`;
  if (d > 25_000) return `Open water, ${Math.round(d / 1000)} km ${compassPoint(bearingDeg(landmark.lat, landmark.lon, lat, lon), 8)} of ${landmark.name}`;
  const km = d < 10_000 ? (Math.round(d / 500) / 2).toString() : Math.round(d / 1000).toString();
  return `${km} km ${compassPoint(bearingDeg(landmark.lat, landmark.lon, lat, lon), 8)} of ${landmark.name}`;
}
