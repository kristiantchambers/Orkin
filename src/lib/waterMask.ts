/**
 * Sea/land mask on the relief grid (~190 m cells), baked by
 * scripts/build-sightlines.mjs from Terrain Tiles + the OpenStreetMap coastline.
 * Pure: the caller loads the bytes (fetch in the browser, fs in tests/Worker).
 */
export interface WaterMaskMeta {
  bbox: [number, number, number, number];
  width: number;
  height: number;
}

export interface WaterMask {
  meta: WaterMaskMeta;
  /** True over the sea. Outside the grid: `outside` (default true, open water assumed). */
  isWater(lat: number, lon: number, outside?: boolean): boolean;
  inBounds(lat: number, lon: number): boolean;
}

export function createWaterMask(meta: WaterMaskMeta, bits: Uint8Array): WaterMask {
  const [W0, S0, E0, N0] = meta.bbox;
  const { width: W, height: H } = meta;
  const inBounds = (lat: number, lon: number) => lon >= W0 && lon < E0 && lat > S0 && lat <= N0;
  return {
    meta,
    inBounds,
    isWater(lat, lon, outside = true) {
      if (!inBounds(lat, lon)) return outside;
      const x = Math.min(W - 1, Math.floor(((lon - W0) / (E0 - W0)) * W));
      const y = Math.min(H - 1, Math.floor(((N0 - lat) / (N0 - S0)) * H));
      const i = y * W + x;
      return ((bits[i >> 3] >> (i & 7)) & 1) === 1;
    },
  };
}

let cached: Promise<WaterMask> | null = null;

/** Browser loader (cached). */
export function loadWaterMask(base = import.meta.env?.BASE_URL ?? '/'): Promise<WaterMask> {
  cached ??= Promise.all([
    fetch(`${base}geo/water-mask.json`).then((r) => r.json() as Promise<WaterMaskMeta>),
    fetch(`${base}geo/water-mask.bin`).then((r) => r.arrayBuffer()),
  ]).then(([meta, buf]) => createWaterMask(meta, new Uint8Array(buf)));
  cached.catch(() => { cached = null; });
  return cached;
}
