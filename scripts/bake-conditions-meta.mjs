// Adds the NWS forecast grid and the nearest NOAA tide-prediction station to
// every beach in src/data/beaches.json. Needs network once; results are committed.
// Run: npm run bake:conditions
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../src/data/beaches.json', import.meta.url);
const data = JSON.parse(readFileSync(file, 'utf8'));
const UA = { 'User-Agent': 'orkin (github.com/kristiantchambers/Orkin)', Accept: 'application/geo+json' };
const R = 6371;
const km = (a, b, c, d) => {
  const p = Math.PI / 180, x = Math.sin(((c - a) * p) / 2) ** 2 + Math.cos(a * p) * Math.cos(c * p) * Math.sin(((d - b) * p) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};

const st = await fetch('https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=tidepredictions').then((r) => r.json());
const stations = st.stations.filter((s) => s.lat > 46.5 && s.lat < 49.2 && s.lng > -125 && s.lng < -121.8);
console.log(`${stations.length} tide stations in the region`);

for (const b of data.beaches) {
  const pts = await fetch(`https://api.weather.gov/points/${b.lat.toFixed(4)},${b.lon.toFixed(4)}`, { headers: UA }).then((r) => r.json());
  const p = pts.properties;
  b.nws = { office: p.gridId, x: p.gridX, y: p.gridY };
  const near = stations.map((s) => ({ s, d: km(b.lat, b.lon, s.lat, s.lng) })).sort((x, y) => x.d - y.d)[0];
  b.tide = { station: near.s.id, name: near.s.name, km: Math.round(near.d * 10) / 10 };
  console.log(`${b.id.padEnd(18)} NWS ${b.nws.office} ${b.nws.x},${b.nws.y} · tide ${near.s.id} ${near.s.name} (${b.tide.km} km)`);
}
writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
