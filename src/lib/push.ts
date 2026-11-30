/**
 * Web Push through the Orkin Worker. Active only when the build has both the
 * Worker URL (VITE_ORKIN_API) and its public VAPID key (VITE_VAPID_PUBLIC_KEY).
 * The subscription and the alert rules are sent to the Worker; nothing else.
 */
import type { BeachAlertRule } from '../state/prefs';
import { ORKIN_API } from '../data/providers/liveProvider';

const VAPID = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) || null;

export function pushAvailable() {
  return Boolean(ORKIN_API && VAPID && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window);
}

function urlB64ToUint8Array(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function currentSubscription() {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export async function subscribePush(rules: BeachAlertRule[]): Promise<boolean> {
  if (!pushAvailable()) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription())
      ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(VAPID!) }));
    const res = await fetch(`${ORKIN_API}/api/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: sub.toJSON(), rules }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncPushRules(rules: BeachAlertRule[]) {
  if (!pushAvailable()) return;
  const sub = await currentSubscription();
  if (!sub) return;
  if (!rules.some((r) => r.enabled)) {
    await fetch(`${ORKIN_API}/api/subscribe`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => undefined);
    await sub.unsubscribe().catch(() => undefined);
    return;
  }
  await subscribePush(rules);
}
