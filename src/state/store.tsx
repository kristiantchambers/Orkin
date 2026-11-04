import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import type { Population, RegionId, SightingReport } from '../data/types';
import { provider as demoProvider } from '../data/providers/mockProvider';
import { createLiveProvider } from '../data/providers/liveProvider';
import type { SightingsProvider } from '../data/providers/types';
import { DEFAULT_FILTERS, applyFilters, type Filters } from '../lib/reports';
import { clock, HOUR, MINUTE, toMs } from '../lib/time';
import { POPULATION_LABEL, regionName } from '../lib/labels';
import { loadPrefs, savePrefs, type AlertRule, type Prefs } from './prefs';

/** Live feed unless `?demo`; the demo keeps its fixed clock and simulated reports. */
export const provider: SightingsProvider = clock.demo ? demoProvider : createLiveProvider();
export const IS_DEMO = clock.demo;

const POLL_MS = 2 * MINUTE;

export type View = 'now' | 'beach' | 'alerts' | 'shore' | 'chart' | 'patterns' | 'listening' | 'sources';
/** Views in the main navigation (the beach panorama and beach detail are reached from "Now"). */
export const VIEWS: { id: View; label: string }[] = [
  { id: 'now', label: 'Now' },
  { id: 'beach', label: 'Beaches' },
  { id: 'alerts', label: 'Alerts' },
  { id: 'chart', label: 'Chart' },
  { id: 'patterns', label: 'Patterns' },
  { id: 'listening', label: 'Listening' },
  { id: 'sources', label: 'Sources' },
];
const ALL_VIEWS: View[] = ['now', 'beach', 'alerts', 'shore', 'chart', 'patterns', 'listening', 'sources'];
export const viewHref = (v: View) => (v === 'now' ? '#/' : `#/${v}`);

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
  /** The app clock (real time in live mode; fixed in demo mode). */
  now: number;
  /** When the feed last answered successfully. */
  lastUpdated: number | null;
  /** A refresh is in flight while data is already shown. */
  refreshing: boolean;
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
  /** shoreline vantage being viewed */
  vantageId: string;
  /** shoreline view is looking through binoculars at the selected report */
  binocular: boolean;
  /** increments to ask the map to fit a region */
  focusRequest: { regionId: RegionId | null; n: number };
}

type Action =
  | { type: 'view'; view: View }
  | { type: 'loading' }
  | { type: 'loaded'; reports: SightingReport[]; at: number }
  | { type: 'refreshing' }
  | { type: 'tick'; now: number }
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
  | { type: 'vantage'; id: string }
  | { type: 'binocular'; on: boolean }
  | { type: 'focusRegion'; regionId: RegionId | null }
;

const viewFromHash = (): View => {
  const h = typeof location !== 'undefined' ? location.hash.replace(/^#\/?/, '') : '';
  return (ALL_VIEWS.find((v) => v === h) ?? 'now') as View;
};

function init(): State {
  const prefs = loadPrefs();
  return {
    view: viewFromHash(),
    status: 'loading',
    error: null,
    now: clock.now(),
    lastUpdated: null,
    refreshing: false,
    reports: [],
    insertedIds: [],
    filters: DEFAULT_FILTERS,
    selectedId: null,
    cursor: clock.now(),
    playing: false,
    speed: HOUR,
    prefs,
    toasts: [],
    savedOpen: false,
    vantageId: new URLSearchParams(location.search).get('vantage') ?? 'owen-beach',
    binocular: false,
    focusRequest: { regionId: prefs.savedRegion, n: 0 },
  };
}

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'view':
      return { ...s, view: a.view, binocular: false, playing: a.view === 'chart' || a.view === 'shore' ? s.playing : false };
    case 'loading':
      return { ...s, status: 'loading', error: null };
    case 'refreshing':
      return { ...s, refreshing: true };
    case 'loaded': {
      // keep demo-inserted reports across refreshes
      const inserted = s.reports.filter((r) => s.insertedIds.includes(r.id));
      return { ...s, status: 'ready', reports: [...a.reports, ...inserted], error: null, lastUpdated: a.at, refreshing: false };
    }
    case 'failed':
      // a failed background refresh keeps the data we have
      return s.status === 'ready' ? { ...s, refreshing: false, error: a.error } : { ...s, status: 'error', error: a.error, refreshing: false };
    case 'tick': {
      // a cursor at "now" follows the clock
      const atNow = s.cursor >= s.now;
      return { ...s, now: a.now, cursor: atNow ? a.now : Math.max(clock.start(), s.cursor) };
    }
    case 'filters':
      return { ...s, filters: { ...s.filters, ...a.patch } };
    case 'resetFilters':
      return { ...s, filters: DEFAULT_FILTERS };
    case 'select':
      return { ...s, selectedId: a.id, binocular: a.id ? s.binocular : false };
    case 'cursor': {
      const cursor = Math.min(s.now, Math.max(clock.start(), a.cursor));
      return { ...s, cursor, playing: cursor >= s.now ? false : s.playing };
    }
    case 'play': {
      if (a.playing && s.cursor >= s.now) return { ...s, playing: true, cursor: s.now - 24 * HOUR };
      return { ...s, playing: a.playing };
    }
    case 'speed':
      return { ...s, speed: a.speed };
    case 'insert':
      return {
        ...s,
        reports: [...s.reports, a.report],
        insertedIds: [...s.insertedIds, a.report.id],
        cursor: s.now,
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
    case 'vantage':
      return { ...s, vantageId: a.id, binocular: false };
    case 'binocular':
      return { ...s, binocular: a.on && !!s.selectedId, playing: false };
    case 'focusRegion':
      return { ...s, focusRequest: { regionId: a.regionId, n: s.focusRequest.n + 1 } };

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

  const load = useCallback((background = false) => {
    const id = ++loadId.current;
    const ctrl = new AbortController();
    const now = clock.tick();
    dispatch({ type: 'tick', now });
    dispatch({ type: background ? 'refreshing' : 'loading' });
    provider
      .listSightings({ since: new Date(clock.start()).toISOString(), until: new Date(now + MINUTE).toISOString() }, ctrl.signal)
      .then((reports) => id === loadId.current && dispatch({ type: 'loaded', reports, at: Date.now() }))
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        if (id === loadId.current) dispatch({ type: 'failed', error: e instanceof Error ? e.message : String(e) });
      });
    return () => ctrl.abort();
  }, []);

  useEffect(() => load(), [load]);

  // Live mode: refresh every 2 minutes while the tab is visible (and at once on return).
  useEffect(() => {
    if (clock.demo) return;
    let timer = 0;
    const schedule = () => { window.clearTimeout(timer); timer = window.setTimeout(refresh, POLL_MS); };
    const refresh = () => { if (!document.hidden) load(true); schedule(); };
    const onVis = () => { if (!document.hidden) refresh(); };
    const minute = window.setInterval(() => dispatch({ type: 'tick', now: clock.tick() }), MINUTE);
    schedule();
    document.addEventListener('visibilitychange', onVis);
    return () => { window.clearTimeout(timer); window.clearInterval(minute); document.removeEventListener('visibilitychange', onVis); };
  }, [load]);
  useEffect(() => savePrefs(state.prefs), [state.prefs]);

  // hash routing
  useEffect(() => {
    const onHash = () => dispatch({ type: 'view', view: viewFromHash() });
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const setView = useCallback((view: View) => {
    if (viewFromHash() !== view) history.pushState(null, '', viewHref(view));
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
    if (!clock.demo) return;
    const r = demoProvider.nextSimulatedReport();
    if (!r) return;
    dispatch({ type: 'insert', report: r });
    toast({ kind: 'demo-action', title: 'Demo action', body: `Simulated report added: ${r.locationLabel}.`, reportId: r.id });
    const rule = stateRef.current.prefs.alertRules.find((x) => matchesRule(x, r));
    if (rule) {
      toast({ kind: 'demo-alert', title: 'Demo alert', body: `${POPULATION_LABEL[r.population]} report near ${r.locationLabel} matches your rule “${ruleLabel(rule)}”.`, reportId: r.id });
    }
  }, [toast]);

  const resetSimulation = useCallback(() => {
    demoProvider.resetSimulation();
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
      if (toMs(r.observedAt) > s.cursor) dispatch({ type: 'cursor', cursor: s.now });
    }
    dispatch({ type: 'select', id });
    if (!['chart', 'shore', 'now', 'beach'].includes(s.view)) setView('now');
  }, [setView]);

  const visible = useMemo(
    () => applyFilters(state.reports, state.filters, state.cursor, state.prefs.bookmarks),
    [state.reports, state.filters, state.cursor, state.prefs.bookmarks],
  );

  return {
    state,
    dispatch,
    visible,
    reload: () => load(false),
    setView,
    toast,
    simulateReport,
    resetSimulation,
    remainingSimulated: clock.demo ? demoProvider.remainingSimulatedReports() : 0,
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
