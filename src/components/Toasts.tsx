import { useStore } from '../state/store';
import { Icon } from './Icon';

export function Toasts() {
  const { state, dispatch, openReport } = useStore();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {state.toasts.map((t) => (
        <div key={t.id} className={`toast toast--${t.kind}`}>
          <div className="toast__body">
            <span className="toast__title">
              {t.kind === 'demo-alert' && <Icon name="bell" size={14} />}
              {t.title}
            </span>
            <p>{t.body}</p>
            {t.reportId && (
              <button className="btn btn--sm" onClick={() => { openReport(t.reportId!); dispatch({ type: 'dismissToast', id: t.id }); }}>
                View report
              </button>
            )}
          </div>
          <button className="btn btn--ghost btn--icon btn--sm" aria-label="Dismiss" onClick={() => dispatch({ type: 'dismissToast', id: t.id })}>
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
