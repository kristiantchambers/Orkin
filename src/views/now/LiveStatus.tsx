import { useStore, IS_DEMO } from '../../state/store';
import { formatAgo, formatTimeTz } from '../../lib/time';

/** "Live · Acartia · updated 2 min ago" — or the demo label. */
export function LiveStatus() {
  const { state, setView } = useStore();
  if (IS_DEMO) {
    return (
      <p className="live live--demo">
        <span className="live__dot" aria-hidden="true" /> Demo data · {formatTimeTz(state.now)} demo time ·{' '}
        <a href="./">Switch to live reports</a>
      </p>
    );
  }
  const stale = state.lastUpdated !== null && state.now - state.lastUpdated > 10 * 60_000;
  return (
    <p className={`live${stale || state.error ? ' live--stale' : ''}`} role="status">
      <span className="live__dot" aria-hidden="true" />
      Live reports via{' '}
      <button className="linkish" onClick={() => setView('sources')}>Acartia</button>
      {state.lastUpdated !== null && <> · updated {formatAgo(state.lastUpdated, state.now).replace('under a minute ago', 'just now')}</>}
      {state.refreshing && <> · checking…</>}
      {state.error && state.status === 'ready' && <> · last refresh failed</>}
    </p>
  );
}
