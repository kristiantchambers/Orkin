import { readFileSync } from 'node:fs';
const fc = JSON.parse(readFileSync(new URL('../src/data/offline/salish-water.json', import.meta.url)));
function inRing(pt, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
export function inWater(pt) {
  for (const f of fc.features) {
    const [outer, ...holes] = f.geometry.coordinates;
    if (inRing(pt, outer) && !holes.some((h) => inRing(pt, h))) return true;
  }
  return false;
}
