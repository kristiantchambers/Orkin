/**
 * Fixed demo clock. All relative times and playback are computed against
 * DEMO_NOW so the prototype tells a coherent story whenever it is opened.
 */
export const DEMO_NOW = new Date('2026-10-24T16:40:00-07:00').getTime();
export const DEMO_START = new Date('2026-10-20T06:00:00-07:00').getTime();
export const TZ = 'America/Los_Angeles';

export const HOUR = 3_600_000;
export const MINUTE = 60_000;

const fmtTime = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const fmtDay = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' });
const fmtFull = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
});
const fmtTzName = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'short' });

export const toMs = (iso: string) => new Date(iso).getTime();

export function formatTime(ms: number) { return fmtTime.format(ms); }
export function formatDay(ms: number) { return fmtDay.format(ms); }
export function formatFull(ms: number) { return fmtFull.format(ms); }
export function tzAbbrev(ms: number) {
  return fmtTzName.formatToParts(ms).find((p) => p.type === 'timeZoneName')?.value ?? 'PT';
}

/** "4:40 PM PDT" */
export function formatTimeTz(ms: number) { return `${formatTime(ms)} ${tzAbbrev(ms)}`; }

/** Human relative duration, e.g. "22 min", "3 h 10 min", "2 days". */
export function formatDuration(ms: number): string {
  const abs = Math.abs(ms);
  const mins = Math.round(abs / MINUTE);
  if (mins < 1) return 'under a minute';
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours < 24) return rem ? `${hours} h ${rem} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return remH ? `${days} d ${remH} h` : `${days} day${days > 1 ? 's' : ''}`;
}

export function formatAgo(ms: number, now: number) {
  const diff = now - ms;
  if (diff < 0) return `in ${formatDuration(diff)}`;
  return `${formatDuration(diff)} ago`;
}

/** Start of the local (Los Angeles) day containing ms. */
export function localDayKey(ms: number) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
}
