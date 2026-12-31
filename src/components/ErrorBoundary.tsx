import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Last-resort guard: a render error or a failed lazy-chunk load (e.g. a
 * tab left open across a deploy) must show a recoverable message with a
 * reload action instead of a blank page. Error details are deliberately
 * not rendered — they help nobody visiting a marketing site.
 */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  declare props: { children: React.ReactNode };
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error('Hercules UI error:', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-white px-4 text-center text-slate-900">
        <div className="max-w-md space-y-4">
          <h1 className="text-2xl font-extrabold tracking-tight">Something went wrong</h1>
          <p className="text-sm leading-6 text-slate-600">
            The page hit a snag while loading. Reloading usually fixes it — if it keeps
            happening, please try again in a few minutes.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-full bg-sky-500 px-6 py-3 text-sm font-extrabold text-slate-950 shadow-lg shadow-sky-500/20 transition hover:bg-sky-400"
          >
            Reload the page
          </button>
        </div>
      </div>
    );
  }
}
