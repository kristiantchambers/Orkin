import { useEffect, useRef } from 'react';
import type { SightingReport } from '../../data/types';
import { useStore } from '../../state/store';
import { kinFor, type KinFamily } from '../../data/kin';
import { POPULATION_LONG, VERIFICATION_LABEL, countLabel, directionLabel, regionName } from '../../lib/labels';
import { compassPoint, distanceLabel } from '../../lib/geo';
import { observationKey, postingDelayH, primaryReports } from '../../lib/reports';
import { formatAgo, formatDay, formatTimeTz, toMs } from '../../lib/time';
import { Icon } from '../../components/Icon';
import { VerificationShape } from '../../components/Badges';
import type { VantageReport } from './useVantageReports';
import { dirWord } from './useVantageReports';

/** An illustrated dorsal fin and saddle patch (not a photo-ID record). */
export function FinPortrait({ m, size = 64 }: { m: KinFamily['members'][number]; size?: number }) {
  const h = 18 + m.fin * 38;
  const lean = m.lean * 14;
  const base = 40;
  const tipX = 20 + lean;
  const notch = m.notch !== null ? `L ${(28 + lean * (1 - m.notch)).toFixed(1)} ${(base - h * m.notch).toFixed(1)} L ${(26 + lean * (1 - m.notch)).toFixed(1)} ${(base - h * m.notch + 2.5).toFixed(1)}` : '';
  const trailing = m.fin > 0.8
    ? `Q ${(28 + lean * 0.6).toFixed(1)} ${(base - h * 0.5).toFixed(1)} 34 ${base}`
    : `Q ${(22 + lean * 1.1).toFixed(1)} ${(base - h * 0.45).toFixed(1)} 34 ${base}`;
  const saddle = m.saddle === 'open'
    ? 'M 30 44 Q 42 38 54 44 Q 46 47 42 45 Q 38 47 30 44 Z'
    : m.saddle === 'closed'
      ? 'M 30 44 Q 42 39 54 44 Q 42 48 30 44 Z'
      : 'M 32 44 Q 42 41 52 44 Q 42 46 32 44 Z';
  return (
    <svg width={size} height={size * 0.75} viewBox="0 0 64 48" aria-hidden="true" className="fin">
      <path d="M 0 46 Q 32 38 64 46 L 64 48 L 0 48 Z" className="fin__back" />
      <path d={`M 8 ${base} Q ${(10 + lean * 0.4).toFixed(1)} ${(base - h * 0.6).toFixed(1)} ${tipX.toFixed(1)} ${(base - h).toFixed(1)} ${notch} ${trailing} Z`} className="fin__fin" />
      <path d={saddle} className="fin__saddle" />
    </svg>
  );
}

export function StorySheet({ report, vr, onClose }: { report: SightingReport; vr: VantageReport; onClose: () => void }) {
  const { state, dispatch, setView, toggleBookmark } = useStore();
  const ref = useRef<HTMLElement>(null);
  const observed = toMs(report.observedAt);
  const kin = kinFor(report.podLabel);
  const reposts = state.reports.filter((r) => observationKey(r) === observationKey(report)).length;
  const journey = report.groupId
    ? primaryReports(state.reports.filter((r) => r.groupId === report.groupId)).sort((a, b) => toMs(a.observedAt) - toMs(b.observedAt))
    : [];
  const bookmarked = state.prefs.bookmarks.includes(report.id);

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, [report.id]);

  return (
    <article className="sheet-paper" ref={ref} tabIndex={-1} aria-labelledby="sheet-title">
      <div className="sheet-paper__head">
        <p className="sheet-paper__eyebrow">
          {POPULATION_LONG[report.population]}
          {report.podLabel ? ` · ${report.podLabel}` : ''}
        </p>
        <button className="sheet-paper__close" onClick={onClose} aria-label="Close"><Icon name="close" size={15} /></button>
      </div>
      <h2 id="sheet-title" className="sheet-paper__title serif">{report.locationLabel}</h2>
      <p className="sheet-paper__where">
        {distanceLabel(vr.distance)} {dirWord(compassPoint(vr.bearing))} of you · {formatAgo(observed, state.cursor)}
        <span className="sheet-paper__muted"> · {formatDay(observed)}, {formatTimeTz(observed)}</span>
      </p>
      <blockquote className="sheet-paper__quote serif">{report.excerpt}</blockquote>
      <dl className="sheet-paper__facts">
        <div><dt>Animals</dt><dd>{countLabel(report.animalCount)}</dd></div>
        <div><dt>Heading</dt><dd>{directionLabel(report.direction)}</dd></div>
        <div><dt>Verification</dt><dd><VerificationShape status={report.verificationStatus} size={12} /> {VERIFICATION_LABEL[report.verificationStatus]}</dd></div>
      </dl>
      <p className="sheet-paper__source">
        {report.sourceName} · {regionName(report.regionId)}
        {reports(reposts)}
        {postingDelayH(report) >= 3 && <> · <em>posted {Math.round(postingDelayH(report))} h after the sighting</em></>}
      </p>

      <div className="sheet-paper__actions">
        <button className="ink-btn ink-btn--primary" onClick={() => dispatch({ type: 'binocular', on: !state.binocular })}>
          {state.binocular ? 'Lower the binoculars' : 'Look through binoculars'}
        </button>
        <button className="ink-btn" onClick={() => setView('chart')}>Full report on the chart</button>
        <button className="ink-btn ink-btn--icon" aria-pressed={bookmarked} aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark'} onClick={() => toggleBookmark(report.id)}>
          <Icon name="star" size={14} filled={bookmarked} />
        </button>
      </div>

      {kin && (
        <section className="kin" aria-labelledby="kin-title">
          <h3 id="kin-title" className="kin__title serif">{kin.name}</h3>
          <p className="kin__kind">{kin.kind}</p>
          <p className="kin__about">{kin.about}</p>
          <ul className="kin__members">
            {kin.members.map((m) => (
              <li key={m.label}>
                <FinPortrait m={m} />
                <span className="kin__label">{m.label}</span>
                <span className="kin__role">{m.role}</span>
              </li>
            ))}
          </ul>
          <p className="kin__fine">Illustrated fins and saddle patches, not photo-identification. Real family name, simulated reports.</p>
        </section>
      )}

      {journey.length > 1 && (
        <section className="journey" aria-labelledby="journey-title">
          <h3 id="journey-title" className="journey__title">This group’s week</h3>
          <ol className="journey__list">
            {journey.map((j) => {
              const here = observationKey(j) === observationKey(report);
              const future = toMs(j.observedAt) > state.cursor;
              return (
                <li key={j.id} className={`${here ? 'is-here' : ''}${future ? ' is-future' : ''}`}>
                  <button onClick={() => dispatch({ type: 'select', id: j.id })} disabled={here}>
                    <span className="journey__when">{formatDay(toMs(j.observedAt))} · {formatTimeTz(toMs(j.observedAt))}</span>
                    <span className="journey__where">{j.locationLabel}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="kin__fine">Linked by report associations; the order of sightings, not a tracked route.</p>
        </section>
      )}
    </article>
  );
}

function reports(n: number) {
  return n > 1 ? <> · {n} reports of this sighting</> : null;
}
