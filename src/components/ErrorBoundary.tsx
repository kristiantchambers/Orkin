import { Component, type ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode; label: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main id="main" className="page">
        <div className="empty" role="alert">
          <h2 className="serif">{this.props.label} couldn’t be shown</h2>
          <p>{this.state.error.message}</p>
          <button className="btn btn--primary" onClick={() => location.reload()}>Reload Orkin</button>
        </div>
      </main>
    );
  }
}
