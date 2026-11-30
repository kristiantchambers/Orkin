import type { SourceStatus } from '../../data/types';
import { DATA_SOURCES } from '../../data/sources';
import { Icon } from '../../components/Icon';
import { IS_DEMO } from '../../state/store';

const STATUS: Record<SourceStatus, { label: string; help: string }> = {
  connected: { label: 'Connected', help: 'Live reports from this source appear in Orkin.' },
  'via-acartia': { label: 'Via Acartia', help: 'Reports from this source reach Orkin through the Acartia cooperative.' },
  'demo-data': { label: 'Demo data', help: 'Simulated records shown in this prototype.' },
  'potential-integration': { label: 'Potential integration', help: 'A source Orkin could work with in future, with permission.' },
  'requires-access-review': { label: 'Requires access review', help: 'Needs an agreement, approved API access, or terms review before any use.' },
  'not-connected': { label: 'Not connected', help: 'No data is collected from this source.' },
};

function StatusTag({ status }: { status: SourceStatus }) {
  return (
    <span className={`stag stag--${status}`} title={STATUS[status].help}>
      <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
        {status === 'connected' && <circle cx="8" cy="8" r="5" fill="currentColor" />}
        {status === 'via-acartia' && <><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" /><circle cx="8" cy="8" r="2.2" fill="currentColor" /></>}
        {status === 'demo-data' && <path d="M8 2.5L13.5 8 8 13.5 2.5 8z" fill="none" stroke="currentColor" strokeWidth="1.6" />}
        {status === 'potential-integration' && <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.4 2" />}
        {status === 'requires-access-review' && <path d="M5 7V5.5a3 3 0 016 0V7M4 7h8v6H4z" fill="none" stroke="currentColor" strokeWidth="1.4" />}
        {status === 'not-connected' && <><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M4.5 11.5l7-7" stroke="currentColor" strokeWidth="1.4" /></>}
      </svg>
      {STATUS[status].label}
    </span>
  );
}

export default function SourcesView() {
  return (
    <main id="main" className="page sources">
      <header className="page__hero">
        <p className="eyebrow">Connection overview</p>
        <h1 className="page__title serif">Sources</h1>
        <p className="page__lede">
          {IS_DEMO
            ? <>You are in <strong>demo mode</strong>: every report here is simulated. <a href="./">Switch to live reports</a>.</>
            : <>Live orca reports come from <strong>Acartia</strong>, the Salish Sea data cooperative, which pools Orca Network, Orcasound, Whale Alert and other reporters. Patterns and Listening still use illustrative data. “Where to go” windows are Orkin’s own estimates, not the reporters’.</>}
        </p>
      </header>

      <section className="skey" aria-labelledby="skey-title">
        <h2 id="skey-title" className="eyebrow">What the labels mean</h2>
        <dl className="skey__list">
          {(Object.keys(STATUS) as SourceStatus[]).map((s) => (
            <div key={s}>
              <dt><StatusTag status={s} /></dt>
              <dd>{STATUS[s].help}</dd>
            </div>
          ))}
        </dl>
      </section>

      <ul className="slist" aria-label="Data sources">
        {DATA_SOURCES.map((src) => (
          <li key={src.id} className={`srow${src.id === 'orkin-demo' ? ' srow--demo' : ''}`}>
            <div className="srow__main">
              <div className="srow__title">
                <h2 className="serif">{src.name}</h2>
                <span className="srow__kind">{src.kind}</span>
              </div>
              <p className="srow__desc">{src.description}</p>
              <p className="srow__plan"><span className="srow__plan-label">{src.id === 'orkin-demo' ? 'Today' : 'Proposed'}</span> {src.proposedIntegration}</p>
            </div>
            <div className="srow__side">
              <div className="srow__tags">{src.statuses.map((s) => <StatusTag key={s} status={s} />)}</div>
              {src.url && (
                <a className="srow__link" href={src.url} target="_blank" rel="noopener noreferrer">
                  {src.urlLabel ?? 'Official site'} <Icon name="external" size={12} />
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>

      <section className="callouts">
        <div className="callout">
          <h2 className="serif">Public isn’t the same as permitted</h2>
          <p>
            A sighting posted publicly can still be off-limits for automated collection. Terms of service, community rules, privacy and the observer’s own wishes all apply. Orkin will only ingest data through agreements, official APIs or partner feeds. It will never scrape Facebook groups, Reddit or other sites.
          </p>
        </div>
        <div className="callout">
          <h2 className="serif">How a live source would plug in</h2>
          <p>
            Each source would be a small adapter that implements Orkin’s provider interface. It would return normalized reports and keep the original reference, attribution and verification status. Duplicates are linked, never merged. Coordinates from unrelated groups are never averaged. The integration notes in the repository (<code>docs/INTEGRATION.md</code>) list what each feed would need.
          </p>
        </div>
      </section>
    </main>
  );
}
