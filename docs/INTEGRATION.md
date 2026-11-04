# Data providers and feeds

Orkin's interface reads data only through the provider interface in `src/data/providers/types.ts`. There are two implementations:

- `liveProvider.ts` (default): real orca reports from **Acartia**. It reads the Orkin Worker's `/api/sightings` when `VITE_ORKIN_API` is set, otherwise Acartia's public, CORS-open `GET https://acartia.io/api/v1/sightings/current`, which returns the past 7 days. Normalization lives in `acartia.ts` and is shared with the Worker.
- `mockProvider.ts` (`?demo`): the simulated week, with a small artificial delay.

## Acartia

- **Access.**
  - `/sightings/current` (7 days) is public.
  - `/sightings` (the whole archive, about 4 MB: around 5,300 records since March 2026, 2,176 of them orcas) needs a token. It answers `401 Unauthorized` without one.
  - To get a token, log in, then go to *Contribute → Your Active Tokens → Create Token*. Send it as `Authorization: Bearer …`.
  - The token belongs in the Worker as a secret (`ACARTIA_TOKEN`), never in the app. The Worker uses it for the archive, which powers real monthly Patterns.
  - Without the Worker, Patterns shows the illustrative year, labelled as such.
  - `/sightings/trusted` currently returns an empty list.
- **Terms.** Use is governed by Acartia's community guidelines and the Creative Commons license on the location data. Orkin credits Acartia and each report's original contributor.
- **Two record formats.**
  - Spotter / Orca Network records have `created` as `YYYY-MM-DD HH:MM:SS` (UTC) and a `[Contributor]` tag in the comment.
  - App-submitted records have `created` as a JavaScript date string, string coordinates, a contributor `profile.name`, and comments ending in "— Reported by: Name".
  - Both are parsed. Usernames and "Reported by" / "Edit by" names are never shown.
- **Record types.** "Orca", "Southern Resident Orca", "Bigg's (Transient) Orca", "Resident Orca" (Southern Resident only south of 49°N), "Offshore Orca" (`unknown`, labelled Offshore), and "Killer whale(…)" variants.
  - A specific type outranks words in the comment.
  - `trusted` takes the values 0, 1 and 2, none of them documented. It is kept in the stored raw record and not mapped to verification.
- **Record shape** (observed Nov 2026; Acartia does not document it): `created` (UTC, no zone), `latitude`, `longitude`, `type` ("Orca", "Southern Resident Orca", "Humpback", …), `no_sighted`, `trusted`, `data_source_entity`, `data_source_comments` ("[Orca Network] Biggs T37As and T99s NB quickly (Observer)"), `entry_id`, `ssemmi_id`.
- **Normalization rules** (`acartia.ts`, tested in `tests/live.test.ts`):
  - Orcas only.
  - Contributor from the `[…]` tag; observer names in trailing parentheses are removed.
  - Direction only from stated words or abbreviations; the last one stated wins; "after milling" is history.
  - Population and pod only when stated (J/K/L pod, SRKW, Bigg's/transient, T-numbers).
  - Hydrophone reports become `acoustic-range` (5 km).
  - Precision: "approximate" text gives `general-area` (3 km); otherwise `approximate` (1 km).
  - Verification: `unverified` unless several contributors report the same observation.
  - Reports that name the same animals (overlapping matrilines or pods, at most 12 h apart) share a `groupId`. Unidentified reports are never linked.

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

## Other candidate sources (not connected directly)

| Source | Likely path | Notes |
|---|---|---|
| The Whale Museum | Partner agreement / export | Historical archive and hotline reports |
| Orcasound | Already reaches Orkin via Acartia (human-heard hydrophone reports); OrcaHello machine detections when a public API exists | Keep machine vs human review explicit; link to live listening |
| Orca Network | Already reaches Orkin via Acartia | Credited on every report |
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

Beach alert rules (`BeachAlertRule` in `src/state/prefs.ts`) live in `localStorage`. While Orkin is open, `useAlertWatcher` checks each outlook. With the Worker deployed, the rules and a Web Push subscription are sent to `/api/subscribe`, and the Worker's cron sends the same notices (`src/lib/alerts.ts`).

The notices follow these rules:
- Notification permission is requested only when a rule is saved.
- One notice per group per beach, at most once every 2 hours.
- None after dark, and quiet hours are respected.
- The wording says "could pass" and "an estimate" and never urges anyone to rush.
