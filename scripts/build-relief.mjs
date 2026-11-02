// Bakes a small relief texture for the 3D diorama from public, key-free data:
//  - elevation & bathymetry: AWS Terrain Tiles (Terrarium encoding, Mapzen; sources include
//    SRTM, GMTED, ETOPO1 and NOAA coastal DEMs)
//  - coastline mask: the OSM-derived water outline in src/data/offline/salish-water.json
// Output: public/data/salish-relief.png (R,G = height, B = sea mask) + salish-relief.json (metadata).
// Run: npm run build:relief   (needs network once; the result is committed)
import { PNG } from 'pngjs';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const BBOX = { west: -123.45, south: 47.15, east: -122.15, north: 48.85 };
const W = 512;
const H = 1000;
const Z = 10;
const TILE = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

const n = 2 ** Z;
const lonToTX = (lon) => ((lon + 180) / 360) * n;
const latToTY = (lat) => {
  const r = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
};

const tx0 = Math.floor(lonToTX(BBOX.west)), tx1 = Math.floor(lonToTX(BBOX.east));
const ty0 = Math.floor(latToTY(BBOX.north)), ty1 = Math.floor(latToTY(BBOX.south));
const tiles = new Map();
for (let x = tx0; x <= tx1; x++) {
  for (let y = ty0; y <= ty1; y++) {
    const res = await fetch(TILE(Z, x, y));
    if (!res.ok) throw new Error(`tile ${x},${y}: ${res.status}`);
    tiles.set(`${x},${y}`, PNG.sync.read(Buffer.from(await res.arrayBuffer())));
  }
}
console.log(`fetched ${tiles.size} tiles`);

function heightAtTile(px, py) {
  // px, py in global tile-pixel space at zoom Z
  const tx = Math.floor(px / 256), ty = Math.floor(py / 256);
  const t = tiles.get(`${tx},${ty}`);
  if (!t) return 0;
  const ix = Math.min(255, Math.max(0, Math.floor(px - tx * 256)));
  const iy = Math.min(255, Math.max(0, Math.floor(py - ty * 256)));
  const i = (iy * 256 + ix) * 4;
  return t.data[i] * 256 + t.data[i + 1] + t.data[i + 2] / 256 - 32768;
}
function heightAt(lon, lat) {
  const px = lonToTX(lon) * 256 - 0.5, py = latToTY(lat) * 256 - 0.5;
  const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
  const a = heightAtTile(x0, y0), b = heightAtTile(x0 + 1, y0), c = heightAtTile(x0, y0 + 1), d = heightAtTile(x0 + 1, y0 + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

// sea mask by scanline-filling the OSM water polygons onto the output grid
const mask = new Uint8Array(W * H);
const water = JSON.parse(readFileSync(new URL('../src/data/offline/salish-water.json', import.meta.url)));
const toPX = (lon) => ((lon - BBOX.west) / (BBOX.east - BBOX.west)) * W;
const toPY = (lat) => ((BBOX.north - lat) / (BBOX.north - BBOX.south)) * H;
for (const f of water.features) {
  const rings = f.geometry.coordinates.map((r) => r.map(([lon, lat]) => [toPX(lon), toPY(lat)]));
  let minY = Infinity, maxY = -Infinity;
  for (const [, y] of rings[0]) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  for (let row = Math.max(0, Math.floor(minY)); row <= Math.min(H - 1, Math.ceil(maxY)); row++) {
    const yc = row + 0.5;
    const xs = [];
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > yc) !== (yj > yc)) xs.push(xi + ((yc - yi) * (xj - xi)) / (yj - yi));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.ceil(xs[k] - 0.5)), b = Math.min(W - 1, Math.floor(xs[k + 1] - 0.5));
      for (let x = a; x <= b; x++) mask[row * W + x] = 1;
    }
  }
}

// distance to shore (in pixels) for sea cells, by a two-pass chamfer transform
const dist = new Float32Array(W * H);
for (let i = 0; i < W * H; i++) dist[i] = mask[i] ? 1e9 : 0;
const D1 = 1, D2 = Math.SQRT2;
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const i = y * W + x; if (!dist[i]) continue;
  if (x > 0) dist[i] = Math.min(dist[i], dist[i - 1] + D1);
  if (y > 0) dist[i] = Math.min(dist[i], dist[i - W] + D1);
  if (x > 0 && y > 0) dist[i] = Math.min(dist[i], dist[i - W - 1] + D2);
  if (x < W - 1 && y > 0) dist[i] = Math.min(dist[i], dist[i - W + 1] + D2);
}
for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
  const i = y * W + x; if (!dist[i]) continue;
  if (x < W - 1) dist[i] = Math.min(dist[i], dist[i + 1] + D1);
  if (y < H - 1) dist[i] = Math.min(dist[i], dist[i + W] + D1);
  if (x < W - 1 && y < H - 1) dist[i] = Math.min(dist[i], dist[i + W + 1] + D2);
  if (x > 0 && y < H - 1) dist[i] = Math.min(dist[i], dist[i + W - 1] + D2);
}
const pxKm = ((BBOX.north - BBOX.south) * 111.32) / H;

// raw heights, then a vertical median on sea cells to remove a source seam artifact
const raw = new Float32Array(W * H);
for (let y = 0; y < H; y++) {
  const lat = BBOX.north - ((y + 0.5) / H) * (BBOX.north - BBOX.south);
  for (let x = 0; x < W; x++) raw[y * W + x] = heightAt(BBOX.west + ((x + 0.5) / W) * (BBOX.east - BBOX.west), lat);
}
const med = new Float32Array(raw);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (!mask[y * W + x]) continue;
  const v = [];
  for (let k = -4; k <= 4; k++) { const yy = Math.min(H - 1, Math.max(0, y + k)); v.push(raw[yy * W + x]); }
  v.sort((a, b) => a - b);
  med[y * W + x] = v[4];
}

// Sea cells without usable source bathymetry are inpainted from surrounding measured depths
// (Laplace relaxation, shore held at -2 m). Illustrative only; flagged in the metadata.
const hgt = new Float32Array(W * H);
const known = new Uint8Array(W * H);
let synthesized = 0;
for (let i = 0; i < W * H; i++) {
  const h = med[i];
  if (mask[i]) {
    if (h <= -12) { hgt[i] = h; known[i] = 1; }
    else { hgt[i] = -6 - Math.min(150, dist[i] * pxKm * 25); synthesized++; }
  } else { hgt[i] = Math.max(2, h); known[i] = 1; }
}
for (let it = 0; it < 900; it++) {
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (known[i]) continue;
    const nb = (j) => (mask[j] ? hgt[j] : -2);
    hgt[i] = (nb(i - 1) + nb(i + 1) + nb(i - W) + nb(i + W)) * 0.25;
  }
}

const png = new PNG({ width: W, height: H });
let minH = Infinity, maxH = -Infinity;
for (let i = 0; i < W * H; i++) {
  const sea = mask[i] === 1;
  let h = hgt[i];
  if (sea) h = Math.min(h, -4);
  minH = Math.min(minH, h); maxH = Math.max(maxH, h);
  const v = Math.max(0, Math.min(65535, Math.round((h + 400) * 8)));
  png.data[i * 4] = v >> 8;
  png.data[i * 4 + 1] = v & 255;
  png.data[i * 4 + 2] = sea ? 255 : 0;
  png.data[i * 4 + 3] = 255;
}
mkdirSync(new URL('../public/data/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/data/salish-relief.png', import.meta.url), PNG.sync.write(png));
writeFileSync(
  new URL('../public/data/salish-relief.json', import.meta.url),
  JSON.stringify({
    bbox: [BBOX.west, BBOX.south, BBOX.east, BBOX.north],
    width: W,
    height: H,
    encoding: 'height_m = (R*256 + G) / 8 - 400; B = 255 where OSM marks sea',
    minHeight: Math.round(minH),
    maxHeight: Math.round(maxH),
    approximatedSeaCells: synthesized,
    note: 'Sea cells without source bathymetry are inpainted from surrounding measured depths (approximate).',
    attribution: 'Elevation: AWS Terrain Tiles (Mapzen; SRTM, GMTED, ETOPO1, NOAA). Coastline: © OpenStreetMap contributors.',
  }, null, 2),
);
console.log(`relief ${W}x${H}, height ${Math.round(minH)}..${Math.round(maxH)} m, approximated sea cells: ${synthesized}`);
