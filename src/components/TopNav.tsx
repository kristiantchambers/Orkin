import { VIEWS, useStore } from '../state/store';
import { Wordmark } from './Wordmark';
import { Icon } from './Icon';

export function TopNav() {
  const { state, setView, dispatch } = useStore();
  const saved = state.prefs.bookmarks.length + state.prefs.alertRules.length;
  return (
    <header className="topnav">
      <button className="topnav__brand" onClick={() => dispatch({ type: 'introOpen', open: true })} aria-label="Orkin — about this prototype">
        <Wordmark />
        <span className="topnav__tagline serif">Follow their stories through the sea</span>
      </button>
      <nav className="topnav__views" aria-label="Main views">
        {VIEWS.map((v) => (
          <a
            key={v.id}
            href={v.id === 'explore' ? '#/' : `#/${v.id}`}
            className="topnav__link"
            aria-current={state.view === v.id ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              setView(v.id);
            }}
          >
            {v.label}
          </a>
        ))}
      </nav>
      <div className="topnav__end">
        <button className="demo-badge" onClick={() => setView('sources')} title="Every report in Orkin is simulated. Open Sources for details.">
          <span className="demo-badge__dot" aria-hidden="true" />
          Demo data
        </button>
        <button className="btn btn--ghost topnav__saved" onClick={() => dispatch({ type: 'savedOpen', open: true })} aria-haspopup="dialog">
          <Icon name="star" size={16} />
          <span className="topnav__saved-label">Saved</span>
          {saved > 0 && <span className="count-pill" aria-label={`${saved} saved items`}>{saved}</span>}
        </button>
      </div>
    </header>
  );
}
