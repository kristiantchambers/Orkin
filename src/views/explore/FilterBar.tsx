import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { activeFilterCount } from '../../lib/reports';
import { Icon } from '../../components/Icon';
import { FILTER_TITLES, FilterGroup, filterValueLabel, type FilterKey } from './FilterGroups';

const KEYS: FilterKey[] = ['window', 'regions', 'populations', 'verification', 'sourceTypes'];

/** Desktop filter strip floating over the top of the map. */
export function FilterBar() {
  const { state, dispatch } = useStore();
  const [open, setOpen] = useState<FilterKey | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const n = activeFilterCount(state.filters);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="filterbar" ref={root} role="toolbar" aria-label="Filters">
      {KEYS.map((k) => {
        const val = filterValueLabel(k, state.filters);
        const active = k === 'window' ? state.filters.window !== '24h' : val !== 'All';
        return (
          <div key={k} className="filterbar__item">
            <button
              className={`filterbar__btn${active ? ' is-active' : ''}`}
              aria-expanded={open === k}
              aria-controls={`pop-${k}`}
              onClick={() => setOpen(open === k ? null : k)}
            >
              <span className="filterbar__key">{FILTER_TITLES[k]}</span>
              <span className="filterbar__val">{val}</span>
              <Icon name="chevronDown" size={14} />
            </button>
            {open === k && (
              <div className="popover" id={`pop-${k}`} role="dialog" aria-label={FILTER_TITLES[k]}>
                <FilterGroup k={k} />
              </div>
            )}
          </div>
        );
      })}
      <button
        className="filterbar__btn filterbar__bookmark"
        aria-pressed={state.filters.bookmarkedOnly}
        onClick={() => dispatch({ type: 'filters', patch: { bookmarkedOnly: !state.filters.bookmarkedOnly } })}
      >
        <Icon name="star" size={14} filled={state.filters.bookmarkedOnly} />
        <span className="filterbar__val">Bookmarked</span>
      </button>
      {n > 0 && (
        <button className="btn btn--sm filterbar__reset" onClick={() => dispatch({ type: 'resetFilters' })}>
          <Icon name="reset" size={14} /> Reset filters
        </button>
      )}
    </div>
  );
}
