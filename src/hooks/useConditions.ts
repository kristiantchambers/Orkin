import { useEffect, useState } from 'react';
import type { Beach } from '../lib/beachScore';
import { fetchHourly, fetchTides, type HourForecast, type TideEvent } from '../lib/conditions';
import { IS_DEMO } from '../state/store';

export interface BeachConditions { hours: HourForecast[]; tides: TideEvent[] }

/** NWS hourly forecast and NOAA tides for a few beaches (live mode only; cached 30 min). */
export function useConditions(beaches: Beach[]) {
  const [map, setMap] = useState<Map<string, BeachConditions>>(new Map());
  const key = beaches.map((b) => b.id).join(',');
  useEffect(() => {
    if (IS_DEMO || !beaches.length) return;
    let live = true;
    Promise.all(beaches.map(async (b) => {
      const [hours, tides] = await Promise.all([
        b.nws ? fetchHourly(b.nws).catch(() => []) : Promise.resolve([] as HourForecast[]),
        b.tide ? fetchTides(b.tide.station).catch(() => []) : Promise.resolve([] as TideEvent[]),
      ]);
      return [b.id, { hours, tides }] as const;
    })).then((rows) => {
      if (!live) return;
      setMap((m) => { const n = new Map(m); rows.forEach(([id, c]) => n.set(id, c)); return n; });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return map;
}
