import type { Population, RegionId } from '../data/types';

export interface AlertRule {
  id: string;
  regionId: RegionId | 'any';
  population: Population | 'any';
  createdAt: number;
  enabled: boolean;
}

/** "Tell me when orcas could pass within view of these beaches." */
export interface BeachAlertRule {
  id: string;
  beachIds: string[];
  population: Population | 'any';
  /** Only 'likely' (or in view) windows, or 'possible' ones too. */
  minChance: 'likely' | 'possible';
  /** Local hours [from, to) when no notification is sent, e.g. [21, 7]. */
  quietHours: [number, number] | null;
  createdAt: number;
  enabled: boolean;
}

export interface Prefs {
  savedRegion: RegionId | null;
  bookmarks: string[];
  alertRules: AlertRule[];
  beachAlerts: BeachAlertRule[];
  /** Beach last opened in the beach view. */
  homeBeach: string | null;
  introSeen: boolean;
}

const KEY = 'orkin.prefs.v1';
export const DEFAULT_PREFS: Prefs = { savedRegion: null, bookmarks: [], alertRules: [], beachAlerts: [], homeBeach: null, introSeen: false };

/** Preferences live only in this browser's localStorage. */
export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw);
    return {
      savedRegion: p.savedRegion ?? null,
      bookmarks: Array.isArray(p.bookmarks) ? p.bookmarks : [],
      alertRules: Array.isArray(p.alertRules) ? p.alertRules : [],
      beachAlerts: Array.isArray(p.beachAlerts) ? p.beachAlerts : [],
      homeBeach: typeof p.homeBeach === 'string' ? p.homeBeach : null,
      introSeen: Boolean(p.introSeen),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable (private mode); preferences last for this session only */
  }
}
