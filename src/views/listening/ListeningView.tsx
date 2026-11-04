import { useEffect, useRef, useState } from 'react';
import type { DetectionReview, ListeningStation } from '../../data/types';
import { provider } from '../../data/providers/mockProvider';
import { regionName } from '../../lib/labels';
import { regionFor } from '../../data/geography';
import { formatAgo, formatDay, formatTimeTz, toMs, clock } from '../../lib/time';
import { useStore, IS_DEMO } from '../../state/store';
import { useHydrophones } from '../../hooks/useHydrophones';
import { LivePlayer } from '../../components/LivePlayer';
import { Icon } from '../../components/Icon';
import { Spectrogram } from './Spectrogram';
import { startAmbient, type Ambient } from './ambient';

const REVIEW: Record<DetectionReview, { label: string; help: string }> = {
  'machine-flagged': { label: 'Machine flagged', help: 'Automated classifier detection, awaiting human review' },
  'human-confirmed': { label: 'Human reviewed · orca', help: 'An analyst listened and confirmed killer whale sounds' },
  'human-rejected': { label: 'Human reviewed · not orca', help: 'An analyst listened and found another source' },
};
const STATUS_LABEL: Record<ListeningStation['demoStatus'], string> = {
  'demo-streaming': 'Demo · illustrative signal',
  'demo-quiet': 'Demo · quiet',
  'demo-offline': 'Demo · offline',
};

function ReviewMark({ review }: { review: DetectionReview }) {
  return (
    <span className={`review review--${review}`} title={REVIEW[review].help}>
      <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
        {review === 'machine-flagged' && <path d="M8 2.5L13.5 8 8 13.5 2.5 8z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 1.6" />}
        {review === 'human-confirmed' && <><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M5 8.2l2 2 4-4.2" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></>}
        {review === 'human-rejected' && <><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M5.5 5.5l5 5M10.5 5.5l-5 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></>}
      </svg>
      {REVIEW[review].label}
    </span>
  );
}

function StationCard({ station }: { station: ListeningStation }) {
  const { openReport } = useStore();
  const latest = station.detections.slice().sort((a, b) => toMs(b.detectedAt) - toMs(a.detectedAt));
  const pending = latest.filter((d) => d.review === 'machine-flagged').length;
  return (
    <article className="station" aria-labelledby={`st-${station.id}`}>
      <header className="station__head">
        <div>
          <h2 id={`st-${station.id}`} className="station__name serif">{station.name}</h2>
          <p className="station__loc">{station.generalLocation} · {regionName(station.regionId)}</p>
        </div>
        <span className="tag tag--demo">{STATUS_LABEL[station.demoStatus]}</span>
      </header>
      <div className="station__viz">
        <Spectrogram seed={station.seed} active={station.demoStatus === 'demo-streaming'} label={`Illustrative spectrogram for the simulated ${station.name} station. Generated, not recorded audio.`} />
        <div className="station__axis" aria-hidden="true"><span>Illustration · generated, not recorded</span><span>frequency ↑ · time →</span></div>
      </div>
      <div className="station__hist">
        <h3 className="eyebrow">Simulated detection history{pending ? ` · ${pending} awaiting review` : ''}</h3>
        <ul className="dlist">
          {latest.map((d) => (
            <li key={d.id} className="dlist__item">
              <div className="dlist__top">
                <span className="dlist__time">{formatDay(toMs(d.detectedAt))} · {formatTimeTz(toMs(d.detectedAt))}</span>
                <span className="dlist__ago">{formatAgo(toMs(d.detectedAt), clock.now())}</span>
              </div>
              <div className="dlist__mid">
                <span className="dlist__kind">{d.kind}</span>
                <ReviewMark review={d.review} />
              </div>
              <p className="dlist__note">{d.note}</p>
              {d.linkedReportId && (
                <button className="linkish dlist__link" onClick={() => openReport(d.linkedReportId!)}>View linked sighting report</button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

const CATEGORY: Record<string, string> = { whale: 'Whale sounds', vessel: 'Vessel', other: 'Other sound' };

/** Live mode: Orcasound's real hydrophones, their live audio and recent listener and machine flags. */
function LiveListening() {
  const { state } = useStore();
  const { feeds, detections, activity } = useHydrophones();
  const now = state.now;
  return (
    <main id="main" className="page listening">
      <header className="page__hero">
        <p className="eyebrow">Hydrophones · live from Orcasound</p>
        <h1 className="page__title serif">Listening</h1>
        <p className="page__lede">
          Underwater microphones often hear orcas before anyone sees them. These are Orcasound’s live hydrophones: press play to listen, and see what listeners and the OrcaHello detector flagged recently. Human flags of whale sounds also appear as acoustic reports on the map.
        </p>
      </header>
      {state.status === 'loading' && !feeds.length && <div className="stations"><div className="skeleton station--sk" /><div className="skeleton station--sk" /></div>}
      {state.status === 'ready' && !feeds.length && <p className="note">Orcasound didn’t answer just now. <a href="https://live.orcasound.net" target="_blank" rel="noopener noreferrer">Listen on live.orcasound.net</a>.</p>}
      <div className="stations">
        {feeds.map((f) => {
          const a = activity.get(f.id);
          const recent = detections.filter((d) => d.feedId === f.id).slice(0, 6);
          return (
            <article key={f.id} className="station" aria-labelledby={`st-${f.id}`}>
              <header className="station__head">
                <div>
                  <h2 id={`st-${f.id}`} className="station__name serif">{f.name}</h2>
                  <p className="station__loc">{regionName(regionFor(f.lat, f.lon))}</p>
                </div>
                {a && a.whaleHuman > 0 ? <span className="chance chance--in-view">Calls flagged · {formatAgo(a.last, now)}</span>
                  : a && a.whaleMachine > 0 ? <span className="chance chance--possible">Machine flag · {formatAgo(a.last, now)}</span>
                  : <span className="tag">Live</span>}
              </header>
              <LivePlayer feed={f} />
              <div className="station__hist">
                <h3 className="eyebrow">Recent flags</h3>
                {recent.length === 0 && <p className="note">Nothing flagged recently.</p>}
                <ul className="dlist">
                  {recent.map((d) => (
                    <li key={d.id} className="dlist__item">
                      <div className="dlist__top">
                        <span className="dlist__time">{formatDay(d.at)} · {formatTimeTz(d.at)}</span>
                        <span className="dlist__ago">{formatAgo(d.at, now)}</span>
                      </div>
                      <div className="dlist__mid">
                        <span className="dlist__kind">{CATEGORY[d.category] ?? d.category}</span>
                        <span className="tag">{d.source === 'human' ? 'Listener flag' : 'OrcaHello (machine)'}</span>
                      </div>
                      {d.description && d.description.length <= 120 && <p className="dlist__note">{d.description}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          );
        })}
      </div>
      <p className="note">Audio and detections: <a href="https://www.orcasound.net" target="_blank" rel="noopener noreferrer">Orcasound</a>. A listener flag means someone listening live marked the sound; it is not an expert identification.</p>
    </main>
  );
}

export default function ListeningView() {
  if (!IS_DEMO) return <LiveListening />;
  return <DemoListening />;
}

function DemoListening() {
  const [stations, setStations] = useState<ListeningStation[] | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.5);
  const [audioError, setAudioError] = useState<string | null>(null);
  const ambient = useRef<Ambient | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    provider.listStations(ctrl.signal).then(setStations).catch(() => {});
    return () => {
      ctrl.abort();
      ambient.current?.stop();
      ambient.current = null;
    };
  }, []);

  const toggle = () => {
    if (playing) {
      ambient.current?.stop();
      ambient.current = null;
      setPlaying(false);
      return;
    }
    try {
      ambient.current = startAmbient(volume);
      setPlaying(true);
      setAudioError(null);
    } catch {
      setAudioError('Your browser could not start Web Audio.');
    }
  };

  return (
    <main id="main" className="page listening">
      <header className="page__hero">
        <p className="eyebrow">Hydrophones · simulated</p>
        <h1 className="page__title serif">Listening</h1>
        <p className="page__lede">
          Underwater microphones can hear orcas before anyone sees them. These example stations show how acoustic detections could sit beside sighting reports — and how machine flags differ from human review.
        </p>
        <div className="notice">
          <Icon name="sound" size={18} />
          <p>
            <strong>Simulated detections.</strong> No live audio feed is connected, and the spectrograms are generated illustrations. For real hydrophone listening, visit{' '}
            <a href="https://live.orcasound.net" target="_blank" rel="noopener noreferrer">Orcasound live listening <Icon name="external" size={12} /></a>.
          </p>
        </div>
      </header>

      <section className="ambient" aria-labelledby="amb-title">
        <div className="ambient__text">
          <h2 id="amb-title" className="serif">Synthetic ambient ocean</h2>
          <p className="note">Generated in your browser from filtered noise. Not a hydrophone recording, and it contains no orca sounds.</p>
        </div>
        <div className="ambient__controls">
          <button className={`btn ${playing ? '' : 'btn--primary'}`} onClick={toggle} aria-pressed={playing}>
            <Icon name={playing ? 'stop' : 'play'} size={14} /> {playing ? 'Stop sound' : 'Play synthetic sound'}
          </button>
          <label className="ambient__vol">
            <span className="note">Volume</span>
            <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => { const v = Number(e.target.value); setVolume(v); ambient.current?.setVolume(v); }} aria-label="Synthetic sound volume" />
          </label>
        </div>
        {audioError && <p className="note" role="alert">{audioError}</p>}
      </section>

      {!stations ? (
        <div className="stations"><div className="skeleton station--sk" /><div className="skeleton station--sk" /></div>
      ) : (
        <div className="stations">
          {stations.map((s) => <StationCard key={s.id} station={s} />)}
        </div>
      )}
    </main>
  );
}
