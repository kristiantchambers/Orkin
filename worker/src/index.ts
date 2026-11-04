/**
 * Orkin API (Cloudflare Worker).
 *
 *   GET    /api/sightings?since=ISO   normalized orca reports (cached 60 s)
 *   GET    /api/history               monthly report counts from the whole archive (cached 1 h)
 *   GET    /api/health                feed freshness
 *   POST   /api/subscribe             { subscription, rules } — save a push subscription and its beach rules
 *   DELETE /api/subscribe             { endpoint } — forget it
 *   cron   every 5 min                poll Acartia, store, send push alerts
 */
import { d1Store, type Store } from './store.ts';
import { fetchAcartia, fetchArchive, refreshHistory, runOnce } from './pipeline.ts';
import { sendPush, type Vapid } from './webpush.ts';
import { detectionsToReports, fetchDetections, fetchFeeds } from '../../src/data/providers/orcasound.ts';
import { createWaterMask, type WaterMask, type WaterMaskMeta } from '../../src/lib/waterMask.ts';
import type { Beach } from '../../src/lib/beachScore.ts';

interface Env {
  DB: Parameters<typeof d1Store>[0];
  SITE_URL: string;
  ALLOWED_ORIGINS: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT: string;
  ACARTIA_TOKEN?: string;
}

let geoCache: Promise<{ mask: WaterMask; beaches: Beach[] }> | null = null;
function loadGeo(site: string) {
  geoCache ??= (async () => {
    const base = site.replace(/\/$/, '');
    const [meta, bits, idx] = await Promise.all([
      fetch(`${base}/geo/water-mask.json`).then((r) => r.json() as Promise<WaterMaskMeta>),
      fetch(`${base}/geo/water-mask.bin`).then((r) => r.arrayBuffer()),
      fetch(`${base}/beaches/index.json`).then((r) => r.json() as Promise<{ beaches: Beach[] }>),
    ]);
    return { mask: createWaterMask(meta, new Uint8Array(bits)), beaches: idx.beaches };
  })();
  geoCache.catch(() => { geoCache = null; });
  return geoCache;
}

function cors(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] ?? '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

const json = (data: unknown, init: ResponseInit & { headers?: Record<string, string> } = {}) =>
  new Response(JSON.stringify(data), { ...init, headers: { 'Content-Type': 'application/json', ...init.headers } });

function validSubscription(s: unknown): s is { endpoint: string; keys: { p256dh: string; auth: string } } {
  const x = s as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  return typeof x?.endpoint === 'string' && /^https:\/\//.test(x.endpoint) && x.endpoint.length < 1000
    && typeof x.keys?.p256dh === 'string' && typeof x.keys?.auth === 'string';
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const headers = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const store: Store = d1Store(env.DB);

    if (url.pathname === '/api/sightings' && req.method === 'GET') {
      const since = url.searchParams.get('since') ?? new Date(Date.now() - 7 * 24 * 3_600_000).toISOString();
      if (Number.isNaN(Date.parse(since))) return json({ error: 'bad since' }, { status: 400, headers });
      const list = await store.listSightings(new Date(since).toISOString());
      return json(list, { headers: { ...headers, 'Cache-Control': 'public, max-age=60' } });
    }

    if (url.pathname === '/api/history' && req.method === 'GET') {
      const h = await store.getMeta('history');
      if (!h) return json({ error: 'history not built yet' }, { status: 503, headers });
      return new Response(h, { headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } });
    }

    if (url.pathname === '/api/health') {
      const last = await store.getMeta('lastPoll');
      const ageMin = last ? Math.round((Date.now() - Date.parse(last)) / 60_000) : null;
      return json({ lastPoll: last, minutesSincePoll: ageMin, reports: Number(await store.getMeta('lastCount') ?? 0), ok: ageMin !== null && ageMin < 20 }, { headers });
    }

    if (url.pathname === '/api/subscribe' && req.method === 'POST') {
      const body = (await req.json().catch(() => null)) as { subscription?: unknown; rules?: unknown } | null;
      if (!body || !validSubscription(body.subscription) || !Array.isArray(body.rules) || body.rules.length > 20) {
        return json({ error: 'expected { subscription, rules[] }' }, { status: 400, headers });
      }
      const rules = body.rules.filter((r) => r && typeof r === 'object' && Array.isArray((r as { beachIds?: unknown }).beachIds));
      await store.saveSubscriber({ subscription: body.subscription, rules: rules as never }, new Date().toISOString());
      return json({ ok: true }, { headers });
    }

    if (url.pathname === '/api/subscribe' && req.method === 'DELETE') {
      const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
      if (typeof body?.endpoint !== 'string') return json({ error: 'expected { endpoint }' }, { status: 400, headers });
      await store.deleteSubscriber(body.endpoint);
      return json({ ok: true }, { headers });
    }

    return json({ error: 'not found' }, { status: 404, headers });
  },

  async scheduled(_event: unknown, env: Env): Promise<void> {
    const vapid: Vapid | null = env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
      ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT }
      : null;
    const result = await runOnce({
      store: d1Store(env.DB),
      fetchFeed: () => fetchAcartia(env.ACARTIA_TOKEN),
      fetchHydrophones: async () => {
        const [feeds, dets] = await Promise.all([fetchFeeds(), fetchDetections()]);
        return detectionsToReports(dets, feeds);
      },
      geo: () => loadGeo(env.SITE_URL),
      push: (sub, data) => (vapid ? sendPush(sub, data, vapid) : Promise.resolve('failed' as const)),
    });
    const history = await refreshHistory(d1Store(env.DB), () => fetchArchive(env.ACARTIA_TOKEN)).catch((e) => `failed: ${e}`);
    console.log(JSON.stringify({ poll: new Date().toISOString(), ...result, history }));
  },
};
