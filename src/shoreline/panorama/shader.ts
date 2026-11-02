/**
 * The shoreline as a layered illustration. Every pixel is painted analytically
 * from the baked ridgeline profiles (real terrain, real distances), the real
 * sun and moon, and the illustrative weather: sky and clouds, land layers with
 * atmospheric perspective and conifer treelines, water that mirrors the land
 * and sky through ripples, glitter paths, shore wash, report areas and (only
 * in the labelled artistic impression) surfacing orcas.
 */
export const VERT = /* glsl */ `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

export const FRAG = /* glsl */ `#version 300 es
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
  float layered = 0.05 + 0.45 * pow(lk, 5.0);   // only the far mountains rise a little behind the near band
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
  float thr = mix(0.74, 0.38, uCover);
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
    float st = vnoise(vec2(AZW(az) / max(degrees(6.0 / d), DPP * 1.5), el / max(degrees(9.0 / d), DPP * 1.5)));
    dab = 0.5 + (st - 0.5) * 0.5 * (1.0 - smoothstep(800.0, 9000.0, d)) * fk;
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
  float snowLine = 1600.0 + 250.0 * vnoise(vec2(AZW(az) * 1.2, 1.0));
  float snow = smoothstep(snowLine, snowLine + 120.0, hm) * step(20000.0, d) * smoothstep(0.0, 1.5, (top - el) / DPP);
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
    flatC = mix(flatC, hazeCol(az, 0.5) * 1.02, (1.0 - smoothstep(0.0, 0.45, v)) * 0.55);   // mist pooled at its foot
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
  float cover = b >= 0 ? (bHi >= 0 ? 1.0 : smoothstep(-spread, spread, top - elr)) * smoothstep(-spread, spread, elr - bot) : 0.0;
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
      vec3 sil = mix(uOpen * 0.8, uForest * 0.82, fk);
      sil = mix(sil * 0.62, uHazeAway * 0.3, 0.2 + 0.25 * (1.0 - uDay));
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
    c = water(az, el, dist);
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

  // ── a designed foreground: the beach you stand on, as a poster would frame it ──
  // a dark strip of shingle along the bottom with a bleached driftwood log and tufts of dune grass,
  // anchored to bearings around the view so it turns with you
  if (uBino < 0.5) {
    float ax = AZW(az);                                   // 180 = the vantage's main heading
    float fgTop = -10.0 + 1.3 * vnoise(vec2(ax * 0.07, 1.0)) + 0.45 * vnoise(vec2(ax * 0.35, 2.0));
    vec3 fgCol = mix(mix(uForest * 0.45, uBeach * 0.45, 0.5), uHazeAway * 0.22, 0.25 + 0.3 * (1.0 - uDay));
    float edgeAA = DPP * 1.2;
    float fg = smoothstep(fgTop + edgeAA, fgTop - edgeAA, el);
    // driftwood: a big weathered log half-bedded in the shingle, its root plate splayed at one end
    float lx0 = 160.0, lx1 = 190.0;
    float lt = clamp((ax - lx0) / (lx1 - lx0), 0.0, 1.0);
    float logC = fgTop + 0.15 + 0.6 * lt + 0.12 * sin(lt * 9.0);
    float logR = 0.95 * (1.0 - 0.35 * lt) * (0.92 + 0.08 * vnoise(vec2(ax * 2.0, 4.0)));
    float endTaper = smoothstep(lx1, lx1 - 1.2, ax);
    float inLog = step(lx0, ax) * smoothstep(logR * endTaper + edgeAA, logR * endTaper - edgeAA, abs(el - logC));
    // root plate: a ragged disc with a few root stubs
    vec2 rp = vec2(ax - (lx0 - 0.2), el - (fgTop + 0.4));
    float ang = atan(rp.y, rp.x);
    float rr = 1.5 * (0.8 + 0.2 * vnoise(vec2(ang * 2.5, 9.0)) + 0.5 * pow(max(0.0, sin(ang * 4.0 + 1.3)), 8.0));
    float root = smoothstep(rr + edgeAA, rr - edgeAA, length(rp * vec2(1.2, 1.0)));
    // rounded ends instead of a root plate: a clean, legible shape
    float capL = smoothstep(logR + edgeAA, logR - edgeAA, length(vec2((ax - lx0) * 1.0, el - fgTop - 0.15)));
    float wood = max(inLog, capL * step(ax, lx0 + 0.01) + capL * 0.0) ;
    wood = max(inLog * step(lx0, ax), capL);
    float grain = 0.9 + 0.1 * vnoise(vec2(ax * 2.2, (el - logC) * 14.0));
    vec3 woodCol = mix(vec3(0.74, 0.7, 0.62), vec3(0.32, 0.3, 0.28), 0.4 + 0.45 * (1.0 - uDay)) * grain;
    woodCol *= mix(0.72, 1.06, smoothstep(logC - logR, logC + logR * 0.6, el));   // lit on its upper side
    // looking toward a low sun, the foreground goes to silhouette
    float backlit = max(0.0, cos(radians(az - uSun.x))) * smoothstep(-2.0, 4.0, uSun.y) * smoothstep(30.0, 6.0, uSun.y);
    woodCol = mix(woodCol, fgCol * 1.3, backlit * 0.85);
    // dune grass: dense clumps of fine blades fanning and leaning with the breeze
    float gcell = 1.6;
    float gi = floor(ax / gcell);
    float grass = 0.0;
    for (int k = -1; k <= 1; k++) {
      float ci = gi + float(k);
      float cx = ci * gcell;
      if (hash12(vec2(ci, 11.0)) < 0.22 || (cx > lx0 - 3.0 && cx < lx1 + 1.0)) continue;
      float base = -10.0 + 1.3 * vnoise(vec2(cx * 0.07, 1.0)) + 0.45 * vnoise(vec2(cx * 0.35, 2.0));
      float clumpH = 1.8 + 2.0 * hash12(vec2(ci, 5.0));
      for (int j = 0; j < 12; j++) {
        float fj = float(j);
        float h = clumpH * (0.55 + 0.45 * hash12(vec2(ci, fj)));
        float bx = cx + gcell * (0.3 + 0.4 * hash12(vec2(ci, fj + 7.0)));
        float u = (el - base) / h;
        if (u < 0.0 || u > 1.0) continue;
        float fan = (hash12(vec2(ci, fj + 3.0)) - 0.4) * 1.4;
        float lean = fan * u + 0.35 * u * u + sin(uTime * 0.8 + ci + fj) * 0.05 * u;
        float w = max(DPP * 0.7, 0.07 * (1.0 - u));
        grass = max(grass, smoothstep(w + DPP * 0.6, w, abs(ax - bx - lean)));
      }
    }
    c = mix(c, fgCol, max(fg, grass * (1.0 - fg)));
    c = mix(c, woodCol, wood);
    // a warm rim of low sun along the top of the strip
    float rimL = (1.0 - smoothstep(0.0, DPP * 2.5, fgTop - el)) * fg * smoothstep(-2.0, 6.0, uSun.y) * smoothstep(25.0, 3.0, uSun.y);
    c = mix(c, c + uSunGlow * 0.35, rimL);
  }

  // paper: grain, fibres, the faintest warm ground
  float grain = hash12(px + fract(uTime * 0.0) * 100.0);
  float fibre = vnoise(px * vec2(0.9, 0.22));
  c *= 0.975 + grain * 0.03 + fibre * 0.02;
  c = mix(c, c * vec3(1.02, 1.0, 0.96), 0.5);
  vec2 uv = px / uRes;
  c *= mix(1.0, 0.86, smoothstep(0.55, 1.15, length((uv - 0.5) * vec2(1.0, 0.8)) * 1.45));
  fragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;
