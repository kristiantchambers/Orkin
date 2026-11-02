import * as THREE from 'three/webgpu';
import { Fn, float, mix, normalize, pow, saturate, dot, positionWorld, cameraPosition, length, exp, max, smoothstep, uniform, vec3, fog, attribute, sin, time, vec2, mx_fractal_noise_float, positionLocal } from 'three/tsl';
import { SkyMesh } from 'three/examples/jsm/objects/SkyMesh.js';
import { moonIllumination, moonPosition, sunPosition } from '../lib/astro';
import type { Weather } from '../lib/weather';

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
  /** illustrative weather (see lib/weather) */
  readonly cover = uniform(0.3);
  readonly mist = uniform(0);
  readonly shadowStrength = uniform(0);
  readonly wxTime = uniform(0);
  /** a dome of low mist and haze between the sky and the land */
  readonly mistDome: THREE.Mesh;
  private baseHaze = 1 / 26_000;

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

    const domeMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.BackSide });
    domeMat.fog = false;
    const dir = normalize(positionLocal);
    const sunward = pow(saturate(dot(dir, this.sunDirU)), 6);
    domeMat.colorNode = mix(this.hazeAway, this.hazeSun, sunward).mul(1.05);
    // a band hugging the horizon; overcast greys the whole dome a little
    domeMat.opacityNode = saturate(
      exp(max(dir.y, float(0)).mul(-22)).mul(this.mist.mul(0.85))
        .add(exp(max(dir.y, float(0)).mul(-6)).mul(smoothstep(0.75, 1, this.cover).mul(0.45))),
    );
    this.mistDome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), domeMat);
    this.mistDome.scale.setScalar(290_000);
    this.mistDome.renderOrder = 2;
    this.mistDome.frustumCulled = false;
  }

  /**
   * Cloud shadows drifting over land and water (multiplier 1 = sunlit). Uses world xz.
   */
  cloudShadow(xz: ReturnType<typeof vec2>) {
    const p = xz.add(vec2(this.wxTime.mul(6), this.wxTime.mul(-4))).div(2400);
    const n = mx_fractal_noise_float(vec3(p, this.wxTime.mul(0.003)), 3, 2.0, 0.5).mul(0.6).add(0.5);
    const thr = mix(float(0.78), float(0.22), this.cover);
    return float(1).sub(smoothstep(thr, thr.add(0.14), n).mul(this.shadowStrength));
  }

  /** Apply illustrative weather on top of the astronomical light. */
  setWeather(w: Weather) {
    this.cover.value = w.cover;
    this.mist.value = w.mist;
    this.sky.cloudCoverage.value = 0.12 + w.cover * 0.8;
    this.sky.cloudDensity.value = 0.32 + w.cover * 0.5;
    this.sky.turbidity.value = 3.6 + w.haze * 3 + w.cover * 3;
    this.sky.mieCoefficient.value = 0.004 + w.haze * 0.004;
    const overcast = smooth(0.55, 1, w.cover);
    this.sun.intensity *= 1 - 0.82 * overcast;
    this.hemi.intensity *= 1 + 0.45 * w.cover;
    this.hazeDensity.value = this.baseHaze * (0.75 + w.haze * 1.6 + overcast * 0.8);
    this.shadowStrength.value = 0.5 * smooth(-1, 6, this.sunAlt) * (1 - overcast);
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
      const f = float(1).sub(exp(d.mul(this.hazeDensity).negate())).mul(mix(float(0.35), float(1), heightFade)).mul(smoothstep(0, 400, d));
      // low mist: thick over the water, gone a few tens of metres up
      const lowFade = exp(max(positionWorld.y, float(0)).div(-45));
      const fm = this.mist.mul(lowFade).mul(smoothstep(60, 2200, d)).mul(0.92);
      const total = float(1).sub(float(1).sub(f).mul(float(1).sub(fm)));
      const mistCol = mix(col, this.hazeAway.mul(1.1), 0.5);
      return fog(mix(col, mistCol, fm.div(total.add(1e-4))), total);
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
