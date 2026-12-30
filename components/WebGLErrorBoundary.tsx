'use client';

import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class WebGLErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  public state: State = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected rendering error.' };
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 bg-[#050811] text-slate-100 flex items-center justify-center p-6">
          <div className="panel-surface-strong max-w-md w-full rounded-lg p-6 text-center space-y-4">
            <h1 className="font-display text-2xl font-bold tracking-wide text-cyan-400">
              NIGHTLINE: VESPER CITY
            </h1>
            <p className="text-sm text-slate-300">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-cyan-400 text-slate-950 font-semibold rounded text-sm hover:bg-cyan-300 transition-colors cursor-pointer"
            >
              Reload Game
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function WebGLRecoveryBanner({ visible, onReload }: { visible: boolean; onReload?: () => void }) {
  if (!visible) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-6"
    >
      <div className="panel-surface-strong max-w-md w-full rounded-lg p-6 text-center space-y-4 border border-amber-400/40">
        <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-amber-300">
          Graphics Context Paused
        </div>
        <h2 className="font-display text-xl font-bold text-slate-100">
          Restoring WebGL Renderer…
        </h2>
        <p className="text-xs text-slate-300">
          Your device temporarily suspended GPU rendering. Simulation is paused safely until the context restores.
        </p>
        <button
          type="button"
          onClick={() => (onReload ? onReload() : window.location.reload())}
          className="px-4 py-2 bg-cyan-400 text-slate-950 font-semibold rounded text-xs hover:bg-cyan-300 transition-colors cursor-pointer"
        >
          Reload Game
        </button>
      </div>
    </div>
  );
}
