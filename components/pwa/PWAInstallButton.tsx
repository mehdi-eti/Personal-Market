'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar';
  collapsed?: boolean;
}

export default function PWAInstallButton({
  variant = 'header',
  collapsed = false,
}: PWAInstallButtonProps) {
  const { canPrompt, isInstalled, isIos, promptInstall } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (canPrompt) {
      const accepted = await promptInstall();
      if (!accepted) return;
      return;
    }
    setGuideOpen(true);
  };

  return (
    <>
      {variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          title={collapsed ? 'نصب اپلیکیشن روی گوشی' : undefined}
          aria-label="نصب اپلیکیشن روی گوشی"
          className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl border border-teal-700/50 bg-teal-950/35 hover:bg-teal-900/50 hover:border-teal-500/60 px-3 py-2 text-xs font-medium text-teal-200 transition-colors cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0 text-teal-400" />
          {!collapsed && <span>نصب نسخه اپلیکیشن (PWA)</span>}
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          title="نصب روی صفحه اصلی گوشی"
          aria-label="نصب روی صفحه اصلی گوشی"
          className="inline-flex items-center gap-1.5 rounded-xl sm:rounded-lg border border-teal-500/40 bg-teal-950/50 hover:bg-teal-900/60 px-2.5 sm:px-3 py-2 min-h-[40px] text-xs font-medium text-teal-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-teal-400 shrink-0" />
          <span className="hidden md:inline">نصب روی گوشی</span>
          <span className="md:hidden">نصب</span>
        </button>
      )}

      {guideOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-400">
                  <Smartphone className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-100">
                    نصب حساب‌یار روی صفحه اصلی گوشی
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    دسترسی سریع تمام‌صفحه مانند اپلیکیشن بومی
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="بستن راهنما"
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIos ? (
              <div className="space-y-3 text-xs text-slate-200 leading-relaxed">
                <p className="text-slate-300">
                  در آیفون و آیپد (مرورگر Safari)، مراحل زیر را انجام دهید:
                </p>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex items-start gap-2.5">
                  <Share className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                  <span>
                    ۱. در نوار پایین مرورگر Safari دکمه{' '}
                    <strong className="text-slate-50">Share</strong> (آیکون مربع و فلش رو به بالا) را لمس کنید.
                  </span>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex items-start gap-2.5">
                  <PlusSquare className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                  <span>
                    ۲. صفحه را به پایین بکشید و گزینه{' '}
                    <strong className="text-slate-50">Add to Home Screen</strong>{' '}
                    را انتخاب کنید.
                  </span>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    ۳. در بالا سمت راست دکمه <strong className="text-slate-50">Add</strong> را بزنید تا آیکون حساب‌یار روی صفحه اصلی اضافه شود.
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs text-slate-200 leading-relaxed">
                <p className="text-slate-300">
                  در مرورگر Chrome یا Edge (اندروید و دسکتاپ) می‌توانید برنامه را به‌صورت مستقیم نصب کنید:
                </p>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex items-start gap-2.5">
                  <MoreVertical className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                  <span>
                    ۱. منوی سه‌نقطه مرورگر را در گوشه بالا باز کنید (یا در نوار آدرس دسکتاپ آیکون نصب را بزنید).
                  </span>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex items-start gap-2.5">
                  <Download className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                  <span>
                    ۲. گزینه{' '}
                    <strong className="text-slate-50">
                      Install app / Add to Home screen
                    </strong>{' '}
                    را انتخاب و تایید کنید.
                  </span>
                </div>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="px-4 py-2 rounded-lg bg-teal-600 text-xs font-medium text-white hover:bg-teal-500 cursor-pointer"
              >
                متوجه شدم
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
