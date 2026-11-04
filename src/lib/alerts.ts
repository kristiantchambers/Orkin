/**
 * Beach alerts: which ranked outlooks match a rule, and the calm wording of
 * the notification. Pure, shared by the app (while open) and the Worker
 * (push, when the app is closed).
 */
import type { BeachAlertRule } from '../state/prefs.ts';
import type { BeachOutlook } from './beachScore.ts';
import { compassPoint } from './geo.ts';

const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });
const hourIn = (ms: number) => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' }).format(ms));
const round5 = (ms: number) => Math.round(ms / 300_000) * 300_000;

export function inQuietHours(rule: Pick<BeachAlertRule, 'quietHours'>, at: number) {
  if (!rule.quietHours) return false;
  const [from, to] = rule.quietHours;
  const h = hourIn(at);
  return from <= to ? h >= from && h < to : h >= from || h < to;
}

export function matchesRule(rule: BeachAlertRule, o: BeachOutlook, now: number) {
  if (!rule.enabled || !rule.beachIds.includes(o.beach.id)) return false;
  if (rule.population !== 'any' && o.track.report.population !== rule.population) return false;
  if (rule.minChance === 'likely' && o.chance === 'possible') return false;
  if (o.dark) return false;
  if (o.end < now) return false;
  return !inQuietHours(rule, now);
}

/** Key for "already told you about this": one notice per group per beach. */
export const alertKey = (o: BeachOutlook) => `${o.track.key}@${o.beach.id}`;

export function alertText(o: BeachOutlook, now: number) {
  const r = o.track.report;
  const whoText = r.population === 'biggs' ? 'Bigg’s killer whales' : r.population === 'southern-resident' ? 'Southern Residents' : 'Orcas';
  const when = o.start <= now ? `now until about ${fmt.format(round5(o.end))}` : `${fmt.format(round5(o.start))}–${fmt.format(round5(o.end))}`;
  return {
    title: `${whoText} could pass ${o.beach.name}`,
    body: `${r.locationLabel}, ${r.direction !== 'unknown' && r.direction !== 'milling' ? `heading ${r.direction}, ` : ''}reported ${Math.max(1, Math.round((now - Date.parse(r.observedAt)) / 60_000))} min ago. Possible window ${when}, look ${compassPoint(o.lookBearing)}. An estimate — they may turn.`,
  };
}
