import { useEffect, useRef } from 'react';
import { useStore } from '../state/store';
import { OceanBackdrop } from './OceanBackdrop';
import { Icon } from './Icon';
import { POPULATION_LONG } from '../lib/labels';
import { formatDay, formatTimeTz, toMs } from '../lib/time';

/** Full-screen artistic impression at sea level for a chosen report. */
export function Impression() {
  const { state, dispatch } = useStore();
  const report = state.reports.find((r) => r.id === state.impressionId);
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = () => dispatch({ type: 'impression', id: null });
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!report) return null;
  const pod = Math.max(1, Math.min(5, report.animalCount?.max ?? 3));
  return (
    <div className="impression" role="dialog" aria-modal="true" aria-labelledby="imp-title">
      <OceanBackdrop active pod={pod} className="ocean-backdrop--overlay" />
      <div className="impression__scrim" aria-hidden="true" />
      <div className="impression__text">
        <p className="eyebrow">Artistic impression · not a live view</p>
        <h2 id="imp-title" className="serif">{report.locationLabel}</h2>
        <p>
          {POPULATION_LONG[report.population]}{report.podLabel ? ` (${report.podLabel})` : ''}, as reported {formatDay(toMs(report.observedAt))} at {formatTimeTz(toMs(report.observedAt))}.
          The scene is imagined from the report — the sea, sky and whales are illustrations.
        </p>
      </div>
      <button ref={closeRef} className="btn impression__close" onClick={close}>
        <Icon name="back" size={14} /> Back to the map of the sea
      </button>
    </div>
  );
}
