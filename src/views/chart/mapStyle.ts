import type { StyleSpecification } from 'maplibre-gl';

/**
 * The Living Chart: an Admiralty-chart-inspired style on paper.
 * Watercolour depth washes, isobaths, contours and soundings are baked from
 * real elevation/bathymetry (scripts/build-chart.mjs); roads and labels come
 * from OpenFreeMap vector tiles; relief shading from AWS Terrain Tiles.
 */
export const TILE_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';
const CHART_ATTRIBUTION = 'Depths &amp; relief: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles</a> (Mapzen), coastline © OSM — illustrative, not for navigation';

export const PAPER = '#f1ebdf';
export const INK = '#1f2a37';
export const SEA_INK = '#3f6578';
const BBOX = [-123.45, 47.15, -122.15, 48.85] as const;

function chartLayers(base: string): StyleSpecification['layers'] {
  return [
    {
      id: 'wash', type: 'raster', source: 'wash',
      paint: { 'raster-opacity': 0.96, 'raster-fade-duration': 0, 'raster-resampling': 'linear' },
    },
    {
      id: 'contours', type: 'line', source: 'contours',
      paint: {
        'line-color': '#8f7c5f',
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0.18, 11, 0.38],
        'line-width': ['case', ['==', ['%', ['get', 'value'], 500], 0], 0.8, 0.45],
      },
    },
    {
      id: 'isobaths', type: 'line', source: 'isobaths',
      paint: {
        'line-color': SEA_INK,
        'line-opacity': ['match', ['get', 'value'], 10, 0.35, 20, 0.4, 0.5],
        'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.4, 12, 0.9],
        'line-dasharray': ['match', ['get', 'value'], 10, ['literal', [1, 2]], 20, ['literal', [3, 2]], ['literal', [1, 0]]],
      },
    },
    // classic chart waterlines: parallel strokes following the coast
    ...[3, 6, 10].map((off, i) => ({
      id: `waterline-${i}`, type: 'line' as const, source: 'coast',
      minzoom: 8.5,
      paint: { 'line-color': SEA_INK, 'line-opacity': 0.28 - i * 0.07, 'line-width': 0.6, 'line-offset': off },
    })),
    {
      id: 'coast', type: 'line', source: 'coast',
      paint: { 'line-color': INK, 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.7, 12, 1.4] },
    },
    {
      id: 'soundings', type: 'symbol', source: 'soundings',
      minzoom: 8.8,
      filter: ['<', ['get', 'rank'], ['interpolate', ['linear'], ['zoom'], 8.8, 0.18, 10, 0.45, 11.5, 1]],
      layout: {
        'text-field': ['to-string', ['get', 'd']],
        'text-font': ['Noto Sans Italic'],
        'text-size': 10,
        'text-allow-overlap': false,
      },
      paint: { 'text-color': SEA_INK, 'text-opacity': 0.75 },
    },
  ].map((l) => ({ ...l, metadata: { base } })) as StyleSpecification['layers'];
}

export function buildMapStyle(): StyleSpecification {
  const base = `${import.meta.env.BASE_URL}chart/`;
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {
      openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: TILE_ATTRIBUTION },
      'relief-dem': {
        type: 'raster-dem',
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: 12,
        attribution: CHART_ATTRIBUTION,
      },
      ...chartSources(base),
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': PAPER } },
      {
        id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water',
        filter: ['!=', ['get', 'brunnel'], 'tunnel'],
        paint: { 'fill-color': '#c9dcdf', 'fill-antialias': false },
      },
      {
        id: 'hillshade', type: 'hillshade', source: 'relief-dem',
        paint: {
          'hillshade-exaggeration': 0.32,
          'hillshade-shadow-color': 'rgba(92, 74, 50, 0.55)',
          'hillshade-highlight-color': 'rgba(255, 251, 240, 0.6)',
          'hillshade-accent-color': 'rgba(92, 74, 50, 0.25)',
          'hillshade-illumination-direction': 315,
        },
      },
      {
        id: 'roads', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 8,
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
        paint: { 'line-color': '#b3a386', 'line-opacity': 0.5, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.4, 13, 1.2] },
      },
      {
        id: 'ferry', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 8.5,
        filter: ['==', ['get', 'class'], 'ferry'],
        paint: { 'line-color': SEA_INK, 'line-opacity': 0.35, 'line-width': 0.7, 'line-dasharray': [4, 3] },
      },
      {
        id: 'boundary-country', type: 'line', source: 'openmaptiles', 'source-layer': 'boundary',
        filter: ['==', ['get', 'admin_level'], 2],
        paint: { 'line-color': '#8a5a3a', 'line-opacity': 0.45, 'line-width': 1, 'line-dasharray': [5, 2, 1, 2] },
      },
      ...chartLayers(base),
      {
        id: 'place-town', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 9.5,
        filter: ['in', ['get', 'class'], ['literal', ['town', 'village']]],
        layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 10.5, 'text-letter-spacing': 0.06 },
        paint: { 'text-color': '#5b5246', 'text-halo-color': PAPER, 'text-halo-width': 1.4 },
      },
    ],
  };
}

function chartSources(base: string): StyleSpecification['sources'] {
  return {
    wash: {
      type: 'image',
      url: `${base}wash.png`,
      coordinates: [[BBOX[0], BBOX[3]], [BBOX[2], BBOX[3]], [BBOX[2], BBOX[1]], [BBOX[0], BBOX[1]]],
    },
    isobaths: { type: 'geojson', data: `${base}isobaths.json` },
    contours: { type: 'geojson', data: `${base}contours.json` },
    coast: { type: 'geojson', data: `${base}coast.json`, attribution: CHART_ATTRIBUTION },
    soundings: { type: 'geojson', data: `${base}soundings.json` },
  };
}

/** Offline: the same baked cartography without remote tiles. */
export function buildOfflineStyle(): StyleSpecification {
  const base = `${import.meta.env.BASE_URL}chart/`;
  const layers = chartLayers(base).filter((l) => l.id !== 'soundings');
  return {
    version: 8,
    sources: chartSources(base),
    layers: [{ id: 'background', type: 'background', paint: { 'background-color': PAPER } }, ...layers],
  };
}

/** Population inks: colour is never the only cue (markers carry a letter). */
export const POP_COLORS = { 'southern-resident': '#2f7f78', biggs: '#5e4aa6', unknown: '#6d6a63' } as const;
