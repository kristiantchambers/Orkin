/**
 * Core data model for Orkin.
 * Every record carries `isSimulated` so the UI can never present demo data as real.
 */

export type Population = 'southern-resident' | 'biggs' | 'unknown';

export type RegionId =
  | 'south-sound' | 'tacoma' | 'dalco' | 'vashon' | 'seattle' | 'central-sound'
  | 'possession' | 'admiralty' | 'strait' | 'san-juans';

export type SourceType =
  | 'naturalist' // trained naturalist or whale-watch observer network
  | 'research' // research field team
  | 'community' // public shore or boat observer
  | 'ferry' // ferry crew or passenger
  | 'hydrophone' // acoustic detection
  | 'social-repost'; // re-share of a report on social media / digest

export type VerificationStatus = 'confirmed' | 'corroborated' | 'unverified' | 'machine-flagged';

/** How precisely the observer located the whales. */
export type LocationPrecision = 'precise' | 'approximate' | 'general-area' | 'acoustic-range';

export type Direction = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' | 'milling' | 'unknown';

export interface SightingReport {
  id: string;
  /** When the whales were observed (ISO 8601 with offset). */
  observedAt: string;
  /** When the report was posted or received (ISO 8601 with offset). */
  reportedAt: string;
  sourceType: SourceType;
  sourceName: string;
  /** Source's own reference for the report (simulated identifiers in demo mode). */
  sourceReference: string;
  population: Population;
  /** Association to a simulated group. Only reports with the same groupId are ever connected. */
  groupId: string | null;
  podLabel: string | null;
  animalCount: { min: number; max: number } | null;
  latitude: number;
  longitude: number;
  locationLabel: string;
  regionId: RegionId;
  locationPrecision: LocationPrecision;
  /** Radius of uncertainty in metres. */
  precisionRadiusM: number;
  direction: Direction;
  verificationStatus: VerificationStatus;
  excerpt: string;
  /** Reports sharing a cluster id describe the same single observation (reposts). */
  duplicateClusterId: string | null;
  relatedReportIds: string[];
  /** Link back to the original report, when the source offers one. */
  sourceUrl?: string | null;
  /** True for the demo dataset; false only for records from a real feed. */
  isSimulated: boolean;
}

export interface MonthlyRecord {
  /** YYYY-MM */
  month: string;
  regionId: RegionId;
  population: Population;
  reportedSightings: number;
  isSimulated: boolean;
}

export type DetectionReview = 'machine-flagged' | 'human-confirmed' | 'human-rejected';

export interface AcousticDetection {
  id: string;
  detectedAt: string;
  kind: 'calls' | 'clicks' | 'whistles' | 'calls & clicks';
  review: DetectionReview;
  note: string;
  linkedReportId: string | null;
  isSimulated: true;
}

export interface ListeningStation {
  id: string;
  name: string;
  generalLocation: string;
  regionId: RegionId;
  latitude: number;
  longitude: number;
  demoStatus: 'demo-streaming' | 'demo-quiet' | 'demo-offline';
  /** Seed for the illustrative spectrogram. */
  seed: number;
  detections: AcousticDetection[];
  isSimulated: true;
}

export type SourceStatus = 'connected' | 'via-acartia' | 'demo-data' | 'potential-integration' | 'requires-access-review' | 'not-connected';

export interface DataSource {
  id: string;
  name: string;
  kind: string;
  statuses: SourceStatus[];
  /** Official URL, included only when verified. */
  url: string | null;
  /** Link text, when "Official site" would be misleading. */
  urlLabel?: string;
  description: string;
  proposedIntegration: string;
}
