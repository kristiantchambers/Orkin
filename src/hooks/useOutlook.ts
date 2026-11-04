/**
 * The "where to go" outlook for the whole app: beaches, the water mask,
 * projected tracks and the ranked beaches, recomputed as reports and the
 * clock move.
 */
import { createContext, createElement, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStore } from '../state/store';
import { primaryReports } from '../lib/reports';
import { projectAll, MAX_REPORT_AGE, type ProjectedTrack } from '../lib/projection';
import { rankBeaches, type Beach, type BeachOutlook } from '../lib/beachScore';
import { loadWaterMask, type WaterMask } from '../lib/waterMask';
import { toMs } from '../lib/time';

let beachesPromise: Promise<Beach[]> | null = null;
export function loadBeaches(): Promise<Beach[]> {
  beachesPromise ??= fetch(`${import.meta.env.BASE_URL}beaches/index.json`)
    .then((r) => {
      if (!r.ok) throw new Error(`beaches ${r.status}`);
      return r.json();
    })
    .then((j: { beaches: Beach[] }) => j.beaches);
  beachesPromise.catch(() => { beachesPromise = null; });
  return beachesPromise;
}

export function useBeaches() {
  const [beaches, setBeaches] = useState<Beach[] | null>(null);
  useEffect(() => {
    let live = true;
    loadBeaches().then((b) => live && setBeaches(b)).catch(() => live && setBeaches([]));
    return () => { live = false; };
  }, []);
  return beaches;
}

export function useWaterMask() {
  const [mask, setMask] = useState<WaterMask | null>(null);
  useEffect(() => {
    let live = true;
    loadWaterMask().then((m) => live && setMask(m)).catch(() => undefined);
    return () => { live = false; };
  }, []);
  return mask;
}

export interface Outlook {
  /** Reports observed by the cursor in the past 6 h (one per observation), newest first. */
  recent: ReturnType<typeof primaryReports>;
  tracks: ProjectedTrack[];
  ranked: BeachOutlook[];
  beaches: Beach[] | null;
  ready: boolean;
  /** "Now" for the outlook (the cursor). */
  at: number;
}

function useOutlookValue(): Outlook {
  const { state } = useStore();
  const beaches = useBeaches();
  const mask = useWaterMask();
  const at = state.cursor;
  // Outlook ignores the chart filters: it is about what is out there now.
  const recent = useMemo(
    () => primaryReports(state.reports.filter((r) => toMs(r.observedAt) <= at && at - toMs(r.observedAt) <= 6 * 3_600_000))
      .sort((a, b) => toMs(b.observedAt) - toMs(a.observedAt)),
    [state.reports, at],
  );
  // projections refresh at most once a minute of clock time
  const minute = Math.floor(at / 60_000);
  const tracks = useMemo(() => (mask ? projectAll(recent.filter((r) => at - toMs(r.observedAt) <= MAX_REPORT_AGE), at, mask) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recent, mask, minute]);
  const ranked = useMemo(() => (beaches ? rankBeaches(beaches, tracks, at) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [beaches, tracks]);
  return useMemo(() => ({ recent, tracks, ranked, beaches, ready: !!mask && !!beaches && state.status === 'ready', at }), [recent, tracks, ranked, beaches, mask, state.status, at]);
}

const Ctx = createContext<Outlook | null>(null);

/** Computes the outlook once for the whole app. */
export function OutlookProvider({ children }: { children: ReactNode }) {
  const value = useOutlookValue();
  return createElement(Ctx.Provider, { value }, children);
}

export function useOutlook(): Outlook {
  const v = useContext(Ctx);
  if (!v) throw new Error('useOutlook outside OutlookProvider');
  return v;
}
