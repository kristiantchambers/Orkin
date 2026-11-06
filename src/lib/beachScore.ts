/**
 * "Where to go": which beaches could see the whales, when, and where to look.
 *
 * For each projected track, sample where the group could be (slowest, middle
 * and fastest pace) every 5 minutes over the horizon, and ask each beach:
 * is that spot within viewing range, and is there open water all the way
 * (the baked first-land distance on that bearing)? Pure.
 */
import { bearingDeg, compassPoint, distanceM } from './geo.ts';
import { positionAt, HORIZON_MIN, type ProjectedTrack } from './projection.ts';
import { sunPosition } from './astro.ts';

export interface Beach {
  id: string;
  name: string;
  area: string;
  lat: number;
  lon: number;
  panorama?: boolean;
  eyeM: number;
  /** Metres to the first land along each whole-degree bearing (0 = inland). */
  firstLandM: number[];
  /** NWS forecast grid and nearest NOAA tide station (scripts/bake-conditions-meta.mjs). */
  nws?: { office: string; x: number; y: number };
  tide?: { station: string; name: string; km: number };
}

/** Naked-eye spotting (fins, blows) is realistic to about 3 km; binoculars to about 6 km. */
export const RANGE_GOOD_M = 3000;
export const RANGE_MAX_M = 6000;

export type Chance = 'in-view' | 'likely' | 'possible';

export interface BeachOutlook {
  beach: Beach;
  chance: Chance;
  track: ProjectedTrack;
  /** ms window when they could be in view. */
  start: number;
  end: number;
  nearestM: number;
  /** Bearing to look along at the closest moment. */
  lookBearing: number;
  /** Window falls (mostly) after dark. */
  dark: boolean;
  summary: string;
}

/** Is a spot visible from the beach: in range and with open water along the sightline. */
export function canSee(beach: Beach, lat: number, lon: number, rangeM = RANGE_MAX_M) {
  const d = distanceM(beach.lat, beach.lon, lat, lon);
  if (d > rangeM) return { visible: false, d, b: 0 };
  const b = bearingDeg(beach.lat, beach.lon, lat, lon);
  const i = Math.round(b) % 360;
  // allow a little slack either side: bearings are 1° apart, and the whales
  // can be a few hundred metres off the baked line
  const clear = Math.max(beach.firstLandM[i], Math.min(beach.firstLandM[(i + 359) % 360], beach.firstLandM[(i + 1) % 360]));
  return { visible: clear > 0 && d <= clear + 250, d, b };
}

const RANK: Record<Chance, number> = { 'in-view': 0, likely: 1, possible: 2 };
const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });
const roundTo5 = (ms: number) => Math.round(ms / 300_000) * 300_000;

export function scoreBeach(beach: Beach, track: ProjectedTrack, now: number): BeachOutlook | null {
  let start = Infinity, end = -Infinity, nearest = Infinity, look = 0, bestMid = false, dark = 0, n = 0;
  const step = 5;
  for (let t = 0; t <= HORIZON_MIN; t += step) {
    const fs = track.kind === 'area' ? [0] : [0, 0.5, 1];
    for (const f of fs) {
      const [lon, lat] = positionAt(track, now, t, f);
      const range = track.kind === 'area' ? Math.min(RANGE_MAX_M, RANGE_GOOD_M + track.steps[0].radiusM * 0.5) : RANGE_MAX_M;
      const s = canSee(beach, lat, lon, range);
      if (!s.visible) continue;
      const at = now + t * 60_000;
      start = Math.min(start, at);
      end = Math.max(end, at);
      if (s.d < nearest) { nearest = s.d; look = s.b; }
      if (f === 0.5 && s.d <= RANGE_GOOD_M) bestMid = true;
      n++;
      if (sunPosition(at, beach.lat, beach.lon).altitude < -6) dark++;
    }
    // milling groups drift out of view: only the first hour counts
    if (track.kind === 'area' && t >= 60) break;
  }
  if (!Number.isFinite(start)) return null;
  const age = now - Date.parse(track.report.observedAt);
  const chance: Chance =
    start <= now && age <= 45 * 60_000 && nearest <= RANGE_GOOD_M ? 'in-view'
      : bestMid && track.kind === 'heading' ? 'likely' : 'possible';
  const window = start <= now ? `now–${fmt.format(roundTo5(end + 15 * 60_000))}` : `${fmt.format(roundTo5(start))}–${fmt.format(roundTo5(end + 15 * 60_000))}`;
  const km = nearest < 1000 ? 'under 1 km' : `about ${Math.round(nearest / 500) / 2} km`;
  const summary = `${chance === 'possible' ? 'Possible' : chance === 'likely' ? 'Likely' : 'Could be in view'} ${window}, ${km} out, look ${compassPoint(look)}`;
  return { beach, chance, track, start, end: end + 15 * 60_000, nearestM: nearest, lookBearing: look, dark: n > 0 && dark / n > 0.6, summary };
}

/** Best outlook per beach across all tracks, best beaches first. */
export function rankBeaches(beaches: Beach[], tracks: ProjectedTrack[], now: number): BeachOutlook[] {
  const best = new Map<string, BeachOutlook>();
  for (const track of tracks) {
    for (const beach of beaches) {
      const o = scoreBeach(beach, track, now);
      if (!o) continue;
      const cur = best.get(beach.id);
      if (!cur || RANK[o.chance] < RANK[cur.chance] || (RANK[o.chance] === RANK[cur.chance] && o.nearestM < cur.nearestM)) best.set(beach.id, o);
    }
  }
  return [...best.values()].sort((a, b) =>
    (a.dark ? 1 : 0) - (b.dark ? 1 : 0)
    || RANK[a.chance] - RANK[b.chance]
    || a.start - b.start
    || a.nearestM - b.nearestM);
}

/**
 * Apply viewing conditions: a poor-visibility window (fog, heavy rain) drops
 * one level and sinks below beaches with clear views. Pure.
 */
export function applyConditions(ranked: BeachOutlook[], factorOf: (o: BeachOutlook) => number | null): BeachOutlook[] {
  const DOWN: Record<Chance, Chance> = { 'in-view': 'possible', likely: 'possible', possible: 'possible' };
  return ranked
    .map((o) => {
      const f = factorOf(o);
      return f !== null && f <= 0.5 ? { ...o, chance: DOWN[o.chance] } : o;
    })
    .sort((a, b) => (a.dark ? 1 : 0) - (b.dark ? 1 : 0) || RANK[a.chance] - RANK[b.chance] || (factorOf(b) ?? 1) - (factorOf(a) ?? 1) || a.start - b.start || a.nearestM - b.nearestM);
}
