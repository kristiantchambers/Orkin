import { useMemo, useState } from 'react';
import { useStore } from '../../state/store';
import { useIsMobile, hasWebGL } from '../../hooks/media';
import { buildConnections, observationKey, primaryReports, applyFilters } from '../../lib/reports';
import { REGIONS } from '../../data/geography';
import type { RegionId } from '../../data/types';
import { Icon } from '../../components/Icon';
import { MapView, type Observation } from './MapView';
import { SchematicMap } from './SchematicMap';
import { SightingsPanel } from './SightingsPanel';
import { FilterBar } from './FilterBar';
import { FilterGroup } from './FilterGroups';
import { Legend } from './Legend';
import { Timeline } from './Timeline';
import { clock } from '../../lib/time';

type SheetState = 'peek' | 'half' | 'full';

export default function ChartView() {
  const { state, dispatch, visible } = useStore();
  const mobile = useIsMobile();
  const [mapFailure, setMapFailure] = useState<string | null>(() => (hasWebGL() ? null : 'WebGL is not available'));
  const [sheet, setSheet] = useState<SheetState>('peek');
  const [sheetTab, setSheetTab] = useState<'reports' | 'filters'>('reports');

  const observations: Observation[] = useMemo(() => {
    const ids = new Map<string, string[]>();
    for (const r of visible) ids.set(observationKey(r), [...(ids.get(observationKey(r)) ?? []), r.id]);
    return primaryReports(visible).map((report) => ({ report, ids: ids.get(observationKey(report)) ?? [report.id] }));
  }, [visible]);
  const connections = useMemo(() => buildConnections(visible), [visible]);
  const selected = state.selectedId ? state.reports.find((r) => r.id === state.selectedId) : null;

  // timeline ticks: everything except the time filter
  const timelineReports = useMemo(
    () => applyFilters(state.reports, { ...state.filters, window: 'all' }, clock.now(), state.prefs.bookmarks),
    [state.reports, state.filters, state.prefs.bookmarks],
  );

  const onSelect = (id: string) => {
    dispatch({ type: 'select', id });
    if (mobile) {
      setSheetTab('reports');
      setSheet((s) => (s === 'peek' ? 'half' : s));
    }
  };

  const sheetPadding = mobile ? (sheet === 'peek' ? 150 : sheet === 'half' ? 360 : 0) : 0;

  const map = mapFailure ? (
    <SchematicMap observations={observations} connections={connections} selectedId={state.selectedId} now={state.cursor} onSelect={onSelect} reason={mapFailure} />
  ) : (
    <MapView
      observations={observations}
      connections={connections}
      selectedId={state.selectedId}
      selectedGroupId={selected?.groupId ?? null}
      now={state.cursor}
      onSelect={onSelect}
      focusRequest={state.focusRequest}
      bottomPadding={sheetPadding}
      onFail={setMapFailure}
    />
  );

  const regionJump = (
    <label className="regionjump">
      <span className="sr-only">Go to region</span>
      <select
        className="select"
        value=""
        onChange={(e) => {
          const v = e.target.value;
          dispatch({ type: 'focusRegion', regionId: v === 'all' ? null : (v as RegionId) });
        }}
      >
        <option value="" disabled>Go to region…</option>
        <option value="all">Whole study area</option>
        {REGIONS.map((r) => (
          <option key={r.id} value={r.id}>{r.name}{state.prefs.savedRegion === r.id ? ' (saved)' : ''}</option>
        ))}
      </select>
    </label>
  );

  if (mobile) {
    return (
      <main id="main" className="explore explore--mobile">
        <div className="explore__map">
          {map}
          <div className="explore__mapbar">{!mapFailure && regionJump}</div>
        </div>
        <div className={`sheet sheet--${sheet}`} role="region" aria-label="Reports and filters">
          <button
            className="sheet__handle"
            aria-label={sheet === 'full' ? 'Collapse panel' : 'Expand panel'}
            aria-expanded={sheet !== 'peek'}
            onClick={() => setSheet(sheet === 'peek' ? 'half' : sheet === 'half' ? 'full' : 'peek')}
          >
            <span />
          </button>
          <Timeline reports={timelineReports} compact />
          <div className="sheet__tabs" role="tablist" aria-label="Panel">
            <button role="tab" aria-selected={sheetTab === 'reports'} className="sheet__tab" onClick={() => { setSheetTab('reports'); if (sheet === 'peek') setSheet('half'); }}>
              <Icon name="list" size={15} /> Reports
            </button>
            <button role="tab" aria-selected={sheetTab === 'filters'} className="sheet__tab" onClick={() => { setSheetTab('filters'); if (sheet === 'peek') setSheet('half'); }}>
              <Icon name="filter" size={15} /> Filters
            </button>
          </div>
          <div className="sheet__body" role="tabpanel">
            {sheetTab === 'reports' ? (
              <SightingsPanel />
            ) : (
              <div className="sheet__filters">
                {(['window', 'regions', 'populations', 'verification', 'sourceTypes'] as const).map((k) => <FilterGroup key={k} k={k} compact />)}
                <div className="sheet__filter-actions">
                  <button className="chip" aria-pressed={state.filters.bookmarkedOnly} onClick={() => dispatch({ type: 'filters', patch: { bookmarkedOnly: !state.filters.bookmarkedOnly } })}>
                    <Icon name="star" size={13} filled={state.filters.bookmarkedOnly} /> Bookmarked only
                  </button>
                  <button className="btn btn--sm" onClick={() => dispatch({ type: 'resetFilters' })}><Icon name="reset" size={14} /> Reset filters</button>
                  <button className="btn btn--primary btn--sm" onClick={() => setSheetTab('reports')}>Show {visible.length} reports</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main id="main" className="explore">
      <div className="explore__map">
        {map}
        {!mapFailure && (
          <div className="explore__mapbar">
            <FilterBar />
          </div>
        )}
        {mapFailure && (
          <div className="explore__mapbar explore__mapbar--static">
            <FilterBar />
          </div>
        )}
        <svg className="compass-rose" viewBox="-50 -50 100 100" aria-hidden="true">
          <circle r="44" fill="none" stroke="#6d5a3c" strokeWidth="0.6" />
          <circle r="38" fill="none" stroke="#6d5a3c" strokeWidth="0.4" strokeDasharray="1 2" />
          <path d="M0 -46 L5 0 L0 46 L-5 0 Z" fill="#1f2a37" opacity="0.85" />
          <path d="M-46 0 L0 5 L46 0 L0 -5 Z" fill="#6d5a3c" opacity="0.6" />
          <path d="M0 -46 L5 0 L0 0 Z" fill="#f1ebdf" />
          <text y="-36" textAnchor="middle" fontFamily="Cormorant Garamond, serif" fontSize="11" fill="#1f2a37" fontWeight="600" dy="-12">N</text>
        </svg>
        <div className="explore__mapfoot">
          <Legend />
          {!mapFailure && regionJump}
        </div>
      </div>
      <aside className="explore__panel" aria-label="Sighting reports">
        <SightingsPanel />
      </aside>
      <div className="explore__timeline">
        <Timeline reports={timelineReports} />
      </div>
    </main>
  );
}

