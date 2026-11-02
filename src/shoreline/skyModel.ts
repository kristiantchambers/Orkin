/**
 * Preetham daylight sky radiance as a reusable TSL function, so the water can
 * reflect exactly the sky that is drawn. Adapted from three.js SkyMesh
 * (MIT licence, © three.js authors), without clouds and the solar disc.
 */
import { Fn, acos, clamp, cos, dot, exp, float, max, mix, normalize, pow, vec3 } from 'three/tsl';
import type { SkyMesh } from 'three/examples/jsm/objects/SkyMesh.js';
import type { Node } from 'three/webgpu';

type V3 = Node<'vec3'>;

export function makeSkyRadiance(sky: SkyMesh) {
  return Fn(([dirIn]: [V3]) => {
    const dir = normalize(dirIn);
    const e = float(2.718281828459045);
    const totalRayleigh = vec3(5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5);
    const MieConst = vec3(1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14);
    const cutoffAngle = float(1.6110731556870734);
    const steepness = float(1.5);
    const EE = float(1000.0);
    const sunDir = normalize(sky.sunPosition);
    const zenithAngleCos = clamp(sunDir.y, -1, 1);
    const sunE = EE.mul(max(0.0, float(1.0).sub(pow(e, cutoffAngle.sub(acos(zenithAngleCos)).div(steepness).negate()))));
    const sunfade = float(1.0).sub(clamp(float(1.0).sub(exp(sky.sunPosition.y.div(450000.0))), 0, 1));
    const betaR = totalRayleigh.mul(sky.rayleigh.sub(float(1.0).sub(sunfade)));
    const betaM = float(0.434).mul(float(0.2).mul(sky.turbidity).mul(10e-18)).mul(MieConst).mul(sky.mieCoefficient);

    const pi = float(3.141592653589793);
    const zenithAngle = acos(max(0.0, dir.y));
    const inverse = float(1.0).div(cos(zenithAngle).add(float(0.15).mul(pow(float(93.885).sub(zenithAngle.mul(180.0).div(pi)), -1.253))));
    const sR = float(8.4e3).mul(inverse);
    const sM = float(1.25e3).mul(inverse);
    const Fex = exp(betaR.mul(sR).add(betaM.mul(sM)).negate());
    const cosTheta = dot(dir, sunDir);
    const rPhase = float(0.05968310365946075).mul(float(1.0).add(pow(cosTheta.mul(0.5).add(0.5), 2.0)));
    const g = sky.mieDirectionalG;
    const g2 = pow(g, 2.0);
    const mPhase = float(0.07957747154594767).mul(float(1.0).sub(g2)).mul(float(1.0).div(pow(float(1.0).sub(float(2.0).mul(g).mul(cosTheta)).add(g2), 1.5)));
    const ratio = betaR.mul(rPhase).add(betaM.mul(mPhase)).div(betaR.add(betaM));
    const Lin = pow(sunE.mul(ratio).mul(float(1.0).sub(Fex)), vec3(1.5)).mul(
      mix(vec3(1.0), pow(sunE.mul(ratio).mul(Fex), vec3(0.5)), clamp(pow(float(1.0).sub(sunDir.y), 5.0), 0.0, 1.0)),
    );
    const L0 = vec3(0.1).mul(Fex);
    return Lin.add(L0).mul(0.04).add(vec3(0.0, 0.0003, 0.00075));
  });
}
