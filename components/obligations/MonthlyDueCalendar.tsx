'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HandCoins,
} from 'lucide-react';
import { redirectIfUnauthorized } from '@/lib/client-api';
import {
  JALALI_MONTH_NAMES,
  formatJalaliDate,
  formatNumberFa,
  formatToman,
  getJalaliWeekday,
  getTehranIsoDate,
  isoDateToJalali,
  toPersianDigits,
} from '@/lib/jalali';
import type {
  CalendarDueEvent,
  CalendarDueEventKind,
  MonthlyDueCalendarResponse,
} from '@/types/finance';

type CalendarFilter = 'all' | 'installments' | 'checks' | 'debts';

interface MonthlyDueCalendarProps {
  initialData?: MonthlyDueCalendarResponse | null;
  parentLoading?: boolean;
  refreshKey?: number;
  onNavigateTab?: (tab: 'installments' | 'checks' | 'debts') => void;
}

const WEEKDAYS_FULL = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنج‌شنبه',
  'جمعه',
] as const;

const WEEKDAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const;

function formatCompactMillions(amountIrt: number): string {
  if (amountIrt >= 1_000_000_000) {
    return `${formatNumberFa(Number((amountIrt / 1_000_000_000).toFixed(1)), 1)}م‌ت`;
  }
  if (amountIrt >= 1_000_000) {
    return `${formatNumberFa(Number((amountIrt / 1_000_000).toFixed(1)), 1)}م`;
  }
  if (amountIrt >= 1_000) {
    return `${formatNumberFa(Math.round(amountIrt / 1_000))}هـ`;
  }
  return toPersianDigits(amountIrt);
}

function getEventVisualMeta(event: CalendarDueEvent): {
  kindLabel: string;
  chipClass: string;
  markerClass: string;
  textClass: string;
  amountClass: string;
} {
  if (event.is_settled) {
    return {
      kindLabel:
        event.kind === 'check_receivable' || event.kind === 'check_payable'
          ? 'چک وصول‌شده'
          : 'تسویه‌شده',
      chipClass: 'bg-slate-800/70 text-slate-400 line-through',
      markerClass: 'bg-slate-500',
      textClass: 'text-slate-400',
      amountClass: 'text-slate-400 line-through',
    };
  }

  if (event.is_overdue) {
    const baseKind =
      event.kind === 'installment'
        ? 'قسط معوق'
        : event.kind === 'check_payable'
        ? 'چک پرداختی معوق'
        : event.kind === 'check_receivable'
        ? 'چک دریافتی معوق'
        : event.kind === 'debt_payable'
        ? 'بدهی شخصی معوق'
        : 'طلب شخصی معوق';
    return {
      kindLabel: baseKind,
      chipClass: 'bg-rose-500/20 text-rose-200 border border-rose-500/40',
      markerClass: 'bg-rose-500',
      textClass: 'text-rose-300',
      amountClass: 'text-rose-300',
    };
  }

  switch (event.kind) {
    case 'installment':
      return {
        kindLabel: 'قسط',
        chipClass: 'bg-amber-500/15 text-amber-200 border border-amber-500/30',
        markerClass: 'bg-amber-400',
        textClass: 'text-amber-300',
        amountClass: 'text-slate-100',
      };
    case 'check_payable':
      return {
        kindLabel: 'چک پرداختی',
        chipClass: 'bg-rose-500/15 text-rose-200 border border-rose-500/30',
        markerClass: 'bg-rose-400',
        textClass: 'text-rose-300',
        amountClass: 'text-rose-200',
      };
    case 'check_receivable':
      return {
        kindLabel: 'چک دریافتی',
        chipClass:
          'bg-emerald-500/15 text-emerald-200 border border-emerald-500/30',
        markerClass: 'bg-emerald-400',
        textClass: 'text-emerald-300',
        amountClass: 'text-emerald-300',
      };
    case 'debt_payable':
      return {
        kindLabel: 'بدهی شخصی',
        chipClass: 'bg-orange-500/15 text-orange-200 border border-orange-500/30',
        markerClass: 'bg-orange-400',
        textClass: 'text-orange-300',
        amountClass: 'text-orange-200',
      };
    case 'debt_receivable':
      return {
        kindLabel: 'طلب شخصی',
        chipClass: 'bg-teal-500/15 text-teal-200 border border-teal-500/30',
        markerClass: 'bg-teal-400',
        textClass: 'text-teal-300',
        amountClass: 'text-teal-300',
      };
  }
}

function renderKindIcon(kind: CalendarDueEventKind, isOverdue: boolean) {
  if (isOverdue) {
    return <AlertTriangle className="w-3.5 h-3.5 shrink-0" />;
  }
  switch (kind) {
    case 'installment':
      return <CalendarClock className="w-3.5 h-3.5 shrink-0" />;
    case 'check_payable':
      return <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />;
    case 'check_receivable':
      return <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />;
    case 'debt_payable':
    case 'debt_receivable':
      return <HandCoins className="w-3.5 h-3.5 shrink-0" />;
  }
}

function matchesFilter(event: CalendarDueEvent, filter: CalendarFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'installments') return event.kind === 'installment';
  if (filter === 'checks') {
    return (
      event.kind === 'check_payable' || event.kind === 'check_receivable'
    );
  }
  return event.kind === 'debt_payable' || event.kind === 'debt_receivable';
}

function pickDefaultSelectedDay(
  data: MonthlyDueCalendarResponse,
  filter: CalendarFilter
): number {
  const isCurrentMonth =
    data.jalali_year === data.today_jalali.jy &&
    data.jalali_month === data.today_jalali.jm;
  if (isCurrentMonth) {
    return data.today_jalali.jd;
  }
  const firstWithEvent = data.events.find((e) => matchesFilter(e, filter));
  return firstWithEvent ? firstWithEvent.jalali_day : 1;
}

const emptySubscribe = () => () => {};

export default function MonthlyDueCalendar({
  initialData,
  parentLoading = false,
  refreshKey = 0,
  onNavigateTab,
}: MonthlyDueCalendarProps) {
  const router = useRouter();
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [manualMonth, setManualMonth] = useState<{
    jy: number;
    jm: number;
  } | null>(null);
  const [fetchedData, setFetchedData] =
    useState<MonthlyDueCalendarResponse | null>(null);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [filter, setFilter] = useState<CalendarFilter>('all');
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [inspectorMode, setInspectorMode] = useState<'day' | 'prior_overdue'>(
    'day'
  );

  const resolvedToday = useMemo(
    () =>
      initialData?.today_jalali ??
      fetchedData?.today_jalali ??
      (isClient ? isoDateToJalali(getTehranIsoDate()) : { jy: 1405, jm: 1, jd: 1 }),
    [fetchedData?.today_jalali, initialData?.today_jalali, isClient]
  );

  const targetMonth = useMemo(
    () =>
      manualMonth ?? {
        jy: initialData?.jalali_year ?? resolvedToday.jy,
        jm: initialData?.jalali_month ?? resolvedToday.jm,
      },
    [
      initialData?.jalali_month,
      initialData?.jalali_year,
      manualMonth,
      resolvedToday.jm,
      resolvedToday.jy,
    ]
  );

  const calendarData = useMemo(() => {
    if (
      fetchedData &&
      fetchedData.jalali_year === targetMonth.jy &&
      fetchedData.jalali_month === targetMonth.jm
    ) {
      return fetchedData;
    }
    if (
      initialData &&
      initialData.jalali_year === targetMonth.jy &&
      initialData.jalali_month === targetMonth.jm &&
      refreshKey === 0
    ) {
      return initialData;
    }
    return fetchedData ?? initialData ?? null;
  }, [fetchedData, initialData, refreshKey, targetMonth.jm, targetMonth.jy]);

  const loadMonth = useCallback(
    async (jy: number, jm: number) => {
      setFetching(true);
      setFetchError(null);
      try {
        const res = await fetch(`/api/calendar/due?jy=${jy}&jm=${jm}`, {
          cache: 'no-store',
        });
        if (redirectIfUnauthorized(res, router)) return;
        if (!res.ok) throw new Error('Failed');
        const json = (await res.json()) as MonthlyDueCalendarResponse;
        setFetchedData(json);
      } catch {
        setFetchError('بارگذاری تقویم سررسیدهای این ماه با خطا مواجه شد.');
      } finally {
        setFetching(false);
      }
    },
    [router]
  );

  useEffect(() => {
    const needsInitialFetch =
      !initialData && !parentLoading && fetchedData === null;
    const needsRefresh = refreshKey > 0;
    if (!needsInitialFetch && !needsRefresh) return;

    let cancelled = false;
    fetch(`/api/calendar/due?jy=${targetMonth.jy}&jm=${targetMonth.jm}`, {
      cache: 'no-store',
    })
      .then(async (res) => {
        if (redirectIfUnauthorized(res, router)) return null;
        if (!res.ok) throw new Error('Failed');
        return (await res.json()) as MonthlyDueCalendarResponse;
      })
      .then((json) => {
        if (!cancelled && json) {
          setFetchError(null);
          setFetchedData(json);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFetchError('بارگذاری تقویم سررسیدهای ماهانه با خطا مواجه شد.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    fetchedData,
    initialData,
    parentLoading,
    refreshKey,
    router,
    targetMonth.jm,
    targetMonth.jy,
  ]);

  const handleShiftMonth = (delta: number) => {
    const total = targetMonth.jy * 12 + (targetMonth.jm - 1) + delta;
    const nextJy = Math.floor(total / 12);
    const nextJm = (((total % 12) + 12) % 12) + 1;
    if (nextJy < 1350 || nextJy > 1500) return;

    setManualMonth({ jy: nextJy, jm: nextJm });
    setSelectedDay(null);
    setInspectorMode('day');
    void loadMonth(nextJy, nextJm);
  };

  const handleGoToday = () => {
    const today = calendarData?.today_jalali ?? resolvedToday;
    setManualMonth({ jy: today.jy, jm: today.jm });
    setSelectedDay(today.jd);
    setInspectorMode('day');
    void loadMonth(today.jy, today.jm);
  };

  const filteredEvents = useMemo(
    () => (calendarData?.events ?? []).filter((e) => matchesFilter(e, filter)),
    [calendarData?.events, filter]
  );

  const filteredOverduePrior = useMemo(
    () =>
      (calendarData?.overdue_prior_events ?? []).filter((e) =>
        matchesFilter(e, filter)
      ),
    [calendarData?.overdue_prior_events, filter]
  );

  const eventsByDay = useMemo(() => {
    const map = new Map<number, CalendarDueEvent[]>();
    for (const ev of filteredEvents) {
      const arr = map.get(ev.jalali_day) ?? [];
      arr.push(ev);
      map.set(ev.jalali_day, arr);
    }
    return map;
  }, [filteredEvents]);

  const activeDay = useMemo(() => {
    if (!calendarData) return 1;
    if (
      selectedDay !== null &&
      selectedDay >= 1 &&
      selectedDay <= calendarData.month_length
    ) {
      return selectedDay;
    }
    return pickDefaultSelectedDay(calendarData, filter);
  }, [calendarData, filter, selectedDay]);

  const activeDayEvents = useMemo(
    () => eventsByDay.get(activeDay) ?? [],
    [activeDay, eventsByDay]
  );

  const activeDayWeekday = useMemo(() => {
    if (!calendarData) return '';
    const dayOffsetWeekday = getJalaliWeekday(
      calendarData.jalali_year,
      calendarData.jalali_month,
      activeDay
    );
    return WEEKDAYS_FULL[dayOffsetWeekday] ?? '';
  }, [activeDay, calendarData]);

  const isViewingTodayMonth = Boolean(
    calendarData &&
      calendarData.jalali_year === calendarData.today_jalali.jy &&
      calendarData.jalali_month === calendarData.today_jalali.jm
  );

  const isLoading = (parentLoading && !calendarData) || (fetching && !calendarData);

  const monthCells = useMemo(() => {
    if (!calendarData) return [];
    const leadingBlanks = Array.from(
      { length: calendarData.first_weekday },
      (_, idx) => ({ type: 'blank' as const, key: `b-start-${idx}` })
    );
    const days = Array.from(
      { length: calendarData.month_length },
      (_, idx) => ({
        type: 'day' as const,
        day: idx + 1,
        key: `day-${idx + 1}`,
      })
    );
    const totalUsed = leadingBlanks.length + days.length;
    const trailingCount = (7 - (totalUsed % 7)) % 7;
    const trailingBlanks = Array.from({ length: trailingCount }, (_, idx) => ({
      type: 'blank' as const,
      key: `b-end-${idx}`,
    }));
    return [...leadingBlanks, ...days, ...trailingBlanks];
  }, [calendarData]);

  return (
    <section
      aria-label="تقویم سررسیدهای ماهانه"
      className="rounded-2xl border border-slate-800/90 bg-slate-900/95 shadow-lg shadow-slate-950/40 overflow-hidden"
    >
      {/* Header */}
      <div className="p-4 sm:p-5 border-b border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl border border-teal-500/25 bg-teal-500/12 flex items-center justify-center text-teal-400 shrink-0">
            <Calendar className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-100">
              تقویم ماهانه سررسیدها
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              نمایش بصری موعد اقساط، چک‌های دریافتی و پرداختی و بازپرداخت بدهی‌های شخصی
            </p>
          </div>
        </div>

        {/* Month Switcher */}
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          {!isViewingTodayMonth && (
            <button
              type="button"
              onClick={handleGoToday}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-teal-600/50 bg-teal-500/10 text-xs font-medium text-teal-300 hover:bg-teal-500/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              برو به امروز
            </button>
          )}
          <div className="inline-flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => handleShiftMonth(-1)}
              aria-label="ماه قبل"
              title="ماه قبل"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:bg-slate-800 hover:text-slate-100 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <div className="min-w-[116px] px-2 text-center text-xs sm:text-sm font-bold text-slate-100 tabular-nums whitespace-nowrap">
              {calendarData
                ? `${calendarData.month_name} ${toPersianDigits(
                    calendarData.jalali_year
                  )}`
                : isClient
                ? `${JALALI_MONTH_NAMES[targetMonth.jm - 1]} ${toPersianDigits(
                    targetMonth.jy
                  )}`
                : 'ماه جاری'}
            </div>
            <button
              type="button"
              onClick={() => handleShiftMonth(1)}
              aria-label="ماه بعد"
              title="ماه بعد"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-300 hover:bg-slate-800 hover:text-slate-100 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Filter & Monthly Summary Strip */}
      <div className="px-4 sm:px-5 py-3 border-b border-slate-800 bg-slate-950/35 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div
          role="group"
          aria-label="فیلتر نوع سررسید"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800 self-start"
        >
          {(
            [
              ['all', 'همه موارد'],
              ['installments', 'اقساط'],
              ['checks', 'چک‌ها'],
              ['debts', 'قرض شخصی'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setFilter(key);
                setInspectorMode('day');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === key
                  ? 'bg-slate-800 text-slate-50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {calendarData && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs tabular-nums">
            <span className="text-slate-400">
              سررسیدهای ماه:{' '}
              <strong className="text-slate-100">
                {toPersianDigits(filteredEvents.length)} مورد
              </strong>
            </span>
            <span className="text-slate-700" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-400">
              تعهدات / خروجی ماه:{' '}
              <strong className="text-rose-300">
                {formatToman(calendarData.summary.total_outflow_irt)}
              </strong>
            </span>
            {calendarData.summary.total_inflow_irt > 0 && (
              <>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-400">
                  مطالبات / ورودی ماه:{' '}
                  <strong className="text-emerald-300">
                    {formatToman(calendarData.summary.total_inflow_irt)}
                  </strong>
                </span>
              </>
            )}
            {filteredOverduePrior.length > 0 && (
              <>
                <span className="text-slate-700" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => setInspectorMode('prior_overdue')}
                  className="inline-flex items-center gap-1 font-semibold text-rose-400 hover:text-rose-300 underline underline-offset-4 cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>
                    {toPersianDigits(filteredOverduePrior.length)} معوق از ماه‌های قبل
                  </span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {fetchError && (
        <div className="mx-4 sm:mx-5 mt-4 rounded-xl border border-rose-800/70 bg-rose-950/50 p-3 text-xs text-rose-200">
          {fetchError}
        </div>
      )}

      {/* Main Content: Calendar Grid + Day Detail Panel */}
      {isLoading ? (
        <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 h-[360px] rounded-xl bg-slate-800/70 animate-pulse" />
          <div className="lg:col-span-4 h-[360px] rounded-xl bg-slate-800/70 animate-pulse" />
        </div>
      ) : !calendarData ? (
        <div className="p-8 text-center text-sm text-slate-400">
          اطلاعات تقویم در دسترس نیست.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Calendar 7-Column Grid */}
          <div className="lg:col-span-8 p-3.5 sm:p-5">
            {/* Weekday Header */}
            <div className="grid grid-cols-7 gap-px mb-1.5 text-center">
              {WEEKDAYS_FULL.map((full, idx) => (
                <div
                  key={full}
                  className={`py-1.5 text-[11px] sm:text-xs font-semibold ${
                    idx === 6 ? 'text-rose-400/90' : 'text-slate-400'
                  }`}
                >
                  <span className="hidden sm:inline">{full}</span>
                  <span className="sm:hidden">{WEEKDAYS_SHORT[idx]}</span>
                </div>
              ))}
            </div>

            {/* Days Grid with hairline 1px dividers */}
            <div
              className={`grid grid-cols-7 gap-px rounded-xl overflow-hidden border border-slate-800 bg-slate-800/80 transition-opacity duration-150 ${
                fetching ? 'opacity-65' : 'opacity-100'
              }`}
            >
              {monthCells.map((cell) => {
                if (cell.type === 'blank') {
                  return (
                    <div
                      key={cell.key}
                      className="min-h-[60px] sm:min-h-[94px] bg-slate-950/45"
                    />
                  );
                }

                const dayEvents = eventsByDay.get(cell.day) ?? [];
                const isToday =
                  isViewingTodayMonth &&
                  cell.day === calendarData.today_jalali.jd;
                const isSelected =
                  inspectorMode === 'day' && activeDay === cell.day;
                const hasOverdue = dayEvents.some(
                  (e) => e.is_overdue && !e.is_settled
                );
                const unsettledCount = dayEvents.filter(
                  (e) => !e.is_settled
                ).length;

                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => {
                      setSelectedDay(cell.day);
                      setInspectorMode('day');
                    }}
                    aria-label={`روز ${toPersianDigits(cell.day)} ${
                      calendarData.month_name
                    } — ${toPersianDigits(dayEvents.length)} مورد`}
                    className={`min-h-[62px] sm:min-h-[94px] p-1 sm:p-1.5 text-right flex flex-col justify-between transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
                      isSelected
                        ? 'bg-slate-800/95 ring-1 ring-inset ring-teal-400/80'
                        : isToday
                        ? 'bg-teal-950/35 hover:bg-teal-950/50'
                        : hasOverdue
                        ? 'bg-rose-950/20 hover:bg-rose-950/30'
                        : 'bg-slate-950/90 hover:bg-slate-900/90'
                    }`}
                  >
                    {/* Day Number Row */}
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span
                        className={`text-[11px] sm:text-xs font-bold tabular-nums leading-none px-1 py-0.5 rounded ${
                          isToday
                            ? 'bg-teal-500 text-slate-950'
                            : hasOverdue
                            ? 'text-rose-300'
                            : 'text-slate-200'
                        }`}
                      >
                        {toPersianDigits(cell.day)}
                      </span>

                      {dayEvents.length > 0 && (
                        <span
                          className={`text-[10px] font-semibold tabular-nums ${
                            hasOverdue
                              ? 'text-rose-400'
                              : unsettledCount > 0
                              ? 'text-slate-400'
                              : 'text-slate-500'
                          }`}
                        >
                          <span className="sm:hidden">
                            {toPersianDigits(dayEvents.length)}
                          </span>
                          <span className="hidden sm:inline">
                            {isToday ? 'امروز' : ''}
                          </span>
                        </span>
                      )}
                      {dayEvents.length === 0 && isToday && (
                        <span className="hidden sm:inline text-[10px] font-medium text-teal-300">
                          امروز
                        </span>
                      )}
                    </div>

                    {/* Events inside cell */}
                    {dayEvents.length > 0 && (
                      <>
                        {/* Desktop: compact labeled bars */}
                        <div className="hidden sm:flex flex-col gap-1 w-full mt-1">
                          {dayEvents.slice(0, 2).map((ev) => {
                            const meta = getEventVisualMeta(ev);
                            return (
                              <div
                                key={ev.uid}
                                className={`w-full rounded px-1.5 py-0.5 text-[10px] leading-tight font-medium truncate tabular-nums ${meta.chipClass}`}
                                title={`${meta.kindLabel}: ${ev.title} — ${formatToman(
                                  ev.amount_irt
                                )}`}
                              >
                                {meta.kindLabel} ·{' '}
                                {formatCompactMillions(ev.amount_irt)}
                              </div>
                            );
                          })}
                          {dayEvents.length > 2 && (
                            <div className="text-[10px] text-slate-400 font-medium px-0.5 tabular-nums">
                              +{toPersianDigits(dayEvents.length - 2)} مورد دیگر
                            </div>
                          )}
                        </div>

                        {/* Mobile: crisp semantic horizontal bars */}
                        <div className="flex sm:hidden items-center gap-0.5 w-full mt-1.5">
                          {dayEvents.slice(0, 4).map((ev) => {
                            const meta = getEventVisualMeta(ev);
                            return (
                              <span
                                key={ev.uid}
                                className={`h-1.5 flex-1 rounded-sm ${meta.markerClass}`}
                              />
                            );
                          })}
                        </div>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Day / Prior Overdue Inspector Panel */}
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-r border-slate-800 p-4 sm:p-5 flex flex-col justify-between bg-slate-950/35">
            <div className="space-y-3.5">
              {/* Inspector Header + Mode Toggle */}
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-800">
                <div className="min-w-0">
                  {inspectorMode === 'prior_overdue' ? (
                    <>
                      <div className="text-sm font-bold text-rose-300 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>سررسیدهای معوق ماه‌های قبل</span>
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                        {toPersianDigits(filteredOverduePrior.length)} مورد تسویه‌نشده
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-sm font-bold text-slate-100 tabular-nums">
                        {activeDayWeekday}{' '}
                        {toPersianDigits(activeDay)} {calendarData.month_name}{' '}
                        {toPersianDigits(calendarData.jalali_year)}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                        {activeDayEvents.length > 0
                          ? `${toPersianDigits(
                              activeDayEvents.length
                            )} سررسید ثبت‌شده در این روز`
                          : 'بدون سررسید ثبت‌شده در این تاریخ'}
                      </div>
                    </>
                  )}
                </div>

                {inspectorMode === 'prior_overdue' ? (
                  <button
                    type="button"
                    onClick={() => setInspectorMode('day')}
                    className="text-xs font-medium text-teal-400 hover:text-teal-300 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    بازگشت به روز
                  </button>
                ) : filteredOverduePrior.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setInspectorMode('prior_overdue')}
                    className="text-[11px] font-semibold text-rose-400 hover:text-rose-300 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    معوق قبل ({toPersianDigits(filteredOverduePrior.length)})
                  </button>
                ) : null}
              </div>

              {/* Event List */}
              {(() => {
                const listToShow =
                  inspectorMode === 'prior_overdue'
                    ? filteredOverduePrior
                    : activeDayEvents;

                if (listToShow.length === 0) {
                  return (
                    <div className="py-8 px-3 text-center space-y-2.5 border border-dashed border-slate-800 rounded-xl bg-slate-900/40">
                      <CheckCircle2 className="w-6 h-6 text-slate-500 mx-auto" />
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {inspectorMode === 'prior_overdue'
                          ? 'هیچ سررسید معوقی از ماه‌های قبل باقی نمانده است.'
                          : 'در این روز هیچ قسط، چک یا بدهی شخصی ثبت نشده است.'}
                      </p>
                      <Link
                        href="/obligations"
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-400 hover:text-teal-300"
                      >
                        <span>ثبت یا مدیریت اقساط و چک‌ها</span>
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  );
                }

                return (
                  <div className="divide-y divide-slate-800/80 max-h-[340px] overflow-y-auto pr-0.5">
                    {listToShow.map((ev) => {
                      const meta = getEventVisualMeta(ev);
                      const timingText = ev.is_settled
                        ? 'تسویه‌شده'
                        : ev.days_until_due < 0
                        ? `${toPersianDigits(Math.abs(ev.days_until_due))} روز تاخیر`
                        : ev.days_until_due === 0
                        ? 'امروز'
                        : `${toPersianDigits(ev.days_until_due)} روز مانده`;

                      return (
                        <div
                          key={ev.uid}
                          className="py-3 first:pt-1 last:pb-1 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 min-w-0">
                              <span className={`mt-0.5 ${meta.textClass}`}>
                                {renderKindIcon(ev.kind, ev.is_overdue)}
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-100 truncate">
                                  {ev.title}
                                </div>
                                <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                                  <span className={meta.textClass}>
                                    {meta.kindLabel}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span className="truncate">{ev.subtitle}</span>
                                </div>
                              </div>
                            </div>

                            <span
                              className={`text-[11px] font-semibold whitespace-nowrap shrink-0 tabular-nums ${
                                ev.is_settled
                                  ? 'text-emerald-400'
                                  : ev.is_overdue
                                  ? 'text-rose-400'
                                  : ev.days_until_due === 0
                                  ? 'text-amber-300'
                                  : 'text-slate-400'
                              }`}
                            >
                              {timingText}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                            <span className={`font-bold ${meta.amountClass}`}>
                              {formatToman(ev.amount_irt)}
                            </span>

                            <div className="flex items-center gap-2">
                              {inspectorMode === 'prior_overdue' && (
                                <span className="text-[11px] text-slate-400">
                                  {formatJalaliDate(ev.due_date)}
                                </span>
                              )}
                              {onNavigateTab ? (
                                <button
                                  type="button"
                                  onClick={() => onNavigateTab(ev.target_tab)}
                                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-teal-400 hover:text-teal-300 cursor-pointer"
                                >
                                  <span>مشاهده</span>
                                  <ChevronLeft className="w-3 h-3" />
                                </button>
                              ) : (
                                <Link
                                  href={`/obligations?tab=${ev.target_tab}`}
                                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-teal-400 hover:text-teal-300"
                                >
                                  <span>مدیریت</span>
                                  <ChevronLeft className="w-3 h-3" />
                                </Link>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* Footer Link */}
            <div className="pt-3 mt-4 border-t border-slate-800 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-400">
                مدیریت کامل تعهدات
              </span>
              {onNavigateTab ? (
                <button
                  type="button"
                  onClick={() => onNavigateTab('installments')}
                  className="inline-flex items-center gap-1 font-medium text-teal-400 hover:text-teal-300 cursor-pointer"
                >
                  <span>بازگشت به لیست اقساط</span>
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              ) : (
                <Link
                  href="/obligations"
                  className="inline-flex items-center gap-1 font-medium text-teal-400 hover:text-teal-300"
                >
                  <span>باز کردن صفحه اقساط و چک‌ها</span>
                  <ChevronLeft className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Semantic Legend Strip */}
      <div className="px-4 sm:px-5 py-2.5 border-t border-slate-800 bg-slate-950/50 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-amber-400 shrink-0" />
          <span>اقساط</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-rose-400 shrink-0" />
          <span>چک پرداختی / معوق</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-emerald-400 shrink-0" />
          <span>چک دریافتی</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-orange-400 shrink-0" />
          <span>بدهی شخصی</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-teal-400 shrink-0" />
          <span>طلب شخصی</span>
        </span>
      </div>
    </section>
  );
}
