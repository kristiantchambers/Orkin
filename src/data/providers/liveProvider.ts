/**
 * Live provider: real orca reports from Acartia.
 *
 * Reads from the Orkin Worker when `VITE_ORKIN_API` is set (production: it
 * caches the feed, holds the API key and sends push alerts), otherwise straight
 * from Acartia's public, CORS-open `/sightings/current` endpoint.
 *
 * History and listening stations have no live source yet, so they still come
 * from the simulated dataset and stay labelled as such.
 */
import type { SightingsProvider } from './types';
import { ACARTIA_CURRENT_URL, normalizeAcartiaResponse } from './acartia';
import { SIMULATED_HISTORY } from '../mock/history';
import { STATIONS } from '../mock/stations';
import type { SightingReport } from '../types';

export const ORKIN_API: string | null = (import.meta.env.VITE_ORKIN_API as string | undefined)?.replace(/\/$/, '') || null;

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
      if (ORKIN_API) {
        const res = await fetch(`${ORKIN_API}/api/sightings?since=${encodeURIComponent(q.since)}`, { signal });
        if (!res.ok) throw new Error(`Orkin API answered ${res.status}`);
        reports = (await res.json()) as SightingReport[];
      } else {
        const res = await fetch(ACARTIA_CURRENT_URL, { signal, headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(`Acartia answered ${res.status}`);
        reports = normalizeAcartiaResponse(await res.json());
      }
      const since = Date.parse(q.since);
      const until = Date.parse(q.until);
      return reports.filter((r) => {
        const t = Date.parse(r.observedAt);
        return t >= since && t <= until;
      });
    },
    listMonthlyHistory: async () => structuredClone(SIMULATED_HISTORY),
    listStations: async () => structuredClone(STATIONS),
  };
}
