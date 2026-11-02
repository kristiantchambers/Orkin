import * as THREE from 'three/webgpu';
import { pass, renderOutput, uniform, vec2, vec3, vec4, float, uv, screenUV, Fn, mix, smoothstep, length } from 'three/tsl';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { smaa } from 'three/examples/jsm/tsl/display/SMAANode.js';
import { buildTier, loadHeights, localRect, type TierMeta } from './terrain';
import { Ocean } from './ocean';
import { SkyRig } from './sky';
import { makeSkyRadiance } from './skyModel';
import { Pod } from './orcas';
import { painterly } from './painterly';
import { ReportAreas } from './areas';
import { buildBeach, buildTrees, groundAt, imageLum, seaMaskTexture } from './details';
import { toLocal, curvatureDropM } from '../lib/geo';
import { weatherAt, type Weather } from '../lib/weather';

export interface VantageManifest {
  id: string;
  name: string;
  area: string;
  heading: number;
  far: string;
  lat: number;
  lon: number;
  ground: number;
  near: TierMeta;
  mid: TierMeta;
}
export interface ShoreManifest {
  vantages: Record<string, VantageManifest>;
  far: Record<string, TierMeta>;
  attribution: string;
}

const DEG = Math.PI / 180;
const EYE = 1.7;

export interface ShorelineOptions {
  lowPower?: boolean;
  reducedMotion?: boolean;
  onProgress?: (fraction: number, label: string) => void;
}

/**
 * Eye-level view from a real shoreline: 3DEP terrain with orthoimagery,
 * an FFT ocean, a physically based sky placed by real sun and moon positions,
 * aerial-perspective haze, and a gentle post chain.
 */
export class ShorelineScene {
  renderer!: THREE.WebGPURenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, 1, 0.3, 450_000);
  sky!: SkyRig;
  ocean!: Ocean;
  readonly pod = new Pod();
  readonly areas = new ReportAreas();
  vantage!: VantageManifest;
  backend: 'webgpu' | 'webgl2' = 'webgl2';
  private pipeline!: THREE.RenderPipeline;
  private running = false;
  private clock = 0;
  private last = 0;
  private fftAcc = 0;
  private grain = uniform(0);
  readonly exposure = uniform(1.45);
  /** 1 = painted plate, 0 = photographic */
  readonly paint = uniform(1);
  private paintTarget = 1;
  private nightU = uniform(0);
  private timeU = uniform(0);
  private wind = new THREE.Vector3(0.55, 0, -0.8);
  yaw = 0; // radians, 0 = north, positive = clockwise (east)
  pitch = -0.025;
  fov = 52;
  private target = { yaw: 0, pitch: -0.02, fov: 52 };
  onFrame?: () => void;
  private disposed = false;

  constructor(private host: HTMLElement, private opts: ShorelineOptions = {}) {}

  async init(manifest: ShoreManifest, vantageId: string) {
    const v = manifest.vantages[vantageId];
    if (!v) throw new Error(`unknown vantage ${vantageId}`);
    this.vantage = v;
    const p = this.opts.onProgress ?? (() => {});
    p(0.05, 'Starting the renderer');

    this.renderer = new THREE.WebGPURenderer({ antialias: false, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
    await this.renderer.init();
    this.backend = (this.renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'webgpu' : 'webgl2';
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = 'shore__canvas';
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.host.appendChild(this.renderer.domElement);

    this.camera.position.set(0, v.ground + EYE, 0);
    this.camera.rotation.order = 'YXZ';
    this.yaw = this.target.yaw = v.heading * DEG;

    // sky & light
    this.sky = new SkyRig(v.lat, v.lon);
    this.scene.add(this.sky.sky, this.sky.stars, this.sky.moon, this.sky.mistDome, this.sky.sun, this.sky.moonLight, this.sky.hemi);
    this.scene.fogNode = this.sky.fogNode();

    // ocean
    p(0.15, 'Raising the sea');
    this.ocean = new Ocean(this.opts.lowPower, makeSkyRadiance(this.sky.sky) as never, this.sky);
    this.scene.add(this.ocean.mesh);

    // terrain tiers
    const base = `${import.meta.env.BASE_URL}shoreline/`;
    const loader = new THREE.TextureLoader();
    const tex = (url: string) =>
      new Promise<THREE.Texture>((res, rej) =>
        loader.load(url, (t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.anisotropy = 8;
          t.generateMipmaps = true;
          t.minFilter = THREE.LinearMipmapLinearFilter;
          res(t);
        }, undefined, rej),
      );
    const farMeta = manifest.far[v.far];
    p(0.25, 'Laying down the Olympics');
    const [farH, farI] = await Promise.all([loadHeights(`${base}far-${v.far}-height.png`, farMeta), tex(`${base}far-${v.far}-image.jpg`)]);
    p(0.45, 'Shaping Vashon and the Narrows');
    const [midH, midI] = await Promise.all([loadHeights(`${base}${v.id}/mid-height.png`, v.mid), tex(`${base}${v.id}/mid-image.jpg`)]);
    p(0.65, `Walking down to ${v.name}`);
    const [nearH, nearI] = await Promise.all([loadHeights(`${base}${v.id}/near-height.png`, v.near), tex(`${base}${v.id}/near-image.jpg`)]);
    const low = this.opts.lowPower;
    const midRect = localRect(v.lat, v.lon, v.mid.bbox, 60);
    const nearRect = localRect(v.lat, v.lon, v.near.bbox, 15);
    this.scene.add(buildTier({ vlat: v.lat, vlon: v.lon, bbox: farMeta.bbox, grid: farH, seg: low ? [260, 240] : [420, 390], image: farI, hole: midRect, seaDepth: -30, shade: (xz) => this.sky.cloudShadow(xz) }));
    this.scene.add(buildTier({ vlat: v.lat, vlon: v.lon, bbox: v.mid.bbox, grid: midH, seg: low ? [300, 300] : [520, 520], image: midI, hole: nearRect, seaDepth: -12, shade: (xz) => this.sky.cloudShadow(xz) }));
    this.scene.add(buildTier({ vlat: v.lat, vlon: v.lon, bbox: v.near.bbox, grid: nearH, seg: low ? [256, 256] : [511, 511], image: nearI, hole: null, detail: true, seaDepth: -6, shade: (xz) => this.sky.cloudShadow(xz) }));

    // step back from the waterline onto the dry beach, so there is foreground to stand in
    p(0.75, 'Planting the firs');
    const near = { meta: v.near, grid: nearH, image: nearI };
    const mid = { meta: v.mid, grid: midH, image: midI };
    const hd = v.heading * DEG;
    const back = new THREE.Vector3(-Math.sin(hd), 0, Math.cos(hd));
    let eye = new THREE.Vector3(0, v.ground, 0);
    for (let r = 2; r <= 10; r += 1) {
      const g = groundAt(near, v.lat, v.lon, back.x * r, back.z * r);
      const lum = imageLum(near, v.lat, v.lon, back.x * r, back.z * r) ?? 0;
      if (!g || g.sea > 0.01 || g.h > v.ground + 2.5 || lum < 0.3) break;
      eye = new THREE.Vector3(back.x * r, Math.max(g.h, 0.4), back.z * r);
    }
    this.camera.position.set(eye.x, eye.y + EYE, eye.z);
    this.scene.add(buildTrees(v.lat, v.lon, [near, mid], !!low));
    this.scene.add(buildBeach(v.lat, v.lon, near, eye, hd));
    const shore = seaMaskTexture(near);
    this.ocean.setShore(shore, localRect(v.lat, v.lon, v.near.bbox, 0));

    this.scene.add(this.areas.group, this.pod.group);
    await this.pod.load().catch((e) => console.warn('orca model unavailable', e));

    // post: scene → bloom → ACES → SMAA → grain
    p(0.85, 'Waiting for the light');
    this.pipeline = new THREE.RenderPipeline(this.renderer);
    this.pipeline.outputColorTransform = false;
    const scenePass = pass(this.scene, this.camera);
    const hdr = scenePass.getTextureNode('output');
    const glow = bloom(hdr, 0.12, 0.4, 1.1);
    const graded = renderOutput(hdr.add(glow).mul(this.exposure), THREE.ACESFilmicToneMapping, THREE.SRGBColorSpace);
    const aa = smaa(graded);
    const grain = this.grain;
    this.pipeline.outputNode = Fn(() => {
      const c0 = painterly(aa.getTextureNode() as never, scenePass.getTextureNode('depth') as never, this.paint, this.nightU, this.timeU).toVar();
      // golden-hour grade: slight desaturation, warm highlights, cool shadows, soft S-curve
      const lum = c0.rgb.dot(vec3(0.2126, 0.7152, 0.0722));
      const desat = mix(vec3(lum), c0.rgb, float(0.8));
      const split = mix(vec3(0.94, 0.99, 1.03), vec3(1.1, 1.0, 0.86), smoothstep(0.05, 0.7, lum));
      const graded2 = desat.mul(split);
      const curve = graded2.mul(graded2).mul(float(3).sub(graded2.mul(2)));
      const c = vec4(mix(graded2, curve, float(0.35)), 1).toVar();
      // subtle film grain and vignette
      const n = Fn(() => {
        const p = screenUV.mul(vec2(1243.1, 857.3)).add(grain);
        return p.x.mul(12.9898).add(p.y.mul(78.233)).sin().mul(43758.5453).fract();
      })();
      const vig = mix(float(1), float(0.84), smoothstep(0.45, 1.05, length(uv().sub(0.5)).mul(1.4)));
      return vec4(c.rgb.mul(vig).add(n.sub(0.5).mul(0.022)), 1);
    })();

    this.resize();
    p(1, 'Ready');
  }

  weather: Weather = weatherAt(0);

  setTime(ms: number) {
    this.sky.setTime(ms);
    this.weather = weatherAt(ms);
    this.sky.setWeather(this.weather);
    this.nightU.value = 1 - this.sky.daylight;
    // the glitter path follows whichever light is up: the sun by day, the moon by night
    const moonLit = this.sky.sunAlt < -2 && this.sky.moonLight.intensity > 0.01;
    if (moonLit) {
      this.ocean.sunDir.value.copy(this.sky.moonDir);
      this.ocean.sunColor.value.set(0.78, 0.84, 1.0);
      this.ocean.sunGain.value = this.sky.moonLight.intensity * 2.4;
    } else {
      this.ocean.sunDir.value.copy(this.sky.sunDir);
      this.ocean.sunColor.value.set(this.sky.sunColor.r, this.sky.sunColor.g, this.sky.sunColor.b);
      this.ocean.sunGain.value = this.sky.sun.intensity / 5.2;
    }
    if (!this.running) this.render();
  }

  /** Painted (watercolour plate) or photographic rendering. */
  setPainted(on: boolean) {
    this.paintTarget = on ? 1 : 0;
    if (!this.running || this.opts.reducedMotion) {
      this.paint.value = this.paintTarget;
      this.render();
    }
  }

  /** Local (x, y, z) of a lon/lat on the sea surface, curvature included. */
  toWorld(lat: number, lon: number, y = 0) {
    const l = toLocal(this.vantage.lat, this.vantage.lon, lat, lon);
    const d = Math.hypot(l.east, l.north);
    return new THREE.Vector3(l.east, y - curvatureDropM(d), -l.north);
  }

  project(v: THREE.Vector3) {
    const p = v.clone().project(this.camera);
    const w = this.host.clientWidth, h = this.host.clientHeight;
    return { x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h, visible: p.z < 1 && p.z > -1 };
  }

  look(yawDeg: number, fov?: number, pitchDeg?: number, instant = false) {
    let yaw = yawDeg * DEG;
    // shortest turn
    while (yaw - this.yaw > Math.PI) yaw -= Math.PI * 2;
    while (yaw - this.yaw < -Math.PI) yaw += Math.PI * 2;
    this.target.yaw = yaw;
    if (fov) this.target.fov = fov;
    if (pitchDeg !== undefined) this.target.pitch = pitchDeg * DEG;
    if (instant || this.opts.reducedMotion) {
      this.yaw = this.target.yaw;
      this.fov = this.target.fov;
      this.pitch = this.target.pitch;
      this.applyCamera();
      if (!this.running) this.render();
    }
  }

  nudge(dyaw: number, dpitch: number) {
    this.target.yaw += dyaw;
    this.target.pitch = Math.max(-0.45, Math.min(0.5, this.target.pitch + dpitch));
    if (!this.running) {
      this.yaw = this.target.yaw;
      this.pitch = this.target.pitch;
      this.applyCamera();
      this.render();
    }
  }

  zoomBy(f: number) {
    this.target.fov = Math.max(4, Math.min(62, this.target.fov * f));
    if (!this.running) {
      this.fov = this.target.fov;
      this.applyCamera();
      this.render();
    }
  }

  get heading() {
    return ((((this.yaw / DEG) % 360) + 360) % 360);
  }

  private adapted = 1;
  /** Eye adaptation: looking toward a low sun, exposure eases down so the glitter path holds detail. */
  private targetExposure() {
    if (!this.sky) return 1.45;
    const f = new THREE.Vector3(0, 0, -1).applyEuler(this.camera.rotation);
    const toward = Math.max(0, f.dot(this.sky.sunDir));
    const lowSun = 1 - Math.min(1, Math.max(0, (this.sky.sunAlt - 2) / 30));
    const glare = Math.pow(Math.min(1, Math.max(0, (toward - 0.35) / 0.6)), 1.2) * (0.4 + 0.6 * lowSun) * this.sky.daylight;
    const night = 1 + 1.6 * (1 - this.sky.daylight);
    return 1.45 * Math.pow(0.16, glare) * night;
  }

  private applyCamera() {
    this.camera.rotation.set(this.pitch, -this.yaw, 0);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    if (!this.running) this.adapted = this.targetExposure();
    this.exposure.value = this.adapted;
  }

  private frame = (now: number) => {
    if (this.disposed) return;
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000);
    this.last = now;
    this.clock += dt;
    const k = 1 - Math.exp(-dt * 4);
    this.yaw += (this.target.yaw - this.yaw) * k;
    this.pitch += (this.target.pitch - this.pitch) * k;
    this.fov += (this.target.fov - this.fov) * k;
    this.adapted += (this.targetExposure() - this.adapted) * (1 - Math.exp(-dt * 1.8));
    this.applyCamera();
    this.fftAcc += dt;
    if (this.fftAcc > 1 / 30) {
      this.ocean.update(this.clock);
      this.fftAcc = 0;
    }
    this.pod.update(dt, this.wind);
    this.grain.value = (this.clock * 37.0) % 100;
    this.timeU.value = this.clock;
    this.ocean.time.value = this.clock;
    this.sky.wxTime.value = this.clock;
    this.paint.value += (this.paintTarget - this.paint.value) * (1 - Math.exp(-dt * 3));
    this.render();
    this.onFrame?.();
  };

  render() {
    this.applyCamera();
    this.pipeline.render();
  }

  setRunning(run: boolean) {
    if (run === this.running) return;
    this.running = run;
    if (run) {
      this.last = 0;
      this.renderer.setAnimationLoop(this.frame);
    } else {
      this.renderer.setAnimationLoop(null);
    }
  }

  /** A still, settled frame (reduced motion / paused). */
  async renderStill() {
    this.ocean.update(12.5);
    await new Promise((r) => setTimeout(r, 120));
    this.render();
    this.onFrame?.();
  }

  resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    const cap = this.opts.lowPower ? 1 : 1.5;
    const pr = Math.min(window.devicePixelRatio || 1, cap, Math.sqrt(3_200_000 / (w * h)));
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.applyCamera();
    if (!this.running && this.pipeline) this.render();
  }

  dispose() {
    this.disposed = true;
    this.setRunning(false);
    this.ocean?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | undefined;
      mat?.dispose?.();
    });
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }
}
