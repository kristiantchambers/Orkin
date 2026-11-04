// Bakes what "where to go" and the landmark strip need, from data already in
// the repo (data/salish-relief.png: Terrain Tiles elevation + OSM sea mask).
// No network needed.
//
// Outputs
//   public/geo/water-mask.bin   1 bit per relief cell (1 = sea), row-major from the north-west corner
//   public/geo/water-mask.json  grid metadata
//   public/beaches/index.json   every beach + the distance to the first land along each 1° bearing
//   public/beaches/<id>.json    the beach's skyline: highest land angle every 0.5° and its distance
//
// Run: npm run build:sightlines
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { PNG } from 'pngjs';

const meta = JSON.parse(readFileSync(new URL('../data/salish-relief.json', import.meta.url)));
const src = PNG.sync.read(readFileSync(new URL('../data/salish-relief.png', import.meta.url)));
const { beaches } = JSON.parse(readFileSync(new URL('../src/data/beaches.json', import.meta.url)));
const [W0, S0, E0, N0] = meta.bbox;
const W = src.width, H = src.height;

const heightAt = new Float32Array(W * H);
const sea = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) {
  const r = src.data[i * 4], g = src.data[i * 4 + 1], b = src.data[i * 4 + 2];
  heightAt[i] = (r * 256 + g) / 8 - 400;
  sea[i] = b === 255 ? 1 : 0;
}

// ---- water mask ------------------------------------------------------------
const bits = new Uint8Array(Math.ceil((W * H) / 8));
for (let i = 0; i < W * H; i++) if (sea[i]) bits[i >> 3] |= 1 << (i & 7);
mkdirSync(new URL('../public/geo/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/geo/water-mask.bin', import.meta.url), bits);
writeFileSync(
  new URL('../public/geo/water-mask.json', import.meta.url),
  JSON.stringify({ bbox: meta.bbox, width: W, height: H, encoding: 'bit i = row*width+col, LSB first; 1 = sea; row 0 is north', attribution: meta.attribution }, null, 1),
);

// ---- sampling --------------------------------------------------------------
const R = 6_371_008.8, RAD = Math.PI / 180, K = 0.13;
function cell(lat, lon) {
  const x = Math.floor(((lon - W0) / (E0 - W0)) * W);
  const y = Math.floor(((N0 - lat) / (N0 - S0)) * H);
  if (x < 0 || y < 0 || x >= W || y >= H) return -1;
  return y * W + x;
}
function destination(lat, lon, bearing, d) {
  const dd = d / R, b = bearing * RAD, p1 = lat * RAD, l1 = lon * RAD;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(dd) + Math.cos(p1) * Math.sin(dd) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(dd) * Math.cos(p1), Math.cos(dd) - Math.sin(p1) * Math.sin(p2));
  return [p2 / RAD, l2 / RAD];
}
const drop = (d) => ((d * d) / (2 * R)) * (1 - K);

const STEP = 60; // m along each ray
const MAX = 60_000; // m
const SKIP_SHORE = 350; // m of the beach's own point/shore that never blocks the view
mkdirSync(new URL('../public/beaches/', import.meta.url), { recursive: true });

const index = [];
for (const b of beaches) {
  // The relief grid is ~190 m, so a beach cell often averages in the bluff
  // behind it. Standing on a beach next to the sea, the eye is ~2 m up; only
  // points with no sea cell within ~250 m use the (lowest) ground nearby.
  let nearSea = false, lowest = Infinity;
  for (let dy = -250; dy <= 250; dy += 125) for (let dx = -250; dx <= 250; dx += 125) {
    const [la, lo] = destination(...destination(b.lat, b.lon, 0, dy), 90, dx);
    const k = cell(la, lo);
    if (k < 0) continue;
    if (sea[k]) nearSea = true; else lowest = Math.min(lowest, Math.max(0, heightAt[k]));
  }
  const eye = (nearSea ? 0 : Math.min(lowest, 30)) + 2;
  const firstLand = new Array(360).fill(0);
  const skyDeg = new Array(720).fill(-90);
  const skyKm = new Array(720).fill(0);
  let seaRays = 0;
  for (let i = 0; i < 720; i++) {
    const az = i / 2;
    let seenWater = false, landAt = 0, maxA = -90, maxD = 0;
    for (let d = STEP; d <= MAX; d += STEP) {
      const [la, lo] = destination(b.lat, b.lon, az, d);
      const k = cell(la, lo);
      if (k < 0) break;
      const isSea = sea[k] === 1;
      const h = isSea ? 0 : Math.max(0, heightAt[k]);
      if (isSea) seenWater = true;
      else if (!landAt && (seenWater || d > SKIP_SHORE) && h > 1) {
        // the first land beyond our own shore ends the visible water on this bearing
        if (seenWater || d > SKIP_SHORE) landAt = d;
      }
      if (!isSea && d > SKIP_SHORE) {
        const a = Math.atan2(h - eye - drop(d), d) / RAD;
        if (a > maxA) { maxA = a; maxD = d; }
      }
    }
    if (!seenWater) landAt = 0; // looking inland
    else if (!landAt) landAt = MAX; // open water to the edge of the data
    skyDeg[i] = Math.round(maxA * 100) / 100;
    skyKm[i] = Math.round(maxD / 100) / 10;
    if (i % 2 === 0) {
      firstLand[i / 2] = Math.round(landAt / 10) * 10;
      if (landAt > 1000) seaRays++;
    }
  }
  index.push({ ...b, eyeM: Math.round(eye * 10) / 10, firstLandM: firstLand });
  writeFileSync(
    new URL(`../public/beaches/${b.id}.json`, import.meta.url),
    JSON.stringify({ id: b.id, step: 0.5, skyDeg, skyKm }),
  );
  console.log(`${b.id.padEnd(18)} eye ${eye.toFixed(1)} m · open water on ${seaRays}° of bearing`);
}
writeFileSync(
  new URL('../public/beaches/index.json', import.meta.url),
  JSON.stringify({ attribution: meta.attribution, note: 'firstLandM[b] = metres to the first land along bearing b (0 = looking inland).', beaches: index }),
);
