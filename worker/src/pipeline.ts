/**
 * One cron run: fetch the Acartia feed, normalize and store it, then work out
 * which subscribers' beaches the whales could pass and push them a notice.
 * Uses the same pure modules as the app, so the alerts match what the app shows.
 */
import { ACARTIA_ALL_URL, ACARTIA_CURRENT_URL, normalizeAcartiaResponse, type AcartiaRecord } from '../../src/data/providers/acartia.ts';
import { aggregateMonthly } from '../../src/lib/history.ts';
import { projectAll, MAX_REPORT_AGE } from '../../src/lib/projection.ts';
import { rankBeaches, type Beach } from '../../src/lib/beachScore.ts';
import { alertKey, alertText, matchesRule } from '../../src/lib/alerts.ts';
import { primaryReports } from '../../src/lib/reports.ts';
import type { WaterMask } from '../../src/lib/waterMask.ts';
import type { Store } from './store.ts';
import type { SightingReport } from '../../src/data/types.ts';
import type { PushResult, PushSubscriptionJSON } from './webpush.ts';

const REPEAT_MS = 2 * 3_600_000;

export interface Deps {
  store: Store;
  fetchFeed: () => Promise<unknown>;
  /** Extra already-normalized reports (Orcasound listener flags). Failures are ignored. */
  fetchHydrophones?: () => Promise<SightingReport[]>;
  geo: () => Promise<{ mask: WaterMask; beaches: Beach[] }>;
  push: (sub: PushSubscriptionJSON, data: unknown) => Promise<PushResult>;
  now?: number;
}

export async function fetchAcartia(token?: string): Promise<unknown> {
  // the 7-day feed; the token is sent when set, for when Acartia starts requiring it
  const res = await fetch(ACARTIA_CURRENT_URL, {
    headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), 'User-Agent': 'orkin-api' },
  });
  if (!res.ok) throw new Error(`Acartia answered ${res.status}`);
  return res.json();
}

export async function runOnce(d: Deps) {
  const now = d.now ?? Date.now();
  const raw = await d.fetchFeed();
  const hydro = d.fetchHydrophones ? await d.fetchHydrophones().catch(() => []) : [];
  const reports = [...normalizeAcartiaResponse(raw), ...hydro];
  // keep each source record next to its normalized report
  const byRef = new Map((raw as AcartiaRecord[]).map((r) => [String(r.entry_id ?? r.ssemmi_id), r]));
  await d.store.upsertSightings(reports.map((r) => ({ report: r, raw: byRef.get(r.id.replace(/^acartia:/, '')) ?? null })), new Date(now).toISOString());
  await d.store.pruneSightings(new Date(now - 14 * 24 * 3_600_000).toISOString());
  await d.store.setMeta('lastPoll', new Date(now).toISOString());
  await d.store.setMeta('lastCount', String(reports.length));

  const subscribers = await d.store.listSubscribers();
  const live = subscribers.filter((s) => s.rules.some((r) => r.enabled));
  if (!live.length) return { reports: reports.length, sent: 0, gone: 0 };

  const { mask, beaches } = await d.geo();
  const fresh = primaryReports(reports.filter((r) => now - Date.parse(r.observedAt) <= MAX_REPORT_AGE && Date.parse(r.observedAt) <= now));
  const ranked = rankBeaches(beaches, projectAll(fresh, now, mask), now);

  let sent = 0, gone = 0;
  for (const s of live) {
    for (const o of ranked) {
      if (!s.rules.some((r) => matchesRule(r, o, now))) continue;
      const key = `${s.subscription.endpoint}|${alertKey(o)}`;
      if (await d.store.wasSent(key, now - REPEAT_MS)) continue;
      const { title, body } = alertText(o, now);
      const result = await d.push(s.subscription, { title, body, tag: alertKey(o), url: './#/beach' });
      if (result === 'gone') { await d.store.deleteSubscriber(s.subscription.endpoint); gone++; break; }
      if (result === 'sent') { await d.store.markSent(key, now); sent++; }
    }
  }
  return { reports: reports.length, sent, gone };
}

/**
 * Monthly counts from Acartia's whole archive (several MB), refreshed at most
 * every 6 hours and kept in the meta table for GET /api/history.
 */
export async function refreshHistory(store: Store, fetchArchive: () => Promise<unknown>, now = Date.now()) {
  const at = await store.getMeta('historyAt');
  if (at && now - Date.parse(at) < 6 * 3_600_000) return false;
  const monthly = aggregateMonthly(normalizeAcartiaResponse(await fetchArchive()));
  await store.setMeta('history', JSON.stringify(monthly));
  await store.setMeta('historyAt', new Date(now).toISOString());
  return true;
}

export async function fetchArchive(token?: string): Promise<unknown> {
  const res = await fetch(ACARTIA_ALL_URL, { headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), 'User-Agent': 'orkin-api' } });
  if (!res.ok) throw new Error(`Acartia archive answered ${res.status}`);
  return res.json();
}
