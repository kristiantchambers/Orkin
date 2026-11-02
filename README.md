# Orkin

*Follow their stories through the sea.*

Orkin is an interactive prototype for exploring orca sightings across the Salish Sea, with a focus on shore-based watching around Tacoma, Point Defiance, Vashon Island and Seattle. Its name blends *orca* and *kin*.

It opens on a moonlit 3D view of the Salish Sea built from real elevation, depth and coastline data. Sighting reports glow on the water, observations of the same group are joined by flowing trails, and pressing play lets the week unfold. Tap a light to read its story. The detailed map, filters and full report data are always one click away under **Map & data**.

> **Every report, count and detection in Orkin is simulated demo data.** No live source is connected. See the *Sources* view in the app.

## Run it

Requires Node 20+.

```bash
npm install
npm run dev        # http://localhost:5173
```

Other scripts:

```bash
npm run build      # type-check + production build (dist/)
npm run preview    # serve the production build
npm run check:data # validate the simulated dataset (positions and trails over water, ids, timestamps)
```

No API keys or paid services are needed. Live basemap tiles (OpenFreeMap) and hillshade tiles (AWS Terrain Tiles) load when online. The 3D sea and the map's offline fallback use data files baked into the repo.

Useful URL switches for testing: `?mode=map` (open in Map & data), `?offline` (force the offline map), `?nowebgl` (simulate no WebGL), `?demoError` (show the error state once).

## What's inside

**Explore: Sea** (default)
- A Three.js night diorama of the Salish Sea: real terrain and bathymetry (vertical relief exaggerated), OSM coastline, moonlit snow on the Olympics, warm town lights, and a breathing sea-glass shoreline.
- Reports appear as beacons. Shape shows verification (sphere with halo = confirmed, sphere = corroborated, ring = single report, wire diamond = machine-flagged). Brightness and pillar height show how recent a report is. Color shows population, always alongside a text label. Approximate locations are drawn as dashed areas, not points.
- Dashed trails connect only observations that the data explicitly links to the same group. They are routed along mid-channel waypoints so they never cross land, and they are labeled as links between observations, not swimming routes.
- Place chips fly the camera to Tacoma, Dalco Passage, Vashon, Seattle, Admiralty Inlet or the San Juans. A calm generated summary describes the active data, and interpretations are labeled as such.
- Story cards: excerpt, time, pod, count, direction and verification, with Earlier/Later stepping through a group's observations.
- **Be there**: a sea-level Three.js scene with a Gerstner ocean, night sky, moon glitter, bioluminescent ripples, and a procedural orca pod sized to the report that surfaces and blows. It is clearly labeled as an artistic impression.
- A timeline with play/pause, scrubbing, adjustable speed and *Return to latest*, on a fixed demo clock (Sat Oct 24 2026, 4:40 PM PDT, America/Los_Angeles). Reports bloom in as playback reaches their observation time.
- *Simulate a report* inserts a predefined demo report and can trigger an in-page **Demo alert**.

**Explore: Map & data**
- A MapLibre map with a custom midnight style, hillshade, a legend, and color-independent markers. Selection syncs across the map, report list and timeline.
- Filters: time window, region, population, verification, source type and bookmarked. Each has a reset and a helpful empty state.
- Full report detail: observed vs reported time (late posts are flagged), time since observation, population, pod, count, direction, verification, location precision, source and reference, excerpt, possible duplicates and related reports.
- Deduplication is visible: "18 reports · 15 independent observations"; reposts are linked, never merged.
- Fallbacks: if tiles fail, an offline map draws a cached OSM water outline. Without WebGL, a simplified SVG map and the full list still work.

**Patterns**: twelve months of separate, illustrative data. It includes a monthly chart, a region comparison and a seasonal heatmap, with a population toggle and linked month/region selection. Each chart has a table view, and the page explains why counts reflect observer effort rather than whale numbers.

**Listening**: simulated hydrophone stations with generated spectrograms and detection histories. Detections are marked as machine-flagged or human-reviewed. A synthetic ambient sound plays only on request, is labeled as not a recording, and contains no orca sounds. There is also a link to Orcasound for real listening.

**Sources**: an honest connection overview. Every real organization is *Not connected*, and each also shows whether it is a *Potential integration* and whether it *Requires access review*. The page also notes that public visibility is not the same as permission.

**Saved** (stored on this device): a home region, bookmarks and sample alert rules. There are no accounts, no notification permission requests and no background notifications.

## Design decisions

- **Experience first, data on demand.** The 3D sea is the front door. The dense map, filters and detail live under *Map & data*, which stays in sync with it.
- **Honest by construction.** `isSimulated` sits on every record. A persistent *Demo data* badge, "demo time" labels, simulated source names and references, and artistic-impression captions keep the status clear. Nothing is ever labeled live.
- **No invented geography.** Coastline, terrain and depth come from public datasets. Where the depth source had gaps (mostly Canadian waters), depths are inpainted from neighboring measurements and flagged as approximate in `public/data/salish-relief.json`. `npm run check:data` verifies that every report position and every possible trail between a group's reports lies over water.
- **Performance and comfort.** The intro/pages and the diorama are separate WebGL scenes, and only the visible one renders. Device pixel ratio and pixel count are capped. Rendering pauses when the tab is hidden. With `prefers-reduced-motion`, scenes render still frames and camera moves are instant.
- **Type:** Cormorant Garamond for editorial headings, Inter for data and controls. Chart colors were checked for color-vision deficiency and contrast against the dark surface.

## Project layout

```
src/
  data/            types, geography, sources, provider interface, mock provider
    mock/          simulated sightings, 12-month history, hydrophone stations
    offline/       cached OSM water outline (offline map + data checks)
  lib/             time (demo clock), labels, reports (filters, dedupe, summary), routing
  scene/           Three.js: OceanScene (sea level + orcas), Diorama (3D relief), shaders
  state/           store (reducer + context), local preferences
  views/           explore (Sea, Map & data), patterns, listening, sources
public/data/       baked relief texture (height + sea mask) and metadata
scripts/           data checks and the bake scripts for relief and coastline
docs/INTEGRATION.md
```

## Limitations

- All sightings, history and detections are simulated. The demo clock is fixed.
- Pod and matriline names (J pod, L pod, T49As…) follow real conventions, but the reports about them are invented.
- Relief is exaggerated vertically, and some depths are approximated (see above). Neither is suitable for navigation.
- Inferred trails use a coarse mid-channel waypoint graph, so they show order and association, not paths.
- Alerts are in-page demo messages only.
- Live basemap and hillshade tiles need a network connection. The Sea view and the offline map do not.

## Future integrations

See [`docs/INTEGRATION.md`](docs/INTEGRATION.md) for what it would take to replace the mock provider with authorized feeds.

## Credits

- Basemap: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://www.openmaptiles.org/), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- Elevation and bathymetry: [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen; SRTM, GMTED, ETOPO1, NOAA and others).
- Ocean-rendering ideas (wave-spectrum ocean, lofted whale body posed in the vertex shader, physically inspired night sky) were inspired by Dan Greenheck's [Tidewater](https://github.com/dgreenheck/tidewater) (MIT). Orkin's implementation is independent and written for Three.js/WebGL.
- Built with React, Vite, Three.js, MapLibre GL and Recharts.
