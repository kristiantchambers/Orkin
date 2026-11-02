import type { Population, RegionId } from '../data/types';

export interface AlertRule {
  id: string;
  regionId: RegionId | 'any';
  population: Population | 'any';
  createdAt: number;
  enabled: boolean;
}

export interface Prefs {
  savedRegion: RegionId | null;
  bookmarks: string[];
  alertRules: AlertRule[];
  introSeen: boolean;
}

const KEY = 'orkin.prefs.v1';
export const DEFAULT_PREFS: Prefs = { savedRegion: null, bookmarks: [], alertRules: [], introSeen: false };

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
