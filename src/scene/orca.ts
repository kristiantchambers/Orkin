import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NOISE, SKY } from './glsl';

/**
 * Procedural orca (Orcinus orca), built in metres with the snout at +x.
 * Body: a loft of elliptical cross-sections along the spine. Fins: thin
 * extrusions. Patterning (eye patch, white belly and flank lobe, grey
 * saddle) is baked into a per-vertex attribute. Dorso-ventral swimming flex
 * is applied in the vertex shader so every part bends together.
 */

const KEYS: [number, number, number, number][] = [
  // t (0 snout → 1 fluke notch), half-height, half-width, centerline y
  [0.0, 0.0, 0.0, -0.02],
  [0.02, 0.17, 0.16, -0.03],
  [0.06, 0.33, 0.3, -0.02],
  [0.12, 0.5, 0.45, 0.0],
  [0.2, 0.64, 0.56, 0.02],
  [0.3, 0.72, 0.6, 0.03],
  [0.4, 0.71, 0.57, 0.04],
  [0.52, 0.6, 0.46, 0.04],
  [0.64, 0.45, 0.31, 0.04],
  [0.76, 0.3, 0.16, 0.04],
  [0.86, 0.19, 0.08, 0.03],
  [0.94, 0.1, 0.05, 0.02],
  [1.0, 0.035, 0.03, 0.02],
];

function profile(t: number) {
  for (let i = 1; i < KEYS.length; i++) {
    if (t <= KEYS[i][0]) {
      const a = KEYS[i - 1];
      const b = KEYS[i];
      const u = (t - a[0]) / (b[0] - a[0]);
      const s = u * u * (3 - 2 * u);
      return { h: a[1] + (b[1] - a[1]) * s, w: a[2] + (b[2] - a[2]) * s, c: a[3] + (b[3] - a[3]) * s };
    }
  }
  return { h: 0.03, w: 0.03, c: 0.02 };
}

export interface OrcaSpec {
  length: number; // metres
  male: boolean;
}

function bodyGeometry(L: number, scale: number) {
  const SEG = 72;
  const RING = 36;
  const pos: number[] = [];
  const pattern: number[] = [];
  const idx: number[] = [];
  const snoutX = L * 0.42;
  for (let i = 0; i <= SEG; i++) {
    const t = Math.pow(i / SEG, 1.1);
    const p = profile(t);
    const x = snoutX - t * L;
    for (let j = 0; j <= RING; j++) {
      const a = (j / RING) * Math.PI * 2;
      const sa = Math.sin(a);
      const ca = Math.cos(a);
      // slightly flatter belly, fuller back
      const y = (p.c + p.h * (sa > 0 ? sa : sa * 0.88)) * scale;
      const z = p.w * ca * scale;
      pos.push(x, y, z);
      // pattern: [white, saddle]
      const side = sa; // -1 belly .. +1 back
      let white = 0;
      // belly + chin
      if (side < -0.25 && t > 0.015 && t < 0.62) white = 1;
      // flank lobe sweeping up behind the dorsal fin
      if (t > 0.5 && t < 0.72 && side < 0.05 + 0.5 * Math.sin(((t - 0.5) / 0.22) * Math.PI) - 0.4) white = Math.max(white, side < 0.15 ? 1 : 0);
      // eye patch: oval above and behind the eye
      const ex = (t - 0.165) / 0.06;
      const ey = (side - 0.18) / 0.16;
      if (ex * ex + ey * ey < 1 && Math.abs(ca) > 0.35) white = 1;
      // saddle patch behind the fin
      const sx = (t - 0.47) / 0.07;
      const saddle = side > 0.6 && sx * sx < 1 ? 1 - sx * sx : 0;
      pattern.push(white, saddle);
    }
  }
  for (let i = 0; i < SEG; i++) {
    for (let j = 0; j < RING; j++) {
      const a = i * (RING + 1) + j;
      const b = a + RING + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPattern', new THREE.Float32BufferAttribute(pattern, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function thin(shape: THREE.Shape, depth: number, pattern: [number, number] = [0, 0]) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: depth * 0.4, bevelSize: depth * 0.5, bevelSegments: 2, curveSegments: 18 });
  g.translate(0, 0, -depth / 2);
  g.deleteAttribute('uv');
  const n = g.getAttribute('position').count;
  const pat = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    pat[i * 2] = pattern[0];
    pat[i * 2 + 1] = pattern[1];
  }
  g.setAttribute('aPattern', new THREE.BufferAttribute(pat, 2));
  return g.index ? g.toNonIndexed() : g;
}

export function buildOrcaGeometry({ length: L, male }: OrcaSpec) {
  const scale = L / 7;
  const snoutX = L * 0.42;
  const parts: THREE.BufferGeometry[] = [bodyGeometry(L, scale).toNonIndexed()];

  // Dorsal fin (tall and straight in adult males, curved in females and juveniles)
  const fin = new THREE.Shape();
  const H = (male ? 1.75 : 0.95) * scale;
  const base = (male ? 1.05 : 0.95) * scale;
  fin.moveTo(0, 0);
  if (male) {
    fin.quadraticCurveTo(-0.08 * base, 0.55 * H, -0.26 * base, H);
    fin.quadraticCurveTo(-0.42 * base, 0.98 * H, -0.42 * base, 0.88 * H);
    fin.quadraticCurveTo(-0.52 * base, 0.4 * H, -base, 0);
  } else {
    fin.quadraticCurveTo(-0.15 * base, 0.7 * H, -0.62 * base, H);
    fin.quadraticCurveTo(-0.66 * base, 0.93 * H, -0.6 * base, 0.82 * H);
    fin.quadraticCurveTo(-0.62 * base, 0.35 * H, -base, 0);
  }
  fin.lineTo(0, 0);
  const finG = thin(fin, 0.07 * scale);
  const finT = 0.4;
  const pf = profile(finT);
  finG.translate(snoutX - finT * L + base * 0.35, (pf.c + pf.h) * scale - 0.06 * scale, 0);
  parts.push(finG);

  // Flukes (planform in x–z, notched)
  const fl = new THREE.Shape();
  const span = 1.1 * scale;
  fl.moveTo(0.05 * scale, 0);
  fl.quadraticCurveTo(-0.2 * scale, span * 0.55, -0.62 * scale, span);
  fl.quadraticCurveTo(-0.72 * scale, span * 0.98, -0.66 * scale, span * 0.8);
  fl.quadraticCurveTo(-0.5 * scale, span * 0.35, -0.6 * scale, 0.04 * scale);
  fl.lineTo(-0.55 * scale, 0);
  fl.lineTo(-0.6 * scale, -0.04 * scale);
  fl.quadraticCurveTo(-0.5 * scale, -span * 0.35, -0.66 * scale, -span * 0.8);
  fl.quadraticCurveTo(-0.72 * scale, -span * 0.98, -0.62 * scale, -span);
  fl.quadraticCurveTo(-0.2 * scale, -span * 0.55, 0.05 * scale, 0);
  const flG = thin(fl, 0.06 * scale);
  flG.rotateX(Math.PI / 2);
  flG.translate(snoutX - 0.93 * L, 0.02 * scale, 0);
  parts.push(flG);

  // Pectoral flippers: broad paddles
  for (const s of [-1, 1]) {
    const pec = new THREE.Shape();
    const pl = (male ? 1.25 : 0.85) * scale;
    pec.moveTo(0, 0);
    pec.quadraticCurveTo(-0.15 * pl, 0.42 * pl, -0.62 * pl, 0.48 * pl);
    pec.quadraticCurveTo(-1.0 * pl, 0.42 * pl, -0.92 * pl, 0.1 * pl);
    pec.quadraticCurveTo(-0.6 * pl, -0.12 * pl, -0.3 * pl, -0.1 * pl);
    pec.lineTo(0, 0);
    const pg = thin(pec, 0.05 * scale);
    pg.rotateX(Math.PI / 2);
    pg.rotateX(s * 0.55); // angle down
    const pt = 0.23;
    const pp = profile(pt);
    pg.translate(snoutX - pt * L, (pp.c - pp.h * 0.45) * scale, s * pp.w * 0.8 * scale);
    parts.push(pg);
  }

  const merged = mergeGeometries(parts, false)!;
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

const ORCA_VERT = /* glsl */ `
  attribute vec2 aPattern;
  uniform float uTime;
  uniform float uFlexPhase;
  uniform float uLength;
  uniform float uSnoutX;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vPattern;
  void main() {
    vec3 p = position;
    float t = clamp((uSnoutX - p.x) / uLength, 0.0, 1.0);
    float flex = pow(smoothstep(0.3, 1.0, t), 1.6);
    float ph = uFlexPhase - t * 2.2;
    p.y += flex * 0.22 * uLength / 7.0 * sin(ph);
    vec3 n = normal;
    // tilt normals with the local slope of the flex
    float slope = flex * 0.22 * cos(ph) * 2.2 / 7.0;
    n = normalize(n + vec3(slope, 0.0, 0.0) * 0.6);
    vec4 w = modelMatrix * vec4(p, 1.0);
    vWorld = w.xyz;
    vNormal = normalize(mat3(modelMatrix) * n);
    vPattern = aPattern;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const ORCA_FRAG = /* glsl */ `
  ${NOISE}
  ${SKY}
  uniform float uFogDensity;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vPattern;
  void main() {
    vec3 n = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 black = vec3(0.006, 0.007, 0.010);
    vec3 white = vec3(0.62, 0.66, 0.72);
    vec3 grey = vec3(0.12, 0.13, 0.15);
    vec3 albedo = mix(black, white, smoothstep(0.4, 0.6, vPattern.x));
    albedo = mix(albedo, grey, vPattern.y * 0.8 * (1.0 - vPattern.x));
    vec3 L = normalize(uMoonDir);
    float diff = max(dot(n, L), 0.0);
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(n, H), 0.0), 90.0) * 1.6 + pow(max(dot(n, H), 0.0), 18.0) * 0.12;
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
    vec3 amb = skyBase(n) * 0.9;
    vec3 col = albedo * (uMoonColor * diff * 0.75 + amb * 2.0);
    col += uMoonColor * spec * (0.35 + 0.65 * fres);
    col += skyBase(reflect(-V, n)) * fres * 0.9;
    // wet sheen just above the waterline
    col *= 1.0 + 0.4 * smoothstep(0.35, 0.0, vWorld.y) * step(0.0, vWorld.y);
    float d = length(vWorld - cameraPosition);
    float fog = 1.0 - exp(-d * uFogDensity);
    vec3 hdir = normalize(vec3(vWorld.x - cameraPosition.x, 0.0, vWorld.z - cameraPosition.z));
    col = mix(col, skyBase(hdir), fog);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createOrcaMaterial(shared: Record<string, THREE.IUniform>, spec: OrcaSpec) {
  return new THREE.ShaderMaterial({
    vertexShader: ORCA_VERT,
    fragmentShader: ORCA_FRAG,
    uniforms: {
      ...shared,
      uFlexPhase: { value: 0 },
      uLength: { value: spec.length },
      uSnoutX: { value: spec.length * 0.42 },
    },
  });
}
