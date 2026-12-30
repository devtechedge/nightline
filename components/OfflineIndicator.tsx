'use client';

import React, { useSyncExternalStore } from 'react';
import { WifiOff } from 'lucide-react';

function subscribe(cb: () => void) {
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

export function OfflineIndicator() {
  const isOnline = useSyncExternalStore(
    subscribe,
    () => window.navigator.onLine,
    () => true,
  );

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 panel-surface rounded px-3 py-1.5 text-[11px] font-mono-num text-amber-300 border-amber-400/50 flex items-center gap-1.5 pointer-events-none"
    >
      <WifiOff className="w-3.5 h-3.5" />
      OFFLINE MODE · LOCAL SAVE ACTIVE
    </div>
  );
}
