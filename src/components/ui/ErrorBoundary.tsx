import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { BrandWordmark } from './BrandLoader';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Ekwly ErrorBoundary caught:', error, info.componentStack);
  }

  handleRetry = () => {
    this.setState({ hasError: false, message: '' });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-dvh w-full bg-page text-main flex flex-col items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm glass-panel rounded-3xl p-6 flex flex-col items-center text-center gap-4">
          <BrandWordmark height={32} />
          <div className="w-12 h-12 rounded-2xl bg-danger/12 text-danger flex items-center justify-center">
            <AlertTriangle size={24} />
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="text-lg font-bold text-main">Something went wrong</h1>
            <p className="text-xs text-muted leading-relaxed">
              Your bills and balances are safe. Reload to resume right where you left off.
            </p>
            {this.state.message && (
              <p className="text-[0.68rem] font-mono text-muted/80 bg-page border border-border rounded-lg px-2.5 py-1.5 mt-2 wrap-break-word">
                {this.state.message}
              </p>
            )}
          </div>
          <div className="w-full flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="flex-1 h-11 bg-page hover:bg-subtle text-main border border-border rounded-xl font-semibold text-xs transition-colors"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 h-11 bg-primary hover:bg-primary-hover text-white rounded-xl font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              <RotateCcw size={14} /> Reload app
            </button>
          </div>
        </div>
      </div>
    );
  }
}
