import * as THREE from 'three';
import { NOISE, SKY } from './glsl';
import { buildWaves, packWaves, sampleWaves, type Wave } from './waves';
import { buildOrcaGeometry, createOrcaMaterial, type OrcaSpec } from './orca';

/**
 * A moonlit Salish Sea at eye level: Gerstner ocean on a camera-fan grid,
 * a procedural night sky, and a small orca pod that surfaces and blows in
 * the moon path. One renderer, one scene; the host controls when it runs.
 */

const CAMERA_Z = 8;
const CAMERA_Y = 2.3;

const WATER_VERT = (n: number) => /* glsl */ `
  #define NW ${n}
  uniform float uTime;
  uniform vec4 uWaveA[NW];
  uniform vec4 uWaveB[NW];
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vCrest;
  varying float vDist;
  void main() {
    vec3 p = position;
    float dist = length(p.xz - cameraPosition.xz);
    vec3 disp = vec3(0.0);
    float sx = 0.0, sz = 0.0, sy = 0.0;
    for (int i = 0; i < NW; i++) {
      vec4 A = uWaveA[i];
      vec4 B = uWaveB[i];
      float a = A.w * (1.0 - smoothstep(B.w * 0.45, B.w, dist));
      float f = A.z * dot(A.xy, p.xz) - B.x * uTime + B.z;
      float c = cos(f), s = sin(f);
      float qa = B.y * a * A.w;
      disp.x += B.y * a * A.x * c;
      disp.z += B.y * a * A.y * c;
      disp.y += a * s;
      sx += A.x * A.z * a * c;
      sz += A.y * A.z * a * c;
      sy += B.y * A.z * a * s;
    }
    vec3 w = p + disp;
    vWorld = w;
    vNormal = normalize(vec3(-sx, 1.0 - sy, -sz));
    vCrest = sy;
    vDist = dist;
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }
`;

const WATER_FRAG = /* glsl */ `
  ${NOISE}
  ${SKY}
  uniform float uFogDensity;
  uniform vec4 uRipples[6];
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vCrest;
  varying float vDist;
  void main() {
    vec3 n = normalize(vNormal);
    // fine capillary detail, fading with distance
    float df = exp(-vDist * 0.018);
    vec3 n1 = noised(vWorld.xz * 0.9 + vec2(uTime * 0.11, uTime * 0.05));
    vec3 n2 = noised(vWorld.xz * 2.3 - vec2(uTime * 0.07, uTime * 0.13));
    vec3 n3 = noised(vWorld.xz * 5.1 + vec2(uTime * 0.21, -uTime * 0.09));
    vec2 g = n1.yz * 0.5 + n2.yz * 0.3 + n3.yz * 0.16;
    n = normalize(n + vec3(-g.x, 0.0, -g.y) * 0.22 * df);

    // surfacing ripples: expanding rings with a faint bioluminescent edge
    float ring = 0.0;
    float churn = 0.0;
    for (int i = 0; i < 6; i++) {
      vec4 r = uRipples[i];
      float age = uTime - r.z;
      if (r.w <= 0.0 || age < 0.0 || age > 9.0) continue;
      float d = length(vWorld.xz - r.xy);
      float rad = 0.9 + age * 2.1;
      float life = 1.0 - age / 9.0;
      float band = exp(-pow((d - rad) / (0.35 + age * 0.12), 2.0));
      ring += band * life * life * r.w;
      churn += exp(-d * d / (1.6 + age)) * smoothstep(3.0, 0.0, age) * r.w;
      n = normalize(n + vec3(normalize(vWorld.xz - r.xy + 0.001), 0.0).xzy * band * life * 0.25);
    }

    vec3 V = normalize(cameraPosition - vWorld);
    vec3 R = reflect(-V, n);
    R.y = abs(R.y);
    float F = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
    vec3 refl = skyBase(R);
    // moon glitter path: a sharp lobe and a softer sheen
    float md = max(dot(R, uMoonDir), 0.0);
    vec3 glitter = uMoonColor * (pow(md, 1600.0) * 60.0 + pow(md, 220.0) * 2.2 + pow(md, 40.0) * 0.08);

    vec3 deep = vec3(0.002, 0.010, 0.020);
    // light scattered through thin crests, sea-glass teal
    float crestH = smoothstep(-0.05, 0.4, vWorld.y);
    float back = pow(max(dot(-V, uMoonDir) * -1.0 + 0.6, 0.0), 2.0);
    vec3 sss = vec3(0.012, 0.075, 0.07) * crestH * (0.4 + back);
    vec3 col = mix(deep + sss, refl, F) + glitter;

    // crest foam, very restrained at night
    float foamN = noised(vWorld.xz * 1.6 + uTime * 0.2).x;
    float foam = smoothstep(0.62, 1.0, vCrest + foamN * 0.35) * 0.5;
    foam += churn * 0.9 + ring * 0.5;
    col += vec3(0.14, 0.17, 0.22) * foam * (0.35 + 0.65 * df);
    // bioluminescence sparks in disturbed water
    float spark = step(0.86, hash12(floor(vWorld.xz * 7.0) + floor(uTime * 3.0))) * (ring * 1.4 + churn * 0.8);
    col += vec3(0.20, 0.95, 0.82) * (ring * 0.05 + spark * 0.35);

    float fog = 1.0 - exp(-vDist * uFogDensity);
    vec3 hdir = normalize(vec3(-V.x, 0.0, -V.z));
    col = mix(col, skyBase(hdir), fog);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`;
const SKY_FRAG = /* glsl */ `
  ${NOISE}
  ${SKY}
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    gl_FragColor = vec4(skyFull(d), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const BLOW_VERT = /* glsl */ `
  attribute float aAge;
  attribute float aSeed;
  uniform float uPixelRatio;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float life = clamp(aAge / 3.2, 0.0, 1.0);
    gl_PointSize = (0.35 + life * 2.4) * (0.7 + aSeed * 0.6) * uPixelRatio * 420.0 / -mv.z;
    vAlpha = aAge < 0.0 ? 0.0 : pow(1.0 - life, 1.6) * smoothstep(0.0, 0.08, aAge);
  }
`;
const BLOW_FRAG = /* glsl */ `
  uniform vec3 uMoonColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(mix(vec3(0.5, 0.58, 0.72), uMoonColor, 0.5) * 0.9, a * a * vAlpha * 0.22);
    #include <colorspace_fragment>
  }
`;

interface PodMember {
  spec: OrcaSpec;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  lateral: number;
  along: number;
  period: number;
  offset: number;
  lastCycle: number;
  blown: boolean;
  broke: boolean;
}

export interface OceanOptions {
  /** number of orcas in the pod (0 hides them) */
  pod?: number;
  lowPower?: boolean;
}

export class OceanScene {
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(46, 1, 0.1, 3000);
  private waves: Wave[];
  private shared: Record<string, THREE.IUniform>;
  private water: THREE.Mesh;
  private members: PodMember[] = [];
  private ripples: THREE.Vector4[] = [];
  private rippleIndex = 0;
  private blow!: { points: THREE.Points; pos: Float32Array; vel: Float32Array; age: Float32Array; next: number };
  private running = false;
  private raf = 0;
  private elapsed = 0;
  private lastFrame = 0;
  private yaw = 0;
  private pitch = 0;
  private targetYaw = 0;
  private targetPitch = 0;
  private podX = 26;
  private disposed = false;
  private onPointer = (e: PointerEvent) => {
    this.targetYaw = -((e.clientX / window.innerWidth) * 2 - 1) * 0.045;
    this.targetPitch = ((e.clientY / window.innerHeight) * 2 - 1) * 0.02;
  };

  constructor(private host: HTMLElement, opts: OceanOptions = {}) {
    const low = opts.lowPower ?? false;
    this.renderer = new THREE.WebGLRenderer({ antialias: !low, alpha: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x02050b, 1);
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(this.renderer.domElement);

    const moonDir = new THREE.Vector3(0.36, 0.2, -1).normalize();
    this.shared = {
      uTime: { value: 0 },
      uMoonDir: { value: moonDir },
      uMoonColor: { value: new THREE.Color(0.86, 0.9, 1.0) },
      uFogDensity: { value: 0.0016 },
    };

    // sky dome
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(1500, 48, 24),
      new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: this.shared, side: THREE.BackSide, depthWrite: false }),
    );
    sky.renderOrder = -1;
    sky.frustumCulled = false;
    this.scene.add(sky);

    // ocean on a fan-shaped grid: dense near the viewer, sparse toward the horizon
    this.waves = buildWaves(low ? 7 : 10);
    const packed = packWaves(this.waves);
    const R = low ? 150 : 260;
    const C = low ? 150 : 280;
    const near = 0.5;
    const far = 1400;
    const pos = new Float32Array((R + 1) * (C + 1) * 3);
    let k = 0;
    for (let r = 0; r <= R; r++) {
      const d = near * Math.pow(far / near, r / R);
      for (let c = 0; c <= C; c++) {
        const th = (c / C - 0.5) * 2 * 1.45;
        pos[k++] = Math.sin(th) * d * 1.15;
        pos[k++] = 0;
        pos[k++] = CAMERA_Z - Math.cos(th) * d;
      }
    }
    const idx: number[] = [];
    for (let r = 0; r < R; r++) {
      for (let c = 0; c < C; c++) {
        const a = r * (C + 1) + c;
        const b = a + C + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    wg.setIndex(idx);
    for (let i = 0; i < 6; i++) this.ripples.push(new THREE.Vector4(0, 0, -100, 0));
    this.water = new THREE.Mesh(
      wg,
      new THREE.ShaderMaterial({
        vertexShader: WATER_VERT(this.waves.length),
        fragmentShader: WATER_FRAG,
        uniforms: {
          ...this.shared,
          uWaveA: { value: chunk4(packed.a) },
          uWaveB: { value: chunk4(packed.b) },
          uRipples: { value: this.ripples },
        },
      }),
    );
    this.water.frustumCulled = false;
    this.scene.add(this.water);

    this.buildPod(opts.pod ?? 3);
    this.buildBlow();

    this.camera.position.set(0, CAMERA_Y, CAMERA_Z);
    window.addEventListener('pointermove', this.onPointer, { passive: true });
    this.resize();
  }

  private buildPod(n: number) {
    const specs: (OrcaSpec & { lateral: number; along: number })[] = [
      { length: 8.2, male: true, lateral: 0, along: 0 },
      { length: 6.6, male: false, lateral: -4.5, along: 5 },
      { length: 4.6, male: false, lateral: -2.5, along: 9 },
      { length: 6.4, male: false, lateral: 4, along: -6 },
      { length: 5.2, male: false, lateral: 6.5, along: 3 },
    ];
    const geoCache = new Map<string, THREE.BufferGeometry>();
    specs.slice(0, n).forEach((s, i) => {
      const key = `${s.length}-${s.male}`;
      const geo = geoCache.get(key) ?? buildOrcaGeometry(s);
      geoCache.set(key, geo);
      const mat = createOrcaMaterial(this.shared, s);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.members.push({ spec: s, mesh, mat, lateral: s.lateral, along: s.along, period: 9 + i * 1.3, offset: i * 2.7, lastCycle: -1, blown: false, broke: false });
    });
  }

  private buildBlow() {
    const N = 360;
    const pos = new Float32Array(N * 3);
    const vel = new Float32Array(N * 3);
    const age = new Float32Array(N).fill(-1);
    const seed = new Float32Array(N).map(() => Math.random());
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aAge', new THREE.BufferAttribute(age, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        vertexShader: BLOW_VERT,
        fragmentShader: BLOW_FRAG,
        uniforms: { uMoonColor: this.shared.uMoonColor, uPixelRatio: { value: 1 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    points.frustumCulled = false;
    this.scene.add(points);
    this.blow = { points, pos, vel, age, next: 0 };
  }

  private emitBlow(at: THREE.Vector3) {
    const b = this.blow;
    for (let i = 0; i < 70; i++) {
      const j = b.next;
      b.next = (b.next + 1) % b.age.length;
      b.pos[j * 3] = at.x + (Math.random() - 0.5) * 0.15;
      b.pos[j * 3 + 1] = at.y;
      b.pos[j * 3 + 2] = at.z + (Math.random() - 0.5) * 0.15;
      const spread = 0.55;
      b.vel[j * 3] = (Math.random() - 0.5) * spread;
      b.vel[j * 3 + 1] = 3.2 + Math.random() * 2.6;
      b.vel[j * 3 + 2] = (Math.random() - 0.5) * spread;
      b.age[j] = -Math.random() * 0.25;
    }
  }

  private addRipple(x: number, z: number, strength: number) {
    const r = this.ripples[this.rippleIndex];
    this.rippleIndex = (this.rippleIndex + 1) % this.ripples.length;
    r.set(x, z, this.elapsed, strength);
  }

  private updatePod(t: number, dt: number) {
    const speed = 2.4;
    this.podX -= speed * dt;
    if (this.podX < -75) this.podX = 75;
    const podZ = -27 + Math.sin(t * 0.025) * 3;
    const q = new THREE.Quaternion();
    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    const qPitch = new THREE.Quaternion();
    const qRoll = new THREE.Quaternion();
    const yAt = (m: PodMember, tt: number) => {
      const u = (((tt + m.offset) / m.period) % 1 + 1) % 1;
      const win = 0.4;
      if (u > win) return { y: -2.8, s: -1, cycle: Math.floor((tt + m.offset) / m.period) };
      const s = u / win;
      const lift = Math.pow(Math.sin(Math.PI * s), 0.75);
      return { y: -2.8 + lift * (2.8 - 0.52 * (m.spec.length / 7)), s, cycle: Math.floor((tt + m.offset) / m.period) };
    };
    for (const m of this.members) {
      const x = this.podX + m.along;
      const z = podZ + m.lateral;
      const cur = yAt(m, t);
      const ahead = yAt(m, t + 0.08);
      const vy = (ahead.y - cur.y) / 0.08;
      const pitch = Math.atan2(vy, speed) * 0.9;
      const surf = sampleWaves(this.waves, x, z, t);
      m.mesh.position.set(x, cur.y + surf.y * 0.6, z);
      qPitch.setFromAxisAngle(new THREE.Vector3(0, 0, 1), pitch);
      qRoll.setFromAxisAngle(new THREE.Vector3(1, 0, 0), surf.dz * 0.3);
      q.copy(qYaw).multiply(qPitch).multiply(qRoll);
      m.mesh.quaternion.copy(q);
      m.mat.uniforms.uFlexPhase.value = t * Math.PI * 2 * 0.5 + m.offset;

      if (cur.cycle !== m.lastCycle) {
        m.lastCycle = cur.cycle;
        m.blown = false;
        m.broke = false;
      }
      const visible = Math.abs(x) < 55;
      if (visible && cur.s > 0.12 && !m.broke) {
        m.broke = true;
        this.addRipple(x - m.spec.length * 0.1, z, 0.9);
      }
      if (visible && cur.s > 0.3 && !m.blown) {
        m.blown = true;
        const local = new THREE.Vector3(m.spec.length * 0.42 - m.spec.length * 0.13, 0.62 * (m.spec.length / 7), 0);
        const world = local.applyQuaternion(m.mesh.quaternion).add(m.mesh.position);
        world.y = Math.max(world.y, 0.25);
        this.emitBlow(world);
        this.addRipple(world.x, world.z, 0.6);
      }
    }
    // blow particles
    const b = this.blow;
    for (let i = 0; i < b.age.length; i++) {
      if (b.age[i] === -1) continue;
      b.age[i] += dt;
      if (b.age[i] < 0) continue;
      if (b.age[i] > 3.2) {
        b.age[i] = -1;
        b.pos[i * 3 + 1] = -100;
        continue;
      }
      const drag = Math.exp(-dt * 1.6);
      b.vel[i * 3] = b.vel[i * 3] * drag + 0.35 * dt; // gentle breeze
      b.vel[i * 3 + 1] = b.vel[i * 3 + 1] * drag - 0.6 * dt;
      b.vel[i * 3 + 2] *= drag;
      b.pos[i * 3] += b.vel[i * 3] * dt;
      b.pos[i * 3 + 1] += b.vel[i * 3 + 1] * dt;
      b.pos[i * 3 + 2] += b.vel[i * 3 + 2] * dt;
    }
    const g = b.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.aAge.needsUpdate = true;
  }

  private frame = (now: number) => {
    if (this.disposed) return;
    const dt = Math.min(0.05, (now - (this.lastFrame || now)) / 1000);
    this.lastFrame = now;
    this.elapsed += dt;
    this.step(dt);
    if (this.running) this.raf = requestAnimationFrame(this.frame);
  };

  private step(dt: number) {
    const t = this.elapsed;
    this.shared.uTime.value = t;
    this.updatePod(t, dt);
    // camera: gentle bob with the swell and a whisper of pointer parallax
    const s = sampleWaves(this.waves, 0, CAMERA_Z, t);
    this.yaw += (this.targetYaw - this.yaw) * Math.min(1, dt * 1.5);
    this.pitch += (this.targetPitch - this.pitch) * Math.min(1, dt * 1.5);
    this.camera.position.y = CAMERA_Y + s.y * 0.55;
    this.camera.rotation.set(0.035 + this.pitch + s.dz * 0.04, this.yaw, s.dx * 0.035, 'YXZ');
    this.renderer.render(this.scene, this.camera);
  }

  /** Render one still frame at a pleasing moment (for reduced motion / inactive). */
  renderStill() {
    if (this.elapsed === 0) {
      // advance so an orca is surfacing in the moon path
      this.podX = 22;
      for (let i = 0; i < 40; i++) this.step(0.1);
    } else this.step(0);
  }

  setRunning(run: boolean) {
    if (run === this.running) return;
    this.running = run;
    cancelAnimationFrame(this.raf);
    if (run) {
      this.lastFrame = 0;
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    const pr = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(2_400_000 / (w * h)));
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    (this.blow.points.material as THREE.ShaderMaterial).uniforms.uPixelRatio.value = pr;
    this.camera.aspect = w / h;
    // keep the horizon composition on tall/narrow screens
    this.camera.fov = w / h < 1 ? 62 : 46;
    this.camera.updateProjectionMatrix();
    if (!this.running) this.step(0);
  }

  dispose() {
    this.disposed = true;
    this.setRunning(false);
    window.removeEventListener('pointermove', this.onPointer);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function chunk4(flat: number[]) {
  const out: THREE.Vector4[] = [];
  for (let i = 0; i < flat.length; i += 4) out.push(new THREE.Vector4(flat[i], flat[i + 1], flat[i + 2], flat[i + 3]));
  return out;
}
