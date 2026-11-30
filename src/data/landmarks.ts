/**
 * Named reference points around the Salish Sea.
 *
 * Used for two things:
 *  - plain-language location labels for live reports ("2 km NE of Bush Point"),
 *  - the labelled landmarks on a beach's landmark strip ("just left of
 *    Vashon's north end").
 *
 * Positions are real WGS84 coordinates, hand-entered and approximate to a few
 * hundred metres. Peaks carry a summit elevation so the strip can place them
 * above the horizon.
 */
export type LandmarkKind = 'shore' | 'island' | 'city' | 'peak' | 'structure';

export interface Landmark {
  id: string;
  name: string;
  /** Short form for tight labels. */
  short?: string;
  lat: number;
  lon: number;
  kind: LandmarkKind;
  /** Summit / top elevation in metres (peaks and tall structures). */
  elevM?: number;
}

export const LANDMARKS: Landmark[] = [
  // South Sound & Tacoma
  { id: 'narrows-bridge', name: 'Tacoma Narrows Bridge', short: 'Narrows Bridge', lat: 47.268, lon: -122.551, kind: 'structure', elevM: 155 },
  { id: 'point-defiance', name: 'Point Defiance', lat: 47.312, lon: -122.535, kind: 'shore' },
  { id: 'owen-beach', name: 'Owen Beach', lat: 47.314, lon: -122.53, kind: 'shore' },
  { id: 'gig-harbor', name: 'Gig Harbor', lat: 47.329, lon: -122.58, kind: 'city' },
  { id: 'commencement-bay', name: 'Commencement Bay', lat: 47.282, lon: -122.43, kind: 'shore' },
  { id: 'browns-point', name: 'Browns Point', lat: 47.306, lon: -122.444, kind: 'shore' },
  { id: 'dash-point', name: 'Dash Point', lat: 47.32, lon: -122.415, kind: 'shore' },
  { id: 'redondo', name: 'Redondo', lat: 47.348, lon: -122.324, kind: 'shore' },
  { id: 'des-moines', name: 'Des Moines', lat: 47.402, lon: -122.33, kind: 'city' },
  // Vashon & Maury
  { id: 'tahlequah', name: 'Tahlequah', lat: 47.333, lon: -122.507, kind: 'shore' },
  { id: 'point-dalco', name: 'Point Dalco', lat: 47.331, lon: -122.52, kind: 'shore' },
  { id: 'point-robinson', name: 'Point Robinson', lat: 47.388, lon: -122.375, kind: 'shore' },
  { id: 'maury', name: 'Maury Island', lat: 47.375, lon: -122.43, kind: 'island' },
  { id: 'vashon-north', name: 'north end of Vashon', short: 'N Vashon', lat: 47.508, lon: -122.462, kind: 'island' },
  { id: 'olalla', name: 'Olalla', lat: 47.425, lon: -122.552, kind: 'shore' },
  // West Seattle & Kitsap
  { id: 'three-tree', name: 'Three Tree Point', lat: 47.45, lon: -122.383, kind: 'shore' },
  { id: 'fauntleroy', name: 'Fauntleroy ferry dock', short: 'Fauntleroy', lat: 47.523, lon: -122.396, kind: 'structure' },
  { id: 'lincoln-park', name: 'Lincoln Park', lat: 47.531, lon: -122.397, kind: 'shore' },
  { id: 'southworth', name: 'Southworth', lat: 47.513, lon: -122.5, kind: 'shore' },
  { id: 'blake', name: 'Blake Island', lat: 47.54, lon: -122.49, kind: 'island' },
  { id: 'manchester', name: 'Manchester', lat: 47.555, lon: -122.545, kind: 'shore' },
  { id: 'restoration', name: 'Restoration Point', lat: 47.585, lon: -122.485, kind: 'shore' },
  { id: 'alki', name: 'Alki Point', lat: 47.576, lon: -122.42, kind: 'shore' },
  { id: 'duwamish-head', name: 'Duwamish Head', lat: 47.594, lon: -122.387, kind: 'shore' },
  { id: 'space-needle', name: 'Space Needle', lat: 47.6205, lon: -122.3493, kind: 'structure', elevM: 220 },
  { id: 'eagle-harbor', name: 'Eagle Harbor', lat: 47.62, lon: -122.51, kind: 'shore' },
  { id: 'west-point', name: 'West Point (Discovery Park)', short: 'West Point', lat: 47.662, lon: -122.435, kind: 'shore' },
  { id: 'golden-gardens', name: 'Golden Gardens', lat: 47.692, lon: -122.403, kind: 'shore' },
  { id: 'fay-bainbridge', name: 'Fay Bainbridge', lat: 47.703, lon: -122.508, kind: 'shore' },
  { id: 'richmond-beach', name: 'Richmond Beach', lat: 47.766, lon: -122.386, kind: 'shore' },
  { id: 'kingston', name: 'Kingston', lat: 47.796, lon: -122.497, kind: 'city' },
  { id: 'edmonds', name: 'Edmonds', lat: 47.811, lon: -122.383, kind: 'city' },
  { id: 'apple-cove', name: 'Apple Cove Point', lat: 47.815, lon: -122.48, kind: 'shore' },
  // North Sound, Whidbey, Admiralty
  { id: 'point-no-point', name: 'Point No Point', lat: 47.912, lon: -122.527, kind: 'shore' },
  { id: 'hansville', name: 'Hansville', lat: 47.918, lon: -122.548, kind: 'shore' },
  { id: 'foulweather', name: 'Foulweather Bluff', lat: 47.93, lon: -122.61, kind: 'shore' },
  { id: 'possession-point', name: 'Possession Point', lat: 47.902, lon: -122.381, kind: 'shore' },
  { id: 'mukilteo', name: 'Mukilteo', lat: 47.948, lon: -122.305, kind: 'city' },
  { id: 'clinton', name: 'Clinton', lat: 47.975, lon: -122.352, kind: 'shore' },
  { id: 'double-bluff', name: 'Double Bluff', lat: 47.98, lon: -122.51, kind: 'shore' },
  { id: 'everett', name: 'Everett', lat: 47.98, lon: -122.225, kind: 'city' },
  { id: 'hat-island', name: 'Hat Island', lat: 48.02, lon: -122.33, kind: 'island' },
  { id: 'mutiny-bay', name: 'Mutiny Bay', lat: 47.998, lon: -122.56, kind: 'shore' },
  { id: 'bush-point', name: 'Bush Point', lat: 48.032, lon: -122.607, kind: 'shore' },
  { id: 'lagoon-point', name: 'Lagoon Point', lat: 48.075, lon: -122.613, kind: 'shore' },
  { id: 'port-ludlow', name: 'Port Ludlow', lat: 47.925, lon: -122.685, kind: 'shore' },
  { id: 'hood-canal-bridge', name: 'Hood Canal Bridge', short: 'Hood Canal Br.', lat: 47.86, lon: -122.627, kind: 'structure' },
  { id: 'indian-island', name: 'Indian Island', lat: 48.05, lon: -122.72, kind: 'island' },
  { id: 'langley', name: 'Langley', lat: 48.04, lon: -122.406, kind: 'city' },
  { id: 'camano', name: 'Camano Island', lat: 48.122, lon: -122.49, kind: 'island' },
  { id: 'marrowstone', name: 'Marrowstone Point', lat: 48.102, lon: -122.69, kind: 'shore' },
  { id: 'port-townsend', name: 'Port Townsend', lat: 48.117, lon: -122.76, kind: 'city' },
  { id: 'point-wilson', name: 'Point Wilson', lat: 48.144, lon: -122.755, kind: 'shore' },
  { id: 'admiralty-head', name: 'Admiralty Head', lat: 48.158, lon: -122.68, kind: 'shore' },
  { id: 'coupeville', name: 'Coupeville', lat: 48.22, lon: -122.686, kind: 'city' },
  { id: 'deception-pass', name: 'Deception Pass', lat: 48.405, lon: -122.645, kind: 'shore' },
  { id: 'anacortes', name: 'Anacortes', lat: 48.51, lon: -122.61, kind: 'city' },
  // Strait & San Juans
  { id: 'dungeness', name: 'Dungeness Spit', lat: 48.18, lon: -123.11, kind: 'shore' },
  { id: 'port-angeles', name: 'Port Angeles', lat: 48.12, lon: -123.43, kind: 'city' },
  { id: 'victoria', name: 'Victoria', lat: 48.42, lon: -123.37, kind: 'city' },
  { id: 'cattle-point', name: 'Cattle Point', lat: 48.45, lon: -122.96, kind: 'shore' },
  { id: 'false-bay', name: 'False Bay', lat: 48.48, lon: -123.07, kind: 'shore' },
  { id: 'lime-kiln', name: 'Lime Kiln Point', lat: 48.516, lon: -123.152, kind: 'shore' },
  { id: 'friday-harbor', name: 'Friday Harbor', lat: 48.535, lon: -123.013, kind: 'city' },
  { id: 'county-park', name: 'San Juan County Park', short: 'County Park', lat: 48.546, lon: -123.161, kind: 'shore' },
  { id: 'roche-harbor', name: 'Roche Harbor', lat: 48.61, lon: -123.155, kind: 'shore' },
  { id: 'sidney', name: 'Sidney', lat: 48.65, lon: -123.4, kind: 'city' },
  { id: 'turn-point', name: 'Turn Point', lat: 48.689, lon: -123.237, kind: 'shore' },
  // Peaks (seen from many beaches)
  { id: 'rainier', name: 'Mount Rainier', short: 'Rainier', lat: 46.853, lon: -121.76, kind: 'peak', elevM: 4392 },
  { id: 'baker', name: 'Mount Baker', short: 'Baker', lat: 48.777, lon: -121.813, kind: 'peak', elevM: 3286 },
  { id: 'constance', name: 'Mount Constance', short: 'Constance', lat: 47.772, lon: -123.128, kind: 'peak', elevM: 2378 },
  { id: 'brothers', name: 'The Brothers', lat: 47.65, lon: -123.133, kind: 'peak', elevM: 2092 },
];

/** Landmarks usable for naming a spot on the water (no peaks, no inland cities). */
export const SHORE_REFERENCES = LANDMARKS.filter((l) => l.kind !== 'peak');
