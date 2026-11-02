# Orkin

*Follow their stories through the sea.*

Orkin is a prototype for following orca sightings around the Salish Sea, made for shore-based watchers around Tacoma, Point Defiance, Vashon Island and Seattle. The name blends *orca* and *kin*.

**The Shoreline Window.** Orkin opens on the real view from a public beach (Owen Beach at Point Defiance by default) at the real time of day. Sighting reports sit on the water at their true bearing and distance, a compass ribbon tells you where to look, and you move through the week by dragging the light. **The Living Chart** is an Admiralty-chart-style overview with the full report list, filters and details.

> **Every report, count and detection in Orkin is simulated demo data.** Places, terrain, depths and the sky are real; the sightings are not. No live source is connected (see *Sources* in the app).

## Run it

Requires Node 20+.

```bash
npm install
npm run dev        # http://localhost:5173
```

```bash
npm run build      # type-check + production build
npm test           # astronomy and geodesy tests (USNO reference values)
npm run check:data # every report and every possible group link stays over water
```

No API keys or paid services. All terrain, imagery and chart data the app needs is baked into `public/`. Live OpenFreeMap tiles and AWS Terrain Tiles hillshade are optional extras on the chart; without them it falls back to its baked layers.

URL switches for testing: `?vantage=lincoln-park` (or `point-robinson`, `lime-kiln`), `?nowebgl` (simulate no WebGL), `?offline` (chart without remote tiles), `?demoError` (error state once). `dev/pano.html?t=…&yaw=…&fov=…&v=…` renders the panorama alone.

## What's inside

### Shoreline (front door)
The shoreline is a **painted panorama built from real terrain**, not a 3D scene: one full-screen WebGL 2 shader paints every pixel from ridgelines traced out of the elevation data.

- **Real ridgelines.** `scripts/build-panorama.mjs` casts a ray every 0.025° of bearing from the vantage out to 300 km over USGS 3DEP elevation (near and mid tiers) and a 150–200 km far tier, with Earth curvature and refraction. Land along each ray is binned into nine distance bands, each keeping its ridge angle, where it meets the water, the hillside's surface normal, and whether the orthoimagery reads as forest or built-up. That is how Vashon, Maury, the Kitsap shore, the Olympics and Mount Rainier appear where they really are.
- **Painted, with a few declared liberties.** Distant ridges (beyond about 2 km) are drawn up to 1.6× taller than life, as panorama painters do; bearings and everything on the water are exact. Conifer crowns are added along forested ridgelines (the DEM is bare earth), and the hillside light comes from the real terrain normal and the real sun.
- **Real light, illustrative weather.** The sun and moon (with its phase) are positioned from tested algorithms (NOAA solar, Meeus lunar). Palettes follow the solar altitude from noon through golden hour, blue hour and night. The week's weather (fog mornings, an overcast day, a clear one, broken cloud) is an **illustrative sequence**, labelled as such next to the time.
- **Water that behaves.** The calm Sound mirrors the land and sky beyond each point, broken by ripples near you and by breeze lanes further out. It has a glitter path under the sun or moon, mist banks that pool against the shores, and at night the town lights from built-up shoreline with their reflections.
- **A little life.** The Point Defiance–Tahlequah ferry crosses between the real terminals on an **illustrative schedule** (not the WSF timetable), with lit windows after dark. A few gulls loaf about off the beach by day.
- **Reports in the view.** Restrained pins and soft painted washes on the water, sized to each report's location uncertainty. A compass ribbon summarizes them, for example *"3 reports · N · 1–2 km · 22 min ago"*, and a generated headline tells the story relative to where you stand.
- **Drag the light.** A thin time ribbon colored by the real sky over the week. It works with a pointer or the keyboard, and has play/pause and *Back to now*.
- **Story sheet.** A paper-and-ink sheet with the excerpt, facts, distance and direction from you, the group's week, and **Kin**: pod and family context with illustrated fin and saddle portraits.
- **Binoculars.** *Look through binoculars* turns and zooms to the report and paints a clearly labeled **artistic impression**: a pod sized to the report surfacing in a staggered rhythm (blows, backs, tall male and swept female fins, white water and broken reflections). Orcas are never drawn anywhere except the reported location, and only in this labeled mode.
- **Four vantages.** Owen Beach, Point Robinson, Lincoln Park and Lime Kiln Point, chosen with a picker.
- **Light to run.** About 1.5 MB of baked profile per vantage and no 3D engine. Resolution is capped, rendering pauses when the tab is hidden or another view is open, and reduced-motion users get still frames.

### Chart (the Living Chart)
- Paper, sepia relief, and **watercolor depth washes baked from real bathymetry**. It has engraved isobaths (10–200 m), land contours, sparse soundings, an ink coastline with classic offset waterlines, serif labels and a compass rose.
- Group journeys are **drawn in ink** as new sightings appear during playback. They are dashed and labeled as links between observations, not routes.
- Everything from the data view is kept: filters, an empty state, deduplication (*"18 reports · 15 independent observations"*), full report detail, bookmarks and simulated new reports. If tiles fail it shows an offline chart; without WebGL, a simplified SVG map plus the list.

### Patterns · Listening · Sources
These pages are restyled on paper. **Patterns** shows a year of illustrative data, with a palette checked for color-vision deficiency on the paper surface. **Listening** has simulated hydrophones and an opt-in synthetic ambient sound. **Sources** is an honest overview: every real organization is *Not connected*.

## Data and assets (all public domain or open license)

| What | Source | License | Where |
|---|---|---|---|
| Elevation (US) | USGS 3D Elevation Program, 1/3 arc-second DEM (COGs on AWS) | Public domain | `data/shoreline/*-height.png` → `public/shoreline/*/panorama.bin` |
| Orthoimagery (US) | USGS The National Map *USGS Imagery Only* (NAIP-based), used to classify forest and built-up land | Public domain | `data/shoreline/*-image.jpg` |
| Elevation outside the US, bathymetry | AWS Terrain Tiles (Mapzen; SRTM, GMTED, ETOPO1, NOAA, CDEM…) | Open, attribution | `data/salish-relief.*`, `public/chart/*` |
| Coastline / sea mask | © OpenStreetMap contributors (via OpenFreeMap / OpenMapTiles) | ODbL | `src/data/offline/salish-water.json`, chart layers |
| Chart base tiles (optional, live) | OpenFreeMap, © OpenMapTiles, © OSM | ODbL / free | runtime |
| Fonts | Cormorant Garamond, Inter (via Fontsource) | SIL OFL | npm |

Approximations, flagged where they occur: sea cells without source bathymetry are inpainted from neighboring depths (`data/salish-relief.json`). Canadian land has no public-domain imagery, so it is colored by elevation. Terrain beyond about 18 km is coarse.

**Re-baking** (needs network once): `npm run bake:shoreline [vantageId]` then `npm run build:panorama [vantageId]`, plus `npm run build:relief` and `npm run build:chart`. Vantages are configured in `src/data/vantages.json`.


## Design notes

- **Experience first, data one click away.** The shoreline answers the shore-watcher's question ("is anything out there, and where should I look?"). The chart holds everything else.
- **Honest by construction.** Every record has `isSimulated`. There is a persistent *Demo data* badge and "demo time" labels, simulated source names and references, and an *Artistic impression* label on every orca rendering. The app never shows a live position.
- **No invented geography.** Terrain, coastlines and depths come from public datasets, and approximations are documented. `npm run check:data` verifies report positions and every possible group link over water.
- **Typography.** Cormorant Garamond for the editorial voice, Inter for data. Paper (#f1ebdf) and ink (#1c2330) on the chart and pages. Ivory type over the scene, with soft scrims for legibility.

## Limitations

- All sightings, history and detections are simulated, and the demo clock is fixed (Sat Oct 24 2026, 4:40 PM PDT).
- The panorama is an illustration of real geography, not a photograph. Distant ridges are drawn up to 1.6× taller than life. Trees are inferred from imagery, and land within a few metres of the viewer is simplified. Canadian land has no public-domain imagery, so it gets no forest or lights.
- Weather is an illustrative sequence for the demo week, not observed.
- I only tested in headless software rendering, which exercises the same WebGL 2 shader but can't measure GPU frame rate. The resolution is capped and rendering pauses when hidden, but expect to tune it on real phones.
- Alerts are in-page "Demo alert" messages only. Baked assets total about 18 MB and are lazy-loaded per vantage.

See [`docs/INTEGRATION.md`](docs/INTEGRATION.md) for replacing the mock provider with authorized feeds.
