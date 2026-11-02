/**
 * The Point Defiance–Tahlequah ferry, on an ILLUSTRATIVE schedule (not WSF's
 * timetable): a departure from each side roughly every 50 minutes from 5 AM
 * to 11 PM, about 15 minutes across. The route ends are the real terminals.
 */
const PD = { lat: 47.3058, lon: -122.5143 };
const TQ = { lat: 47.3318, lon: -122.5072 };
const TZ_OFFSET_H = -7; // demo week is in PDT
const CYCLE = 50; // minutes between departures from the same side
const CROSS = 15; // minutes on the water

export function ferryAt(ms: number): { lat: number; lon: number; heading: number } | null {
  const local = new Date(ms + TZ_OFFSET_H * 3_600_000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes() + local.getUTCSeconds() / 60;
  if (minutes < 5 * 60 || minutes > 23 * 60) return null;
  const t = (minutes - 5 * 60) % CYCLE;
  // leave Point Defiance at :00 of the cycle, Tahlequah at :25
  let from = PD, to = TQ, k = -1;
  if (t < CROSS) k = t / CROSS;
  else if (t >= 25 && t < 25 + CROSS) { from = TQ; to = PD; k = (t - 25) / CROSS; }
  if (k < 0) return null;
  const e = k * k * (3 - 2 * k); // ease out of and into the slips
  const lat = from.lat + (to.lat - from.lat) * e;
  const lon = from.lon + (to.lon - from.lon) * e;
  const heading = (Math.atan2((to.lon - from.lon) * Math.cos((lat * Math.PI) / 180), to.lat - from.lat) * 180) / Math.PI;
  return { lat, lon, heading: (heading + 360) % 360 };
}
