'use client';

import React from 'react';
import { WifiOff } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';

export default function OfflineIndicator() {
  const { isOffline } = usePWAInstall();

  if (!isOffline) return null;

  return (
    <div
      role="status"
      className="print:hidden rounded-xl border border-amber-700/70 bg-amber-950/70 px-4 py-2.5 text-xs text-amber-200 flex items-center gap-2.5"
    >
      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
      <span>
        حالت آفلاین: اتصال اینترنت قطع است. پس از برقراری ارتباط، داده‌ها و عملیات ثبت مجدداً همگام می‌شوند.
      </span>
    </div>
  );
}
