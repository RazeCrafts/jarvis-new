import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ErrorBoundary caught:', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      let parsedError = this.state.errorMessage;
      try {
        const obj = JSON.parse(this.state.errorMessage) as { error?: string; path?: string };
        if (obj && typeof obj.error === 'string') {
          parsedError = obj.path ? `${obj.error} (path: ${obj.path})` : obj.error;
        }
      } catch {
        // plain string error
      }

      return (
        <div className="h-screen w-screen flex items-center justify-center bg-[var(--canvas-bg)] p-6">
          <div className="max-w-md w-full rounded-2xl border border-red-500/30 bg-[var(--surface-bg)] p-6 space-y-4 shadow-xl">
            <h1 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Workspace Recovery
            </h1>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed break-words">
              {parsedError}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.reload();
              }}
              className="px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-color)',
                color: 'var(--accent-fg)',
              }}
            >
              Reload Studio
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
