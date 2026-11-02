import type { Summary } from '../../lib/reports';

export function SummaryBlock({ summary }: { summary: Summary | null }) {
  if (!summary) return null;
  return (
    <section className="summary" aria-labelledby="summary-title">
      <h2 id="summary-title" className="eyebrow">Summary <span className="summary__basis">· generated from the reports shown</span></h2>
      <p className="summary__headline serif">{summary.headline}</p>
      {summary.details.map((d) => (
        <p key={d} className="summary__detail">{d}</p>
      ))}
      {summary.interpretation && (
        <p className="summary__interp">
          <span className="summary__interp-label">Interpretation</span> {summary.interpretation}
        </p>
      )}
    </section>
  );
}
