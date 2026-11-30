/**
 * Reference geography for the Orkin study area.
 * Coordinates are real WGS84 positions (approximate to ~100 m).
 * Water-route nodes sit mid-channel and are verified against an
 * OpenStreetMap-derived water outline by `npm run check:data`.
 */
import type { RegionId } from './types';

export interface Region {
  id: RegionId;
  name: string;
  short: string;
  /** [west, south, east, north] */
  bounds: [number, number, number, number];
  center: [number, number];
  zoom: number;
}

export const REGIONS: Region[] = [
  { id: 'strait', name: 'Strait of Juan de Fuca', short: 'Strait', bounds: [-124.75, 48.0, -122.86, 48.4], center: [-123.4, 48.2], zoom: 8.6 },
  { id: 'san-juans', name: 'San Juan Islands', short: 'San Juans', bounds: [-123.3, 48.38, -122.7, 48.8], center: [-123.02, 48.56], zoom: 9.6 },
  { id: 'possession', name: 'Possession Sound & Saratoga Passage', short: 'Possession', bounds: [-122.6, 47.88, -122.2, 48.3], center: [-122.4, 48.05], zoom: 10 },
  { id: 'admiralty', name: 'Admiralty Inlet', short: 'Admiralty', bounds: [-122.85, 47.9, -122.5, 48.22], center: [-122.66, 48.06], zoom: 10.2 },
  { id: 'central-sound', name: 'Central Puget Sound', short: 'Central Sound', bounds: [-122.6, 47.68, -122.35, 47.92], center: [-122.47, 47.8], zoom: 10.4 },
  { id: 'seattle', name: 'Seattle & West Seattle', short: 'Seattle', bounds: [-122.5, 47.5, -122.33, 47.7], center: [-122.42, 47.6], zoom: 10.9 },
  { id: 'vashon', name: 'Vashon Island & Tahlequah', short: 'Vashon', bounds: [-122.58, 47.33, -122.33, 47.52], center: [-122.46, 47.42], zoom: 10.6 },
  { id: 'dalco', name: 'Dalco Passage', short: 'Dalco', bounds: [-122.56, 47.305, -122.44, 47.345], center: [-122.505, 47.322], zoom: 12.2 },
  { id: 'tacoma', name: 'Tacoma & Point Defiance', short: 'Tacoma', bounds: [-122.6, 47.24, -122.4, 47.32], center: [-122.5, 47.29], zoom: 11.4 },
  { id: 'south-sound', name: 'South Puget Sound', short: 'South Sound', bounds: [-123.1, 47.0, -122.5, 47.27], center: [-122.75, 47.17], zoom: 9.8 },
];

/**
 * Region for a position: the smallest region whose bounds contain it, or the
 * region with the nearest center when none does (live reports can come from
 * anywhere on the coast).
 */
export function regionFor(lat: number, lon: number): RegionId {
  const inside = REGIONS.filter((r) => lon >= r.bounds[0] && lon <= r.bounds[2] && lat >= r.bounds[1] && lat <= r.bounds[3]);
  const area = (r: Region) => (r.bounds[2] - r.bounds[0]) * (r.bounds[3] - r.bounds[1]);
  if (inside.length) return inside.sort((a, b) => area(a) - area(b))[0].id;
  const d = (r: Region) => (r.center[0] - lon) ** 2 * Math.cos((lat * Math.PI) / 180) ** 2 + (r.center[1] - lat) ** 2;
  return [...REGIONS].sort((a, b) => d(a) - d(b))[0].id;
}

export const REGION_BY_ID = Object.fromEntries(REGIONS.map((r) => [r.id, r])) as Record<RegionId, Region>;

/** Whole study area: Tacoma Narrows to Boundary Pass. */
export const STUDY_BOUNDS: [number, number, number, number] = [-123.35, 47.22, -122.25, 48.8];

/** Labelled reference places (real locations, shown in fallback views). */
export const PLACES: { name: string; lon: number; lat: number; kind: 'city' | 'shore' }[] = [
  { name: 'Tacoma', lon: -122.444, lat: 47.253, kind: 'city' },
  { name: 'Point Defiance', lon: -122.535, lat: 47.312, kind: 'shore' },
  { name: 'Tahlequah', lon: -122.507, lat: 47.333, kind: 'shore' },
  { name: 'Vashon', lon: -122.46, lat: 47.447, kind: 'shore' },
  { name: 'Point Robinson', lon: -122.375, lat: 47.388, kind: 'shore' },
  { name: 'Seattle', lon: -122.335, lat: 47.606, kind: 'city' },
  { name: 'Alki Point', lon: -122.42, lat: 47.576, kind: 'shore' },
  { name: 'Edmonds', lon: -122.383, lat: 47.811, kind: 'city' },
  { name: 'Port Townsend', lon: -122.76, lat: 48.117, kind: 'city' },
  { name: 'Friday Harbor', lon: -123.013, lat: 48.535, kind: 'city' },
  { name: 'Lime Kiln Point', lon: -123.152, lat: 48.516, kind: 'shore' },
];

/**
 * Mid-channel waypoints. Inferred connections between observations of the
 * same group are routed along these so lines stay over water. They are a
 * coarse corridor, not a swimming track.
 */
export const WATER_NODES: Record<string, [number, number]> = {
  narrowsS: [-122.553, 47.262],
  narrowsN: [-122.542, 47.295],
  gigEntrance: [-122.558, 47.318],
  dalcoW: [-122.545, 47.326],
  dalco: [-122.51, 47.325],
  dalcoE: [-122.47, 47.322],
  commencement: [-122.45, 47.285],
  eastPassS: [-122.42, 47.345],
  eastPass: [-122.36, 47.375],
  robinson: [-122.352, 47.39],
  eastPassN: [-122.39, 47.43],
  desMoines: [-122.405, 47.48],
  colvosS: [-122.54, 47.36],
  colvos: [-122.53, 47.43],
  colvosN: [-122.49, 47.505],
  vashonTip: [-122.47, 47.518],
  vashonN: [-122.44, 47.522],
  fauntleroy: [-122.415, 47.535],
  alki: [-122.44, 47.58],
  elliott: [-122.37, 47.605],
  shilshole: [-122.45, 47.67],
  centralS: [-122.45, 47.74],
  kingston: [-122.45, 47.8],
  noPoint: [-122.5, 47.9],
  admiraltyS: [-122.57, 47.97],
  admiralty: [-122.63, 48.05],
  admiraltyN: [-122.7, 48.14],
  straitE: [-122.8, 48.25],
  rosarioS: [-122.76, 48.42],
  rosarioMid: [-122.735, 48.52],
  rosarioN: [-122.765, 48.6],
  straitMid: [-122.95, 48.33],
  haroS: [-123.08, 48.42],
  limeKiln: [-123.175, 48.515],
  haroN: [-123.235, 48.6],
  haroNN: [-123.262, 48.67],
  turnPoint: [-123.24, 48.705],
  boundaryPass: [-123.12, 48.725],
};

export const WATER_EDGES: [string, string][] = [
  ['narrowsS', 'narrowsN'],
  ['narrowsN', 'gigEntrance'],
  ['gigEntrance', 'dalcoW'],
  ['dalcoW', 'dalco'],
  ['dalco', 'dalcoE'],
  ['dalcoE', 'commencement'],
  ['dalcoE', 'eastPassS'],
  ['eastPassS', 'eastPass'],
  ['eastPass', 'robinson'],
  ['robinson', 'eastPassN'],
  ['eastPassN', 'desMoines'],
  ['desMoines', 'vashonN'],
  ['dalcoW', 'colvosS'],
  ['colvosS', 'colvos'],
  ['colvos', 'colvosN'],
  ['colvosN', 'vashonTip'],
  ['vashonTip', 'vashonN'],
  ['vashonN', 'fauntleroy'],
  ['vashonN', 'alki'],
  ['fauntleroy', 'alki'],
  ['alki', 'elliott'],
  ['alki', 'shilshole'],
  ['shilshole', 'centralS'],
  ['centralS', 'kingston'],
  ['kingston', 'noPoint'],
  ['noPoint', 'admiraltyS'],
  ['admiraltyS', 'admiralty'],
  ['admiralty', 'admiraltyN'],
  ['admiraltyN', 'straitE'],
  ['straitE', 'rosarioS'],
  ['rosarioS', 'rosarioMid'],
  ['rosarioMid', 'rosarioN'],
  ['straitE', 'straitMid'],
  ['straitMid', 'haroS'],
  ['haroS', 'limeKiln'],
  ['limeKiln', 'haroN'],
  ['haroN', 'haroNN'],
  ['haroNN', 'turnPoint'],
  ['turnPoint', 'boundaryPass'],
];
