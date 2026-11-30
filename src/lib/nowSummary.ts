/** The headline at the top of "Now": what is out there, in one or two sentences. */
import type { SightingReport } from '../data/types.ts';
import type { ProjectedTrack } from './projection.ts';
import { numberWord } from './labels.ts';
import { formatAgo, toMs } from './time.ts';

const DIR_WORD: Record<string, string> = {
  N: 'northbound', NE: 'heading northeast', E: 'eastbound', SE: 'heading southeast', S: 'southbound', SW: 'heading southwest',
  W: 'westbound', NW: 'heading northwest', milling: 'milling', unknown: '',
};

export function who(r: SightingReport) {
  if (r.population === 'unknown') return r.podLabel ? `Orcas (${r.podLabel})` : 'Orcas';
  const base = r.population === 'biggs' ? 'Bigg’s killer whales' : 'Southern Resident killer whales';
  return r.podLabel ? `${base} (${r.podLabel})` : base;
}

/** "Bigg's killer whales (T37As, T99s) northbound, 2.5 km S of Admiralty Head, 12 min ago." */
export function reportSentence(r: SightingReport, now: number) {
  const dir = DIR_WORD[r.direction];
  const where = r.locationLabel.replace(/^Off /, 'off ').replace(/^Open water, /, 'in open water, ');
  return `${who(r)}${dir ? ` ${dir}` : ''} ${/^(off|in) /.test(where) ? where : `· ${where}`}, ${formatAgo(toMs(r.observedAt), now)}.`;
}

export interface NowHeadline {
  title: string;
  lines: string[];
  fresh: boolean;
}

export function nowHeadline(recent: SightingReport[], tracks: ProjectedTrack[], latestEver: SightingReport | null, now: number): NowHeadline {
  if (!recent.length) {
    return {
      title: 'No orca reports in the past 6 hours.',
      lines: latestEver ? [`Last report: ${reportSentence(latestEver, now)}`] : ['Nothing reported this week yet.'],
      fresh: false,
    };
  }
  const units = new Map<string, SightingReport>();
  for (const r of recent) {
    const k = r.groupId ?? r.id;
    if (!units.has(k)) units.set(k, r);
  }
  const groups = [...units.values()];
  const freshest = groups[0];
  const lines: string[] = [];
  const t = tracks.find((x) => x.report.id === freshest.id);
  if (t) lines.push(t.explanation);
  const others = groups.slice(1, 3).map((r) => reportSentence(r, now));
  lines.push(...others);
  const fresh = now - toMs(freshest.observedAt) <= 3 * 3_600_000;
  const n = recent.length;
  const lead = n > 1 ? `${numberWord(n)} reports in the past 6 hours. Latest: ` : '';
  return { title: `${lead}${reportSentence(freshest, now)}`, lines, fresh };
}
