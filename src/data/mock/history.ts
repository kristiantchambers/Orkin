/**
 * SIMULATED, illustrative monthly counts of reported sightings
 * (Nov 2025 – Oct 2026). These are not real statistics. Reporting frequency
 * reflects observer effort and coverage as much as whale presence.
 */
import type { MonthlyRecord, Population, RegionId } from '../types';

export const HISTORY_MONTHS = [
  '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04',
  '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10',
];

// Month index 0..11 maps Nov..Oct. Shapes are hand-tuned to be plausible, not measured.
const SHAPE: Partial<Record<RegionId, Record<Exclude<Population, 'unknown'>, number[]>>> = {
  'san-juans':     { 'southern-resident': [3, 1, 1, 0, 1, 3, 8, 14, 19, 21, 15, 6], biggs: [9, 7, 8, 10, 13, 16, 18, 20, 22, 21, 17, 12] },
  admiralty:       { 'southern-resident': [5, 3, 2, 1, 1, 1, 2, 2, 3, 3, 4, 7], biggs: [6, 5, 6, 8, 10, 11, 10, 9, 8, 8, 7, 7] },
  'central-sound': { 'southern-resident': [7, 5, 4, 2, 0, 0, 0, 0, 0, 1, 3, 9], biggs: [7, 5, 6, 9, 12, 12, 10, 7, 6, 6, 7, 8] },
  seattle:         { 'southern-resident': [8, 6, 4, 2, 0, 0, 0, 0, 0, 0, 2, 9], biggs: [5, 4, 5, 7, 9, 9, 8, 6, 5, 5, 6, 6] },
  vashon:          { 'southern-resident': [9, 6, 4, 1, 0, 0, 0, 0, 0, 0, 2, 8], biggs: [6, 5, 6, 8, 10, 10, 8, 6, 5, 5, 6, 7] },
  dalco:           { 'southern-resident': [6, 4, 3, 1, 0, 0, 0, 0, 0, 0, 1, 6], biggs: [5, 4, 5, 6, 8, 8, 7, 5, 4, 4, 5, 6] },
  tacoma:          { 'southern-resident': [4, 3, 2, 0, 0, 0, 0, 0, 0, 0, 1, 4], biggs: [4, 3, 4, 5, 6, 7, 6, 4, 3, 3, 4, 5] },
};

function jitter(seed: number) {
  const x = Math.sin(seed * 12.9898) * 43758.5453;
  return x - Math.floor(x); // 0..1, deterministic
}

function build(): MonthlyRecord[] {
  const out: MonthlyRecord[] = [];
  let seed = 1;
  for (const regionId of Object.keys(SHAPE) as RegionId[]) {
    HISTORY_MONTHS.forEach((month, i) => {
      let known = 0;
      for (const population of ['southern-resident', 'biggs'] as const) {
        const base = SHAPE[regionId]![population][i];
        const v = Math.max(0, Math.round(base * (0.85 + jitter(seed++) * 0.3)));
        known += v;
        out.push({ month, regionId, population, reportedSightings: v, isSimulated: true });
      }
      out.push({ month, regionId, population: 'unknown', reportedSightings: Math.round(known * (0.1 + jitter(seed++) * 0.08)), isSimulated: true });
    });
  }
  return out;
}

export const SIMULATED_HISTORY: MonthlyRecord[] = build();
