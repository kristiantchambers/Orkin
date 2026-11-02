import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import type { Population, RegionId, SightingReport } from '../data/types';
import { provider } from '../data/providers/mockProvider';
import { DEFAULT_FILTERS, applyFilters, type Filters } from '../lib/reports';
import { DEMO_NOW, DEMO_START, HOUR, MINUTE, toMs } from '../lib/time';
import { POPULATION_LABEL, regionName } from '../lib/labels';
import { loadPrefs, savePrefs, type AlertRule, type Prefs } from './prefs';

export type View = 'explore' | 'patterns' | 'listening' | 'sources';
export const VIEWS: { id: View; label: string }[] = [
  { id: 'explore', label: 'Explore' },
  { id: 'patterns', label: 'Patterns' },
  { id: 'listening', label: 'Listening' },
  { id: 'sources', label: 'Sources' },
];

export interface Toast {
  id: string;
  kind: 'demo-action' | 'demo-alert' | 'info';
  title: string;
  body: string;
  reportId?: string;
}

export const SPEEDS = [
  { id: 15 * MINUTE, label: '15 min / sec' },
  { id: HOUR, label: '1 hr / sec' },
  { id: 4 * HOUR, label: '4 hr / sec' },
];

interface State {
  view: View;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  reports: SightingReport[];
  insertedIds: string[];
  filters: Filters;
  selectedId: string | null;
  cursor: number;
  playing: boolean;
  speed: number;
  prefs: Prefs;
  toasts: Toast[];
  savedOpen: boolean;
  introOpen: boolean;
  /** increments to ask the map to fit a region */
  focusRequest: { regionId: RegionId | null; n: number };
  /** Explore shows the 3D sea by default; the 2D map & data view on request */
  exploreMode: 'sea' | 'map';
  /** report whose artistic sea-level impression is open */
  impressionId: string | null;
}

type Action =
  | { type: 'view'; view: View }
  | { type: 'loading' }
  | { type: 'loaded'; reports: SightingReport[] }
  | { type: 'failed'; error: string }
  | { type: 'filters'; patch: Partial<Filters> }
  | { type: 'resetFilters' }
  | { type: 'select'; id: string | null }
  | { type: 'cursor'; cursor: number }
  | { type: 'play'; playing: boolean }
  | { type: 'speed'; speed: number }
  | { type: 'insert'; report: SightingReport }
  | { type: 'resetSimulation' }
  | { type: 'prefs'; patch: Partial<Prefs> }
  | { type: 'toast'; toast: Toast }
  | { type: 'dismissToast'; id: string }
  | { type: 'savedOpen'; open: boolean }
  | { type: 'introOpen'; open: boolean }
  | { type: 'focusRegion'; regionId: RegionId | null }
  | { type: 'exploreMode'; mode: 'sea' | 'map' }
  | { type: 'impression'; id: string | null };

const viewFromHash = (): View => {
  const h = typeof location !== 'undefined' ? location.hash.replace(/^#\/?/, '') : '';
  return (VIEWS.find((v) => v.id === h)?.id ?? 'explore') as View;
};

function init(): State {
  const prefs = loadPrefs();
  return {
    view: viewFromHash(),
    status: 'loading',
    error: null,
    reports: [],
    insertedIds: [],
    filters: DEFAULT_FILTERS,
    selectedId: null,
    cursor: DEMO_NOW,
    playing: false,
    speed: HOUR,
    prefs,
    toasts: [],
    savedOpen: false,
    introOpen: !prefs.introSeen,
    focusRequest: { regionId: prefs.savedRegion, n: 0 },
    exploreMode: new URLSearchParams(location.search).get('mode') === 'map' ? 'map' : 'sea',
    impressionId: null,
  };
}

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'view':
      return { ...s, view: a.view, playing: a.view === 'explore' ? s.playing : false };
    case 'loading':
      return { ...s, status: 'loading', error: null };
    case 'loaded':
      return { ...s, status: 'ready', reports: a.reports, error: null };
    case 'failed':
      return { ...s, status: 'error', error: a.error };
    case 'filters':
      return { ...s, filters: { ...s.filters, ...a.patch } };
    case 'resetFilters':
      return { ...s, filters: DEFAULT_FILTERS };
    case 'select':
      return { ...s, selectedId: a.id };
    case 'cursor': {
      const cursor = Math.min(DEMO_NOW, Math.max(DEMO_START, a.cursor));
      return { ...s, cursor, playing: cursor >= DEMO_NOW ? false : s.playing };
    }
    case 'play': {
      if (a.playing && s.cursor >= DEMO_NOW) return { ...s, playing: true, cursor: DEMO_NOW - 24 * HOUR };
      return { ...s, playing: a.playing };
    }
    case 'speed':
      return { ...s, speed: a.speed };
    case 'insert':
      return {
        ...s,
        reports: [...s.reports, a.report],
        insertedIds: [...s.insertedIds, a.report.id],
        cursor: DEMO_NOW,
        playing: false,
        selectedId: a.report.id,
      };
    case 'resetSimulation':
      return {
        ...s,
        reports: s.reports.filter((r) => !s.insertedIds.includes(r.id)),
        insertedIds: [],
        selectedId: s.selectedId && s.insertedIds.includes(s.selectedId) ? null : s.selectedId,
      };
    case 'prefs':
      return { ...s, prefs: { ...s.prefs, ...a.patch } };
    case 'toast':
      return { ...s, toasts: [...s.toasts.slice(-2), a.toast] };
    case 'dismissToast':
      return { ...s, toasts: s.toasts.filter((t) => t.id !== a.id) };
    case 'savedOpen':
      return { ...s, savedOpen: a.open };
    case 'introOpen':
      return { ...s, introOpen: a.open, prefs: a.open ? s.prefs : { ...s.prefs, introSeen: true } };
    case 'focusRegion':
      return { ...s, focusRequest: { regionId: a.regionId, n: s.focusRequest.n + 1 } };
    case 'exploreMode':
      return { ...s, exploreMode: a.mode };
    case 'impression':
      return { ...s, impressionId: a.id, playing: a.id ? false : s.playing };
  }
}

function matchesRule(rule: AlertRule, r: SightingReport) {
  return rule.enabled && (rule.regionId === 'any' || rule.regionId === r.regionId) && (rule.population === 'any' || rule.population === r.population);
}

export function ruleLabel(rule: Pick<AlertRule, 'regionId' | 'population'>) {
  const pop = rule.population === 'any' ? 'Any population' : POPULATION_LABEL[rule.population as Population];
  const reg = rule.regionId === 'any' ? 'any region' : regionName(rule.regionId as RegionId);
  return `${pop} · ${reg}`;
}

function useStoreValue() {
  const [state, dispatch] = useReducer(reducer, undefined, init);
  const loadId = useRef(0);

  const load = useCallback(() => {
    const id = ++loadId.current;
    const ctrl = new AbortController();
    dispatch({ type: 'loading' });
    provider
      .listSightings({ since: new Date(DEMO_START).toISOString(), until: new Date(DEMO_NOW).toISOString() }, ctrl.signal)
      .then((reports) => id === loadId.current && dispatch({ type: 'loaded', reports }))
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        if (id === loadId.current) dispatch({ type: 'failed', error: e instanceof Error ? e.message : String(e) });
      });
    return () => ctrl.abort();
  }, []);

  useEffect(() => load(), [load]);
  useEffect(() => savePrefs(state.prefs), [state.prefs]);

  // hash routing
  useEffect(() => {
    const onHash = () => dispatch({ type: 'view', view: viewFromHash() });
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const setView = useCallback((view: View) => {
    if (viewFromHash() !== view) history.pushState(null, '', view === 'explore' ? '#/' : `#/${view}`);
    dispatch({ type: 'view', view });
    window.scrollTo({ top: 0 });
  }, []);

  // playback clock
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => {
    if (!state.playing) return;
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    const tick = (now: number) => {
      const dt = Math.min(250, now - last);
      last = now;
      acc += dt;
      if (acc >= 66) {
        const s = stateRef.current;
        dispatch({ type: 'cursor', cursor: s.cursor + (s.speed * acc) / 1000 });
        acc = 0;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const onHidden = () => document.hidden && dispatch({ type: 'play', playing: false });
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, [state.playing]);

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Math.random().toString(36).slice(2);
    dispatch({ type: 'toast', toast: { ...t, id } });
    setTimeout(() => dispatch({ type: 'dismissToast', id }), 9000);
  }, []);

  const simulateReport = useCallback(() => {
    const r = provider.nextSimulatedReport();
    if (!r) return;
    dispatch({ type: 'insert', report: r });
    toast({ kind: 'demo-action', title: 'Demo action', body: `Simulated report added: ${r.locationLabel}.`, reportId: r.id });
    const rule = stateRef.current.prefs.alertRules.find((x) => matchesRule(x, r));
    if (rule) {
      toast({ kind: 'demo-alert', title: 'Demo alert', body: `${POPULATION_LABEL[r.population]} report near ${r.locationLabel} matches your rule “${ruleLabel(rule)}”.`, reportId: r.id });
    }
  }, [toast]);

  const resetSimulation = useCallback(() => {
    provider.resetSimulation();
    dispatch({ type: 'resetSimulation' });
  }, []);

  const toggleBookmark = useCallback((id: string) => {
    const b = stateRef.current.prefs.bookmarks;
    dispatch({ type: 'prefs', patch: { bookmarks: b.includes(id) ? b.filter((x) => x !== id) : [...b, id] } });
  }, []);

  /** Select a report and make sure it is visible at the current cursor & filters. */
  const openReport = useCallback((id: string) => {
    const s = stateRef.current;
    const r = s.reports.find((x) => x.id === id);
    if (!r) return;
    const visible = applyFilters(s.reports, s.filters, s.cursor, s.prefs.bookmarks).some((x) => x.id === id);
    if (!visible) {
      dispatch({ type: 'resetFilters' });
      dispatch({ type: 'filters', patch: { window: 'all' } });
      if (toMs(r.observedAt) > s.cursor) dispatch({ type: 'cursor', cursor: DEMO_NOW });
    }
    dispatch({ type: 'select', id });
    if (s.view !== 'explore') setView('explore');
  }, [setView]);

  const visible = useMemo(
    () => applyFilters(state.reports, state.filters, state.cursor, state.prefs.bookmarks),
    [state.reports, state.filters, state.cursor, state.prefs.bookmarks],
  );

  return {
    state,
    dispatch,
    visible,
    reload: load,
    setView,
    toast,
    simulateReport,
    resetSimulation,
    remainingSimulated: provider.remainingSimulatedReports(),
    toggleBookmark,
    openReport,
  };
}

type Store = ReturnType<typeof useStoreValue>;
const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const value = useStoreValue();
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside StoreProvider');
  return v;
}
