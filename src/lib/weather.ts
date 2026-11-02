/**
 * Illustrative weather for the demo week. It is NOT observed weather: it is a
 * plausible late-October Puget Sound sequence (marine layer mornings, a grey
 * drizzly day, a crisp clear one) so the shoreline has changing light. The UI
 * labels it "illustrative".
 */
const TZ = 'America/Los_Angeles'; // same as lib/time (kept local so node tests can import this file)

export interface Weather {
  /** cloud cover 0–1 */
  cover: number;
  /** aerial haze 0–1 */
  haze: number;
  /** low mist over the water 0–1 */
  mist: number;
  label: string;
}

interface DayPlan {
  am: { cover: number; mist: number };
  pm: { cover: number; mist: number };
  haze: number;
  am_label: string;
  pm_label: string;
}

// keyed by local date (YYYY-MM-DD); days outside the table use `fallback`
const PLAN: Record<string, DayPlan> = {
  '2026-10-20': { am: { cover: 0.85, mist: 0.75 }, pm: { cover: 0.3, mist: 0.05 }, haze: 0.35, am_label: 'Marine layer', pm_label: 'Clearing' },
  '2026-10-21': { am: { cover: 0.95, mist: 0.35 }, pm: { cover: 0.92, mist: 0.3 }, haze: 0.8, am_label: 'Overcast, drizzle', pm_label: 'Overcast' },
  '2026-10-22': { am: { cover: 0.08, mist: 0.3 }, pm: { cover: 0.12, mist: 0 }, haze: 0.15, am_label: 'Clear, mist on the water', pm_label: 'Clear' },
  '2026-10-23': { am: { cover: 0.5, mist: 0.15 }, pm: { cover: 0.6, mist: 0.05 }, haze: 0.45, am_label: 'High cloud', pm_label: 'High cloud' },
  '2026-10-24': { am: { cover: 0.7, mist: 0.85 }, pm: { cover: 0.32, mist: 0.04 }, haze: 0.3, am_label: 'Fog', pm_label: 'Broken cloud' },
};
const fallback: DayPlan = { am: { cover: 0.5, mist: 0.3 }, pm: { cover: 0.4, mist: 0.05 }, haze: 0.4, am_label: 'Patchy cloud', pm_label: 'Patchy cloud' };

const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function local(ms: number) {
  const p = Object.fromEntries(parts.formatToParts(ms).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: +p.hour + +p.minute / 60 };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function within(plan: DayPlan, hour: number): Weather {
  const t = smooth(9, 14, hour);
  // mist rises again after dark on days that start misty
  const evening = smooth(19, 24, hour) * plan.am.mist * 0.5;
  return {
    cover: lerp(plan.am.cover, plan.pm.cover, t),
    mist: Math.min(1, lerp(plan.am.mist, plan.pm.mist, smooth(8.5, 12.5, hour)) + evening),
    haze: plan.haze,
    label: t < 0.5 ? plan.am_label : plan.pm_label,
  };
}

export function weatherAt(ms: number): Weather {
  const { day, hour } = local(ms);
  const today = within(PLAN[day] ?? fallback, hour);
  // blend into the next morning over the last two hours of the day, so midnight has no seam
  if (hour > 22) {
    const next = local(ms + 3 * 3_600_000);
    const tomorrow = within(PLAN[next.day] ?? fallback, 0);
    const k = smooth(22, 24, hour);
    return {
      cover: lerp(today.cover, tomorrow.cover, k),
      mist: lerp(today.mist, tomorrow.mist, k),
      haze: lerp(today.haze, tomorrow.haze, k),
      label: today.label,
    };
  }
  return today;
}
