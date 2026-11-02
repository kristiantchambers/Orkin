import { useEffect, useRef, useState } from 'react';
import type { Population, RegionId } from '../data/types';
import { REGIONS } from '../data/geography';
import { POPULATION_LABEL, regionName } from '../lib/labels';
import { formatAgo, toMs } from '../lib/time';
import { primaryReports } from '../lib/reports';
import { ruleLabel, useStore } from '../state/store';
import { Icon } from './Icon';

export function SavedDrawer() {
  const { state, dispatch, openReport, toggleBookmark, toast } = useStore();
  const { prefs } = state;
  const panel = useRef<HTMLDivElement>(null);
  const [region, setRegion] = useState<RegionId | 'any'>(prefs.savedRegion ?? 'dalco');
  const [pop, setPop] = useState<Population | 'any'>('biggs');
  const close = () => dispatch({ type: 'savedOpen', open: false });

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>('button, select')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bookmarks = state.reports.filter((r) => prefs.bookmarks.includes(r.id));

  const addRule = () => {
    const rule = { id: Math.random().toString(36).slice(2), regionId: region, population: pop, createdAt: Date.now(), enabled: true };
    dispatch({ type: 'prefs', patch: { alertRules: [...prefs.alertRules, rule] } });
  };

  const preview = (ruleId: string) => {
    const rule = prefs.alertRules.find((r) => r.id === ruleId);
    if (!rule) return;
    const match = primaryReports(state.reports)
      .filter((r) => (rule.regionId === 'any' || r.regionId === rule.regionId) && (rule.population === 'any' || r.population === rule.population))
      .sort((a, b) => toMs(b.observedAt) - toMs(a.observedAt))[0];
    toast({
      kind: 'demo-alert',
      title: 'Demo alert',
      body: match
        ? `Preview: ${POPULATION_LABEL[match.population]} report near ${match.locationLabel}, ${formatAgo(toMs(match.observedAt), state.cursor)}. Matches “${ruleLabel(rule)}”.`
        : `Preview: no demo reports currently match “${ruleLabel(rule)}”.`,
      reportId: match?.id,
    });
  };

  return (
    <div className="drawer-scrim" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="drawer" role="dialog" aria-modal="true" aria-labelledby="saved-title" ref={panel}>
        <div className="drawer__head">
          <h2 id="saved-title" className="serif">Saved on this device</h2>
          <button className="btn btn--ghost btn--icon" aria-label="Close" onClick={close}><Icon name="close" /></button>
        </div>
        <p className="note">Preferences are stored in this browser only. No account, no sync.</p>

        <section className="drawer__section" aria-labelledby="sv-region">
          <h3 id="sv-region" className="eyebrow">Saved region</h3>
          <p className="drawer__current">{prefs.savedRegion ? regionName(prefs.savedRegion) : 'None saved'}</p>
          <div className="drawer__row">
            <label className="sr-only" htmlFor="save-region">Region to save</label>
            <select id="save-region" className="select" value={region === 'any' ? 'dalco' : region} onChange={(e) => setRegion(e.target.value as RegionId)}>
              {REGIONS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <button className="btn btn--sm" onClick={() => {
              const id = (region === 'any' ? 'dalco' : region) as RegionId;
              dispatch({ type: 'prefs', patch: { savedRegion: id } });
              dispatch({ type: 'focusRegion', regionId: id });
            }}>Save region</button>
          </div>
          {prefs.savedRegion && (
            <div className="drawer__row">
              <button className="btn btn--sm" onClick={() => { dispatch({ type: 'filters', patch: { regions: [prefs.savedRegion!] } }); dispatch({ type: 'focusRegion', regionId: prefs.savedRegion }); close(); if (state.view !== 'chart') location.hash = '#/chart'; }}>
                Show reports in {regionName(prefs.savedRegion)}
              </button>
              <button className="btn btn--ghost btn--sm" onClick={() => dispatch({ type: 'prefs', patch: { savedRegion: null } })}>Clear</button>
            </div>
          )}
          <p className="note">The map opens on your saved region.</p>
        </section>

        <section className="drawer__section" aria-labelledby="sv-bm">
          <h3 id="sv-bm" className="eyebrow">Bookmarked reports · {bookmarks.length}</h3>
          {bookmarks.length === 0 ? (
            <p className="note">Bookmark a report from its detail view to keep it here.</p>
          ) : (
            <ul className="minilist">
              {bookmarks.map((b) => (
                <li key={b.id} className="minilist__row">
                  <button className="mini" onClick={() => { openReport(b.id); close(); }}>
                    <span className="mini__title">{b.locationLabel}</span>
                    <span className="mini__meta">{POPULATION_LABEL[b.population]} · {formatAgo(toMs(b.observedAt), state.cursor)}</span>
                  </button>
                  <button className="btn btn--ghost btn--icon btn--sm" aria-label={`Remove bookmark for ${b.locationLabel}`} onClick={() => toggleBookmark(b.id)}><Icon name="trash" size={15} /></button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="drawer__section" aria-labelledby="sv-alert">
          <h3 id="sv-alert" className="eyebrow">Sample alert rules</h3>
          <div className="drawer__grid">
            <label>
              <span className="note">Region</span>
              <select className="select" value={region} onChange={(e) => setRegion(e.target.value as RegionId | 'any')}>
                <option value="any">Any region</option>
                {REGIONS.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </label>
            <label>
              <span className="note">Population</span>
              <select className="select" value={pop} onChange={(e) => setPop(e.target.value as Population | 'any')}>
                <option value="any">Any population</option>
                <option value="southern-resident">Southern Resident</option>
                <option value="biggs">Bigg’s</option>
                <option value="unknown">Unknown</option>
              </select>
            </label>
          </div>
          <button className="btn btn--primary btn--sm" onClick={addRule}><Icon name="bell" size={14} /> Save alert rule</button>
          {prefs.alertRules.length > 0 && (
            <ul className="minilist">
              {prefs.alertRules.map((r) => (
                <li key={r.id} className="minilist__row rule">
                  <label className="rule__toggle">
                    <input type="checkbox" checked={r.enabled} onChange={() => dispatch({ type: 'prefs', patch: { alertRules: prefs.alertRules.map((x) => (x.id === r.id ? { ...x, enabled: !x.enabled } : x)) } })} />
                    <span>{ruleLabel(r)}</span>
                  </label>
                  <button className="btn btn--sm" onClick={() => preview(r.id)}>Preview</button>
                  <button className="btn btn--ghost btn--icon btn--sm" aria-label={`Delete rule ${ruleLabel(r)}`} onClick={() => dispatch({ type: 'prefs', patch: { alertRules: prefs.alertRules.filter((x) => x.id !== r.id) } })}><Icon name="trash" size={15} /></button>
                </li>
              ))}
            </ul>
          )}
          <p className="note drawer__notice">
            Alert rules are saved on this device. This prototype does not send background or push notifications and never asks for notification permission. Matching rules appear only as in-page “Demo alert” messages while Orkin is open — try “Simulate new report” on Explore.
          </p>
        </section>
      </div>
    </div>
  );
}
