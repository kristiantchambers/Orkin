import type { Direction, LocationPrecision, Population, RegionId, SourceType, VerificationStatus } from '../data/types.ts';
import { REGION_BY_ID } from '../data/geography.ts';

export const POPULATION_LABEL: Record<Population, string> = {
  'southern-resident': 'Southern Resident',
  biggs: 'Bigg’s',
  unknown: 'Unknown',
};
export const POPULATION_LONG: Record<Population, string> = {
  'southern-resident': 'Southern Resident killer whales',
  biggs: 'Bigg’s killer whales',
  unknown: 'Population not identified',
};
/** Single-letter glyph shown inside markers so population never relies on color alone. */
export const POPULATION_GLYPH: Record<Population, string> = { 'southern-resident': 'S', biggs: 'B', unknown: '?' };

export const VERIFICATION_LABEL: Record<VerificationStatus, string> = {
  confirmed: 'Confirmed',
  corroborated: 'Corroborated',
  unverified: 'Single report',
  'machine-flagged': 'Machine flagged',
};
export const VERIFICATION_HELP: Record<VerificationStatus, string> = {
  confirmed: 'Identification confirmed by a trained naturalist, researcher or acoustic analyst.',
  corroborated: 'Consistent with other independent reports of the same group.',
  unverified: 'One observer’s report that has not been reviewed or matched.',
  'machine-flagged': 'Automated acoustic detection awaiting human review.',
};

export const SOURCE_TYPE_LABEL: Record<SourceType, string> = {
  naturalist: 'Naturalist network',
  research: 'Research team',
  community: 'Shore or boat observer',
  ferry: 'Ferry observer',
  hydrophone: 'Hydrophone',
  'social-repost': 'Repost or digest',
};

export const PRECISION_LABEL: Record<LocationPrecision, string> = {
  precise: 'Precise',
  approximate: 'Approximate',
  'general-area': 'General area only',
  'acoustic-range': 'Acoustic listening range',
};

const DIR_WORD: Record<Direction, string> = {
  N: 'Northbound', NE: 'Northeast', E: 'Eastbound', SE: 'Southeast', S: 'Southbound', SW: 'Southwest',
  W: 'Westbound', NW: 'Northwest', milling: 'Milling in one area', unknown: 'Not reported',
};
export const DIRECTION_DEG: Partial<Record<Direction, number>> = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
export function directionLabel(d: Direction) { return DIR_WORD[d]; }

export function regionName(id: RegionId) { return REGION_BY_ID[id].name; }

export function countLabel(c: { min: number; max: number } | null) {
  if (!c) return 'Not reported';
  return c.min === c.max ? `${c.min}` : `${c.min}–${c.max}`;
}

export function precisionText(p: LocationPrecision, radiusM: number) {
  const km = radiusM >= 1000 ? `${(radiusM / 1000).toFixed(radiusM % 1000 ? 1 : 0)} km` : `${radiusM} m`;
  return `${PRECISION_LABEL[p]} · within about ${km}`;
}

/** Whether the location should be drawn as an area rather than a point. */
export function isAreaPrecision(p: LocationPrecision, radiusM: number) {
  return p !== 'precise' && radiusM >= 1000;
}

export const AGE_BUCKETS = [
  { id: 'fresh', label: 'Under 2 hours', maxH: 2 },
  { id: 'today', label: '2–12 hours', maxH: 12 },
  { id: 'recent', label: '12–48 hours', maxH: 48 },
  { id: 'older', label: 'Older', maxH: Infinity },
] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number]['id'];
export function ageBucket(observedMs: number, now: number): AgeBucket {
  const h = (now - observedMs) / 3_600_000;
  return AGE_BUCKETS.find((b) => h < b.maxH)!.id;
}

export function numberWord(n: number) {
  const w = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
  return n < w.length ? w[n] : String(n);
}
