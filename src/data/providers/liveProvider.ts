/**
 * Live provider: real orca reports from Acartia.
 *
 * Reads from the Orkin Worker when `VITE_ORKIN_API` is set (production: it
 * caches the feed, holds the API key and sends push alerts), otherwise straight
 * from Acartia's public, CORS-open `/sightings/current` endpoint.
 *
 * Orcasound listener flags (human "whale" detections) are merged in as
 * acoustic reports; the Worker does the same server-side when it is used.
 *
 * Monthly history is counted from Acartia's full sighting archive (through
 * the Worker, which holds the token; otherwise the illustrative year). Listening
 * stations have no live source yet, so they still come from the simulated
 * dataset and stay labelled as such.
 */
import type { SightingsProvider } from './types';
import { ACARTIA_ALL_URL, ACARTIA_CURRENT_URL, normalizeAcartiaResponse } from './acartia';
import { aggregateMonthly } from '../../lib/history';
import { STATIONS } from '../mock/stations';
import { SIMULATED_HISTORY } from '../mock/history';
import type { MonthlyRecord, SightingReport } from '../types';
import { detectionsToReports, fetchDetections, fetchFeeds, type HydrophoneDetection, type HydrophoneFeed } from './orcasound';

/** Latest Orcasound snapshot, refreshed with each sightings poll (for "calls heard" chips and players). */
export interface HydrophoneSnapshot { feeds: HydrophoneFeed[]; detections: HydrophoneDetection[]; at: number }
let hydro: HydrophoneSnapshot = { feeds: [], detections: [], at: 0 };
export const getHydrophones = () => hydro;
let feedsCache: Promise<HydrophoneFeed[]> | null = null;

async function loadHydrophones(signal?: AbortSignal): Promise<SightingReport[]> {
  try {
    feedsCache ??= fetchFeeds();
    feedsCache.catch(() => { feedsCache = null; });
    const [feeds, detections] = await Promise.all([feedsCache, fetchDetections(signal)]);
    hydro = { feeds, detections, at: Date.now() };
    return detectionsToReports(detections, feeds);
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    return []; // hydrophones are a bonus; never block the sightings
  }
}

export const ORKIN_API: string | null = (import.meta.env.VITE_ORKIN_API as string | undefined)?.replace(/\/$/, '') || null;

let historyCache: Promise<MonthlyRecord[]> | null = null;

function abortable<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    p.then(resolve, reject);
  });
}

export function createLiveProvider(): SightingsProvider {
  return {
    info: {
      id: 'acartia',
      name: 'Acartia data cooperative',
      kind: 'public-api',
      attribution: 'Sightings via Acartia (acartia.io): Orca Network, Orcasound, Whale Alert and others. Creative Commons licensed.',
    },
    async listSightings(q, signal) {
      let reports: SightingReport[];
      // started in parallel; never rejects (an abort just yields nothing)
      const hydrophoneReports = loadHydrophones(signal).catch(() => [] as SightingReport[]);
      if (ORKIN_API) {
        const res = await fetch(`${ORKIN_API}/api/sightings?since=${encodeURIComponent(q.since)}`, { signal });
        if (!res.ok) throw new Error(`Orkin API answered ${res.status}`);
        reports = (await res.json()) as SightingReport[];
      } else {
        const res = await fetch(ACARTIA_CURRENT_URL, { signal, headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(`Acartia answered ${res.status}`);
        reports = normalizeAcartiaResponse(await res.json());
      }
      if (!ORKIN_API) reports = [...reports, ...(await hydrophoneReports)];
      const since = Date.parse(q.since);
      const until = Date.parse(q.until);
      return reports.filter((r) => {
        const t = Date.parse(r.observedAt);
        return t >= since && t <= until;
      });
    },
    listMonthlyHistory(signal) {
      // fetched once per session: the full history is a few MB
      historyCache ??= (async () => {
        if (ORKIN_API) {
          const res = await fetch(`${ORKIN_API}/api/history`);
          if (!res.ok) throw new Error(`Orkin API answered ${res.status}`);
          return (await res.json()) as MonthlyRecord[];
        }
        // The archive needs an Acartia token, which must stay on the server.
        // Without the Worker, fall back to the illustrative year, labelled as such.
        const res = await fetch(ACARTIA_ALL_URL, { headers: { Accept: 'application/json' } }).catch(() => null);
        if (!res || res.status === 401 || res.status === 403) return structuredClone(SIMULATED_HISTORY);
        if (!res.ok) throw new Error(`Acartia answered ${res.status}`);
        return aggregateMonthly(normalizeAcartiaResponse(await res.json()));
      })();
      historyCache.catch(() => { historyCache = null; });
      return abortable(historyCache, signal);
    },
    listStations: async () => structuredClone(STATIONS),
  };
}
