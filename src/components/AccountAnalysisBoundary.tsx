import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = { children: ReactNode };
type State = { failed: boolean; message: string };

export class AccountAnalysisBoundary extends Component<Props, State> {
  state: State = { failed: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { failed: true, message: error?.message || 'Unknown rendering error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Account Analysis failed to render:', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mt-8 rounded-3xl border border-down/30 bg-surface/[.04] p-6 sm:p-8" role="alert">
        <p className="text-xs font-bold uppercase tracking-[.18em] text-down">Section loading error</p>
        <h1 className="mt-2 text-2xl font-black text-ink">Account Analysis could not load</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-2">The rest of SuperTech AI is still available. Retry this section; if it continues, share the error reference with support.</p>
        <code className="mt-4 block break-words rounded-xl bg-black/20 p-3 text-xs text-ink-3">{this.state.message}</code>
        <button type="button" onClick={() => window.location.reload()} className="mt-5 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-slate-950">Reload Account Analysis</button>
      </main>
    );
  }
}
