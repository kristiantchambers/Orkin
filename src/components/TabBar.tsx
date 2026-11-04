import { useEffect, useRef, useState } from 'react';
import { useStore, viewHref, type View } from '../state/store';
import { Icon } from './Icon';

const TABS: { id: View; label: string; icon: Parameters<typeof Icon>[0]['name'] }[] = [
  { id: 'now', label: 'Now', icon: 'sparkle' },
  { id: 'beach', label: 'Beaches', icon: 'target' },
  { id: 'alerts', label: 'Alerts', icon: 'bell' },
];
const MORE: { id: View; label: string }[] = [
  { id: 'chart', label: 'Chart & all reports' },
  { id: 'patterns', label: 'Patterns' },
  { id: 'listening', label: 'Listening' },
  { id: 'sources', label: 'Sources & data' },
];

/** Phone navigation: a bottom tab bar (hidden on wide screens, where the top nav has every view). */
export function TabBar() {
  const { state, setView, dispatch } = useStore();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const current = state.view === 'shore' ? 'beach' : state.view;
  const inMore = MORE.some((m) => m.id === current);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!menu.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const go = (v: View) => { setOpen(false); setView(v); };
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map((t) => (
        <a key={t.id} href={viewHref(t.id)} className="tabbar__tab" aria-current={current === t.id ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(t.id); }}>
          <Icon name={t.icon} size={20} />
          <span>{t.label}</span>
          {t.id === 'alerts' && state.prefs.beachAlerts.some((r) => r.enabled) && <i className="tabbar__dot" aria-label="alerts on" />}
        </a>
      ))}
      <div className="tabbar__more" ref={menu}>
        <button className="tabbar__tab" aria-expanded={open} aria-haspopup="menu" aria-current={inMore ? 'page' : undefined} onClick={() => setOpen(!open)}>
          <Icon name="list" size={20} />
          <span>More</span>
        </button>
        {open && (
          <div className="tabbar__menu" role="menu">
            {MORE.map((m) => (
              <button key={m.id} role="menuitem" className="tabbar__item" aria-current={current === m.id ? 'page' : undefined} onClick={() => go(m.id)}>{m.label}</button>
            ))}
            <button role="menuitem" className="tabbar__item" onClick={() => { setOpen(false); dispatch({ type: 'savedOpen', open: true }); }}>Saved on this device</button>
          </div>
        )}
      </div>
    </nav>
  );
}
