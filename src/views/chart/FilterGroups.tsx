import type { Population, RegionId, SourceType, VerificationStatus } from '../../data/types';
import { REGIONS } from '../../data/geography';
import { POPULATION_LABEL, SOURCE_TYPE_LABEL, VERIFICATION_LABEL } from '../../lib/labels';
import { TIME_WINDOWS, type Filters, type TimeWindow } from '../../lib/reports';
import { useStore } from '../../state/store';

export type FilterKey = 'window' | 'regions' | 'populations' | 'verification' | 'sourceTypes';

export const FILTER_TITLES: Record<FilterKey, string> = {
  window: 'Time window',
  regions: 'Region',
  populations: 'Population',
  verification: 'Verification',
  sourceTypes: 'Source type',
};

const OPTIONS = {
  regions: REGIONS.map((r) => ({ id: r.id as RegionId, label: r.name })),
  populations: (['southern-resident', 'biggs', 'unknown'] as Population[]).map((id) => ({ id, label: POPULATION_LABEL[id] })),
  verification: (Object.keys(VERIFICATION_LABEL) as VerificationStatus[]).map((id) => ({ id, label: VERIFICATION_LABEL[id] })),
  sourceTypes: (Object.keys(SOURCE_TYPE_LABEL) as SourceType[]).map((id) => ({ id, label: SOURCE_TYPE_LABEL[id] })),
};

function toggle<T>(list: T[], v: T) {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

/** One filter group as accessible chips. Used in desktop popovers and the mobile sheet. */
export function FilterGroup({ k, compact }: { k: FilterKey; compact?: boolean }) {
  const { state, dispatch } = useStore();
  const f = state.filters;
  const titleId = `fg-${k}${compact ? '-c' : ''}`;
  if (k === 'window') {
    return (
      <fieldset className="fgroup">
        <legend className="eyebrow" id={titleId}>{FILTER_TITLES.window}</legend>
        <div className="fgroup__chips" role="radiogroup" aria-labelledby={titleId}>
          {TIME_WINDOWS.map((w) => (
            <button key={w.id} className="chip" role="radio" aria-checked={f.window === w.id} onClick={() => dispatch({ type: 'filters', patch: { window: w.id as TimeWindow } })}>
              {w.label}
            </button>
          ))}
        </div>
        <p className="note">Relative to the selected time on the timeline.</p>
      </fieldset>
    );
  }
  const opts = OPTIONS[k] as { id: string; label: string }[];
  const selected = f[k] as string[];
  return (
    <fieldset className="fgroup">
      <legend className="eyebrow" id={titleId}>{FILTER_TITLES[k]}</legend>
      <div className="fgroup__chips" role="group" aria-labelledby={titleId}>
        {opts.map((o) => (
          <button key={o.id} className="chip" role="checkbox" aria-checked={selected.includes(o.id)} onClick={() => dispatch({ type: 'filters', patch: { [k]: toggle(selected, o.id) } as Partial<Filters> })}>
            <span className="check" aria-hidden="true" />
            {o.label}
          </button>
        ))}
      </div>
      {selected.length > 0 && (
        <button className="btn btn--ghost btn--sm" onClick={() => dispatch({ type: 'filters', patch: { [k]: [] } as Partial<Filters> })}>
          Clear {FILTER_TITLES[k].toLowerCase()}
        </button>
      )}
    </fieldset>
  );
}

export function filterValueLabel(k: FilterKey, f: Filters): string {
  if (k === 'window') return TIME_WINDOWS.find((w) => w.id === f.window)!.label;
  const sel = f[k] as string[];
  if (!sel.length) return 'All';
  if (sel.length === 1) {
    const o = (OPTIONS[k] as { id: string; label: string }[]).find((x) => x.id === sel[0]);
    return o?.label ?? '1 selected';
  }
  return `${sel.length} selected`;
}
