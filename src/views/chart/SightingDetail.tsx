import type { SightingReport } from '../../data/types';
import { DirectionText, PopulationBadge, VerificationBadge } from '../../components/Badges';
import { Icon } from '../../components/Icon';
import { POPULATION_LONG, SOURCE_TYPE_LABEL, VERIFICATION_HELP, countLabel, precisionText, regionName } from '../../lib/labels';
import { isRepost, postingDelayH, primaryReports, relatedFor } from '../../lib/reports';
import { formatAgo, formatDuration, formatFull, toMs } from '../../lib/time';
import { useStore } from '../../state/store';
import { kinFor } from '../../data/kin';
import { FinPortrait } from '../shore/StorySheet';
import { LivePlayer } from '../../components/LivePlayer';
import { useHydrophones } from '../../hooks/useHydrophones';
import { nearestFeed } from '../../data/providers/orcasound';

function MiniReport({ r, onOpen, note }: { r: SightingReport; onOpen: () => void; note?: string }) {
  return (
    <li>
      <button className="mini" onClick={onOpen}>
        <span className="mini__title">{r.sourceName}</span>
        <span className="mini__meta">
          {r.locationLabel} · observed {formatFull(toMs(r.observedAt))}
        </span>
        {note && <span className="mini__note">{note}</span>}
      </button>
    </li>
  );
}

export function SightingDetail({ report, inView, onBack }: { report: SightingReport; inView: boolean; onBack: () => void }) {
  const { state, dispatch, toggleBookmark } = useStore();
  const now = state.cursor;
  const all = state.reports;
  const observed = toMs(report.observedAt);
  const reported = toMs(report.reportedAt);
  const delayH = postingDelayH(report);
  const { duplicates, related } = relatedFor(report, all);
  const repost = isRepost(report, all);
  const original = repost ? primaryReports(all.filter((x) => x.duplicateClusterId === report.duplicateClusterId))[0] : null;
  const bookmarked = state.prefs.bookmarks.includes(report.id);
  const cluster = report.duplicateClusterId ? duplicates.length + 1 : 1;
  const sameGroup = report.groupId ? primaryReports(all.filter((x) => x.groupId === report.groupId)).length : 0;
  // a hydrophone report gets the nearest live hydrophone (within 12 km) to listen to
  const { feeds } = useHydrophones();
  const near = report.sourceType === 'hydrophone' && !report.isSimulated ? nearestFeed(feeds, report.latitude, report.longitude) : null;
  const listenFeed = near && near.distanceM < 12_000 ? near.feed : null;

  return (
    <article className="detail" aria-labelledby="detail-title">
      <div className="detail__nav">
        <button className="btn btn--ghost btn--sm" onClick={onBack}>
          <Icon name="back" size={14} /> All reports
        </button>
        <div className="detail__actions">
          <button className="btn btn--sm" aria-pressed={bookmarked} onClick={() => toggleBookmark(report.id)}>
            <Icon name="star" size={14} filled={bookmarked} /> {bookmarked ? 'Bookmarked' : 'Bookmark'}
          </button>
          <button className="btn btn--sm btn--icon" aria-label="Center map on this report" title="Center on map" onClick={() => window.dispatchEvent(new CustomEvent('orkin:center', { detail: report.id }))}>
            <Icon name="target" size={15} />
          </button>
        </div>
      </div>

      <header className="detail__head">
        <PopulationBadge population={report.population} pod={report.podLabel} />
        <h2 id="detail-title" className="detail__title serif">{report.locationLabel}</h2>
        <p className="detail__sub">{regionName(report.regionId)} · {formatAgo(observed, now)}{report.isSimulated && <span className="muted"> (demo time)</span>}</p>
        {!inView && <p className="detail__flag">This report is outside the current filters or time window, so it is not shown on the map.</p>}
        {report.isSimulated && report.id.startsWith('n') && <p className="detail__flag detail__flag--demo">Inserted by the “Simulate new report” demo action.</p>}
      </header>

      <blockquote className="detail__quote serif">“{report.excerpt}”</blockquote>
      {listenFeed && <div className="detail__listen"><LivePlayer feed={listenFeed} compact /></div>}

      <dl className="facts">
        <div><dt>Observed</dt><dd>{formatFull(observed)}</dd></div>
        <div>
          <dt>Reported</dt>
          <dd>
            {formatFull(reported)}
            {delayH >= 3 && <span className="facts__warn">Posted {formatDuration(reported - observed)} after the observation</span>}
          </dd>
        </div>
        <div><dt>Time since observation</dt><dd>{formatDuration(now - observed)}</dd></div>
        <div><dt>Population</dt><dd>{POPULATION_LONG[report.population]}</dd></div>
        <div><dt>Pod or family group</dt><dd>{report.podLabel ?? 'Not reported'}</dd></div>
        <div><dt>Animals</dt><dd>{countLabel(report.animalCount)}</dd></div>
        <div><dt>Reported travel direction</dt><dd><DirectionText direction={report.direction} /></dd></div>
        <div>
          <dt>Verification</dt>
          <dd>
            <VerificationBadge status={report.verificationStatus} />
            <span className="facts__help">{VERIFICATION_HELP[report.verificationStatus]}</span>
          </dd>
        </div>
        <div>
          <dt>Location precision</dt>
          <dd>
            {precisionText(report.locationPrecision, report.precisionRadiusM)}
            {report.locationPrecision === 'acoustic-range' && <span className="facts__help">The area a hydrophone can hear. The whales could be anywhere within it.</span>}
          </dd>
        </div>
        <div><dt>Source</dt><dd>{report.sourceName}<span className="facts__help">{SOURCE_TYPE_LABEL[report.sourceType]}</span></dd></div>
        <div><dt>Source reference</dt><dd><code>{report.sourceReference}</code> {report.isSimulated ? <span className="tag tag--demo">Simulated</span> : <span className="tag">via Acartia</span>}</dd></div>
      </dl>

      {(cluster > 1 || original) && (
        <section className="detail__section">
          <h3 className="eyebrow">Possible duplicates · same observation</h3>
          <p className="note">
            {cluster} reports describe this one observation. Orkin counts them once and keeps each original report.
            {original && original.id !== report.id && ' This report is a repost.'}
          </p>
          <ul className="minilist">
            {duplicates.map((d) => (
              <MiniReport key={d.id} r={d} onOpen={() => dispatch({ type: 'select', id: d.id })} note={d.id === original?.id ? 'Original report' : `Reported ${formatFull(toMs(d.reportedAt))}`} />
            ))}
          </ul>
        </section>
      )}

      {related.length > 0 && (
        <section className="detail__section">
          <h3 className="eyebrow">Related reports</h3>
          {report.groupId && (
            <p className="note">
              {report.isSimulated
                ? <>Associated with the same simulated group ({sameGroup} independent observations in the demo data).</>
                : <>Linked because the reporters named the same animals ({report.podLabel ?? 'identified whales'}; {sameGroup} independent observations).</>}{' '}
              Dashed lines on the map connect these observations in time order; they are not a swimming route.
            </p>
          )}
          <ul className="minilist">
            {related
              .sort((a, b) => toMs(a.observedAt) - toMs(b.observedAt))
              .map((r) => (
                <MiniReport key={r.id} r={r} onOpen={() => dispatch({ type: 'select', id: r.id })} note={toMs(r.observedAt) < observed ? 'Earlier observation' : 'Later observation'} />
              ))}
          </ul>
        </section>
      )}

      {kinFor(report.podLabel) && (() => {
        const kin = kinFor(report.podLabel)!;
        return (
          <section className="detail__section kin kin--chart" aria-labelledby="kin-chart-title">
            <h3 id="kin-chart-title" className="eyebrow">Kin · {kin.name}</h3>
            <p className="kin__about">{kin.about}</p>
            <ul className="kin__members">
              {kin.members.map((m) => (
                <li key={m.label}><FinPortrait m={m} size={56} /><span className="kin__label">{m.label}</span></li>
              ))}
            </ul>
            <p className="kin__fine">Illustrated fins and saddle patches, not photo-identification. Real family name, simulated reports.</p>
          </section>
        );
      })()}

      <p className="note detail__care">
        Reports describe where whales were, not where they are. If you watch from shore, give whales space and follow local viewing guidelines.
      </p>
    </article>
  );
}
