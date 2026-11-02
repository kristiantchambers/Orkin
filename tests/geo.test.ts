import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bearingDeg, compassPoint, curvatureDropM, destination, distanceLabel, distanceM, toLocal } from '../src/lib/geo.ts';

const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} (±${tol})`);

test('known distance: Seattle–Tacoma city centres ≈ 40.3 km', () => {
  near(distanceM(47.6062, -122.3321, 47.2529, -122.4443) / 1000, 40.2, 0.4, 'km');
});

test('cardinal bearings', () => {
  near(bearingDeg(47, -122, 47.1, -122), 0, 1e-6, 'north');
  near(bearingDeg(47, -122, 47, -121.9), 90, 0.05, 'east');
  near(bearingDeg(47, -122, 46.9, -122), 180, 1e-6, 'south');
  near(bearingDeg(47, -122, 47, -122.1), 270, 0.05, 'west');
});

test('destination inverts bearing and distance', () => {
  const [lat, lon] = destination(47.3142, -122.5297, 33, 1800);
  near(distanceM(47.3142, -122.5297, lat, lon), 1800, 0.5, 'distance');
  near(bearingDeg(47.3142, -122.5297, lat, lon), 33, 0.01, 'bearing');
});

test('Owen Beach → Dalco Passage report (s23) is ~1.1 km due north', () => {
  const d = distanceM(47.3142, -122.5297, 47.324, -122.53);
  const b = bearingDeg(47.3142, -122.5297, 47.324, -122.53);
  near(d, 1090, 20, 'distance m');
  assert.equal(compassPoint(b), 'N');
  const l = toLocal(47.3142, -122.5297, 47.324, -122.53);
  near(l.north, 1090, 20, 'north m');
  near(l.east, -23, 5, 'east m');
});

test('curvature drop over 10 km ≈ 6.8 m (with refraction)', () => {
  near(curvatureDropM(10_000), 6.8, 0.2, 'metres');
});

test('labels', () => {
  assert.equal(compassPoint(359), 'N');
  assert.equal(compassPoint(315, 8), 'NW');
  assert.equal(distanceLabel(430), '400 m');
  assert.equal(distanceLabel(1640), '1.6 km');
  assert.equal(distanceLabel(14_200), '14 km');
});
