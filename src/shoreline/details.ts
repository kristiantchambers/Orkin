import * as THREE from 'three/webgpu';
import { Fn, float, mix, mx_noise_float, positionLocal, vec3 } from 'three/tsl';
import { curvatureDropM, distanceM, toLocal } from '../lib/geo';
import type { HeightGrid, TierMeta } from './terrain';

/**
 * Near-field life that the aerial data can't provide on its own:
 *  - conifers wherever the orthoimagery shows dark forest, so ridges get a ragged treeline
 *  - driftwood and pebbles on the beach in front of the viewer
 *  - a sea-mask texture so the water can lap and foam along the real coastline
 */

const KM_LAT = 110.574;
const kmLon = (lat: number) => 111.32 * Math.cos((lat * Math.PI) / 180);

export interface TierData {
  meta: TierMeta;
  grid: HeightGrid;
  image: THREE.Texture;
}

const pixelCache = new WeakMap<THREE.Texture, { w: number; h: number; d: Uint8ClampedArray }>();
function pixels(tex: THREE.Texture) {
  const hit = pixelCache.get(tex);
  if (hit) return hit;
  const img = tex.image as HTMLImageElement | ImageBitmap;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const out = { w: c.width, h: c.height, d: ctx.getImageData(0, 0, c.width, c.height).data };
  pixelCache.set(tex, out);
  return out;
}

/** Luminance (0–1) of the orthoimage at a local point, or null outside the tier. */
export function imageLum(t: TierData, vlat: number, vlon: number, x: number, z: number) {
  const p = localToTier(vlat, vlon, t.meta.bbox, x, z);
  if (p.fx < 0 || p.fx > 1 || p.fy < 0 || p.fy > 1) return null;
  const px = pixels(t.image);
  const o = (Math.min(px.h - 1, Math.floor(p.fy * px.h)) * px.w + Math.min(px.w - 1, Math.floor(p.fx * px.w))) * 4;
  return (0.3 * px.d[o] + 0.59 * px.d[o + 1] + 0.11 * px.d[o + 2]) / 255;
}

function sampleGrid(g: HeightGrid, fx: number, fy: number) {
  const x = Math.max(0, Math.min(g.W - 1.001, fx * (g.W - 1)));
  const y = Math.max(0, Math.min(g.H - 1.001, fy * (g.H - 1)));
  const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0, i = y0 * g.W + x0;
  const l = (a: Float32Array) => (a[i] * (1 - tx) + a[i + 1] * tx) * (1 - ty) + (a[i + g.W] * (1 - tx) + a[i + g.W + 1] * tx) * ty;
  return { h: l(g.h), sea: l(g.sea) };
}

/** Local metres → fractional position in a tier's lon/lat box. */
function localToTier(vlat: number, vlon: number, bbox: [number, number, number, number], x: number, z: number) {
  const lat = vlat + -z / 1000 / KM_LAT;
  const lon = vlon + x / 1000 / kmLon(vlat);
  return { fx: (lon - bbox[0]) / (bbox[2] - bbox[0]), fy: (bbox[3] - lat) / (bbox[3] - bbox[1]), lat, lon };
}

export function groundAt(t: TierData, vlat: number, vlon: number, x: number, z: number) {
  const p = localToTier(vlat, vlon, t.meta.bbox, x, z);
  if (p.fx < 0 || p.fx > 1 || p.fy < 0 || p.fy > 1) return null;
  return sampleGrid(t.grid, p.fx, p.fy);
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** Conifers wherever the imagery reads as forest; `tiers` ordered fine → coarse. */
export function buildTrees(vlat: number, vlon: number, tiers: TierData[], lowPower: boolean) {
  const rand = rng(7);
  const mats: THREE.Matrix4[] = [];
  const cols: THREE.Color[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  tiers.forEach((t, ti) => {
    const px = pixels(t.image);
    const [w, s, e, n] = t.meta.bbox;
    const stepM = ti === 0 ? (lowPower ? 18 : 11) : lowPower ? 40 : 26;
    const maxKm = ti === 0 ? 3 : lowPower ? 4.5 : 6.5;
    const stepLat = stepM / 1000 / KM_LAT, stepLon = stepM / 1000 / kmLon(vlat);
    for (let lat = s; lat < n; lat += stepLat) {
      for (let lon = w; lon < e; lon += stepLon) {
        const jl = lat + (rand() - 0.5) * stepLat, jo = lon + (rand() - 0.5) * stepLon;
        const dist = distanceM(vlat, vlon, jl, jo);
        if (dist > maxKm * 1000 || dist < 25) continue;
        // coarser tiers leave the area covered by the finer one alone
        if (tiers.slice(0, ti).some((f) => jo > f.meta.bbox[0] && jo < f.meta.bbox[2] && jl > f.meta.bbox[1] && jl < f.meta.bbox[3])) continue;
        const fx = (jo - w) / (e - w), fy = (n - jl) / (n - s);
        const g = sampleGrid(t.grid, fx, fy);
        if (g.sea > 0.05 || g.h < 3) continue;
        const ix = Math.min(px.w - 1, Math.floor(fx * px.w)), iy = Math.min(px.h - 1, Math.floor(fy * px.h));
        const o = (iy * px.w + ix) * 4;
        const r = px.d[o], gg = px.d[o + 1], b = px.d[o + 2];
        const lum = (0.3 * r + 0.59 * gg + 0.11 * b) / 255;
        const forest = lum < 0.3 && gg >= r * 1.03 && gg >= b * 0.98;
        if (!forest) continue;
        const l = toLocal(vlat, vlon, jl, jo);
        const height = 24 + rand() * 30 + (lum < 0.16 ? 10 : 0);
        const y = g.h - curvatureDropM(dist) - 1.5;
        q.setFromAxisAngle(up, rand() * Math.PI * 2);
        m.compose(new THREE.Vector3(l.east, y + height / 2, -l.north), q, new THREE.Vector3(height * 0.2, height, height * 0.2));
        mats.push(m.clone());
        const shade = 0.75 + rand() * 0.4;
        cols.push(new THREE.Color(0.045 * shade, 0.085 * shade, 0.055 * shade));
      }
    }
  });
  const geo = new THREE.ConeGeometry(1, 1, 7, 1, true);
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  const mesh = new THREE.InstancedMesh(geo, mat, mats.length);
  mats.forEach((mm, i) => {
    mesh.setMatrixAt(i, mm);
    mesh.setColorAt(i, cols[i]);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.name = 'trees';
  return mesh;
}

/** Driftwood and pebbles on the dry beach in front of the viewer. */
export function buildBeach(vlat: number, vlon: number, near: TierData, eye: THREE.Vector3, headingRad: number) {
  const group = new THREE.Group();
  const rand = rng(31);
  const fwd = new THREE.Vector3(Math.sin(headingRad), 0, -Math.cos(headingRad));
  const side = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const dry = (x: number, z: number) => {
    const g = groundAt(near, vlat, vlon, x, z);
    const lum = imageLum(near, vlat, vlon, x, z) ?? 0;
    // keep clear of the last mesh cell before the water, which the coarser surface mesh drags under
    const wet = [[3, 0], [-3, 0], [0, 3], [0, -3]].some(([dx, dz]) => (groundAt(near, vlat, vlon, x + dx, z + dz)?.sea ?? 1) > 0.3);
    return g && !wet && g.sea < 0.004 && g.h > 0.8 && g.h < 8 && lum > 0.3 ? g.h : null;
  };

  // pebbles: dense near the feet, thinning outwards
  const pebbleGeo = new THREE.IcosahedronGeometry(1, 1);
  const pebbleMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0 });
  pebbleMat.aoNode = float(0.4);
  const N = 5200;
  const pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, N);
  let k = 0;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (let tries = 0; tries < N * 4 && k < N; tries++) {
    const a = (rand() - 0.5) * Math.PI * 1.4;
    const r = 1.2 + Math.pow(rand(), 2.2) * 40;
    const dir = fwd.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
    const x = eye.x + dir.x * r, z = eye.z + dir.z * r;
    const h = dry(x, z);
    if (h === null) continue;
    const sz = (0.025 + Math.pow(rand(), 4) * 0.13) * (1 + r / 25);
    q.setFromEuler(new THREE.Euler(rand() * 3, rand() * 3, rand() * 3));
    m.compose(new THREE.Vector3(x, h + sz * 0.3, z), q, new THREE.Vector3(sz * (1 + rand() * 0.6), sz * 0.55, sz));
    pebbles.setMatrixAt(k, m);
    const tone = 0.1 + Math.pow(rand(), 1.5) * 0.2;
    const warm = rand();
    pebbles.setColorAt(k, new THREE.Color(tone * (1 + warm * 0.12), tone * 0.97, tone * (0.92 - warm * 0.1)));
    k++;
  }
  pebbles.count = k;
  pebbles.instanceMatrix.needsUpdate = true;
  if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
  pebbles.frustumCulled = false;
  group.add(pebbles);

  // driftwood: weathered logs lying along the beach (perpendicular to the sea-mask gradient)
  const seaAt = (x: number, z: number) => groundAt(near, vlat, vlon, x, z)?.sea ?? 0;
  const gx = seaAt(eye.x + 12, eye.z) - seaAt(eye.x - 12, eye.z);
  const gz = seaAt(eye.x, eye.z + 12) - seaAt(eye.x, eye.z - 12);
  const seaward = Math.hypot(gx, gz) > 1e-3 ? new THREE.Vector3(gx, 0, gz).normalize() : fwd.clone();
  const along = new THREE.Vector3(-seaward.z, 0, seaward.x);
  const logMat = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  logMat.colorNode = Fn(() => {
    const grainN = mx_noise_float(positionLocal.mul(vec3(1.2, 9, 1.2))).mul(0.5).add(0.5);
    return mix(vec3(0.2, 0.18, 0.15), vec3(0.42, 0.39, 0.34), grainN);
  })();
  logMat.aoNode = float(0.45);
  for (let i = 0, placed = 0; i < 120 && placed < 9; i++) {
    const s0 = (rand() - 0.5) * 80;
    const out = -4 + rand() * 8;
    const x = eye.x + along.x * s0 + seaward.x * out, z = eye.z + along.z * s0 + seaward.z * out;
    const len = 3 + rand() * 8, rad = 0.15 + rand() * 0.25;
    if (Math.hypot(x - eye.x, z - eye.z) < len / 2 + 5) continue;
    const h = dry(x, z);
    if (h === null) continue;
    const geo = new THREE.CylinderGeometry(rad * (0.6 + rand() * 0.3), rad, len, 16, 6);
    // a little bend and knobbliness so they read as wood, not pipe
    const pa = geo.attributes.position as THREE.BufferAttribute;
    const bend = (rand() - 0.5) * 0.5;
    for (let k = 0; k < pa.count; k++) {
      const y = pa.getY(k) / len;
      const knob = 1 + 0.08 * Math.sin(pa.getX(k) * 9 + y * 21) * Math.cos(pa.getZ(k) * 7);
      pa.setXYZ(k, pa.getX(k) * knob + bend * (1 - 4 * y * y) * len * 0.1, pa.getY(k), pa.getZ(k) * knob);
    }
    geo.computeVertexNormals();
    const log = new THREE.Mesh(geo, logMat);
    log.rotation.set(0, 0, Math.PI / 2);
    const holder = new THREE.Group();
    holder.add(log);
    holder.position.set(x, h + rad * 0.55, z);
    holder.rotation.y = Math.atan2(-along.z, along.x) + (rand() - 0.5) * 0.6;
    group.add(holder);
    placed++;
  }
  group.name = 'beach';
  return group;
}

/**
 * Softened sea mask of the near tier (≈ a distance-from-shore field over the
 * first 20 m of water) as a float texture, for lapping foam along the coast.
 */
export function seaMaskTexture(near: TierData) {
  const g = near.grid;
  let a = new Float32Array(g.sea);
  let b = new Float32Array(a.length);
  const R = 2;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) {
      let s = 0, n = 0;
      for (let dx = -R; dx <= R; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= g.W) continue;
        s += a[y * g.W + xx];
        n++;
      }
      b[y * g.W + x] = s / n;
    }
    [a, b] = [b, a];
    for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) {
      let s = 0, n = 0;
      for (let dy = -R; dy <= R; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= g.H) continue;
        s += a[yy * g.W + x];
        n++;
      }
      b[y * g.W + x] = s / n;
    }
    [a, b] = [b, a];
  }
  // 8-bit so it filters everywhere (float textures aren't linearly filterable on every WebGL2 device)
  const data = new Uint8Array(g.W * g.H * 4);
  for (let i = 0; i < g.W * g.H; i++) {
    data[i * 4] = Math.round(a[i] * 255);
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, g.W, g.H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}
