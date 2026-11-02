import { lazy, Suspense } from 'react';
import { StoreProvider, useStore } from './state/store';
import { TopNav } from './components/TopNav';
import { Toasts } from './components/Toasts';
import { SavedDrawer } from './components/SavedDrawer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ShorelineView } from './views/shore/ShorelineView';

const ChartView = lazy(() => import('./views/chart/ChartView'));
const PatternsView = lazy(() => import('./views/patterns/PatternsView'));
const ListeningView = lazy(() => import('./views/listening/ListeningView'));
const SourcesView = lazy(() => import('./views/sources/SourcesView'));

function Shell() {
  const { state } = useStore();
  const shore = state.view === 'shore';
  return (
    <div className={`app app--${state.view}${shore ? '' : ' theme-paper'}`}>
      <a className="skip-link" href="#main">Skip to content</a>
      <TopNav />
      {/* the shoreline stays mounted (paused) so returning to it is instant */}
      <div className="app__shore" hidden={!shore}>
        <ErrorBoundary label="Shoreline">
          <ShorelineView />
        </ErrorBoundary>
      </div>
      {!shore && (
        <ErrorBoundary key={state.view} label={state.view[0].toUpperCase() + state.view.slice(1)}>
          <Suspense fallback={<div className="view-loading">Opening…</div>}>
            {state.view === 'chart' && <ChartView />}
            {state.view === 'patterns' && <PatternsView />}
            {state.view === 'listening' && <ListeningView />}
            {state.view === 'sources' && <SourcesView />}
          </Suspense>
        </ErrorBoundary>
      )}
      {state.savedOpen && <SavedDrawer />}
      <Toasts />
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
