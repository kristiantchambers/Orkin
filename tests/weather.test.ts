import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weatherAt } from '../src/lib/weather.ts';

const H = 3_600_000;
const start = Date.parse('2026-10-20T00:00:00-07:00');

test('weather stays in range and changes smoothly (no jumps at midnight)', () => {
  let prev = weatherAt(start);
  for (let t = start + 5 * 60_000; t < start + 5 * 24 * H; t += 5 * 60_000) {
    const w = weatherAt(t);
    for (const k of ['cover', 'mist', 'haze'] as const) {
      assert.ok(w[k] >= 0 && w[k] <= 1, `${k} out of range at ${new Date(t).toISOString()}`);
      assert.ok(Math.abs(w[k] - prev[k]) < 0.06, `${k} jumps at ${new Date(t).toISOString()}: ${prev[k]} → ${w[k]}`);
    }
    prev = w;
  }
});

test('the demo afternoon is broken cloud and the morning is foggy', () => {
  const pm = weatherAt(Date.parse('2026-10-24T16:40:00-07:00'));
  assert.equal(pm.label, 'Broken cloud');
  assert.ok(pm.mist < 0.15);
  const am = weatherAt(Date.parse('2026-10-24T07:30:00-07:00'));
  assert.equal(am.label, 'Fog');
  assert.ok(am.mist > 0.6);
});
