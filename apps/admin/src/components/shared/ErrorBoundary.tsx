import * as React from 'react';

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-background p-6 text-center text-foreground">
          <div className="w-full max-w-md space-y-4 rounded-lg border border-border bg-card p-6 shadow-sm">
            <h1 className="text-lg font-semibold text-destructive">Application Error</h1>
            <p className="text-sm text-muted-foreground">
              The Admin Web Panel encountered a rendering error. If you just pulled new changes, try
              reloading or restarting the dev server.
            </p>
            <pre className="max-h-36 overflow-auto rounded bg-muted p-3 text-left text-xs text-foreground">
              {this.state.error.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
