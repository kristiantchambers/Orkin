import { useState } from 'react';
import { useStore, IS_DEMO } from '../../state/store';
import { useOutlook } from '../../hooks/useOutlook';
import type { BeachAlertRule } from '../../state/prefs';
import type { Population } from '../../data/types';
import { POPULATION_LABEL } from '../../lib/labels';
import { matchesRule, alertText } from '../../lib/alerts';
import { pushAvailable, subscribePush, syncPushRules } from '../../lib/push';
import { Icon } from '../../components/Icon';

const QUIET: [number, number] = [21, 7];

function permission() {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

export default function AlertsView() {
  const { state, dispatch, toast } = useStore();
  const { beaches, ranked, at } = useOutlook();
  const rules = state.prefs.beachAlerts;
  const [picked, setPicked] = useState<string[]>(() => (state.prefs.homeBeach ? [state.prefs.homeBeach] : []));
  const [pop, setPop] = useState<Population | 'any'>('any');
  const [minChance, setMinChance] = useState<'likely' | 'possible'>('likely');
  const [quiet, setQuiet] = useState(true);
  const [perm, setPerm] = useState(permission());
  const [pushState, setPushState] = useState<'off' | 'on' | 'failed'>('off');

  const save = (next: BeachAlertRule[]) => {
    dispatch({ type: 'prefs', patch: { beachAlerts: next } });
    if (pushState === 'on') void syncPushRules(next);
  };

  const add = async () => {
    if (!picked.length) return;
    // ask for notifications only now, when they are wanted
    if (perm === 'default') {
      try { setPerm(await Notification.requestPermission()); } catch { /* unsupported */ }
    }
    const rule: BeachAlertRule = {
      id: Math.random().toString(36).slice(2), beachIds: picked, population: pop, minChance,
      quietHours: quiet ? QUIET : null, createdAt: Date.now(), enabled: true,
    };
    const next = [...rules, rule];
    save(next);
    if (pushAvailable() && Notification.permission === 'granted') {
      setPushState((await subscribePush(next)) ? 'on' : 'failed');
    }
    toast({ kind: 'info', title: 'Alert saved', body: `Orkin will tell you when orcas could pass ${names(picked)}.` });
  };

  const names = (ids: string[]) => {
    const n = ids.map((id) => beaches?.find((b) => b.id === id)?.name ?? id);
    return n.length <= 2 ? n.join(' or ') : `${n.slice(0, 2).join(', ')} or ${n.length - 2} more`;
  };

  const preview = (rule: BeachAlertRule) => {
    const o = ranked.find((x) => matchesRule({ ...rule, quietHours: null }, x, at));
    toast(o
      ? { kind: 'info', title: `Preview · ${alertText(o, at).title}`, body: alertText(o, at).body, reportId: o.track.report.id }
      : { kind: 'info', title: 'Preview', body: `Nothing matches right now. You’ll hear when orcas could pass ${names(rule.beachIds)}.` });
  };

  return (
    <main id="main" className="alerts">
      <div className="alerts__inner">
        <h1 className="serif">Alerts</h1>
        <p className="alerts__lede">
          Orkin tells you when reported orcas <em>could pass</em> a beach you choose, using the same estimate as “Where to go”. One notice per group per beach, never more than every two hours, and not after dark.
        </p>

        <section className="alerts__card" aria-labelledby="new-alert">
          <h2 id="new-alert">New alert</h2>
          <fieldset className="alerts__beaches">
            <legend>Beaches</legend>
            {(beaches ?? []).map((b) => (
              <label key={b.id} className="check">
                <input type="checkbox" checked={picked.includes(b.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, b.id] : picked.filter((x) => x !== b.id))} />
                <span>{b.name} <span className="check__sub">{b.area}</span></span>
              </label>
            ))}
          </fieldset>
          <div className="alerts__row">
            <label>
              <span>Whales</span>
              <select className="select" value={pop} onChange={(e) => setPop(e.target.value as Population | 'any')}>
                <option value="any">Any orcas</option>
                <option value="southern-resident">{POPULATION_LABEL['southern-resident']} only</option>
                <option value="biggs">{POPULATION_LABEL.biggs} only</option>
              </select>
            </label>
            <label>
              <span>How sure</span>
              <select className="select" value={minChance} onChange={(e) => setMinChance(e.target.value as 'likely' | 'possible')}>
                <option value="likely">Likely passes only</option>
                <option value="possible">Possible passes too</option>
              </select>
            </label>
          </div>
          <label className="check">
            <input type="checkbox" checked={quiet} onChange={(e) => setQuiet(e.target.checked)} />
            <span>Quiet hours, 9 PM to 7 AM</span>
          </label>
          <button className="btn btn--primary" disabled={!picked.length} onClick={add}><Icon name="bell" size={15} /> Save alert</button>
          <p className="note">
            {perm === 'denied'
              ? 'Notifications are blocked for this site, so alerts appear inside Orkin only. You can allow them in your browser settings.'
              : pushAvailable()
                ? 'Alerts reach this device even when Orkin is closed.'
                : 'Alerts arrive while Orkin is open (in a tab, or installed on your home screen). Push alerts with Orkin closed need the Orkin server, which is not connected in this build.'}
            {IS_DEMO && ' In demo mode, alerts are shown as demo messages.'}
          </p>
        </section>

        {rules.length > 0 && (
          <section aria-labelledby="your-alerts">
            <h2 id="your-alerts">Your alerts</h2>
            <ul className="alerts__list">
              {rules.map((r) => (
                <li key={r.id} className="alerts__rule">
                  <div>
                    <p className="alerts__rule-title">{names(r.beachIds)}</p>
                    <p className="note">
                      {r.population === 'any' ? 'Any orcas' : POPULATION_LABEL[r.population]} · {r.minChance === 'likely' ? 'likely passes' : 'possible passes too'}{r.quietHours ? ' · quiet 9 PM–7 AM' : ''}
                    </p>
                  </div>
                  <div className="alerts__rule-actions">
                    <label className="switch">
                      <input type="checkbox" checked={r.enabled} onChange={(e) => save(rules.map((x) => (x.id === r.id ? { ...x, enabled: e.target.checked } : x)))} />
                      <span>{r.enabled ? 'On' : 'Off'}</span>
                    </label>
                    <button className="btn btn--sm" onClick={() => preview(r)}>Preview</button>
                    <button className="btn btn--sm btn--icon" aria-label="Delete alert" onClick={() => save(rules.filter((x) => x.id !== r.id))}><Icon name="trash" size={14} /></button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        {pushState === 'failed' && <p className="note" role="alert">Couldn’t set up push alerts on this device. Alerts will still appear while Orkin is open.</p>}
      </div>
    </main>
  );
}
