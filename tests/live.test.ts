import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  directionFrom, identifiedUnits, isOrca, normalizeAcartia, normalizeAcartiaResponse, parseAcartiaTime, populationFrom, stripObserverNames,
} from '../src/data/providers/acartia.ts';
import { createWaterMask } from '../src/lib/waterMask.ts';
import { followWater, projectAll, projectTrack } from '../src/lib/projection.ts';
import { canSee, rankBeaches, type Beach } from '../src/lib/beachScore.ts';
import { primaryReports } from '../src/lib/reports.ts';
import { placeLabel } from '../src/lib/places.ts';
import { distanceM } from '../src/lib/geo.ts';

const root = new URL('../', import.meta.url);
const raw = JSON.parse(readFileSync(new URL('tests/fixtures/acartia-current.json', root), 'utf8'));
const mask = createWaterMask(
  JSON.parse(readFileSync(new URL('public/geo/water-mask.json', root), 'utf8')),
  new Uint8Array(readFileSync(new URL('public/geo/water-mask.bin', root))),
);
const beaches: Beach[] = JSON.parse(readFileSync(new URL('public/beaches/index.json', root), 'utf8')).beaches;
const all = normalizeAcartiaResponse(raw);
const at = (iso: string) => Date.parse(iso);
const visibleAt = (now: number) => primaryReports(all.filter((r) => Date.parse(r.observedAt) <= now));

// ---- Acartia normalizer --------------------------------------------------

test('Acartia times are UTC without a zone', () => {
  assert.equal(parseAcartiaTime('2026-11-01 19:51:00'), Date.parse('2026-11-01T19:51:00Z'));
});

test('only orcas are kept, and every record is marked real', () => {
  assert.ok(raw.some((r: { type: string }) => r.type === 'Humpback'), 'fixture has non-orca records');
  assert.ok(all.length >= 30);
  assert.ok(all.every((r) => !r.isSimulated && r.id.startsWith('acartia:')));
});

test('observer names never reach the excerpt', () => {
  assert.equal(stripObserverNames('Orcas westbound (Jane Doe)'), 'Orcas westbound');
  assert.equal(stripObserverNames('T37As SB (J. Doe) (ID Jane Roe)'), 'T37As SB');
  assert.ok(all.every((r) => !/\(Observer\)|\(ID /.test(r.excerpt)));
});

test('direction comes only from what the reporter wrote; the latest wins', () => {
  assert.equal(directionFrom('Orcas, including a calf, southbound'), 'S');
  assert.equal(directionFrom('Biggs T46Bs NB quickly'), 'N');
  assert.equal(directionFrom('quickly WNW bound'), 'NW');
  assert.equal(directionFrom('Six orcas including a calf milling'), 'milling');
  assert.equal(directionFrom('trend NW toward Double Bluff after milling/feeding'), 'NW');
  assert.equal(directionFrom('milling, then westbound'), 'W');
  assert.equal(directionFrom('Orca calls audible on Bush Point hydrophone'), 'unknown');
});

test('population and pod only when stated', () => {
  assert.deepEqual(populationFrom('Orca', 'Six orcas including a calf milling'), { population: 'unknown', podLabel: null });
  assert.equal(populationFrom('Orca', 'Biggs T37As, T99s minus T99B SB').population, 'biggs');
  assert.equal(populationFrom('Orca', 'Biggs T37As, T99s minus T99B SB').podLabel, 'T37As, T99s');
  assert.equal(populationFrom('Orca', 'SRKWs on Bush Point hydrophone').population, 'southern-resident');
  assert.deepEqual(populationFrom('Orca', 'J pod passing Lime Kiln'), { population: 'southern-resident', podLabel: 'J pod' });
  assert.deepEqual(identifiedUnits('Biggs T37A4, 37A2, & T99C here'), ['T37', 'T99']);
});

test('reports naming the same animals are linked; anonymous reports never are', () => {
  const t37 = all.filter((r) => /T37/.test(r.excerpt) && r.observedAt.startsWith('2026-11-02'));
  assert.ok(t37.length > 10);
  assert.equal(new Set(t37.map((r) => r.groupId)).size, 1);
  assert.ok(all.filter((r) => identifiedUnits(r.excerpt).length === 0).every((r) => r.groupId === null));
});

test('hydrophone reports are acoustic, with a wide area', () => {
  const r = normalizeAcartia({ created: '2026-11-04 16:20:00', latitude: 48.05, longitude: -122.64, type: 'Orca', data_source_comments: '[Orca Network] SRKWs on Bush Point hydrophone, presumably southbound (X)' })!;
  assert.equal(r.sourceType, 'hydrophone');
  assert.equal(r.locationPrecision, 'acoustic-range');
  assert.equal(r.sourceName, 'Orca Network');
});

test('place labels name the nearest shore', () => {
  assert.equal(placeLabel(48.032, -122.607), 'Off Bush Point');
  assert.match(placeLabel(47.95, -122.35), /of (Mukilteo|Clinton)$/);
});

// ---- water mask, projection ----------------------------------------------

test('water mask knows sea from land', () => {
  assert.equal(mask.isWater(47.33, -122.50), true, 'Dalco Passage');
  assert.equal(mask.isWater(47.44, -122.46), false, 'Vashon Island');
  assert.equal(mask.isWater(48.05, -122.62), true, 'Admiralty Inlet');
});

test('a northbound path in Admiralty Inlet bends with the channel instead of into Admiralty Bay', () => {
  const { path } = followWater(mask, 48.135, -122.6715, 0, 20_000);
  const end = path[path.length - 1];
  assert.ok(end[1] > 48.2, `reaches the strait (lat ${end[1].toFixed(3)})`);
  assert.ok(path.every(([lo, la]) => mask.isWater(la, lo)), 'stays over water');
});

test('southbound T37s/T99s off Mukilteo project toward Possession Point', () => {
  const now = at('2026-11-02T19:00:00Z');
  const tracks = projectAll(visibleAt(now), now, mask);
  const t = tracks.find((x) => x.report.groupId && /T37/.test(x.report.excerpt))!;
  assert.equal(t.kind, 'heading');
  assert.equal(t.basis, 'reported');
  assert.ok(t.path.every(([lo, la]) => mask.isWater(la, lo)));
  const in30 = t.steps.find((s) => s.tPlusMin === 30)!;
  // they were actually reported off Possession Point at 19:29–19:33Z
  const d = distanceM(in30.center[1], in30.center[0], 47.902, -122.381);
  assert.ok(d < 4000, `30-min estimate ${Math.round(d)} m from Possession Point`);
  assert.ok(t.steps[3].radiusM > t.steps[0].radiusM, 'uncertainty grows');
});

test('milling gives a widening area, not a path', () => {
  const r = all.find((x) => x.direction === 'milling')!;
  const t = projectTrack(r, [], Date.parse(r.observedAt) + 20 * 60_000, mask)!;
  assert.equal(t.kind, 'area');
  assert.equal(t.headingDeg, null);
});

test('stale reports are not projected', () => {
  const r = all[0];
  assert.equal(projectTrack(r, [], Date.parse(r.observedAt) + 5 * 3_600_000, mask), null);
});

// ---- beach ranking -------------------------------------------------------

test('a beach cannot see through an island', () => {
  const owen = beaches.find((b) => b.id === 'owen-beach')!;
  assert.equal(canSee(owen, 47.33, -122.50).visible, true, 'Dalco Passage in view');
  assert.equal(canSee(owen, 47.36, -122.47).visible, false, 'behind Vashon');
});

test('northbound T37s at Mutiny Bay: Bush Point comes first, before they arrive', () => {
  const now = at('2026-11-02T22:00:00Z');
  const ranked = rankBeaches(beaches, projectAll(visibleAt(now), now, mask), now);
  assert.equal(ranked[0].beach.id, 'bush-point');
  // they were actually reported off Bush Point at 22:40Z
  const arrival = at('2026-11-02T22:40:00Z');
  assert.ok(ranked[0].start <= arrival && ranked[0].end >= arrival, 'window covers the real pass');
});

// ---- the full archive (/api/v1/sightings) --------------------------------

const archive = JSON.parse(readFileSync(new URL('tests/fixtures/acartia-history-sample.json', root), 'utf8'));
const archived = normalizeAcartiaResponse(archive);

test('archive sample: every orca record parses, including JavaScript-format dates', () => {
  const orcas = archive.filter((r: { type?: string }) => /orca/i.test(r.type ?? ''));
  assert.equal(archived.length, orcas.length);
  assert.ok(archived.every((r) => Number.isFinite(Date.parse(r.observedAt)) && Number.isFinite(r.latitude) && Number.isFinite(r.longitude)));
  assert.equal(parseAcartiaTime('Mon Sep 21 2026 22:23:08 GMT+0000 (Coordinated Universal Time)'), Date.parse('2026-09-21T22:23:08Z'));
});

test('archive types: Bigg’s, Southern Resident, Resident and Offshore', () => {
  assert.equal(populationFrom('Bigg\'s (Transient) Orca', '').population, 'biggs');
  assert.equal(populationFrom('Southern Resident Orca', '').population, 'southern-resident');
  assert.deepEqual(populationFrom('Offshore Orca', ''), { population: 'unknown', podLabel: 'Offshore' });
  assert.equal(populationFrom('Resident Orca', '', 48.5).population, 'southern-resident');
  assert.equal(populationFrom('Resident Orca', '', 50.1).population, 'unknown', 'north of 49°N could be Northern Residents');
});

test('names in the app-submitted format never reach the excerpt', () => {
  assert.equal(stripObserverNames('4 or more Transient Bigg’s Orcas Northbound in Pickering Passage — Reported by: Jane Doe'), '4 or more Transient Bigg’s Orcas Northbound in Pickering Passage');
  assert.equal(stripObserverNames('Edit by Jane Q to correct IDs to Biggs T36s.'), 'Edited to correct IDs to Biggs T36s.');
  assert.ok(archived.every((r) => !/reported by|\(Observer\)|Edit by/i.test(r.excerpt)), 'no credits left in excerpts');
});

test('monthly history counts independent observations by Pacific month', async () => {
  const { aggregateMonthly, monthKey } = await import('../src/lib/history.ts');
  assert.equal(monthKey(Date.parse('2026-11-01T03:00:00Z')), '2026-10', 'evening of Oct 31 in Seattle');
  const monthly = aggregateMonthly(archived);
  const total = monthly.reduce((s, m) => s + m.reportedSightings, 0);
  assert.ok(total > 0 && total <= archived.length);
  assert.ok(monthly.every((m) => !m.isSimulated && /^\d{4}-\d{2}$/.test(m.month)));
});

// Opt-in: ORKIN_LIVE_TESTS=1 ACARTIA_TOKEN=… npm test runs the normalizer over Acartia's whole live archive.
test('live archive normalizes cleanly', { skip: !process.env.ORKIN_LIVE_TESTS || !process.env.ACARTIA_TOKEN }, async () => {
  const res = await fetch('https://acartia.io/api/v1/sightings', { headers: { Authorization: `Bearer ${process.env.ACARTIA_TOKEN}` } });
  assert.equal(res.status, 200, 'token accepted');
  const raw = (await res.json()) as { type?: string }[];
  const out = normalizeAcartiaResponse(raw);
  assert.equal(out.length, raw.filter((r) => isOrca(r as never)).length);
  assert.ok(out.every((r) => Number.isFinite(Date.parse(r.observedAt)) && !/reported by/i.test(r.excerpt)));
});

test('a specific record type outranks words in the comment', () => {
  assert.equal(populationFrom('Bigg\'s (Transient) Orca', 'we can tell Southern Residents from Bigg’s').population, 'biggs');
  assert.deepEqual(populationFrom('Southern Resident Orca', 'J pod off Lime Kiln'), { population: 'southern-resident', podLabel: 'J pod' });
});
