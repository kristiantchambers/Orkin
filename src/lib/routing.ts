/**
 * Routes inferred connections between observations along mid-channel
 * waypoints so that dashed lines stay over water instead of crossing land.
 * The result connects observations; it is NOT a swimming track.
 */
import { WATER_EDGES, WATER_NODES } from '../data/geography.ts';

type LngLat = [number, number];

export function haversineKm(a: LngLat, b: LngLat): number {
  const R = 6371;
  const dLat = ((b[1] - a[1]) * Math.PI) / 180;
  const dLon = ((b[0] - a[0]) * Math.PI) / 180;
  const la1 = (a[1] * Math.PI) / 180;
  const la2 = (b[1] * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const adjacency = new Map<string, { to: string; w: number }[]>();
for (const [a, b] of WATER_EDGES) {
  const w = haversineKm(WATER_NODES[a], WATER_NODES[b]);
  if (!adjacency.has(a)) adjacency.set(a, []);
  if (!adjacency.has(b)) adjacency.set(b, []);
  adjacency.get(a)!.push({ to: b, w });
  adjacency.get(b)!.push({ to: a, w });
}

const pathCache = new Map<string, { dist: number; nodes: string[] }>();

function shortestPath(from: string, to: string): { dist: number; nodes: string[] } {
  const key = `${from}>${to}`;
  const hit = pathCache.get(key);
  if (hit) return hit;
  const dist = new Map<string, number>([[from, 0]]);
  const prev = new Map<string, string>();
  const open = new Set<string>([from]);
  while (open.size) {
    let u = '';
    let best = Infinity;
    for (const n of open) {
      const d = dist.get(n) ?? Infinity;
      if (d < best) { best = d; u = n; }
    }
    open.delete(u);
    if (u === to) break;
    for (const { to: v, w } of adjacency.get(u) ?? []) {
      const nd = best + w;
      if (nd < (dist.get(v) ?? Infinity)) {
        dist.set(v, nd);
        prev.set(v, u);
        open.add(v);
      }
    }
  }
  const nodes: string[] = [];
  let cur: string | undefined = to;
  while (cur) { nodes.unshift(cur); cur = prev.get(cur); }
  const result = { dist: dist.get(to) ?? Infinity, nodes: nodes[0] === from ? nodes : [] };
  pathCache.set(key, result);
  return result;
}

/** Nearest waypoints; only those nearly as close as the nearest, so end hops stay short. */
function nearestNodes(p: LngLat, k: number): string[] {
  const ranked = Object.keys(WATER_NODES)
    .map((id) => ({ id, d: haversineKm(p, WATER_NODES[id]) }))
    .sort((a, b) => a.d - b.d);
  const limit = Math.max(ranked[0].d * 1.5, ranked[0].d + 1.5);
  return ranked.slice(0, k).filter((x) => x.d <= limit).map((x) => x.id);
}

/** Over-water polyline between two observation points. */
export function routeBetween(a: LngLat, b: LngLat): LngLat[] {
  const directKm = haversineKm(a, b);
  const ca = nearestNodes(a, 3);
  const cb = nearestNodes(b, 3);
  // Same immediate neighbourhood: a short direct segment is safest.
  if (ca[0] === cb[0] && directKm < 4) return [a, b];
  let best: { total: number; nodes: string[] } = { total: Infinity, nodes: [] };
  for (const na of ca) {
    for (const nb of cb) {
      const sp = na === nb ? { dist: 0, nodes: [na] } : shortestPath(na, nb);
      if (!sp.nodes.length) continue;
      const total = haversineKm(a, WATER_NODES[na]) + sp.dist + haversineKm(WATER_NODES[nb], b);
      if (total < best.total) best = { total, nodes: sp.nodes };
    }
  }
  if (!best.nodes.length) return [a, b];
  return [a, ...best.nodes.map((n) => WATER_NODES[n]), b];
}
