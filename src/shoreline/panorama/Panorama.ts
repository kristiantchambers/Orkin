import { FRAG, VERT } from './shader';
import { paletteFor } from './palette';
import { moonIllumination, moonPosition, sunPosition } from '../../lib/astro';
import { bearingDeg, curvatureDropM, distanceM } from '../../lib/geo';
import { weatherAt, type Weather } from '../../lib/weather';
import { OrcaPod } from './pod';
import { ferryAt } from './ferry';

export interface PanoTier { bbox: [number, number, number, number] }
export interface PanoVantage {
  id: string;
  name: string;
  area: string;
  heading: number;
  lat: number;
  lon: number;
  ground: number;
}
export interface PanoManifest {
  vantages: Record<string, PanoVantage>;
  panorama: { samples: number; bands: number[]; eye: number };
  attribution: string;
}

export interface PanoramaOptions {
  lowPower?: boolean;
  reducedMotion?: boolean;
  onProgress?: (fraction: number, label: string) => void;
}

export interface AreaSpec { id: string; lat: number; lon: number; radius: number; color: [number, number, number] }

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The shoreline as a painted panorama: one full-screen shader over baked
 * ridgeline profiles. Cylindrical projection: x is bearing, y is elevation angle.
 */
export class Panorama {
  readonly canvas = document.createElement('canvas');
  private gl!: WebGL2RenderingContext;
  private prog!: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private tex: WebGLTexture | null = null;
  private ntex: WebGLTexture | null = null;
  vantage!: PanoVantage;
  private eye = 2.7;
  private bands: number[] = [];
  /** degrees; yaw is unwrapped so turning is continuous */
  yaw = 0;
  pitch = 1.3;
  hfov = 52;
  private target = { yaw: 0, pitch: 1.3, hfov: 52 };
  private running = false;
  private raf = 0;
  private last = 0;
  private clock = 40;
  private width = 1;
  private height = 1;
  sunAlt = 0;
  sunAz = 0;
  daylight = 1;
  weather: Weather = weatherAt(0);
  /** Real weather when known (live mode, forecast hours); falls back to the illustrative sequence. */
  weatherSource: ((ms: number) => Weather | null) | null = null;
  readonly pod = new OrcaPod();
  /** 0..1 blend into the binocular plate */
  private bino = 0;
  /** draw the pod in the SVG layer instead of the shader */
  svgOrcas = true;
  /** strength of the flat-value (screen-print) pass */
  poster = 0.85;
  private binoTarget = 0;
  private areas: (AreaSpec & { emphasis: number })[] = [];
  onFrame?: () => void;
  private disposed = false;
  private uniformsDirty = true;
  private moon = { az: 0, alt: -10, ill: 0, vis: 0 };

  constructor(private host: HTMLElement, private opts: PanoramaOptions = {}) {}

  async init(manifest: PanoManifest, vantageId: string) {
    const v = manifest.vantages[vantageId];
    if (!v) throw new Error(`unknown vantage ${vantageId}`);
    this.vantage = v;
    this.bands = manifest.panorama.bands;
    this.eye = v.ground + manifest.panorama.eye;
    const p = this.opts.onProgress ?? (() => {});
    p(0.1, 'Tracing the ridgelines');

    const gl = this.canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl;
    this.canvas.className = 'shore__canvas';
    this.canvas.setAttribute('aria-hidden', 'true');
    this.host.appendChild(this.canvas);

    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
    this.prog = prog;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const names = ['uProfile', 'uNormals', 'uRes', 'uCloudSeed', 'uRefAz', 'uBino', 'uBinoD', 'uPoster', 'uExag', 'uDbg', 'uYaw', 'uPitch', 'uHfov', 'uTime', 'uEye', 'uBands', 'uSun', 'uMoon', 'uDay', 'uCover', 'uMist', 'uHaze',
      'uZenith', 'uHorizon', 'uHazeSun', 'uHazeAway', 'uSunGlow', 'uForest', 'uOpen', 'uWater', 'uCloudLit', 'uCloudDark', 'uBeach',
      'uArea', 'uAreaCol', 'uAreaN', 'uOrca', 'uOrcaB', 'uOrcaN', 'uFerry', 'uBirds'];
    for (const n of names) this.u[n] = gl.getUniformLocation(prog, n);

    p(0.4, `Walking down to ${v.name}`);
    const res = await fetch(`${import.meta.env.BASE_URL}shoreline/${v.id}/panorama.bin`);
    if (!res.ok) throw new Error(`panorama ${res.status}`);
    const buf8 = await res.arrayBuffer();
    const N = manifest.panorama.samples;
    const B = this.bands.length - 1;
    const data = new Uint16Array(buf8, 0, B * N * 4);
    const normals = new Uint8Array(buf8, B * N * 8, B * N * 4);
    this.tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16UI, 3600, B * (N / 3600), 0, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.uniform1i(this.u.uProfile, 0);
    this.ntex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.ntex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 3600, B * (N / 3600), 0, gl.RGBA, gl.UNSIGNED_BYTE, normals);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.uniform1i(this.u.uNormals, 1);
    gl.uniform1fv(this.u.uBands, new Float32Array(this.bands));
    gl.uniform1f(this.u.uEye, this.eye);
    gl.uniform1f(this.u.uRefAz, v.heading + 180);
    // ridgelines drawn 1.6× taller than life, as panorama painters do; positions on the water are exact
    gl.uniform1f(this.u.uExag, 1.6);

    this.profile = data;
    this.computeSeaArc(data, N);
    this.yaw = this.target.yaw = v.heading;
    this.hfov = this.target.hfov = this.defaultFov();
    p(1, 'Ready');
    this.resize();
  }

  /** The arc of bearings that look out over water; turning is kept within it (it's a window to the sea). */
  private arc: { min: number; max: number } | null = null;
  private computeSeaArc(data: Uint16Array, N: number) {
    const per = N / 360;
    const blocked = (deg: number) => {
      const i = Math.round((((deg % 360) + 360) % 360) * per) % N;
      for (let b = 0; b < 4; b++) {
        const o = (b * N + i) * 4;
        if (data[o] && (data[o] / 65535) * 60 - 45 > 1.0) return true;
      }
      return false;
    };
    const h = this.vantage.heading;
    let lo = 0, hi = 0;
    while (lo > -180 && !blocked(h + lo - 1)) lo--;
    while (hi < 180 && !blocked(h + hi + 1)) hi++;
    this.arc = lo <= -180 && hi >= 180 ? null : { min: h + lo, max: h + hi };
  }
  private clampYaw(y: number, hfov = this.target.hfov) {
    if (!this.arc) return y;
    // compare in the arc's own unwrapped frame
    let rel = y;
    const mid = (this.arc.min + this.arc.max) / 2;
    while (rel - mid > 180) rel -= 360;
    while (rel - mid < -180) rel += 360;
    const half = (this.arc.max - this.arc.min) / 2;
    // keep most of the frame over water: the near shore may only frame the edge
    const margin = Math.min(hfov * 0.5, half);
    const c = Math.max(this.arc.min + margin, Math.min(this.arc.max - margin, rel));
    return y + (c - rel);
  }

  private profile: Uint16Array | null = null;
  /** Highest land (deg, as drawn: exaggerated, plus canopy) at a bearing; -90 if open sea. */
  landTop(az: number) {
    const d = this.profile;
    if (!d) return -90;
    const N = 14400, B = this.bands.length - 1;
    const i = Math.round((((az % 360) + 360) % 360) * (N / 360)) % N;
    let top = -90;
    for (let b = 0; b < B; b++) {
      const o = (b * N + i) * 4;
      if (!d[o]) continue;
      const ang = (d[o] / 65535) * 60 - 45;
      const dt = Math.exp((d[o + 2] / 65534) * Math.log(400000));
      const wl = (Math.atan2(-this.eye - (dt * dt) / (2 * 7_323_000), dt) * 180) / Math.PI;
      const ex = 1 + 0.6 * Math.min(1, Math.max(0, (dt - 1500) / 4500));
      top = Math.max(top, wl + (ang - wl) * ex + (dt < 22000 ? (52 / dt) * (180 / Math.PI) * 0.6 : 0));
    }
    return top;
  }

  defaultFov() {
    const w = this.host.clientWidth || 1200, h = this.host.clientHeight || 800;
    return w / h < 0.9 ? 30 : 52;
  }

  get heading() {
    return ((this.yaw % 360) + 360) % 360;
  }

  /** Report-area washes on the water. */
  setAreas(list: AreaSpec[]) {
    const prev = new Map(this.areas.map((a) => [a.id, a.emphasis]));
    this.areas = list.slice(0, 12).map((a) => ({ ...a, emphasis: prev.get(a.id) ?? 0.6 }));
    this.uniformsDirty = true;
    if (!this.running) this.render();
  }
  setAreaState(id: string, selected: boolean, recency: number) {
    const a = this.areas.find((x) => x.id === id);
    if (a) a.emphasis = (selected ? 1 : 0.55) * recency;
    this.uniformsDirty = true;
  }

  private timeMs = 0;
  /** the ferry keeps sailing in real time while the demo clock stands still */
  private clockOffsetMs() { return this.running ? (this.clock - 40) * 1000 : 0; }

  setTime(ms: number) {
    this.timeMs = ms;
    const v = this.vantage;
    const s = sunPosition(ms, v.lat, v.lon);
    const m = moonPosition(ms, v.lat, v.lon);
    this.sunAlt = s.altitude;
    this.sunAz = s.azimuth;
    this.daylight = smooth(-9, 3, s.altitude);
    this.weather = this.weatherSource?.(ms) ?? weatherAt(ms);
    const ill = moonIllumination(ms).fraction;
    this.moon = { az: m.azimuth, alt: m.altitude, ill, vis: smooth(-1, 2, m.altitude) * smooth(-2, -8, s.altitude) * 0.9 + smooth(-1, 2, m.altitude) * 0.1 };
    this.uniformsDirty = true;
    if (!this.running) this.render();
  }

  look(bearing: number, hfov?: number, pitch?: number, instant = false) {
    let y = bearing;
    while (y - this.yaw > 180) y -= 360;
    while (y - this.yaw < -180) y += 360;
    if (hfov) this.target.hfov = hfov;
    this.target.yaw = this.clampYaw(y);
    if (pitch !== undefined) this.target.pitch = pitch;
    if (instant || this.opts.reducedMotion || !this.running) {
      this.yaw = this.target.yaw;
      this.hfov = this.target.hfov;
      this.pitch = this.target.pitch;
      if (!this.running) this.render();
    }
  }

  /** Drag: degrees of bearing and elevation. */
  nudge(dyaw: number, dpitch: number) {
    this.target.yaw = this.clampYaw(this.target.yaw + dyaw);
    this.target.pitch = Math.max(-10, Math.min(14, this.target.pitch + dpitch));
    if (!this.running) {
      this.yaw = this.target.yaw;
      this.pitch = this.target.pitch;
      this.render();
    }
  }

  zoomBy(f: number) {
    this.target.hfov = Math.max(1.2, Math.min(100, this.target.hfov * f));
    this.target.yaw = this.clampYaw(this.target.yaw);
    if (!this.running) {
      this.hfov = this.target.hfov;
      this.render();
    }
  }

  /** Screen position of a point on the water (or `h` metres above it). */
  project(lat: number, lon: number, h = 0) {
    const v = this.vantage;
    const d = Math.max(1, distanceM(v.lat, v.lon, lat, lon));
    const az = bearingDeg(v.lat, v.lon, lat, lon);
    const el = (Math.atan2(h - this.eye - curvatureDropM(d), d) * 180) / Math.PI;
    const dpp = this.hfov / this.width;
    const dx = ((az - this.yaw + 540) % 360) - 180;
    const x = this.width / 2 + dx / dpp;
    const y = this.height / 2 - (el - this.pitch) / dpp;
    const s = this.host.clientWidth / this.width;
    return { x: x * s, y: y * s, visible: Math.abs(dx) < this.hfov / 2 + 5, distance: d, bearing: az };
  }

  /** Screen placement of the pod for the drawn plate: waterline point, pixels per metre, whales. */
  podScreen() {
    const whales = this.pod.layout();
    if (!whales.length) return null;
    const d = this.pod.distance;
    const brg = whales[0].bearing;
    const dpp = this.hfov / this.width;
    const s = this.host.clientWidth / this.width;
    const el = (Math.atan2(-this.eye - (d * d) / (2 * 7_323_000), d) * 180) / Math.PI;
    const dx = ((brg - this.yaw + 540) % 360) - 180;
    const x = (this.width / 2 + dx / dpp) * s;
    const y = (this.height / 2 - (el - this.pitch) / dpp) * s;
    const pxPerM = ((180 / Math.PI) / d / dpp) * s;
    return { x, y, pxPerM, whales, viewYaw: this.heading };
  }

  /** Show the labelled artistic impression of a pod at a report's location. */
  showPod(lat: number, lon: number, travelDeg: number, count: number) {
    const v = this.vantage;
    this.pod.show(distanceM(v.lat, v.lon, lat, lon), bearingDeg(v.lat, v.lon, lat, lon), travelDeg, count, this.opts.reducedMotion);
    this.binoTarget = 1;
    if (!this.running) this.bino = 1;
    this.uniformsDirty = true;
    if (!this.running) this.render();
  }
  hidePod() {
    this.pod.hide();
    this.binoTarget = 0;
    if (!this.running) this.bino = 0;
    if (!this.running) this.render();
  }

  private upload() {
    const gl = this.gl, u = this.u;
    const w = this.weather;
    const pal = paletteFor(this.sunAlt, w.cover, w.haze);
    const sunVis = smooth(-1.5, 1.5, this.sunAlt) * smooth(this.landTop(this.sunAz) - 0.1, this.landTop(this.sunAz) + 0.4, this.sunAlt);
    gl.uniform3f(u.uSun, this.sunAz, this.sunAlt, sunVis);
    gl.uniform4f(u.uMoon, this.moon.az, this.moon.alt, this.moon.ill, this.moon.alt > -1 ? this.moon.vis : 0);
    gl.uniform1f(u.uDay, this.daylight);
    // each vantage and each day gets its own sky
    const day = Math.floor((this.timeMs - 7 * 3_600_000) / 86_400_000);
    const vs = [...this.vantage.id].reduce((a, ch) => a + ch.charCodeAt(0), 0);
    gl.uniform2f(u.uCloudSeed, ((day * 7.31 + vs * 0.37) % 50), ((day * 3.17 + vs * 0.91) % 50));
    gl.uniform1f(u.uCover, w.cover);
    gl.uniform1f(u.uMist, w.mist);
    gl.uniform1f(u.uHaze, w.haze);
    for (const [k, name] of [['zenith', 'uZenith'], ['horizon', 'uHorizon'], ['hazeSun', 'uHazeSun'], ['hazeAway', 'uHazeAway'], ['sunGlow', 'uSunGlow'],
      ['forest', 'uForest'], ['open', 'uOpen'], ['water', 'uWater'], ['cloudLit', 'uCloudLit'], ['cloudDark', 'uCloudDark'], ['beach', 'uBeach']] as const) {
      gl.uniform3fv(u[name], pal[k]);
    }
    const v = this.vantage;
    const A = new Float32Array(48), C = new Float32Array(48);
    this.areas.forEach((a, i) => {
      A.set([bearingDeg(v.lat, v.lon, a.lat, a.lon), distanceM(v.lat, v.lon, a.lat, a.lon), a.radius, a.emphasis], i * 4);
      C.set([...a.color, 1], i * 4);
    });
    gl.uniform4fv(u.uArea, A);
    gl.uniform4fv(u.uAreaCol, C);
    gl.uniform1i(u.uAreaN, this.areas.length);
    this.uniformsDirty = false;
  }

  render() {
    if (this.disposed || !this.gl) return;
    const gl = this.gl, u = this.u;
    if (this.uniformsDirty) this.upload();
    gl.viewport(0, 0, this.width, this.height);
    gl.uniform2f(u.uRes, this.width, this.height);
    gl.uniform1f(u.uYaw, this.yaw);
    gl.uniform1f(u.uPitch, this.pitch);
    gl.uniform1f(u.uHfov, this.hfov);
    gl.uniform1f(u.uBino, this.bino);
    gl.uniform1f(u.uPoster, this.poster);
    gl.uniform1f(u.uBinoD, this.pod.distance || 1000);
    gl.uniform1i(u.uDbg, (this as unknown as { dbg?: number }).dbg ?? 0);
    gl.uniform1f(u.uTime, this.clock % 2000);
    // in binocular mode the whales are drawn as an SVG illustration over the plate (see OrcaPlate)
    const o = this.svgOrcas ? { a: new Float32Array(24), b: new Float32Array(24), n: 0 } : this.pod.uniforms(this.vantage.lat);
    gl.uniform4fv(u.uOrca, o.a);
    gl.uniform4fv(u.uOrcaB, o.b);
    gl.uniform1i(u.uOrcaN, o.n);
    // the ferry crosses on an illustrative schedule; gulls loaf about off the beach by day
    const f = ferryAt(this.timeMs + this.clockOffsetMs());
    if (f) {
      const v = this.vantage;
      const az = bearingDeg(v.lat, v.lon, f.lat, f.lon);
      const d = distanceM(v.lat, v.lon, f.lat, f.lon);
      gl.uniform4f(u.uFerry, az, d, Math.abs(Math.sin(((f.heading - az) * Math.PI) / 180)), d < 25_000 ? 1 : 0);
    } else gl.uniform4f(u.uFerry, 0, 1e6, 1, 0);
    // gulls come and go: each half hour of the week decides whether they're about, and where
    const slot = Math.floor(this.timeMs / 1_800_000);
    const h = (k: number) => { const x = Math.sin(slot * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    const day = this.daylight > 0.3 && this.weather.mist < 0.6 && h(1) > 0.45;
    gl.uniform4f(u.uBirds, this.vantage.heading + (h(2) - 0.5) * 70 + Math.sin(this.clock * 0.02) * 6, 4.5 + h(3) * 4 + Math.sin(this.clock * 0.013) * 0.6, 0, day && !this.opts.reducedMotion ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private frame = (now: number) => {
    if (this.disposed || !this.running) return;
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000);
    this.last = now;
    this.clock += dt;
    const k = 1 - Math.exp(-dt * 4);
    this.yaw += (this.target.yaw - this.yaw) * k;
    this.pitch += (this.target.pitch - this.pitch) * k;
    this.hfov *= Math.pow(this.target.hfov / this.hfov, k);
    this.pod.update(dt);
    this.bino += (this.binoTarget - this.bino) * (1 - Math.exp(-dt * 3));
    this.render();
    this.onFrame?.();
    this.raf = requestAnimationFrame(this.frame);
  };

  setRunning(run: boolean) {
    if (run === this.running) return;
    this.running = run;
    cancelAnimationFrame(this.raf);
    if (run) {
      this.last = 0;
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  async renderStill() {
    this.pod.settle();
    this.render();
    this.onFrame?.();
  }

  resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    const cap = this.opts.lowPower ? 1 : 1.5;
    const pr = Math.min(window.devicePixelRatio || 1, cap, Math.sqrt(2_400_000 / (w * h)));
    this.width = Math.max(1, Math.round(w * pr));
    this.height = Math.max(1, Math.round(h * pr));
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    if (!this.running) this.render();
  }

  /** Aspect of the view (for callers that size the binocular field). */
  get aspect() {
    return this.width / this.height;
  }

  dispose() {
    this.disposed = true;
    this.setRunning(false);
    if (this.gl) {
      this.gl.deleteTexture(this.tex);
      this.gl.deleteTexture(this.ntex);
      this.gl.deleteProgram(this.prog);
      this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    this.canvas.remove();
  }
}

