import { useMemo } from 'react';
import { useStore, IS_DEMO } from '../state/store';
import { getHydrophones } from '../data/providers/liveProvider';
import { feedActivity } from '../data/providers/orcasound';

/** Orcasound feeds and recent detections from the latest poll (empty in demo mode). */
export function useHydrophones() {
  const { state } = useStore();
  return useMemo(() => {
    if (IS_DEMO) return { feeds: [], detections: [], activity: new Map(), at: 0 };
    const h = getHydrophones();
    return { ...h, activity: feedActivity(h.detections, state.now) };
    // the snapshot changes with each successful poll
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.lastUpdated, state.now]);
}
