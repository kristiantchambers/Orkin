import { useEffect, useRef } from 'react';
import type { SightingReport } from '../../data/types';
import { useStore } from '../../state/store';
import { DirectionText, PopulationBadge, VerificationBadge } from '../../components/Badges';
import { Icon } from '../../components/Icon';
import { countLabel, regionName } from '../../lib/labels';
import { observationKey, postingDelayH, primaryReports } from '../../lib/reports';
import { formatAgo, formatDay, formatTimeTz, toMs } from '../../lib/time';

/** The gentle, readable card shown when a beacon is chosen in the sea view. */
export function StoryCard({ report, onClose }: { report: SightingReport; onClose: () => void }) {
  const { state, dispatch, openReport, toggleBookmark } = useStore();
  const ref = useRef<HTMLElement>(null);
  const observed = toMs(report.observedAt);
  const reposts = state.reports.filter((r) => observationKey(r) === observationKey(report)).length;
  const group = report.groupId
    ? primaryReports(state.reports.filter((r) => r.groupId === report.groupId)).sort((a, b) => toMs(a.observedAt) - toMs(b.observedAt))
    : [];
  const gi = group.findIndex((r) => observationKey(r) === observationKey(report));
  const prev = gi > 0 ? group[gi - 1] : null;
  const next = gi >= 0 && gi < group.length - 1 ? group[gi + 1] : null;
  const bookmarked = state.prefs.bookmarks.includes(report.id);

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [report.id, onClose]);

  return (
    <article className="story" ref={ref} tabIndex={-1} aria-labelledby="story-title">
      <header className="story__head">
        <PopulationBadge population={report.population} pod={report.podLabel} />
        <button className="sea-icon" aria-label="Close story" onClick={onClose}><Icon name="close" size={15} /></button>
      </header>
      <h2 id="story-title" className="story__title serif">{report.locationLabel}</h2>
      <p className="story__when">
        {formatAgo(observed, state.cursor)} · {formatDay(observed)}, {formatTimeTz(observed)}
        <span className="muted"> · demo time</span>
      </p>
      <blockquote className="story__quote serif">“{report.excerpt}”</blockquote>
      <div className="story__facts">
        <DirectionText direction={report.direction} />
        {report.animalCount && <span>{countLabel(report.animalCount)} animals</span>}
        <VerificationBadge status={report.verificationStatus} />
      </div>
      <p className="story__meta">
        {report.sourceName} · {regionName(report.regionId)}
        {reposts > 1 && <> · <strong>{reposts} reports, 1 observation</strong></>}
        {postingDelayH(report) >= 3 && <> · <span className="story__late">posted {Math.round(postingDelayH(report))} h later</span></>}
      </p>

      {group.length > 1 && (
        <div className="story__journey" role="group" aria-label="This group's other observations">
          <span className="story__journey-label">
            Observation {gi + 1} of {group.length} for this group
          </span>
          <div className="story__steps">
            <button className="btn btn--sm" disabled={!prev} onClick={() => prev && openReport(prev.id)}><Icon name="back" size={13} /> Earlier</button>
            <button className="btn btn--sm" disabled={!next} onClick={() => next && openReport(next.id)}>Later <Icon name="back" size={13} style={{ transform: 'scaleX(-1)' }} /></button>
          </div>
          <span className="note">Linked by report associations, not a tracked route.</span>
        </div>
      )}

      <div className="story__actions">
        <button className="btn btn--primary btn--sm" onClick={() => dispatch({ type: 'impression', id: report.id })}>
          <Icon name="sparkle" size={14} /> Be there
        </button>
        <button className="btn btn--sm" onClick={() => dispatch({ type: 'exploreMode', mode: 'map' })}>Full details</button>
        <button className="btn btn--sm btn--icon" aria-pressed={bookmarked} aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark this report'} onClick={() => toggleBookmark(report.id)}>
          <Icon name="star" size={14} filled={bookmarked} />
        </button>
      </div>
    </article>
  );
}
