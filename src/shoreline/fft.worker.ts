/// <reference lib="webworker" />
/**
 * Tessendorf FFT ocean on the CPU (Web Worker).
 * A Phillips spectrum shaped by a light south-westerly breeze is evolved with
 * the deep-water dispersion relation; each step inverse-FFTs height, horizontal
 * choppy displacement and slopes into tileable textures:
 *   disp:  RGBA = (dx, height, dz, 0)
 *   normal: RGBA = (nx, ny, nz, foam)   (foam from the Jacobian of the displacement)
 * Values are packed as half floats so the textures filter on every backend.
 */
import { DataUtils } from 'three';

interface Init { type: 'init'; N: number; L: number; wind: [number, number]; amplitude: number; choppy: number; rms: number }
interface Step { type: 'step'; t: number }

let N = 128;
let L = 90;
let h0re: Float32Array, h0im: Float32Array, h0cre: Float32Array, h0cim: Float32Array, omega: Float32Array, kx: Float32Array, kz: Float32Array, kmag: Float32Array;
let choppy = 1.2;

function gauss() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function init(msg: Init) {
  N = msg.N;
  L = msg.L;
  choppy = msg.choppy;
  const g = 9.81;
  const [wx, wz] = msg.wind;
  const V = Math.hypot(wx, wz);
  const wdx = wx / V, wdz = wz / V;
  const Lw = (V * V) / g;
  const n = N * N;
  h0re = new Float32Array(n); h0im = new Float32Array(n); h0cre = new Float32Array(n); h0cim = new Float32Array(n);
  omega = new Float32Array(n); kx = new Float32Array(n); kz = new Float32Array(n); kmag = new Float32Array(n);
  const phillips = (x: number, z: number) => {
    const k2 = x * x + z * z;
    if (k2 < 1e-8) return 0;
    const k = Math.sqrt(k2);
    const kd = (x * wdx + z * wdz) / k;
    const small = L / 2000; // suppress tiny waves
    let p = (msg.amplitude * Math.exp(-1 / (k2 * Lw * Lw)) / (k2 * k2)) * Math.pow(Math.abs(kd), 4);
    if (kd < 0) p *= 0.25; // waves moving against the wind are weaker
    return p * Math.exp(-k2 * small * small);
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const idx = j * N + i;
    const x = ((2 * Math.PI) * (i - N / 2)) / L;
    const z = ((2 * Math.PI) * (j - N / 2)) / L;
    kx[idx] = x; kz[idx] = z;
    const k = Math.hypot(x, z);
    kmag[idx] = k;
    omega[idx] = Math.sqrt(g * k);
    const a = Math.sqrt(phillips(x, z) / 2);
    const b = Math.sqrt(phillips(-x, -z) / 2);
    h0re[idx] = gauss() * a; h0im[idx] = gauss() * a;
    h0cre[idx] = gauss() * b; h0cim[idx] = -gauss() * b;
  }
  // normalise to a target RMS surface height (Hs ≈ 4·rms)
  let e = 0;
  for (let i = 0; i < n; i++) e += h0re[i] ** 2 + h0im[i] ** 2 + h0cre[i] ** 2 + h0cim[i] ** 2;
  const scale = msg.rms / Math.sqrt(e || 1);
  for (let i = 0; i < n; i++) { h0re[i] *= scale; h0im[i] *= scale; h0cre[i] *= scale; h0cim[i] *= scale; }
}

// in-place radix-2 complex FFT on rows then columns
function fft1d(re: Float32Array, im: Float32Array, off: number, stride: number, n: number) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = off + i * stride, b = off + j * stride;
      let t = re[a]; re[a] = re[b]; re[b] = t;
      t = im[a]; im[a] = im[b]; im[b] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (2 * Math.PI) / len; // inverse transform (positive sign)
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = off + (i + k) * stride, b = off + (i + k + len / 2) * stride;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi;
        re[a] += xr; im[a] += xi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}
function ifft2(re: Float32Array, im: Float32Array) {
  for (let r = 0; r < N; r++) fft1d(re, im, r * N, 1, N);
  for (let c = 0; c < N; c++) fft1d(re, im, c, N, N);
}

function step(t: number) {
  const n = N * N;
  const hRe = new Float32Array(n), hIm = new Float32Array(n);
  const dxRe = new Float32Array(n), dxIm = new Float32Array(n);
  const dzRe = new Float32Array(n), dzIm = new Float32Array(n);
  const sxRe = new Float32Array(n), sxIm = new Float32Array(n);
  const szRe = new Float32Array(n), szIm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const w = omega[i] * t;
    const c = Math.cos(w), s = Math.sin(w);
    // h(k,t) = h0 e^{iwt} + conj(h0(-k)) e^{-iwt}
    const re = h0re[i] * c - h0im[i] * s + h0cre[i] * c + h0cim[i] * s;
    const im = h0re[i] * s + h0im[i] * c - h0cre[i] * s + h0cim[i] * c;
    hRe[i] = re; hIm[i] = im;
    const k = kmag[i] || 1;
    // choppy displacement: -i k/|k| h
    dxRe[i] = (kx[i] / k) * im; dxIm[i] = -(kx[i] / k) * re;
    dzRe[i] = (kz[i] / k) * im; dzIm[i] = -(kz[i] / k) * re;
    // slopes: i k h
    sxRe[i] = -kx[i] * im; sxIm[i] = kx[i] * re;
    szRe[i] = -kz[i] * im; szIm[i] = kz[i] * re;
  }
  ifft2(hRe, hIm); ifft2(dxRe, dxIm); ifft2(dzRe, dzIm); ifft2(sxRe, sxIm); ifft2(szRe, szIm);
  const disp = new Uint16Array(n * 4);
  const norm = new Uint16Array(n * 4);
  const H = DataUtils.toHalfFloat;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const idx = j * N + i;
    const sign = (i + j) & 1 ? -1 : 1; // undo the spectrum centring
    const h = hRe[idx] * sign, dx = dxRe[idx] * sign * choppy, dz = dzRe[idx] * sign * choppy;
    const sx = sxRe[idx] * sign, sz = szRe[idx] * sign;
    disp[idx * 4] = H(dx); disp[idx * 4 + 1] = H(h); disp[idx * 4 + 2] = H(dz); disp[idx * 4 + 3] = H(1);
    const nl = Math.hypot(sx, 1, sz);
    norm[idx * 4] = H(-sx / nl); norm[idx * 4 + 1] = H(1 / nl); norm[idx * 4 + 2] = H(-sz / nl);
  }
  // foam: where the horizontal displacement folds (Jacobian < threshold)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const idx = j * N + i;
    const r = j * N + ((i + 1) % N), d = ((j + 1) % N) * N + i;
    const sgn = (a: number) => ((a % N) + (Math.floor(a / N) % N)) & 1 ? -1 : 1;
    const dxdx = (dxRe[r] * sgn(r) - dxRe[idx] * sgn(idx)) * choppy * (N / L);
    const dzdz = (dzRe[d] * sgn(d) - dzRe[idx] * sgn(idx)) * choppy * (N / L);
    const jac = (1 + dxdx) * (1 + dzdz);
    norm[idx * 4 + 3] = H(Math.max(0, Math.min(1, (0.75 - jac) * 2)));
  }
  (self as unknown as Worker).postMessage({ type: 'frame', t, disp, norm }, [disp.buffer, norm.buffer]);
}

self.onmessage = (e: MessageEvent<Init | Step>) => {
  if (e.data.type === 'init') init(e.data);
  else step(e.data.t);
};
