import { useMemo, useState } from 'react';
import { useStore } from '../../state/store';
import { useOutlook } from '../../hooks/useOutlook';
import { useIsMobile, hasWebGL } from '../../hooks/media';
import { useGeolocation } from '../../hooks/sensors';
import { MapView, type MapBeach, type Observation } from '../chart/MapView';
import { SchematicMap } from '../chart/SchematicMap';
import { SightingCard } from '../chart/SightingCard';
import { SightingDetail } from '../chart/SightingDetail';
import { buildConnections, observationKey } from '../../lib/reports';
import { nowHeadline } from '../../lib/nowSummary';
import { formatAgo, toMs } from '../../lib/time';
import { useHydrophones } from '../../hooks/useHydrophones';
import { LivePlayer } from '../../components/LivePlayer';
import { useConditions } from '../../hooks/useConditions';
import { tideText, viewingFor } from '../../lib/conditions';
import { applyConditions } from '../../lib/beachScore';
import { distanceM } from '../../lib/geo';
import { LiveStatus } from './LiveStatus';
import { BeachCard } from './BeachCard';
import { Icon } from '../../components/Icon';

export default function NowView() {
  const { state, dispatch, setView } = useStore();
  const outlook = useOutlook();
  const mobile = useIsMobile();
  const geo = useGeolocation();
  const [mapFailure, setMapFailure] = useState<string | null>(() => (hasWebGL() ? null : 'WebGL is not available'));
  const { recent, tracks, ranked, beaches, at } = outlook;

  const observations: Observation[] = useMemo(() => {
    const ids = new Map<string, string[]>();
    for (const r of state.reports) ids.set(observationKey(r), [...(ids.get(observationKey(r)) ?? []), r.id]);
    return recent.map((report) => ({ report, ids: ids.get(observationKey(report)) ?? [report.id] }));
  }, [recent, state.reports]);
  const connections = useMemo(() => buildConnections(recent), [recent]);

  const latestEver = useMemo(
    () => [...state.reports].filter((r) => toMs(r.observedAt) <= at).sort((a, b) => toMs(b.observedAt) - toMs(a.observedAt))[0] ?? null,
    [state.reports, at],
  );
  const headline = nowHeadline(recent, tracks, latestEver, at);

  const mapBeaches: MapBeach[] = useMemo(() => {
    const chance = new Map(ranked.map((o) => [o.beach.id, o.chance]));
    return (beaches ?? []).map((b) => ({ id: b.id, name: b.name, lat: b.lat, lon: b.lon, chance: chance.get(b.id) ?? null }));
  }, [beaches, ranked]);

  // frame the action: fresh reports, their projections and the beaches that could see them
  const fit = useMemo(() => {
    const pts: [number, number][] = [];
    const fresh = recent.filter((r) => at - toMs(r.observedAt) <= 3 * 3_600_000);
    for (const r of (fresh.length ? fresh : recent.slice(0, 1))) pts.push([r.longitude, r.latitude]);
    for (const t of tracks) { const s = t.steps[2] ?? t.steps[t.steps.length - 1]; pts.push(s.center); }
    for (const o of ranked.slice(0, 3)) pts.push([o.beach.lon, o.beach.lat]);
    if (!pts.length && latestEver) pts.push([latestEver.longitude, latestEver.latitude]);
    if (!pts.length) return null;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const pad = 0.04;
    return {
      key: `${recent.map((r) => r.id).slice(0, 6).join('|')}:${ranked.slice(0, 3).map((o) => o.beach.id).join('|')}`,
      bounds: [[Math.min(...xs) - pad, Math.min(...ys) - pad], [Math.max(...xs) + pad, Math.max(...ys) + pad]] as [[number, number], [number, number]],
    };
  }, [recent, tracks, ranked, latestEver, at]);

  // hydrophones where listeners flagged whale sounds in the last 45 minutes
  const hydro = useHydrophones();
  const heard = hydro.feeds
    .map((feed) => ({ feed, ...(hydro.activity.get(feed.id) ?? { whaleHuman: 0, whaleMachine: 0, last: 0 }) }))
    .filter((h) => h.whaleHuman > 0)
    .sort((a, b) => b.last - a.last);

  const selected = state.selectedId ? state.reports.find((r) => r.id === state.selectedId) ?? null : null;
  const openBeach = (id: string) => {
    dispatch({ type: 'prefs', patch: { homeBeach: id } });
    setView('beach');
  };

  // real viewing conditions for the leading beaches: fog or heavy rain drops a beach a level
  const conds = useConditions(useMemo(() => ranked.slice(0, 8).map((o) => o.beach), [ranked]));
  const viewing = (o: (typeof ranked)[number]) => viewingFor(conds.get(o.beach.id)?.hours ?? [], o.start, o.end);
  const rankedC = useMemo(() => applyConditions(ranked, (o) => viewing(o)?.factor ?? null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ranked, conds]);

  const fromYou = (lat: number, lon: number) => (geo.pos ? distanceM(geo.pos.lat, geo.pos.lon, lat, lon) : null);
  const rankedForYou = geo.pos
    ? [...rankedC].sort((a, b) => {
        // within the same chance, nearer first
        const order = { 'in-view': 0, likely: 1, possible: 2 } as const;
        return (a.dark ? 1 : 0) - (b.dark ? 1 : 0) || order[a.chance] - order[b.chance] || fromYou(a.beach.lat, a.beach.lon)! - fromYou(b.beach.lat, b.beach.lon)!;
      })
    : rankedC;

  const map = mapFailure ? (
    <SchematicMap observations={observations} connections={connections} selectedId={state.selectedId} now={at} onSelect={(id) => dispatch({ type: 'select', id })} reason={mapFailure} />
  ) : (
    <MapView
      observations={observations}
      connections={connections}
      selectedId={state.selectedId}
      selectedGroupId={selected?.groupId ?? null}
      now={at}
      onSelect={(id) => dispatch({ type: 'select', id })}
      focusRequest={state.focusRequest}
      bottomPadding={0}
      onFail={setMapFailure}
      tracks={tracks}
      beaches={mapBeaches}
      onBeach={openBeach}
      fit={fit}
    />
  );

  return (
    <main id="main" className={`now${mobile ? ' now--mobile' : ''}`}>
      <div className="now__map">
        {map}
        <div className="now__legend" aria-hidden="true">
          <span><i className="lg lg--report" /> Report</span>
          <span><i className="lg lg--reach" /> Could reach (estimate)</span>
          <span><i className="lg lg--beach" /> Beach to watch from</span>
        </div>
      </div>

      <section className="now__panel" aria-label="What is out there now">
        {selected ? (
          <div className="now__detail">
            <SightingDetail report={selected} inView onBack={() => dispatch({ type: 'select', id: null })} />
          </div>
        ) : (
          <>
            <LiveStatus />
            {state.status === 'loading' && <p className="now__loading">Checking the latest reports…</p>}
            {state.status === 'error' && (
              <div className="now__error" role="alert">
                <p><strong>Couldn’t reach the sightings feed.</strong> {state.error}</p>
                <button className="btn btn--sm" onClick={() => window.location.reload()}>Try again</button>
              </div>
            )}
            {state.status === 'ready' && (
              <>
                <header className="now__headline">
                  <h1 className="serif">{headline.title}</h1>
                  {headline.lines.map((l, i) => <p key={i} className={i === 0 && tracks.length ? 'now__estimate' : undefined}>{l}</p>)}
                </header>

                {heard.length > 0 && (
                  <section className="hydro-chip" aria-label="Hydrophones">
                    <p><strong>Calls heard on {heard.map((h) => h.feed.name).join(' and ')}</strong> · flagged {formatAgo(heard[0].last, at)} by Orcasound listeners</p>
                    <LivePlayer feed={heard[0].feed} compact />
                  </section>
                )}

                <section className="now__section" aria-labelledby="where-to-go">
                  <div className="now__section-head">
                    <h2 id="where-to-go">Where to go</h2>
                    {geo.state !== 'on' && (
                      <button className="linkish" onClick={geo.start} disabled={geo.state === 'asking'}>
                        <Icon name="target" size={14} /> {geo.state === 'denied' ? 'Location blocked' : 'Sort by distance from me'}
                      </button>
                    )}
                  </div>
                  {!outlook.ready && <p className="note">Working out sightlines…</p>}
                  {outlook.ready && rankedForYou.length === 0 && (
                    <p className="now__empty">
                      {tracks.length
                        ? 'None of the beaches Orkin knows look onto the water they could reach in the next two hours.'
                        : recent.length
                          ? 'The latest reports are too old, or give no direction, to say where the whales are heading.'
                          : 'Nothing to go for right now.'}{' '}
                      <button className="linkish" onClick={() => setView('alerts')}>Get an alert</button> when orcas could pass a beach you like.
                    </p>
                  )}
                  <ul className="beachlist">
                    {rankedForYou.slice(0, 6).map((o) => (
                      <BeachCard key={o.beach.id} outlook={o} now={at} viewing={viewing(o)} tide={tideText(conds.get(o.beach.id)?.tides ?? [], at)} fromYouM={fromYou(o.beach.lat, o.beach.lon)} onOpen={() => openBeach(o.beach.id)} />
                    ))}
                  </ul>
                  {tracks.length > 0 && (
                    <p className="note now__caveat">
                      Estimates assume the whales keep their reported heading at a typical pace. They often turn, stop to forage or split up. Treat a window as a reason to look, not a promise.
                    </p>
                  )}
                </section>

                <section className="now__section" aria-labelledby="latest">
                  <div className="now__section-head">
                    <h2 id="latest">Latest reports</h2>
                    <button className="linkish" onClick={() => setView('chart')}>Full chart & filters</button>
                  </div>
                  {recent.length === 0 && <p className="note">No reports in the past 6 hours.</p>}
                  <ul className="slist">
                    {recent.slice(0, 12).map((r) => (
                      <SightingCard
                        key={r.id}
                        report={r}
                        reportCount={observations.find((o) => o.report.id === r.id)?.ids.length ?? 1}
                        selected={false}
                        bookmarked={state.prefs.bookmarks.includes(r.id)}
                        now={at}
                        isNew={state.insertedIds.includes(r.id)}
                        onSelect={() => dispatch({ type: 'select', id: r.id })}
                      />
                    ))}
                  </ul>
                </section>
              </>
            )}
          </>
        )}
      </section>
    </main>
  );
}
