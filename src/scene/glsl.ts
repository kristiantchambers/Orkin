/** Shared GLSL: noise and a moonlit night sky used by the sky dome, water and orcas. */

export const NOISE = /* glsl */ `
  float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float hash13(vec3 p3) { p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
  // value noise with analytic derivatives (x: value, yz: gradient)
  vec3 noised(vec2 x) {
    vec2 i = floor(x); vec2 f = fract(x);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    float a = hash12(i), b = hash12(i + vec2(1, 0)), c = hash12(i + vec2(0, 1)), d = hash12(i + vec2(1, 1));
    float k1 = b - a, k2 = c - a, k4 = a - b - c + d;
    return vec3(a + k1 * u.x + k2 * u.y + k4 * u.x * u.y, du * vec2(k1 + k4 * u.y, k2 + k4 * u.x));
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noised(p).x; p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
  }
`;

export const SKY = /* glsl */ `
  uniform vec3 uMoonDir;
  uniform vec3 uMoonColor;
  uniform float uTime;
  // gradient + haze + moon halo, without stars (cheap; also used for reflections)
  vec3 skyBase(vec3 d) {
    float h = d.y;
    vec3 zenith = vec3(0.004, 0.010, 0.032);
    vec3 mid = vec3(0.016, 0.032, 0.085);
    vec3 horizon = vec3(0.040, 0.055, 0.118);
    vec3 col = h > 0.0 ? mix(mid, zenith, smoothstep(0.05, 0.8, h)) : mid * 0.6;
    col = mix(col, horizon, exp(-max(h, 0.0) * 9.0));
    // lavender haze band hugging the horizon
    col += vec3(0.070, 0.060, 0.130) * exp(-abs(h) * 30.0) * 0.45;
    float md = max(dot(d, uMoonDir), 0.0);
    col += uMoonColor * (pow(md, 60.0) * 0.08 + pow(md, 12.0) * 0.022 + pow(md, 900.0) * 0.5);
    return col;
  }
  vec3 moonDisc(vec3 d) {
    float md = dot(d, uMoonDir);
    float r = 0.0145;
    float edge = 1.0 - cos(r);
    float x = (1.0 - md) / edge;
    if (x > 1.25) return vec3(0.0);
    vec3 right = normalize(cross(uMoonDir, vec3(0, 1, 0)));
    vec3 up = cross(right, uMoonDir);
    vec2 uv = vec2(dot(d, right), dot(d, up)) / sin(r);
    float maria = smoothstep(0.35, 0.75, fbm(uv * 2.2 + 4.0)) * 0.22;
    float limb = sqrt(max(0.0, 1.0 - x));
    float disc = smoothstep(1.05, 0.95, x);
    return uMoonColor * disc * (9.0 * (0.6 + 0.4 * limb) * (1.0 - maria));
  }
  vec3 skyFull(vec3 d) {
    vec3 col = skyBase(d);
    if (d.y > -0.02) {
      // milky way band
      vec3 mwN = normalize(vec3(0.42, 0.55, 0.72));
      float band = exp(-pow(dot(d, mwN) * 3.2, 2.0));
      vec2 sp = vec2(atan(d.z, d.x), d.y) * 6.0;
      float mw = band * (0.55 + 0.6 * fbm(sp * 1.3)) * smoothstep(0.02, 0.35, d.y);
      col += vec3(0.045, 0.05, 0.085) * mw;
      // stars
      vec3 p = d * 330.0;
      vec3 cell = floor(p);
      float h = hash13(cell);
      float thresh = mix(0.9935, 0.975, band);
      if (h > thresh) {
        vec3 c = fract(p) - 0.5;
        float r = length(c);
        float tw = 0.65 + 0.35 * sin(uTime * (1.0 + h * 3.0) + h * 40.0);
        float b = smoothstep(0.32, 0.0, r) * (h - thresh) / (1.0 - thresh);
        vec3 tint = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.8), hash13(cell + 7.0));
        col += tint * b * tw * 2.4 * smoothstep(0.0, 0.14, d.y);
      }
      // thin moonlit cloud wisps
      vec2 cuv = d.xz / (d.y + 0.12) * 0.9 + vec2(uTime * 0.0035, uTime * 0.001);
      float cd = smoothstep(0.6, 0.92, fbm(cuv * 1.25)) * smoothstep(0.0, 0.2, d.y) * smoothstep(0.85, 0.25, d.y);
      float md = max(dot(d, uMoonDir), 0.0);
      vec3 cloudCol = vec3(0.025, 0.032, 0.07) + uMoonColor * (0.02 + pow(md, 12.0) * 0.35);
      col = mix(col, cloudCol, cd * 0.4);
    }
    col += moonDisc(d);
    return col;
  }
`;
