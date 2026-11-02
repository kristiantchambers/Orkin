import * as THREE from 'three/webgpu';
import { Discard, Fn, If, float, mix, mx_fractal_noise_float, positionWorld, smoothstep, texture, uniform, uv, vec3, cameraPosition, length, luminance } from 'three/tsl';
import { curvatureDropM, toLocal } from '../lib/geo';

export interface TierMeta {
  bbox: [number, number, number, number];
  size?: number;
  width?: number;
  height?: number;
  image?: number;
  hmin: number;
  hmax: number;
}

export interface HeightGrid {
  W: number;
  H: number;
  h: Float32Array;
  sea: Float32Array;
}

export async function loadHeights(url: string, meta: TierMeta): Promise<HeightGrid> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const n = c.width * c.height;
  const h = new Float32Array(n);
  const sea = new Float32Array(n);
  const span = meta.hmax - meta.hmin;
  for (let i = 0; i < n; i++) {
    h[i] = meta.hmin + ((d[i * 4] * 256 + d[i * 4 + 1]) / 65535) * span;
    sea[i] = d[i * 4 + 2] > 127 ? 1 : 0;
  }
  return { W: c.width, H: c.height, h, sea };
}

function sample(g: HeightGrid, fx: number, fy: number) {
  const x = Math.max(0, Math.min(g.W - 1.001, fx * (g.W - 1)));
  const y = Math.max(0, Math.min(g.H - 1.001, fy * (g.H - 1)));
  const x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0;
  const i = y0 * g.W + x0;
  const lerp2 = (a: Float32Array) => (a[i] * (1 - tx) + a[i + 1] * tx) * (1 - ty) + (a[i + g.W] * (1 - tx) + a[i + g.W + 1] * tx) * ty;
  return { h: lerp2(g.h), sea: lerp2(g.sea) };
}

export interface LocalRect { x0: number; x1: number; z0: number; z1: number }

export function localRect(vlat: number, vlon: number, bbox: [number, number, number, number], inset = 0): LocalRect {
  const a = toLocal(vlat, vlon, bbox[3], bbox[0]);
  const b = toLocal(vlat, vlon, bbox[1], bbox[2]);
  return { x0: a.east + inset, x1: b.east - inset, z0: -a.north + inset, z1: -b.north - inset };
}

/**
 * A terrain tier: grid over the tier's lon/lat box, heights from 3DEP with sea
 * cells pushed below the water, Earth curvature applied, orthoimagery as albedo.
 * `hole` discards the part covered by the next finer tier.
 */
export function buildTier(opts: {
  vlat: number;
  vlon: number;
  bbox: [number, number, number, number];
  grid: HeightGrid;
  seg: [number, number];
  image: THREE.Texture;
  hole: LocalRect | null;
  detail?: boolean;
  seaDepth?: number;
  /** multiplier for cloud shadows, from world xz */
  shade?: (xz: never) => unknown;
}) {
  const { vlat, vlon, bbox, grid, seg, image, hole } = opts;
  const [sx, sz] = seg;
  const [w, s, e, n] = bbox;
  const pos = new Float32Array((sx + 1) * (sz + 1) * 3);
  const uvs = new Float32Array((sx + 1) * (sz + 1) * 2);
  let k = 0;
  for (let j = 0; j <= sz; j++) {
    const fy = j / sz;
    const lat = n - fy * (n - s);
    for (let i = 0; i <= sx; i++) {
      const fx = i / sx;
      const lon = w + fx * (e - w);
      const l = toLocal(vlat, vlon, lat, lon);
      const smp = sample(grid, fx, fy);
      const dry = Math.max(smp.h, 0.4);
      const h = dry * (1 - smp.sea) + (opts.seaDepth ?? -9) * smp.sea;
      const dist = Math.hypot(l.east, l.north);
      pos[k * 3] = l.east;
      pos[k * 3 + 1] = h - curvatureDropM(dist);
      pos[k * 3 + 2] = -l.north;
      uvs[k * 2] = fx;
      uvs[k * 2 + 1] = 1 - fy;
      k++;
    }
  }
  const idx = new Uint32Array(sx * sz * 6);
  let m = 0;
  for (let j = 0; j < sz; j++) for (let i = 0; i < sx; i++) {
    const a = j * (sx + 1) + i, b = a + sx + 1;
    idx[m++] = a; idx[m++] = b; idx[m++] = a + 1;
    idx[m++] = b; idx[m++] = b + 1; idx[m++] = a + 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();

  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.93, metalness: 0 });
  const holeU = hole ? uniform(new THREE.Vector4(hole.x0, hole.z0, hole.x1, hole.z1)) : null;
  mat.colorNode = Fn(() => {
    if (holeU) {
      const p = positionWorld;
      If(p.x.greaterThan(holeU.x).and(p.x.lessThan(holeU.z)).and(p.z.greaterThan(holeU.y)).and(p.z.lessThan(holeU.w)), () => {
        Discard();
      });
    }
    let c = texture(image, uv()).rgb;
    // gentle grade: orthophotos are flat and slightly cool; lift contrast, warm a touch
    const lum = luminance(c);
    c = mix(vec3(lum), c, float(1.05)).mul(vec3(1.04, 1.0, 0.92)).mul(1.1);
    if (opts.detail) {
      // close to the viewer, add pebble-scale variation the photo can't resolve
      const d = length(positionWorld.xz.sub(cameraPosition.xz));
      const nz = mx_fractal_noise_float(positionWorld.xz.mul(3.1), 3, 2.0, 0.5).mul(0.5).add(0.5);
      const near = float(1).sub(smoothstep(8, 140, d));
      c = c.mul(mix(float(1), nz.mul(0.55).add(0.7), near));
    }
    if (opts.shade) c = c.mul(opts.shade(positionWorld.xz as never) as never);
    return c;
  })();
  // the sky environment exists mainly for the water; keep it from flattening the forests
  // near the viewer the beach often sits in the bluff's shade; let the sky fill it a little more
  mat.aoNode = opts.detail ? mix(float(0.75), float(0.32), smoothstep(30, 400, length(positionWorld.xz.sub(cameraPosition.xz)))) : float(0.32);
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  return mesh;
}
