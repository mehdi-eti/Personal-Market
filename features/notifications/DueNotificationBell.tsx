'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  BellOff,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  Repeat,
  Send,
  X,
} from 'lucide-react';
import { formatJalaliDate, formatToman, toPersianDigits } from '@/lib/jalali';
import {
  type DueAlertWindowHours,
  useDueNotifications,
} from '@/features/notifications/useDueNotifications';

const WINDOW_OPTIONS: DueAlertWindowHours[] = [24, 48, 72];

export default function DueNotificationBell() {
  const {
    isClient,
    supported,
    permission,
    enabled,
    alertWindowHours,
    setAlertWindowHours,
    items,
    loading,
    statusMessage,
    enableNotifications,
    disableNotifications,
    sendManualCheckOrTest,
  } = useDueNotifications();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const overdueCount = items.filter((i) => i.days_until_due < 0).length;
  const dueTodayOrSoonCount = items.filter((i) => i.days_until_due >= 0).length;
  const hasOverdue = overdueCount > 0 || items.some((i) => i.days_until_due <= 0);
  const urgentCount = items.length;
  const hoursFa = toPersianDigits(alertWindowHours);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`یادآور سررسید ${hoursFa} ساعت آینده`}
        title={`یادآور سررسید ${hoursFa} ساعت آینده`}
        className={`relative min-h-[40px] sm:min-h-0 inline-flex items-center gap-2 rounded-xl sm:rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          isClient && !loading && urgentCount > 0
            ? hasOverdue
              ? 'border-rose-500/60 bg-rose-500/15 text-rose-200 hover:bg-rose-500/20'
              : 'border-amber-500/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/20'
            : open
            ? 'border-teal-500/60 bg-slate-800 text-teal-300'
            : enabled
            ? 'border-teal-500/35 bg-teal-500/10 text-teal-300 hover:bg-teal-500/15'
            : 'border-slate-700/80 bg-slate-800/80 text-slate-300 hover:bg-slate-800 hover:text-slate-100'
        }`}
      >
        {urgentCount > 0 || enabled ? (
          <BellRing className="w-4 h-4 shrink-0" />
        ) : permission === 'denied' ? (
          <BellOff className="w-4 h-4 text-slate-400 shrink-0" />
        ) : (
          <Bell className="w-4 h-4 shrink-0" />
        )}

        {isClient && !loading && urgentCount > 0 && (
          <span className="inline-flex items-center gap-1 tabular-nums">
            <span
              className={`min-w-[20px] h-[20px] px-1.5 rounded-md text-[11px] font-extrabold flex items-center justify-center ${
                hasOverdue
                  ? 'bg-rose-500 text-white'
                  : 'bg-amber-400 text-slate-950'
              }`}
            >
              {toPersianDigits(urgentCount)}
            </span>
            <span className="hidden sm:inline">
              {overdueCount > 0
                ? `${toPersianDigits(overdueCount)} معوق`
                : 'سررسید فوری'}
            </span>
          </span>
        )}
      </button>

      {open && (
        <div
          dir="rtl"
          className="fixed sm:absolute left-4 sm:left-0 right-4 sm:right-auto top-16 sm:top-full sm:mt-2 z-50 sm:w-[410px] rounded-2xl border border-slate-700/90 bg-slate-900 shadow-2xl shadow-black/80 overflow-hidden"
        >
          {/* Popover Header */}
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 bg-slate-950/60">
            <div className="flex items-center gap-2 min-w-0">
              <BellRing className="w-4 h-4 text-teal-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-bold text-slate-100 truncate">
                  هشدار سررسید ({hoursFa} ساعته)
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {overdueCount > 0 || dueTodayOrSoonCount > 0
                    ? `${toPersianDigits(overdueCount)} مورد معوق · ${toPersianDigits(dueTodayOrSoonCount)} مورد پیش‌رو`
                    : 'اقساط، چک‌ها و موارد تکرارشونده نزدیک به سررسید'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
              aria-label="بستن"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Alert Window Selector + Browser Notification Controls */}
          <div className="p-3.5 border-b border-slate-800/80 space-y-3 bg-slate-900/70">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-400">
                بازه زمانی هشدار:
              </span>
              <div
                role="group"
                aria-label="بازه زمانی هشدار سررسید"
                className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-950 border border-slate-800"
              >
                {WINDOW_OPTIONS.map((hrs) => (
                  <button
                    key={hrs}
                    type="button"
                    onClick={() => setAlertWindowHours(hrs)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors tabular-nums cursor-pointer ${
                      alertWindowHours === hrs
                        ? 'bg-teal-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {toPersianDigits(hrs)} ساعت
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/70">
              <div className="text-xs text-slate-300 flex items-center gap-1.5">
                {enabled ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="font-medium text-emerald-300">
                      نوتیفیکیشن مرورگر فعال است
                    </span>
                  </>
                ) : !supported ? (
                  <span className="text-amber-300">
                    مرورگر از نوتیفیکیشن پشتیبانی نمی‌کند
                  </span>
                ) : permission === 'denied' ? (
                  <span className="text-rose-300">
                    دسترسی در تنظیمات مرورگر مسدود است
                  </span>
                ) : (
                  <span className="text-slate-300">
                    هشدار خودکار مرورگر غیرفعال است
                  </span>
                )}
              </div>

              {supported && (
                <button
                  type="button"
                  onClick={() =>
                    enabled
                      ? disableNotifications()
                      : void enableNotifications()
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    enabled
                      ? 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                      : 'bg-teal-600 text-white hover:bg-teal-500'
                  }`}
                >
                  {enabled ? 'غیرفعال کردن' : 'فعال‌سازی'}
                </button>
              )}
            </div>

            {statusMessage && (
              <div
                className={`rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed ${
                  statusMessage.type === 'warning'
                    ? 'border-amber-800/70 bg-amber-950/40 text-amber-200'
                    : statusMessage.type === 'success'
                    ? 'border-emerald-800/70 bg-emerald-950/40 text-emerald-200'
                    : 'border-slate-700 bg-slate-950/70 text-slate-300'
                }`}
              >
                {statusMessage.text}
              </div>
            )}

            {enabled && (
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => void sendManualCheckOrTest()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-[11px] font-medium text-teal-300 hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <Send className="w-3 h-3" />
                  <span>ارسال تست / بررسی مجدد</span>
                </button>

                <span className="text-[11px] text-slate-400 tabular-nums">
                  {urgentCount > 0
                    ? `${toPersianDigits(urgentCount)} مورد در ${hoursFa} ساعت`
                    : 'بدون سررسید فوری'}
                </span>
              </div>
            )}
          </div>

          {/* Due Items Preview */}
          <div className="max-h-[260px] overflow-y-auto p-3 space-y-2">
            {loading ? (
              <div className="space-y-2">
                <div className="h-12 rounded-lg bg-slate-800 animate-pulse" />
                <div className="h-12 rounded-lg bg-slate-800 animate-pulse" />
              </div>
            ) : urgentCount === 0 ? (
              <div className="py-6 px-3 text-center text-xs text-slate-400 space-y-1">
                <p className="text-slate-300 font-medium">
                  در {hoursFa} ساعت آینده چک، قسط یا یادآور ماهانه‌ای سررسید نمی‌شود.
                </p>
                <p className="text-[11px] text-slate-500">
                  موارد جدید به‌صورت خودکار پس از ثبت بررسی می‌شوند.
                </p>
              </div>
            ) : (
              items.map((item) => {
                const isOverdue = item.days_until_due < 0;
                const isToday = item.days_until_due === 0;
                const isPositiveInflow =
                  item.kind === 'check_receivable' ||
                  item.kind === 'debt_receivable' ||
                  item.kind === 'recurring_income';
                const isRecurring =
                  item.kind === 'recurring_expense' ||
                  item.kind === 'recurring_income';
                const isPayableFlow =
                  item.kind === 'check_payable' ||
                  item.kind === 'debt_payable';
                const targetHref =
                  item.kind === 'recurring_expense'
                    ? '/expenses'
                    : item.kind === 'recurring_income'
                    ? '/salary'
                    : item.kind === 'debt_payable' ||
                      item.kind === 'debt_receivable'
                    ? '/obligations?tab=debts'
                    : '/obligations';
                const dueLabel = isOverdue
                  ? `${toPersianDigits(Math.abs(item.days_until_due))} روز تاخیر`
                  : isToday
                  ? 'سررسید امروز'
                  : item.days_until_due === 1
                  ? 'فردا (۲۴ ساعت)'
                  : `${toPersianDigits(item.days_until_due)} روز (${toPersianDigits(item.days_until_due * 24)} ساعت)`;

                return (
                  <Link
                    key={`${item.kind}-${item.id}`}
                    href={targetHref}
                    onClick={() => setOpen(false)}
                    className={`block rounded-xl border p-2.5 space-y-1.5 transition-colors ${
                      isOverdue
                        ? 'border-rose-800/60 bg-rose-950/20 hover:border-rose-700/80'
                        : isPositiveInflow
                        ? 'border-emerald-800/50 bg-emerald-950/15 hover:border-emerald-700/70'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                            isOverdue
                              ? 'bg-rose-500/15 text-rose-400'
                              : isPositiveInflow
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : isPayableFlow
                              ? 'bg-amber-500/15 text-amber-400'
                              : 'bg-teal-500/15 text-teal-400'
                          }`}
                        >
                          {isOverdue ? (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          ) : isRecurring ? (
                            <Repeat className="w-3.5 h-3.5" />
                          ) : isPositiveInflow ? (
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                          ) : isPayableFlow ? (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          ) : (
                            <CalendarClock className="w-3.5 h-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <span className="block text-xs font-semibold text-slate-100 truncate">
                            {item.title}
                          </span>
                          <span className="block text-[10px] text-slate-400 truncate">
                            {item.subtitle}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold whitespace-nowrap tabular-nums ${
                          isOverdue
                            ? 'text-rose-400'
                            : isToday
                            ? 'text-amber-300'
                            : isPositiveInflow
                            ? 'text-emerald-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {dueLabel}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums pt-1 border-t border-slate-800/70">
                      <span
                        className={`font-bold ${
                          isPositiveInflow ? 'text-emerald-300' : 'text-slate-100'
                        }`}
                      >
                        {formatToman(item.amount)}
                      </span>
                      <span className="text-slate-400">
                        {formatJalaliDate(item.due_date)}
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>

          {/* Footer Link */}
          <div className="px-4 py-2.5 border-t border-slate-800 bg-slate-950/60 flex items-center justify-end">
            <Link
              href="/obligations"
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-400 hover:text-teal-300"
            >
              <span>مدیریت کامل اقساط و چک‌ها</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
