import { Component, type ErrorInfo, type ReactNode } from 'react';
import { detectInitialLocale, t } from '../../../src/core/i18n';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[DOM2API SidePanel]', error, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.error) {
      const locale = detectInitialLocale();
      return (
        <div className="flex h-screen items-center justify-center bg-[var(--paper)] p-4 text-[var(--ink)]">
          <div className="card w-full max-w-sm space-y-3 p-4">
            <p className="text-[13.5px] font-semibold text-[var(--bad)]">
              {t(locale, 'error.title')}
            </p>
            <p className="text-[12px] leading-relaxed text-[var(--ink-2)] break-words">
              {this.state.error.message || t(locale, 'error.unknown')}
            </p>
            <button
              type="button"
              className="btn btn-ink w-full"
              onClick={() => window.location.reload()}
            >
              {t(locale, 'error.reload')}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
