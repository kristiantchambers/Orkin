/** Small geodesy helpers for the shoreline view (spherical Earth, metres, degrees). */
const R = 6_371_008.8;
const RAD = Math.PI / 180;

export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number) {
  const dLat = (lat2 - lat1) * RAD;
  const dLon = (lon2 - lon1) * RAD;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Initial great-circle bearing, degrees clockwise from true north (0..360). */
export function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number) {
  const p1 = lat1 * RAD, p2 = lat2 * RAD, dl = (lon2 - lon1) * RAD;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) / RAD) + 360) % 360;
}

export function destination(lat: number, lon: number, bearing: number, distM: number): [number, number] {
  const d = distM / R, b = bearing * RAD, p1 = lat * RAD, l1 = lon * RAD;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [p2 / RAD, ((l2 / RAD + 540) % 360) - 180];
}

/** Local east/north offsets (m) of a point from an origin, on the tangent plane. */
export function toLocal(originLat: number, originLon: number, lat: number, lon: number) {
  const d = distanceM(originLat, originLon, lat, lon);
  const b = bearingDeg(originLat, originLon, lat, lon) * RAD;
  return { east: d * Math.sin(b), north: d * Math.cos(b) };
}

/** Height drop (m) of the sea surface at distance d due to Earth curvature, with standard refraction. */
export function curvatureDropM(distM: number, k = 0.13) {
  return (distM * distM) / (2 * R) * (1 - k);
}

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export function compassPoint(bearing: number, points: 8 | 16 = 16) {
  const n = points;
  const i = Math.round((((bearing % 360) + 360) % 360) / (360 / n)) % n;
  return n === 16 ? POINTS[i] : POINTS[i * 2];
}

/** "1–2 km", "600 m" — human distance band. */
export function distanceLabel(distM: number) {
  if (distM < 950) return `${Math.max(100, Math.round(distM / 100) * 100)} m`;
  const km = distM / 1000;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}
