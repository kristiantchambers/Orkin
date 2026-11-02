// Bakes the Living Chart's cartography from the relief data already in the repo
// (data/salish-relief.png: Terrain Tiles elevation/bathymetry + OSM sea mask).
//   public/chart/wash.png          watercolour depth wash (transparent on land)
//   public/chart/isobaths.json     depth contours (10, 20, 50, 100, 200 m)
//   public/chart/contours.json     land contours (100–1500 m)
//   public/chart/soundings.json    sparse depth soundings in metres
// Run: npm run build:chart
import { PNG } from 'pngjs';
import { contours as d3contours } from 'd3-contour';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const meta = JSON.parse(readFileSync(new URL('../data/salish-relief.json', import.meta.url)));
const src = PNG.sync.read(readFileSync(new URL('../data/salish-relief.png', import.meta.url)));
const W = src.width, H = src.height;
const [west, south, east, north] = meta.bbox;
const h = new Float32Array(W * H), sea = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) {
  h[i] = (src.data[i * 4] * 256 + src.data[i * 4 + 1]) / 8 - 400;
  sea[i] = src.data[i * 4 + 2] > 127 ? 1 : 0;
}
const OUT = new URL('../public/chart/', import.meta.url);
mkdirSync(OUT, { recursive: true });

// smooth a copy for contouring (removes pixel stair-steps)
function blur(a, r) {
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0, n = 0;
    for (let k = -r; k <= r; k++) { const xx = Math.min(W - 1, Math.max(0, x + k)); s += a[y * W + xx]; n++; }
    t[y * W + x] = s / n;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0, n = 0;
    for (let k = -r; k <= r; k++) { const yy = Math.min(H - 1, Math.max(0, y + k)); s += t[yy * W + x]; n++; }
    o[y * W + x] = s / n;
  }
  return o;
}

const toLonLat = ([x, y]) => [+(west + (x / W) * (east - west)).toFixed(5), +(north - (y / H) * (north - south)).toFixed(5)];

function contourLines(values, thresholds, keep) {
  const gen = d3contours().size([W, H]).thresholds(thresholds).smooth(true);
  const out = [];
  for (const c of gen(Array.from(values))) {
    if (!keep(c.value)) continue;
    for (const poly of c.coordinates) for (const ring of poly) {
      if (ring.length < 12) continue;
      out.push({ type: 'Feature', properties: { value: c.value }, geometry: { type: 'LineString', coordinates: ring.filter((_, i) => i % 2 === 0).map(toLonLat) } });
    }
  }
  return { type: 'FeatureCollection', features: out };
}

// depth (positive metres) in sea, 0 on land
const depth = new Float32Array(W * H);
for (let i = 0; i < W * H; i++) depth[i] = sea[i] ? Math.max(0, -h[i]) : 0;
const dSmooth = blur(depth, 2);
const iso = contourLines(dSmooth, [10, 20, 50, 100, 200], () => true);
writeFileSync(new URL('isobaths.json', OUT), JSON.stringify(iso));

const land = new Float32Array(W * H);
for (let i = 0; i < W * H; i++) land[i] = sea[i] ? -50 : h[i];
const lSmooth = blur(land, 1);
const topo = contourLines(lSmooth, [100, 250, 500, 750, 1000, 1250, 1500, 1750, 2000], (v) => v > 0);
writeFileSync(new URL('contours.json', OUT), JSON.stringify(topo));

// coastline: contour of the softened sea mask, free of tile seams
const coast = contourLines(blur(Float32Array.from(sea), 1), [0.5], () => true);
writeFileSync(new URL('coast.json', OUT), JSON.stringify(coast));

// soundings: a sparse jittered grid of depths, away from the coast
const dist = new Float32Array(W * H).fill(1e9);
for (let i = 0; i < W * H; i++) if (!sea[i]) dist[i] = 0;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x;
  if (x > 0) dist[i] = Math.min(dist[i], dist[i - 1] + 1);
  if (y > 0) dist[i] = Math.min(dist[i], dist[i - W] + 1);
}
for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
  const i = y * W + x;
  if (x < W - 1) dist[i] = Math.min(dist[i], dist[i + 1] + 1);
  if (y < H - 1) dist[i] = Math.min(dist[i], dist[i + W] + 1);
}
let seed = 11;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const sounds = [];
const STEP = 14;
for (let y = STEP / 2; y < H; y += STEP) for (let x = STEP / 2; x < W; x += STEP) {
  const px = Math.round(x + (rand() - 0.5) * STEP * 0.8), py = Math.round(y + (rand() - 0.5) * STEP * 0.8);
  if (px < 0 || py < 0 || px >= W || py >= H) continue;
  const i = py * W + px;
  if (!sea[i] || dist[i] < 3 || depth[i] < 4) continue;
  sounds.push({ type: 'Feature', properties: { d: Math.round(depth[i]), rank: rand() }, geometry: { type: 'Point', coordinates: toLonLat([px + 0.5, py + 0.5]) } });
}
writeFileSync(new URL('soundings.json', OUT), JSON.stringify({ type: 'FeatureCollection', features: sounds }));

// watercolour wash at 2× resolution: depth tint, edge pooling, granulation, paper-soft coast
const S = 2, WW = W * S, HH = H * S;
const png = new PNG({ width: WW, height: HH });
const noise = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = noise(xi, yi), b = noise(xi + 1, yi), c = noise(xi, yi + 1), d = noise(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}
const sample = (arr, fx, fy) => {
  const x = Math.min(W - 1.001, Math.max(0, fx)), y = Math.min(H - 1.001, Math.max(0, fy));
  const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, i = y0 * W + x0;
  return (arr[i] * (1 - tx) + arr[i + 1] * tx) * (1 - ty) + (arr[i + W] * (1 - tx) + arr[i + W + 1] * tx) * ty;
};
const seaF = Float32Array.from(sea);
const seaSoft = blur(seaF, 1);
const shallow = [196, 220, 222], mid = [137, 178, 192], deep = [74, 112, 140];
for (let y = 0; y < HH; y++) for (let x = 0; x < WW; x++) {
  const fx = x / S - 0.25, fy = y / S - 0.25;
  const m = sample(seaSoft, fx, fy);
  const o = (y * WW + x) * 4;
  if (m < 0.02) { png.data[o + 3] = 0; continue; }
  const d = sample(dSmooth, fx, fy);
  const t = Math.min(1, Math.pow(d / 220, 0.55));
  const c = t < 0.5 ? shallow.map((s, k) => s + (mid[k] - s) * (t / 0.5)) : mid.map((s, k) => s + (deep[k] - s) * ((t - 0.5) / 0.5));
  const coastDist = sample(dist, fx, fy);
  const pool = Math.exp(-coastDist / 1.6) * 0.16; // pigment pooling along the coast
  const gran = (vnoise(x / 3.1, y / 3.1) - 0.5) * 0.09 + (vnoise(x / 23, y / 23) - 0.5) * 0.1;
  const k = 1 - pool + gran;
  png.data[o] = Math.max(0, Math.min(255, c[0] * k));
  png.data[o + 1] = Math.max(0, Math.min(255, c[1] * k));
  png.data[o + 2] = Math.max(0, Math.min(255, c[2] * k));
  const edge = Math.min(x, y, WW - 1 - x, HH - 1 - y);
  const feather = Math.min(1, edge / 70);
  png.data[o + 3] = Math.round(Math.min(1, m * 1.15) * 235 * feather * feather * (3 - 2 * feather));
}
writeFileSync(new URL('wash.png', OUT), PNG.sync.write(png));
writeFileSync(new URL('chart.json', OUT), JSON.stringify({ bbox: meta.bbox, attribution: meta.attribution, note: meta.note }));
console.log(`coast ${coast.features.length}, isobaths ${iso.features.length}, contours ${topo.features.length}, soundings ${sounds.length}, wash ${WW}x${HH}`);
