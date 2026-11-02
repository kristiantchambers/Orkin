import * as THREE from 'three/webgpu';
import { reflect, Fn, float, mix, normalize, positionLocal, positionWorld, smoothstep, texture, uniform, vec2, vec3, cameraPosition, length, max, pow, dot, saturate, sin, step, mx_noise_float } from 'three/tsl';

const R_EFF = 6_371_008.8 / (1 - 0.13);

/**
 * FFT ocean: a worker evolves a Tessendorf spectrum; its displacement and
 * normal maps drive a physically based water surface on a camera-centred
 * radial grid (dense underfoot, sparse toward the horizon).
 */
export class Ocean {
  readonly mesh: THREE.Mesh;
  private worker: Worker;
  private disp: THREE.DataTexture;
  private norm: THREE.DataTexture;
  private busy = false;
  private readonly N = 128;
  readonly patch = 96;
  sunDir = uniform(new THREE.Vector3(0, 1, 0));
  sunGain = uniform(1);
  envGain = uniform(1);
  private skyRadiance: ((d: unknown) => ReturnType<typeof vec3>) | null;
  sunColor = uniform(new THREE.Vector3(1, 1, 1));
  deepColor = uniform(new THREE.Vector3(0.0018, 0.016, 0.024));
  scatterColor = uniform(new THREE.Vector3(0.011, 0.145, 0.122));
  /** seconds, for the lapping shore foam */
  time = uniform(0);
  /** near-tier local rectangle (x0, z0, x1, z1) the shore mask covers */
  private shoreRect = uniform(new THREE.Vector4(0, 0, 1, 1));
  private shoreTex: THREE.Texture = Object.assign(new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1), { needsUpdate: true });
  private shoreNodes: { value: THREE.Texture }[] = [];

  constructor(lowPower = false, skyRadiance: ((d: never) => never) | null = null, wx: { cover: { value: number }; cloudShadow: (xz: never) => unknown } | null = null) {
    this.skyRadiance = skyRadiance as never;
    const N = this.N;
    const mk = () => {
      const t = new THREE.DataTexture(new Uint16Array(N * N * 4), N, N, THREE.RGBAFormat, THREE.HalfFloatType);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.needsUpdate = true;
      return t;
    };
    this.disp = mk();
    this.norm = mk();

    this.worker = new Worker(new URL('./fft.worker.ts', import.meta.url), { type: 'module' });
    this.worker.postMessage({ type: 'init', N, L: this.patch, wind: [3.2, 4.6], amplitude: 1, choppy: 0.9, rms: 0.065 });
    this.worker.onmessage = (e) => {
      if (e.data.type !== 'frame') return;
      (this.disp.image.data as Uint16Array).set(e.data.disp);
      (this.norm.image.data as Uint16Array).set(e.data.norm);
      this.disp.needsUpdate = true;
      this.norm.needsUpdate = true;
      this.busy = false;
    };

    // radial grid
    const rings = lowPower ? 140 : 220;
    const segs = lowPower ? 192 : 320;
    const r0 = 0.6;
    const r1 = 70_000;
    const pos = new Float32Array((rings + 1) * segs * 3);
    let k = 0;
    for (let i = 0; i <= rings; i++) {
      const r = i === 0 ? 0 : r0 * Math.pow(r1 / r0, (i - 1) / (rings - 1));
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        pos[k++] = Math.cos(a) * r;
        pos[k++] = 0;
        pos[k++] = Math.sin(a) * r;
      }
    }
    const idx: number[] = [];
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
      const a = i * segs + j, b = i * segs + ((j + 1) % segs);
      const c = (i + 1) * segs + j, d = (i + 1) * segs + ((j + 1) % segs);
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);

    // Unlit material: all water optics are explicit so both backends match.
    const mat = new THREE.MeshBasicNodeMaterial();
    const L = this.patch;
    const disp = this.disp;
    const norm = this.norm;

    mat.positionNode = Fn(() => {
      const p = positionLocal.toVar();
      const d = length(p.xz);
      const fade = float(1).sub(smoothstep(250, 2600, d));
      const wp = p.xz.add(cameraPosition.xz);
      const D = texture(disp, wp.div(L)).level(float(0)).xyz.mul(fade);
      const D2 = texture(disp, wp.div(L * 4.7).add(vec2(0.37, 0.11))).level(float(0)).xyz.mul(float(1).sub(smoothstep(900, 6000, d))).mul(0.55);
      const curv = d.mul(d).div(2 * R_EFF);
      return vec3(p.x.add(D.x).add(D2.x), D.y.add(D2.y).sub(curv), p.z.add(D.z).add(D2.z));
    })();

    mat.colorNode = Fn(() => {
      const wp = positionWorld.xz;
      const d = length(wp.sub(cameraPosition.xz));
      const a = texture(norm, wp.div(L));
      const b = texture(norm, wp.div(L * 4.7).add(vec2(0.37, 0.11))).xyz;
      const c = texture(norm, wp.div(L * 0.23).add(vec2(0.71, 0.53))).xyz;
      const wa = float(1).sub(smoothstep(60, 1800, d));
      const wb = smoothstep(40, 600, d).mul(0.7).add(0.25);
      const wc = float(1).sub(smoothstep(4, 90, d)).mul(0.6);
      // far away the surface averages out: flatten normals and widen the glitter
      const flat = smoothstep(350, 6000, d);
      const nx = a.x.mul(wa).add(b.x.mul(wb)).add(c.x.mul(wc)).mul(float(1).sub(flat.mul(0.7)));
      const nz = a.z.mul(wa).add(b.z.mul(wb)).add(c.z.mul(wc)).mul(float(1).sub(flat.mul(0.7)));
      const n = normalize(vec3(nx, 1, nz));
      const V = normalize(cameraPosition.sub(positionWorld));
      const R = reflect(V.negate(), n).toVar();
      R.y.assign(max(R.y, float(0.002)));
      const cosT = saturate(dot(n, V));
      const F = float(0.02).add(float(0.98).mul(pow(float(1).sub(cosT), 5)));
      const skyClear = (this.skyRadiance ? this.skyRadiance(R) : vec3(0.3, 0.4, 0.5)).mul(this.envGain);
      // under cloud the water reflects grey, not blue
      const cover = wx ? (wx.cover as never as ReturnType<typeof float>) : float(0);
      const sky = mix(skyClear, vec3(dot(skyClear, vec3(0.3, 0.5, 0.2))).mul(vec3(0.97, 1.0, 1.02)), smoothstep(0.3, 1, cover).mul(0.85));
      const shade = wx ? (wx.cloudShadow(wp as never) as ReturnType<typeof float>) : float(1);
      // sun glitter: a sharp lobe plus a broad sheen, roughened with distance
      const rs = saturate(dot(R, this.sunDir));
      const sharp = mix(float(2400), float(260), flat);
      const glitter = shade.mul(shade).mul(this.sunColor).mul(pow(rs, sharp).mul(mix(float(60), float(9), flat)).add(pow(rs, float(40)).mul(0.18))).mul(this.sunGain);
      // light scattered through backlit crests
      const back = pow(saturate(dot(V.negate(), this.sunDir.mul(vec3(1, 0.15, 1)).normalize())), 4);
      const crest = saturate(positionWorld.y.mul(2.5).add(0.45));
      const body = this.deepColor.add(this.scatterColor.mul(back.mul(crest).mul(0.9).add(0.12))).mul(this.sunGain.mul(0.8).add(0.2)).mul(shade.mul(0.4).add(0.6));
      const foam = a.w.mul(float(1).sub(smoothstep(60, 700, d))).mul(0.5);
      // lapping foam along the real coastline: the softened sea mask is ~0.5 at the waterline
      const sr = this.shoreRect;
      const suv = vec2(wp.x.sub(sr.x).div(sr.z.sub(sr.x)), wp.y.sub(sr.y).div(sr.w.sub(sr.y)));
      const inside = step(0, suv.x).mul(step(suv.x, 1)).mul(step(0, suv.y)).mul(step(suv.y, 1));
      const seaNode = texture(this.shoreTex, suv);
      this.shoreNodes.push(seaNode as never);
      const sea = seaNode.r;
      const wobble = mx_noise_float(vec3(wp.mul(0.05), this.time.mul(0.04))).mul(2.5);
      const lace = mx_noise_float(vec3(wp.mul(vec2(0.5, 0.5)), this.time.mul(0.2))).mul(0.5).add(0.5);
      // a lace of foam hugging the waterline, plus thin surge lines rolling in and fading
      const near = smoothstep(0.515, 0.47, sea);
      const edge = near.mul(smoothstep(0.45, 0.7, lace.add(near.mul(0.3))));
      const surge = smoothstep(0.86, 0.99, sin(sea.mul(46).sub(this.time.mul(0.7)).add(wobble))).mul(smoothstep(0.68, 0.52, sea)).mul(smoothstep(0.3, 0.7, lace)).mul(0.7);
      const shoreFoam = edge.mul(0.6).add(surge.mul(0.55)).mul(inside).mul(float(1).sub(smoothstep(400, 2500, d)));
      const col = mix(body, sky, F).add(glitter);
      return mix(col, vec3(0.78, 0.8, 0.79).mul(this.sunGain.mul(0.7).add(0.3)), saturate(foam.add(shoreFoam.mul(0.85))));
    })();

    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    void max;
  }


  /** Give the water the coastline of the near tier, so it can foam where it meets the beach. */
  setShore(mask: THREE.Texture, rect: { x0: number; x1: number; z0: number; z1: number }) {
    this.shoreTex = mask;
    for (const n of this.shoreNodes) n.value = mask;
    this.shoreRect.value.set(rect.x0, rect.z0, rect.x1, rect.z1);
  }

  /** Ask the worker for the surface at time t (s). Skips if a frame is in flight. */
  update(t: number) {
    if (this.busy) return;
    this.busy = true;
    this.worker.postMessage({ type: 'step', t });
  }

  /** Approximate surface height at a world point (for floating things). */
  dispose() {
    this.worker.terminate();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.disp.dispose();
    this.norm.dispose();
  }
}
