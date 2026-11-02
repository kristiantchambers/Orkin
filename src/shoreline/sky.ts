import * as THREE from 'three/webgpu';
import { Fn, float, mix, normalize, pow, saturate, dot, positionWorld, cameraPosition, length, exp, max, smoothstep, uniform, vec3, fog, attribute, sin, time } from 'three/tsl';
import { SkyMesh } from 'three/examples/jsm/objects/SkyMesh.js';
import { moonIllumination, moonPosition, sunPosition } from '../lib/astro';

const DEG = Math.PI / 180;

export function dirFromAltAz(alt: number, az: number) {
  return new THREE.Vector3(Math.sin(az * DEG) * Math.cos(alt * DEG), Math.sin(alt * DEG), -Math.cos(az * DEG) * Math.cos(alt * DEG));
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerpC = (a: THREE.Color, b: THREE.Color, t: number) => a.clone().lerp(b, Math.min(1, Math.max(0, t)));

/** Colour of direct sunlight by solar altitude (a rough atmospheric-extinction fit). */
function sunTint(alt: number) {
  const noon = new THREE.Color(1.0, 0.97, 0.92);
  const gold = new THREE.Color(1.0, 0.78, 0.52);
  const ember = new THREE.Color(1.0, 0.5, 0.3);
  if (alt > 25) return noon;
  if (alt > 8) return lerpC(gold, noon, (alt - 8) / 17);
  return lerpC(ember, gold, (alt + 1) / 9);
}

export class SkyRig {
  readonly sky: SkyMesh;
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly moonLight = new THREE.DirectionalLight(0xbfd2ff, 0);
  readonly hemi = new THREE.HemisphereLight(0xbcd2e6, 0x2a3326, 0.6);
  readonly stars: THREE.Points;
  readonly moon: THREE.Mesh;
  sunDir = new THREE.Vector3();
  moonDir = new THREE.Vector3();
  sunAlt = 0;
  sunAz = 0;
  sunColor = new THREE.Color();
  /** 0 = full night, 1 = full day */
  daylight = 1;
  readonly hazeSun = uniform(new THREE.Color());
  readonly hazeAway = uniform(new THREE.Color());
  readonly sunDirU = uniform(new THREE.Vector3());
  readonly hazeDensity = uniform(1 / 26_000);
  private starOpacity = uniform(0);

  constructor(private lat: number, private lon: number) {
    this.sky = new SkyMesh();
    this.sky.scale.setScalar(380_000);
    this.sky.material.fog = false;
    this.sky.turbidity.value = 4.2;
    this.sky.rayleigh.value = 1.05;
    this.sky.mieCoefficient.value = 0.0055;
    this.sky.mieDirectionalG.value = 0.86;
    this.sky.cloudCoverage.value = 0.28;
    this.sky.cloudDensity.value = 0.38;
    this.sky.cloudElevation.value = 0.42;

    // stars: a few thousand points on a far sphere, faded in after dusk
    const n = 3600;
    const p = new Float32Array(n * 3);
    const mag = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      p[i * 3] = r * Math.cos(a) * 300_000;
      p[i * 3 + 1] = Math.abs(u) * 300_000;
      p[i * 3 + 2] = r * Math.sin(a) * 300_000;
      mag[i] = Math.pow(Math.random(), 6);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    sg.setAttribute('mag', new THREE.BufferAttribute(mag, 1));
    const sm = new THREE.PointsNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: false });
    const m = attribute<'float'>('mag', 'float');
    sm.sizeNode = m.mul(2.2).add(1.1);
    sm.colorNode = vec3(0.85, 0.9, 1.0).mul(m.mul(1.6).add(0.35)).mul(sin(time.mul(1.7).add(m.mul(97))).mul(0.15).add(0.85));
    sm.opacityNode = this.starOpacity;
    sm.fog = false;
    this.stars = new THREE.Points(sg, sm);
    this.stars.frustumCulled = false;

    // moon: a lit disc with a soft halo, placed at its true position
    const moonMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    moonMat.fog = false;
    moonMat.colorNode = vec3(1.0, 0.97, 0.9).mul(9.0);
    this.moon = new THREE.Mesh(new THREE.CircleGeometry(1, 48), moonMat);
    this.moon.frustumCulled = false;

    this.sun.castShadow = false;
  }

  /** Fog node: aerial perspective that is warmer toward the sun and thins with altitude. */
  fogNode() {
    return Fn(() => {
      const toP = positionWorld.sub(cameraPosition);
      const d = length(toP);
      const view = normalize(toP);
      const sunward = pow(saturate(dot(view, this.sunDirU)), 4);
      const col = mix(this.hazeAway, this.hazeSun, sunward);
      const heightFade = exp(max(positionWorld.y, float(0)).div(-1400));
      const f = float(1).sub(exp(d.mul(this.hazeDensity).negate())).mul(mix(float(0.35), float(1), heightFade));
      return fog(col, f.mul(smoothstep(0, 400, d)));
    })();
  }

  /** Recompute every light and color for an instant. Returns whether the env map should refresh. */
  setTime(ms: number) {
    const s = sunPosition(ms, this.lat, this.lon);
    const m = moonPosition(ms, this.lat, this.lon);
    this.sunAlt = s.altitude;
    this.sunAz = s.azimuth;
    this.sunDir.copy(dirFromAltAz(s.altitude, s.azimuth));
    this.moonDir.copy(dirFromAltAz(m.altitude, m.azimuth));
    this.sky.sunPosition.value.copy(this.sunDir);
    this.sunDirU.value.copy(this.sunDir);

    const day = smooth(-7, 4, s.altitude);
    this.daylight = day;
    this.sunColor.copy(sunTint(s.altitude));
    const sunUp = smooth(-1.5, 3, s.altitude);
    this.sun.position.copy(this.sunDir).multiplyScalar(5000);
    this.sun.color.copy(this.sunColor);
    this.sun.intensity = 5.2 * sunUp * (0.6 + 0.4 * smooth(0, 30, s.altitude));

    // the moon: lit fraction drives its light; it only matters when the sun is down
    const ill = moonIllumination(ms).fraction;
    const moonUp = smooth(-1, 4, m.altitude);
    this.moonLight.position.copy(this.moonDir).multiplyScalar(5000);
    this.moonLight.intensity = 0.32 * ill * moonUp * (1 - day);
    this.moon.visible = m.altitude > -1;
    this.moon.position.copy(this.moonDir).multiplyScalar(250_000);
    this.moon.scale.setScalar(250_000 * 0.0045 * 1.35);
    this.moon.lookAt(0, 0, 0);
    (this.moon.material as THREE.MeshBasicNodeMaterial).opacity = 0.15 + 0.85 * moonUp;

    // sky fill and haze palettes: day → golden hour → blue hour → night
    const golden = 1 - smooth(4, 22, s.altitude);
    const blue = smooth(2, -6, s.altitude);
    const skyFill = lerpC(new THREE.Color(0.62, 0.74, 0.9), new THREE.Color(0.85, 0.72, 0.66), golden);
    const nightFill = new THREE.Color(0.06, 0.09, 0.16);
    this.hemi.color.copy(lerpC(skyFill, nightFill, blue));
    this.hemi.groundColor.copy(lerpC(new THREE.Color(0.18, 0.2, 0.16), new THREE.Color(0.02, 0.03, 0.04), blue));
    this.hemi.intensity = 0.35 + 0.65 * day;

    const hazeA = lerpC(new THREE.Color(0.6, 0.7, 0.84), new THREE.Color(0.6, 0.64, 0.76), golden);
    const hazeS = lerpC(new THREE.Color(0.9, 0.9, 0.86), new THREE.Color(1.0, 0.74, 0.5), golden);
    const night = new THREE.Color(0.03, 0.045, 0.08);
    this.hazeAway.value.copy(lerpC(hazeA, night, blue).multiplyScalar(0.55 + 0.45 * day));
    this.hazeSun.value.copy(lerpC(hazeS, new THREE.Color(0.18, 0.12, 0.16), blue).multiplyScalar(0.6 + 0.4 * day));
    this.starOpacity.value = smooth(-4, -12, s.altitude);
    this.sky.showSunDisc.value = s.altitude > -1 ? 1 : 0;
    return { sunAlt: s.altitude, moonAlt: m.altitude, moonIllumination: ill };
  }
}
