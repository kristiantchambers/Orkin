import { lazy, Suspense } from 'react';
import { useStore } from '../../state/store';
import { SeaView } from './SeaView';

// The map & data view (MapLibre, filters, report list) loads only when asked for.
const MapDataView = lazy(() => import('./MapDataView'));

export function ExploreView() {
  const { state } = useStore();
  return (
    <>
      <div className="sea-wrap" hidden={state.exploreMode !== 'sea'}>
        <SeaView />
      </div>
      {state.exploreMode === 'map' && (
        <Suspense fallback={<div className="view-loading">Opening the map…</div>}>
          <MapDataView />
        </Suspense>
      )}
    </>
  );
}
