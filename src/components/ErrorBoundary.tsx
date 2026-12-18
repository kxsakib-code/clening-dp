import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { reportClientError } from '../lib/supabaseService';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || 'Unexpected application error.';
    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
        path?: string | null;
      };
      if (parsed && parsed.error) {
        readable = `${parsed.error}${parsed.path ? ` (${parsed.operationType || 'read'} @ ${parsed.path})` : ''}`;
      }
    } catch {
      // Plain error string
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Atelier ErrorBoundary caught error:', error, info);
    reportClientError(error.message || 'React ErrorBoundary catch', 'react_error_boundary');
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-dp-paper text-dp-ink flex items-center justify-center p-6">
          <div className="max-w-lg w-full atelier-panel p-8 space-y-4 border border-dp-accent/45">
            <div className="flex items-center gap-3 text-dp-accent-deep">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h1 className="font-display text-2xl font-semibold">
                DP Fashion Atelier Notice
              </h1>
            </div>
            <p className="text-sm text-dp-ink-soft leading-relaxed">
              We encountered an unexpected data or connection issue while loading this view.
            </p>
            <div className="p-3 rounded-lg bg-dp-paper-muted border border-dp-ink/12 text-xs font-mono-num text-dp-ink break-words">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="atelier-btn-primary px-5 py-2.5 text-sm inline-flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Storefront
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
