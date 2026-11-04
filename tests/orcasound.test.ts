import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { detectionsToReports, feedActivity, nearestFeed, parseDetections, parseFeeds, type HydrophoneDetection } from '../src/data/providers/orcasound.ts';

const root = new URL('../', import.meta.url);
const feeds = parseFeeds(JSON.parse(readFileSync(new URL('tests/fixtures/orcasound-feeds.json', root), 'utf8')));
const dets = parseDetections(JSON.parse(readFileSync(new URL('tests/fixtures/orcasound-detections.json', root), 'utf8')));
const bush = feeds.find((f) => f.slug === 'bush-point')!;

test('only visible feeds, with node names and positions', () => {
  assert.ok(feeds.length >= 5);
  assert.ok(feeds.every((f) => f.nodeName.startsWith('rpi_') && Number.isFinite(f.lat)));
  assert.ok(!feeds.some((f) => f.slug === 'lehmkuhl'), 'the ship in Norway is hidden');
});

test('detections keep category, source and feed', () => {
  assert.ok(dets.length > 20);
  assert.ok(dets.some((d) => d.source === 'machine') && dets.some((d) => d.source === 'human'));
  assert.ok(dets.every((d) => d.feedId.startsWith('feed_')));
});

const mk = (id: string, min: number, extra: Partial<HydrophoneDetection> = {}): HydrophoneDetection => ({
  id, feedId: bush.id, at: Date.parse('2026-11-04T16:00:00Z') + min * 60_000, category: 'whale', source: 'human', description: null, listeners: 20, ...extra,
});

test('human whale flags become one acoustic report per burst; machine and vessel flags do not', () => {
  const reports = detectionsToReports([
    mk('a', 0, { description: 'SRKW calls' }), mk('b', 6, { description: 'SRKWs' }), mk('c', 14),
    mk('m', 3, { source: 'machine' }), mk('v', 4, { category: 'vessel' }),
    mk('later', 120, { description: 'Orca calls' }),
  ], feeds);
  assert.equal(reports.length, 2);
  const [r] = reports;
  assert.equal(r.sourceType, 'hydrophone');
  assert.equal(r.locationPrecision, 'acoustic-range');
  assert.equal(r.population, 'southern-resident', '"SRKW" in a listener note');
  assert.equal(r.verificationStatus, 'corroborated', 'three flags in one burst');
  assert.equal(reports[1].verificationStatus, 'unverified');
  assert.equal(r.isSimulated, false);
  assert.match(r.sourceUrl!, /bush-point$/);
});

test('long chatty notes are not quoted', () => {
  const [r] = detectionsToReports([mk('x', 0, { description: 'Un bruit comme un oum son très grave, comme un grognement de chien quand il dort, maintenant des bruits répétés' })], feeds);
  assert.match(r.excerpt, /^Possible orca sounds/);
});

test('activity counts recent whale flags; nearest feed from a beach', () => {
  const now = Date.parse('2026-11-04T16:20:00Z');
  const a = feedActivity([mk('a', 0), mk('m', 5, { source: 'machine' }), mk('old', -200)], now).get(bush.id)!;
  assert.deepEqual([a.whaleHuman, a.whaleMachine], [1, 1]);
  const n = nearestFeed(feeds, 48.0326, -122.6047)!;
  assert.equal(n.feed.slug, 'bush-point');
  assert.ok(n.distanceM < 1000);
});
