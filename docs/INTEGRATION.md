# Replacing the mock provider with authorized feeds

Orkin's interface reads data only through the provider interface in `src/data/providers/types.ts`. Today the only implementation is `mockProvider.ts`, which serves simulated records with a small artificial delay. This note describes what a real adapter would need.

## The contract

```ts
interface SightingsProvider {
  info: { id; name; kind: 'partner-feed' | 'public-api' | 'simulated'; attribution };
  listSightings(query: { since: string; until: string }, signal?): Promise<SightingReport[]>;
  listMonthlyHistory(signal?): Promise<MonthlyRecord[]>;
  listStations(signal?): Promise<ListeningStation[]>;
}
```

Each adapter normalizes its source into `SightingReport` (see `src/data/types.ts`) and must:

- Keep the source's own identifier in `sourceReference`, plus `sourceName` and `sourceType`. Never drop provenance.
- Provide both `observedAt` and `reportedAt` with time zone offsets. Late posts matter.
- Map the source's location quality onto `locationPrecision` and `precisionRadiusM`. Never invent precision.
- Use `population: 'unknown'` and `podLabel: null` unless the source states them.
- Map verification onto Orkin's plain labels (`confirmed`, `corroborated`, `unverified`, `machine-flagged`) using documented rules, not scores.
- Set `isSimulated` to `false` only for real data. The type currently pins it to `true`, so a real adapter has to widen that type on purpose.

## What a live adapter needs before any code

1. **Permission.** A data-sharing agreement or approved API access, covering automated collection, display, retention and attribution. Public visibility is not permission.
2. **Terms review.** Rate limits, caching rules, takedown and correction handling, and privacy (observer names, exact home locations).
3. **Attribution.** How the partner wants to be credited and linked.
4. **Update model.** Polling interval, webhooks, or a delayed or aggregated feed for sensitive data.

## Candidate sources (none connected)

| Source | Likely path | Notes |
|---|---|---|
| The Whale Museum | Partner agreement / export | Historical archive and hotline reports |
| Orcasound | Published or partner-approved detection data | Keep machine vs human review explicit; link to live listening |
| Orca Network | Permission to ingest compiled reports | Preserve links back to original reports |
| Ocean Wise | Partner agreement | Possibly delayed or aggregated data for public display |
| Reddit | Official Data API only, under its terms | Reviewed use case; respect community rules; no scraping |
| Facebook groups | Not planned | No automated collection; invite direct submissions with consent instead |
| Operators / research teams | Individual agreements | Each one is its own adapter |

## Deduplication and grouping in production

- **Reposts.** Cluster reports that describe the same observation (same time ± a few minutes, nearby position, explicit "shared from" links) under one `duplicateClusterId`. Keep every original. Counts show "N reports · M independent observations".
- **Groups.** Assign `groupId` only from explicit evidence: a naturalist or researcher identification, or an operator linking reports. Do not cluster by proximity alone, and never connect unrelated whales or average coordinates across groups.
- **Routes.** Inferred trails use `src/lib/routing.ts` (a mid-channel waypoint graph). `npm run check:data` verifies that routes stay over water. Extend the waypoint graph if new regions are added.

## Wiring a new provider

1. Implement `SightingsProvider` in `src/data/providers/<name>.ts`.
2. Validate and normalize responses (for example with a schema library) and reject records without provenance.
3. Swap the export used in `src/state/store.tsx` (`provider`), or compose several providers and merge their results with deduplication.
4. Update the *Sources* view: move the source to "Connected" only when it is genuinely live, and keep the demo dataset clearly separated.
5. Replace the fixed demo clock (`src/lib/time.ts`) with real time, and keep "time since observation" honest about posting delays.

## Shoreline vantages and real data

The Shoreline view needs no data feed beyond reports, but each report needs reliable coordinates and a location uncertainty. Bearing and distance from the vantage (`src/lib/geo.ts`), the compass ribbon and the soft areas all come from `latitude`, `longitude` and `precisionRadiusM`. A live adapter must never round or invent precision. If a source gives only a place name, map it to an area with a large radius.

New vantages are added in `src/data/vantages.json` and baked with `npm run bake:shoreline <id>` then `npm run build:panorama <id>` (USGS 3DEP and USGS orthoimagery, both public domain). Vantages should be public shorelines with legal access.

## Alerts

Alert rules are currently stored in `localStorage` and shown only as in-page "Demo alert" messages. Real alerts would need a server, explicit user consent, a notification permission request at the moment it's needed, quiet hours, and wording that never urges people to rush to a location.
