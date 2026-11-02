// Bakes real, public-domain geography for each shoreline vantage.
//   Elevation: USGS 3DEP 1/3 arc-second (~10 m) DEM, cloud-optimized GeoTIFFs on AWS
//              (prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/…), public domain.
//   Imagery:   USGS The National Map "USGS Imagery Only" orthoimagery tiles (NAIP-based), public domain.
// Output (public/shoreline/): per vantage near- and mid-range tiles, plus shared far tiles.
//   *-height.png  R,G = 16-bit height between meta.hmin..hmax, B = 255 where 3DEP marks hydro-flattened sea
//   *-image.jpg   orthoimagery in the same lon/lat grid
// Run: npm run bake:shoreline [vantageId]   (network needed once; results are committed)
import { fromUrl } from 'geotiff';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('../src/data/vantages.json', import.meta.url)));
// terrain tiers are build inputs (data/shoreline); only the manifest ships with the app
const OUT = new URL('../data/shoreline/', import.meta.url);
const PUB = new URL('../public/shoreline/', import.meta.url);
mkdirSync(OUT, { recursive: true });
mkdirSync(PUB, { recursive: true });
const only = process.argv[2];

const KM_LAT = 110.574;
const kmLon = (lat) => 111.32 * Math.cos((lat * Math.PI) / 180);

// ── DEM ────────────────────────────────────────────────────────────
const cogCache = new Map();
function cogUrl(latTop, lonLeft) {
  const ns = `n${String(latTop).padStart(2, '0')}`;
  const ew = `w${String(-lonLeft).padStart(3, '0')}`;
  return `https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/${ns}${ew}/USGS_13_${ns}${ew}.tif`;
}
async function cog(latTop, lonLeft) {
  const key = `${latTop},${lonLeft}`;
  if (!cogCache.has(key)) cogCache.set(key, fromUrl(cogUrl(latTop, lonLeft)).catch(() => null));
  return cogCache.get(key);
}

/** Height grid (W×H, row 0 = north) over bbox [w,s,e,n], mosaicking 1° COG tiles. */
async function demGrid([w, s, e, n], W, H) {
  const out = new Float32Array(W * H).fill(NaN);
  for (let lat = Math.floor(s); lat < Math.ceil(n); lat++) {
    for (let lon = Math.floor(w); lon < Math.ceil(e); lon++) {
      const sub = [Math.max(w, lon), Math.max(s, lat), Math.min(e, lon + 1), Math.min(n, lat + 1)];
      if (sub[0] >= sub[2] || sub[1] >= sub[3]) continue;
      const x0 = Math.round(((sub[0] - w) / (e - w)) * W), x1 = Math.round(((sub[2] - w) / (e - w)) * W);
      const y0 = Math.round(((n - sub[3]) / (n - s)) * H), y1 = Math.round(((n - sub[1]) / (n - s)) * H);
      if (x1 <= x0 || y1 <= y0) continue;
      const tiff = await cog(lat + 1, lon);
      if (!tiff) { console.warn('  no DEM tile', lat + 1, lon); continue; }
      const [r] = await tiff.readRasters({ bbox: sub, width: x1 - x0, height: y1 - y0, resampleMethod: 'bilinear', fillValue: NaN });
      for (let y = 0; y < y1 - y0; y++) for (let x = 0; x < x1 - x0; x++) {
        const v = r[y * (x1 - x0) + x];
        out[(y0 + y) * W + x0 + x] = v < -500 ? NaN : v; // nodata outside US coverage
      }
    }
  }
  return out;
}

// Terrarium (AWS Terrain Tiles, global; SRTM/CDEM and others) fills cells 3DEP doesn't cover.
const terrCache = new Map();
async function terrTile(z, x, y) {
  const k = `${z}/${x}/${y}`;
  if (!terrCache.has(k)) terrCache.set(k, fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${k}.png`).then(async (r) => (r.ok ? PNG.sync.read(Buffer.from(await r.arrayBuffer())) : null)).catch(() => null));
  return terrCache.get(k);
}
async function fillFromTerrarium([w, s, e, n], h, W, H) {
  let missing = 0;
  for (const v of h) if (!Number.isFinite(v)) missing++;
  if (!missing) return 0;
  const z = 11;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const idx = j * W + i;
    if (Number.isFinite(h[idx])) continue;
    const lon = w + ((i + 0.5) / W) * (e - w), lat = n - ((j + 0.5) / H) * (n - s);
    const px = lon2t(lon, z) * 256, py = lat2t(lat, z) * 256;
    const t = await terrTile(z, Math.floor(px / 256), Math.floor(py / 256));
    if (!t) continue;
    const o = ((Math.floor(py) % 256) * 256 + (Math.floor(px) % 256)) * 4;
    h[idx] = t.data[o] * 256 + t.data[o + 1] + t.data[o + 2] / 256 - 32768;
  }
  return missing;
}

// ── imagery (Web Mercator tiles → lon/lat grid) ───────────────────
const TILE = (z, x, y) => `https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/${z}/${y}/${x}`;
const lon2t = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const lat2t = (lat, z) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z; };

async function fetchTile(z, x, y, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(TILE(z, x, y));
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(String(res.status));
      return jpeg.decode(new Uint8Array(await res.arrayBuffer()), { useTArray: true, formatAsRGBA: false });
    } catch (e) {
      if (i === tries - 1) { console.warn('  tile failed', z, x, y, e.message); return null; }
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
}

async function imageryGrid([w, s, e, n], W, H, z, tint) {
  const tx0 = Math.floor(lon2t(w, z)), tx1 = Math.floor(lon2t(e, z));
  const ty0 = Math.floor(lat2t(n, z)), ty1 = Math.floor(lat2t(s, z));
  const MW = (tx1 - tx0 + 1) * 256, MH = (ty1 - ty0 + 1) * 256;
  const mosaic = new Uint8Array(MW * MH * 3).fill(18);
  const have = new Uint8Array((tx1 - tx0 + 1) * (ty1 - ty0 + 1));
  const valid = new Uint8Array(MW * MH);
  const jobs = [];
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) jobs.push([tx, ty]);
  let done = 0;
  const worker = async () => {
    while (jobs.length) {
      const [tx, ty] = jobs.pop();
      const t = await fetchTile(z, tx, ty);
      done++;
      if (!t) continue;
      const ch = t.data.length / (t.width * t.height);
      let bright = 0;
      for (let k = 0; k < t.data.length; k += ch * 97) if (t.data[k] > 245 && t.data[k + 1] > 245 && t.data[k + 2] > 245) bright++;
      if (bright > (t.data.length / (ch * 97)) * 0.9) continue; // "no data" placeholder tile
      const partial = bright > (t.data.length / (ch * 97)) * 0.15;
      have[(ty - ty0) * (tx1 - tx0 + 1) + (tx - tx0)] = 1;
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const si = (y * t.width + x) * ch, di = (((ty - ty0) * 256 + y) * MW + (tx - tx0) * 256 + x) * 3;
        mosaic[di] = t.data[si]; mosaic[di + 1] = t.data[si + 1]; mosaic[di + 2] = t.data[si + 2];
        const white = t.data[si] > 246 && t.data[si + 1] > 246 && t.data[si + 2] > 246;
        valid[di / 3] = partial && white ? 0 : 1;
      }
    }
  };
  const total = jobs.length;
  await Promise.all(Array.from({ length: 10 }, worker));
  console.log(`  imagery z${z}: ${done}/${total} tiles`);
  const out = Buffer.alloc(W * H * 4);
  for (let j = 0; j < H; j++) {
    const lat = n - ((j + 0.5) / H) * (n - s);
    const py = (lat2t(lat, z) - ty0) * 256 - 0.5;
    for (let i = 0; i < W; i++) {
      const lon = w + ((i + 0.5) / W) * (e - w);
      const px = (lon2t(lon, z) - tx0) * 256 - 0.5;
      const x0 = Math.max(0, Math.min(MW - 2, Math.floor(px))), y0 = Math.max(0, Math.min(MH - 2, Math.floor(py)));
      if (tint && (!have[Math.floor(y0 / 256) * (tx1 - tx0 + 1) + Math.floor(x0 / 256)] || !valid[y0 * MW + x0])) {
        // no public-domain imagery here (outside the US): neutral land / water tones from elevation
        const [r, g, b] = tint(lon, lat);
        out[(j * W + i) * 4] = r; out[(j * W + i) * 4 + 1] = g; out[(j * W + i) * 4 + 2] = b; out[(j * W + i) * 4 + 3] = 255;
        continue;
      }
      const fx = px - x0, fy = py - y0;
      for (let c = 0; c < 3; c++) {
        const a = mosaic[(y0 * MW + x0) * 3 + c], b = mosaic[(y0 * MW + x0 + 1) * 3 + c];
        const d = mosaic[((y0 + 1) * MW + x0) * 3 + c], f = mosaic[((y0 + 1) * MW + x0 + 1) * 3 + c];
        out[(j * W + i) * 4 + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + f * fx) * fy;
      }
      out[(j * W + i) * 4 + 3] = 255;
    }
  }
  return out;
}

// ── sea mask: 3DEP hydro-flattened water confirmed by the OSM water outline ──
const osm = JSON.parse(readFileSync(new URL('../src/data/offline/salish-water.json', import.meta.url)));
const OSM_BBOX = osm.bbox;
function osmMask([w, s, e, n], W, H) {
  const m = new Uint8Array(W * H);
  for (const f of osm.features) {
    const rings = f.geometry.coordinates.map((r) => r.map(([lon, lat]) => [((lon - w) / (e - w)) * W, ((n - lat) / (n - s)) * H]));
    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
    for (const [x, y] of rings[0]) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); minX = Math.min(minX, x); maxX = Math.max(maxX, x); }
    if (maxX < 0 || minX > W || maxY < 0 || minY > H) continue;
    for (let row = Math.max(0, Math.floor(minY)); row <= Math.min(H - 1, Math.ceil(maxY)); row++) {
      const yc = row + 0.5, xs = [];
      for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > yc) !== (yj > yc)) xs.push(xi + ((yc - yi) * (xj - xi)) / (yj - yi));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const a = Math.max(0, Math.ceil(xs[k] - 0.5)), b = Math.min(W - 1, Math.floor(xs[k + 1] - 0.5));
        for (let x = a; x <= b; x++) m[row * W + x] = 1;
      }
    }
  }
  return m;
}
function dilate(m, W, H, r) {
  const o = new Uint8Array(m);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!m[y * W + x]) continue;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const yy = y + dy, xx = x + dx;
      if (yy >= 0 && xx >= 0 && yy < H && xx < W) o[yy * W + xx] = 1;
    }
  }
  return o;
}
function seaMask(bbox, h, W, H) {
  const inOsm = bbox[0] >= OSM_BBOX[0] - 0.01 && bbox[2] <= OSM_BBOX[2] + 0.01 && bbox[1] >= OSM_BBOX[1] - 0.01 && bbox[3] <= OSM_BBOX[3] + 0.01;
  const cellM = ((bbox[3] - bbox[1]) * KM_LAT * 1000) / H;
  const core = osmMask(bbox, W, H);
  const near = dilate(core, W, H, Math.max(1, Math.round(60 / cellM)));
  const lonAt = (x) => bbox[0] + ((x + 0.5) / W) * (bbox[2] - bbox[0]);
  const latAt = (y) => bbox[3] - ((y + 0.5) / H) * (bbox[3] - bbox[1]);
  const m = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, v = h[i];
    const covered = inOsm || (lonAt(x) >= OSM_BBOX[0] && lonAt(x) <= OSM_BBOX[2] && latAt(y) >= OSM_BBOX[1] && latAt(y) <= OSM_BBOX[3]);
    if (!Number.isFinite(v)) m[i] = covered ? near[i] : 0;
    else m[i] = covered ? ((core[i] && v < 2.5) || (near[i] && v < 0.8) ? 1 : 0) : v < 0.15 ? 1 : 0;
  }
  return m;
}

// ── encode ─────────────────────────────────────────────────────────
function writeHeight(name, h, W, H, sea) {
  let hmin = Infinity, hmax = -Infinity;
  for (const v of h) if (Number.isFinite(v)) { hmin = Math.min(hmin, v); hmax = Math.max(hmax, v); }
  const png = new PNG({ width: W, height: H });
  let seaCount = 0;
  for (let i = 0; i < W * H; i++) {
    const isSea = sea[i] === 1;
    const v0 = Number.isFinite(h[i]) ? (isSea ? Math.min(h[i], -0.5) : Math.max(h[i], 0.3)) : isSea ? -0.5 : 0.3;
    if (isSea) seaCount++;
    const v = Math.round(((Math.max(hmin, v0) - hmin) / (hmax - hmin || 1)) * 65535);
    png.data[i * 4] = v >> 8; png.data[i * 4 + 1] = v & 255; png.data[i * 4 + 2] = isSea ? 255 : 0; png.data[i * 4 + 3] = 255;
  }
  writeFileSync(new URL(name, OUT), PNG.sync.write(png, { colorType: 6 }));
  return { hmin, hmax, seaFraction: +(seaCount / (W * H)).toFixed(3) };
}
function writeJpeg(name, rgba, W, H, quality) {
  writeFileSync(new URL(name, OUT), jpeg.encode({ data: rgba, width: W, height: H }, quality).data);
}

function boxAround(lat, lon, sizeKm, [ox, oy], aspect = 1) {
  const cLat = lat + oy / KM_LAT, cLon = lon + ox / kmLon(lat);
  const hh = (sizeKm * aspect) / 2 / KM_LAT, hw = sizeKm / 2 / kmLon(lat);
  return [cLon - hw, cLat - hh, cLon + hw, cLat + hh];
}

function tintFrom(bbox, h, sea, W, H) {
  return (lon, lat) => {
    const i = Math.min(W - 1, Math.max(0, Math.floor(((lon - bbox[0]) / (bbox[2] - bbox[0])) * W)));
    const j = Math.min(H - 1, Math.max(0, Math.floor(((bbox[3] - lat) / (bbox[3] - bbox[1])) * H)));
    if (sea[j * W + i]) return [22, 44, 56];
    const v = h[j * W + i];
    if (v > 1700) return [196, 200, 204];
    const k = Math.min(1, v / 1400);
    return [Math.round(44 + 40 * k), Math.round(58 + 26 * k), Math.round(40 + 30 * k)];
  };
}

async function bakeTier(prefix, bbox, demN, imgN, zoom) {
  console.log(`· ${prefix} ${bbox.map((v) => v.toFixed(4)).join(', ')}`);
  const h = await demGrid(bbox, demN, demN);
  const filled = await fillFromTerrarium(bbox, h, demN, demN);
  if (filled) console.log(`  filled ${filled} cells from Terrarium`);
  const sea = seaMask(bbox, h, demN, demN);
  for (let i = 0; i < h.length; i++) if (!Number.isFinite(h[i])) h[i] = sea[i] ? -0.5 : 0.3;
  const meta = writeHeight(`${prefix}-height.png`, h, demN, demN, sea);
  const img = await imageryGrid(bbox, imgN, imgN, zoom, tintFrom(bbox, h, sea, demN, demN));
  writeJpeg(`${prefix}-image.jpg`, img, imgN, imgN, 84);
  return { bbox, size: demN, image: imgN, ...meta, heights: h, sea };
}

/** Move the vantage onto real beach: nearest dry cell (0.6–6 m) with sea in the facing direction. */
function snapToBeach(t, v) {
  const hx = Math.round(Math.sin((v.heading * Math.PI) / 180) * 2), hy = -Math.round(Math.cos((v.heading * Math.PI) / 180) * 2);
  const [w, s, e, n] = t.bbox, N = t.size;
  let best = null;
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    const hv = t.heights[y * N + x];
    if (!(hv > 0.6 && hv < 6)) continue;
    if (t.sea[y * N + x]) continue;
    const ax = Math.max(0, Math.min(N - 1, x + hx)), ay = Math.max(0, Math.min(N - 1, y + hy));
    const bx = Math.max(0, Math.min(N - 1, x + Math.sign(hx))), by = Math.max(0, Math.min(N - 1, y + Math.sign(hy)));
    const seaAhead = t.sea[ay * N + ax] || t.sea[by * N + bx];
    if (!seaAhead) continue;
    const lat = n - ((y + 0.5) / N) * (n - s), lon = w + ((x + 0.5) / N) * (e - w);
    const d = Math.hypot((lat - v.lat) * KM_LAT, (lon - v.lon) * kmLon(v.lat));
    if (d < 0.35 && (!best || d < best.d)) best = { d, lat, lon, ground: hv };
  }
  return best;
}

const manifest = existsSync(new URL('manifest.json', PUB)) ? JSON.parse(readFileSync(new URL('manifest.json', PUB))) : { vantages: {}, far: {} };
const farNeeded = new Set();
for (const v of cfg.vantages) {
  if (only && v.id !== only) continue;
  console.log(`\n${v.name}`);
  mkdirSync(new URL(`${v.id}/`, OUT), { recursive: true });
  const near = await bakeTier(`${v.id}/near`, boxAround(v.lat, v.lon, v.near.sizeKm, v.near.offsetKm), v.near.dem, v.near.image, v.near.zoom);
  const mid = await bakeTier(`${v.id}/mid`, boxAround(v.lat, v.lon, v.mid.sizeKm, v.mid.offsetKm), v.mid.dem, v.mid.image, v.mid.zoom);
  const snap = snapToBeach(near, v);
  console.log('  vantage', snap ? `snapped ${Math.round(snap.d * 1000)} m to ${snap.lat.toFixed(5)}, ${snap.lon.toFixed(5)}, ground ${snap.ground.toFixed(1)} m` : 'not snapped');
  const strip = ({ heights, sea, ...rest }) => rest;
  manifest.vantages[v.id] = {
    id: v.id, name: v.name, area: v.area, heading: v.heading, far: v.far,
    lat: snap?.lat ?? v.lat, lon: snap?.lon ?? v.lon, ground: snap?.ground ?? 2,
    near: strip(near), mid: strip(mid),
  };
  farNeeded.add(v.far);
}
for (const id of farNeeded) {
  const f = cfg.far[id];
  console.log(`\nfar: ${id}`);
  const h = await demGrid(f.bbox, f.dem[0], f.dem[1]);
  const filled = await fillFromTerrarium(f.bbox, h, f.dem[0], f.dem[1]);
  if (filled) console.log(`  filled ${filled} cells from Terrarium`);
  const sea = seaMask(f.bbox, h, f.dem[0], f.dem[1]);
  const meta = writeHeight(`far-${id}-height.png`, h, f.dem[0], f.dem[1], sea);
  const img = await imageryGrid(f.bbox, f.image[0], f.image[1], f.zoom, tintFrom(f.bbox, h, sea, f.dem[0], f.dem[1]));
  writeJpeg(`far-${id}-image.jpg`, img, f.image[0], f.image[1], 82);
  manifest.far[id] = { bbox: f.bbox, width: f.dem[0], height: f.dem[1], ...meta };
}
manifest.attribution = 'Elevation: USGS 3D Elevation Program (3DEP) 1/3 arc-second DEM. Imagery: USGS The National Map orthoimagery (NAIP-based). Public domain.';
writeFileSync(new URL('manifest.json', PUB), JSON.stringify(manifest, null, 2));
console.log('\nwrote public/shoreline/manifest.json; run npm run build:panorama next');

export { demGrid, seaMask, osmMask };
