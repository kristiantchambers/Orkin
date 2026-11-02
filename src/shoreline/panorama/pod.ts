/**
 * The artistic impression of a pod: a few whales surfacing in a staggered
 * rhythm (blow, back and fin roll up, sink), drifting in the reported
 * direction of travel. Only ever placed at a report's location, only in the
 * labelled binocular mode.
 */
interface Whale { east: number; north: number; size: number; tall: boolean; offset: number }

const DEG = Math.PI / 180;

export class OrcaPod {
  private whales: Whale[] = [];
  private dist = 0;
  private bearing = 0;
  private travel = 0;
  private t = 0;
  private drift = 0;
  visible = false;
  get distance() { return this.dist; }

  show(dist: number, bearing: number, travelDeg: number, count: number, still = false) {
    this.dist = dist;
    this.bearing = bearing;
    this.travel = travelDeg;
    this.visible = true;
    this.t = still ? 0 : 0;
    this.drift = 0;
    const n = Math.max(1, Math.min(5, count));
    const spread = 5 + n * 2.5;
    const rnd = (i: number, k: number) => {
      const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
      return x - Math.floor(x);
    };
    // spread across the line of sight (never stacked behind each other), a little in depth
    this.whales = Array.from({ length: n }, (_, i) => ({
      // the largest whale at the reported spot, the others either side
      east: [0, -7.5, 8.5, -15, 17][i] + (rnd(i, 1) - 0.5) * 2,
      north: (rnd(i, 2) - 0.5) * 14,
      size: [1.15, 0.86, 0.7, 0.92, 0.75][i],
      tall: i === 0 && n > 1,
      offset: [0, 1.9, 0.4, 5.6, 6.2][i] + rnd(i, 3) * 0.1,
    }));
    void spread;
    if (still) this.settle();
  }

  hide() {
    this.visible = false;
  }

  /** A composed still for reduced motion: whales mid-roll, one blowing. */
  settle() {
    // a moment when every whale is well up (offsets keep them within the rise)
    this.t = 1.0;
  }

  update(dt: number) {
    if (!this.visible) return;
    this.t += dt;
    // ease a few metres back and forth along the direction of travel, so the pod stays in frame
    this.drift = Math.sin(this.t / 22) * 9;
  }

  /** Per-whale layout for the drawn (SVG) plate: across-view offset (m), depth (m), surfacing state. */
  layout() {
    if (!this.visible) return [];
    return this.whales.map((w) => {
      const p = (((this.t + w.offset) % 9) + 9) % 9;
      const emerge = p < 1.3 ? Math.sin((p / 1.3) * Math.PI * 0.5) : p < 4.2 ? Math.cos(((p - 1.3) / 2.9) * Math.PI * 0.5) : 0;
      const blow = p < 2.6 ? 1 - p / 2.6 : 0;
      return { across: w.east + Math.sin(this.t / 22) * 4, depth: w.north, size: w.size, tall: w.tall, emerge, blow, travel: this.travel, bearing: this.bearing };
    });
  }

  /** Per-whale shader uniforms: (az, dist, emerge, blow) and (heading rel. view, size, tall fin, 0). */
  uniforms(_lat: number) {
    const a = new Float32Array(24), b = new Float32Array(24);
    if (!this.visible) return { a, b, n: 0 };
    const tr = this.travel * DEG;
    const br = this.bearing * DEG;
    const cx = Math.sin(br) * this.dist + Math.sin(tr) * this.drift;
    const cy = Math.cos(br) * this.dist + Math.cos(tr) * this.drift;
    this.whales.forEach((w, i) => {
      // "east" is across the line of sight, "north" along it
      const ex = cx + w.east * Math.cos(br) + w.north * Math.sin(br);
      const ny = cy - w.east * Math.sin(br) + w.north * Math.cos(br);
      const d = Math.hypot(ex, ny);
      const az = ((Math.atan2(ex, ny) / DEG) + 360) % 360;
      // 9 s cycle: blow at 0, roll up to 1.3 s, down by 4.2 s, under until 9 s
      const p = (((this.t + w.offset) % 9) + 9) % 9;
      const emerge = p < 1.3 ? Math.sin((p / 1.3) * Math.PI * 0.5) : p < 4.2 ? Math.cos(((p - 1.3) / 2.9) * Math.PI * 0.5) : 0;
      const blow = p < 2.6 ? 1 - p / 2.6 : 0;
      a.set([az, d, emerge < 0.3 ? 0 : emerge, blow], i * 4);
      b.set([this.travel - az, w.size, w.tall ? 1 : 0, 0], i * 4);
    });
    return { a, b, n: this.whales.length };
  }
}
