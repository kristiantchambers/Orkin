// Builds public/models/orca.glb: an adult male and an adult female orca (Orcinus orca),
// each a skinned mesh on a 12-bone spine, with a painted UV skin texture embedded.
// Modelled here (not downloaded) so the asset's licence is simply this repository's.
// Run: npm run build:orca
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { PNG } from 'pngjs';
import { writeFileSync, mkdirSync } from 'node:fs';

// Node polyfill used by GLTFExporter for binary output
globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend?.(); this.onload?.({ target: this }); }); }
  readAsDataURL(blob) { blob.arrayBuffer().then((b) => { this.result = 'data:application/octet-stream;base64,' + Buffer.from(b).toString('base64'); this.onloadend?.(); }); }
};

// ── anatomy (normalised to body length 1; x forward, snout at x = 0, tail at x = -1) ──
// columns: t, half-height (dorsal), half-height (ventral), half-width, centreline y, section exponent
const KEYS = [
  [0.000, 0.000, 0.000, 0.000, -0.012, 2.0],
  [0.006, 0.030, 0.026, 0.030, -0.014, 2.0],
  [0.020, 0.054, 0.044, 0.050, -0.012, 2.1],
  [0.045, 0.074, 0.060, 0.068, -0.008, 2.2],
  [0.090, 0.090, 0.076, 0.084, -0.002, 2.3],
  [0.170, 0.103, 0.090, 0.094, 0.004, 2.3],
  [0.260, 0.110, 0.098, 0.096, 0.006, 2.25],
  [0.360, 0.108, 0.096, 0.090, 0.006, 2.2],
  [0.460, 0.098, 0.084, 0.076, 0.006, 2.1],
  [0.560, 0.082, 0.066, 0.057, 0.006, 2.0],
  [0.660, 0.064, 0.048, 0.036, 0.006, 1.85],
  [0.760, 0.048, 0.034, 0.020, 0.005, 1.65],
  [0.850, 0.034, 0.024, 0.012, 0.004, 1.5],
  [0.920, 0.022, 0.016, 0.010, 0.003, 1.6],
  [0.965, 0.012, 0.009, 0.010, 0.002, 1.8],
  [1.000, 0.004, 0.003, 0.006, 0.002, 2.0],
];
function profile(t) {
  for (let i = 1; i < KEYS.length; i++) if (t <= KEYS[i][0]) {
    const a = KEYS[i - 1], b = KEYS[i];
    const u = (t - a[0]) / (b[0] - a[0]);
    // Catmull-Rom-ish smoothing via neighbours
    const s = u * u * (3 - 2 * u);
    const lerp = (k) => a[k] + (b[k] - a[k]) * (0.35 * u + 0.65 * s);
    return { hd: lerp(1), hv: lerp(2), w: lerp(3), c: lerp(4), n: lerp(5) };
  }
  return { hd: 0.004, hv: 0.003, w: 0.006, c: 0.002, n: 2 };
}
const sgnPow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);

// skin painting in (t, theta) space; theta = 0 top centreline, ±π/2 flanks, π belly
function skin(t, th) {
  const side = Math.cos(th); // +1 top .. -1 belly
  const sm = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  let white = 0;
  // chin, throat and belly band
  const bellyEdge = t < 0.06 ? -0.15 - (t / 0.06) * 0.17 : t < 0.32 ? -0.32 - (t - 0.06) * 0.6 : -0.476 + (t - 0.32) * 0.2;
  if (t > 0.006 && t < 0.70) white = Math.max(white, sm(bellyEdge + 0.03, bellyEdge - 0.03, side));
  // flank lobes sweeping up behind the dorsal fin
  const lobeC = 0.555, lobeW = 0.085;
  const lobeTop = -0.05 + 0.32 * Math.exp(-Math.pow((t - lobeC) / lobeW, 2));
  if (t > 0.44 && t < 0.72) white = Math.max(white, sm(lobeTop + 0.03, lobeTop - 0.03, side) * sm(0.44, 0.47, t) * sm(0.72, 0.69, t));
  // eye patch: elongated oval above and behind the eye, tilted up toward the tail
  const ex = (t - 0.155) / 0.05;
  const ey = (side - (0.30 + (t - 0.155) * 1.2)) / 0.13;
  const eyeD = ex * ex + ey * ey;
  if (Math.abs(Math.sin(th)) > 0.25) white = Math.max(white, sm(1.08, 0.88, eyeD));
  // saddle patch behind the dorsal fin
  const sx = (t - 0.47) / 0.055;
  const saddle = side > 0.55 ? Math.max(0, 1 - sx * sx) * sm(0.55, 0.85, side) : 0;
  const black = [10, 11, 13], wh = [226, 230, 233], grey = [104, 110, 117];
  const mottle = 1;
  const c = black.map((b, i) => b + (wh[i] - b) * white);
  return c.map((v, i) => Math.min(255, (v + (grey[i] - v) * saddle * 0.85 * (1 - white)) * mottle));
}

const TEX_W = 1024, TEX_H = 512;
function paintTexture() {
  const png = new PNG({ width: TEX_W, height: TEX_H });
  for (let y = 0; y < TEX_H; y++) for (let x = 0; x < TEX_W; x++) {
    const t = x / (TEX_W - 1);
    const th = (y / (TEX_H - 1)) * Math.PI * 2 - Math.PI; // -π..π
    const [r, g, b] = skin(t, th);
    const i = (y * TEX_W + x) * 4;
    png.data[i] = r; png.data[i + 1] = g; png.data[i + 2] = b; png.data[i + 3] = 255;
  }
  // a pure-black and pure-white swatch in the corner for appendages
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const i = (y * TEX_W + x) * 4; png.data[i] = png.data[i + 1] = png.data[i + 2] = 10;
    const j = (y * TEX_W + x + 16) * 4; png.data[j] = 226; png.data[j + 1] = 230; png.data[j + 2] = 233;
  }
  return PNG.sync.write(png);
}
const BLACK_UV = [4 / TEX_W, 1 - 4 / TEX_H];
const WHITE_UV = [20 / TEX_W, 1 - 4 / TEX_H];

function body(L) {
  const SEG = 150, RING = 64;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= SEG; i++) {
    const t = Math.pow(i / SEG, 1.12);
    const p = profile(t);
    for (let j = 0; j <= RING; j++) {
      const th = (j / RING) * Math.PI * 2 - Math.PI;
      const c = Math.cos(th), s = Math.sin(th);
      const e = 2 / p.n;
      const y = (p.c + (c > 0 ? p.hd : p.hv) * sgnPow(c, e)) * L;
      const z = p.w * sgnPow(s, e) * L;
      pos.push(-t * L, y, z);
      uv.push(t, (th + Math.PI) / (Math.PI * 2));
    }
  }
  for (let i = 0; i < SEG; i++) for (let j = 0; j < RING; j++) {
    const a = i * (RING + 1) + j, b = a + RING + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Loft an appendage from airfoil sections. sections: {pos:[x,y,z], chord, thick, axis:'y'|'z'} along a span. */
function foil(sections, spanAxis, flatAxis, uvFor) {
  const N = 28; // points around the airfoil
  const pos = [], uv = [], idx = [];
  sections.forEach((s) => {
    for (let k = 0; k <= N; k++) {
      const a = (k / N) * Math.PI * 2;
      // cosine-spaced chord position, NACA-like thickness
      const xc = (1 - Math.cos(a)) / 2; // 0 leading .. 1 trailing .. 0
      const th = 5 * s.thick * (0.2969 * Math.sqrt(xc) - 0.126 * xc - 0.3516 * xc * xc + 0.2843 * xc ** 3 - 0.1036 * xc ** 4);
      const side = a < Math.PI ? 1 : -1;
      const p = new THREE.Vector3(...s.pos);
      p.x -= xc * s.chord;
      p[flatAxis] += side * th * s.chord;
      pos.push(p.x, p.y, p.z);
      uv.push(...uvFor(side));
    }
  });
  for (let i = 0; i < sections.length - 1; i++) for (let k = 0; k < N; k++) {
    const a = i * (N + 1) + k, b = a + N + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  // cap the tip
  const tip = sections.length - 1;
  const c0 = tip * (N + 1);
  for (let k = 1; k < N - 1; k++) idx.push(c0, c0 + k, c0 + k + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function dorsalFin(L, male) {
  const t0 = 0.36, p = profile(t0);
  const baseY = (p.c + p.hd) * L - 0.035 * L;
  const H = male ? 0.235 * L : 0.135 * L;
  const baseChord = male ? 0.135 * L : 0.14 * L;
  const secs = [];
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const chord = male ? baseChord * (1 - 0.88 * f) : baseChord * (1 - 0.8 * Math.pow(f, 0.85));
    // sweep: male mostly upright, female falcate (curving back toward the tip)
    const sweep = male ? 0.05 * L * f + 0.02 * L * f * f : 0.02 * L * f + 0.11 * L * Math.pow(f, 2.2);
    secs.push({ pos: [-t0 * L - sweep + 0.03 * L, baseY + H * f, 0], chord, thick: 0.2 - 0.08 * f });
  }
  return foil(secs, 'y', 'z', () => BLACK_UV);
}

function flukes(L) {
  const secs = [];
  const span = 0.13 * L;
  const n = 14;
  for (const side of [1, -1]) {
    const part = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const chord = 0.09 * L * (1 - 0.82 * Math.pow(f, 1.4)) + 0.008 * L;
      const sweep = 0.055 * L * Math.pow(f, 1.6);
      part.push({ pos: [-0.94 * L - sweep, 0.003 * L - 0.006 * L * f * f, side * span * f], chord, thick: 0.12 - 0.05 * f });
    }
    secs.push(foil(part, 'z', 'y', (s) => (s > 0 ? BLACK_UV : WHITE_UV)));
  }
  return secs;
}

function flippers(L, male) {
  const out = [];
  const t0 = 0.2, p = profile(t0);
  const len = (male ? 0.17 : 0.12) * L;
  const n = 12;
  for (const side of [1, -1]) {
    const secs = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const chord = (male ? 0.1 : 0.075) * L * Math.sqrt(Math.max(0.02, 1 - Math.pow(f * 1.05 - 0.05, 2) * 0.9)) * (1 - 0.25 * f);
      secs.push({ pos: [-t0 * L - 0.03 * L * f, 0, side * f * len], chord, thick: 0.16 });
    }
    const g = foil(secs, 'z', 'y', () => BLACK_UV);
    // angle down and back, attach low on the flank
    g.rotateX(side * 0.62);
    g.rotateY(side * 0.35);
    g.translate(0, (p.c - p.hv * 0.55) * L, side * p.w * 0.75 * L);
    out.push(g);
  }
  return out;
}

function buildOrca(name, L, male) {
  const parts = [body(L), dorsalFin(L, male), ...flukes(L), ...flippers(L, male)];
  const geo = mergeGeometries(parts, false);
  geo.computeVertexNormals();
  // spine: 12 bones from snout to fluke notch
  const B = 12;
  const bones = [];
  for (let i = 0; i < B; i++) {
    const b = new THREE.Bone();
    b.name = `${name}_spine_${String(i).padStart(2, '0')}`;
    const t = i / (B - 1);
    if (i === 0) b.position.set(0, 0, 0);
    else b.position.set(-L / (B - 1), 0, 0);
    if (i > 0) bones[i - 1].add(b);
    bones.push(b);
    void t;
  }
  const pos = geo.getAttribute('position');
  const si = new Uint16Array(pos.count * 4), sw = new Float32Array(pos.count * 4);
  for (let v = 0; v < pos.count; v++) {
    const t = Math.min(1, Math.max(0, -pos.getX(v) / L)) * (B - 1);
    const i0 = Math.min(B - 2, Math.floor(t));
    const f = t - i0;
    si[v * 4] = i0; si[v * 4 + 1] = i0 + 1;
    sw[v * 4] = 1 - f; sw[v * 4 + 1] = f;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  const mat = new THREE.MeshStandardMaterial({ name: 'OrcaSkin', color: 0xffffff, roughness: 0.38, metalness: 0 });
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.name = name;
  const root = new THREE.Group();
  root.name = `${name}_rig`;
  root.add(bones[0]);
  root.add(mesh);
  mesh.bind(new THREE.Skeleton(bones));
  // centre the animal: origin at mid-length on the spine
  root.position.set(0, 0, 0);
  root.userData = { length: L, sex: male ? 'male' : 'female' };
  return root;
}

const scene = new THREE.Scene();
const male = buildOrca('OrcaMale', 8.2, true);
const female = buildOrca('OrcaFemale', 6.6, false);
female.position.z = 4;
scene.add(male, female);

const exporter = new GLTFExporter();
const glb = await new Promise((resolve, reject) => exporter.parse(scene, resolve, reject, { binary: true }));

// embed the painted skin texture into the GLB (exporter would need a canvas for images)
function embedTexture(glbBuf, pngBuf) {
  const dv = new DataView(glbBuf);
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glbBuf, 20, jsonLen)));
  const binStart = 20 + jsonLen;
  const binLen = dv.getUint32(binStart, true);
  let bin = Buffer.from(new Uint8Array(glbBuf, binStart + 8, binLen));
  const pad = (n) => (4 - (n % 4)) % 4;
  const offset = bin.length;
  bin = Buffer.concat([bin, pngBuf, Buffer.alloc(pad(pngBuf.length))]);
  json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: pngBuf.length });
  json.buffers[0].byteLength = bin.length;
  json.images = [{ bufferView: json.bufferViews.length - 1, mimeType: 'image/png', name: 'orca-skin' }];
  json.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 10497 }];
  json.textures = [{ sampler: 0, source: 0 }];
  for (const m of json.materials) m.pbrMetallicRoughness = { ...(m.pbrMetallicRoughness || {}), baseColorTexture: { index: 0 } };
  json.asset.generator = 'Orkin build-orca.mjs (three.js GLTFExporter)';
  json.asset.copyright = 'Orkin project — modelled procedurally for this repository';
  let jsonBuf = Buffer.from(JSON.stringify(json));
  jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(pad(jsonBuf.length), 0x20)]);
  const total = 12 + 8 + jsonBuf.length + 8 + bin.length;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBuf.length, 12); out.writeUInt32LE(0x4e4f534a, 16); jsonBuf.copy(out, 20);
  const b0 = 20 + jsonBuf.length;
  out.writeUInt32LE(bin.length, b0); out.writeUInt32LE(0x004e4942, b0 + 4); bin.copy(out, b0 + 8);
  return out;
}

const out = embedTexture(glb, paintTexture());
mkdirSync(new URL('../public/models/', import.meta.url), { recursive: true });
writeFileSync(new URL('../public/models/orca.glb', import.meta.url), out);
console.log(`orca.glb ${(out.length / 1024).toFixed(0)} KB`);
