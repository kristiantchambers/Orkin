import { Fn, abs, dot, float, max, min, mix, mx_noise_float, screenSize, screenUV, select, smoothstep, vec2, vec3, vec4 } from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tex = any;
type U = UniformNode<'float', number>;

/**
 * Painterly pass: turns the rendered frame into a watercolour-and-ink plate.
 *  - Kuwahara abstraction (4 overlapping quadrants, unrolled) flattens texture into washes
 *  - a slow hand-drawn wobble displaces the sampling
 *  - pigment pools (darkens) where washes meet
 *  - granulation and paper grain sit in the darker tones
 *  - ink lines follow depth discontinuities: ridgelines, the horizon, treelines, orcas
 *  - palette drifts from warm gouache by day to cyanotype blue at night
 * `amount` blends back to the photographic frame (0 = photo, 1 = painted).
 */
export function painterly(src: Tex, depth: Tex, amount: U, night: U, time: U) {
  return Fn(() => {
    const texel = vec2(1).div(screenSize);
    const uv0 = screenUV;
    // hand-drawn wobble: low-frequency displacement, slowly breathing
    const wob = vec2(
      mx_noise_float(vec3(uv0.mul(vec2(6.0, 4.0)), time.mul(0.03))),
      mx_noise_float(vec3(uv0.mul(vec2(6.0, 4.0)).add(17.3), time.mul(0.03))),
    ).mul(texel.mul(2.2)).mul(amount);
    const uv = uv0.add(wob);

    // ── Kuwahara: 7×7 taps shared by four overlapping quadrants ──
    const R = 3;
    const step = 1.35;
    const sums = [0, 1, 2, 3].map(() => ({ c: vec3(0).toVar(), l: float(0).toVar(), l2: float(0).toVar(), n: 0 }));
    for (let j = -R; j <= R; j++) {
      for (let i = -R; i <= R; i++) {
        const s = src.sample(uv.add(vec2(i * step, j * step).mul(texel))).rgb;
        const lum = dot(s, vec3(0.299, 0.587, 0.114));
        const quads: number[] = [];
        if (i <= 0 && j <= 0) quads.push(0);
        if (i >= 0 && j <= 0) quads.push(1);
        if (i <= 0 && j >= 0) quads.push(2);
        if (i >= 0 && j >= 0) quads.push(3);
        for (const q of quads) {
          sums[q].c.addAssign(s);
          sums[q].l.addAssign(lum);
          sums[q].l2.addAssign(lum.mul(lum));
          sums[q].n++;
        }
      }
    }
    const means = sums.map((q) => q.c.div(q.n));
    const lm = sums.map((q) => q.l.div(q.n));
    const vars = sums.map((q, k) => q.l2.div(q.n).sub(lm[k].mul(lm[k])));
    const pick01 = select(vars[0].lessThan(vars[1]), means[0], means[1]);
    const v01 = min(vars[0], vars[1]);
    const l01 = select(vars[0].lessThan(vars[1]), lm[0], lm[1]);
    const pick23 = select(vars[2].lessThan(vars[3]), means[2], means[3]);
    const v23 = min(vars[2], vars[3]);
    const l23 = select(vars[2].lessThan(vars[3]), lm[2], lm[3]);
    const washed = select(v01.lessThan(v23), pick01, pick23).toVar();
    const lw = select(v01.lessThan(v23), l01, l23);

    // ── pigment pooling where neighbouring washes disagree ──
    const spread = max(max(abs(lm[0].sub(lw)), abs(lm[1].sub(lw))), max(abs(lm[2].sub(lw)), abs(lm[3].sub(lw))));
    const pool = smoothstep(0.02, 0.16, spread);
    washed.mulAssign(float(1).sub(pool.mul(0.22)));

    // ── granulation & uneven wash density ──
    const px = uv0.mul(screenSize);
    const grain = mx_noise_float(vec3(px.mul(0.55), 1.7)).mul(0.5).add(0.5);
    const cloud = mx_noise_float(vec3(uv0.mul(vec2(3.2, 2.1)), 4.2)).mul(0.5).add(0.5);
    const dark = float(1).sub(lw);
    washed.mulAssign(float(1).sub(grain.mul(dark).mul(0.14)).mul(mix(float(0.94), float(1.04), cloud)));
    // horizontal brush strokes, strongest in the mid-tones
    const stroke = mx_noise_float(vec3(px.x.mul(0.012), px.y.mul(0.32), 2.4)).mul(0.5).add(0.5);
    washed.mulAssign(float(1).add(stroke.sub(0.5).mul(0.11).mul(float(1).sub(abs(lw.sub(0.45)).mul(1.6)).max(0))));

    // ── ink on depth edges (depth here is logarithmic, so differences are scale-free) ──
    // second derivative: smooth perspective ramps (open water, sky) cancel out, silhouettes don't
    const d = (o: [number, number]) => depth.sample(uv0.add(vec2(o[0], o[1]).mul(texel).mul(1.5))).r;
    const c = d([0, 0]);
    const lx = abs(d([1, 0]).add(d([-1, 0])).sub(c.mul(2)));
    const ly = abs(d([0, 1]).add(d([0, -1])).sub(c.mul(2)));
    const g = max(lx, ly);
    const ink = smoothstep(0.0018, 0.006, g).mul(mx_noise_float(vec3(px.mul(0.08), 9.1)).mul(0.25).add(0.8));
    const inkCol = mix(vec3(0.16, 0.13, 0.12), vec3(0.06, 0.1, 0.2), night);
    const inked = mix(washed, inkCol, ink.mul(0.72));

    // ── paper: fibres and a warm ground showing through the lights ──
    const fibre = mx_noise_float(vec3(px.mul(vec2(0.9, 0.25)), 3.3)).mul(0.5).add(0.5);
    const paperTone = mix(vec3(0.985, 0.965, 0.92), vec3(0.86, 0.9, 0.98), night);
    const onPaper = mix(inked, inked.mul(paperTone), float(0.55)).mul(float(0.97).add(fibre.mul(0.05)));
    const lifted = mix(onPaper, paperTone, smoothstep(0.78, 1.0, lw).mul(0.25));

    // ── palette: gouache warmth by day, cyanotype at night ──
    const L = dot(lifted, vec3(0.299, 0.587, 0.114));
    const cyan = mix(vec3(0.04, 0.09, 0.2), vec3(0.78, 0.86, 0.95), smoothstep(0.0, 0.85, L));
    const gouache = lifted.mul(vec3(1.03, 1.0, 0.95));
    const painted = mix(gouache, mix(gouache, cyan, 0.75), night);

    const photo = src.sample(uv0).rgb;
    return vec4(mix(photo, painted, amount), 1);
  })() as unknown as Node<'vec4'>;
}
