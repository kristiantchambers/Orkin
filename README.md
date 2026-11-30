# Orkin

*Follow their stories through the sea.*

Orkin tells shore-based watchers around the Salish Sea three things: **are orcas around, which way are they heading, and which beach should I go to, and where do I look?** The name blends *orca* and *kin*.

> **Live demo:** [Open interactive preview (`?demo`)](https://kristiantchambers.github.io/Orkin/?demo) with the simulated Salish Sea week, or [open live feeds](https://kristiantchambers.github.io/Orkin/).

> **Live data.** Orca reports come from [Acartia](https://acartia.io), the Salish Sea cetacean data cooperative, which pools Orca Network, Orcasound, Whale Alert and other reporters. "Where to go" windows are **Orkin's own estimates** from those reports, labelled as such everywhere. Add `?demo` for the original simulated week and its fixed clock.

## Preview

![Orkin Now — Live map, projected stretch of water, and ranked beach outlook](docs/screenshots/orkin-now-desktop.png)

| Beach Skyline & Bearing Guide | Living Chart (Bathymetry & Deduplication) |
|---|---|
| ![Orkin Beaches — Elevation skyline and bearing landmarks](docs/screenshots/orkin-beach-desktop.png) | ![Orkin Living Chart — Watercolor bathymetry and independent observations](docs/screenshots/orkin-chart-desktop.png) |

## Run it

Requires Node 20+.

```bash
npm install
npm run dev        # http://localhost:5173  (live reports)
                   # http://localhost:5173/?demo  (simulated week)
```

```bash
npm run build      # type-check + production build (installable PWA)
npm test           # normalizer, projection, beach ranking, push crypto, astronomy, geodesy
npm run check:data # simulated reports and links over water; beaches at the water's edge
npm run build:sightlines  # re-bake beach skylines + water mask from data/ (offline)
```

No API keys are needed for the app. It reads Acartia's public feed directly. The optional **Orkin Worker** (`worker/`, Cloudflare) caches the feed, holds an Acartia token and sends **push alerts** when the app is closed. See [`worker/README.md`](worker/README.md).

URL switches: `?demo` (simulated data, fixed clock), `?vantage=<id>` (panorama beach), `?nowebgl`, `?offline`, `?demoError` (demo only).

## What's inside

### Now (front door)
- **A live headline.** For example: *"Bigg's killer whales (T37As, T99s) northbound, 2.5 km S of Admiralty Head, 12 min ago."* It shows when the feed last updated.
- **The map.** Recent reports fade with age. Each report with a stated or tracked heading gets a **projected stretch of water**, the water the group could reach now, in 30 minutes, in 1 hour and in 2 hours. Beaches are coloured by their outlook.
- **Where to go.** Beaches are ranked by whether the group could pass within view in the next two hours. Each card gives a window ("2:30–4:15 PM"), the distance, and where to look in landmark terms ("just left of Port Ludlow, about 2 km out"). With location on, beaches are sorted by distance from you.

### How the estimate works (`src/lib/projection.ts`, `src/lib/beachScore.ts`)
- **Heading.** Taken only from what the reporter wrote (*southbound*, *NB quickly*, *WNW bound*), or from the group's last two reports. Milling or no direction gives a widening area, not a path.
- **Pace.** A typical range per population (Southern Residents 5–10 km/h, Bigg's 3–11 km/h), adjusted for words like *quickly* or *slowly*. The range is shown in the UI as an assumption.
- **Path.** Dead reckoning that **follows the water**. At each step it keeps the heading where it can and bends with the channel, preferring open water over bays (a water mask baked from the relief data).
- **Visibility.** Each beach has a baked distance to the first land for every degree of bearing. A spot counts as visible if it is within about 6 km (about 3 km for a "likely") and nothing blocks the sightline. Islands do.
- **Tested against real passes.** On Nov 2, 2026, T37As and T99s were reported northbound off Mutiny Bay. Orkin's estimate put Bush Point first, with a window of 2:30–4:15 PM. They were reported off Bush Point at 2:40 PM (`tests/live.test.ts`).

### Beaches
- **21 public shore access points**, from Titlow to San Juan County Park (`src/data/beaches.json`).
- **A landmark strip.** A thin SVG skyline drawn from real elevation data, with named shores, islands and peaks at their true bearings, and the reports and estimates marked on the water. It is drawn 5× taller than life; bearings are exact.
- **"I'm at a beach"** uses geolocation to pick the beach you're on. **"Point my phone"** uses the compass (with iOS permission and magnetic declination handled) to show a big arrow: *Turn 20° left*.
- **"Painted view from here"** opens the original WebGL panorama for the four beaches that have it. It is kept as a secondary mode.

### Alerts
- **Beach rules.** For example: "tell me when orcas could pass Bush Point or Point Wilson", with a population filter, likely-only or possible-too, and quiet hours.
- **Calm notices.** One per group per beach, never more than once every 2 hours, never for a window after dark. The wording never urges anyone to rush.
- **When they arrive.** In the app while it is open. With the Worker, through Web Push when it is closed.

### Phone-first PWA
- A bottom tab bar (Now · Beaches · Alerts · More), an installable manifest and icons.
- A service worker caches the shell and baked geodata so the strip works offline at the beach. It never caches live reports.

### Data handling (`src/data/providers/acartia.ts`)
- **Orcas only, with provenance.** Only orca records are kept. Each keeps its contributor (e.g. Orca Network) and Acartia reference.
- **No names.** Observer names are stripped.
- **Nothing invented.**
  - Population and pod are set only when stated (J/K/L pod, SRKW, Bigg's T-numbers).
  - Hydrophone reports are marked acoustic, with a wide area.
  - Reports are linked into one group **only when reporters name the same animals**, never by proximity.

### Chart (the Living Chart)
- Paper, sepia relief, and **watercolor depth washes baked from real bathymetry**. It has engraved isobaths (10–200 m), land contours, sparse soundings, an ink coastline with classic offset waterlines, serif labels and a compass rose.
- Group journeys are **drawn in ink** as new sightings appear during playback. They are dashed and labeled as links between observations, not routes.
- Everything from the data view is kept: filters, an empty state, deduplication (*"18 reports · 15 independent observations"*), full report detail, bookmarks and simulated new reports. If tiles fail it shows an offline chart; without WebGL, a simplified SVG map plus the list.

### Patterns · Listening · Sources
These pages are restyled on paper. **Patterns** shows a year of illustrative data, with a palette checked for color-vision deficiency on the paper surface. **Listening** has simulated hydrophones and an opt-in synthetic ambient sound. **Sources** shows what is really connected (Acartia, and Orca Network and Orcasound through it) and what is not.

## Data and assets (all public domain or open license)

| What | Source | License | Where |
|---|---|---|---|
| Elevation (US) | USGS 3D Elevation Program, 1/3 arc-second DEM (COGs on AWS) | Public domain | `data/shoreline/*-height.png` → `public/shoreline/*/panorama.bin` |
| Orthoimagery (US) | USGS The National Map *USGS Imagery Only* (NAIP-based), used to classify forest and built-up land | Public domain | `data/shoreline/*-image.jpg` |
| Elevation outside the US, bathymetry | AWS Terrain Tiles (Mapzen; SRTM, GMTED, ETOPO1, NOAA, CDEM…) | Open, attribution | `data/salish-relief.*`, `public/chart/*` |
| Coastline / sea mask | © OpenStreetMap contributors (via OpenFreeMap / OpenMapTiles) | ODbL | `src/data/offline/salish-water.json`, chart layers |
| Chart base tiles (optional, live) | OpenFreeMap, © OpenMapTiles, © OSM | ODbL / free | runtime |
| Orca sightings (live) | Acartia data cooperative (Orca Network, Orcasound, Whale Alert, …) | Creative Commons, per Acartia's community guidelines | runtime; `tests/fixtures/acartia-current.json` (observer names removed) |
| Beach skylines, water mask | Derived from the relief data above | as above | `public/beaches/*`, `public/geo/*` (`npm run build:sightlines`) |
| Fonts | Cormorant Garamond, Inter (via Fontsource) | SIL OFL | npm |

Approximations, flagged where they occur: sea cells without source bathymetry are inpainted from neighboring depths (`data/salish-relief.json`). Canadian land has no public-domain imagery, so it is colored by elevation. Terrain beyond about 18 km is coarse.

**Re-baking** (needs network once): `npm run bake:shoreline [vantageId]` then `npm run build:panorama [vantageId]`, plus `npm run build:relief` and `npm run build:chart`. Vantages are configured in `src/data/vantages.json`.


## Design notes

- **Answer the decision, not the scenery.** The front door answers "is it worth going, where, and when?"; the beach view answers "where do I look?". The chart holds everything else.
- **Honest by construction.** Real reports are shown as reported, with their age, source and precision. Every projection is labelled an estimate with its assumptions. Every record has `isSimulated`; demo mode keeps its *Demo data* badge and labels. Orca renderings in the panorama stay labelled *Artistic impression*.
- **No invented geography.** Terrain, coastlines and depths come from public datasets, and approximations are documented. `npm run check:data` verifies simulated report positions, every possible group link over water, and that every beach sits at the water's edge with open water in view.
- **Typography.** Cormorant Garamond for the editorial voice, Inter for data. Paper (#f1ebdf) and ink (#1c2330) on the chart and pages. Ivory type over the scene, with soft scrims for legibility.

## Limitations

- "Where to go" is an estimate. Whales turn, forage, split up and go quiet; a window is a reason to look, not a promise.
- Acartia records give a position and free text. Direction and identity are parsed from the text, so unusual phrasing can be missed (Orkin then shows no heading rather than guessing).
- Patterns and Listening still use illustrative data; demo mode (`?demo`) keeps the fixed clock (Sat Oct 24 2026, 4:40 PM PDT) and simulated week.
- The water mask and skylines come from ~190 m relief cells: very narrow passages (e.g. Deception Pass) are coarse.
- The panorama is an illustration of real geography, not a photograph. Distant ridges are drawn up to 1.6× taller than life. Trees are inferred from imagery, and land within a few metres of the viewer is simplified. Canadian land has no public-domain imagery, so it gets no forest or lights.
- The panorama's weather is an illustrative sequence, not observed.
- I only tested in headless software rendering, which exercises the same WebGL 2 shader but can't measure GPU frame rate. The resolution is capped and rendering pauses when hidden, but expect to tune it on real phones.
- Push alerts need the Worker deployed (Cloudflare account, D1, VAPID keys); without it alerts fire only while Orkin is open.

See [`docs/INTEGRATION.md`](docs/INTEGRATION.md) for the provider contract and adding more feeds.
