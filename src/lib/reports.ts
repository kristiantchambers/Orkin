/**
 * Pure report logic: filtering, deduplication, inferred connections and the
 * plain-language summary. No React here so it stays easy to test.
 */
import type { Population, RegionId, SightingReport, SourceType, VerificationStatus } from '../data/types.ts';
import { HOUR, toMs, formatAgo } from './time.ts';
import { POPULATION_LABEL, directionLabel, numberWord, regionName } from './labels.ts';
import { routeBetween } from './routing.ts';

export type TimeWindow = '2h' | '12h' | '24h' | '3d' | 'all';
export const TIME_WINDOWS: { id: TimeWindow; label: string; ms: number }[] = [
  { id: '2h', label: 'Past 2 hours', ms: 2 * HOUR },
  { id: '12h', label: 'Past 12 hours', ms: 12 * HOUR },
  { id: '24h', label: 'Past 24 hours', ms: 24 * HOUR },
  { id: '3d', label: 'Past 3 days', ms: 72 * HOUR },
  { id: 'all', label: 'All demo days', ms: Infinity },
];

export interface Filters {
  window: TimeWindow;
  regions: RegionId[];
  populations: Population[];
  verification: VerificationStatus[];
  sourceTypes: SourceType[];
  bookmarkedOnly: boolean;
}

export const DEFAULT_FILTERS: Filters = {
  window: '24h',
  regions: [],
  populations: [],
  verification: [],
  sourceTypes: [],
  bookmarkedOnly: false,
};

export function activeFilterCount(f: Filters) {
  return (
    (f.window !== DEFAULT_FILTERS.window ? 1 : 0) +
    (f.regions.length ? 1 : 0) +
    (f.populations.length ? 1 : 0) +
    (f.verification.length ? 1 : 0) +
    (f.sourceTypes.length ? 1 : 0) +
    (f.bookmarkedOnly ? 1 : 0)
  );
}

/** Reports observed up to the cursor, within the time window. */
export function inTimeWindow(r: SightingReport, cursor: number, window: TimeWindow) {
  const t = toMs(r.observedAt);
  const w = TIME_WINDOWS.find((x) => x.id === window)!.ms;
  return t <= cursor && cursor - t <= w;
}

export function applyFilters(reports: SightingReport[], f: Filters, cursor: number, bookmarks: string[]) {
  return reports
    .filter((r) => inTimeWindow(r, cursor, f.window))
    .filter((r) => !f.regions.length || f.regions.includes(r.regionId))
    .filter((r) => !f.populations.length || f.populations.includes(r.population))
    .filter((r) => !f.verification.length || f.verification.includes(r.verificationStatus))
    .filter((r) => !f.sourceTypes.length || f.sourceTypes.includes(r.sourceType))
    .filter((r) => !f.bookmarkedOnly || bookmarks.includes(r.id))
    .sort((a, b) => toMs(b.observedAt) - toMs(a.observedAt));
}

/** Key identifying the underlying observation; reposts share their original's key. */
export const observationKey = (r: SightingReport) => r.duplicateClusterId ?? r.id;

export function countIndependent(reports: SightingReport[]) {
  return new Set(reports.map(observationKey)).size;
}

/** One representative per observation: the earliest non-repost report. */
export function primaryReports(reports: SightingReport[]) {
  const byKey = new Map<string, SightingReport>();
  for (const r of reports) {
    const k = observationKey(r);
    const cur = byKey.get(k);
    const better =
      !cur ||
      (cur.sourceType === 'social-repost' && r.sourceType !== 'social-repost') ||
      (cur.sourceType === r.sourceType && toMs(r.reportedAt) < toMs(cur.reportedAt));
    if (better) byKey.set(k, r);
  }
  return [...byKey.values()];
}

export function isRepost(r: SightingReport, all: SightingReport[]) {
  if (!r.duplicateClusterId) return false;
  const primary = primaryReports(all.filter((x) => x.duplicateClusterId === r.duplicateClusterId))[0];
  return primary?.id !== r.id;
}

/** Hours between observation and posting, when it is notably late. */
export function postingDelayH(r: SightingReport) {
  return (toMs(r.reportedAt) - toMs(r.observedAt)) / HOUR;
}

export interface Connection {
  groupId: string;
  population: Population;
  fromId: string;
  toId: string;
  coordinates: [number, number][];
}

/**
 * Inferred connections: only between consecutive independent observations
 * that the data explicitly associates with the same simulated group.
 */
export function buildConnections(visible: SightingReport[]): Connection[] {
  const groups = new Map<string, SightingReport[]>();
  for (const r of primaryReports(visible)) {
    if (!r.groupId) continue;
    const list = groups.get(r.groupId) ?? [];
    list.push(r);
    groups.set(r.groupId, list);
  }
  const out: Connection[] = [];
  for (const [groupId, list] of groups) {
    list.sort((a, b) => toMs(a.observedAt) - toMs(b.observedAt));
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1];
      const b = list[i];
      if (toMs(b.observedAt) - toMs(a.observedAt) > 30 * HOUR) continue;
      out.push({
        groupId,
        population: b.population,
        fromId: a.id,
        toId: b.id,
        coordinates: routeBetween([a.longitude, a.latitude], [b.longitude, b.latitude]),
      });
    }
  }
  return out;
}

export interface Summary {
  headline: string;
  details: string[];
  interpretation: string | null;
}

const popPhrase = (p: Population) => (p === 'unknown' ? 'an orca group of unidentified population' : `a ${POPULATION_LABEL[p]} group`);

function mode<T>(xs: T[]): T {
  const counts = new Map<T, number>();
  xs.forEach((x) => counts.set(x, (counts.get(x) ?? 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/** Calm, generated summary of the active (filtered) dataset. */
export function buildSummary(visible: SightingReport[], cursor: number): Summary | null {
  if (!visible.length) return null;
  const primaries = primaryReports(visible);
  const units = new Map<string, SightingReport[]>();
  for (const r of primaries) {
    const k = r.groupId ?? `single:${r.id}`;
    units.set(k, [...(units.get(k) ?? []), r]);
  }
  const recentOf = (list: SightingReport[]) => list.filter((r) => cursor - toMs(r.observedAt) <= 2 * HOUR);
  const latestOf = (list: SightingReport[]) => Math.max(...list.map((r) => toMs(r.observedAt)));
  const ranked = [...units.entries()].sort((a, b) => {
    const d = recentOf(b[1]).length - recentOf(a[1]).length;
    return d !== 0 ? d : latestOf(b[1]) - latestOf(a[1]);
  });

  const [focusKey, focusList] = ranked[0];
  const recent = recentOf(focusList);
  const basis = recent.length ? recent : focusList;
  const sample = basis.sort((a, b) => toMs(b.observedAt) - toMs(a.observedAt))[0];
  const n = basis.length;
  const region = regionName(mode(basis.map((r) => r.regionId)));
  const pod = basis.find((r) => r.podLabel && !r.podLabel.includes('reported'))?.podLabel;
  const isGroup = !focusKey.startsWith('single:');
  const what = isGroup
    ? `${popPhrase(sample.population)}${pod ? ` (${pod})` : ''}`
    : sample.population === 'unknown'
      ? 'orcas of unidentified population'
      : `${POPULATION_LABEL[sample.population]} killer whales`;
  const subject = n === 1 ? 'One report describes' : `${numberWord(n)} independent reports describe`;
  const when = recent.length ? 'during the past two demo hours' : `with the latest ${formatAgo(latestOf(basis), cursor)} (demo time)`;
  let headline = `${subject} ${what} near ${region} ${when}.`;
  if (n === 1 && sample.verificationStatus === 'unverified') headline = headline.replace('.', ' — not yet corroborated.');
  if (n === 1 && sample.verificationStatus === 'machine-flagged') {
    headline = `One acoustic detection near ${region} is awaiting human review.`;
  }

  const details: string[] = [];
  for (const [key, list] of ranked.slice(1)) {
    if (details.length >= 2) break;
    const latest = latestOf(list);
    if (cursor - latest > 12 * HOUR) continue;
    const r = list.sort((a, b) => toMs(b.observedAt) - toMs(a.observedAt))[0];
    if (r.verificationStatus === 'machine-flagged' && !r.groupId) continue;
    const label = r.population === 'unknown' ? 'Unidentified orcas' : `${POPULATION_LABEL[r.population]} ${key.startsWith('single:') ? 'killer whales' : 'group'}`;
    const p = list.find((x) => x.podLabel && !x.podLabel.includes('reported'))?.podLabel;
    details.push(`Separately, ${label}${p ? ` (${p})` : ''} reported in ${regionName(r.regionId)}, latest ${formatAgo(latest, cursor)}.`);
  }
  const pending = primaries.filter((r) => r.verificationStatus === 'machine-flagged').length;
  if (pending && !(n === 1 && sample.verificationStatus === 'machine-flagged')) {
    details.push(`${numberWord(pending)} acoustic detection${pending > 1 ? 's are' : ' is'} awaiting human review.`);
  }

  let interpretation: string | null = null;
  if (sample.direction !== 'unknown') {
    interpretation =
      sample.direction === 'milling'
        ? `The most recent report describes whales milling in one area ${formatAgo(toMs(sample.observedAt), cursor)}. They may have moved since.`
        : `The most recent report gives a heading of ${directionLabel(sample.direction).toLowerCase()} ${formatAgo(toMs(sample.observedAt), cursor)}. This does not predict where they are now.`;
  }
  return { headline, details, interpretation };
}

export function relatedFor(r: SightingReport, all: SightingReport[]) {
  const duplicates = r.duplicateClusterId ? all.filter((x) => x.duplicateClusterId === r.duplicateClusterId && x.id !== r.id) : [];
  const dupIds = new Set(duplicates.map((d) => d.id));
  const related = all.filter((x) => r.relatedReportIds.includes(x.id) && !dupIds.has(x.id));
  return { duplicates, related };
}
