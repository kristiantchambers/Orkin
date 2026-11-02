import type { SightingReport } from '../../data/types';
import { DIRECTION_DEG, POPULATION_GLYPH, POPULATION_LABEL, VERIFICATION_LABEL, ageBucket, isAreaPrecision } from '../../lib/labels';
import { formatAgo, toMs } from '../../lib/time';

/** SVG for a marker. Shape = verification, glyph = population, opacity/size = age. */
export function markerSvg(r: SightingReport) {
  const glyph = POPULATION_GLYPH[r.population];
  const deg = DIRECTION_DEG[r.direction];
  const arrow =
    deg === undefined
      ? ''
      : `<g transform="rotate(${deg} 20 20)"><path d="M20 1.5 L24 7.5 L20 6 L16 7.5 Z" class="mk-arrow"/></g>`;
  let shape = '';
  switch (r.verificationStatus) {
    case 'confirmed':
      shape = `<circle cx="20" cy="20" r="12.5" class="mk-ring"/><circle cx="20" cy="20" r="9" class="mk-fill"/>`;
      break;
    case 'corroborated':
      shape = `<circle cx="20" cy="20" r="9.5" class="mk-fill"/>`;
      break;
    case 'unverified':
      shape = `<circle cx="20" cy="20" r="9" class="mk-hollow"/>`;
      break;
    case 'machine-flagged':
      shape = `<path d="M20 9.5 L30.5 20 L20 30.5 L9.5 20 Z" class="mk-hollow mk-dashed"/>`;
      break;
  }
  const filled = r.verificationStatus === 'confirmed' || r.verificationStatus === 'corroborated';
  return `<svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
    <circle cx="20" cy="20" r="17" class="mk-pulse"/>
    ${arrow}${shape}
    <text x="20" y="20.5" class="mk-glyph ${filled ? 'on-fill' : ''}" text-anchor="middle" dominant-baseline="central">${glyph}</text>
  </svg>`;
}

export function markerClass(r: SightingReport, now: number, selected: boolean, dupCount: number) {
  return [
    'mk',
    `mk--${r.population}`,
    `mk--${r.verificationStatus}`,
    `mk--age-${ageBucket(toMs(r.observedAt), now)}`,
    isAreaPrecision(r.locationPrecision, r.precisionRadiusM) ? 'mk--area' : '',
    selected ? 'mk--selected' : '',
    dupCount > 1 ? 'mk--dups' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function markerLabel(r: SightingReport, now: number, dupCount: number) {
  return `${POPULATION_LABEL[r.population]} report, ${r.locationLabel}, ${formatAgo(toMs(r.observedAt), now)}, ${VERIFICATION_LABEL[r.verificationStatus]}${dupCount > 1 ? `, ${dupCount} reports of this observation` : ''}`;
}

/** Geodesic-ish circle polygon for approximate areas. */
export function circlePolygon(lon: number, lat: number, radiusM: number, steps = 64): [number, number][] {
  const out: [number, number][] = [];
  const dLat = radiusM / 111_320;
  const dLon = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    out.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return out;
}
