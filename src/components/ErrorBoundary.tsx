import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let readable = 'An unexpected error occurred. Please reload the page and try again.';
    if (error?.message) {
      try {
        const parsed = JSON.parse(error.message) as { error?: string };
        if (parsed?.error) {
          readable = parsed.error.includes('permissions')
            ? 'You do not have permission to perform this action right now. Please sign in with a verified email and try again.'
            : parsed.error;
        }
      } catch {
        readable = error.message;
      }
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error) {
    console.error('BriefReady boundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF9F5] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E5E1D8] rounded-xl p-8 text-center">
            <div className="mx-auto mb-4 w-11 h-11 rounded-full bg-[#FBF1F2] flex items-center justify-center text-[#8C2F39]">
              <AlertCircle className="w-5 h-5" />
            </div>
            <h1 className="font-display text-2xl text-[#172026] mb-2">Something interrupted your workspace</h1>
            <p className="text-sm text-[#4E5B65] leading-relaxed mb-6">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0F6A63] hover:bg-[#0B534E] rounded-lg transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Reload BriefReady
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
