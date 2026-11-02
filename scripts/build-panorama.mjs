#!/usr/bin/env node
/**
 * Bake the layered panorama for each vantage from the shoreline tiers.
 *
 * For every azimuth (0.025° steps) a ray is marched outward over the real
 * terrain (USGS 3DEP near/mid tiers, the far tier beyond), Earth curvature and
 * standard refraction included. Land along the ray is binned into distance
 * bands; for each band we keep the highest elevation angle (the ridgeline that
 * band shows), the nearest land distance (where it meets the water), the
 * distance of the ridge, and how forested / built-up it looks in the
 * orthoimagery (for treelines by day and lights at night).
 *
 * Output: public/shoreline/<id>/panorama.bin  (Uint16 LE, [band][az][4], then Uint8 [band][az][4] ridge normals)
 *   0: ridge angle, (deg + 45) / 60 * 65535        (0 = no land in band)
 *   1: nearest land distance, log-encoded           (65535 = none)
 *   2: ridge distance, log-encoded
 *   3: forest (high byte) | built-up (low byte), 0–255 fractions
 * and a "panorama" block in manifest.json (bands, sample count, encoding).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

const ROOT = new URL('../data/shoreline/', import.meta.url);
const PUB = new URL('../public/shoreline/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', PUB)));
const only = process.argv[2];

const N = 14400; // 0.025° azimuth steps
const BANDS = [0, 60, 250, 700, 1800, 4500, 11000, 26000, 60000, 320000];
const B = BANDS.length - 1;
const EYE = 1.7;
const R = 6_371_008.8;
const RE = R / (1 - 0.13); // effective radius with standard refraction
const RAD = Math.PI / 180;
const LOGMAX = Math.log(400000);
const encD = (d) => Math.max(0, Math.min(65534, Math.round((Math.log(Math.max(1, d)) / LOGMAX) * 65534)));
const encA = (a) => Math.max(1, Math.min(65535, Math.round(((a + 45) / 60) * 65535)));

function loadTier(heightFile, imageFile, meta) {
  const png = PNG.sync.read(readFileSync(new URL(heightFile, ROOT)));
  const n = png.width * png.height;
  const h = new Float32Array(n);
  const sea = new Uint8Array(n);
  const span = meta.hmax - meta.hmin;
  for (let i = 0; i < n; i++) {
    h[i] = meta.hmin + ((png.data[i * 4] * 256 + png.data[i * 4 + 1]) / 65535) * span;
    sea[i] = png.data[i * 4 + 2] > 127 ? 1 : 0;
  }
  const img = jpeg.decode(readFileSync(new URL(imageFile, ROOT)), { useTArray: true, formatAsRGBA: true });
  return { bbox: meta.bbox, W: png.width, H: png.height, h, sea, img };
}

/** Sample a tier at lon/lat: bilinear height, nearest sea flag, image class. Null outside. */
function sample(t, lat, lon) {
  const [w, s, e, n] = t.bbox;
  const fx = (lon - w) / (e - w), fy = (n - lat) / (n - s);
  if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return null;
  const x = fx * (t.W - 1), y = fy * (t.H - 1);
  const x0 = Math.min(t.W - 2, Math.floor(x)), y0 = Math.min(t.H - 2, Math.floor(y));
  const tx = x - x0, ty = y - y0, i = y0 * t.W + x0;
  const hv = (t.h[i] * (1 - tx) + t.h[i + 1] * tx) * (1 - ty) + (t.h[i + t.W] * (1 - tx) + t.h[i + t.W + 1] * tx) * ty;
  const sv = t.sea[Math.round(y) * t.W + Math.round(x)];
  return { h: hv, sea: sv, fx, fy };
}

const KM_LAT = 110574;
/** Horizontal components of the unit surface normal (east, north) at a tier point. */
function normalAt(t, fx, fy) {
  const [w, s, e, n] = t.bbox;
  const x = Math.max(1, Math.min(t.W - 2, Math.round(fx * (t.W - 1)))), y = Math.max(1, Math.min(t.H - 2, Math.round(fy * (t.H - 1))));
  const lat = n - fy * (n - s);
  const dxm = ((e - w) / (t.W - 1)) * 111320 * Math.cos((lat * Math.PI) / 180);
  const dym = ((n - s) / (t.H - 1)) * KM_LAT;
  const i = y * t.W + x;
  const gx = (t.h[i + 1] - t.h[i - 1]) / (2 * dxm);
  const gy = (t.h[i - t.W] - t.h[i + t.W]) / (2 * dym); // rows run north → south
  const len = Math.hypot(gx, gy, 1);
  return [-gx / len, -gy / len];
}

function classify(t, fx, fy) {
  const img = t.img;
  const ix = Math.min(img.width - 1, Math.floor(fx * img.width)), iy = Math.min(img.height - 1, Math.floor(fy * img.height));
  let forest = 0, urban = 0, k = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const xx = Math.max(0, Math.min(img.width - 1, ix + dx)), yy = Math.max(0, Math.min(img.height - 1, iy + dy));
    const o = (yy * img.width + xx) * 4;
    const r = img.data[o], g = img.data[o + 1], b = img.data[o + 2];
    const lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
    const sat = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    if ((lum < 0.34 && g >= r * 0.98 && g >= b * 0.9) || lum < 0.13) forest++;
    else if (lum > 0.3 && lum < 0.8 && sat < 0.1) urban++;
    k++;
  }
  return { forest: forest / k, urban: urban / k };
}

function bake(v) {
  const t0 = Date.now();
  const base = `${v.id}/`;
  const near = loadTier(`${base}near-height.png`, `${base}near-image.jpg`, v.near);
  const mid = loadTier(`${base}mid-height.png`, `${base}mid-image.jpg`, v.mid);
  const far = loadTier(`far-${v.far}-height.png`, `far-${v.far}-image.jpg`, manifest.far[v.far]);
  const tiers = [near, mid, far];
  const eye = v.ground + EYE;
  const out = new Uint16Array(B * N * 4);
  const normals = new Uint8Array(B * N * 4);
  const p1 = v.lat * RAD, l1 = v.lon * RAD, sp1 = Math.sin(p1), cp1 = Math.cos(p1);

  // ray distances, shared by every azimuth
  const ds = [];
  for (let d = 3; d < BANDS[B]; d += Math.max(2, d * 0.0025)) ds.push(d);
  const sinD = ds.map((d) => Math.sin(d / R)), cosD = ds.map((d) => Math.cos(d / R));
  const drop = ds.map((d) => (d * d) / (2 * RE));
  const bandOf = ds.map((d) => { let b = 0; while (d >= BANDS[b + 1]) b++; return b; });

  const top = new Float32Array(B), dmin = new Float32Array(B), dtop = new Float32Array(B);
  const nTop = new Float32Array(B * 2);
  const fTop = new Float32Array(B), urb = new Float32Array(B), cnt = new Float32Array(B), fr = new Float32Array(B);
  for (let a = 0; a < N; a++) {
    const brg = (a / N) * 360 * RAD, sb = Math.sin(brg), cb = Math.cos(brg);
    top.fill(-999); nTop.fill(0); dmin.fill(Infinity); dtop.fill(0); fTop.fill(0); urb.fill(0); cnt.fill(0); fr.fill(0);
    let ti = 0;
    for (let k = 0; k < ds.length; k++) {
      const p2 = Math.asin(sp1 * cosD[k] + cp1 * sinD[k] * cb);
      const l2 = l1 + Math.atan2(sb * sinD[k] * cp1, cosD[k] - sp1 * Math.sin(p2));
      const lat = p2 / RAD, lon = l2 / RAD;
      let s = null;
      while (ti < 3 && !(s = sample(tiers[ti], lat, lon))) ti++;
      if (!s) break;
      if (s.sea || s.h < 0.3) continue;
      const d = ds[k], b = bandOf[k];
      const ang = Math.atan2(s.h - drop[k] - eye, d) / RAD;
      if (d < dmin[b]) dmin[b] = d;
      const c = classify(tiers[ti], s.fx, s.fy);
      urb[b] += c.urban; fr[b] += c.forest; cnt[b]++;
      if (ang > top[b]) { top[b] = ang; dtop[b] = d; fTop[b] = c.forest; const nn = normalAt(tiers[ti], s.fx, s.fy); nTop[b * 2] = nn[0]; nTop[b * 2 + 1] = nn[1]; }
    }
    for (let b = 0; b < B; b++) {
      const o = (b * N + a) * 4;
      normals[o] = Math.round(nTop[b * 2] * 127 + 128);
      normals[o + 1] = Math.round(nTop[b * 2 + 1] * 127 + 128);
      if (top[b] < -998) { out[o] = 0; out[o + 1] = 65535; out[o + 2] = 65535; out[o + 3] = 0; continue; }
      out[o] = encA(top[b]);
      out[o + 1] = encD(dmin[b]);
      out[o + 2] = encD(dtop[b]);
      const forest = Math.min(1, Math.max(fTop[b], cnt[b] ? (fr[b] / cnt[b]) * 1.6 : 0));
      out[o + 3] = (Math.round(forest * 255) << 8) | Math.round((cnt[b] ? urb[b] / cnt[b] : 0) * 255);
    }
  }
  // every band: drop slivers of land a few samples wide (pilings, DEM noise, lone cells), and
  // ramp the ends of each run of land down to its waterline so islands and band edges taper
  // instead of standing as vertical-sided blocks
  const decA = (v) => (v / 65535) * 60 - 45;
  const decD = (v) => Math.exp((v / 65534) * LOGMAX);
  for (let b = 0; b < B; b++) {
    const has = (a) => out[(b * N + ((a + N) % N)) * 4] > 0;
    let a0 = 0;
    while (a0 < N && has(a0)) a0++; // start scanning at a gap so runs don't wrap
    if (a0 >= N) continue;
    for (let k = 0; k < N; ) {
      const a = (a0 + k) % N;
      if (!has(a)) { k++; continue; }
      let len = 0;
      while (len < N && has(a + len)) len++;
      const minRun = b <= 2 ? 10 : 6;
      if (len < minRun) {
        for (let j = 0; j < len; j++) out[(b * N + ((a + j) % N)) * 4] = 0;
      } else {
        const K = Math.min(Math.floor(len / 2.5), b <= 2 ? 40 : 48);
        for (let j = 0; j < K; j++) {
          const t = (j + 1) / (K + 1);
          const e = t * t * (3 - 2 * t);
          for (const idx of [(a + j) % N, (a + len - 1 - j) % N]) {
            const o = (b * N + idx) * 4;
            const dm = decD(out[o + 1]);
            const wl = (Math.atan2(-eye - (dm * dm) / (2 * RE), dm) * 180) / Math.PI;
            const top = decA(out[o]);
            out[o] = encA(wl + (top - wl) * e);
          }
        }
      }
      k += len;
    }
  }
  // smooth each band's distances along azimuth (log space, within land): a jump in ridge
  // distance between neighbouring samples is a jump in haze, which reads as a pillar
  for (let b = 0; b < B; b++) {
    for (const ch of [1, 2]) {
      const src = new Float32Array(N);
      for (let a = 0; a < N; a++) src[a] = out[(b * N + a) * 4 + ch];
      for (let a = 0; a < N; a++) {
        const o = (b * N + a) * 4;
        if (!out[o]) continue;
        let sum = 0, n = 0;
        const R = b >= 7 ? 64 : b >= 4 ? 32 : 12;
        for (let k = -R; k <= R; k++) {
          const j = (a + k + N) % N;
          if (!out[(b * N + j) * 4]) continue;
          sum += src[j]; n++;
        }
        out[o + ch] = Math.round(sum / n);
      }
    }
  }
  // near bands: soften single-sample spikes and notches (piers, posts, DEM cell edges)
  for (let b = 0; b < 3; b++) {
    const R = [40, 16, 8][b];
    const t = new Float32Array(N);
    for (let a = 0; a < N; a++) t[a] = out[(b * N + a) * 4];
    for (let a = 0; a < N; a++) {
      const o = (b * N + a) * 4;
      if (!t[a]) continue;
      let s = 0, n = 0;
      for (let k = -R; k <= R; k++) { const v = t[(a + k + N) % N]; if (v) { s += v; n++; } }
      out[o] = Math.round(s / n);
    }
  }
  // smooth the forest flag along azimuth so treelines run continuously
  for (let b = 0; b < B; b++) {
    const f = new Float32Array(N);
    for (let a = 0; a < N; a++) f[a] = out[(b * N + a) * 4 + 3] >> 8;
    for (let a = 0; a < N; a++) {
      let s = 0;
      for (let k = -20; k <= 20; k++) s += f[(a + k + N) % N];
      const o = (b * N + a) * 4 + 3;
      out[o] = (Math.round(s / 41) << 8) | (out[o] & 255);
    }
  }
  // smooth normals a little along azimuth (they come from a single DEM cell)
  const nsm = new Uint8Array(normals.length);
  for (let b = 0; b < B; b++) for (let a = 0; a < N; a++) for (let c = 0; c < 2; c++) {
    let s = 0;
    for (let k = -90; k <= 90; k++) s += normals[(b * N + ((a + k + N) % N)) * 4 + c];
    nsm[(b * N + a) * 4 + c] = Math.round(s / 181);
  }
  writeFileSync(new URL(`${base}panorama.bin`, PUB), Buffer.concat([Buffer.from(out.buffer), Buffer.from(nsm.buffer)]));
  console.log(`${v.id}: ${ds.length} steps × ${N} azimuths in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
}

for (const v of Object.values(manifest.vantages)) {
  if (only && v.id !== only) continue;
  bake(v);
}
manifest.panorama = { samples: N, bands: BANDS, eye: EYE, encoding: 'u16 [band][az][angle,dmin,dtop,forest<<8|urban]; angle=(deg+45)/60*65535; d=exp(code/65534*ln(400000))' };
writeFileSync(new URL('manifest.json', PUB), JSON.stringify(manifest, null, 2));
