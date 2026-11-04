/**
 * Acartia (acartia.io) → Orkin normalizer.
 *
 * Acartia is the Salish Sea cetacean data cooperative. Its public endpoint
 * `GET /api/v1/sightings/current` returns every sighting of the past 7 days
 * (CORS-open, no key). Records look like:
 *
 *   { ssemmi_id, entry_id, created: "2026-11-01 19:51:00" (UTC),
 *     ssemmi_date_added, latitude, longitude, type: "Orca" | "Southern Resident Orca" | "Humpback" | …,
 *     no_sighted, trusted: 0|1|2 (undocumented, not used), data_source_entity, data_source_name, data_source_witness,
 *     data_source_comments: "[Orca Network] Orcas, including a calf and two males, southbound (Observer Name)", … }
 *
 * Rules (docs/INTEGRATION.md): keep provenance, never invent precision, only
 * set population or pod when the source states it, never link reports into a
 * group on proximity alone, and leave out observer names.
 *
 * This file is pure (no fetch) so it is shared by the browser adapter, the
 * Worker and the tests.
 */
import type { Direction, LocationPrecision, Population, SightingReport, SourceType } from '../types.ts';
import { regionFor } from '../geography.ts';
import { placeLabel } from '../../lib/places.ts';
import { distanceM } from '../../lib/geo.ts';

export interface AcartiaRecord {
  ssemmi_id?: string;
  entry_id?: string;
  created: string;
  ssemmi_date_added?: string;
  latitude: number | string;
  longitude: number | string;
  type?: string;
  no_sighted?: number | string | null;
  trusted?: number | boolean;
  data_source_entity?: string;
  data_source_name?: string;
  data_source_witness?: string;
  data_source_comments?: string;
  photo_url?: string;
  [k: string]: unknown;
}

export const ACARTIA_CURRENT_URL = 'https://acartia.io/api/v1/sightings/current';
/** Every sighting Acartia holds (about 8 months, ~4 MB). Needs a token (401 without one). */
export const ACARTIA_ALL_URL = 'https://acartia.io/api/v1/sightings';

const ORCA_TYPE = /orca|killer whale|srkw|transient|bigg/i;

export function isOrca(r: AcartiaRecord) {
  return ORCA_TYPE.test(r.type ?? '');
}

/** "2026-11-01 19:51:00" (UTC, no zone) or any ISO-ish string → ms. */
export function parseAcartiaTime(s: string | undefined): number {
  if (!s) return NaN;
  const t = s.trim();
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(t)) return Date.parse(t.replace(' ', 'T') + 'Z');
  return Date.parse(t);
}

/** Pull the contributor tag ("[Orca Network] …") off the front of the comment. */
export function splitComment(comment: string | undefined) {
  const c = (comment ?? '').trim();
  const m = c.match(/^\[([^\]]{2,60})\]\s*/);
  return { contributor: m ? m[1].trim() : null, text: m ? c.slice(m[0].length) : c };
}

/**
 * Remove observer credits: trailing "(Jane Doe)" / "(J. Doe) (ID Jane Roe)",
 * and "— Reported by: Jane Doe" / "Photo by Jane" in the app-submitted format.
 * Privacy first: a name never reaches the UI.
 */
export function stripObserverNames(text: string) {
  return text
    // moderator notes: "Edit by Jane Doe to correct IDs …" → "Edited to correct IDs …"
    .replace(/\b[Ee]dit(?:ed)?\s+by\s+[A-Z][\w.'’-]*(?:\s+[A-Z][\w.'’-]*){0,2}\s*/g, 'Edited ')
    .replace(/\s*(?:[—–-]+\s*)?\b(?:reported|submitted|posted|sighted|seen|photos?|video|id)\s+by\s*:?\s*[^;!?()]*$/i, '')
    .replace(/(\s*\([^()]{1,80}\))+\s*$/, '')
    .replace(/\s*[—–-]+\s*$/, '')
    .trim();
}

const DIR_WORDS: [RegExp, Direction][] = [
  [/\bmill(ing|ed|s)?\b|\bforag(ing|e)\b|\bstationary\b|\bmeander(ing)?\b|\bfeeding\b/gi, 'milling'],
  [/\bnorth[- ]?east(bound|ward|erly)?\b/gi, 'NE'],
  [/\bnorth[- ]?west(bound|ward|erly)?\b/gi, 'NW'],
  [/\bsouth[- ]?east(bound|ward|erly)?\b/gi, 'SE'],
  [/\bsouth[- ]?west(bound|ward|erly)?\b/gi, 'SW'],
  [/\bnorth(bound|ward|erly)\b|\bhead(ing|ed) (due )?north\b/gi, 'N'],
  [/\bsouth(bound|ward|erly)\b|\bhead(ing|ed) (due )?south\b/gi, 'S'],
  [/\beast(bound|ward|erly)\b|\bhead(ing|ed) (due )?east\b/gi, 'E'],
  [/\bwest(bound|ward|erly)\b|\bhead(ing|ed) (due )?west\b/gi, 'W'],
];

/** Abbreviations naturalists use: "NB", "SB quickly", "WNW bound", "SE bound", "trend NW". Case-sensitive. */
const ABBREV = /\b(NNE|NNW|ENE|ESE|SSE|SSW|WSW|WNW|NE|NW|SE|SW|N|S|E|W)(?:B\b|\s?bound\b)|\b(?:trend(?:ing|s)?|head(?:ing|ed|s)?)\s+(NNE|NNW|ENE|ESE|SSE|SSW|WSW|WNW|NE|NW|SE|SW|N|S|E|W)\b/g;
const POINT_DEG: Record<string, number> = {
  N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5,
  S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5,
};
const EIGHT: Direction[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** Direction of travel, only when the text states one. The last stated direction wins ("milling, then southbound"). */
export function directionFrom(text: string): Direction {
  let best: { dir: Direction; at: number } | null = null;
  const consider = (dir: Direction, at: number) => {
    // "trend NW after milling": the milling is history, the heading is current.
    if (dir === 'milling' && /\bafter\s+(\w+\/)?$/i.test(text.slice(Math.max(0, at - 16), at))) return;
    if (!best || at > best.at) best = { dir, at };
  };
  for (const [re, dir] of DIR_WORDS) {
    for (const m of text.matchAll(new RegExp(re.source, 'gi'))) consider(dir, m.index ?? 0);
  }
  for (const m of text.matchAll(ABBREV)) {
    const p = m[1] ?? m[2];
    consider(EIGHT[Math.round(POINT_DEG[p] / 45) % 8], m.index ?? 0);
  }
  return (best as { dir: Direction } | null)?.dir ?? 'unknown';
}

/**
 * Identified animals, when the reporter names them: Bigg's matrilines
 * ("T37As", "T99C" → T37, T99) or Southern Resident pods ("J pod" → J).
 * Used to link reports of the same animals; never inferred from proximity.
 */
const stripMinus = (text: string) => text.replace(/\bminus\s+[^,;.]*?(?=,|;|\.|$| (?:SB|NB|EB|WB)\b)/gi, '');

export function identifiedUnits(text: string): string[] {
  const t = stripMinus(text);
  const units = new Set<string>();
  for (const m of t.matchAll(/\bT(\d{1,3})[A-Z]?\d?s?\b/g)) units.add(`T${m[1]}`);
  for (const m of t.matchAll(/\b([JKL])[- ]?pod\b|\b([JKL])(\d{1,3})\b|\b([JKL])'?s\b(?= (?:and|&|\+|with|plus|pod|orcas|whales))/gi)) {
    units.add((m[1] ?? m[2] ?? m[4]).toUpperCase());
  }
  return [...units].sort();
}

/** Population and pod, only when stated by the type or the text. */
/**
 * Population and pod, only when stated by the type or the text.
 * "Resident" alone counts as Southern Resident only south of 49°N; further
 * north it could be Northern Residents, which Orkin does not model.
 * Offshore orcas are a third population Orkin does not model either: they
 * stay "unknown", labelled Offshore.
 */
export function populationFrom(type: string, text: string, lat?: number): { population: Population; podLabel: string | null } {
  const t = `${type} ${text}`;
  const tIds = () => [...new Set([...stripMinus(t).matchAll(/\bT\d{1,3}[A-Z]?\d?s?\b/g)].map((m) => m[0]))].slice(0, 3).join(', ') || null;
  // a specific record type outranks words in the comment
  if (/bigg|transient/i.test(type)) return { population: 'biggs', podLabel: tIds() };
  if (/southern resident/i.test(type)) {
    const pods = identifiedUnits(t).filter((u) => /^[JKL]$/.test(u));
    return { population: 'southern-resident', podLabel: pods.length ? pods.map((p) => `${p} pod`).join(' & ') : null };
  }
  if (/\boffshores?\b/i.test(t)) return { population: 'unknown', podLabel: 'Offshore' };
  const units = identifiedUnits(t);
  const pods = units.filter((u) => /^[JKL]$/.test(u));
  if (pods.length) return { population: 'southern-resident', podLabel: pods.map((p) => `${p} pod`).join(' & ') };
  if (/southern resident|\bsrkws?\b/i.test(t)) return { population: 'southern-resident', podLabel: null };
  if (/\bresidents?\b/i.test(t) && !/northern resident/i.test(t) && (lat === undefined || lat < 49)) return { population: 'southern-resident', podLabel: null };
  const ts = units.filter((u) => u.startsWith('T'));
  if (ts.length) {
    return { population: 'biggs', podLabel: tIds() };
  }
  if (/bigg'?s|bigg’s|transient/i.test(t)) return { population: 'biggs', podLabel: null };
  return { population: 'unknown', podLabel: null };
}

function precisionFrom(text: string): { p: LocationPrecision; r: number; sourceType: SourceType } {
  if (/hydrophone|calls (heard|audible)|audible on/i.test(text)) return { p: 'acoustic-range', r: 5000, sourceType: 'hydrophone' };
  if (/approximate|approx\.?|general area|somewhere|in the distance|far off|distant/i.test(text)) return { p: 'general-area', r: 3000, sourceType: 'community' };
  return { p: 'approximate', r: 1000, sourceType: 'community' };
}

function countFrom(n: unknown, text: string): { min: number; max: number } | null {
  const v = typeof n === 'string' ? parseInt(n, 10) : typeof n === 'number' ? n : NaN;
  if (!Number.isFinite(v) || v <= 0) return null;
  if (/numbers? (and location )?approximate|at least|\d+\+/i.test(text)) return { min: v, max: Math.round(v * 1.5) + 1 };
  return { min: v, max: v };
}

const iso = (ms: number) => new Date(ms).toISOString();

/** Normalize one Acartia record; null when it is not an orca or is unusable. */
export function normalizeAcartia(r: AcartiaRecord): SightingReport | null {
  if (!isOrca(r)) return null;
  const lat = Number(r.latitude);
  const lon = Number(r.longitude);
  const observed = parseAcartiaTime(r.created);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(observed)) return null;
  if (Math.abs(lat) < 1 && Math.abs(lon) < 1) return null; // 0,0 placeholder
  const added = parseAcartiaTime(r.ssemmi_date_added);
  const { contributor, text } = splitComment(r.data_source_comments);
  const excerpt = stripObserverNames(text);
  const { population, podLabel } = populationFrom(r.type ?? '', excerpt, lat);
  const { p, r: radius, sourceType } = precisionFrom(excerpt);
  const ref = String(r.ssemmi_id ?? r.entry_id ?? `${r.created}@${lat},${lon}`);
  return {
    id: `acartia:${r.entry_id ?? ref}`,
    observedAt: iso(observed),
    reportedAt: iso(Number.isFinite(added) && added >= observed ? added : observed),
    sourceType,
    sourceName: contributor ?? r.data_source_entity ?? 'Acartia contributor',
    sourceReference: ref,
    population,
    groupId: null,
    podLabel,
    animalCount: countFrom(r.no_sighted, excerpt),
    latitude: lat,
    longitude: lon,
    locationLabel: placeLabel(lat, lon),
    regionId: regionFor(lat, lon),
    locationPrecision: p,
    precisionRadiusM: radius,
    direction: directionFrom(excerpt),
    verificationStatus: 'unverified',
    excerpt: excerpt || `${r.type ?? 'Orca'} reported.`,
    duplicateClusterId: null,
    relatedReportIds: [],
    sourceUrl: null,
    isSimulated: false,
  };
}

/**
 * Cluster reports that describe the same observation: within 10 minutes and
 * 1.5 km of each other, and either from different contributors or with the
 * same text (a repost). Sequential updates from one network stay separate
 * observations. Clusters spanning contributors count as corroborated.
 * Never assigns a groupId.
 */
export function clusterDuplicates(reports: SightingReport[]): SightingReport[] {
  const sorted = [...reports].sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt));
  const clusterOf = new Map<string, string>();
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i];
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (Date.parse(b.observedAt) - Date.parse(a.observedAt) > 10 * 60_000) break;
      if (distanceM(a.latitude, a.longitude, b.latitude, b.longitude) > 1500) continue;
      if (a.sourceName === b.sourceName && a.excerpt !== b.excerpt) continue;
      const k = clusterOf.get(a.id) ?? a.id;
      clusterOf.set(a.id, k);
      clusterOf.set(b.id, k);
    }
  }
  const members = new Map<string, SightingReport[]>();
  for (const r of sorted) {
    const k = clusterOf.get(r.id);
    if (k) members.set(k, [...(members.get(k) ?? []), r]);
  }
  return sorted.map((r) => {
    const k = clusterOf.get(r.id);
    if (!k) return r;
    const list = members.get(k)!;
    const sources = new Set(list.map((x) => x.sourceName));
    return {
      ...r,
      duplicateClusterId: `acartia-cluster:${k}`,
      relatedReportIds: list.filter((x) => x.id !== r.id).map((x) => x.id),
      verificationStatus: sources.size > 1 ? 'corroborated' : r.verificationStatus,
    };
  });
}

/**
 * Link reports that name the same animals (overlapping identified units,
 * same population, at most 12 h apart) under one groupId. This uses the
 * reporters' identifications only; unidentified reports are never linked.
 */
export function linkIdentified(reports: SightingReport[]): SightingReport[] {
  const sorted = [...reports].sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt));
  const parent = new Map<string, string>();
  const find = (x: string): string => { const p = parent.get(x) ?? x; if (p === x) return x; const r = find(p); parent.set(x, r); return r; };
  const unitsOf = new Map(sorted.map((r) => [r.id, identifiedUnits(r.excerpt)]));
  const last = new Map<string, SightingReport>(); // unit → latest report naming it
  for (const r of sorted) {
    for (const u of unitsOf.get(r.id)!) {
      const prev = last.get(u);
      if (prev && prev.population === r.population && Date.parse(r.observedAt) - Date.parse(prev.observedAt) <= 12 * 3_600_000) {
        parent.set(find(r.id), find(prev.id));
      }
      last.set(u, r);
    }
  }
  return sorted.map((r) => {
    if (!unitsOf.get(r.id)!.length) return r;
    return { ...r, groupId: `acartia-group:${find(r.id)}` };
  });
}

/** Full pipeline for a raw /sightings/current response. */
export function normalizeAcartiaResponse(raw: unknown): SightingReport[] {
  if (!Array.isArray(raw)) throw new Error('Acartia response was not a list');
  const seen = new Set<string>();
  const out: SightingReport[] = [];
  for (const rec of raw as AcartiaRecord[]) {
    if (!rec || typeof rec !== 'object') continue;
    const n = normalizeAcartia(rec);
    if (!n || seen.has(n.id)) continue;
    seen.add(n.id);
    out.push(n);
  }
  return linkIdentified(clusterDuplicates(out));
}
