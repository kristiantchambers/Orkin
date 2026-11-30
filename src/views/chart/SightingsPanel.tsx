import { useEffect, useMemo, useRef } from 'react';
import type { SightingReport } from '../../data/types';
import { useStore, IS_DEMO } from '../../state/store';
import { Icon } from '../../components/Icon';
import { activeFilterCount, buildSummary, countIndependent, observationKey, primaryReports } from '../../lib/reports';
import { formatDay, localDayKey, toMs, clock } from '../../lib/time';
import { SightingCard } from './SightingCard';
import { SightingDetail } from './SightingDetail';
import { SummaryBlock } from './SummaryBlock';

export function SightingsPanel() {
  const { state, dispatch, visible, reload, simulateReport, resetSimulation, remainingSimulated } = useStore();
  const { selectedId, cursor, status } = state;
  const selected = selectedId ? state.reports.find((r) => r.id === selectedId) ?? null : null;
  const listRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const summary = useMemo(() => buildSummary(visible, cursor), [visible, cursor]);
  const primaries = useMemo(() => primaryReports(visible).sort((a, b) => toMs(b.observedAt) - toMs(a.observedAt)), [visible]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of visible) m.set(observationKey(r), (m.get(observationKey(r)) ?? 0) + 1);
    return m;
  }, [visible]);
  const groupedByDay = useMemo(() => {
    const out: { key: string; label: string; items: SightingReport[] }[] = [];
    for (const r of primaries) {
      const t = toMs(r.observedAt);
      const key = localDayKey(t);
      const label = key === localDayKey(clock.now()) ? `Today · ${formatDay(t)}` : formatDay(t);
      let g = out[out.length - 1];
      if (!g || g.key !== key) out.push((g = { key, label, items: [] }));
      g.items.push(r);
    }
    return out;
  }, [primaries]);

  // return focus to the list heading only when coming back from a detail view
  const prevSelected = useRef(selectedId);
  useEffect(() => {
    if (prevSelected.current && !selectedId) headingRef.current?.focus({ preventScroll: true });
    prevSelected.current = selectedId;
  }, [selectedId]);

  const nFilters = activeFilterCount(state.filters);

  if (selected) {
    const inView = visible.some((r) => r.id === selected.id);
    return (
      <div className="spanel" ref={listRef}>
        <SightingDetail key={selected.id} report={selected} inView={inView} onBack={() => dispatch({ type: 'select', id: null })} />
      </div>
    );
  }

  return (
    <div className="spanel" ref={listRef}>
      <div className="spanel__head">
        <div>
          <h2 className="spanel__title serif" tabIndex={-1} ref={headingRef}>Recent reports</h2>
          {status === 'ready' && (
            <p className="spanel__counts" aria-live="polite">
              <strong>{visible.length}</strong> report{visible.length === 1 ? '' : 's'} · <strong>{countIndependent(visible)}</strong> independent observation{countIndependent(visible) === 1 ? '' : 's'}
            </p>
          )}
        </div>
        {IS_DEMO && <div className="spanel__sim">
          <button className="btn btn--sm" onClick={simulateReport} disabled={status !== 'ready' || remainingSimulated === 0} title="Inserts a predefined simulated report">
            <Icon name="sparkle" size={14} /> Simulate new report
          </button>
          <span className="note">{remainingSimulated > 0 ? `Demo action · ${remainingSimulated} left` : (
            <button className="linkish" onClick={resetSimulation}>Demo action · reset</button>
          )}</span>
        </div>}
      </div>

      {status === 'loading' && (
        <div className="spanel__loading" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading reports…</span>
          {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" />)}
        </div>
      )}

      {status === 'error' && (
        <div className="empty" role="alert">
          <h3 className="serif">Reports couldn’t be loaded</h3>
          <p>{state.error}</p>
          <button className="btn btn--primary" onClick={reload}>Try again</button>
        </div>
      )}

      {status === 'ready' && (
        <>
          <SummaryBlock summary={summary} />
          {primaries.length === 0 ? (
            <div className="empty">
              <h3 className="serif">No reports match</h3>
              <p>
                Nothing was reported {nFilters ? 'with these filters ' : ''}in the selected window ending {formatDay(cursor)}. Quiet water is common — reports depend on who is watching.
              </p>
              <div className="empty__actions">
                {state.filters.window !== 'all' && (
                  <button className="btn" onClick={() => dispatch({ type: 'filters', patch: { window: 'all' } })}>{IS_DEMO ? 'Show all demo days' : 'Show the whole week'}</button>
                )}
                {nFilters > 0 && <button className="btn btn--primary" onClick={() => dispatch({ type: 'resetFilters' })}>Reset filters</button>}
                {cursor < clock.now() && <button className="btn" onClick={() => dispatch({ type: 'cursor', cursor: clock.now() })}>Return to latest</button>}
              </div>
            </div>
          ) : (
            groupedByDay.map((g) => (
              <section key={g.key} className="dayblock" aria-label={g.label}>
                <h3 className="dayblock__label eyebrow">{g.label}</h3>
                <ul className="cardlist">
                  {g.items.map((r) => (
                    <SightingCard
                      key={r.id}
                      report={r}
                      reportCount={counts.get(observationKey(r)) ?? 1}
                      selected={false}
                      bookmarked={state.prefs.bookmarks.includes(r.id)}
                      now={cursor}
                      isNew={state.insertedIds.includes(r.id)}
                      onSelect={() => dispatch({ type: 'select', id: r.id })}
                    />
                  ))}
                </ul>
              </section>
            ))
          )}
          <p className="note spanel__foot">
            {IS_DEMO ? 'Times shown in Pacific time against a fixed demo clock. All reports are simulated.' : 'Times shown in Pacific time. Live reports via Acartia; positions are as reported, not where the whales are now.'}
          </p>
        </>
      )}
    </div>
  );
}
