import { Component } from 'react';
import type { ReactNode, ErrorInfo } from 'react';
import { t } from '../../i18n';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    const message = error instanceof Error ? error.message : String(error);
    return { hasError: true, message };
  }

  componentDidCatch(_error: unknown, info: ErrorInfo) {
    console.error('[ErrorBoundary]', info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      const errorTitle = typeof t === 'function' ? t('common.unexpectedError') : 'An unexpected error occurred';
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
          <div className="max-w-md w-full p-8 bg-white border border-rose-200 rounded-2xl shadow-sm">
            <h1 className="text-lg font-bold text-rose-700 mb-2 uppercase tracking-wider">{errorTitle}</h1>
            <p className="text-sm text-slate-600 font-mono break-words">{this.state.message}</p>
            <button
              className="mt-6 px-4 py-2 text-xs font-bold uppercase tracking-wider bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors"
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
