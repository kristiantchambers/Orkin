/**
 * Where a group may be now and over the next couple of hours.
 *
 * This is an estimate, always labelled as one: it dead-reckons from the
 * latest report along the stated (or tracked) heading, at a typical travel
 * pace for the population, and follows the water (the path bends with the
 * channel instead of crossing land). It never assumes a heading the reports
 * don't give, and it stops when the newest report is too old to say anything.
 *
 * Pure: no React, no fetch.
 */
import type { Population, SightingReport } from '../data/types.ts';
import type { WaterMask } from './waterMask.ts';
import { bearingDeg, destination, distanceM } from './geo.ts';

const MIN = 60_000;
const HOUR = 3_600_000;

/** Typical travel pace (km/h). Assumptions shown in the UI, not measurements. */
export const PACE_KMH: Record<Population, [number, number]> = {
  'southern-resident': [5, 10],
  biggs: [3, 11],
  unknown: [4, 10],
};

/** Projections only from reports this fresh. */
export const MAX_REPORT_AGE = 3 * HOUR;
/** How far ahead (from now) we look. */
export const HORIZON_MIN = 120;
export const STEP_TIMES = [0, 30, 60, 120];

const DIR_DEG: Record<string, number> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };

export interface TrackStep {
  /** Minutes from now. */
  tPlusMin: number;
  /** Best-guess position [lon, lat]. */
  center: [number, number];
  /** Distance range along the path from the report (m). */
  alongMinM: number;
  alongMaxM: number;
  /** Rough radius of the likely area (m). */
  radiusM: number;
  /** The stretch of path between the slowest and fastest pace ([lon, lat][]). */
  segment: [number, number][];
}

export interface ProjectedTrack {
  /** groupId, or the report id for unlinked reports. */
  key: string;
  report: SightingReport;
  /** 'heading': moving along a path. 'area': milling or no heading, so only a widening area. */
  kind: 'heading' | 'area';
  /** Where the heading came from. */
  basis: 'reported' | 'track' | 'none';
  headingDeg: number | null;
  paceKmh: [number, number];
  /** Full projected path [lon, lat][] with cumulative distances (m). */
  path: [number, number][];
  pathDistM: number[];
  steps: TrackStep[];
  confidence: 'low' | 'medium';
  /** Plain-language basis, e.g. "Reported southbound 25 min ago; typical pace 3–11 km/h." */
  explanation: string;
}

function circMean(a: number, b: number, wb: number) {
  const ra = (a * Math.PI) / 180, rb = (b * Math.PI) / 180;
  const x = Math.cos(ra) * (1 - wb) + Math.cos(rb) * wb;
  const y = Math.sin(ra) * (1 - wb) + Math.sin(rb) * wb;
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
const angDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Nearest sea point within `maxM` (spiral search), or null. */
export function snapToWater(mask: WaterMask, lat: number, lon: number, maxM = 1500): [number, number] | null {
  if (mask.isWater(lat, lon)) return [lat, lon];
  for (let r = 100; r <= maxM; r += 100) {
    for (let b = 0; b < 360; b += 15) {
      const [la, lo] = destination(lat, lon, b, r);
      if (mask.isWater(la, lo)) return [la, lo];
    }
  }
  return null;
}

/**
 * Follow the water from a start point along a heading for `lengthM`.
 * At each step it keeps the heading if it can, otherwise bends the least it
 * must (up to ±80°) to stay over water with some look-ahead, drifting back
 * toward the original heading when the channel allows.
 */
export function followWater(mask: WaterMask, lat: number, lon: number, heading: number, lengthM: number, stepM = 200) {
  const path: [number, number][] = [[lon, lat]];
  const dist: number[] = [0];
  let cur = heading;
  let p: [number, number] = [lat, lon];
  let total = 0;
  const DELTAS = [0, 10, -10, 20, -20, 30, -30, 40, -40, 55, -55, 70, -70, 80, -80];
  // how far the water runs straight ahead on a bearing (to 6 km, so a bay
  // a few km deep loses to the open channel)
  const RUN = 6000;
  const freeRun = (la: number, lo: number, b: number) => {
    let run = 0;
    for (let d = stepM; d <= RUN; d += stepM * 1.5) {
      const [a, o] = destination(la, lo, b, d);
      if (!mask.isWater(a, o)) break;
      run = d;
    }
    return run;
  };
  while (total < lengthM) {
    // Prefer the smallest turn, but not into a bay: score each bearing by the
    // open water ahead, minus a cost for turning away from the heading.
    let chosen: number | null = null;
    let best = -Infinity;
    for (const d of DELTAS) {
      const b = (cur + d + 360) % 360;
      const run = freeRun(p[0], p[1], b);
      if (run < stepM) continue;
      const score = run - Math.abs(d) * 12 - angDiff(b, heading) * 6;
      if (score > best) { best = score; chosen = b; }
      if (d === 0 && run >= RUN - stepM * 1.5) break; // wide open ahead
    }
    if (chosen === null) break;
    // never turn back on ourselves: the stated heading is the travel direction
    if (angDiff(chosen, heading) > 100) break;
    p = destination(p[0], p[1], chosen, stepM);
    total += stepM;
    path.push([p[1], p[0]]);
    dist.push(total);
    cur = circMean(chosen, heading, 0.25);
  }
  return { path, dist };
}

function pointAt(path: [number, number][], dist: number[], d: number): [number, number] {
  if (d <= 0) return path[0];
  for (let i = 1; i < dist.length; i++) {
    if (dist[i] >= d) {
      const f = (d - dist[i - 1]) / (dist[i] - dist[i - 1] || 1);
      return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * f, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * f];
    }
  }
  return path[path.length - 1];
}

function sliceBetween(path: [number, number][], dist: number[], a: number, b: number): [number, number][] {
  const out: [number, number][] = [pointAt(path, dist, a)];
  for (let i = 0; i < dist.length; i++) if (dist[i] > a && dist[i] < b) out.push(path[i]);
  out.push(pointAt(path, dist, b));
  return out;
}

/** Faster / slower words in the report adjust the pace range. */
export function paceFor(r: SightingReport): [number, number] {
  const [lo, hi] = PACE_KMH[r.population];
  if (/\b(quickly|fast|speeding|porpoising|high speed)\b/i.test(r.excerpt)) return [lo * 1.3, hi * 1.3];
  if (/\b(slowly|slow|lazily|resting|logging)\b/i.test(r.excerpt)) return [Math.max(1, lo * 0.5), hi * 0.6];
  return [lo, hi];
}

const DIR_WORD: Record<string, string> = { N: 'northbound', NE: 'northeast', E: 'eastbound', SE: 'southeast', S: 'southbound', SW: 'southwest', W: 'westbound', NW: 'northwest' };

/**
 * Project one group (or one unlinked report) from its latest report.
 * `history` is the same group's earlier reports (any order), used only when
 * the latest report gives no heading.
 */
export function projectTrack(latest: SightingReport, history: SightingReport[], now: number, mask: WaterMask): ProjectedTrack | null {
  const observed = Date.parse(latest.observedAt);
  const age = now - observed;
  if (age > MAX_REPORT_AGE || age < -10 * MIN) return null;
  const key = latest.groupId ?? latest.id;
  const pace = paceFor(latest);
  const ageMin = Math.max(0, age / MIN);
  const agoText = ageMin < 2 ? 'just now' : `${Math.round(ageMin)} min ago`;

  let heading: number | null = DIR_DEG[latest.direction] ?? null;
  let basis: ProjectedTrack['basis'] = heading !== null ? 'reported' : 'none';
  let trackAgrees = false;
  const prev = history
    .filter((r) => r.id !== latest.id && Date.parse(r.observedAt) < observed && observed - Date.parse(r.observedAt) <= 3 * HOUR)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))
    .find((r) => distanceM(r.latitude, r.longitude, latest.latitude, latest.longitude) >= 800);
  if (prev) {
    const tb = bearingDeg(prev.latitude, prev.longitude, latest.latitude, latest.longitude);
    if (heading === null && latest.direction !== 'milling') { heading = tb; basis = 'track'; }
    else if (heading !== null && angDiff(tb, heading) < 60) trackAgrees = true;
  }

  const start = snapToWater(mask, latest.latitude, latest.longitude) ?? [latest.latitude, latest.longitude];
  const steps: TrackStep[] = [];

  if (heading === null) {
    // milling / no heading: a widening area, no path
    const center: [number, number] = [start[1], start[0]];
    for (const t of STEP_TIMES) {
      const h = (ageMin + t) / 60;
      steps.push({ tPlusMin: t, center, alongMinM: 0, alongMaxM: 0, radiusM: latest.precisionRadiusM + Math.min(6000, 2500 * h), segment: [center] });
    }
    const what = latest.direction === 'milling' ? 'Reported milling' : 'No direction reported';
    return {
      key, report: latest, kind: 'area', basis: 'none', headingDeg: null, paceKmh: pace, path: [center], pathDistM: [0], steps,
      confidence: 'low', explanation: `${what} ${agoText}. They could have moved in any direction since.`,
    };
  }

  const maxElapsedH = (ageMin + HORIZON_MIN) / 60;
  const { path, dist } = followWater(mask, start[0], start[1], heading, pace[1] * 1000 * maxElapsedH + 500);
  const pathEnd = dist[dist.length - 1];
  for (const t of STEP_TIMES) {
    const h = (ageMin + t) / 60;
    const a = Math.min(pathEnd, pace[0] * 1000 * h);
    const b = Math.min(pathEnd, pace[1] * 1000 * h);
    steps.push({
      tPlusMin: t,
      center: pointAt(path, dist, (a + b) / 2),
      alongMinM: a,
      alongMaxM: b,
      radiusM: Math.round(latest.precisionRadiusM * 0.8 + (b - a) / 2 + 400 * h),
      segment: sliceBetween(path, dist, a, b),
    });
  }
  const dirWord = basis === 'reported' ? `Reported ${DIR_WORD[latest.direction] ?? 'moving'}` : 'Heading taken from their last two reports';
  const confidence: ProjectedTrack['confidence'] = basis === 'reported' && ageMin <= 60 && (trackAgrees || !prev) ? 'medium' : 'low';
  return {
    key, report: latest, kind: 'heading', basis, headingDeg: heading, paceKmh: pace, path, pathDistM: dist, steps, confidence,
    explanation: `${dirWord} ${agoText}. If they keep going at a typical ${Math.round(pace[0])}–${Math.round(pace[1])} km/h, this is the stretch of water they could reach.${pathEnd < pace[1] * 1000 * maxElapsedH ? ' The channel ends ahead, so they will have to turn.' : ''}`,
  };
}

/** One projection per group / unlinked report, from the newest report of each. */
export function projectAll(primaries: SightingReport[], now: number, mask: WaterMask): ProjectedTrack[] {
  const units = new Map<string, SightingReport[]>();
  for (const r of primaries) {
    if (Date.parse(r.observedAt) > now) continue;
    const k = r.groupId ?? r.id;
    units.set(k, [...(units.get(k) ?? []), r]);
  }
  const out: ProjectedTrack[] = [];
  for (const list of units.values()) {
    list.sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
    const t = projectTrack(list[0], list.slice(1), now, mask);
    if (t) out.push(t);
  }
  // An older report of (probably) the same whales adds nothing once a newer
  // one exists nearby: keep the freshest. Reports explicitly identified as
  // different groups are always kept apart.
  const kept: ProjectedTrack[] = [];
  const compatible = (a: ProjectedTrack, b: ProjectedTrack) =>
    (a.headingDeg === null || b.headingDeg === null || angDiff(a.headingDeg, b.headingDeg) <= 60)
    && (a.report.population === b.report.population || a.report.population === 'unknown' || b.report.population === 'unknown');
  for (const t of out.sort((a, b) => Date.parse(b.report.observedAt) - Date.parse(a.report.observedAt))) {
    const superseded = kept.some((k) => {
      if (k.report.groupId && t.report.groupId) return k.report.groupId === t.report.groupId;
      const dt = Date.parse(k.report.observedAt) - Date.parse(t.report.observedAt);
      if (dt > 90 * MIN) return false;
      // where the older report's whales could be by the newer report's time
      const h = dt / HOUR;
      const reach = t.paceKmh[1] * 1000 * h + 3000;
      return compatible(k, t) && distanceM(k.report.latitude, k.report.longitude, t.report.latitude, t.report.longitude) <= reach;
    });
    if (!superseded) kept.push(t);
  }
  return kept;
}

/** Position along a track at `tPlusMin` minutes from now, for a pace fraction f (0 = slowest, 1 = fastest). */
export function positionAt(track: ProjectedTrack, now: number, tPlusMin: number, f: number): [number, number] {
  if (track.kind === 'area') return track.path[0];
  const h = (Math.max(0, (now - Date.parse(track.report.observedAt)) / MIN) + tPlusMin) / 60;
  const v = track.paceKmh[0] + (track.paceKmh[1] - track.paceKmh[0]) * f;
  return pointAt(track.path, track.pathDistM, Math.min(track.pathDistM[track.pathDistM.length - 1], v * 1000 * h));
}
