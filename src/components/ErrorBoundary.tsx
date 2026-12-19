import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Unexpected workspace error.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[var(--fm-surface)] border border-[var(--fm-border)] rounded-xl p-6 space-y-4 shadow-[var(--fm-shadow)]">
            <div className="flex items-center gap-3 text-[var(--fm-danger-fg)]">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold text-[var(--fm-heading)]">Something went wrong</h2>
            </div>
            <p className="text-sm text-[var(--fm-muted)] leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="fm-focus inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Reload FairMeds
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
