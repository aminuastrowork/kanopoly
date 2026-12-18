import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Unexpected application error.' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Kanopoly ErrorBoundary caught:', error, info);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#07131e] text-[#f8f2e4]">
          <div className="max-w-md w-full rounded-2xl bg-[#0d2234] border border-[#d4af37]/60 p-6 text-center space-y-4 shadow-2xl">
            <h2 className="font-royal text-xl font-bold text-[#f2d06b]">Kanopoly 3D Paused</h2>
            <p className="text-xs text-[#e7dcc5]/80 break-words leading-relaxed">
              Something went wrong while syncing the board state. You can reset and continue playing.
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="btn-gold px-5 py-2.5 rounded-xl text-xs uppercase tracking-wider"
            >
              Return to Board
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
