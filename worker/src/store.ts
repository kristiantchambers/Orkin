/** Storage for the Worker: D1 in production, in-memory for tests. */
import type { SightingReport } from '../../src/data/types.ts';
import type { BeachAlertRule } from '../../src/state/prefs.ts';
import type { PushSubscriptionJSON } from './webpush.ts';

export interface Subscriber { subscription: PushSubscriptionJSON; rules: BeachAlertRule[] }

export interface Store {
  upsertSightings(rows: { report: SightingReport; raw: unknown }[], at: string): Promise<void>;
  listSightings(sinceIso: string): Promise<SightingReport[]>;
  pruneSightings(beforeIso: string): Promise<void>;
  saveSubscriber(s: Subscriber, at: string): Promise<void>;
  deleteSubscriber(endpoint: string): Promise<void>;
  listSubscribers(): Promise<Subscriber[]>;
  wasSent(key: string, sinceMs: number): Promise<boolean>;
  markSent(key: string, at: number): Promise<void>;
  getMeta(k: string): Promise<string | null>;
  setMeta(k: string, v: string): Promise<void>;
}

/** Minimal D1 surface we use (keeps this file free of Workers type packages). */
interface D1Like {
  prepare(sql: string): { bind(...v: unknown[]): { run(): Promise<unknown>; all<T>(): Promise<{ results: T[] }>; first<T>(): Promise<T | null> } };
  batch(stmts: unknown[]): Promise<unknown>;
}

export function d1Store(db: D1Like): Store {
  return {
    async upsertSightings(rows, at) {
      if (!rows.length) return;
      const stmt = 'INSERT INTO sightings (id, observed_at, report, raw, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET observed_at = excluded.observed_at, report = excluded.report, raw = excluded.raw, updated_at = excluded.updated_at';
      for (let i = 0; i < rows.length; i += 50) {
        await db.batch(rows.slice(i, i + 50).map((r) => db.prepare(stmt).bind(r.report.id, r.report.observedAt, JSON.stringify(r.report), JSON.stringify(r.raw), at)));
      }
    },
    async listSightings(since) {
      const { results } = await db.prepare('SELECT report FROM sightings WHERE observed_at >= ? ORDER BY observed_at').bind(since).all<{ report: string }>();
      return results.map((r) => JSON.parse(r.report));
    },
    async pruneSightings(before) {
      await db.prepare('DELETE FROM sightings WHERE observed_at < ?').bind(before).run();
    },
    async saveSubscriber(s, at) {
      await db.prepare('INSERT INTO subscriptions (endpoint, subscription, rules, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET subscription = excluded.subscription, rules = excluded.rules, updated_at = excluded.updated_at')
        .bind(s.subscription.endpoint, JSON.stringify(s.subscription), JSON.stringify(s.rules), at, at).run();
    },
    async deleteSubscriber(endpoint) {
      await db.prepare('DELETE FROM subscriptions WHERE endpoint = ?').bind(endpoint).run();
    },
    async listSubscribers() {
      const { results } = await db.prepare('SELECT subscription, rules FROM subscriptions').bind().all<{ subscription: string; rules: string }>();
      return results.map((r) => ({ subscription: JSON.parse(r.subscription), rules: JSON.parse(r.rules) }));
    },
    async wasSent(key, since) {
      return !!(await db.prepare('SELECT at FROM sent WHERE key = ? AND at >= ?').bind(key, since).first());
    },
    async markSent(key, at) {
      await db.prepare('INSERT INTO sent (key, at) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET at = excluded.at').bind(key, at).run();
    },
    async getMeta(k) {
      return (await db.prepare('SELECT v FROM meta WHERE k = ?').bind(k).first<{ v: string }>())?.v ?? null;
    },
    async setMeta(k, v) {
      await db.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, v).run();
    },
  };
}

export function memoryStore(): Store & { sentKeys: Map<string, number> } {
  const sightings = new Map<string, SightingReport>();
  const subs = new Map<string, Subscriber>();
  const sentKeys = new Map<string, number>();
  const meta = new Map<string, string>();
  return {
    sentKeys,
    async upsertSightings(rows) { for (const r of rows) sightings.set(r.report.id, r.report); },
    async listSightings(since) { return [...sightings.values()].filter((r) => r.observedAt >= since).sort((a, b) => a.observedAt.localeCompare(b.observedAt)); },
    async pruneSightings(before) { for (const [k, r] of sightings) if (r.observedAt < before) sightings.delete(k); },
    async saveSubscriber(s) { subs.set(s.subscription.endpoint, s); },
    async deleteSubscriber(e) { subs.delete(e); },
    async listSubscribers() { return [...subs.values()]; },
    async wasSent(k, since) { return (sentKeys.get(k) ?? -Infinity) >= since; },
    async markSent(k, at) { sentKeys.set(k, at); },
    async getMeta(k) { return meta.get(k) ?? null; },
    async setMeta(k, v) { meta.set(k, v); },
  };
}
