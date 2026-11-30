import{H as e,U as t,V as n}from"./index-Dr41EyWC.js";import{o as r,r as i,t as a}from"./geo-C9a1zS0V.js";var o=`#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`,s=`#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

uniform usampler2D uProfile;
uniform sampler2D uNormals;
uniform vec2 uRes;
uniform float uYaw, uPitch, uHfov, uTime, uEye, uExag;
uniform int uDbg;
uniform vec2 uCloudSeed;
uniform float uRefAz;
uniform float uBino;
uniform float uPoster;
uniform float uBinoD;   // distance to the pod (m): only land behind it is laid low    // 0 = panorama, 1 = the binocular plate (far shores compressed into flat misty layers)
float AZW(float a) { return mod(a - uRefAz, 360.0); }
uniform float uBands[10];
uniform vec3 uSun;          // az, alt, visibility
uniform vec4 uMoon;         // az, alt, illuminated fraction, visibility
uniform float uDay, uCover, uMist, uHaze;
uniform vec3 uZenith, uHorizon, uHazeSun, uHazeAway, uSunGlow, uForest, uOpen, uWater, uCloudLit, uCloudDark, uBeach;
uniform vec4 uArea[12];     // az, dist, radius, emphasis
uniform vec4 uAreaCol[12];
uniform int uAreaN;
uniform vec4 uOrca[6];      // az, dist, surfacing 0–1, blow 0–1
uniform vec4 uOrcaB[6];     // heading rel. to view (deg), size, tall fin, ring age
uniform int uOrcaN;
uniform vec4 uFerry;        // az, dist, |sin| of heading vs view (side-on = 1), visible
uniform vec4 uBirds;        // az, el, phase, visible

out vec4 fragColor;

const int N = 14400;
const float RE = 7323000.0;
const float LOGMAX = 12.899219826;
const float PI = 3.14159265;
float DPP; // degrees per pixel
float LSTRETCH = 1.0;
float EDGEK = 1.0;
bool SMOOTHNEAR = true;
vec3 SUND;

// ───────────── noise ─────────────
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s; }
float fbm3(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return s / 0.875; }

vec3 dirOf(float az, float el) { float a = radians(az), e = radians(el); return vec3(sin(a) * cos(e), sin(e), cos(a) * cos(e)); }
float angDist(float a, float b) { return abs(mod(a - b + 540.0, 360.0) - 180.0); }
float exagAt(float d) {
  float e = 1.0 + (uExag - 1.0) * smoothstep(1500.0, 6000.0, d);
  // the plate: land behind the pod laid low, each farther range a little taller so they layer
  float lk = clamp(log(max(d, 1.0) / max(uBinoD, 1.0)) / log(60.0), 0.0, 1.0);
  float layered = 0.06 + 0.7 * pow(lk, 4.0);   // the plate: shores behind the pod become a low misty line   // only the far mountains rise a little behind the near band
  return mix(e, layered, uBino * smoothstep(uBinoD * 1.02, uBinoD * 1.25, d));
}
float waterEl(float d) { return degrees(atan((-uEye - d * d / (2.0 * RE)) / d)); }

// ───────────── ridgeline profiles ─────────────
struct L { bool has; float top; float dmin; float dtop; float forest; float urban; int b; int i0; float t; };
uvec4 pf(int b, int i) { i = ((i % N) + N) % N; return texelFetch(uProfile, ivec2(i % 3600, b * 4 + i / 3600), 0); }
float decA(uint v) { return float(v) / 65535.0 * 60.0 - 45.0; }
float decD(uint v) { return exp(float(v) / 65534.0 * LOGMAX); }
L fromS(uvec4 s) { L l; l.has = true; l.top = decA(s.x); l.dmin = decD(s.y); l.dtop = decD(s.z); l.forest = float(s.w >> 8u) / 255.0; l.urban = float(s.w & 255u) / 255.0; return l; }
vec2 nrm(int b, int i) { i = ((i % N) + N) % N; return texelFetch(uNormals, ivec2(i % 3600, b * 4 + i / 3600), 0).xy * 2.0 - 1.0; }
L layer(int b, float az) {
  float f = mod(az, 360.0) / 360.0 * float(N);
  int i0 = int(floor(f)); float t = fract(f);
  uvec4 a = pf(b, i0), c = pf(b, i0 + 1);
  bool ha = a.x > 0u, hc = c.x > 0u;
  L l; l.has = false;
  if (!ha && !hc) return l;
  if (ha && hc) {
    L A = fromS(a), C = fromS(c);
    l = A;
    l.top = mix(A.top, C.top, t); l.dmin = mix(A.dmin, C.dmin, t); l.dtop = mix(A.dtop, C.dtop, t);
    l.forest = mix(A.forest, C.forest, t); l.urban = mix(A.urban, C.urban, t);
    l.b = b; l.i0 = i0; l.t = t;
    return l;
  }
  // an island's end: slope the ridge down to the water over one sample
  L S = fromS(ha ? a : c);
  float k = ha ? t : 1.0 - t;
  S.top = mix(S.top, waterEl(S.dmin) - 0.002, smoothstep(0.0, 1.0, k));
  S.b = b; S.i0 = ha ? i0 : i0 + 1; S.t = 0.0;
  return S;
}

// Canopy above a forested ridgeline (bare-earth DEM + forest from the imagery), in metres at the
// ridge's distance: overlapping conifer crowns with branch tiers and the odd emergent spire, falling
// back to a soft ragged band when a pixel spans more than a few crowns.
float crownH(float x, float seed, float forest) {
  float cell = 5.5;
  float c0 = floor(x / cell);
  float h = 0.0;
  for (int k = -2; k <= 2; k++) {
    float c = c0 + float(k);
    float r1 = hash12(vec2(c, seed)), r2 = hash12(vec2(c, seed + 3.3)), r3 = hash12(vec2(c, seed + 7.1));
    if (r3 > forest * 1.3 + 0.05) continue;
    float cx = (c + 0.2 + 0.6 * r1) * cell;
    float th = 24.0 + 14.0 * r2 + (r1 > 0.9 ? 12.0 : 0.0);
    float hw = th * (0.2 + 0.08 * r3);
    float u = abs(x - cx) / hw;
    if (u >= 1.0) continue;
    // a spire: concave near the tip, branch tiers as small notches
    float prof = th * pow(1.0 - u, 1.35);
    prof -= th * 0.035 * fract(prof / th * 6.0 + r2) * (1.0 - u);
    // branch clumps: irregular, drooping edges rather than a perfect cone
    prof *= 0.86 + 0.28 * vnoise(vec2(x * 1.7, c * 3.1 + seed));
    h = max(h, prof);
  }
  return h;
}
float canopy(float xm, float seed, float forest, float mpp) {
  float fine = crownH(xm, seed, forest);
  float coarse = forest * (27.0 + 9.0 * vnoise(vec2(xm / 35.0, seed)) + 2.0 * vnoise(vec2(xm / 12.0, seed + 2.0)));
  return mix(fine, coarse, smoothstep(1.2, 3.5, mpp));
}

// A Douglas fir in metres: a leader, drooping branch tiers, ragged edges. Returns 0 outside,
// otherwise 1 + shade (sunward half lighter, the top of each tier lighter).
float firAt(vec2 m, float seed, float forest, float sunSide, float jitter) {
  float cell = 6.5;
  float c0 = floor(m.x / cell);
  float best = 0.0;
  for (int k = -2; k <= 2; k++) {
    float c = c0 + float(k);
    float r1 = hash12(vec2(c, seed)), r2 = hash12(vec2(c, seed + 3.3)), r3 = hash12(vec2(c, seed + 7.1));
    if (r3 > forest * 1.3 + 0.05) continue;
    float cx = (c + 0.2 + 0.6 * r1) * cell;
    float th = 18.0 + 34.0 * pow(r2, 1.5) + (r1 > 0.92 ? 12.0 : 0.0);
    float yb = m.y + (hash12(vec2(c, seed + 11.0)) - 0.5) * jitter;
    if (yb < 0.0 || yb > th) continue;
    float u = yb / th;
    float tiers = 6.0 + 3.0 * r1;
    float tier = fract(u * tiers + r2);
    float droop = 0.6 + 0.55 * smoothstep(0.1, 0.95, 1.0 - tier);
    float w = th * (0.15 + 0.06 * r3) * pow(1.0 - u, 0.8) * droop;
    w *= 0.82 + 0.36 * vnoise(vec2(yb * 0.8, c * 7.0 + seed));
    w += 0.25;
    float dx = m.x - cx;
    if (abs(dx) < w) {
      float sh = clamp(0.5 + 0.5 * sunSide * dx / w, 0.0, 1.0) * 0.6 + (1.0 - tier) * 0.4;
      best = 1.0 + sh;
    }
  }
  return best;
}

float treeRidge(L l) { return (l.forest < 0.12 || l.dtop > 22000.0 || l.dtop < 150.0) ? 0.0 : degrees(52.0 / l.dtop); }

int hitLand(float az, float el, float minD, out L l, out float bot, out float top) {
  float dh = sqrt(2.0 * uEye * RE);
  for (int b = 0; b < 9; b++) {
    if (uBands[b + 1] <= minD) continue;
    L x = layer(b, az);
    if (b <= 1 && SMOOTHNEAR) {
      // the nearest ground is coarse in the DEM (posts, walls, cell edges): average it into soft
      // banks, and where it ends ramp it down over a degree or so instead of stopping in a cliff
      L s[5];
      int base = -1;
      for (int k = 0; k < 5; k++) {
        float o = float(k == 0 ? 0 : (k % 2 == 1 ? -(k + 1) / 2 : k / 2)) * 0.5;
        s[k] = layer(b, az + o);
        if (base < 0 && s[k].has) base = k;
      }
      if (base < 0) continue;
      L B = s[base];
      float sum = 0.0, wsum = 0.0;
      for (int k = 0; k < 5; k++) {
        float w = 1.0 - float((k + 1) / 2) * 0.3;   // triangular weights
        sum += w * (s[k].has ? s[k].top : max(B.top - 6.0, waterEl(B.dmin)));
        wsum += w;
      }
      x = B;
      x.top = sum / wsum;
    } else if (!x.has) continue;
    float dm = max(x.dmin, minD);
    // past the sea horizon the waterline is hidden by the curve of the Earth
    float bt = (b == 0 && minD < 1.0) ? -90.0 : (dm > dh ? -degrees(sqrt(2.0 * uEye / RE)) : waterEl(dm));
    float wl = waterEl(x.dtop);
    float tp = wl + (x.top - wl) * exagAt(x.dtop);
    // near land: a brushy, irregular edge instead of the straight segments between samples
    if (x.dtop < 600.0) {
      float Dr = sqrt(max(uBands[b], 20.0) * uBands[b + 1]);   // continuous across bearings
      float am = radians(AZW(az)) * Dr;
      tp += degrees(((vnoise(vec2(am / 2.2, float(b))) - 0.5) * 1.6 + (vnoise(vec2(am / 0.7, float(b) + 3.0)) - 0.5) * 0.35) / max(x.dtop, 20.0));
    }
    if (el < bt) continue;
    float tr = treeRidge(x);
    float hm = 0.0;
    if (tr > 0.0 && el <= tp + tr) {
      float mpp = radians(DPP) * x.dtop;                 // metres per pixel at the ridge
      float xm = radians(AZW(az)) * sqrt(max(uBands[b], 20.0) * uBands[b + 1]);
      if (mpp < 0.9 && x.dtop < 1500.0) {
        // close enough to draw single firs against the sky; spacing uses the band's reference
        // distance so crowns don't squeeze into slivers where the ridge distance jumps
        float Dr = sqrt(max(uBands[b], 150.0) * uBands[b + 1]);
        float ym = radians(el - tp) * x.dtop;
        xm = radians(AZW(az)) * Dr;
        float taper = smoothstep(2.0, 6.0, radians(x.top - wl) * x.dtop);
        if (taper > 0.5 && ym > 0.0 && firAt(vec2(xm, ym), float(b) * 17.0, smoothstep(0.12, 0.6, x.forest), 0.0, 0.0) > 0.0) {
          l = x; bot = bt; top = el + DPP * 0.5; return b;
        }
        hm = 0.0;
      } else hm = canopy(xm, float(b) * 17.0, smoothstep(0.12, 0.6, x.forest), x.dtop > 1500.0 ? max(mpp, 4.0) : mpp);
      // trees shrink where the land tapers into the water, and lie low with the land in the binocular plate
      hm *= smoothstep(0.5, 5.0, radians(x.top - wl) * x.dtop);
      hm *= mix(1.0, 0.12, uBino * smoothstep(uBinoD * 1.02, uBinoD * 1.25, x.dtop));
    }
    if (el <= tp + degrees(hm / x.dtop)) { l = x; bot = bt; top = tp + degrees(hm / x.dtop); return b; }
  }
  return -1;
}

vec3 hazeCol(float az, float el) {
  float s = max(0.0, dot(dirOf(az, max(el, 0.0)), SUND));
  return mix(uHazeAway, uHazeSun, pow(s, 5.0) * smoothstep(-6.0, 2.0, uSun.y));
}

// low mist banks: dense on the water, thinning upward over tens of metres, patchy along the shore
float mistAt(float az, float hAbove, float d) {
  if (uMist < 0.01) return 0.0;
  float patchy = 0.45 + 0.9 * fbm3(vec2(AZW(az) / 7.0, 2.0) + vec2(uTime * 0.003, 0.0));
  float H = 26.0 + 70.0 * patchy;
  float dens = uMist * exp(-max(hAbove, 0.0) / H) * smoothstep(120.0, 2600.0, d) * (0.5 + 0.6 * patchy);
  return clamp(dens * 1.25, 0.0, 0.97);
}
vec3 mistCol(float az) { return mix(hazeCol(az, 0.5), uHorizon, 0.35) * mix(0.8, 1.04, uDay); }

// ───────────── sky ─────────────
vec3 skyBase(float az, float el) {
  float h = max(el, 0.0);
  vec3 c = mix(uHorizon, uZenith, pow(clamp(h / 55.0, 0.0, 1.0), 0.55));
  vec3 d = dirOf(az, el);
  float s = max(0.0, dot(d, SUND));
  float lowSun = smoothstep(30.0, 0.0, uSun.y) * smoothstep(-9.0, -1.0, uSun.y);
  // the warm side of the sky near the horizon
  c = mix(c, uHazeSun, pow(s, 3.0) * exp(-h / 9.0) * (0.35 + 0.55 * lowSun));
  c += uSunGlow * (pow(s, 40.0) * 0.9 + pow(s, 6.0) * 0.35) * uSun.z;
  // the opposite horizon picks up a little pink at dusk (belt of Venus)
  float anti = max(0.0, -dot(d.xz, normalize(SUND.xz + 1e-4)));
  c += vec3(0.22, 0.1, 0.12) * anti * exp(-h / 7.0) * smoothstep(-6.0, -1.0, uSun.y) * smoothstep(4.0, -0.5, uSun.y) * (1.0 - uCover);
  return c;
}

// Gouache clouds: puffy shapes from billowed noise, lit in three flat tones (shadow, body, lit edge)
// with crisp edges, so they read as painted rather than simulated.
float billow(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * (1.0 - abs(vnoise(p) * 2.0 - 1.0)); p = p * 2.07 + vec2(11.3, 5.9); a *= 0.5; }
  return s;
}
float cloudN(vec2 q) {
  // big masses from low-frequency noise; billows only scallop their edges (no holes)
  return fbm3(q * 0.28 + 3.0) + (billow(q * 0.9) - 0.5) * 0.09;
}
vec4 clouds(vec3 d, float h, bool soft) {
  if (d.y < 0.003) return vec4(0.0);
  vec2 p = d.xz / (d.y + 0.11);
  vec2 drift = vec2(uTime * 0.003, uTime * 0.001) + uCloudSeed;
  // stretch across the line of sight (relative to where you look), so decks lie in layers
  float cyw = cos(radians(uYaw)), syw = sin(radians(uYaw));
  vec2 pr = vec2(p.x * cyw - p.y * syw, p.x * syw + p.y * cyw);
  vec2 q = pr * vec2(1.25, 3.2) + drift;
  float n = cloudN(q);
  float thr = mix(0.74, 0.38, smoothstep(0.0, 0.8, uCover));
  float px = radians(DPP) * 4.0 / max(d.y + 0.11, 0.05);
  float c = smoothstep(thr, thr + 0.004 + px * 0.6 + (soft ? 0.05 : 0.0) + 0.1 * uCover * uCover, n);
  // light from smoother structure: thinner toward the sun and the zenith = lit
  vec2 toSun = normalize(SUND.xz + 1e-4) * 0.12;
  vec2 up = -normalize(d.xz + 1e-4) * 0.1;
  float m0 = fbm3(q * 0.28 + 3.0);
  // clouds with the sun behind you show their lit faces; toward the sun they go dark with bright rims
  float facing = dot(normalize(d.xz + 1e-4), normalize(SUND.xz + 1e-4));
  float lowSun = smoothstep(35.0, 2.0, uSun.y) * smoothstep(-3.0, 1.0, uSun.y);
  float L = clamp(0.5 + (m0 - fbm3((q + toSun) * 0.28 + 3.0)) * 5.0 + (m0 - fbm3((q + up) * 0.28 + 3.0)) * 4.0 + (n - thr) * 1.6 - facing * 0.22 * lowSun, 0.0, 1.0);
  // toward the sun the lit rims are thin; widen the tone steps so they read as glow, not scribble
  float towardSun = pow(max(0.0, dot(d, SUND)), 3.0);
  float w = (soft ? 0.12 : 0.012) + towardSun * 0.03;
  // two flat tones: the body, and a lit cap where the cloud thins toward the light
  float t1 = 1.0, t2 = smoothstep(0.58 - w, 0.58 + w, L);
  vec3 body = mix(uCloudDark, uCloudLit, 0.55);
  vec3 col = mix(uCloudDark, body, t1);
  col = mix(col, uCloudLit, t2);
  col = mix(col, mix(uCloudDark, uCloudLit, 0.5), smoothstep(0.7, 1.0, uCover) * 0.75);
  // golden light on the faces turned to a low sun
  col = mix(col, col * vec3(1.12, 1.02, 0.86) + uSunGlow * 0.35, max(-facing, 0.0) * lowSun * (1.0 - uCover) * 0.8);
  float s = max(0.0, dot(d, SUND));
  col += uSunGlow * pow(s, 8.0) * 1.6 * uSun.z * (1.0 - smoothstep(0.3, 0.9, c));
  // decks stay up off the ridgelines: thin out below ~4° so they never kiss the hills
  float fade = smoothstep(0.03, 0.1, d.y);
  return vec4(col, c * fade * mix(0.97, 1.0, uCover) * (soft ? 0.85 : 1.0));
}

vec3 sky(float az, float el, bool reflected) {
  vec3 d = dirOf(az, el);
  vec3 c = skyBase(az, el);
  float night = 1.0 - uDay;
  vec4 cl = clouds(d, el, reflected);
  // stars
  if (night > 0.05 && el > 0.5 && !reflected) {
    vec2 g = vec2(AZW(az), el) / 0.32;
    vec2 cell = floor(g);
    float r = hash12(cell);
    if (r > 0.975) {
      vec2 sp = cell + vec2(hash12(cell + 3.1), hash12(cell + 7.7));
      float dd = length((g - sp) * 0.32 / DPP);
      float tw = 0.75 + 0.25 * sin(uTime * (1.5 + r * 3.0) + r * 50.0);
      c += vec3(0.85, 0.9, 1.0) * smoothstep(1.3, 0.2, dd) * night * night * (r - 0.975) * 40.0 * tw * (1.0 - uCover) * (1.0 - cl.a);
    }
  }
  // moon with its phase
  if (uMoon.w > 0.0) {
    vec2 m = vec2(mod(az - uMoon.x + 540.0, 360.0) - 180.0, el - uMoon.y);
    float rad = 0.42;
    float r = length(m) / rad;
    vec2 sv = vec2(mod(uSun.x - uMoon.x + 540.0, 360.0) - 180.0, uSun.y - uMoon.y);
    vec2 s2 = length(sv) > 1e-3 ? normalize(sv) : vec2(1, 0);
    float phi = acos(clamp(2.0 * uMoon.z - 1.0, -1.0, 1.0));
    if (r < 1.0) {
      vec2 xy = m / rad;
      vec3 nrm = vec3(xy, sqrt(max(0.0, 1.0 - r * r)));
      vec3 Ld = vec3(s2 * sin(phi), cos(phi));
      float lit = smoothstep(-0.05, 0.1, dot(nrm, Ld));
      float mare = 0.86 + 0.14 * fbm(xy * 2.5 + 3.0);
      vec3 mc = mix(c * 1.05 + vec3(0.02, 0.025, 0.04), vec3(0.98, 0.96, 0.9) * mare, lit);
      c = mix(c, mc, smoothstep(1.0, 0.9, r) * uMoon.w);
    }
    c += vec3(0.6, 0.66, 0.8) * exp(-max(r - 1.0, 0.0) * 1.6) * 0.08 * uMoon.z * uMoon.w * night * (r > 1.0 ? 1.0 : 0.0);
  }
  // sun disc
  float sa = degrees(acos(clamp(dot(d, SUND), -1.0, 1.0)));
  if (uSun.y > -1.0) {
    vec3 disc = mix(vec3(1.0, 0.62, 0.36), vec3(1.0, 0.97, 0.88), smoothstep(0.0, 12.0, uSun.y));
    c = mix(c, disc * (reflected ? 1.0 : 1.08), smoothstep(0.36, 0.28, sa) * (1.0 - smoothstep(0.75, 1.0, uCover)));
  }
  c = mix(c, cl.rgb, cl.a);
  // mist and haze sit low on the horizon
  float hazeBand = exp(-max(el, 0.0) / 2.2) * uHaze * 0.25;
  c = mix(c, hazeCol(az, el) * 1.04, clamp(hazeBand, 0.0, 0.9));
  c = mix(c, mistCol(az), mistAt(az, radians(max(el, 0.0)) * 2200.0, 3200.0));
  return c;
}

// ───────────── land ─────────────
vec3 landCol(int b, L l, float az, float el, float bot, float top) {
  float span = max(top - bot, 1e-4);
  float v = clamp((el - bot) / span, 0.0, 1.0);
  float d = mix(l.dmin, l.dtop, v);
  float fk = smoothstep(0.1, 0.6, l.forest);
  vec3 base = mix(uOpen, uForest, fk);
  // real hillside shading: the visible face's surface normal against the real sun
  vec2 ln = mix(nrm(l.b, l.i0), nrm(l.b, l.i0 + 1), l.t);   // fetched only for land pixels
  vec3 Nn = vec3(ln.x, sqrt(max(0.05, 1.0 - dot(ln, ln))), ln.y);
  float lam = dot(normalize(Nn), SUND);
  float face = 0.5 - 0.5 * cos(radians(az - uSun.x));
  float sunUp = smoothstep(-2.0, 6.0, uSun.y) * (1.0 - smoothstep(0.6, 1.0, uCover) * 0.85);
  float lit = clamp(lam * 1.3 + 0.35, 0.0, 1.0) * mix(0.55, 1.0, face);
  // canopy dabs on near forest: each crown lit on its sunward shoulder
  float pxm = radians(DPP) * d;
  float sunSide = sin(radians(uSun.x - az)) > 0.0 ? 1.0 : -1.0;
  float dab = 0.5;
  float D0 = l.dtop;
  float mppD = radians(DPP) * D0;
  if (fk > 0.05 && D0 < 150.0) {
    // right beside you: a soft mass of foliage, brushed in clumps
    float Dn = sqrt(max(uBands[b], 20.0) * uBands[b + 1]);
    float xm = radians(AZW(az)) * Dn;
    float ym = radians(el) * Dn;
    float fol = vnoise(vec2(xm / 2.4, ym / 3.2)) * 0.65 + vnoise(vec2(xm / 0.8, ym / 1.1)) * 0.35;
    dab = mix(0.5, 0.3 + 0.4 * fol, fk);
  } else if (fk > 0.05 && mppD < 1.2 && D0 > 1500.0) {
    // a distant forested slope seen through binoculars: soft dabs of canopy in the haze
    // (single crowns only show where they stand against the sky)
    float Dr = sqrt(max(uBands[b], 150.0) * uBands[b + 1]);
    float xm = radians(AZW(az)) * Dr;
    float yW = radians(el - waterEl(Dr)) * Dr / exagAt(Dr);
    vec2 q = vec2(xm / 9.0, yW / 6.5);
    vec2 i = floor(q), f = fract(q);
    float md = 9.0; vec2 mv = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 pnt = o + 0.15 + 0.7 * vec2(hash12(i + o), hash12(i + o + 4.7));
      vec2 dv = f - pnt;
      float dd = dot(dv, dv);
      if (dd < md) { md = dd; mv = dv; }
    }
    float shoulder = dot(normalize(-mv + 1e-4), normalize(vec2(sunSide * 0.6, 0.8)));
    // poster planes: the slope broken into a few flat tones (lit spurs, shaded gullies), soft-edged
    float big = vnoise(vec2(xm / 90.0, yW / 40.0)) * 0.7 + vnoise(vec2(xm / 30.0, yW / 14.0)) * 0.3;
    float plane = smoothstep(0.38, 0.42, big) * 0.5 + smoothstep(0.6, 0.64, big) * 0.5;
    float upSlope = smoothstep(0.0, 140.0, yW);
    dab = mix(0.5, 0.36 + plane * 0.24 + upSlope * 0.08 + 0.03 * shoulder * (1.0 - smoothstep(0.1, 0.45, md)), fk);
  } else if (fk > 0.05 && mppD < 1.2) {
    // layered rows of firs down the face; lower rows are nearer and stand in front.
    // One reference distance per band keeps the texture continuous across bearings.
    float Dr = sqrt(max(uBands[b], 150.0) * uBands[b + 1]);
    float xm = radians(AZW(az)) * Dr;
    float yW = radians(el - waterEl(Dr)) * Dr / exagAt(Dr);
    float rowH = 13.0;
    float r = floor(yW / rowH);
    float acc = 0.0;
    for (int sft = 0; sft < 2; sft++) {           // two taps half a metre apart: soft crown edges
      float t = 0.0;
      float xo = xm + (float(sft) - 0.5) * max(0.5, radians(DPP) * Dr);
      for (int k = 2; k >= 0; k--) {
        float rr = r - float(k);
        if (rr < 0.0) continue;
        t = firAt(vec2(xo + rr * 13.7 + hash12(vec2(rr, 5.0)) * 40.0, yW - rr * rowH), 50.0 + rr, fk, sunSide, 10.0);
        if (t > 0.0) break;
      }
      acc += t > 0.0 ? 0.28 + 0.45 * (t - 1.0) : 0.14;
    }
    float patchL = vnoise(vec2(xm / 55.0, yW / 40.0)) * 0.7 + vnoise(vec2(xm / 17.0, yW / 12.0)) * 0.3;
    float tex = mix(acc * 0.5, 0.5, 0.25) + (patchL - 0.5) * 0.35;
    // far slopes seen through binoculars stay soft: the air between flattens the crowns
    float contrast = mix(1.0, 0.35, smoothstep(1500.0, 6000.0, d));
    tex = mix(0.5, tex, contrast);
    float far0 = smoothstep(0.6, 1.2, mppD);
    dab = mix(mix(0.5, tex, fk), 0.5, far0);
  } else if (fk > 0.05 && pxm < 3.0) {
    // clumps of crowns, each lit on its sunward shoulder; cells shrink with foreshortening
    float fore = clamp(exagAt(d) * 0.55, 0.4, 1.0);
    float D = l.dtop;   // one distance per column, so the texture doesn't shear down the face
    vec2 q = vec2(radians(AZW(az)) * D / 5.5, radians(el - waterEl(D)) * D / (3.6 * fore * exagAt(D)));
    vec2 i = floor(q), f = fract(q);
    float md = 9.0; vec2 mv = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y));
      vec2 pnt = o + 0.15 + 0.7 * vec2(hash12(i + o), hash12(i + o + 4.7));
      vec2 dv = f - pnt;
      float dd = dot(dv, dv);
      if (dd < md) { md = dd; mv = dv; }
    }
    float shoulder = dot(normalize(-mv + 1e-4), normalize(vec2(sunSide * 0.6, 0.8)));
    float aa = (1.0 - smoothstep(0.5, 2.6, pxm)) * mix(0.45, 1.0, smoothstep(0.12, 0.5, pxm));
    dab = mix(0.5, 0.47 + 0.2 * shoulder * (1.0 - smoothstep(0.12, 0.5, md)) - 0.14 * smoothstep(0.3, 0.6, md), fk * aa);
  } else {
    // a soft, round stipple (several pixels across both ways: elongated noise reads as streaks)
    float cell = max(degrees(12.0 / d), DPP * 5.0);
    float st = vnoise(vec2(AZW(az), el) / cell);
    dab = 0.5 + (st - 0.5) * 0.12 * (1.0 - smoothstep(800.0, 4000.0, d)) * fk;
  }
  float light = clamp(lit + (dab - 0.5) * 0.7, 0.0, 1.0);
  // gouache: the hillside light laid in three flat tones (shade, body, sunlit) with soft brush edges;
  // close-up canopy detail keeps its own dabs, distant slopes become clean planes
  float postK = smoothstep(400.0, 1500.0, d) * (1.0 - uBino);
  float lq = smoothstep(0.24, 0.42, light) * 0.5 + smoothstep(0.56, 0.74, light) * 0.5;
  light = mix(light, lq, postK * 0.0);   // (tone steps over noisy slopes read as streaks; kept off)
  float golden = smoothstep(24.0, 3.0, uSun.y);
  vec3 shade = base * vec3(0.62, 0.68, 0.8);
  // near land: skylight fills the shadows so close slopes don't go to black
  shade = mix(shade, uHazeAway * 0.42, (1.0 - smoothstep(300.0, 3000.0, d)) * 0.3 * uDay);
  if (fk < 0.4 && pxm < 2.0) {
    // bare bluffs and banks: soft vertical streaks of eroded clay and grass
    float xm = radians(AZW(az)) * sqrt(max(uBands[b], 20.0) * uBands[b + 1]);
    float st = vnoise(vec2(xm / 1.8, radians(el) * l.dtop / 14.0));
    base *= 0.88 + 0.24 * st;
  }
  vec3 sunlit = base * mix(mix(vec3(1.45, 1.42, 1.25), vec3(1.3, 1.22, 1.12), 1.0 - fk), vec3(2.1, 1.7, 1.05), golden);
  base = mix(base * 0.95, mix(shade, sunlit, light), sunUp);
  // keep the canopy's structure readable in shade too (backlit slopes, overcast, dusk)
  base *= mix(1.0, 0.78 + 0.44 * dab, fk * (1.0 - light * sunUp) * 0.85);
  // brighter tops, deeper feet
  base *= mix(0.86, 1.06, smoothstep(0.0, 1.0, v));
  // snow on the high peaks (Rainier, the Olympics), from the pixel's real height above the sea
  float hm = radians(el - waterEl(d)) * d / exagAt(d) + d * d / (2.0 * RE);
  float snowLine = 1950.0 + 200.0 * vnoise(vec2(AZW(az) * 1.2, 1.0));
  float snow = smoothstep(snowLine, snowLine + 120.0, hm) * step(20000.0, d);
  vec3 snowCol = mix(vec3(0.72, 0.76, 0.86), vec3(1.0, 0.97, 0.92) * mix(1.0, 1.15, golden), clamp(light * sunUp + 0.25 * (1.0 - sunUp), 0.0, 1.0)) * mix(0.35, 1.0, uDay);
  base = mix(base, snowCol, snow * 0.9);
  // aerial perspective
  float k = (0.55 + uHaze * 1.3 + uCover * 0.3 + uMist * 2.5) / 26000.0;
  float f = 1.0 - exp(-d * k);
  f = mix(f, 1.0, 0.0);
  // on clear days the far mountains stay legible (poster contrast); haze and cloud flatten them
  float fmax = mix(0.66, 0.95, clamp(max(uHaze * 1.2, uCover * 0.9) + uMist, 0.0, 1.0));
  // through binoculars, the air between you and a far shore shows: it pales behind the subject
  vec3 c = mix(base, hazeCol(az, el), clamp(f * 1.08, 0.0, fmax));
  if (uBino > 0.0 && d > uBinoD * 1.02) {
    // the binocular plate: each far shore a single flat tone, paler with every layer back
    float layerK = clamp(log(d / uBinoD) / log(60.0), 0.0, 1.0);
    vec3 flatC = mix(mix(uForest, uOpen, 0.3) * mix(0.9, 1.15, uDay), hazeCol(az, 0.5), 0.42 + 0.5 * layerK);
    flatC *= mix(0.94, 1.04, smoothstep(0.0, 1.0, v));
    flatC = mix(flatC, hazeCol(az, 0.5) * 1.02, smoothstep(0.3, 1.0, v) * 0.35);   // paler toward its top: distance, not a wall
    c = mix(c, flatC, uBino);
  }
  // low mist pooling against the water, most on mornings in the plan
  float hAbove = radians(el - waterEl(d)) * d / exagAt(d);
  c = mix(c, mistCol(az), mistAt(az, hAbove, d));
  // pigment edge along each ridgeline
  float edge = 1.0 - smoothstep(0.0, DPP * 2.2, top - el);
  c *= 1.0 - edge * 0.22 * (1.0 - f) * EDGEK;
  // night: town lights near the waterline where the imagery is built-up
  float night = smoothstep(0.6, 0.98, 1.0 - uDay);
  if (night > 0.0 && l.urban > 0.04 && l.dmin < 45000.0) {
    // lights sit at fixed points along the shore: each azimuth cell may hold one light, its height
    // measured from that cell's own waterline (so rows don't slant with the shoreline)
    float D = l.dmin;
    float cw = max(degrees(32.0 / D), DPP * 3.0);
    float ci = floor(mod(az, 360.0) / cw);
    for (int k = 0; k < 3; k++) {
      vec2 cell = vec2(ci, float(k));
      float r = hash12(cell + float(b) * 13.0);
      float cluster = smoothstep(0.3, 0.75, vnoise(vec2(ci * 0.12, float(b) * 3.0)));
      if (r < 1.0 - l.urban * 0.85 * cluster * (1.0 - float(k) * 0.3)) continue;
      float caz = (ci + 0.05 + 0.9 * hash12(cell + 1.3)) * cw;
      L lc = layer(b, caz);
      if (!lc.has || lc.urban < 0.03) continue;
      float wl = waterEl(lc.dmin);
      float hgt = (2.0 + float(k) * 7.0 + 5.0 * hash12(cell + 9.1)) * exagAt(lc.dmin);
      float lel = wl + degrees(hgt / lc.dmin);
      vec2 dd = vec2(angDist(az, caz), (el - lel) / LSTRETCH) / DPP;
      float glow = exp(-dot(dd, dd) / 0.9) + exp(-dot(dd, dd) / 8.0) * 0.15;
      vec3 lcol = mix(vec3(1.0, 0.76, 0.42), vec3(0.85, 0.9, 1.0), step(0.8, hash12(cell + 4.0)));
      c += lcol * glow * night * (0.55 + 0.45 * hash12(cell + 2.0));
    }
  }
  return c;
}

vec3 beachCol(float az, float el, vec3 c, float bot, float top_) {
  if (el >= -0.3) return c;
  float gd = uEye / tan(radians(-el));
  vec2 gp = vec2(sin(radians(az)), cos(radians(az))) * gd;   // world metres: no shear with bearing
  float foot = max(radians(DPP) * gd, gd * gd * radians(DPP) / uEye);
  // gravel: a warm grey wash with darker wet stones toward the water
  // gravel: soft patches of warm and cool stones, stippled; isotropic so it never reads as grain
  vec2 sp = gl_FragCoord.xy;
  float patchG = vnoise(sp / 38.0) * 0.6 + vnoise(sp / 11.0) * 0.4;
  vec3 g = uBeach * (0.74 + 0.36 * patchG) * mix(vec3(1.04, 1.0, 0.94), vec3(0.94, 0.97, 1.03), vnoise(sp / 60.0 + 7.0));
  float dots = hash12(floor(sp / 2.0));
  g *= 0.86 + 0.26 * dots * dots;
  // stones, only where a pixel can resolve them (anti-aliased by footprint)
  vec2 q = gp / 0.16;
  vec2 i = floor(q), f = fract(q);
  float md = 1.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y));
    vec2 p = o + vec2(hash12(i + o), hash12(i + o + 5.3)) * 0.8 + 0.1;
    float dd = length(p - f);
    if (dd < md) { md = dd; id = hash12(i + o + 2.0); }
  }
  float res = 1.0 - smoothstep(0.03, 0.08, foot);
  float edgeW = clamp(foot / 0.16, 0.05, 0.5);
  vec3 stone = uBeach * (0.65 + 0.6 * id);
  vec3 peb = mix(stone, uBeach * 0.45, smoothstep(0.5 - edgeW, 0.5 + edgeW, md));
  g = mix(g, peb, res * 0.85);
  // driftwood: a few pale logs lying along the beach
  float lane = floor(gd / 2.2);
  float lr = hash12(vec2(lane, 9.0));
  if (lr > 0.72 && gd < 40.0) {
    float lx = gp.x - (hash12(vec2(lane, 3.0)) - 0.5) * 60.0;
    float len = 3.0 + 6.0 * hash12(vec2(lane, 5.0));
    float ly = abs(fract(gd / 2.2) - 0.5) * 2.2;
    float rad = 0.18 + 0.15 * hash12(vec2(lane, 7.0));
    if (abs(lx) < len && ly < rad) g = mix(g, vec3(0.78, 0.74, 0.66) * (0.55 + 0.5 * uDay) * mix(1.0, 0.7, smoothstep(0.0, rad, ly)), smoothstep(len, len - 0.3, abs(lx)));
  }
  float sunUp = smoothstep(-2.0, 6.0, uSun.y);
  g *= mix(0.55, 1.0, uDay) * mix(1.0, 1.15, sunUp * smoothstep(25.0, 3.0, uSun.y));
  // wet, darker stones in the last stretch before the water (the band's top edge, seen from here)
  float wet = 1.0 - smoothstep(0.0, max(0.5, DPP * 14.0), top_ - el);
  g = mix(g, g * vec3(0.62, 0.66, 0.7), wet * 0.8);
  return mix(c, g, 0.9);
}

// ───────────── orcas (artistic impression only) ─────────────
// returns rgba of whales/blows at this direction; mirror = draw the reflection
vec4 orcas(float az, float el, bool mirror) {
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 6; i++) {
    if (i >= uOrcaN) break;
    vec4 o = uOrca[i]; vec4 ob = uOrcaB[i];
    float d = o.y;
    float x = radians(mod(az - o.x + 540.0, 360.0) - 180.0) * d;
    float wy = waterEl(d);
    float y = radians(el - wy) * d;
    float mpp = radians(DPP) * d;
    float size = ob.y;
    if (mirror) { y = -y - mpp; }
    float dir = sin(radians(ob.x)) >= 0.0 ? 1.0 : -1.0;      // which way the head points on screen
    float foreshort = mix(0.35, 1.0, abs(sin(radians(ob.x))));
    float Lh = 2.7 * size * foreshort;
    float emerge = o.z;
    float sx = x * dir / Lh;                                   // -1 tail … +1 head
    // back: rises from the head, peaks just behind the fin, falls toward the tail stock
    float prof = pow(max(0.0, 1.0 - pow(abs(sx + 0.1), 2.0)), 0.6) * mix(0.7, 1.0, smoothstep(-1.0, 0.1, sx));
    float back = 0.85 * size * emerge * prof - 0.05;
    float body = step(0.0, y) * step(y, back) * step(abs(sx), 1.0);
    // dorsal fin: tall and straight on adult males, falcate (swept back) otherwise
    float finH = (ob.z > 0.5 ? 1.6 : 0.9) * size * smoothstep(0.05, 0.5, emerge);
    float fw = (ob.z > 0.5 ? 0.62 : 0.55) * size;
    float fy = (y - back * 0.85) / max(finH, 1e-3);
    float sweep = ob.z > 0.5 ? 0.06 : 0.45;
    float fx = (x * dir + 0.15 * Lh + fy * fy * sweep * fw * 1.6) / fw;
    float halfW = (1.0 - fy) * 0.5 + 0.06;
    float fin = step(0.0, fy) * step(fy, 1.0) * step(-halfW * 1.15, fx) * step(fx, halfW * 0.85);
    float whale = mirror ? body : max(body, fin);
    if (whale > 0.0) {
      vec3 ink = vec3(0.035, 0.04, 0.055);
      vec3 c = ink;
      // grey saddle patch just behind the fin
      float sxF = (x * dir + 0.15 * Lh) / Lh;
      float saddle = body * smoothstep(0.02, -0.05, sxF) * smoothstep(-0.55, -0.4, sxF) * step(back * 0.45, y);
      c = mix(c, vec3(0.62, 0.63, 0.66) * mix(0.6, 1.0, uDay), saddle * 0.95);
      // a glimpse of the white eye patch, just at the waterline near the head
      vec2 ep = vec2((sx - 0.6) / 0.17, (y - back * 0.3) / max(back * 0.2, 1e-3));
      float eye = body * step(dot(ep, ep), 1.0) * smoothstep(0.45, 0.8, emerge);
      c = mix(c, vec3(0.9, 0.9, 0.88) * mix(0.55, 1.0, uDay), eye * 0.85);
      // wet sheen along the top edge, catching the sky
      float sheen = smoothstep(back - mpp * 2.5, back, y) * body + smoothstep(fy - 0.02, fy, 0.0) * 0.0;
      c += mix(uHorizon, uCloudLit, 0.5) * 0.07 * step(back - mpp * 1.5, y) * body;   // one flat lit edge, no gloss
      acc = vec4(mirror ? mix(c, uWater, 0.45) : c, mirror ? 0.6 : 1.0);
    }
    if (!mirror) {
      // white water where the body breaks the surface
      float along = x * dir;
      // the body sits in the water: a dark band of shadow right at the waterline
      if (whale == 0.0 && acc.a == 0.0 && abs(along) < Lh * 0.95 && y < 0.0 && y > -0.12 * size * emerge) acc = vec4(uWater * 0.45, 0.7);
      // a lip of white water along the body and a short wake behind it, seen just above the surface
      float lip = smoothstep(Lh * 1.05, Lh * 0.75, abs(along + 0.05 * Lh)) * smoothstep(0.18 * size, 0.0, abs(y + 0.03)) * emerge * 0.8;
      float wake = smoothstep(-Lh * 3.0, -Lh, along) * smoothstep(-Lh * 0.6, -Lh * 1.1, along) * smoothstep(0.28 * size, 0.0, abs(y + 0.05)) * 0.8;
      float wash = max(lip, wake * emerge * 0.6) * smoothstep(0.3, 0.7, vnoise(vec2(x * 1.6, y * 5.0 + uTime * 1.5)));
      if (whale == 0.0 && acc.a == 0.0 && wash > 0.02) { acc = vec4(mix(uWater, vec3(0.94, 0.95, 0.93), 0.7) * mix(0.55, 1.0, uDay), clamp(wash * 0.65, 0.0, 0.7)); }
      // blow: a soft column that rises, leans with the breeze and fades
      if (o.w > 0.0) {
        float hb = 4.4 * size * (0.45 + 0.55 * (1.0 - o.w));
        float bx0 = x * dir - Lh * 0.55 - y * 0.12;
        float by = y / max(hb, 1e-3);
        float bw = 0.35 * size + by * 0.9 * size;
        // a flared plume: narrow at the blowhole, opening upward, rounded and ragged at the top
        // a plume: a narrow column that fans out and thins away at the top
        float halfW = (0.14 + 0.8 * by * by) * size;
        float side = abs(bx0) / max(halfW, 1e-3);
        float rr = side;
        float puff = smoothstep(1.0, 0.7, side) * step(0.0, by) * (1.0 - smoothstep(0.4, 1.0, by)) * o.w * 0.9;
        vec3 bc = mix(vec3(1.0, 1.0, 0.98), uCloudLit, 0.15) * mix(0.65, 1.05, uDay) * mix(0.9, 1.0, smoothstep(0.85, 0.4, rr));
        acc.rgb = acc.a > 0.0 ? mix(acc.rgb, bc, puff * (1.0 - acc.a)) : bc;
        acc.a = max(acc.a, puff);
      }
    }
  }
  return acc;
}

// ───────────── life: the Point Defiance–Tahlequah ferry (illustrative schedule) and gulls ─────────────
vec4 ferry(float az, float el, bool mirror) {
  if (uFerry.w < 0.5) return vec4(0.0);
  float d = uFerry.y;
  float x = radians(mod(az - uFerry.x + 540.0, 360.0) - 180.0) * d;
  float y = radians(el - waterEl(d)) * d;
  if (mirror) y = -y;
  float half_ = 41.0 * mix(0.28, 1.0, uFerry.z);   // an ~83 m double-ended ferry, foreshortened
  float u = x / half_;
  if (abs(u) > 1.05 || y < -0.5 || y > 19.0) return vec4(0.0);
  // hull with a little sheer, superstructure, wheelhouses at both ends, one stack amidships
  float hull = step(abs(u), 1.0 - 0.06 * smoothstep(0.0, 4.5, y)) * step(y, 4.5 + 0.6 * u * u);
  float deck = step(abs(u), 0.82) * step(4.5, y) * step(y, 9.5);
  float house = step(abs(u), 0.42) * step(9.5, y) * step(y, 12.5);
  float stack = step(abs(u + 0.02), 0.06) * step(12.5, y) * step(y, 16.5);
  float m = max(max(hull, deck), max(house, stack));
  if (m < 0.5) return vec4(0.0);
  float night = smoothstep(0.35, 0.95, 1.0 - uDay);
  vec3 white = mix(vec3(0.93, 0.92, 0.88), uHazeAway * 0.6, night * 0.7);
  vec3 green = vec3(0.12, 0.3, 0.22) * mix(1.0, 0.4, night);
  vec3 c = white;
  if (hull > 0.5 && y < 3.0) c = green;
  if (stack > 0.5) c = mix(vec3(0.92, 0.9, 0.85), vec3(0.08), step(15.5, y));
  // a row of windows on each deck, lit after dark
  float win = step(0.5, fract(u * half_ / 2.4)) * (step(6.0, y) * step(y, 7.6) + step(10.4, y) * step(y, 11.6) * step(abs(u), 0.4));
  c = mix(c, mix(vec3(0.25, 0.3, 0.35), vec3(1.0, 0.82, 0.5), night), win * (deck + house));
  // atmospheric perspective like the land
  float f = 1.0 - exp(-d * (0.55 + uHaze * 1.3) / 26000.0);
  c = mix(c, hazeCol(az, el), f);
  if (mirror) c = mix(c, uWater, 0.4);
  return vec4(c, mirror ? 0.6 : 1.0);
}

vec4 birds(float az, float el) {
  if (uBirds.w < 0.5) return vec4(0.0);
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    vec2 off = vec2(hash12(vec2(fi, 1.0)) - 0.5, hash12(vec2(fi, 2.0)) - 0.5) * vec2(5.0, 2.2);
    float baz = uBirds.x + off.x + sin(uTime * 0.3 + fi) * 0.25;
    float bel = uBirds.y + off.y + sin(uTime * 0.5 + fi * 2.0) * 0.15;
    float s = max(0.18, DPP * 6.0) * (0.8 + 0.4 * hash12(vec2(fi, 3.0)));   // wingspan in degrees, at least ~6 px
    vec2 p = vec2(mod(az - baz + 540.0, 360.0) - 180.0, el - bel) / s;
    if (abs(p.x) > 1.0 || abs(p.y) > 0.6) continue;
    float flap = sin(uTime * 7.0 + fi * 1.7) * 0.35;
    float wing = abs(p.x);
    float yline = (0.25 + flap) * wing - 0.45 * wing * wing;   // a soft "m"
    float w = smoothstep(0.09, 0.0, abs(p.y - yline)) * step(wing, 0.95);
    if (w > acc.a) acc = vec4(vec3(0.2, 0.22, 0.28) * mix(0.5, 1.0, uDay), w);
  }
  return acc;
}

// ───────────── water ─────────────
vec3 water(float az, float el, out float dist) {
  float a = tan(radians(-el));
  float disc = a * a - 2.0 * uEye / RE;
  float d = RE * (a - sqrt(max(disc, 0.0)));
  d = max(d, 0.3);
  dist = d;
  vec2 wp = vec2(radians(az) * d, d);
  vec2 W = vec2(sin(radians(az)), cos(radians(az))) * d;   // world east/north metres, for ripples
  float foot = d * d * radians(DPP) / uEye;
  float amp = exp(-foot / 1.6) * (1.0 - 0.85 * smoothstep(200.0, 900.0, d));
  float t = uTime;
  // breeze patches ("cat's paws") and glassy lanes, drifting slowly
  float rough = smoothstep(0.52, 0.74, fbm3(W / vec2(1400.0, 700.0) + vec2(t * 0.004, t * 0.002) + 3.7));
  // ripples laid across the line of sight, so reflections break into horizontal strokes
  vec2 R = vec2(radians(AZW(az)) * d, d);   // across / along the line of sight: bands stay level
  float n1 = vnoise(vec2(R.x / 7.0, R.y / 1.1 - t * 0.42));
  float n2 = vnoise(vec2(R.x / 2.6 + 7.0, R.y / 0.45 + t * 0.85));
  float nx = vnoise(vec2(R.x / 5.0 + 3.1, R.y / 1.0 - t * 0.33));
  vec2 slope = vec2((nx - 0.5) * 0.4, n1 * 0.4 + n2 * 0.6 - 0.5) * (0.07 + 0.06 * rough) * amp;
  slope *= mix(0.25, 1.0, smoothstep(3.0, 12.0, uHfov)) * mix(1.0, 0.35, uBino);   // binoculars: glassier, fewer stripes
  float azr = az + degrees(slope.x) * 1.4;
  float elr = -el + degrees(slope.y) * 2.0 + rough * 0.12;
  // painterly horizontal strokes
  // painterly horizontal strokes laid in perspective: long dabs in rows of log-distance
  float row = log(d) * 26.0;
  float stroke = vnoise(vec2(wp.x / (6.0 + d * 0.35), row * 0.45));
  stroke = smoothstep(0.25, 0.75, stroke);
  // fade the strokes where a pixel row spans more than a fraction of a stroke row (no scanlines)
  stroke = mix(stroke, 0.5, max(max(smoothstep(0.15, 0.45, 26.0 * foot / d), smoothstep(8.0, 3.0, uHfov) * 0.7), uBino));
  vec3 refl = sky(azr, max(elr, 0.05), true);
  // land mirrored in the water beyond this point
  // three taps spread vertically so a broken reflection reads as a soft edge, not 1-px dashes
  L l; float bot, top;
  SMOOTHNEAR = false;   // reflections don't need the extra taps
  float spread = 0.1 + rough * 0.25 + DPP * 3.0 + abs(degrees(slope.y)) * 3.5;
  int b = hitLand(azr, elr, d, l, bot, top);
  float er = elr;
  L l2; float bot2, top2;
  int bLo = hitLand(azr, elr - spread, d, l2, bot2, top2);
  if (b < 0 && bLo >= 0) { b = bLo; l = l2; bot = bot2; top = top2; er = elr - spread; }
  int bHi = hitLand(azr, elr + spread, d, l2, bot2, top2);
  if (b < 0 && bHi >= 0) { b = bHi; l = l2; bot = bot2; top = top2; er = elr + spread; }
  // fade only at a top edge with open sky behind (land behind it continues the reflection)
  float cover = b >= 0 ? (bHi >= 0 ? 1.0 : smoothstep(-spread, spread, top - elr)) * smoothstep(-spread * 2.0, 0.0, elr - bot) : 0.0;
  float landRefl = 0.0;
  if (b >= 0) {
    LSTRETCH = 7.0; EDGEK = 0.0;
    vec3 lc = landCol(b, l, azr, er, bot, top);
    LSTRETCH = 1.0; EDGEK = 1.0;
    landRefl = smoothstep(0.0, 1.0, cover) * (1.0 - rough * 0.3);
    SMOOTHNEAR = true;
    refl = mix(refl, lc * vec3(0.84, 0.88, 0.92), landRefl);
  }
  SMOOTHNEAR = true;
  // whales mirrored
  if (uOrcaN > 0) { vec4 ow = orcas(az, el, true); refl = mix(refl, ow.rgb, ow.a * 0.32); }
  { vec4 fw = ferry(az, el, true); refl = mix(refl, fw.rgb, fw.a * 0.7); }
  if (uDbg == 2) return vec3(b >= 0 ? 1.0 : 0.0, rough, landRefl);
  float cosT = max(0.0, sin(radians(-el)));
  float F = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
  F = mix(F, 1.0, 0.12);
  F = mix(F, 0.38, uBino);   // the plate: water keeps its own blue-grey tone
  vec3 body = uWater * (0.9 + 0.2 * n1) * mix(1.0, 0.75, landRefl * 0.3);
  vec3 c = mix(body, refl, clamp(F + 0.04 * (stroke - 0.5), 0.0, 1.0));
  // brush streaks: lighter where the surface tilts to the bright sky
  c *= 1.0 + (stroke - 0.5) * 0.05 * (1.0 - landRefl * 0.6);
  // glitter: physical sparkle near, a broad path far
  vec3 rd = dirOf(azr, elr);
  float lightAlt = uSun.y > -1.5 ? uSun.y : uMoon.y;
  float lightAz = uSun.y > -1.5 ? uSun.x : uMoon.x;
  vec3 Ld = uSun.y > -1.5 ? SUND : dirOf(uMoon.x, uMoon.y);
  float strength = uSun.y > -1.5 ? uSun.z * (1.0 - smoothstep(0.6, 1.0, uCover)) : uMoon.w * uMoon.z * 0.45 * (1.0 - uCover);
  vec3 lcol = uSun.y > -1.5 ? mix(vec3(1.0, 0.6, 0.32), vec3(1.0, 0.95, 0.85), smoothstep(0.0, 18.0, uSun.y)) : vec3(0.85, 0.9, 1.0);
  if (lightAlt > -1.0 && strength > 0.0) {
    float spec = pow(max(dot(rd, Ld), 0.0), 1600.0) * 6.0;
    float w = 1.2 + 9.0 * smoothstep(40.0, 3.0, lightAlt);
    float path = exp(-pow(angDist(az, lightAz) / (w * (0.5 + 0.5 * smoothstep(0.0, 25.0, -el + 2.0))), 2.0));
    path *= exp(-pow((-el - lightAlt) / max(lightAlt * 0.9 + 4.0, 3.0), 2.0) * 0.5);
    float sparkle = smoothstep(0.62, 0.95, vnoise(vec2(W.x / max(0.6, foot * 0.2), W.y / max(0.4, foot * 1.2)) + t * vec2(0.7, -1.1)));
    float g = (spec + path * (0.25 + 1.6 * sparkle * mix(0.35, 1.0, smoothstep(3.0, 10.0, uHfov)))) * strength;
    c += lcol * g * (0.6 + 0.4 * rough);
  }
  // poster water: the nearest water a deeper tone, with a few long, soft bands of light laid across it
  float nearK = 1.0 - smoothstep(30.0, 600.0, d);
  c *= mix(1.0, 0.8, nearK * (1.0 - uBino));
  float bandsL = smoothstep(0.62, 0.8, vnoise(vec2(log(d) * 7.0, 3.0))) * smoothstep(40.0, 200.0, d) * (1.0 - smoothstep(3000.0, 9000.0, d));
  c = mix(c, mix(c, hazeCol(az, 2.0) * 1.05, 0.5), bandsL * 0.45 * (1.0 - landRefl * 0.7) * (1.0 - uBino));
  // distance haze over the water
  float f = 1.0 - exp(-d * (0.6 + uHaze * 1.4) / 30000.0);
  c = mix(c, hazeCol(az, 0.0), clamp(f * 0.85, 0.0, 0.95));
  c = mix(c, mistCol(az), mistAt(az, 0.0, d) * 0.92);
  // report areas: soft painted washes on the water
  vec2 P = vec2(sin(radians(az)), cos(radians(az))) * d;
  for (int i = 0; i < 12; i++) {
    if (i >= uAreaN) break;
    vec4 A = uArea[i];
    vec2 C = vec2(sin(radians(A.x)), cos(radians(A.x))) * A.y;
    float r = length(P - C) / A.z;
    float wash = smoothstep(1.0, 0.55, r) * 0.18 + smoothstep(0.93, 1.0, r) * smoothstep(1.07, 1.0, r) * 0.55;
    c = mix(c, uAreaCol[i].rgb, wash * A.w);
  }
  return c;
}

void main() {
  vec2 px = gl_FragCoord.xy;
  DPP = uHfov / uRes.x;
  SUND = dirOf(uSun.x, uSun.y);
  // a slow hand-drawn wobble
  vec2 wob = vec2(vnoise(px * 0.012 + 3.0), vnoise(px * 0.012 + 11.0)) - 0.5;
  float az = uYaw + (px.x - uRes.x * 0.5) * DPP + wob.x * DPP * 1.2;
  float el = uPitch + (px.y - uRes.y * 0.5) * DPP + wob.y * DPP * 1.2;

  L l; float bot, top;
  int b = hitLand(az, el, 0.0, l, bot, top);
  float horizon = -degrees(sqrt(2.0 * uEye / RE));
  vec3 c;
  float dist = 1e9;
  if (b >= 0) {
    // ink the ridge edge only where something much further away (or sky) lies behind it
    if (top - el < DPP * 3.0) {
      L l2; float b2b, b2t;
      int b2 = hitLand(az, top + DPP * 2.0, 0.0, l2, b2b, b2t);
      EDGEK = b2 < 0 ? 1.0 : smoothstep(1.4, 3.0, l2.dmin / max(l.dtop, 1.0));
    }
    if (b <= 1 && l.dtop < 400.0) {
      // the land right beside you is painted as a flat, simple silhouette (as a poster would):
      // one colour from the light and the forest, a gentle vertical gradation, no texture
      float fk = smoothstep(0.1, 0.6, l.forest);
      // one consistent dark silhouette for every near shore, whatever grows on it
      vec3 sil = mix(uForest * 0.5, uHazeAway * 0.3, 0.22 + 0.25 * (1.0 - uDay));
      float v = clamp((el - bot) / max(top - bot, 1e-3), 0.0, 1.0);
      // a little warm rim where a low sun grazes the top edge
      float rim = (1.0 - smoothstep(0.0, DPP * 3.0, top - el)) * smoothstep(-2.0, 6.0, uSun.y) * smoothstep(25.0, 3.0, uSun.y);
      sil = mix(sil, sil * 1.5 + uSunGlow * 0.2, rim * 0.6 * max(0.0, cos(radians(az - uSun.x))));
      // the beach underfoot: a plain warm wash darkening toward the water, below the eye line
      vec3 beach = sil * 0.86;   // the ground underfoot: the same silhouette, a shade deeper
      float edgeA = -2.0 - 2.5 * vnoise(vec2(AZW(az) * 0.35, 4.0));
      float under = smoothstep(edgeA + 1.5, edgeA - 3.0, el);
      c = mix(sil, beach, under);
    } else {
      c = landCol(b, l, az, el, bot, top);
    }
    EDGEK = 1.0;
    // anti-alias the ridge crest: blend with whatever lies just above it (farther land or sky)
    float cov = clamp((top - el) / DPP + 0.5, 0.0, 1.0);
    if (cov < 1.0) {
      L l3; float b3b, b3t;
      float above = top + DPP * 0.75;
      int b3 = hitLand(az, above, 0.0, l3, b3b, b3t);
      vec3 behind = b3 >= 0 ? landCol(b3, l3, az, above, b3b, b3t) : sky(az, above, false);
      c = mix(behind, c, cov);
    }
  } else if (el < horizon) {
    // two samples a third of a pixel apart vertically: ripples resolve instead of aliasing into dashes
    float dist2;
    c = 0.5 * (water(az, el + DPP * 0.33, dist) + water(az, el - DPP * 0.33, dist2));
  } else {
    c = sky(az, el, false);
  }
  if (b < 0 || l.dmin > uFerry.y) {
    vec4 fw = ferry(az, el, false);
    c = mix(c, fw.rgb, fw.a);
  }
  if (b < 0 && el > horizon) {
    vec4 bw = birds(az, el);
    c = mix(c, bw.rgb, bw.a * 0.9);
  }
  if (uOrcaN > 0 && (b < 0 || l.dmin > 300.0)) {
    vec4 ow = orcas(az, el, false);
    c = mix(c, ow.rgb, ow.a);
  }

  // screen-print unity: lay every value (water, hills, sky alike) into a few flat steps, keeping hue,
  // with soft but deliberate edges, so the whole plate reads as one painted hand
  {
    float L = dot(c, vec3(0.299, 0.587, 0.114));
    float steps = 9.0;
    float q = L * steps;
    float fq = fract(q);
    float Lq = (floor(q) + smoothstep(0.3, 0.7, fq)) / steps;
    // land only (water and mist stay smooth: stepped water reads as seams)
    float where = b >= 0 ? (1.0 - mistAt(az, 0.0, 3000.0)) : 0.0;
    c = mix(c, c * (Lq / max(L, 1e-4)), uPoster * where);
  }
  // paper: grain, fibres, the faintest warm ground
  float grain = hash12(px + fract(uTime * 0.0) * 100.0);
  float fibre = vnoise(px * vec2(0.9, 0.22));
  c *= 0.988 + grain * 0.012 + fibre * 0.012;
  c = mix(c, c * vec3(1.02, 1.0, 0.96), 0.5);
  vec2 uv = px / uRes;
  c *= mix(1.0, 0.86, smoothstep(0.55, 1.15, length((uv - 0.5) * vec2(1.0, 0.8)) * 1.45));
  fragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`,c=e=>[1,3,5].map(t=>parseInt(e.slice(t,t+2),16)/255),l=[[-18,{zenith:`#0e152c`,horizon:`#2b3963`,hazeSun:`#2a3760`,hazeAway:`#273358`,sunGlow:`#000000`,forest:`#06090f`,open:`#0a0d18`,water:`#16213d`,cloudLit:`#232c4d`,cloudDark:`#0e1326`,beach:`#0b0e17`}],[-9,{zenith:`#18213f`,horizon:`#3c456d`,hazeSun:`#4d4a6e`,hazeAway:`#303a62`,sunGlow:`#1a1426`,forest:`#0f1422`,open:`#151a2a`,water:`#10182c`,cloudLit:`#4a5279`,cloudDark:`#252b4a`,beach:`#1a1c27`}],[-3.5,{zenith:`#2c3963`,horizon:`#c08480`,hazeSun:`#c47c72`,hazeAway:`#5a6186`,sunGlow:`#6b3b3b`,forest:`#1a1e2c`,open:`#2a2735`,water:`#1d2841`,cloudLit:`#d38c84`,cloudDark:`#474766`,beach:`#2c2b33`}],[.5,{zenith:`#465b8c`,horizon:`#f0a272`,hazeSun:`#f39662`,hazeAway:`#8c8cab`,sunGlow:`#b35c34`,forest:`#232836`,open:`#4b3e45`,water:`#283850`,cloudLit:`#ff9f6c`,cloudDark:`#6c6182`,beach:`#4a4144`}],[5,{zenith:`#5274a2`,horizon:`#efcb98`,hazeSun:`#f6c58a`,hazeAway:`#a6afc2`,sunGlow:`#9c6a3a`,forest:`#25362f`,open:`#5d6447`,water:`#284456`,cloudLit:`#ffdcaa`,cloudDark:`#8b88a0`,beach:`#7a6c5e`}],[9,{zenith:`#4c72a3`,horizon:`#ebd2a4`,hazeSun:`#f6c88a`,hazeAway:`#aab3c6`,sunGlow:`#8a6238`,forest:`#283b31`,open:`#66694a`,water:`#2a4859`,cloudLit:`#ffe0b0`,cloudDark:`#8e8ea6`,beach:`#8a7a68`}],[16,{zenith:`#4776a6`,horizon:`#dcd9cb`,hazeSun:`#eedfbf`,hazeAway:`#b5c1cd`,sunGlow:`#6f5a3a`,forest:`#2a4136`,open:`#6c7552`,water:`#29505f`,cloudLit:`#fcf3df`,cloudDark:`#9ba4b5`,beach:`#948a7c`}],[35,{zenith:`#3d6d9d`,horizon:`#cad6dc`,hazeSun:`#e3e2d6`,hazeAway:`#b7c6d1`,sunGlow:`#4a463a`,forest:`#2d4a3b`,open:`#707a58`,water:`#2b5565`,cloudLit:`#f7f4ec`,cloudDark:`#a8b2be`,beach:`#a39a8c`}]],u=(e,t,n)=>{let r=Math.min(1,Math.max(0,(n-e)/(t-e)));return r*r*(3-2*r)};function d(e,t,n){let r=Math.max(l[0][0],Math.min(l[l.length-1][0],e)),i=0;for(;i<l.length-2&&r>l[i+1][0];)i++;let[a,o]=l[i],[s,d]=l[i+1],f=u(a,s,r),p={};for(let e of Object.keys(o)){let t=c(o[e]),n=c(d[e]);p[e]=t.map((e,t)=>e+(n[t]-e)*f)}let m=u(.5,1,t)*.85+n*.12,h=(e,t=1)=>{let n=(.3*e[0]+.59*e[1]+.11*e[2])*t;return[n*.97,n*1,n*1.04]},g=(e,t,n)=>e.map((e,r)=>e+(t[r]-e)*n);return p.zenith=g(p.zenith,h(p.horizon,.92),m),p.horizon=g(p.horizon,h(p.horizon,1.02),m*.8),p.hazeSun=g(p.hazeSun,h(p.hazeSun),m*.85),p.hazeAway=g(p.hazeAway,h(p.hazeAway,1.04),m*.7),p.sunGlow=p.sunGlow.map(e=>e*(1-m)),p.cloudLit=g(p.cloudLit,h(p.cloudLit,.88),m*.8),p.cloudDark=g(p.cloudDark,h(p.cloudDark,.95),m*.6),p.water=g(p.water,h(p.water,1.1),m*.5),p.forest=g(p.forest,h(p.forest,1.05),m*.35),p.open=g(p.open,h(p.open),m*.4),p}var f=`America/Los_Angeles`,p={"2026-10-20":{am:{cover:.85,mist:.75},pm:{cover:.3,mist:.05},haze:.35,am_label:`Marine layer`,pm_label:`Clearing`},"2026-10-21":{am:{cover:.95,mist:.35},pm:{cover:.92,mist:.3},haze:.8,am_label:`Overcast, drizzle`,pm_label:`Overcast`},"2026-10-22":{am:{cover:.08,mist:.3},pm:{cover:.12,mist:0},haze:.15,am_label:`Clear, mist on the water`,pm_label:`Clear`},"2026-10-23":{am:{cover:.5,mist:.15},pm:{cover:.6,mist:.05},haze:.45,am_label:`High cloud`,pm_label:`High cloud`},"2026-10-24":{am:{cover:.7,mist:.85},pm:{cover:.32,mist:.04},haze:.3,am_label:`Fog`,pm_label:`Broken cloud`}},m={am:{cover:.5,mist:.3},pm:{cover:.4,mist:.05},haze:.4,am_label:`Patchy cloud`,pm_label:`Patchy cloud`},h=new Intl.DateTimeFormat(`en-CA`,{timeZone:f,year:`numeric`,month:`2-digit`,day:`2-digit`,hour:`2-digit`,minute:`2-digit`,hourCycle:`h23`});function g(e){let t=Object.fromEntries(h.formatToParts(e).map(e=>[e.type,e.value]));return{day:`${t.year}-${t.month}-${t.day}`,hour:+t.hour+t.minute/60}}var _=(e,t,n)=>{let r=Math.min(1,Math.max(0,(n-e)/(t-e)));return r*r*(3-2*r)},v=(e,t,n)=>e+(t-e)*n;function y(e,t){let n=_(9,14,t),r=_(19,24,t)*e.am.mist*.5;return{cover:v(e.am.cover,e.pm.cover,n),mist:Math.min(1,v(e.am.mist,e.pm.mist,_(8.5,12.5,t))+r),haze:e.haze,label:n<.5?e.am_label:e.pm_label}}function b(e){let{day:t,hour:n}=g(e),r=y(p[t]??m,n);if(n>22){let t=y(p[g(e+108e5).day]??m,0),i=_(22,24,n);return{cover:v(r.cover,t.cover,i),mist:v(r.mist,t.mist,i),haze:v(r.haze,t.haze,i),label:r.label}}return r}var x=Math.PI/180,S=class{whales=[];dist=0;bearing=0;travel=0;t=0;drift=0;visible=!1;get distance(){return this.dist}show(e,t,n,r,i=!1){this.dist=e,this.bearing=t,this.travel=n,this.visible=!0,this.t=0,this.drift=0;let a=Math.max(1,Math.min(5,r));5+a*2.5;let o=(e,t)=>{let n=Math.sin(e*127.1+t*311.7)*43758.5453;return n-Math.floor(n)};this.whales=Array.from({length:a},(e,t)=>({east:[0,-7.5,8.5,-15,17][t]+(o(t,1)-.5)*2,north:(o(t,2)-.5)*14,size:[1.15,.86,.7,.92,.75][t],tall:t===0&&a>1,offset:[0,1.9,.4,5.6,6.2][t]+o(t,3)*.1})),i&&this.settle()}hide(){this.visible=!1}settle(){this.t=1}update(e){this.visible&&(this.t+=e,this.drift=Math.sin(this.t/22)*9)}layout(){return this.visible?this.whales.map(e=>{let t=((this.t+e.offset)%9+9)%9,n=t<1.3?Math.sin(t/1.3*Math.PI*.5):t<4.2?Math.cos((t-1.3)/2.9*Math.PI*.5):0,r=t<2.6?1-t/2.6:0;return{across:e.east+Math.sin(this.t/22)*4,depth:e.north,size:e.size,tall:e.tall,emerge:n,blow:r,travel:this.travel,bearing:this.bearing}}):[]}uniforms(e){let t=new Float32Array(24),n=new Float32Array(24);if(!this.visible)return{a:t,b:n,n:0};let r=this.travel*x,i=this.bearing*x,a=Math.sin(i)*this.dist+Math.sin(r)*this.drift,o=Math.cos(i)*this.dist+Math.cos(r)*this.drift;return this.whales.forEach((e,r)=>{let s=a+e.east*Math.cos(i)+e.north*Math.sin(i),c=o-e.east*Math.sin(i)+e.north*Math.cos(i),l=Math.hypot(s,c),u=(Math.atan2(s,c)/x+360)%360,d=((this.t+e.offset)%9+9)%9,f=d<1.3?Math.sin(d/1.3*Math.PI*.5):d<4.2?Math.cos((d-1.3)/2.9*Math.PI*.5):0,p=d<2.6?1-d/2.6:0;t.set([u,l,f<.3?0:f,p],r*4),n.set([this.travel-u,e.size,+!!e.tall,0],r*4)}),{a:t,b:n,n:this.whales.length}}},C={lat:47.3058,lon:-122.5143},w={lat:47.3318,lon:-122.5072},T=-7,E=50,D=15;function O(e){let t=new Date(e+T*36e5),n=t.getUTCHours()*60+t.getUTCMinutes()+t.getUTCSeconds()/60;if(n<300||n>1380)return null;let r=(n-300)%E,i=C,a=w,o=-1;if(r<D?o=r/D:r>=25&&r<40&&(i=w,a=C,o=(r-25)/D),o<0)return null;let s=o*o*(3-2*o),c=i.lat+(a.lat-i.lat)*s;return{lat:c,lon:i.lon+(a.lon-i.lon)*s,heading:(Math.atan2((a.lon-i.lon)*Math.cos(c*Math.PI/180),a.lat-i.lat)*180/Math.PI+360)%360}}var k=(e,t,n)=>{let r=Math.min(1,Math.max(0,(n-e)/(t-e)));return r*r*(3-2*r)},A=class{host;opts;canvas=document.createElement(`canvas`);gl;prog;u={};tex=null;ntex=null;vantage;eye=2.7;bands=[];yaw=0;pitch=1.3;hfov=52;target={yaw:0,pitch:1.3,hfov:52};running=!1;raf=0;last=0;clock=40;width=1;height=1;sunAlt=0;sunAz=0;daylight=1;weather=b(0);weatherSource=null;pod=new S;bino=0;svgOrcas=!0;poster=.85;binoTarget=0;areas=[];onFrame;disposed=!1;uniformsDirty=!0;moon={az:0,alt:-10,ill:0,vis:0};constructor(e,t={}){this.host=e,this.opts=t}async init(e,t){let n=e.vantages[t];if(!n)throw Error(`unknown vantage ${t}`);this.vantage=n,this.bands=e.panorama.bands,this.eye=n.ground+e.panorama.eye;let r=this.opts.onProgress??(()=>{});r(.1,`Tracing the ridgelines`);let i=this.canvas.getContext(`webgl2`,{antialias:!1,alpha:!1,preserveDrawingBuffer:!1,powerPreference:`high-performance`});if(!i)throw Error(`WebGL2 unavailable`);this.gl=i,this.canvas.className=`shore__canvas`,this.canvas.setAttribute(`aria-hidden`,`true`),this.host.appendChild(this.canvas);let a=(e,t)=>{let n=i.createShader(e);if(i.shaderSource(n,t),i.compileShader(n),!i.getShaderParameter(n,i.COMPILE_STATUS))throw Error(i.getShaderInfoLog(n)??`shader`);return n},c=i.createProgram();if(i.attachShader(c,a(i.VERTEX_SHADER,o)),i.attachShader(c,a(i.FRAGMENT_SHADER,s)),i.bindAttribLocation(c,0,`aPos`),i.linkProgram(c),!i.getProgramParameter(c,i.LINK_STATUS))throw Error(i.getProgramInfoLog(c)??`link`);this.prog=c,i.useProgram(c);let l=i.createBuffer();i.bindBuffer(i.ARRAY_BUFFER,l),i.bufferData(i.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),i.STATIC_DRAW),i.enableVertexAttribArray(0),i.vertexAttribPointer(0,2,i.FLOAT,!1,0,0);for(let e of`uProfile.uNormals.uRes.uCloudSeed.uRefAz.uBino.uBinoD.uPoster.uExag.uDbg.uYaw.uPitch.uHfov.uTime.uEye.uBands.uSun.uMoon.uDay.uCover.uMist.uHaze.uZenith.uHorizon.uHazeSun.uHazeAway.uSunGlow.uForest.uOpen.uWater.uCloudLit.uCloudDark.uBeach.uArea.uAreaCol.uAreaN.uOrca.uOrcaB.uOrcaN.uFerry.uBirds`.split(`.`))this.u[e]=i.getUniformLocation(c,e);r(.4,`Walking down to ${n.name}`);let u=await fetch(`/Orkin/shoreline/${n.id}/panorama.bin`);if(!u.ok)throw Error(`panorama ${u.status}`);let d=await u.arrayBuffer(),f=e.panorama.samples,p=this.bands.length-1,m=new Uint16Array(d,0,p*f*4),h=new Uint8Array(d,p*f*8,p*f*4);this.tex=i.createTexture(),i.activeTexture(i.TEXTURE0),i.bindTexture(i.TEXTURE_2D,this.tex),i.pixelStorei(i.UNPACK_ALIGNMENT,1),i.texImage2D(i.TEXTURE_2D,0,i.RGBA16UI,3600,f/3600*p,0,i.RGBA_INTEGER,i.UNSIGNED_SHORT,m),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MIN_FILTER,i.NEAREST),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MAG_FILTER,i.NEAREST),i.uniform1i(this.u.uProfile,0),this.ntex=i.createTexture(),i.activeTexture(i.TEXTURE1),i.bindTexture(i.TEXTURE_2D,this.ntex),i.texImage2D(i.TEXTURE_2D,0,i.RGBA8,3600,f/3600*p,0,i.RGBA,i.UNSIGNED_BYTE,h),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MIN_FILTER,i.NEAREST),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MAG_FILTER,i.NEAREST),i.uniform1i(this.u.uNormals,1),i.uniform1fv(this.u.uBands,new Float32Array(this.bands)),i.uniform1f(this.u.uEye,this.eye),i.uniform1f(this.u.uRefAz,n.heading+180),i.uniform1f(this.u.uExag,1.6),this.profile=m,this.computeSeaArc(m,f),this.yaw=this.target.yaw=n.heading,this.hfov=this.target.hfov=this.defaultFov(),r(1,`Ready`),this.resize()}arc=null;computeSeaArc(e,t){let n=t/360,r=r=>{let i=Math.round((r%360+360)%360*n)%t;for(let n=0;n<4;n++){let r=(n*t+i)*4;if(e[r]&&e[r]/65535*60-45>1)return!0}return!1},i=this.vantage.heading,a=0,o=0;for(;a>-180&&!r(i+a-1);)a--;for(;o<180&&!r(i+o+1);)o++;this.arc=a<=-180&&o>=180?null:{min:i+a,max:i+o}}clampYaw(e,t=this.target.hfov){if(!this.arc)return e;let n=e,r=(this.arc.min+this.arc.max)/2;for(;n-r>180;)n-=360;for(;n-r<-180;)n+=360;let i=(this.arc.max-this.arc.min)/2,a=Math.min(t*.5,i);return e+(Math.max(this.arc.min+a,Math.min(this.arc.max-a,n))-n)}profile=null;landTop(e){let t=this.profile;if(!t)return-90;let n=14400,r=this.bands.length-1,i=Math.round((e%360+360)%360*(n/360))%n,a=-90;for(let e=0;e<r;e++){let r=(e*n+i)*4;if(!t[r])continue;let o=t[r]/65535*60-45,s=Math.exp(t[r+2]/65534*Math.log(4e5)),c=Math.atan2(-this.eye-s*s/14646e3,s)*180/Math.PI,l=1+.6*Math.min(1,Math.max(0,(s-1500)/4500));a=Math.max(a,c+(o-c)*l+(s<22e3?52/s*(180/Math.PI)*.6:0))}return a}defaultFov(){return(this.host.clientWidth||1200)/(this.host.clientHeight||800)<.9?30:52}get heading(){return(this.yaw%360+360)%360}setAreas(e){let t=new Map(this.areas.map(e=>[e.id,e.emphasis]));this.areas=e.slice(0,12).map(e=>({...e,emphasis:t.get(e.id)??.6})),this.uniformsDirty=!0,this.running||this.render()}setAreaState(e,t,n){let r=this.areas.find(t=>t.id===e);r&&(r.emphasis=(t?1:.55)*n),this.uniformsDirty=!0}timeMs=0;clockOffsetMs(){return this.running?(this.clock-40)*1e3:0}setTime(r){this.timeMs=r;let i=this.vantage,a=t(r,i.lat,i.lon),o=e(r,i.lat,i.lon);this.sunAlt=a.altitude,this.sunAz=a.azimuth,this.daylight=k(-9,3,a.altitude),this.weather=this.weatherSource?.(r)??b(r);let s=n(r).fraction;this.moon={az:o.azimuth,alt:o.altitude,ill:s,vis:k(-1,2,o.altitude)*k(-2,-8,a.altitude)*.9+k(-1,2,o.altitude)*.1},this.uniformsDirty=!0,this.running||this.render()}look(e,t,n,r=!1){let i=e;for(;i-this.yaw>180;)i-=360;for(;i-this.yaw<-180;)i+=360;t&&(this.target.hfov=t),this.target.yaw=this.clampYaw(i),n!==void 0&&(this.target.pitch=n),(r||this.opts.reducedMotion||!this.running)&&(this.yaw=this.target.yaw,this.hfov=this.target.hfov,this.pitch=this.target.pitch,this.running||this.render())}nudge(e,t){this.target.yaw=this.clampYaw(this.target.yaw+e),this.target.pitch=Math.max(-10,Math.min(14,this.target.pitch+t)),this.running||(this.yaw=this.target.yaw,this.pitch=this.target.pitch,this.render())}zoomBy(e){this.target.hfov=Math.max(1.2,Math.min(100,this.target.hfov*e)),this.target.yaw=this.clampYaw(this.target.yaw),this.running||(this.hfov=this.target.hfov,this.render())}project(e,t,n=0){let o=this.vantage,s=Math.max(1,r(o.lat,o.lon,e,t)),c=a(o.lat,o.lon,e,t),l=Math.atan2(n-this.eye-i(s),s)*180/Math.PI,u=this.hfov/this.width,d=(c-this.yaw+540)%360-180,f=this.width/2+d/u,p=this.height/2-(l-this.pitch)/u,m=this.host.clientWidth/this.width;return{x:f*m,y:p*m,visible:Math.abs(d)<this.hfov/2+5,distance:s,bearing:c}}podScreen(){let e=this.pod.layout();if(!e.length)return null;let t=this.pod.distance,n=e[0].bearing,r=this.hfov/this.width,i=this.host.clientWidth/this.width,a=Math.atan2(-this.eye-t*t/14646e3,t)*180/Math.PI,o=(n-this.yaw+540)%360-180;return{x:(this.width/2+o/r)*i,y:(this.height/2-(a-this.pitch)/r)*i,pxPerM:180/Math.PI/t/r*i,whales:e,viewYaw:this.heading}}showPod(e,t,n,i){let o=this.vantage;this.pod.show(r(o.lat,o.lon,e,t),a(o.lat,o.lon,e,t),n,i,this.opts.reducedMotion),this.binoTarget=1,this.running||(this.bino=1),this.uniformsDirty=!0,this.running||this.render()}hidePod(){this.pod.hide(),this.binoTarget=0,this.running||(this.bino=0),this.running||this.render()}upload(){let e=this.gl,t=this.u,n=this.weather,i=d(this.sunAlt,n.cover,n.haze),o=k(-1.5,1.5,this.sunAlt)*k(this.landTop(this.sunAz)-.1,this.landTop(this.sunAz)+.4,this.sunAlt);e.uniform3f(t.uSun,this.sunAz,this.sunAlt,o),e.uniform4f(t.uMoon,this.moon.az,this.moon.alt,this.moon.ill,this.moon.alt>-1?this.moon.vis:0),e.uniform1f(t.uDay,this.daylight);let s=Math.floor((this.timeMs-252e5)/864e5),c=[...this.vantage.id].reduce((e,t)=>e+t.charCodeAt(0),0);e.uniform2f(t.uCloudSeed,(s*7.31+c*.37)%50,(s*3.17+c*.91)%50),e.uniform1f(t.uCover,n.cover),e.uniform1f(t.uMist,n.mist),e.uniform1f(t.uHaze,n.haze);for(let[n,r]of[[`zenith`,`uZenith`],[`horizon`,`uHorizon`],[`hazeSun`,`uHazeSun`],[`hazeAway`,`uHazeAway`],[`sunGlow`,`uSunGlow`],[`forest`,`uForest`],[`open`,`uOpen`],[`water`,`uWater`],[`cloudLit`,`uCloudLit`],[`cloudDark`,`uCloudDark`],[`beach`,`uBeach`]])e.uniform3fv(t[r],i[n]);let l=this.vantage,u=new Float32Array(48),f=new Float32Array(48);this.areas.forEach((e,t)=>{u.set([a(l.lat,l.lon,e.lat,e.lon),r(l.lat,l.lon,e.lat,e.lon),e.radius,e.emphasis],t*4),f.set([...e.color,1],t*4)}),e.uniform4fv(t.uArea,u),e.uniform4fv(t.uAreaCol,f),e.uniform1i(t.uAreaN,this.areas.length),this.uniformsDirty=!1}render(){if(this.disposed||!this.gl)return;let e=this.gl,t=this.u;this.uniformsDirty&&this.upload(),e.viewport(0,0,this.width,this.height),e.uniform2f(t.uRes,this.width,this.height),e.uniform1f(t.uYaw,this.yaw),e.uniform1f(t.uPitch,this.pitch),e.uniform1f(t.uHfov,this.hfov),e.uniform1f(t.uBino,this.bino),e.uniform1f(t.uPoster,this.poster),e.uniform1f(t.uBinoD,this.pod.distance||1e3),e.uniform1i(t.uDbg,this.dbg??0),e.uniform1f(t.uTime,this.clock%2e3);let n=this.svgOrcas?{a:new Float32Array(24),b:new Float32Array(24),n:0}:this.pod.uniforms(this.vantage.lat);e.uniform4fv(t.uOrca,n.a),e.uniform4fv(t.uOrcaB,n.b),e.uniform1i(t.uOrcaN,n.n);let i=O(this.timeMs+this.clockOffsetMs());if(i){let n=this.vantage,o=a(n.lat,n.lon,i.lat,i.lon),s=r(n.lat,n.lon,i.lat,i.lon);e.uniform4f(t.uFerry,o,s,Math.abs(Math.sin((i.heading-o)*Math.PI/180)),+(s<25e3))}else e.uniform4f(t.uFerry,0,1e6,1,0);let o=Math.floor(this.timeMs/18e5),s=e=>{let t=Math.sin(o*12.9898+e*78.233)*43758.5453;return t-Math.floor(t)},c=this.daylight>.3&&this.weather.mist<.6&&s(1)>.45;e.uniform4f(t.uBirds,this.vantage.heading+(s(2)-.5)*70+Math.sin(this.clock*.02)*6,4.5+s(3)*4+Math.sin(this.clock*.013)*.6,0,c&&!this.opts.reducedMotion?1:0),e.drawArrays(e.TRIANGLES,0,3)}frame=e=>{if(this.disposed||!this.running)return;let t=Math.min(.1,(e-(this.last||e))/1e3);this.last=e,this.clock+=t;let n=1-Math.exp(-t*4);this.yaw+=(this.target.yaw-this.yaw)*n,this.pitch+=(this.target.pitch-this.pitch)*n,this.hfov*=(this.target.hfov/this.hfov)**+n,this.pod.update(t),this.bino+=(this.binoTarget-this.bino)*(1-Math.exp(-t*3)),this.render(),this.onFrame?.(),this.raf=requestAnimationFrame(this.frame)};setRunning(e){e!==this.running&&(this.running=e,cancelAnimationFrame(this.raf),e&&(this.last=0,this.raf=requestAnimationFrame(this.frame)))}async renderStill(){this.pod.settle(),this.render(),this.onFrame?.()}resize(){let e=this.host.clientWidth||1,t=this.host.clientHeight||1,n=this.opts.lowPower?1:1.5,r=Math.min(window.devicePixelRatio||1,n,Math.sqrt(24e5/(e*t)));this.width=Math.max(1,Math.round(e*r)),this.height=Math.max(1,Math.round(t*r)),this.canvas.width=this.width,this.canvas.height=this.height,this.canvas.style.width=`${e}px`,this.canvas.style.height=`${t}px`,this.running||this.render()}get aspect(){return this.width/this.height}dispose(){this.disposed=!0,this.setRunning(!1),this.gl&&(this.gl.deleteTexture(this.tex),this.gl.deleteTexture(this.ntex),this.gl.deleteProgram(this.prog),this.gl.getExtension(`WEBGL_lose_context`)?.loseContext()),this.canvas.remove()}};export{A as Panorama};