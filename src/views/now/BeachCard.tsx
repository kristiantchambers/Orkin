import type { BeachOutlook } from '../../lib/beachScore';
import { distanceLabel } from '../../lib/geo';
import { describeBearing } from '../../lib/describe';
import { positionAt } from '../../lib/projection';
import { distanceM, bearingDeg } from '../../lib/geo';
import { who } from '../../lib/nowSummary';
import type { Viewing } from '../../lib/conditions';

const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' });
const round5 = (ms: number) => Math.round(ms / 300_000) * 300_000;

export const CHANCE_LABEL = { 'in-view': 'Could be in view now', likely: 'Likely to pass', possible: 'Possible' } as const;

export function windowText(o: BeachOutlook, now: number) {
  const end = fmt.format(round5(o.end));
  return o.start <= now ? `now until about ${end}` : `${fmt.format(round5(o.start))}–${end}`;
}

/** Where to look at the closest moment, in landmark terms. */
export function lookText(o: BeachOutlook, now: number) {
  // the closest moment's position, for a landmark-relative description
  let best: { d: number; b: number } = { d: o.nearestM, b: o.lookBearing };
  for (let t = Math.max(0, (o.start - now) / 60_000); t <= (o.end - now) / 60_000; t += 5) {
    const [lon, lat] = positionAt(o.track, now, t, 0.5);
    const d = distanceM(o.beach.lat, o.beach.lon, lat, lon);
    if (d < best.d) best = { d, b: bearingDeg(o.beach.lat, o.beach.lon, lat, lon) };
  }
  return describeBearing(o.beach, best.b, best.d);
}

export function BeachCard({ outlook: o, now, fromYouM, onOpen, viewing, tide }: { outlook: BeachOutlook; now: number; fromYouM: number | null; onOpen: () => void; viewing?: Viewing | null; tide?: string | null }) {
  return (
    <li>
      <button className={`bcard bcard--${o.chance}${o.dark ? ' bcard--dark' : ''}`} onClick={onOpen}>
        <span className="bcard__top">
          <span className="bcard__name serif">{o.beach.name}</span>
          <span className={`chance chance--${o.chance}`}>{CHANCE_LABEL[o.chance]}</span>
        </span>
        <span className="bcard__area">{o.beach.area}{fromYouM !== null && <> · {distanceLabel(fromYouM)} from you</>}</span>
        <span className="bcard__when">{windowText(o, now)}</span>
        <span className="bcard__look">Look {lookText(o, now)}</span>
        {(viewing || tide) && (
          <span className={`bcard__wx${viewing && viewing.factor <= 0.5 ? ' bcard__wx--poor' : ''}`}>
            {viewing?.summary}{viewing && tide ? ' · ' : ''}{tide && `Tide ${tide.charAt(0).toLowerCase()}${tide.slice(1)}`}
          </span>
        )}
        <span className="bcard__meta">
          {who(o.track.report)}
          {o.dark && <span className="tag">After dark</span>}
          {o.track.confidence === 'low' && <span className="tag">Low confidence</span>}
        </span>
      </button>
    </li>
  );
}
