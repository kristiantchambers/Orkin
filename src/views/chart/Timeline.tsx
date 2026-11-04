import { useMemo } from 'react';
import type { SightingReport } from '../../data/types';
import { IS_DEMO, SPEEDS, useStore } from '../../state/store';
import { Icon } from '../../components/Icon';
import { TIME_WINDOWS } from '../../lib/reports';
import { clock, HOUR, formatDay, formatTimeTz, localDayKey, toMs } from '../../lib/time';
import { POPULATION_GLYPH } from '../../lib/labels';

const SPAN = clock.now() - clock.start();
const pct = (t: number) => ((t - clock.start()) / SPAN) * 100;

/** Reports matching every filter except time — the timeline shows when they happened. */
export function Timeline({ reports, compact, variant = 'default' }: { reports: SightingReport[]; compact?: boolean; variant?: 'default' | 'sea' }) {
  const { state, dispatch } = useStore();
  const { cursor, playing, speed, selectedId, filters } = state;
  const atLatest = cursor >= clock.now();
  const winMs = TIME_WINDOWS.find((w) => w.id === filters.window)!.ms;
  const winStart = Math.max(clock.start(), cursor - winMs);

  const days = useMemo(() => {
    const out: { t: number; label: string }[] = [];
    let last = '';
    for (let t = clock.start(); t <= clock.now(); t += HOUR) {
      const k = localDayKey(t);
      if (k !== last) {
        if (last) out.push({ t, label: formatDay(t) });
        last = k;
      }
    }
    return out;
  }, []);

  const ticks = useMemo(
    () => reports.map((r) => ({ id: r.id, t: toMs(r.observedAt), pop: r.population, repost: r.sourceType === 'social-repost' })).filter((x) => !x.repost),
    [reports],
  );

  return (
    <section className={`timeline${compact ? ' timeline--compact' : ''} timeline--${variant}`} aria-label="Timeline and playback">
      <div className="timeline__controls">
        <button
          className="btn btn--primary btn--icon timeline__play"
          onClick={() => dispatch({ type: 'play', playing: !playing })}
          aria-label={playing ? 'Pause playback' : 'Play reports over time'}
        >
          <Icon name={playing ? 'pause' : 'play'} size={16} />
        </button>
        <div className="timeline__time">
          <span className="timeline__clock" aria-live={playing ? 'off' : 'polite'}>
            {formatDay(cursor)} · {formatTimeTz(cursor)}
          </span>
          <span className="timeline__status">
            {IS_DEMO && <span className="tag tag--demo">Demo time</span>}
            <span className="muted">{atLatest ? 'Latest' : playing ? 'Replaying' : 'Paused in the past'}</span>
          </span>
        </div>
        {!compact && (
          <label className="timeline__speed">
            <span className="sr-only">Playback speed</span>
            <select className="select" value={speed} onChange={(e) => dispatch({ type: 'speed', speed: Number(e.target.value) })}>
              {SPEEDS.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </label>
        )}
        <button className={`btn btn--sm${compact ? ' btn--icon' : ''}`} onClick={() => dispatch({ type: 'cursor', cursor: clock.now() })} disabled={atLatest} aria-label="Return to latest" title="Return to latest">
          <Icon name="latest" size={14} />{!compact && ' Return to latest'}
        </button>
      </div>

      <div className="timeline__track-wrap">
        <div className="timeline__track" aria-hidden="true">
          <div className="timeline__window" style={{ left: `${pct(winStart)}%`, width: `${pct(cursor) - pct(winStart)}%` }} />
          {days.map((d) => (
            <span key={d.t} className="timeline__day" style={{ left: `${pct(d.t)}%` }}>
              <span>{d.label}</span>
            </span>
          ))}
          {ticks.map((x) => (
            <span
              key={x.id}
              className={`timeline__tick timeline__tick--${x.pop}${x.t > cursor ? ' is-future' : ''}${x.id === selectedId ? ' is-selected' : ''}`}
              style={{ left: `${pct(x.t)}%` }}
              title={POPULATION_GLYPH[x.pop]}
            />
          ))}
        </div>
        <input
          type="range"
          className="timeline__range"
          min={clock.start()}
          max={clock.now()}
          step={5 * 60_000}
          value={cursor}
          onChange={(e) => dispatch({ type: 'cursor', cursor: Number(e.target.value) })}
          onPointerDown={() => playing && dispatch({ type: 'play', playing: false })}
          aria-label={IS_DEMO ? 'Selected demo time' : 'Selected time'}
          aria-valuetext={`${formatDay(cursor)}, ${formatTimeTz(cursor)}`}
        />
      </div>
      {compact && variant !== 'sea' && (
        <label className="timeline__speed timeline__speed--compact">
          <span className="note">Speed</span>
          <select className="select" value={speed} onChange={(e) => dispatch({ type: 'speed', speed: Number(e.target.value) })}>
            {SPEEDS.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
      )}
    </section>
  );
}
