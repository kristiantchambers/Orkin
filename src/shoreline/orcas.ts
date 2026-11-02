import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { attribute, float, smoothstep, vec3, Fn, mix } from 'three/tsl';

/**
 * An artistic impression of a small pod at a reported location: the rigged
 * GLB orcas swim along the reported heading, surface, blow and dive again.
 * This is illustration only — the UI labels it, and it is never placed at
 * an inferred "current" position.
 */
interface Member {
  rig: THREE.Object3D;
  bones: THREE.Bone[];
  length: number;
  lateral: number;
  along: number;
  period: number;
  offset: number;
  cycle: number;
  blown: boolean;
}

export class Pod {
  readonly group = new THREE.Group();
  private members: Member[] = [];
  private template: THREE.Object3D | null = null;
  private heading = 0;
  private origin = new THREE.Vector3();
  private time = 0;
  private blow!: { points: THREE.Points; pos: Float32Array; vel: Float32Array; age: Float32Array; next: number };
  private ripples: THREE.Mesh[] = [];
  private rippleAge: number[] = [];

  async load(url = `${import.meta.env.BASE_URL}models/orca.glb`) {
    const gltf = await new GLTFLoader().loadAsync(url);
    this.template = gltf.scene;
    gltf.scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) {
        m.frustumCulled = false;
        const std = m.material as THREE.MeshStandardMaterial;
        const mat = new THREE.MeshPhysicalNodeMaterial({ map: std.map, roughness: 0.3, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.25 });
        m.material = mat;
      }
    });
    this.buildBlow();
    this.group.visible = false;
  }

  private buildBlow() {
    const N = 420;
    const pos = new Float32Array(N * 3).fill(-1e5);
    const vel = new Float32Array(N * 3);
    const age = new Float32Array(N).fill(-1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('age', new THREE.BufferAttribute(age, 1));
    const mat = new THREE.PointsNodeMaterial({ transparent: true, depthWrite: false, sizeAttenuation: true });
    const a = attribute<'float'>('age', 'float');
    const life = a.div(3.4).clamp(0, 1);
    mat.sizeNode = mix(float(0.25), float(2.6), life);
    mat.colorNode = vec3(1.0, 0.97, 0.92);
    mat.opacityNode = Fn(() => float(1).sub(life).pow(1.7).mul(smoothstep(0, 0.1, a)).mul(0.32).mul(a.greaterThan(0).select(1, 0)))();
    const points = new THREE.Points(g, mat);
    points.frustumCulled = false;
    this.group.add(points);
    this.blow = { points, pos, vel, age, next: 0 };
    // foam rings where backs break the surface
    for (let i = 0; i < 6; i++) {
      const rm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0xe9efe9 });
      rm.opacity = 0;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), rm);
      ring.rotation.x = -Math.PI / 2;
      ring.visible = false;
      this.group.add(ring);
      this.ripples.push(ring);
      this.rippleAge.push(99);
    }
  }

  /** Place a pod of `count` at a world position heading `headingDeg` (compass). */
  show(at: THREE.Vector3, headingDeg: number, count: number) {
    if (!this.template) return;
    for (const m of this.members) this.group.remove(m.rig);
    this.members = [];
    this.origin.copy(at);
    this.heading = (headingDeg * Math.PI) / 180;
    const male = this.template.getObjectByName('OrcaMale_rig')!;
    const female = this.template.getObjectByName('OrcaFemale_rig')!;
    const layout = [
      { src: male, lateral: 0, along: 0, len: 8.2, scale: 1 },
      { src: female, lateral: -9, along: 6, len: 6.6, scale: 1 },
      { src: female, lateral: -5, along: 13, len: 4.4, scale: 0.68 },
      { src: female, lateral: 8, along: -7, len: 6.4, scale: 0.97 },
      { src: female, lateral: 13, along: 4, len: 5.4, scale: 0.82 },
    ];
    layout.slice(0, Math.max(1, Math.min(5, count))).forEach((l, i) => {
      const rig = cloneSkinned(l.src);
      rig.position.set(0, 0, 0);
      rig.scale.setScalar(l.scale);
      const bones: THREE.Bone[] = [];
      rig.traverse((o) => { if ((o as THREE.Bone).isBone) bones.push(o as THREE.Bone); });
      bones.sort((a, b) => a.name.localeCompare(b.name));
      this.group.add(rig);
      this.members.push({ rig, bones, length: l.len, lateral: l.lateral, along: l.along, period: 10.5 + i * 1.7, offset: i * 3.1, cycle: -1, blown: false });
    });
    this.group.visible = true;
    this.time = 0;
  }

  hide() {
    this.group.visible = false;
  }

  get visible() {
    return this.group.visible;
  }

  private emitBlow(p: THREE.Vector3, scale: number) {
    const b = this.blow;
    for (let i = 0; i < 80; i++) {
      const j = b.next;
      b.next = (b.next + 1) % b.age.length;
      b.pos[j * 3] = p.x + (Math.random() - 0.5) * 0.2;
      b.pos[j * 3 + 1] = p.y;
      b.pos[j * 3 + 2] = p.z + (Math.random() - 0.5) * 0.2;
      b.vel[j * 3] = (Math.random() - 0.5) * 0.7;
      b.vel[j * 3 + 1] = (3.4 + Math.random() * 2.6) * scale;
      b.vel[j * 3 + 2] = (Math.random() - 0.5) * 0.7;
      b.age[j] = -Math.random() * 0.25;
    }
  }

  private ripple(p: THREE.Vector3) {
    let k = this.rippleAge.indexOf(Math.max(...this.rippleAge));
    if (k < 0) k = 0;
    this.ripples[k].position.set(p.x, 0.05, p.z);
    this.rippleAge[k] = 0;
  }

  update(dt: number, wind: THREE.Vector3) {
    if (!this.group.visible) return;
    this.time += dt;
    const t = this.time;
    const speed = 2.2;
    const fwd = new THREE.Vector3(Math.sin(this.heading), 0, -Math.cos(this.heading));
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
    // the pod drifts forward around the reported point, looping gently so it stays near it
    const travel = ((t * speed + 60) % 120) - 60;
    for (const m of this.members) {
      const u = (((t + m.offset) / m.period) % 1 + 1) % 1;
      const cycle = Math.floor((t + m.offset) / m.period);
      const win = 0.36;
      let y = -3.2;
      let pitch = 0;
      let s = -1;
      if (u < win) {
        s = u / win;
        const lift = Math.pow(Math.sin(Math.PI * s), 0.8);
        y = -3.2 + lift * (3.2 - 0.58 * (m.length / 7));
        const dy = (Math.PI * Math.cos(Math.PI * s) * (3.2 - 0.58 * (m.length / 7))) / (win * m.period);
        pitch = Math.atan2(dy, speed) * 0.85;
      }
      if (cycle !== m.cycle) { m.cycle = cycle; m.blown = false; }
      const base = this.origin.clone().addScaledVector(fwd, travel + m.along).addScaledVector(side, m.lateral);
      m.rig.position.set(base.x, y, base.z);
      // model faces +x; rotate so +x points along the heading, then pitch
      m.rig.rotation.set(0, Math.atan2(-fwd.z, fwd.x), pitch, 'YZX');
      // dorso-ventral flex down the spine
      const n = m.bones.length;
      m.bones.forEach((b, i) => {
        const f = i / (n - 1);
        b.rotation.z = Math.sin(t * 3.0 - f * 3.2) * 0.07 * f * f;
      });
      if (s > 0.1 && s < 0.2) this.ripple(base);
      if (s > 0.3 && !m.blown) {
        m.blown = true;
        const head = new THREE.Vector3(-m.length * 0.13, m.length * 0.105, 0).applyEuler(m.rig.rotation).multiplyScalar(m.rig.scale.x).add(m.rig.position);
        head.y = Math.max(head.y, 0.3);
        this.emitBlow(head, m.rig.scale.x);
        this.ripple(head);
      }
    }
    // blow particles drift downwind
    const b = this.blow;
    for (let i = 0; i < b.age.length; i++) {
      if (b.age[i] === -1) continue;
      b.age[i] += dt;
      if (b.age[i] < 0) continue;
      if (b.age[i] > 3.4) { b.age[i] = -1; b.pos[i * 3 + 1] = -1e5; continue; }
      const drag = Math.exp(-dt * 1.5);
      b.vel[i * 3] = b.vel[i * 3] * drag + wind.x * 0.35 * dt;
      b.vel[i * 3 + 1] = b.vel[i * 3 + 1] * drag - 0.5 * dt;
      b.vel[i * 3 + 2] = b.vel[i * 3 + 2] * drag + wind.z * 0.35 * dt;
      for (let k = 0; k < 3; k++) b.pos[i * 3 + k] += b.vel[i * 3 + k] * dt;
    }
    b.points.geometry.attributes.position.needsUpdate = true;
    b.points.geometry.attributes.age.needsUpdate = true;
    this.ripples.forEach((r, i) => {
      const a = (this.rippleAge[i] += dt);
      r.visible = a < 4;
      if (!r.visible) return;
      const sc = 1.2 + a * 2.4;
      r.scale.set(sc, sc, 1);
      (r.material as THREE.MeshBasicNodeMaterial).opacity = 0.32 * (1 - a / 4);
    });
  }
}
