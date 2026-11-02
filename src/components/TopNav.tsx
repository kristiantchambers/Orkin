import { VIEWS, useStore } from '../state/store';
import { Wordmark } from './Wordmark';
import { Icon } from './Icon';

export function TopNav() {
  const { state, setView, dispatch } = useStore();
  const saved = state.prefs.bookmarks.length + state.prefs.alertRules.length;
  return (
    <header className="nav">
      <button className="nav__brand" onClick={() => setView('shore')} aria-label="Orkin — back to the shoreline">
        <Wordmark />
      </button>
      <nav className="nav__views" aria-label="Main views">
        {VIEWS.map((v) => (
          <a
            key={v.id}
            href={v.id === 'shore' ? '#/' : `#/${v.id}`}
            className="nav__link"
            aria-current={state.view === v.id ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); setView(v.id); }}
          >
            {v.label}
          </a>
        ))}
      </nav>
      <div className="nav__end">
        <button className="nav__demo" onClick={() => setView('sources')} title="Every report in Orkin is simulated. See Sources.">
          Demo data
        </button>
        <button className="nav__saved" onClick={() => dispatch({ type: 'savedOpen', open: true })} aria-haspopup="dialog" aria-label={`Saved${saved ? `, ${saved} items` : ''}`}>
          <Icon name="star" size={15} />
          {saved > 0 && <span className="nav__count">{saved}</span>}
        </button>
      </div>
    </header>
  );
}
