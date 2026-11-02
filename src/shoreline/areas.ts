import * as THREE from 'three/webgpu';
import { Fn, float, length, smoothstep, sin, time, uniform, uv, vec3 } from 'three/tsl';

export interface AreaSpec {
  id: string;
  position: THREE.Vector3;
  radius: number;
  color: THREE.Color;
}

/**
 * Restrained report markings on the water: a soft luminous area sized to the
 * report's location uncertainty. Precise reports get a small, tighter glow.
 */
export class ReportAreas {
  readonly group = new THREE.Group();
  private items = new Map<string, { mesh: THREE.Mesh; selected: THREE.UniformNode<'float', number>; strength: THREE.UniformNode<'float', number> }>();

  set(list: AreaSpec[]) {
    const live = new Set(list.map((a) => a.id));
    for (const [id, it] of this.items) if (!live.has(id)) {
      this.group.remove(it.mesh);
      it.mesh.geometry.dispose();
      (it.mesh.material as THREE.Material).dispose();
      this.items.delete(id);
    }
    for (const a of list) {
      let it = this.items.get(a.id);
      if (!it) {
        const selected = uniform(0);
        const strength = uniform(1);
        const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
        const col = uniform(new THREE.Vector3(a.color.r, a.color.g, a.color.b));
        const r = length(uv().sub(0.5)).mul(2);
        mat.colorNode = col;
        mat.opacityNode = Fn(() => {
          const soft = float(1).sub(smoothstep(0.15, 1, r)).pow(1.6);
          const rim = smoothstep(0.86, 0.95, r).mul(float(1).sub(smoothstep(0.96, 1, r))).mul(selected.mul(0.6).add(0.15));
          const breathe = sin(time.mul(1.2)).mul(0.08).add(0.92);
          return soft.mul(0.22).add(rim).mul(strength).mul(breathe).mul(selected.mul(1.2).add(0.6));
        })();
        void vec3;
        const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 64), mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.renderOrder = 2;
        mesh.frustumCulled = false;
        this.group.add(mesh);
        it = { mesh, selected, strength };
        this.items.set(a.id, it);
      }
      it.mesh.position.copy(a.position).setY(a.position.y + 0.3);
      it.mesh.scale.setScalar(a.radius);
    }
  }

  setState(id: string, selected: boolean, strength: number) {
    const it = this.items.get(id);
    if (!it) return;
    it.selected.value = selected ? 1 : 0;
    it.strength.value = strength;
  }
}
