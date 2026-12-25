import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { logError } from '../lib/logger';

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
    let readable = error?.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(readable) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        readable = `Sync error (${parsed.operationType || 'request'}): ${parsed.error}`;
      }
    } catch {
      // Plain error string
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    logError('error_boundary', error, {
      componentStack: errorInfo.componentStack?.slice(0, 800),
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-cupertino-canvas flex items-center justify-center p-6">
          <div className="w-full max-w-md cupertino-card rounded-[28px] p-7 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#F9EBEB] dark:bg-[#B63E42]/20 text-[#B63E42] flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-xl font-bold text-[#3F1C16] dark:text-[#F7F2EC] mb-2">
              Something went wrong
            </h1>
            <p className="text-sm text-[#846A63] dark:text-[#A9978E] mb-6 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#3F1C16] hover:bg-[#53261E] dark:bg-[#F7F2EC] dark:hover:bg-white text-[#F8F6F1] dark:text-[#171211] text-sm font-semibold transition-all active:scale-[0.97] cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload ChopSteaks
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
