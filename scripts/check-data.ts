/**
 * Sanity checks for the simulated dataset:
 *  - every report location is over water (OSM-derived outline)
 *  - every inferred connection line stays over water
 *  - ids are unique, references resolve, timestamps are ordered
 *  - everything is flagged isSimulated
 * Run: npm run check:data
 */
import { SIMULATED_SIGHTINGS, SIMULATED_INCOMING } from '../src/data/mock/sightings.ts';
import { routeBetween } from '../src/lib/routing.ts';
import { STATIONS } from '../src/data/mock/stations.ts';
// @ts-ignore - plain JS helper
import { inWater } from './geo-check-lib.mjs';
import { readFileSync } from 'node:fs';

const all = [...SIMULATED_SIGHTINGS, ...SIMULATED_INCOMING];
const problems: string[] = [];
const ids = new Set<string>();
for (const r of all) {
  if (ids.has(r.id)) problems.push(`duplicate id ${r.id}`);
  ids.add(r.id);
  if (r.isSimulated !== true) problems.push(`${r.id} not flagged simulated`);
  if (new Date(r.reportedAt) < new Date(r.observedAt)) problems.push(`${r.id} reported before observed`);
  if (!inWater([r.longitude, r.latitude])) problems.push(`${r.id} location on land: ${r.locationLabel}`);
}
for (const r of all) for (const rel of r.relatedReportIds) if (!ids.has(rel)) problems.push(`${r.id} related id missing ${rel}`);
for (const s of STATIONS) if (!inWater([s.longitude, s.latitude])) problems.push(`station ${s.id} on land`);

// connections: consecutive independent observations per group
const groups = new Map<string, typeof all>();
for (const r of all) {
  if (!r.groupId || r.sourceType === 'social-repost') continue;
  groups.set(r.groupId, [...(groups.get(r.groupId) ?? []), r]);
}
let segments = 0;
for (const [g, list] of groups) {
  list.sort((a, b) => a.observedAt.localeCompare(b.observedAt));
  // every pair, because filters can hide intermediate observations
  for (let i = 1; i < list.length; i++) for (let k = 0; k < i; k++) {
    const path = routeBetween([list[k].longitude, list[k].latitude], [list[i].longitude, list[i].latitude]);
    for (let j = 1; j < path.length; j++) {
      segments++;
      const [a, b] = [path[j - 1], path[j]];
      for (let t = 0; t <= 1; t += 0.02) {
        const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        if (!inWater(p)) {
          problems.push(`${g}: ${list[k].id}→${list[i].id} crosses land near ${p[1].toFixed(4)}, ${p[0].toFixed(4)}`);
          break;
        }
      }
    }
  }
}
console.log(`${all.length} reports, ${groups.size} groups, ${segments} connection segments checked.`);

// ── beaches: at the water's edge, with open water in view ──
const { beaches } = JSON.parse(readFileSync(new URL('../src/data/beaches.json', import.meta.url), 'utf8')) as { beaches: { id: string; lat: number; lon: number }[] };
const baked = JSON.parse(readFileSync(new URL('../public/beaches/index.json', import.meta.url), 'utf8')) as { beaches: { id: string; firstLandM: number[] }[] };
for (const b of beaches) {
  let nearWater = false;
  for (let r = 0; r <= 300 && !nearWater; r += 50) {
    for (let a = 0; a < 360; a += 20) {
      if (inWater([b.lon + (r / 111_320 / Math.cos((b.lat * Math.PI) / 180)) * Math.sin((a * Math.PI) / 180), b.lat + (r / 111_320) * Math.cos((a * Math.PI) / 180)])) { nearWater = true; break; }
    }
  }
  if (!nearWater) problems.push(`beach ${b.id}: no water within 300 m of its position`);
  const bk = baked.beaches.find((x) => x.id === b.id);
  if (!bk) problems.push(`beach ${b.id}: not baked (run npm run build:sightlines)`);
  else if (bk.firstLandM.filter((d) => d >= 1000).length < 40) problems.push(`beach ${b.id}: less than 40° of open water in view`);
}
console.log(`${beaches.length} beaches checked.`);
if (problems.length) {
  console.error(problems.map((p) => ' ✗ ' + p).join('\n'));
  process.exit(1);
}
console.log('✓ all data checks passed');
