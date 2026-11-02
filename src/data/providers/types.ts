/**
 * Provider interface for sighting data.
 *
 * Every data source — today the mock provider, later a permitted partner feed —
 * implements this interface and returns normalized records. The UI never talks
 * to a source directly. See docs/INTEGRATION.md.
 */
import type { ListeningStation, MonthlyRecord, SightingReport } from '../types';

export interface ProviderInfo {
  id: string;
  name: string;
  /** 'simulated' for the mock provider. Real adapters must never use it. */
  kind: 'simulated' | 'partner-feed' | 'public-api';
  attribution: string;
}

export interface SightingQuery {
  /** ISO 8601, inclusive. */
  since: string;
  /** ISO 8601, inclusive. */
  until: string;
}

export interface SightingsProvider {
  info: ProviderInfo;
  listSightings(query: SightingQuery, signal?: AbortSignal): Promise<SightingReport[]>;
  listMonthlyHistory(signal?: AbortSignal): Promise<MonthlyRecord[]>;
  listStations(signal?: AbortSignal): Promise<ListeningStation[]>;
}

/** Extra controls only the simulated provider offers. */
export interface DemoControls {
  /** Returns the next predefined simulated report, or null when exhausted. */
  nextSimulatedReport(): SightingReport | null;
  remainingSimulatedReports(): number;
  resetSimulation(): void;
}
