/**
 * Sun and Moon positions for a place and time (alt/az in degrees,
 * azimuth clockwise from true north). Low-precision analytical series
 * (after Meeus / the "SunCalc" formulation): the Sun is good to a few
 * hundredths of a degree, the Moon to roughly half a degree — ample for
 * lighting a scene. Verified against USNO values in tests/astro.test.ts.
 */
const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J1970 = 2440588;
const J2000 = 2451545;
const OBLIQUITY = RAD * 23.4397;

const toDays = (ms: number) => ms / DAY_MS - 0.5 + J1970 - J2000;
const rightAscension = (l: number, b: number) => Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l));
const declination = (l: number, b: number) => Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l));
const siderealTime = (d: number, lw: number) => RAD * (280.16 + 360.9856235 * d) - lw;

function altAz(H: number, phi: number, dec: number) {
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  // azimuth measured from south, westward; convert to compass bearing from north
  const azS = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  return { altitude: alt / RAD, azimuth: ((azS / RAD + 180) % 360 + 360) % 360 };
}

/** Low-precision solar coordinates, used for the Moon's phase. */
function sunCoords(d: number) {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  return { dec: declination(L, 0), ra: rightAscension(L, 0) };
}

export interface SkyPosition {
  altitude: number;
  azimuth: number;
}

/** NOAA solar position algorithm (after Meeus), accurate to ~0.01°. */
export function sunPosition(ms: number, lat: number, lon: number): SkyPosition {
  const jd = ms / DAY_MS + 2440587.5;
  const T = (jd - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(RAD * M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(RAD * 2 * M) * (0.019993 - 0.000101 * T) + Math.sin(RAD * 3 * M) * 0.000289;
  const trueLong = L0 + C;
  const omega = 125.04 - 1934.136 * T;
  const lambda = trueLong - 0.00569 - 0.00478 * Math.sin(RAD * omega);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(RAD * omega);
  const dec = Math.asin(Math.sin(RAD * eps) * Math.sin(RAD * lambda));
  const y = Math.tan((RAD * eps) / 2) ** 2;
  const eqTime = 4 / RAD * (y * Math.sin(2 * RAD * L0) - 2 * e * Math.sin(RAD * M) + 4 * e * y * Math.sin(RAD * M) * Math.cos(2 * RAD * L0) - 0.5 * y * y * Math.sin(4 * RAD * L0) - 1.25 * e * e * Math.sin(2 * RAD * M));
  const date = new Date(ms);
  const minutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const trueSolarTime = ((minutes + eqTime + 4 * lon) % 1440 + 1440) % 1440;
  const hourAngle = trueSolarTime / 4 - 180;
  return altAz(RAD * hourAngle, RAD * lat, dec);
}

function moonCoords(d: number) {
  const L = RAD * (218.316 + 13.176396 * d);
  const M = RAD * (134.963 + 13.064993 * d);
  const F = RAD * (93.272 + 13.22935 * d);
  const l = L + RAD * 6.289 * Math.sin(M);
  const b = RAD * 5.128 * Math.sin(F);
  const dist = 385001 - 20905 * Math.cos(M);
  return { ra: rightAscension(l, b), dec: declination(l, b), dist };
}

export function moonPosition(ms: number, lat: number, lon: number): SkyPosition & { distanceKm: number } {
  const lw = RAD * -lon;
  const phi = RAD * lat;
  const d = toDays(ms);
  const c = moonCoords(d);
  const p = altAz(siderealTime(d, lw) - c.ra, phi, c.dec);
  return { ...p, distanceKm: c.dist };
}

/** Fraction of the Moon's disc lit (0..1) and phase angle. */
export function moonIllumination(ms: number) {
  const d = toDays(ms);
  const s = sunCoords(d);
  const m = moonCoords(d);
  const sdist = 149598000;
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  return { fraction: (1 + Math.cos(inc)) / 2 };
}

/** First time after `from` (within `windowMs`) that the body crosses `altitude` going in `dir`. */
export function findCrossing(fn: (ms: number) => number, from: number, windowMs: number, altitude: number, dir: 'rise' | 'set') {
  const step = 60_000;
  let prev = fn(from) - altitude;
  for (let t = from + step; t <= from + windowMs; t += step) {
    const v = fn(t) - altitude;
    if ((dir === 'rise' && prev < 0 && v >= 0) || (dir === 'set' && prev > 0 && v <= 0)) return t;
    prev = v;
  }
  return null;
}
