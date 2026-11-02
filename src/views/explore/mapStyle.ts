import type maplibregl from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';

/**
 * Midnight style over OpenFreeMap vector tiles (OpenMapTiles schema).
 * Free, no API key. Attribution is shown in the map's attribution control.
 */
export const TILE_ATTRIBUTION =
  '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';

const LAND = '#070e1a';
const WATER = '#113452';
const LABEL = '#c6d3df';
const HALO = '#050b16';

export function buildMapStyle(): StyleSpecification {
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
        attribution: '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener">Terrain Tiles</a>',
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': LAND } },
      {
        id: 'landcover', type: 'fill', source: 'openmaptiles', 'source-layer': 'landcover',
        filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass', 'farmland']]],
        paint: { 'fill-color': '#0a1422', 'fill-opacity': 0.8 },
      },
      {
        id: 'hillshade', type: 'hillshade', source: 'relief-dem',
        paint: {
          'hillshade-exaggeration': 0.45,
          'hillshade-shadow-color': '#02050c',
          'hillshade-highlight-color': 'rgba(150, 175, 215, 0.22)',
          'hillshade-accent-color': '#060c18',
          'hillshade-illumination-direction': 315,
        },
      },
      { id: 'park', type: 'fill', source: 'openmaptiles', 'source-layer': 'park', paint: { 'fill-color': '#0b1727', 'fill-opacity': 0.8 } },
      {
        id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water',
        filter: ['!=', ['get', 'brunnel'], 'tunnel'],
        paint: {
          'fill-color': ['interpolate', ['linear'], ['zoom'], 7, '#0f2f4a', 12, WATER],
          'fill-antialias': true,
        },
      },
      {
        id: 'waterway', type: 'line', source: 'openmaptiles', 'source-layer': 'waterway', minzoom: 9,
        paint: { 'line-color': '#123049', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.5, 14, 2] },
      },
      {
        id: 'roads-major', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation',
        filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
        paint: { 'line-color': 'rgba(190, 205, 225, 0.09)', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.4, 14, 2] },
      },
      {
        id: 'roads-minor', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 12,
        filter: ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary', 'minor']]],
        paint: { 'line-color': 'rgba(190, 205, 225, 0.05)', 'line-width': 0.8 },
      },
      {
        id: 'ferry', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 9,
        filter: ['==', ['get', 'class'], 'ferry'],
        paint: { 'line-color': 'rgba(160, 190, 215, 0.16)', 'line-width': 0.8, 'line-dasharray': [2, 3] },
      },
      {
        id: 'building', type: 'fill', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14,
        paint: { 'fill-color': 'rgba(200, 215, 235, 0.04)' },
      },
      {
        id: 'boundary-country', type: 'line', source: 'openmaptiles', 'source-layer': 'boundary',
        filter: ['==', ['get', 'admin_level'], 2],
        paint: { 'line-color': 'rgba(185, 170, 240, 0.28)', 'line-width': 0.9, 'line-dasharray': [3, 3] },
      },
      ...(['line', 'point'] as const).map((placement) => ({
        id: placement === 'line' ? 'water-name' : 'water-name-point',
        type: 'symbol' as const,
        source: 'openmaptiles',
        'source-layer': 'water_name',
        filter: ['match', ['geometry-type'], ['LineString', 'MultiLineString'], placement === 'line', placement !== 'line'] as maplibregl.FilterSpecification,
        layout: {
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']] as maplibregl.ExpressionSpecification,
          'text-font': ['Noto Sans Italic'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 8, 11, 13, 14] as maplibregl.ExpressionSpecification,
          'text-letter-spacing': 0.12,
          'symbol-placement': placement,
          'text-max-width': 8,
        },
        paint: { 'text-color': '#8fc2c4', 'text-halo-color': 'rgba(5, 15, 28, 0.8)', 'text-halo-width': 1.2 },
      })),
      {
        id: 'place-island', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 9,
        filter: ['==', ['get', 'class'], 'island'],
        layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Italic'], 'text-size': 11, 'text-letter-spacing': 0.06 },
        paint: { 'text-color': '#93a6b8', 'text-halo-color': HALO, 'text-halo-width': 1.2 },
      },
      {
        id: 'place-minor', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 10.5,
        filter: ['in', ['get', 'class'], ['literal', ['village', 'suburb', 'neighbourhood', 'hamlet']]],
        layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 11 },
        paint: { 'text-color': '#90a3b6', 'text-halo-color': HALO, 'text-halo-width': 1.2 },
      },
      {
        id: 'place-town', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', minzoom: 8,
        filter: ['==', ['get', 'class'], 'town'],
        layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 8, 11, 12, 13] },
        paint: { 'text-color': '#aebccb', 'text-halo-color': HALO, 'text-halo-width': 1.4 },
      },
      {
        id: 'place-city', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place',
        filter: ['==', ['get', 'class'], 'city'],
        layout: {
          'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 7, 12, 12, 15],
          'text-letter-spacing': 0.04,
        },
        paint: { 'text-color': LABEL, 'text-halo-color': HALO, 'text-halo-width': 1.5 },
      },
    ],
  };
}

/** Style used when tiles are unreachable: no external requests, no labels needing glyphs. */
export function buildOfflineStyle(water: GeoJSON.FeatureCollection): StyleSpecification {
  return {
    version: 8,
    sources: {
      'offline-water': {
        type: 'geojson',
        data: water,
        attribution: 'Offline outline simplified from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>',
      },
    },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': LAND } },
      { id: 'offline-water', type: 'fill', source: 'offline-water', paint: { 'fill-color': WATER, 'fill-antialias': false } },
    ],
  };
}

export const POP_COLORS = { 'southern-resident': '#86d6cb', biggs: '#c0b0f5', unknown: '#c9d2dc' } as const;
