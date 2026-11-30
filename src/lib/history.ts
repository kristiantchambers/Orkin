/**
 * Monthly report counts from real reports: independent observations
 * (reposts counted once) by Pacific-time month × region × population.
 * Counts are reports, which follow who is watching as much as where the whales are.
 */
import type { MonthlyRecord, Population, RegionId, SightingReport } from '../data/types.ts';
import { primaryReports } from './reports.ts';

const monthOf = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' });

export function monthKey(ms: number) {
  return monthOf.format(ms).slice(0, 7);
}

export function aggregateMonthly(reports: SightingReport[]): MonthlyRecord[] {
  const counts = new Map<string, number>();
  for (const r of primaryReports(reports)) {
    const t = Date.parse(r.observedAt);
    if (!Number.isFinite(t)) continue;
    const k = `${monthKey(t)}|${r.regionId}|${r.population}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([k, n]) => {
      const [month, regionId, population] = k.split('|');
      return { month, regionId: regionId as RegionId, population: population as Population, reportedSightings: n, isSimulated: false };
    })
    .sort((a, b) => a.month.localeCompare(b.month) || a.regionId.localeCompare(b.regionId));
}
