import { VIEWS, IS_DEMO, useStore, viewHref } from '../state/store';
import { Wordmark } from './Wordmark';
import { Icon } from './Icon';

export function TopNav() {
  const { state, setView, dispatch } = useStore();
  const saved = state.prefs.bookmarks.length + state.prefs.alertRules.length;
  const current = state.view === 'shore' ? 'beach' : state.view;
  return (
    <header className="nav">
      <button className="nav__brand" onClick={() => setView('now')} aria-label="Orkin — what’s out there now">
        <Wordmark />
      </button>
      <nav className="nav__views" aria-label="Main views">
        {VIEWS.map((v) => (
          <a
            key={v.id}
            href={viewHref(v.id)}
            className="nav__link"
            aria-current={current === v.id ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); setView(v.id); }}
          >
            {v.label}
          </a>
        ))}
      </nav>
      <div className="nav__end">
        {IS_DEMO ? (
          <button className="nav__demo" onClick={() => setView('sources')} title="Every report in demo mode is simulated. See Sources.">Demo data</button>
        ) : (
          <button className="nav__live" onClick={() => setView('sources')} title="Real reports from the Acartia data cooperative. See Sources.">
            <span className="live__dot" aria-hidden="true" /> Live
          </button>
        )}
        <button className="nav__saved" onClick={() => dispatch({ type: 'savedOpen', open: true })} aria-haspopup="dialog" aria-label={`Saved${saved ? `, ${saved} items` : ''}`}>
          <Icon name="star" size={15} />
          {saved > 0 && <span className="nav__count">{saved}</span>}
        </button>
      </div>
    </header>
  );
}
