/**
 * Loads the baked relief (public/data/salish-relief.png) and exposes height
 * and sea-mask sampling plus the local projection used by the diorama.
 * Units: kilometres, x east, z south, y up.
 */
export const RELIEF_BBOX = [-123.45, 47.15, -122.15, 48.85] as const;
const LON0 = -122.8;
const LAT0 = 48.0;
const KX = Math.cos((LAT0 * Math.PI) / 180) * 111.32;
const KZ = 111.32;

export function project(lon: number, lat: number): [number, number] {
  return [(lon - LON0) * KX, -(lat - LAT0) * KZ];
}
export function unproject(x: number, z: number): [number, number] {
  return [x / KX + LON0, -z / KZ + LAT0];
}
export const EXTENT = (() => {
  const [x0, z0] = project(RELIEF_BBOX[0], RELIEF_BBOX[3]);
  const [x1, z1] = project(RELIEF_BBOX[2], RELIEF_BBOX[1]);
  return { x0, z0, x1, z1, w: x1 - x0, h: z1 - z0 };
})();

export interface Relief {
  width: number;
  height: number;
  heights: Float32Array; // metres
  sea: Uint8Array;
  image: ImageData;
  heightAt(x: number, z: number): number;
  isSea(x: number, z: number): boolean;
}

export async function loadRelief(url = `${import.meta.env.BASE_URL}data/salish-relief.png`): Promise<Relief> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`relief ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const image = ctx.getImageData(0, 0, c.width, c.height);
  const n = c.width * c.height;
  const heights = new Float32Array(n);
  const sea = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    heights[i] = (image.data[i * 4] * 256 + image.data[i * 4 + 1]) / 8 - 400;
    sea[i] = image.data[i * 4 + 2] > 127 ? 1 : 0;
  }
  const W = c.width;
  const H = c.height;
  const toPx = (x: number, z: number) => [((x - EXTENT.x0) / EXTENT.w) * W - 0.5, ((z - EXTENT.z0) / EXTENT.h) * H - 0.5];
  return {
    width: W,
    height: H,
    heights,
    sea,
    image,
    heightAt(x, z) {
      const [px, py] = toPx(x, z);
      const x0 = Math.max(0, Math.min(W - 2, Math.floor(px)));
      const y0 = Math.max(0, Math.min(H - 2, Math.floor(py)));
      const fx = Math.max(0, Math.min(1, px - x0));
      const fy = Math.max(0, Math.min(1, py - y0));
      const i = y0 * W + x0;
      const a = heights[i], b = heights[i + 1], cc = heights[i + W], d = heights[i + W + 1];
      return (a * (1 - fx) + b * fx) * (1 - fy) + (cc * (1 - fx) + d * fx) * fy;
    },
    isSea(x, z) {
      const [px, py] = toPx(x, z);
      const ix = Math.round(px), iy = Math.round(py);
      if (ix < 0 || iy < 0 || ix >= W || iy >= H) return false;
      return sea[iy * W + ix] === 1;
    },
  };
}
