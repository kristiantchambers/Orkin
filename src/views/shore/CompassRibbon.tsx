import { VerificationShape } from '../../components/Badges';
import type { VantageReport } from './useVantageReports';
import { compassPoint, distanceLabel } from '../../lib/geo';
import { formatDuration } from '../../lib/time';

const SPAN = 180; // degrees shown across the ribbon
const LABELS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** A quiet heading tape: where you're facing, and where the reports lie. */
export function CompassRibbon({ heading, hfov, reports, selectedId, summary, onPick, onTurn, compact }: {
  heading: number;
  hfov: number;
  reports: VantageReport[];
  selectedId: string | null;
  summary: string;
  onPick: (id: string) => void;
  onTurn: (deg: number) => void;
  compact?: boolean;
}) {
  const span = compact ? 140 : SPAN;
  const rel = (b: number) => ((b - heading + 540) % 360) - 180; // -180..180
  const pos = (b: number) => 50 + (rel(b) / span) * 100;
  const ticks: { deg: number; major: boolean; label?: string }[] = [];
  const start = Math.ceil((heading - span / 2) / 5) * 5;
  for (let d = start; d <= heading + span / 2; d += 5) {
    const deg = ((d % 360) + 360) % 360;
    const label = deg % 45 === 0 ? LABELS[deg / 45] : undefined;
    ticks.push({ deg, major: deg % 15 === 0, label });
  }
  const left = reports.filter((r) => rel(r.bearing) < -span / 2);
  const right = reports.filter((r) => rel(r.bearing) > span / 2);
  return (
    <div className="compass" role="group" aria-label={`Compass. Facing ${compassPoint(heading)} (${Math.round(heading)}°). ${summary}`}>
      <p className="compass__summary" aria-live="polite">{summary}</p>
      <div className="compass__tape">
        <span className="compass__window" style={{ left: `${50 - (hfov / span) * 50}%`, width: `${(hfov / span) * 100}%` }} aria-hidden="true" />
        {ticks.map((t) => (
          <span key={t.deg} className={`compass__tick${t.major ? ' is-major' : ''}${t.label ? ' is-label' : ''}`} style={{ left: `${pos(t.deg)}%` }} aria-hidden="true">
            {t.label && <span className="compass__label">{t.label}</span>}
          </span>
        ))}
        <span className="compass__heading" aria-hidden="true">{Math.round(heading)}°</span>
        {reports
          .filter((r) => Math.abs(rel(r.bearing)) <= span / 2)
          .map((r) => (
            <button
              key={r.report.id}
              className={`compass__mark compass__mark--${r.report.population}${selectedId === r.report.id ? ' is-selected' : ''}`}
              style={{ left: `${pos(r.bearing)}%` }}
              onClick={() => { onPick(r.report.id); onTurn(r.bearing); }}
              aria-label={`${r.report.locationLabel}, ${distanceLabel(r.distance)} ${compassPoint(r.bearing)}, ${formatDuration(r.ageMs)} ago`}
              title={`${r.report.locationLabel} · ${distanceLabel(r.distance)}`}
            >
              <VerificationShape status={r.report.verificationStatus} size={12} />
            </button>
          ))}
        {left.length > 0 && (
          <button className="compass__edge compass__edge--left" onClick={() => onTurn(left[0].bearing)} aria-label={`${left.length} more reports to the left`}>‹ {left.length}</button>
        )}
        {right.length > 0 && (
          <button className="compass__edge compass__edge--right" onClick={() => onTurn(right[0].bearing)} aria-label={`${right.length} more reports to the right`}>{right.length} ›</button>
        )}
      </div>
    </div>
  );
}
