'use client';

import React from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, promptInstall } = usePWAInstall();
  if (!isInstallable) return null;

  return (
    <button
      type="button"
      onClick={() => void promptInstall()}
      aria-label="Install Nightline app"
      title="Install offline app"
      className={
        compact
          ? 'w-9 h-9 flex items-center justify-center panel-surface rounded text-cyan-300 hover:border-cyan-400/60 transition-colors cursor-pointer shrink-0'
          : 'inline-flex items-center gap-1.5 px-3 py-1.5 bg-cyan-400/15 border border-cyan-400/50 text-cyan-200 rounded text-xs font-semibold hover:bg-cyan-400/25 transition-colors cursor-pointer'
      }
    >
      <Download className="w-4 h-4" />
      {!compact && <span>Install App</span>}
    </button>
  );
}
