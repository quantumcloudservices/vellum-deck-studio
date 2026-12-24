import React from 'react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Keep visible in console for debugging
    console.error('Vellum ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-[60vh] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] p-6 text-center space-y-3">
            <h2 className="text-[18px] font-semibold text-[var(--ink)]">
              Something went wrong in Playtest
            </h2>
            <p className="text-[12px] font-mono-num text-[var(--danger)] break-words">
              {String(this.state.error?.message || this.state.error)}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null });
                this.props.onReset?.();
              }}
              className="px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium cursor-pointer"
            >
              Return to Lobby
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
