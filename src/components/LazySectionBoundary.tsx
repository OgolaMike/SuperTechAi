import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

type Props = { children: ReactNode };
type State = { failed: boolean };

export class LazySectionBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('SuperTech AI workspace section failed to load', error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return (
        <section role="alert" className="mx-auto mt-8 max-w-2xl rounded-2xl border border-amber-400/25 bg-amber-400/[.045] p-5 text-center">
          <AlertTriangle className="mx-auto h-7 w-7 text-amber-300" />
          <h2 className="mt-3 text-base font-bold text-ink">This workspace section could not load</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-2">Your session and other workspace areas are still protected. This can happen when a section update is interrupted or a cached app version is out of date.</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-4 py-2 text-sm font-semibold text-accent hover:bg-accent/15">
            <RefreshCw className="h-4 w-4" /> Reload workspace
          </button>
        </section>
      );
    }
    return this.props.children;
  }
}
