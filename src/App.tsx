import { lazy, Suspense } from 'react';
import { StoreProvider, useStore } from './state/store';
import { OutlookProvider } from './hooks/useOutlook';
import { useAlertWatcher } from './hooks/useAlertWatcher';
import { TopNav } from './components/TopNav';
import { TabBar } from './components/TabBar';
import { Toasts } from './components/Toasts';
import { SavedDrawer } from './components/SavedDrawer';
import { ErrorBoundary } from './components/ErrorBoundary';
import NowView from './views/now/NowView';

const BeachView = lazy(() => import('./views/beach/BeachView'));
const AlertsView = lazy(() => import('./views/alerts/AlertsView'));
// the painted panorama is a secondary "view from here" mode, loaded only when opened
const ShorelineView = lazy(() => import('./views/shore/ShorelineView').then((m) => ({ default: m.ShorelineView })));
const ChartView = lazy(() => import('./views/chart/ChartView'));
const PatternsView = lazy(() => import('./views/patterns/PatternsView'));
const ListeningView = lazy(() => import('./views/listening/ListeningView'));
const SourcesView = lazy(() => import('./views/sources/SourcesView'));

const TITLES: Record<string, string> = {
  now: 'Now', beach: 'Beach', alerts: 'Alerts', shore: 'Shoreline', chart: 'Chart', patterns: 'Patterns', listening: 'Listening', sources: 'Sources',
};

function Shell() {
  const { state } = useStore();
  useAlertWatcher();
  const shore = state.view === 'shore';
  return (
    <div className={`app app--${state.view}${shore ? '' : ' theme-paper'}`}>
      <a className="skip-link" href="#main">Skip to content</a>
      <TopNav />
      <ErrorBoundary key={state.view} label={TITLES[state.view]}>
        <Suspense fallback={<div className="view-loading">Opening…</div>}>
          {state.view === 'now' && <NowView />}
          {state.view === 'beach' && <BeachView />}
          {state.view === 'alerts' && <AlertsView />}
          {shore && <div className="app__shore"><ShorelineView /></div>}
          {state.view === 'chart' && <ChartView />}
          {state.view === 'patterns' && <PatternsView />}
          {state.view === 'listening' && <ListeningView />}
          {state.view === 'sources' && <SourcesView />}
        </Suspense>
      </ErrorBoundary>
      <TabBar />
      {state.savedOpen && <SavedDrawer />}
      <Toasts />
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <OutlookProvider>
        <Shell />
      </OutlookProvider>
    </StoreProvider>
  );
}
