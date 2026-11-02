/**
 * Art-directed palettes keyed to the real solar altitude, then shifted by the
 * (illustrative) weather. Colours are display-referred sRGB 0–1: this is a
 * painting, not a physical render.
 */
export interface Palette {
  zenith: number[];
  horizon: number[];
  hazeSun: number[];
  hazeAway: number[];
  sunGlow: number[];
  forest: number[];
  open: number[];
  water: number[];
  cloudLit: number[];
  cloudDark: number[];
  beach: number[];
}

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

type Key = [number, Record<keyof Palette, string>];
const KEYS: Key[] = [
  [-18, { zenith: '#060a17', horizon: '#121a31', hazeSun: '#131a30', hazeAway: '#10172b', sunGlow: '#000000', forest: '#05080f', open: '#080b15', water: '#060b18', cloudLit: '#1b2340', cloudDark: '#0b0f1f', beach: '#0b0e17' }],
  [-9, { zenith: '#18213f', horizon: '#3c456d', hazeSun: '#4d4a6e', hazeAway: '#303a62', sunGlow: '#1a1426', forest: '#0f1422', open: '#151a2a', water: '#10182c', cloudLit: '#4a5279', cloudDark: '#252b4a', beach: '#1a1c27' }],
  [-3.5, { zenith: '#2c3963', horizon: '#c08480', hazeSun: '#c47c72', hazeAway: '#5a6186', sunGlow: '#6b3b3b', forest: '#1a1e2c', open: '#2a2735', water: '#1d2841', cloudLit: '#d38c84', cloudDark: '#474766', beach: '#2c2b33' }],
  [0.5, { zenith: '#465b8c', horizon: '#f0a272', hazeSun: '#f39662', hazeAway: '#8c8cab', sunGlow: '#b35c34', forest: '#232836', open: '#4b3e45', water: '#283850', cloudLit: '#ff9f6c', cloudDark: '#6c6182', beach: '#4a4144' }],
  [5, { zenith: '#5274a2', horizon: '#efcb98', hazeSun: '#f6c58a', hazeAway: '#a6afc2', sunGlow: '#9c6a3a', forest: '#25362f', open: '#5d6447', water: '#284456', cloudLit: '#ffdcaa', cloudDark: '#8b88a0', beach: '#7a6c5e' }],
  [9, { zenith: '#4c72a3', horizon: '#ebd2a4', hazeSun: '#f6c88a', hazeAway: '#aab3c6', sunGlow: '#8a6238', forest: '#283b31', open: '#66694a', water: '#2a4859', cloudLit: '#ffe0b0', cloudDark: '#8e8ea6', beach: '#8a7a68' }],
  [16, { zenith: '#4776a6', horizon: '#dcd9cb', hazeSun: '#eedfbf', hazeAway: '#b5c1cd', sunGlow: '#6f5a3a', forest: '#2a4136', open: '#6c7552', water: '#29505f', cloudLit: '#fcf3df', cloudDark: '#9ba4b5', beach: '#948a7c' }],
  [35, { zenith: '#3d6d9d', horizon: '#cad6dc', hazeSun: '#e3e2d6', hazeAway: '#b7c6d1', sunGlow: '#4a463a', forest: '#2d4a3b', open: '#707a58', water: '#2b5565', cloudLit: '#f7f4ec', cloudDark: '#a8b2be', beach: '#a39a8c' }],
];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function paletteFor(sunAlt: number, cover: number, haze: number): Palette {
  const alt = Math.max(KEYS[0][0], Math.min(KEYS[KEYS.length - 1][0], sunAlt));
  let i = 0;
  while (i < KEYS.length - 2 && alt > KEYS[i + 1][0]) i++;
  const [a0, k0] = KEYS[i], [a1, k1] = KEYS[i + 1];
  const t = smooth(a0, a1, alt);
  const out = {} as Palette;
  for (const k of Object.keys(k0) as (keyof Palette)[]) {
    const c0 = hex(k0[k]), c1 = hex(k1[k]);
    out[k] = c0.map((v, j) => v + (c1[j] - v) * t);
  }
  // overcast and haze: greyer, flatter, a little brighter at the horizon
  const oc = smooth(0.5, 1, cover) * 0.85 + haze * 0.12;
  const grey = (c: number[], lift = 1) => {
    const l = (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) * lift;
    return [l * 0.97, l * 1.0, l * 1.04];
  };
  const mixc = (c: number[], g: number[], k: number) => c.map((v, j) => v + (g[j] - v) * k);
  out.zenith = mixc(out.zenith, grey(out.horizon, 0.92), oc);
  out.horizon = mixc(out.horizon, grey(out.horizon, 1.02), oc * 0.8);
  out.hazeSun = mixc(out.hazeSun, grey(out.hazeSun), oc * 0.85);
  out.hazeAway = mixc(out.hazeAway, grey(out.hazeAway, 1.04), oc * 0.7);
  out.sunGlow = out.sunGlow.map((v) => v * (1 - oc));
  out.cloudLit = mixc(out.cloudLit, grey(out.cloudLit, 0.88), oc * 0.8);
  out.cloudDark = mixc(out.cloudDark, grey(out.cloudDark, 0.95), oc * 0.6);
  out.water = mixc(out.water, grey(out.water, 1.1), oc * 0.5);
  out.forest = mixc(out.forest, grey(out.forest, 1.05), oc * 0.35);
  out.open = mixc(out.open, grey(out.open), oc * 0.4);
  return out;
}
