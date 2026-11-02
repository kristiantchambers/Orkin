import { useEffect, useRef } from 'react';
import type { PanoManifest as ShoreManifest } from '../../shoreline/panorama/Panorama';
import { useStore } from '../../state/store';
import { regionName } from '../../lib/labels';
import { Icon } from '../../components/Icon';

export function VantagePicker({ manifest, onClose }: { manifest: ShoreManifest; onClose: () => void }) {
  const { state, dispatch } = useStore();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector('button')?.focus();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  const list = Object.values(manifest.vantages);
  return (
    <div className="picker-scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="picker" role="dialog" aria-modal="true" aria-labelledby="picker-title" ref={ref}>
        <div className="picker__head">
          <h2 id="picker-title" className="serif">Where are you standing?</h2>
          <button className="shore-icon" onClick={onClose} aria-label="Close"><Icon name="close" size={15} /></button>
        </div>
        <ul className="picker__list">
          {list.map((v) => (
            <li key={v.id}>
              <button className={`picker__item${state.vantageId === v.id ? ' is-current' : ''}`} onClick={() => { dispatch({ type: 'vantage', id: v.id }); onClose(); }}>
                <span className="serif picker__name">{v.name}</span>
                <span className="picker__area">{v.area}</span>
              </button>
            </li>
          ))}
        </ul>
        {state.prefs.savedRegion && (
          <p className="picker__note">Your saved region is {regionName(state.prefs.savedRegion)}. The chart opens there.</p>
        )}
        <p className="picker__note">Views are built from USGS elevation and aerial imagery. Each vantage is a real public shoreline.</p>
      </div>
    </div>
  );
}
