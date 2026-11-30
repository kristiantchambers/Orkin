/**
 * Orcasound (orcasound.net): live hydrophones in Puget Sound and the San Juans.
 *
 *   GET https://live.orcasound.net/api/json/feeds
 *   GET https://live.orcasound.net/api/json/detections?sort=-timestamp&include=feed
 *   Live audio (HLS): https://audio-orcasound-net.s3.amazonaws.com/<node>/latest.txt
 *                     → …/<node>/hls/<timestamp>/live.m3u8
 *
 * Human listeners flag "whale" sounds in the live stream; OrcaHello (machine)
 * flags candidates too. Only human whale flags become reports: they are
 * grouped per feed within 30 minutes, placed at the hydrophone with an
 * acoustic-range area, and count as corroborated when several flags agree.
 * Machine flags are shown as activity, never as reports.
 *
 * Pure mapping functions plus small fetchers.
 */
import type { SightingReport } from '../types.ts';
import { regionFor } from '../geography.ts';
import { populationFrom } from './acartia.ts';

export const ORCASOUND_API = 'https://live.orcasound.net/api/json';
export const ORCASOUND_AUDIO = 'https://audio-orcasound-net.s3.amazonaws.com';
export const ORCASOUND_LISTEN = 'https://live.orcasound.net/listen';

export interface HydrophoneFeed {
  id: string;
  slug: string;
  nodeName: string;
  name: string;
  lat: number;
  lon: number;
}

export interface HydrophoneDetection {
  id: string;
  feedId: string;
  at: number;
  category: 'whale' | 'vessel' | 'other' | string;
  source: 'human' | 'machine' | string;
  description: string | null;
  listeners: number;
}

interface JsonApi<T> { data: { id: string; attributes: T; relationships?: { feed?: { data?: { id: string } } } }[] }

export function parseFeeds(raw: unknown): HydrophoneFeed[] {
  const j = raw as JsonApi<{ name: string; slug: string; node_name: string; lat_lng?: { lat: number; lng: number }; visible?: boolean }>;
  return (j?.data ?? [])
    .filter((f) => f.attributes?.visible && f.attributes.lat_lng && Number.isFinite(f.attributes.lat_lng.lat))
    .map((f) => ({ id: f.id, slug: f.attributes.slug, nodeName: f.attributes.node_name, name: f.attributes.name, lat: f.attributes.lat_lng!.lat, lon: f.attributes.lat_lng!.lng }));
}

export function parseDetections(raw: unknown): HydrophoneDetection[] {
  const j = raw as JsonApi<{ category: string; source: string; description: string | null; listener_count?: number; timestamp: string }>;
  return (j?.data ?? [])
    .map((d) => ({
      id: d.id,
      feedId: d.relationships?.feed?.data?.id ?? '',
      at: Date.parse(d.attributes.timestamp),
      category: d.attributes.category,
      source: d.attributes.source,
      description: d.attributes.description?.trim() || null,
      listeners: d.attributes.listener_count ?? 0,
    }))
    .filter((d) => d.feedId && Number.isFinite(d.at));
}

const CLUSTER_MS = 30 * 60_000;

/** Human whale flags → acoustic reports at the hydrophone, one per feed per burst of flags. */
export function detectionsToReports(dets: HydrophoneDetection[], feeds: HydrophoneFeed[]): SightingReport[] {
  const byFeed = new Map(feeds.map((f) => [f.id, f]));
  const human = dets.filter((d) => d.category === 'whale' && d.source === 'human' && byFeed.has(d.feedId)).sort((a, b) => a.at - b.at);
  const bursts: HydrophoneDetection[][] = [];
  const open = new Map<string, HydrophoneDetection[]>();
  for (const d of human) {
    const cur = open.get(d.feedId);
    if (cur && d.at - cur[cur.length - 1].at <= CLUSTER_MS) cur.push(d);
    else { const b = [d]; bursts.push(b); open.set(d.feedId, b); }
  }
  return bursts.map((b) => {
    const f = byFeed.get(b[0].feedId)!;
    const first = b[0], last = b[b.length - 1];
    // short listener notes ("SRKWs", "Orca calls"); anything long or chatty is summarized
    const notes = [...new Set(b.map((d) => d.description).filter((x): x is string => !!x && x.length <= 60))];
    const text = notes.length ? notes.slice(0, 3).join(' · ') : 'Possible orca sounds';
    const { population, podLabel } = populationFrom('', notes.join(' '), f.lat);
    const listeners = Math.max(...b.map((d) => d.listeners));
    return {
      id: `orcasound:${first.id}`,
      observedAt: new Date(first.at).toISOString(),
      reportedAt: new Date(last.at).toISOString(),
      sourceType: 'hydrophone' as const,
      sourceName: 'Orcasound listeners',
      sourceReference: `${f.slug} · ${b.length} flag${b.length === 1 ? '' : 's'}`,
      population,
      groupId: null,
      podLabel,
      animalCount: null,
      latitude: f.lat,
      longitude: f.lon,
      locationLabel: `Heard on the ${f.name} hydrophone`,
      regionId: regionFor(f.lat, f.lon),
      locationPrecision: 'acoustic-range' as const,
      precisionRadiusM: 5000,
      direction: 'unknown' as const,
      verificationStatus: b.length >= 2 ? ('corroborated' as const) : ('unverified' as const),
      excerpt: `${text}${b.length > 1 ? ` (${b.length} listener flags over ${Math.max(1, Math.round((last.at - first.at) / 60_000))} min, up to ${listeners} listening)` : ` (${listeners} listening)`}`,
      duplicateClusterId: null,
      relatedReportIds: [],
      sourceUrl: `${ORCASOUND_LISTEN}/${f.slug}`,
      isSimulated: false,
    };
  });
}

/** Recent activity per feed (any category/source) for "calls heard" chips. */
export function feedActivity(dets: HydrophoneDetection[], now: number, windowMs = 45 * 60_000) {
  const out = new Map<string, { whaleHuman: number; whaleMachine: number; last: number }>();
  for (const d of dets) {
    if (d.category !== 'whale' || now - d.at > windowMs || d.at > now + 60_000) continue;
    const a = out.get(d.feedId) ?? { whaleHuman: 0, whaleMachine: 0, last: 0 };
    if (d.source === 'human') a.whaleHuman++; else a.whaleMachine++;
    a.last = Math.max(a.last, d.at);
    out.set(d.feedId, a);
  }
  return out;
}

export function nearestFeed(feeds: HydrophoneFeed[], lat: number, lon: number) {
  let best: HydrophoneFeed | null = null, bd = Infinity;
  for (const f of feeds) {
    const d = (f.lat - lat) ** 2 + ((f.lon - lon) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (d < bd) { bd = d; best = f; }
  }
  return best ? { feed: best, distanceM: Math.sqrt(bd) * 111_320 } : null;
}

export async function fetchFeeds(signal?: AbortSignal) {
  const r = await fetch(`${ORCASOUND_API}/feeds`, { signal });
  if (!r.ok) throw new Error(`Orcasound feeds ${r.status}`);
  return parseFeeds(await r.json());
}

export async function fetchDetections(signal?: AbortSignal, limit = 100) {
  const r = await fetch(`${ORCASOUND_API}/detections?page%5Blimit%5D=${limit}&sort=-timestamp&include=feed`, { signal });
  if (!r.ok) throw new Error(`Orcasound detections ${r.status}`);
  return parseDetections(await r.json());
}

/** The live HLS playlist URL for a feed (the stream restarts on a new timestamp now and then). */
export async function livePlaylist(nodeName: string, signal?: AbortSignal) {
  const r = await fetch(`${ORCASOUND_AUDIO}/${nodeName}/latest.txt`, { signal, cache: 'no-store' });
  if (!r.ok) throw new Error(`no live stream for ${nodeName}`);
  const ts = (await r.text()).trim();
  if (!/^\d+$/.test(ts)) throw new Error(`unexpected stream id for ${nodeName}`);
  return { url: `${ORCASOUND_AUDIO}/${nodeName}/hls/${ts}/live.m3u8`, startedAt: Number(ts) * 1000 };
}

