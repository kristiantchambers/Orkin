import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { NOISE, SKY } from './glsl';
import { EXTENT, project, type Relief } from './relief';

/**
 * A night-time relief diorama of the Salish Sea built from real elevation,
 * bathymetry and coastline. Sighting reports float on the water as soft
 * beacons; observations linked to the same group are joined by flowing
 * dashed light along mid-channel routes. Units are kilometres.
 */

const LAND_EXAG = 3.0; // vertical exaggeration on land (km → units)
const SEA_EXAG = 6.0; // and under water, so channels read as channels

export interface DioramaMarker {
  id: string;
  ids: string[];
  lon: number;
  lat: number;
  population: 'southern-resident' | 'biggs' | 'unknown';
  verification: 'confirmed' | 'corroborated' | 'unverified' | 'machine-flagged';
  ageHours: number;
  areaKm: number | null;
  label: string;
}
export interface DioramaTrail {
  key: string;
  groupId: string;
  population: DioramaMarker['population'];
  coords: [number, number][];
}

const POP_COLOR: Record<DioramaMarker['population'], THREE.Color> = {
  'southern-resident': new THREE.Color('#86f0e0'),
  biggs: new THREE.Color('#c9b8ff'),
  unknown: new THREE.Color('#dfe6ee'),
};
const FLAG_COLOR = new THREE.Color('#ead39a');

let glowTex: THREE.Texture | null = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.15, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

const TERRAIN_VERT = /* glsl */ `
  attribute float aHeight;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vH;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vH = aHeight;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const TERRAIN_FRAG = /* glsl */ `
  ${NOISE}
  ${SKY}
  uniform vec4 uExtent;
  uniform float uDaylight;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vH;
  float contour(float v, float step, float width) {
    float f = abs(fract(v / step + 0.5) - 0.5) * step;
    float fw = fwidth(v) * width;
    return 1.0 - smoothstep(0.0, fw, f);
  }
  void main() {
    vec3 n = normalize(vNormal);
    vec3 L = normalize(vec3(uMoonDir.x, max(uMoonDir.y, 0.35), uMoonDir.z));
    float diff = max(dot(n, L), 0.0);
    float slope = 1.0 - n.y;
    vec3 col;
    if (vH > 0.0) {
      float e = vH / 1000.0;
      vec3 low = vec3(0.026, 0.040, 0.060);
      vec3 forest = vec3(0.014, 0.030, 0.036);
      vec3 rock = vec3(0.075, 0.085, 0.110);
      vec3 snow = vec3(0.55, 0.62, 0.74);
      col = mix(low, forest, smoothstep(0.02, 0.25, e));
      col = mix(col, rock, smoothstep(0.7, 1.4, e) * 0.8 + slope * 0.4);
      col = mix(col, snow, smoothstep(1.55, 1.95, e) * (1.0 - smoothstep(0.35, 0.65, slope)));
      col *= 0.35 + diff * 1.25;
      col += vec3(0.25, 0.33, 0.45) * contour(vH, 250.0, 1.0) * 0.06;
    } else {
      float d = -vH;
      vec3 shelf = vec3(0.016, 0.070, 0.090);
      vec3 abyss = vec3(0.004, 0.016, 0.040);
      col = mix(shelf, abyss, smoothstep(5.0, 220.0, d));
      col *= 0.55 + diff * 0.7;
      col += vec3(0.30, 0.85, 0.80) * contour(vH, 50.0, 1.0) * 0.07 * (1.0 - smoothstep(150.0, 320.0, d));
    }
    // diorama edge: fade into the night
    float ex = min(vWorld.x - uExtent.x, uExtent.z - vWorld.x);
    float ez = min(vWorld.z - uExtent.y, uExtent.w - vWorld.z);
    float edge = smoothstep(0.0, 7.0, min(ex, ez));
    vec3 bg = vec3(0.004, 0.009, 0.020);
    col = mix(bg, col, edge);
    float dist = length(vWorld - cameraPosition);
    col = mix(col, bg, smoothstep(160.0, 420.0, dist));
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const WATER_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const WATER_FRAG = /* glsl */ `
  ${NOISE}
  ${SKY}
  uniform sampler2D uRelief;
  uniform vec4 uExtent;
  uniform float uMotion;
  varying vec3 vWorld;
  varying vec2 vUv;
  void main() {
    vec4 r = texture2D(uRelief, vec2(vUv.x, 1.0 - vUv.y));
    if (r.b < 0.5) discard;
    float h = (r.r * 255.0 * 256.0 + r.g * 255.0) / 8.0 - 400.0;
    float depth = max(-h, 0.0);
    float t = uTime * uMotion;
    vec3 n1 = noised(vWorld.xz * 1.6 + vec2(t * 0.05, t * 0.03));
    vec3 n2 = noised(vWorld.xz * 4.1 - vec2(t * 0.04, t * 0.07));
    vec2 g = n1.yz * 0.6 + n2.yz * 0.4;
    vec3 n = normalize(vec3(-g.x * 0.08, 1.0, -g.y * 0.08));
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 R = reflect(-V, n);
    float F = 0.02 + 0.98 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
    vec3 refl = skyBase(normalize(vec3(R.x, abs(R.y), R.z)));
    float md = max(dot(R, uMoonDir), 0.0);
    vec3 glitter = uMoonColor * (pow(md, 900.0) * 6.0 + pow(md, 90.0) * 0.25);
    vec3 body = mix(vec3(0.006, 0.034, 0.052), vec3(0.002, 0.009, 0.026), smoothstep(4.0, 120.0, depth));
    vec3 col = mix(body, refl, F * 0.8) + glitter;
    // breathing sea-glass shoreline
    float shore = 1.0 - smoothstep(3.0, 22.0, depth);
    col += vec3(0.20, 0.75, 0.70) * shore * (0.035 + 0.02 * sin(t * 0.8 + vWorld.x * 0.4 + vWorld.z * 0.3));
    float alpha = mix(0.72, 0.95, smoothstep(5.0, 90.0, depth));
    float ex = min(vWorld.x - uExtent.x, uExtent.z - vWorld.x);
    float ez = min(vWorld.z - uExtent.y, uExtent.w - vWorld.z);
    float edge = smoothstep(0.0, 7.0, min(ex, ez));
    float dist = length(vWorld - cameraPosition);
    vec3 bg = vec3(0.004, 0.009, 0.020);
    col = mix(col, bg, smoothstep(160.0, 420.0, dist));
    gl_FragColor = vec4(mix(bg, col, edge), mix(1.0, alpha, edge));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const RING_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uPhase;
  uniform float uStrength;
  uniform float uArea;     // 1 = approximate area: dashed boundary + soft fill
  uniform float uSelected;
  uniform float uBirth;    // seconds since this marker appeared
  uniform float uMotion;
  varying vec2 vUv;
  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;
    float a = 0.0;
    float t = uTime * uMotion;
    // slow ripples travelling outward
    for (int i = 0; i < 3; i++) {
      float p = fract(t * 0.18 + uPhase + float(i) / 3.0);
      float rr = p * 0.95;
      a += exp(-pow((r - rr) / 0.035, 2.0)) * (1.0 - p) * 0.55;
    }
    a *= mix(0.35, 1.0, uSelected) * uStrength;
    // soft glow at the center
    a += exp(-r * r / 0.012) * 0.9 * uStrength;
    if (uArea > 0.5) {
      float ang = atan(vUv.y, vUv.x);
      float dash = step(0.5, fract(ang * 9.0 / 3.14159 + t * 0.05));
      a += smoothstep(0.035, 0.0, abs(r - 0.96)) * dash * 0.8;
      a += 0.08 * (1.0 - r);
    }
    // bloom when the report first appears
    float b = clamp(uBirth / 2.2, 0.0, 1.0);
    a += exp(-pow((r - b) / 0.06, 2.0)) * (1.0 - b) * 1.6 * step(uBirth, 2.2);
    gl_FragColor = vec4(uColor * a, a);
  }
`;

const PILLAR_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    float v = vUv.y;
    float a = pow(1.0 - v, 1.8) * uStrength * 0.9;
    float edge = 1.0 - abs(vUv.x * 2.0 - 1.0);
    gl_FragColor = vec4(uColor * a, a * edge);
  }
`;
const PILLAR_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const TRAIL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const TRAIL_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uLength;
  uniform float uSelected;
  uniform float uMotion;
  varying vec2 vUv;
  void main() {
    float s = vUv.x * uLength;
    float dash = smoothstep(0.0, 0.08, fract(s * 0.55 - uTime * 0.35 * uMotion)) * (1.0 - smoothstep(0.5, 0.58, fract(s * 0.55 - uTime * 0.35 * uMotion)));
    float a = dash * mix(0.45, 0.95, uSelected);
    gl_FragColor = vec4(uColor * a * 1.2, a);
  }
`;

interface MarkerObj {
  data: DioramaMarker;
  group: THREE.Group;
  icon: THREE.Group;
  ring: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  pillar: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial> | null;
  core: THREE.Mesh;
  hit: THREE.Mesh;
  born: number;
}

export interface DioramaOptions {
  lowPower?: boolean;
  reducedMotion?: boolean;
  onSelect?: (id: string | null) => void;
  onHover?: (id: string | null, x: number, y: number) => void;
  onCamera?: () => void;
}

export class Diorama {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.05, 2000);
  private scene = new THREE.Scene();
  private controls: MapControls;
  private shared: Record<string, THREE.IUniform>;
  private markers = new Map<string, MarkerObj>();
  private markerRoot = new THREE.Group();
  private trailRoot = new THREE.Group();
  private trails = new Map<string, THREE.Mesh<THREE.TubeGeometry, THREE.ShaderMaterial>>();
  private ray = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private running = false;
  private raf = 0;
  private clock = 0;
  private last = 0;
  private needsRender = true;
  private selectedId: string | null = null;
  private selectedGroup: string | null = null;
  private hovered: string | null = null;
  private fly: { from: THREE.Vector3; to: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3; t: number; dur: number } | null = null;
  private down = { x: 0, y: 0, t: 0 };
  private disposed = false;
  private motion: number;

  constructor(private host: HTMLElement, private relief: Relief, private opts: DioramaOptions = {}) {
    const low = !!opts.lowPower;
    this.motion = opts.reducedMotion ? 0 : 1;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.3;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x010205, 1);
    this.renderer.domElement.className = 'diorama__canvas';
    host.appendChild(this.renderer.domElement);

    this.shared = {
      uTime: { value: 0 },
      uMoonDir: { value: new THREE.Vector3(0.45, 0.42, -0.55).normalize() },
      uMoonColor: { value: new THREE.Color(0.86, 0.9, 1.0) },
      uExtent: { value: new THREE.Vector4(EXTENT.x0, EXTENT.z0, EXTENT.x1, EXTENT.z1) },
      uDaylight: { value: 0 },
      uMotion: { value: this.motion },
    };

    this.buildSky();
    this.buildTerrain(low ? 220 : 340);
    this.buildWater();
    this.buildLights();
    this.scene.add(this.trailRoot, this.markerRoot);

    this.controls = new MapControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 260;
    this.controls.maxPolarAngle = 1.22;
    this.controls.minPolarAngle = 0.12;
    this.controls.zoomSpeed = 0.9;
    this.controls.screenSpacePanning = false;
    this.controls.addEventListener('change', () => {
      this.needsRender = true;
      this.clampTarget();
      opts.onCamera?.();
    });
    this.overviewView(true);

    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointerleave', () => this.setHover(null, 0, 0));
    this.resize();
  }

  // ── construction ─────────────────────────────────────────────
  private buildSky() {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(1200, 32, 16),
      new THREE.ShaderMaterial({
        vertexShader: `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
        fragmentShader: `${NOISE}${SKY} varying vec3 vDir; void main(){ vec3 d = normalize(vDir); vec3 bg = vec3(0.004, 0.009, 0.020); vec3 c = mix(bg, skyFull(d) * 0.8, smoothstep(-0.03, 0.1, d.y)); gl_FragColor = vec4(c,1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
        uniforms: this.shared,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    sky.frustumCulled = false;
    sky.renderOrder = -1;
    sky.onBeforeRender = (_r, _s, cam) => sky.position.copy(cam.position);
    this.scene.add(sky);
  }

  private buildTerrain(segX: number) {
    const segZ = Math.round(segX * (EXTENT.h / EXTENT.w));
    const g = new THREE.PlaneGeometry(EXTENT.w, EXTENT.h, segX, segZ);
    g.rotateX(-Math.PI / 2);
    g.translate(EXTENT.x0 + EXTENT.w / 2, 0, EXTENT.z0 + EXTENT.h / 2);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const hs = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const h = this.relief.heightAt(pos.getX(i), pos.getZ(i));
      hs[i] = h;
      pos.setY(i, (h / 1000) * (h > 0 ? LAND_EXAG : SEA_EXAG));
    }
    g.setAttribute('aHeight', new THREE.BufferAttribute(hs, 1));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: TERRAIN_VERT, fragmentShader: TERRAIN_FRAG, uniforms: this.shared, extensions: { derivatives: true } as never }));
    this.scene.add(mesh);
  }

  private buildWater() {
    const tex = new THREE.DataTexture(new Uint8Array(this.relief.image.data.buffer.slice(0)), this.relief.width, this.relief.height, THREE.RGBAFormat);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.flipY = false;
    tex.needsUpdate = true;
    const g = new THREE.PlaneGeometry(EXTENT.w, EXTENT.h, 1, 1);
    g.rotateX(-Math.PI / 2);
    g.translate(EXTENT.x0 + EXTENT.w / 2, 0, EXTENT.z0 + EXTENT.h / 2);
    const mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        vertexShader: WATER_VERT,
        fragmentShader: WATER_FRAG,
        uniforms: { ...this.shared, uRelief: { value: tex } },
        transparent: true,
        depthWrite: false,
      }),
    );
    mesh.renderOrder = 1;
    this.scene.add(mesh);
  }

  /** Warm, sparse lights of real waterfront towns. */
  private buildLights() {
    const towns: [string, number, number, number][] = [
      ['Seattle', -122.335, 47.606, 1], ['Tacoma', -122.444, 47.253, 0.8], ['Everett', -122.202, 47.979, 0.55],
      ['Bremerton', -122.633, 47.567, 0.45], ['Victoria', -123.366, 48.428, 0.7], ['Bellingham', -122.479, 48.75, 0.5],
      ['Port Townsend', -122.76, 48.117, 0.2], ['Friday Harbor', -123.013, 48.535, 0.12], ['Anacortes', -122.613, 48.512, 0.22],
      ['Edmonds', -122.383, 47.811, 0.25], ['Gig Harbor', -122.58, 47.329, 0.18], ['Port Angeles', -123.43, 48.118, 0.3],
      ['Bainbridge', -122.52, 47.626, 0.2], ['Vashon', -122.46, 47.447, 0.08], ['Burien', -122.346, 47.47, 0.35],
      ['Oak Harbor', -122.643, 48.293, 0.2], ['Sidney', -123.4, 48.65, 0.15], ['Kirkland', -122.21, 47.68, 0.4],
    ];
    const pts: number[] = [];
    const sizes: number[] = [];
    let s = 7;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (const [, lon, lat, w] of towns) {
      const [cx, cz] = project(lon, lat);
      const n = Math.round(40 + w * 260);
      for (let i = 0; i < n; i++) {
        const r = Math.pow(rand(), 0.7) * (1 + w * 7);
        const a = rand() * Math.PI * 2;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r * 1.2;
        if (this.relief.isSea(x, z)) continue;
        const h = this.relief.heightAt(x, z);
        if (h > 400) continue;
        pts.push(x, (h / 1000) * LAND_EXAG + 0.04, z);
        sizes.push(0.5 + rand() * 1.4);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(sizes, 1));
    const m = new THREE.ShaderMaterial({
      vertexShader: `attribute float aSize; uniform float uPR; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; gl_PointSize = clamp(aSize*uPR*90.0/-mv.z, 1.0, 6.0); vA = clamp(60.0/-mv.z, 0.35, 1.0); }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d); gl_FragColor = vec4(vec3(1.0,0.78,0.48)*a*0.9, a*vA*0.8); }`,
      uniforms: { uPR: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const p = new THREE.Points(g, m);
    p.name = 'lights';
    this.scene.add(p);
  }

  // ── data ─────────────────────────────────────────────
  setMarkers(list: DioramaMarker[]) {
    const live = new Set(list.map((m) => m.id));
    for (const [id, obj] of this.markers) {
      if (!live.has(id)) {
        this.markerRoot.remove(obj.group);
        obj.group.traverse((o) => {
          const mesh = o as THREE.Mesh;
          mesh.geometry?.dispose();
          (mesh.material as THREE.Material | undefined)?.dispose?.();
        });
        this.markers.delete(id);
      }
    }
    for (const d of list) {
      const existing = this.markers.get(d.id);
      if (existing) {
        existing.data = d;
        this.styleMarker(existing);
        continue;
      }
      this.markers.set(d.id, this.createMarker(d));
    }
    this.needsRender = true;
  }

  private createMarker(d: DioramaMarker): MarkerObj {
    const [x, z] = project(d.lon, d.lat);
    const group = new THREE.Group();
    group.position.set(x, 0.02, z);
    const color = d.verification === 'machine-flagged' ? FLAG_COLOR : POP_COLOR[d.population];
    const ringSize = d.areaKm ? Math.max(1.4, d.areaKm) : 1.4;
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(ringSize * 2, ringSize * 2),
      new THREE.ShaderMaterial({
        vertexShader: RING_VERT,
        fragmentShader: RING_FRAG,
        uniforms: {
          uColor: { value: color.clone() },
          uTime: this.shared.uTime,
          uMotion: this.shared.uMotion,
          uPhase: { value: Math.random() },
          uStrength: { value: 1 },
          uArea: { value: d.areaKm ? 1 : 0 },
          uSelected: { value: 0 },
          uBirth: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 3;
    group.add(ring);

    const icon = new THREE.Group();
    group.add(icon);
    let pillar: MarkerObj['pillar'] = null;
    if (d.verification !== 'machine-flagged') {
      pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.16, 1, 12, 1, true),
        new THREE.ShaderMaterial({
          vertexShader: PILLAR_VERT,
          fragmentShader: PILLAR_FRAG,
          uniforms: { uColor: { value: color.clone() }, uStrength: { value: 1 } },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        }),
      );
      pillar.renderOrder = 4;
      icon.add(pillar);
    }

    // core shape encodes verification without relying on color
    let coreGeo: THREE.BufferGeometry;
    switch (d.verification) {
      case 'confirmed': coreGeo = new THREE.SphereGeometry(0.16, 16, 12); break;
      case 'corroborated': coreGeo = new THREE.SphereGeometry(0.13, 16, 12); break;
      case 'unverified': coreGeo = new THREE.TorusGeometry(0.14, 0.04, 8, 20); break;
      default: coreGeo = new THREE.OctahedronGeometry(0.18);
    }
    const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.4), wireframe: d.verification === 'machine-flagged', transparent: true }));
    if (d.verification === 'unverified') core.rotation.x = Math.PI / 2;
    core.position.y = 0.18;
    core.renderOrder = 5;
    icon.add(core);
    if (d.verification === 'confirmed') {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.018, 6, 32), new THREE.MeshBasicMaterial({ color: color.clone(), transparent: true, opacity: 0.85 }));
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.18;
      icon.add(halo);
    }

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: color.clone(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
    glow.scale.setScalar(1.6);
    glow.position.y = 0.2;
    glow.renderOrder = 6;
    glow.name = 'glow';
    icon.add(glow);

    const hit = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
    hit.userData.id = d.id;
    hit.position.y = 0.4;
    icon.add(hit);

    this.markerRoot.add(group);
    const obj: MarkerObj = { data: d, group, icon, ring, pillar, core, hit, born: this.clock };
    this.styleMarker(obj);
    return obj;
  }

  private styleMarker(m: MarkerObj) {
    const d = m.data;
    const selected = !!this.selectedId && d.ids.includes(this.selectedId);
    // brightness and height by recency
    const recency = d.ageHours < 2 ? 1 : d.ageHours < 12 ? 0.75 : d.ageHours < 48 ? 0.5 : 0.32;
    const strength = selected ? 1.3 : recency;
    m.ring.material.uniforms.uStrength.value = strength;
    m.ring.material.uniforms.uSelected.value = selected ? 1 : 0;
    if (m.pillar) {
      const h = (selected ? 5 : 1 + recency * 3.2);
      m.pillar.scale.set(1, h, 1);
      m.pillar.position.y = h / 2;
      m.pillar.material.uniforms.uStrength.value = strength;
    }
    (m.core.material as THREE.MeshBasicMaterial).opacity = 0.45 + recency * 0.55;
    const glow = m.icon.getObjectByName('glow') as THREE.Sprite | undefined;
    if (glow) {
      glow.material.opacity = (selected ? 1 : 0.25 + recency * 0.6);
      glow.scale.setScalar(selected ? 2.4 : 1.1 + recency * 0.9);
    }
    m.group.userData.sel = selected ? 1.25 : 1;
    this.scaleMarker(m);
  }

  /** Keep beacons legible at every zoom: icons scale with camera distance. */
  private scaleMarker(m: MarkerObj) {
    const k = Math.max(1, this.cameraDistance() * 0.016) * (m.group.userData.sel ?? 1);
    m.icon.scale.setScalar(k);
    if (!m.data.areaKm) m.ring.scale.setScalar(k);
  }

  setTrails(list: DioramaTrail[]) {
    const live = new Set(list.map((t) => t.key));
    for (const [k, mesh] of this.trails) {
      if (!live.has(k)) {
        this.trailRoot.remove(mesh);
        mesh.geometry.dispose();
        mesh.material.dispose();
        this.trails.delete(k);
      }
    }
    for (const t of list) {
      if (this.trails.has(t.key)) continue;
      const pts = t.coords.map(([lon, lat]) => {
        const [x, z] = project(lon, lat);
        return new THREE.Vector3(x, 0.07, z);
      });
      if (pts.length < 2) continue;
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.3);
      const length = curve.getLength();
      const geo = new THREE.TubeGeometry(curve, Math.max(16, Math.round(length * 3)), 0.1, 6, false);
      const mesh = new THREE.Mesh(
        geo,
        new THREE.ShaderMaterial({
          vertexShader: TRAIL_VERT,
          fragmentShader: TRAIL_FRAG,
          uniforms: { uColor: { value: POP_COLOR[t.population].clone() }, uTime: this.shared.uTime, uMotion: this.shared.uMotion, uLength: { value: length }, uSelected: { value: 0 } },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      mesh.userData.groupId = t.groupId;
      mesh.renderOrder = 2;
      this.trailRoot.add(mesh);
      this.trails.set(t.key, mesh);
    }
    this.styleTrails();
    this.needsRender = true;
  }

  private styleTrails() {
    for (const mesh of this.trails.values()) mesh.material.uniforms.uSelected.value = mesh.userData.groupId === this.selectedGroup ? 1 : 0;
  }

  setSelected(id: string | null, groupId: string | null) {
    this.selectedId = id;
    this.selectedGroup = groupId;
    for (const m of this.markers.values()) this.styleMarker(m);
    this.styleTrails();
    this.needsRender = true;
  }

  // ── camera ─────────────────────────────────────────────
  private clampTarget() {
    const t = this.controls.target;
    const cx = Math.max(EXTENT.x0 + 4, Math.min(EXTENT.x1 - 4, t.x));
    const cz = Math.max(EXTENT.z0 + 4, Math.min(EXTENT.z1 - 4, t.z));
    if (cx !== t.x || cz !== t.z) {
      const dx = cx - t.x, dz = cz - t.z;
      t.x = cx; t.z = cz;
      this.camera.position.x += dx;
      this.camera.position.z += dz;
    }
    t.y = 0;
  }

  /** Point the camera at (x, z) from a distance, polar tilt and azimuth (radians). */
  setView(at: { x: number; z: number }, distance: number, polar = 0.75, azimuth = 0, instant = false) {
    const toT = new THREE.Vector3(at.x, 0, at.z);
    const off = new THREE.Vector3(Math.sin(polar) * Math.sin(azimuth), Math.cos(polar), Math.sin(polar) * Math.cos(azimuth)).multiplyScalar(distance);
    const to = toT.clone().add(off);
    if (instant || this.motion === 0) {
      this.controls.target.copy(toT);
      this.camera.position.copy(to);
      this.controls.update();
      this.needsRender = true;
      return;
    }
    this.fly = { from: this.camera.position.clone(), to, fromT: this.controls.target.clone(), toT, t: 0, dur: 1.8 };
  }

  flyToLonLat(lon: number, lat: number, distance = 26, polar = 0.85) {
    const [x, z] = project(lon, lat);
    const az = Math.atan2(this.camera.position.x - this.controls.target.x, this.camera.position.z - this.controls.target.z);
    this.setView({ x, z }, distance, polar, az);
  }

  flyToBounds(b: readonly [number, number, number, number]) {
    const [x0, z1] = project(b[0], b[1]);
    const [x1, z0] = project(b[2], b[3]);
    const span = Math.max(x1 - x0, (z1 - z0) * 0.9);
    const az = Math.atan2(this.camera.position.x - this.controls.target.x, this.camera.position.z - this.controls.target.z);
    this.setView({ x: (x0 + x1) / 2, z: (z0 + z1) / 2 }, Math.max(12, span * 1.45), 0.9, az);
  }

  overview() {
    this.overviewView(false);
  }

  private overviewView(instant: boolean) {
    const narrow = this.host.clientWidth / Math.max(1, this.host.clientHeight) < 0.9;
    const [x, z] = narrow ? project(-122.52, 47.58) : project(-122.6, 47.62);
    this.setView({ x, z }, narrow ? 120 : 150, narrow ? 0.9 : 0.98, 0.12, instant);
  }

  zoom(factor: number) {
    const off = this.camera.position.clone().sub(this.controls.target).multiplyScalar(factor);
    const d = off.length();
    if (d < this.controls.minDistance || d > this.controls.maxDistance) return;
    this.setView({ x: this.controls.target.x, z: this.controls.target.z }, d, Math.acos(off.y / d), Math.atan2(off.x, off.z));
  }

  /** Screen position of a lon/lat for HTML overlays (null if behind the camera). */
  toScreen(lon: number, lat: number, y = 0): { x: number; y: number; dist: number } | null {
    const [x, z] = project(lon, lat);
    const v = new THREE.Vector3(x, y, z);
    const dist = v.distanceTo(this.camera.position);
    v.project(this.camera);
    if (v.z > 1) return null;
    const w = this.host.clientWidth, h = this.host.clientHeight;
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, dist };
  }

  cameraDistance() {
    return this.camera.position.distanceTo(this.controls.target);
  }

  // ── interaction ─────────────────────────────────────────────
  private pick(e: PointerEvent): string | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.pointer, this.camera);
    const d = this.cameraDistance();
    const hits: THREE.Object3D[] = [];
    for (const m of this.markers.values()) {
      m.hit.scale.setScalar(0.9 + d * 0.0);
      hits.push(m.hit);
    }
    const res = this.ray.intersectObjects(hits, false);
    return res.length ? (res[0].object.userData.id as string) : null;
  }
  private setHover(id: string | null, x: number, y: number) {
    if (id === this.hovered) return;
    this.hovered = id;
    this.renderer.domElement.style.cursor = id ? 'pointer' : '';
    this.opts.onHover?.(id, x, y);
  }
  private onPointerMove = (e: PointerEvent) => {
    if (e.buttons) return;
    const id = this.pick(e);
    const r = this.renderer.domElement.getBoundingClientRect();
    this.setHover(id, e.clientX - r.left, e.clientY - r.top);
  };
  private onPointerDown = (e: PointerEvent) => {
    this.down = { x: e.clientX, y: e.clientY, t: performance.now() };
    this.fly = null;
  };
  private onPointerUp = (e: PointerEvent) => {
    const moved = Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y);
    if (moved > 6 || performance.now() - this.down.t > 600) return;
    this.opts.onSelect?.(this.pick(e));
  };

  // ── loop ─────────────────────────────────────────────
  private tick = (now: number) => {
    if (this.disposed) return;
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
    this.last = now;
    this.clock += dt;
    this.shared.uTime.value = this.clock;
    for (const m of this.markers.values()) {
      const age = this.clock - m.born;
      m.ring.material.uniforms.uBirth.value = this.motion ? age : 99;
      m.core.position.y = 0.18 + Math.sin(this.clock * 1.4 + m.ring.material.uniforms.uPhase.value * 6) * 0.03 * this.motion;
    }
    if (this.fly) {
      this.fly.t += dt / this.fly.dur;
      const t = Math.min(1, this.fly.t);
      const e = t < 0.5 ? 4 * t ** 3 : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.camera.position.lerpVectors(this.fly.from, this.fly.to, e);
      this.controls.target.lerpVectors(this.fly.fromT, this.fly.toT, e);
      if (this.fly.t >= 1) this.fly = null;
      this.opts.onCamera?.();
    }
    this.controls.update();
    for (const m of this.markers.values()) this.scaleMarker(m);
    this.renderer.render(this.scene, this.camera);
    this.needsRender = false;
    if (this.running) this.raf = requestAnimationFrame(this.tick);
  };

  setRunning(run: boolean) {
    if (run === this.running) return;
    this.running = run;
    cancelAnimationFrame(this.raf);
    if (run) {
      this.last = 0;
      this.raf = requestAnimationFrame(this.tick);
    } else this.renderOnce();
  }

  renderOnce() {
    this.controls.update();
    for (const m of this.markers.values()) this.scaleMarker(m);
    this.renderer.render(this.scene, this.camera);
  }

  /** In reduced-motion mode the loop is off; render when something changed. */
  requestRender() {
    if (this.running) return;
    requestAnimationFrame(() => this.renderOnce());
  }

  get dirty() {
    return this.needsRender;
  }

  resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    const pr = Math.min(window.devicePixelRatio || 1, 1.75, Math.sqrt(3_000_000 / (w * h)));
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    const lights = this.scene.getObjectByName('lights') as THREE.Points | undefined;
    if (lights) (lights.material as THREE.ShaderMaterial).uniforms.uPR.value = pr;
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 55 : 42;
    this.camera.updateProjectionMatrix();
    this.renderOnce();
  }

  dispose() {
    this.disposed = true;
    this.setRunning(false);
    this.controls.dispose();
    const el = this.renderer.domElement;
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointerup', this.onPointerUp);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | undefined;
      mat?.dispose?.();
    });
    this.renderer.dispose();
    el.remove();
  }
}
