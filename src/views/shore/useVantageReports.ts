import { useMemo } from 'react';
import type { SightingReport } from '../../data/types';
import { bearingDeg, compassPoint, distanceLabel, distanceM } from '../../lib/geo';
import { observationKey, primaryReports } from '../../lib/reports';
import { POPULATION_LABEL, regionName, numberWord } from '../../lib/labels';
import { formatAgo, formatDuration, toMs, HOUR } from '../../lib/time';

export interface VantageReport {
  report: SightingReport;
  ids: string[];
  bearing: number;
  distance: number;
  ageMs: number;
}

/** Visible reports (one per observation) with bearing and distance from the vantage. */
export function useVantageReports(visible: SightingReport[], vlat: number, vlon: number, cursor: number) {
  return useMemo(() => {
    const ids = new Map<string, string[]>();
    for (const r of visible) ids.set(observationKey(r), [...(ids.get(observationKey(r)) ?? []), r.id]);
    return primaryReports(visible)
      .map((report) => ({
        report,
        ids: ids.get(observationKey(report)) ?? [report.id],
        bearing: bearingDeg(vlat, vlon, report.latitude, report.longitude),
        distance: distanceM(vlat, vlon, report.latitude, report.longitude),
        ageMs: cursor - toMs(report.observedAt),
      }))
      .sort((a, b) => a.ageMs - b.ageMs);
  }, [visible, vlat, vlon, cursor]);
}

/** Bearing/distance cluster label, e.g. "3 reports · N · 1–2 km · 20 min ago". */
export function clusterLine(list: VantageReport[], reportsCount: number) {
  if (!list.length) return '';
  const pts = new Set(list.map((r) => compassPoint(r.bearing)));
  const dmin = Math.min(...list.map((r) => r.distance));
  const dmax = Math.max(...list.map((r) => r.distance));
  const dist = dmax - dmin < 400 ? distanceLabel(dmin) : `${distanceLabel(dmin).replace(/ (k?m)$/, '')}–${distanceLabel(dmax)}`;
  const newest = Math.min(...list.map((r) => r.ageMs));
  return `${reportsCount} report${reportsCount === 1 ? '' : 's'} · ${[...pts].slice(0, 2).join('/')} · ${dist} · ${formatDuration(newest)} ago`;
}

/** The nearest meaningful story for someone standing at the vantage. */
export function vantageSummary(list: VantageReport[], vantageName: string, cursor: number) {
  const near = list.filter((r) => r.distance < 20_000);
  if (near.length) {
    const recent = near.filter((r) => r.ageMs <= 2 * HOUR);
    const basis = recent.length ? recent : near;
    const r0 = basis[0].report;
    const sameGroup = r0.groupId ? basis.filter((b) => b.report.groupId === r0.groupId) : [basis[0]];
    const n = sameGroup.length;
    const pod = sameGroup.find((b) => b.report.podLabel && !b.report.podLabel.includes('reported'))?.report.podLabel;
    const who = r0.population === 'unknown' ? 'orcas of unidentified population' : `${r0.groupId ? 'a' : ''} ${POPULATION_LABEL[r0.population]} ${r0.groupId ? 'group' : 'killer whales'}`.trim();
    const mean = sameGroup.reduce((s, b) => s + b.distance, 0) / n;
    const dir = compassPoint(sameGroup[0].bearing, 16);
    const subject = n === 1 ? 'One report places' : `${numberWord(n)} independent reports place`;
    const when = recent.length ? 'in the past two hours' : formatAgo(toMs(r0.observedAt), cursor);
    return {
      headline: `${subject} ${who}${pod ? ` (${pod})` : ''} in ${regionName(r0.regionId)}, about ${distanceLabel(mean)} ${dirWord(dir)} of you, ${when}.`,
      note: 'Reports describe where whales were, not where they are now.',
    };
  }
  if (list.length) {
    const r = list[0];
    return {
      headline: `Quiet water off ${vantageName} in this window. The latest report is ${POPULATION_LABEL[r.report.population].toLowerCase()} whales near ${r.report.locationLabel.replace(/^(Off|Near) /, '')}, ${distanceLabel(r.distance)} ${dirWord(compassPoint(r.bearing))}, ${formatAgo(toMs(r.report.observedAt), cursor)}.`,
      note: 'Drag the light back through the week to see earlier reports.',
    };
  }
  return { headline: `No reports in this window. The sea off ${vantageName} is quiet.`, note: 'Drag the light back through the week to see earlier reports.' };
}

const WORDS: Record<string, string> = {
  N: 'north', NNE: 'north-northeast', NE: 'northeast', ENE: 'east-northeast', E: 'east', ESE: 'east-southeast', SE: 'southeast', SSE: 'south-southeast',
  S: 'south', SSW: 'south-southwest', SW: 'southwest', WSW: 'west-southwest', W: 'west', WNW: 'west-northwest', NW: 'northwest', NNW: 'north-northwest',
};
export const dirWord = (p: string) => WORDS[p] ?? p;
