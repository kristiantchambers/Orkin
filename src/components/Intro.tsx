import { useEffect, useRef } from 'react';
import { useStore } from '../state/store';
import { Wordmark } from './Wordmark';

export function Intro() {
  const { dispatch } = useStore();
  const btn = useRef<HTMLButtonElement>(null);
  const close = () => dispatch({ type: 'introOpen', open: false });
  useEffect(() => {
    btn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="intro" role="dialog" aria-modal="true" aria-labelledby="intro-title">
      <div className="intro__scrim" aria-hidden="true" />
      <div className="intro__inner">
        <h1 id="intro-title" className="sr-only">Orkin</h1>
        <Wordmark large />
        <p className="intro__tagline serif">Follow their stories through the sea</p>
        <p className="intro__lede">
          Orca sighting reports from across the Salish Sea — from Point Defiance and Vashon to the San Juan Islands — gathered into one quiet place to watch and wonder.
        </p>
        <div className="intro__actions">
          <button ref={btn} className="btn btn--primary intro__enter" onClick={close}>
            Enter the sea
          </button>
          <span className="intro__demo"><span className="tag tag--demo">Demo data</span> Simulated reports · fixed demo clock</span>
        </div>
      </div>
      <p className="intro__credit">Artistic impression of orcas at night · not a live view</p>
    </div>
  );
}
