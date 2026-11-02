import type { SightingReport } from '../../data/types';
import { DirectionText, PopulationBadge, VerificationBadge } from '../../components/Badges';
import { Icon } from '../../components/Icon';
import { countLabel, regionName } from '../../lib/labels';
import { postingDelayH } from '../../lib/reports';
import { formatAgo, formatTimeTz, toMs } from '../../lib/time';

export function SightingCard({ report, reportCount, selected, bookmarked, now, isNew, onSelect }: {
  report: SightingReport;
  reportCount: number;
  selected: boolean;
  bookmarked: boolean;
  now: number;
  isNew: boolean;
  onSelect: () => void;
}) {
  const observed = toMs(report.observedAt);
  const late = postingDelayH(report) >= 3;
  return (
    <li>
      <button className={`scard${selected ? ' is-selected' : ''}`} aria-pressed={selected} onClick={onSelect} data-report={report.id}>
        <span className="scard__top">
          <PopulationBadge population={report.population} pod={report.podLabel} />
          <span className="scard__ago">{formatAgo(observed, now)}</span>
        </span>
        <span className="scard__loc">{report.locationLabel}</span>
        <span className="scard__meta">
          <span>{formatTimeTz(observed)}</span>
          <span aria-hidden="true">·</span>
          <DirectionText direction={report.direction} />
          {report.animalCount && (<><span aria-hidden="true">·</span><span>{countLabel(report.animalCount)} animals</span></>)}
        </span>
        <span className="scard__foot">
          <VerificationBadge status={report.verificationStatus} />
          <span className="scard__region">{regionName(report.regionId)}</span>
          {reportCount > 1 && <span className="tag">{reportCount} reports · 1 observation</span>}
          {late && <span className="tag tag--late">Posted {Math.round(postingDelayH(report))} h later</span>}
          {isNew && <span className="tag tag--demo">Simulated new report</span>}
          {bookmarked && <span className="scard__star" aria-label="Bookmarked"><Icon name="star" size={13} filled /></span>}
        </span>
      </button>
    </li>
  );
}
