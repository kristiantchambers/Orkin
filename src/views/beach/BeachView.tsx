import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../../state/store';
import { useOutlook } from '../../hooks/useOutlook';
import { useCompass, useGeolocation } from '../../hooks/sensors';
import { useIsMobile } from '../../hooks/media';
import { canSee, scoreBeach, type Beach } from '../../lib/beachScore';
import { positionAt } from '../../lib/projection';
import { bearingDeg, compassPoint, distanceLabel, distanceM } from '../../lib/geo';
import { describeBearing, turnInstruction } from '../../lib/describe';
import { formatAgo, toMs } from '../../lib/time';
import { reportSentence, who } from '../../lib/nowSummary';
import { LandmarkStrip, type Skyline, type StripMark } from './LandmarkStrip';
import { CHANCE_LABEL, lookText, windowText } from '../now/BeachCard';
import { LiveStatus } from '../now/LiveStatus';
import { Icon } from '../../components/Icon';
import { LivePlayer } from '../../components/LivePlayer';
import { useHydrophones } from '../../hooks/useHydrophones';
import { nearestFeed } from '../../data/providers/orcasound';
import { useConditions } from '../../hooks/useConditions';
import { tideText, viewingFor } from '../../lib/conditions';

const skylineCache = new Map<string, Promise<Skyline>>();
function loadSkyline(id: string) {
  let p = skylineCache.get(id);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}beaches/${id}.json`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
    p.catch(() => skylineCache.delete(id));
    skylineCache.set(id, p);
  }
  return p;
}

/** Centre of the open-water arc: a sensible default direction to face. */
function seaFacing(b: Beach) {
  let x = 0, y = 0;
  b.firstLandM.forEach((d, i) => {
    if (d < 1000) return;
    const w = Math.min(d, 15_000);
    x += Math.cos((i * Math.PI) / 180) * w;
    y += Math.sin((i * Math.PI) / 180) * w;
  });
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export default function BeachView() {
  const { state, dispatch, setView } = useStore();
  const outlook = useOutlook();
  const mobile = useIsMobile();
  const geo = useGeolocation();
  const compass = useCompass();
  const beaches = outlook.beaches;
  const beach = beaches?.find((b) => b.id === state.prefs.homeBeach) ?? beaches?.find((b) => b.id === 'owen-beach') ?? beaches?.[0] ?? null;
  const [skyline, setSkyline] = useState<Skyline | null>(null);
  const [center, setCenter] = useState<number | null>(null);
  const at = outlook.at;
  const hydro = useHydrophones();
  const conds = useConditions(useMemo(() => (beach ? [beach] : []), [beach]));

  useEffect(() => {
    if (!beach) return;
    let live = true;
    setSkyline(null);
    loadSkyline(beach.id).then((s) => live && setSkyline(s)).catch(() => undefined);
    return () => { live = false; };
  }, [beach?.id]);

  // "I'm here": pick the beach you are standing at (within 1.5 km)
  const nearest = useMemo(() => {
    if (!geo.pos || !beaches?.length) return null;
    const ranked = beaches.map((b) => ({ b, d: distanceM(geo.pos!.lat, geo.pos!.lon, b.lat, b.lon) })).sort((a, b) => a.d - b.d);
    return ranked[0];
  }, [geo.pos, beaches]);
  useEffect(() => {
    if (nearest && nearest.d < 1500 && nearest.b.id !== beach?.id) dispatch({ type: 'prefs', patch: { homeBeach: nearest.b.id } });
    // only when a new fix arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearest?.b.id]);

  const beachOutlook = useMemo(() => {
    if (!beach) return null;
    let best = null as ReturnType<typeof scoreBeach>;
    for (const t of outlook.tracks) {
      const o = scoreBeach(beach, t, at);
      if (o && (!best || o.nearestM < best.nearestM)) best = o;
    }
    return best;
  }, [beach, outlook.tracks, at]);

  // reports and estimates seen from here
  const marks: StripMark[] = useMemo(() => {
    if (!beach) return [];
    const out: StripMark[] = [];
    for (const r of outlook.recent.slice(0, 20)) {
      if (at - toMs(r.observedAt) > 3 * 3_600_000) continue;
      const d = distanceM(beach.lat, beach.lon, r.latitude, r.longitude);
      if (d > 15_000) continue;
      out.push({
        id: r.id, kind: 'report', bearing: bearingDeg(beach.lat, beach.lon, r.latitude, r.longitude), distanceM: d,
        population: r.population, label: `${who(r)}, reported ${formatAgo(toMs(r.observedAt), at)}`,
        onSelect: () => { dispatch({ type: 'select', id: r.id }); setView('now'); },
      });
    }
    for (const t of outlook.tracks) {
      if (t.kind !== 'heading') continue;
      const [lo0, la0] = positionAt(t, at, 0, 0);
      const [lo1, la1] = positionAt(t, at, 0, 1);
      const [lom, lam] = positionAt(t, at, 0, 0.5);
      const d = distanceM(beach.lat, beach.lon, lam, lom);
      if (d > 15_000) continue;
      out.push({
        id: `est:${t.key}`, kind: 'estimate', bearing: bearingDeg(beach.lat, beach.lon, lam, lom), distanceM: d, population: t.report.population,
        spread: [bearingDeg(beach.lat, beach.lon, la0, lo0), bearingDeg(beach.lat, beach.lon, la1, lo1)],
        label: `${who(t.report)} could be here now (estimate)`,
      });
    }
    return out;
  }, [beach, outlook.recent, outlook.tracks, at, dispatch, setView]);

  if (!beaches) return <main id="main" className="beach"><p className="view-loading">Opening…</p></main>;
  if (!beach) return <main id="main" className="beach"><p className="now__empty">No beaches available.</p></main>;

  // what to point at: the estimate at its closest, else the freshest report in view
  const target = (() => {
    if (beachOutlook) {
      let best = { d: Infinity, b: beachOutlook.lookBearing };
      for (let t = Math.max(0, (beachOutlook.start - at) / 60_000); t <= (beachOutlook.end - at) / 60_000; t += 5) {
        const [lon, lat] = positionAt(beachOutlook.track, at, Math.max(0, t), 0.5);
        const d = distanceM(beach.lat, beach.lon, lat, lon);
        if (d < best.d) best = { d, b: bearingDeg(beach.lat, beach.lon, lat, lon) };
      }
      // right now, point at where they could be now if that is in view
      const [lon, lat] = positionAt(beachOutlook.track, at, 0, 0.5);
      const s = canSee(beach, lat, lon);
      return s.visible ? { bearing: s.b, d: s.d, what: 'where they could be now' } : { bearing: best.b, d: best.d, what: 'where they could pass' };
    }
    const m = marks.find((x) => x.kind === 'report');
    return m ? { bearing: m.bearing, d: m.distanceM, what: 'the latest report' } : null;
  })();

  const bc = conds.get(beach.id);
  const wx = bc ? viewingFor(bc.hours, beachOutlook?.start ?? at, beachOutlook?.end ?? at + 3_600_000) : null;
  const tide = bc ? tideText(bc.tides, at) : null;
  const near = nearestFeed(hydro.feeds, beach.lat, beach.lon);
  const nearHydro = near && near.distanceM < 25_000 ? near : null;
  const hydroAct = nearHydro ? hydro.activity.get(nearHydro.feed.id) : undefined;

  const facing = compass.heading ?? center ?? target?.bearing ?? seaFacing(beach);
  const turn = compass.heading !== null && target ? turnInstruction(compass.heading, target.bearing) : null;
  const sortedBeaches = geo.pos
    ? [...beaches].sort((a, b) => distanceM(geo.pos!.lat, geo.pos!.lon, a.lat, a.lon) - distanceM(geo.pos!.lat, geo.pos!.lon, b.lat, b.lon))
    : beaches;

  return (
    <main id="main" className="beach">
      <div className="beach__inner">
        <header className="beach__head">
          <label className="beach__picker">
            <span className="sr-only">Beach</span>
            <select className="select" value={beach.id} onChange={(e) => { setCenter(null); dispatch({ type: 'prefs', patch: { homeBeach: e.target.value } }); }}>
              {sortedBeaches.map((b) => (
                <option key={b.id} value={b.id}>{b.name} — {b.area}{geo.pos ? ` (${distanceLabel(distanceM(geo.pos.lat, geo.pos.lon, b.lat, b.lon))})` : ''}</option>
              ))}
            </select>
          </label>
          <button className="btn btn--sm" onClick={geo.state === 'on' ? geo.stop : geo.start} disabled={geo.state === 'asking'}>
            <Icon name="target" size={14} /> {geo.state === 'on' ? (nearest && nearest.d < 1500 ? `You’re at ${nearest.b.name}` : 'Location on') : geo.state === 'denied' ? 'Location blocked' : 'I’m at a beach'}
          </button>
        </header>
        <h1 className="beach__title serif">{beach.name}</h1>
        <p className="beach__area">{beach.area}</p>
        {(wx || tide) && <p className="beach__wx">{!beachOutlook && wx ? `Now: ${wx.summary}` : ''}{!beachOutlook && wx && tide ? ' · ' : ''}{tide ? `Tide: ${tide}${beach.tide ? ` (${beach.tide.name})` : ''}` : ''}</p>}

        <section className={`beach__outlook${beachOutlook ? ` beach__outlook--${beachOutlook.chance}` : ''}`} aria-live="polite">
          {beachOutlook ? (
            <>
              <p className={`chance chance--${beachOutlook.chance}`}>{CHANCE_LABEL[beachOutlook.chance]}</p>
              <p className="beach__when serif">{windowText(beachOutlook, at)[0].toUpperCase() + windowText(beachOutlook, at).slice(1)}</p>
              <p className="beach__look">Look {lookText(beachOutlook, at)}.</p>
              {wx && <p className={`beach__wx${wx.factor <= 0.5 ? ' bcard__wx--poor' : ''}`}>{wx.summary}{wx.factor <= 0.5 ? ' — spotting fins will be hard.' : '.'}</p>}
              <p className="note">{beachOutlook.track.explanation}{beachOutlook.dark ? ' Most of this window is after dark.' : ''}</p>
            </>
          ) : (
            <>
              <p className="beach__when serif">Nothing expected here in the next two hours.</p>
              <p className="note">
                {outlook.recent[0] ? `Latest report: ${reportSentence(outlook.recent[0], at)}` : 'No reports in the past 6 hours.'}{' '}
                <button className="linkish" onClick={() => setView('alerts')}>Get an alert for {beach.name}</button>
              </p>
            </>
          )}
        </section>

        <LandmarkStrip beach={beach} skyline={skyline} marks={marks} center={facing} onCenter={setCenter} fov={mobile ? 90 : 130} heading={compass.heading} />

        <section className="beach__compass">
          {compass.state === 'on' && target && turn ? (
            <div className="pointer" role="status" aria-live="polite">
              <svg className="pointer__arrow" viewBox="-50 -50 100 100" aria-hidden="true" style={{ transform: `rotate(${turn.delta}deg)` }}>
                <path d="M0 -40 L18 10 L0 0 L-18 10 Z" />
              </svg>
              <p className="pointer__text serif">{turn.text}</p>
              <p className="note">Toward {target.what}, {distanceLabel(target.d)} away · {describeBearing(beach, target.bearing, target.d)}</p>
              <button className="linkish" onClick={compass.stop}>Stop following the compass</button>
            </div>
          ) : (
            <div className="beach__actions">
              {target && (
                <button className="btn btn--primary" onClick={compass.start} disabled={compass.state === 'asking'}>
                  <Icon name="target" size={15} /> Point my phone at {target.what}
                </button>
              )}
              {compass.state === 'denied' && <p className="note">Compass access was declined. You can allow it in your browser settings.</p>}
              {compass.state === 'unavailable' && <p className="note">This device has no compass Orkin can read. Use the skyline above and the landmarks instead.</p>}
              {target && <p className="note">Or face {compassPoint(target.bearing)}: {describeBearing(beach, target.bearing, target.d)}.</p>}
            </div>
          )}
        </section>

        {nearHydro && (
          <section className="hydro-chip" aria-label="Nearest hydrophone">
            <p><strong>Nearest hydrophone: {nearHydro.feed.name}</strong>, {distanceLabel(nearHydro.distanceM)} away{hydroAct?.whaleHuman ? ` · calls flagged ${formatAgo(hydroAct.last, at)}` : ''}. You may hear them before you see them.</p>
            <LivePlayer feed={nearHydro.feed} compact />
          </section>
        )}

        <section className="beach__links">
          {beach.panorama && (
            <button className="btn" onClick={() => { dispatch({ type: 'vantage', id: beach.id }); setView('shore'); }}>
              Painted view from here
            </button>
          )}
          <a className="btn" href={`https://www.google.com/maps/dir/?api=1&destination=${beach.lat},${beach.lon}`} target="_blank" rel="noopener noreferrer">
            <Icon name="external" size={14} /> Directions
          </a>
          <button className="btn" onClick={() => setView('alerts')}><Icon name="bell" size={14} /> Alerts for this beach</button>
        </section>

        <LiveStatus />
      </div>
    </main>
  );
}
