/**
 * Gerstner wave set shaped like a calm, wind-driven sea: a handful of
 * long swells plus progressively shorter, steeper chop spread around the
 * wind direction. Evaluated on the GPU for the surface and on the CPU for
 * the camera's gentle bob and the orcas' waterline.
 */
export interface Wave {
  dir: [number, number];
  k: number; // wavenumber
  amp: number;
  omega: number;
  q: number; // steepness factor
  phase: number;
  /** distance (m) beyond which the wave fades out to avoid aliasing */
  fade: number;
}

const G = 9.81;

export function buildWaves(count = 10, windAngle = Math.PI * 0.56, seed = 3): Wave[] {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const waves: Wave[] = [];
  const lMax = 46;
  const lMin = 1.4;
  for (let i = 0; i < count; i++) {
    const f = i / (count - 1);
    const L = lMax * Math.pow(lMin / lMax, f);
    const k = (2 * Math.PI) / L;
    const spread = (0.25 + f * 0.9) * (rand() - 0.5) * 2;
    const a = windAngle + spread;
    // amplitude roughly proportional to wavelength (constant steepness) with a calmer long end
    const amp = L * (0.0065 + 0.004 * f) * (0.8 + rand() * 0.4);
    waves.push({
      dir: [Math.cos(a), Math.sin(a)],
      k,
      amp,
      omega: Math.sqrt(G * k),
      q: 0.55 + 0.25 * f,
      phase: rand() * Math.PI * 2,
      fade: L * 26,
    });
  }
  return waves;
}

/** Height and slope of the surface at (x, z), ignoring horizontal displacement. */
export function sampleWaves(waves: Wave[], x: number, z: number, t: number) {
  let y = 0;
  let dx = 0;
  let dz = 0;
  for (const w of waves) {
    const f = w.k * (w.dir[0] * x + w.dir[1] * z) - w.omega * t + w.phase;
    y += w.amp * Math.sin(f);
    const c = w.k * w.amp * Math.cos(f);
    dx += w.dir[0] * c;
    dz += w.dir[1] * c;
  }
  return { y, dx, dz };
}

/** Pack waves into vec4 arrays for the shader. */
export function packWaves(waves: Wave[]) {
  return {
    a: waves.map((w) => [w.dir[0], w.dir[1], w.k, w.amp]).flat(),
    b: waves.map((w) => [w.omega, w.q / (w.k * w.amp * waves.length), w.phase, w.fade]).flat(),
  };
}
