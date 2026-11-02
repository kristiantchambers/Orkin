import type { Direction, Population, VerificationStatus } from '../data/types';
import { DIRECTION_DEG, POPULATION_GLYPH, POPULATION_LABEL, VERIFICATION_HELP, VERIFICATION_LABEL, directionLabel } from '../lib/labels';

export function VerificationShape({ status, size = 14 }: { status: VerificationStatus; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className={`vshape vshape--${status}`}>
      {status === 'confirmed' && (<><circle cx="8" cy="8" r="6.8" fill="none" stroke="currentColor" strokeWidth="1.2" /><circle cx="8" cy="8" r="4" fill="currentColor" /></>)}
      {status === 'corroborated' && <circle cx="8" cy="8" r="5" fill="currentColor" />}
      {status === 'unverified' && <circle cx="8" cy="8" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.5" />}
      {status === 'machine-flagged' && <path d="M8 2.5L13.5 8 8 13.5 2.5 8z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 1.6" />}
    </svg>
  );
}

export function VerificationBadge({ status, withHelp }: { status: VerificationStatus; withHelp?: boolean }) {
  return (
    <span className={`vbadge vbadge--${status}`} title={VERIFICATION_HELP[status]}>
      <VerificationShape status={status} />
      {VERIFICATION_LABEL[status]}
      {withHelp && <span className="sr-only">: {VERIFICATION_HELP[status]}</span>}
    </span>
  );
}

export function PopulationBadge({ population, pod }: { population: Population; pod?: string | null }) {
  return (
    <span className={`pbadge pbadge--${population}`}>
      <span className="pbadge__glyph" aria-hidden="true">{POPULATION_GLYPH[population]}</span>
      {POPULATION_LABEL[population]}
      {pod && <span className="pbadge__pod">· {pod}</span>}
    </span>
  );
}

export function DirectionArrow({ direction, size = 14 }: { direction: Direction; size?: number }) {
  const deg = DIRECTION_DEG[direction];
  if (deg === undefined) {
    return direction === 'milling' ? (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3a5 5 0 105 5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /><path d="M13 4v4h-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
    ) : null;
  }
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" style={{ transform: `rotate(${deg}deg)` }}>
      <path d="M8 2l4 5H9v7H7V7H4z" fill="currentColor" />
    </svg>
  );
}

export function DirectionText({ direction }: { direction: Direction }) {
  return (
    <span className="dirtext">
      <DirectionArrow direction={direction} />
      {directionLabel(direction)}
    </span>
  );
}
