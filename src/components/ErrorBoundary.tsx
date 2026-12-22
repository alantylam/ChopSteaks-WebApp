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
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#FDF1EC] dark:bg-[#D96B52]/20 text-[#D96B52] flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-xl font-bold text-[#1C1917] dark:text-[#F5F5F4] mb-2">
              Something went wrong
            </h1>
            <p className="text-sm text-[#78716C] dark:text-[#A8A29E] mb-6 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#1C1917] hover:bg-[#292524] dark:bg-[#F5F5F4] dark:hover:bg-white text-[#FAF9F6] dark:text-[#141311] text-sm font-semibold transition-all active:scale-[0.97] cursor-pointer"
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
