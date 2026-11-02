// Builds a small, simplified water outline for the Salish Sea study area from
// OpenFreeMap vector tiles (OpenMapTiles schema, © OpenStreetMap contributors).
// The output is used ONLY as an offline fallback when live basemap tiles are
// unavailable, and by scripts/check-data.ts to verify that inferred movement
// lines stay over water. Run: npm run build:offline-water
import { VectorTile } from '@mapbox/vector-tile';
import * as PbfMod from 'pbf';
const Pbf = PbfMod.PbfReader ?? PbfMod.default;
import { writeFileSync } from 'node:fs';

const BBOX = { west: -123.45, south: 47.15, east: -122.15, north: 48.85 };
const Z = 11;

const lon2x = (lon) => Math.floor(((lon + 180) / 360) * 2 ** Z);
const lat2y = (lat) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** Z);
};

const tj = await (await fetch('https://tiles.openfreemap.org/planet')).json();
const template = tj.tiles[0];
const round = (n) => Math.round(n * 10000) / 10000;

function simplify(ring) {
  // drop consecutive duplicate points after rounding
  const out = [];
  for (const p of ring) {
    const q = [round(p[0]), round(p[1])];
    const last = out[out.length - 1];
    if (!last || last[0] !== q[0] || last[1] !== q[1]) out.push(q);
  }
  return out;
}

const features = [];
const x0 = lon2x(BBOX.west), x1 = lon2x(BBOX.east);
const y0 = lat2y(BBOX.north), y1 = lat2y(BBOX.south);
let n = 0;
for (let x = x0; x <= x1; x++) {
  for (let y = y0; y <= y1; y++) {
    const url = template.replace('{z}', Z).replace('{x}', x).replace('{y}', y);
    const res = await fetch(url);
    if (!res.ok) { console.warn('skip', url, res.status); continue; }
    const tile = new VectorTile(new Pbf(new Uint8Array(await res.arrayBuffer())));
    const layer = tile.layers.water;
    n++;
    if (!layer) continue;
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      if (f.type !== 3) continue;
      const cls = f.properties.class;
      if (cls !== 'ocean' && cls !== 'lake' && cls !== 'river' && cls !== 'bay') continue;
      if (cls !== 'ocean') continue; // keep only marine water for the fallback
      const gj = f.toGeoJSON(x, y, Z);
      const polys = gj.geometry.type === 'Polygon' ? [gj.geometry.coordinates] : gj.geometry.coordinates;
      for (const poly of polys) {
        const rings = poly.map(simplify).filter((r) => r.length >= 4);
        if (rings.length) features.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: rings } });
      }
    }
  }
}
const fc = {
  type: 'FeatureCollection',
  attribution: '© OpenStreetMap contributors (via OpenFreeMap / OpenMapTiles), simplified',
  bbox: [BBOX.west, BBOX.south, BBOX.east, BBOX.north],
  features,
};
writeFileSync(new URL('../src/data/offline/salish-water.json', import.meta.url), JSON.stringify(fc));
console.log(`tiles: ${n}, polygons: ${features.length}`);
