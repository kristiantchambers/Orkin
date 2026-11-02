import { useState } from 'react';
import { DirectionArrow, VerificationShape } from '../../components/Badges';
import { Icon } from '../../components/Icon';
import { AGE_BUCKETS, VERIFICATION_LABEL } from '../../lib/labels';
import type { VerificationStatus } from '../../data/types';

export function Legend() {
  const [open, setOpen] = useState(() => window.innerHeight > 760);
  return (
    <div className={`legend${open ? '' : ' is-closed'}`}>
      <button className="legend__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="layers" size={14} /> Legend <Icon name={open ? 'chevronDown' : 'chevronUp'} size={12} />
      </button>
      {open && (
        <div className="legend__body">
          <div className="legend__group">
            <span className="legend__title">Population</span>
            <span className="legend__row"><span className="lg-glyph lg-glyph--southern-resident">S</span>Southern Resident</span>
            <span className="legend__row"><span className="lg-glyph lg-glyph--biggs">B</span>Bigg’s</span>
            <span className="legend__row"><span className="lg-glyph lg-glyph--unknown">?</span>Unknown</span>
          </div>
          <div className="legend__group">
            <span className="legend__title">Verification (shape)</span>
            {(Object.keys(VERIFICATION_LABEL) as VerificationStatus[]).map((v) => (
              <span key={v} className="legend__row"><VerificationShape status={v} size={14} />{VERIFICATION_LABEL[v]}</span>
            ))}
          </div>
          <div className="legend__group">
            <span className="legend__title">Time since observation (brightness)</span>
            {AGE_BUCKETS.map((b, i) => (
              <span key={b.id} className="legend__row"><span className="lg-age" style={{ opacity: [1, 0.8, 0.55, 0.35][i] }} />{b.label}</span>
            ))}
          </div>
          <div className="legend__group legend__group--wide">
            <span className="legend__row"><span className="lg-area" />Approximate area or listening range</span>
            <span className="legend__row"><span className="lg-dash" />Inferred link between observations of one group — not a route</span>
            <span className="legend__row"><span className="lg-arrow"><DirectionArrow direction="NE" /></span>Reported travel direction</span>
          </div>
        </div>
      )}
    </div>
  );
}
