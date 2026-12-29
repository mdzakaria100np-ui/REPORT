import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Application ErrorBoundary:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      let displayMsg = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && parsed.error) {
          displayMsg = `${parsed.error} (${parsed.operationType} on ${parsed.path || 'database'})`;
        }
      } catch {
        // non-json error
      }

      return (
        <div className="min-h-screen cinematic-canvas flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
            <div className="flex items-center gap-3 text-[#F26722] mb-3">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold">
                সিস্টেম ত্রুটি / Application Error
              </h2>
            </div>
            <p className="text-sm text-stone-600 mb-4 break-words">
              {displayMsg || 'Unexpected error occurred while communicating with the database.'}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="btn-3d-brand inline-flex items-center gap-2 px-4 py-2 text-white text-sm font-medium rounded-lg"
            >
              <RotateCcw className="w-4 h-4" />
              পুনরায় লোড করুন / Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
