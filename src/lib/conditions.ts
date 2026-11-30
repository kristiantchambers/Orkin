/**
 * Real viewing conditions for a beach: the NWS hourly forecast (fog, rain,
 * wind) and NOAA tide predictions. Pure parsing and scoring, plus small
 * cached fetchers (api.weather.gov and api.tidesandcurrents.noaa.gov are
 * CORS-open and need no key).
 */
export interface HourForecast { start: number; end: number; text: string; pop: number; windMph: number }
export interface TideEvent { at: number; type: 'H' | 'L'; ft: number }

export type Sky = 'fog' | 'heavy-rain' | 'rain' | 'windy' | 'cloudy' | 'clear';

export interface Viewing {
  sky: Sky;
  /** Multiplies how likely you are to spot whales (1 = no penalty). */
  factor: number;
  /** "Fog until 11 AM", "Light rain likely", "Clear". */
  summary: string;
}

const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });
const fmtHour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric' });

export function parseHourly(raw: unknown): HourForecast[] {
  const periods = (raw as { properties?: { periods?: { startTime: string; endTime: string; shortForecast: string; probabilityOfPrecipitation?: { value: number | null }; windSpeed?: string }[] } })?.properties?.periods ?? [];
  return periods
    .map((p) => ({
      start: Date.parse(p.startTime),
      end: Date.parse(p.endTime),
      text: p.shortForecast ?? '',
      pop: p.probabilityOfPrecipitation?.value ?? 0,
      windMph: Math.max(0, ...((p.windSpeed ?? '').match(/\d+/g) ?? ['0']).map(Number)),
    }))
    .filter((h) => Number.isFinite(h.start) && Number.isFinite(h.end));
}

/** NOAA "YYYY-MM-DD HH:MM" in GMT (we always request time_zone=gmt). */
export function parseTides(raw: unknown): TideEvent[] {
  const list = (raw as { predictions?: { t: string; v: string; type: string }[] })?.predictions ?? [];
  return list
    .map((p) => ({ at: Date.parse(p.t.replace(' ', 'T') + 'Z'), type: (p.type === 'H' ? 'H' : 'L') as 'H' | 'L', ft: Number(p.v) }))
    .filter((t) => Number.isFinite(t.at));
}

export function skyOf(h: HourForecast): Sky {
  const t = h.text.toLowerCase();
  if (/fog|haze|smoke/.test(t)) return 'fog';
  if (/heavy|thunder/.test(t) || (/rain|showers/.test(t) && h.pop >= 80)) return 'heavy-rain';
  if (/rain|showers|drizzle|snow/.test(t) && !/slight chance/.test(t) && h.pop >= 40) return 'rain';
  if (h.windMph >= 20) return 'windy';
  if (/sunny|clear/.test(t)) return 'clear';
  return 'cloudy';
}

/** Fog hides fins almost entirely; rain and whitecaps make blows and fins hard to pick out. */
export const SKY_FACTOR: Record<Sky, number> = { fog: 0.25, 'heavy-rain': 0.5, rain: 0.75, windy: 0.7, cloudy: 1, clear: 1 };
const SKY_WORD: Record<Sky, string> = { fog: 'Fog', 'heavy-rain': 'Heavy rain', rain: 'Rain', windy: 'Windy, whitecaps likely', cloudy: 'Cloudy, good contrast', clear: 'Clear' };

/** Viewing conditions over a window: the worst hour sets the factor; the summary says when it changes. */
export function viewingFor(hours: HourForecast[], start: number, end: number): Viewing | null {
  const inWin = hours.filter((h) => h.end > start && h.start < Math.max(end, start + 1));
  if (!inWin.length) return null;
  const skies = inWin.map(skyOf);
  const worst = skies.reduce((w, s) => (SKY_FACTOR[s] < SKY_FACTOR[w] ? s : w), skies[0]);
  let summary = SKY_WORD[worst];
  if (worst !== 'cloudy' && worst !== 'clear') {
    // when does it clear?
    const after = hours.filter((h) => h.start >= inWin[0].start);
    const clearAt = after.find((h) => SKY_FACTOR[skyOf(h)] >= 0.9);
    const firstBad = inWin.findIndex((h) => skyOf(h) === worst);
    if (firstBad === 0 && clearAt && clearAt.start < end + 3 * 3_600_000) summary = `${SKY_WORD[worst]} until ${fmtHour.format(clearAt.start)}`;
    else if (firstBad > 0) summary = `${SKY_WORD[worst]} from ${fmtHour.format(inWin[firstBad].start)}`;
  } else if (inWin[0].text) {
    summary = inWin[0].text;
  }
  return { sky: worst, factor: SKY_FACTOR[worst], summary };
}

/** "Falling, low 2:04 PM (2.2 ft)". */
export function tideText(tides: TideEvent[], at: number): string | null {
  const next = tides.find((t) => t.at > at);
  if (!next) return null;
  return `${next.type === 'L' ? 'Falling' : 'Rising'}, ${next.type === 'L' ? 'low' : 'high'} ${fmt.format(next.at)} (${next.ft.toFixed(1)} ft)`;
}

/** NWS hour → the panorama's sky parameters (cover, haze, mist) with the forecast's own words. */
export function weatherFromForecast(hours: HourForecast[], ms: number): { cover: number; haze: number; mist: number; label: string } | null {
  const h = hours.find((x) => ms >= x.start && ms < x.end);
  if (!h) return null;
  const t = h.text.toLowerCase();
  const sky = skyOf(h);
  const cover = /^(sunny|clear)/.test(t) ? 0.08 : /mostly (sunny|clear)/.test(t) ? 0.25 : /partly/.test(t) ? 0.5 : /mostly cloudy/.test(t) ? 0.75 : sky === 'rain' || sky === 'heavy-rain' ? 0.95 : /cloudy|overcast/.test(t) ? 0.92 : 0.6;
  const mist = sky === 'fog' ? 0.85 : sky === 'rain' || sky === 'heavy-rain' ? 0.3 : 0.05;
  const haze = sky === 'fog' ? 0.9 : sky === 'rain' || sky === 'heavy-rain' ? 0.75 : 0.3;
  return { cover, haze, mist, label: h.text };
}

// ── fetchers (cached 30 min) ──

const TTL = 30 * 60_000;
const cache = new Map<string, { at: number; p: Promise<unknown> }>();
function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.p as Promise<T>;
  const p = load();
  cache.set(key, { at: Date.now(), p });
  p.catch(() => cache.delete(key));
  return p;
}

export function fetchHourly(nws: { office: string; x: number; y: number }) {
  return cached(`nws:${nws.office}/${nws.x},${nws.y}`, async () => {
    const r = await fetch(`https://api.weather.gov/gridpoints/${nws.office}/${nws.x},${nws.y}/forecast/hourly`, { headers: { Accept: 'application/geo+json' } });
    if (!r.ok) throw new Error(`NWS ${r.status}`);
    return parseHourly(await r.json());
  });
}

export function fetchTides(station: string, now = Date.now()) {
  const d = new Date(now - 6 * 3_600_000);
  const ymd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  return cached(`tide:${station}:${ymd}`, async () => {
    const r = await fetch(`https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&station=${station}&begin_date=${ymd}&range=48&datum=MLLW&time_zone=gmt&units=english&interval=hilo&format=json&application=orkin`);
    if (!r.ok) throw new Error(`NOAA ${r.status}`);
    return parseTides(await r.json());
  });
}
