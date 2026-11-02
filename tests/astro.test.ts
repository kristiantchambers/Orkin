import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCrossing, moonIllumination, moonPosition, sunPosition } from '../src/lib/astro.ts';

// Owen Beach, Point Defiance. Reference values: US Naval Observatory API (aa.usno.navy.mil),
// "celnav" computed altitude/azimuth and "rstt/oneday" for 2026-10-24 (UTC-7).
const LAT = 47.3142, LON = -122.5297;
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a.toFixed(3)} vs ${b} (±${tol})`);

test('sun at the demo moment (Oct 24 2026, 4:40 PM PDT)', () => {
  const p = sunPosition(Date.UTC(2026, 9, 24, 23, 40), LAT, LON);
  near(p.altitude, 12.328, 0.15, 'altitude');
  near(p.azimuth, 236.535, 0.2, 'azimuth');
});

test('sun near midday', () => {
  const p = sunPosition(Date.UTC(2026, 9, 24, 19, 0), LAT, LON);
  near(p.altitude, 29.505, 0.15, 'altitude');
  near(p.azimuth, 164.707, 0.2, 'azimuth');
});

test('sunset matches USNO (18:06 PDT) within 2 minutes', () => {
  const t = findCrossing((ms) => sunPosition(ms, LAT, LON).altitude, Date.UTC(2026, 9, 24, 23, 0), 4 * 3_600_000, -0.833, 'set');
  assert.ok(t);
  near((t! - Date.UTC(2026, 9, 25, 1, 6)) / 60_000, 0, 2, 'sunset minutes');
});

test('moon position and moonrise (17:08 PDT), nearly full', () => {
  const m = moonPosition(Date.UTC(2026, 9, 25, 5, 0), LAT, LON);
  near(m.altitude, 45.88, 1.2, 'moon altitude');
  near(m.azimuth, 135.28, 1.2, 'moon azimuth');
  const rise = findCrossing((ms) => moonPosition(ms, LAT, LON).altitude, Date.UTC(2026, 9, 24, 23, 0), 3 * 3_600_000, 0.125, 'rise');
  assert.ok(rise);
  near((rise! - Date.UTC(2026, 9, 25, 0, 8)) / 60_000, 0, 8, 'moonrise minutes');
  near(moonIllumination(Date.UTC(2026, 9, 24, 23, 40)).fraction, 0.97, 0.03, 'illuminated fraction');
});

test('geometric sanity: solstice noon altitude = 90 - lat + 23.44', () => {
  let best = -90;
  for (let m = 0; m < 24 * 60; m += 2) best = Math.max(best, sunPosition(Date.UTC(2026, 5, 21, 0, m), LAT, LON).altitude);
  near(best, 90 - LAT + 23.44, 0.1, 'solstice max altitude');
});
