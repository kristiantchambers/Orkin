/**
 * While Orkin is open, check each new outlook against the beach alert rules
 * and notify once per group per beach. When the app is closed, the Worker
 * sends the same alerts by Web Push (see worker/).
 */
import { useEffect, useRef } from 'react';
import { useStore, IS_DEMO } from '../state/store';
import { useOutlook } from './useOutlook';
import { alertKey, alertText, matchesRule } from '../lib/alerts';

const SENT_KEY = 'orkin.alerts.sent.v1';
const REPEAT_MS = 2 * 3_600_000;

function loadSent(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(SENT_KEY) ?? '{}'); } catch { return {}; }
}
function saveSent(s: Record<string, number>) {
  try { localStorage.setItem(SENT_KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

export async function showNotification(title: string, body: string, tag: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.showNotification(title, { body, tag, icon: `${import.meta.env.BASE_URL}icons/icon-192.png`, badge: `${import.meta.env.BASE_URL}icons/badge-72.png`, data: { url: `${location.origin}${import.meta.env.BASE_URL}#/beach` } }); return true; }
    new Notification(title, { body, tag });
    return true;
  } catch { return false; }
}

export function useAlertWatcher() {
  const { state, toast } = useStore();
  const { ranked, ready } = useOutlook();
  const sent = useRef(loadSent());
  useEffect(() => {
    if (!ready || IS_DEMO && state.cursor < state.now) return;
    const rules = state.prefs.beachAlerts.filter((r) => r.enabled);
    if (!rules.length) return;
    const now = state.now;
    // forget old notices
    for (const [k, t] of Object.entries(sent.current)) if (now - t > 12 * 3_600_000) delete sent.current[k];
    for (const o of ranked) {
      const rule = rules.find((r) => matchesRule(r, o, now));
      if (!rule) continue;
      const key = alertKey(o);
      if (sent.current[key] && now - sent.current[key] < REPEAT_MS) continue;
      sent.current[key] = now;
      const { title, body } = alertText(o, now);
      toast({ kind: IS_DEMO ? 'demo-alert' : 'info', title: IS_DEMO ? `Demo alert · ${title}` : title, body, reportId: o.track.report.id });
      if (!IS_DEMO && document.hidden) void showNotification(title, body, key);
    }
    saveSent(sent.current);
  }, [ranked, ready, state.prefs.beachAlerts, state.now, state.cursor, toast]);
}
