import type { DemoControls, SightingQuery, SightingsProvider } from './types';
import { SIMULATED_INCOMING, SIMULATED_SIGHTINGS } from '../mock/sightings';
import { SIMULATED_HISTORY } from '../mock/history';
import { STATIONS } from '../mock/stations';

const LATENCY_MS = 450;

function wait<T>(value: T, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(structuredClone(value)), LATENCY_MS);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });
}

/**
 * Mock provider: serves the simulated dataset with a small artificial delay.
 * Add `?demoError=1` to the URL to see the error state once.
 */
export function createMockProvider(): SightingsProvider & DemoControls {
  let incomingIndex = 0;
  let failOnce = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demoError');
  return {
    info: { id: 'mock', name: 'Orkin demo dataset', kind: 'simulated', attribution: 'Simulated data for demonstration' },
    async listSightings(q: SightingQuery, signal) {
      if (failOnce) {
        failOnce = false;
        await wait(null, signal);
        throw new Error('The demo provider was asked to fail (demoError).');
      }
      const since = new Date(q.since).getTime();
      const until = new Date(q.until).getTime();
      return wait(
        SIMULATED_SIGHTINGS.filter((r) => {
          const t = new Date(r.observedAt).getTime();
          return t >= since && t <= until;
        }),
        signal,
      );
    },
    listMonthlyHistory: (signal) => wait(SIMULATED_HISTORY, signal),
    listStations: (signal) => wait(STATIONS, signal),
    nextSimulatedReport() {
      const r = SIMULATED_INCOMING[incomingIndex];
      if (!r) return null;
      incomingIndex++;
      return structuredClone(r);
    },
    remainingSimulatedReports: () => SIMULATED_INCOMING.length - incomingIndex,
    resetSimulation() {
      incomingIndex = 0;
    },
  };
}

export const provider = createMockProvider();
