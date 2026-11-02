import { lazy, Suspense } from 'react';
import { StoreProvider, useStore } from './state/store';
import { TopNav } from './components/TopNav';
import { OceanBackdrop } from './components/OceanBackdrop';
import { Intro } from './components/Intro';
import { Toasts } from './components/Toasts';
import { SavedDrawer } from './components/SavedDrawer';
import { Impression } from './components/Impression';
import { ExploreView } from './views/explore/ExploreView';
import { ErrorBoundary } from './components/ErrorBoundary';

const PatternsView = lazy(() => import('./views/patterns/PatternsView'));
const ListeningView = lazy(() => import('./views/listening/ListeningView'));
const SourcesView = lazy(() => import('./views/sources/SourcesView'));

function Shell() {
  const { state } = useStore();
  const explore = state.view === 'explore';
  return (
    <div className={`app app--${state.view}${state.introOpen ? ' has-intro' : ''}`}>
      <a className="skip-link" href="#main">Skip to content</a>
      {!state.impressionId && <OceanBackdrop active={state.introOpen || !explore} />}
      <TopNav />
      {/* Explore stays mounted so the map keeps its state between views */}
      <div className="app__explore" hidden={!explore}>
        <ErrorBoundary label="Explore">
          <ExploreView />
        </ErrorBoundary>
      </div>
      {!explore && (
        <ErrorBoundary key={state.view} label={state.view[0].toUpperCase() + state.view.slice(1)}>
          <Suspense fallback={<div className="view-loading">Loading…</div>}>
            {state.view === 'patterns' && <PatternsView />}
            {state.view === 'listening' && <ListeningView />}
            {state.view === 'sources' && <SourcesView />}
          </Suspense>
        </ErrorBoundary>
      )}
      {state.introOpen && <Intro />}
      {state.impressionId && <Impression />}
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
