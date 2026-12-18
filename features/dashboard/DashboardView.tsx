'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  Plus,
  Repeat,
} from 'lucide-react';
import { useAppShellPage } from '@/components/layout/AppShell';
import TrendChart from '@/components/ui/TrendChart';
import LiquidityForecastCard, {
  type DashboardExpensesSummary,
} from '@/features/dashboard/LiquidityForecastCard';
import PortfolioCompositionChart from '@/features/dashboard/PortfolioCompositionChart';
import MonthlyDueCalendar from '@/components/obligations/MonthlyDueCalendar';
import { redirectIfUnauthorized } from '@/lib/client-api';
import {
  formatJalaliDate,
  formatJalaliDateTime,
  formatNumberFa,
  formatPercentFa,
  formatToman,
  formatUsd,
  toPersianDigits,
} from '@/lib/jalali';
import type {
  DueAlertItem,
  FinancialSummary,
  LatestCategoryPrice,
  MarketType,
  MonthlyDueCalendarResponse,
  MonthlySalaryOverview,
  PortfolioCompositionItem,
  PortfolioTrendPoint,
  PriceSyncMeta,
} from '@/types/finance';

interface DashboardPayload {
  summary: FinancialSummary;
  due_alerts: DueAlertItem[];
  calendar?: MonthlyDueCalendarResponse;
  latest_prices: LatestCategoryPrice[];
  trend: PortfolioTrendPoint[];
  composition?: PortfolioCompositionItem[];
  sync_meta: PriceSyncMeta;
  salary_overview?: MonthlySalaryOverview;
  expenses_summary?: DashboardExpensesSummary;
  auto_refresh_warnings?: string[];
}

const MARKET_LABELS: Record<MarketType, string> = {
  iran: 'بازار ایران',
  global: 'بازار جهانی',
  crypto: 'رمزارز',
};

export default function DashboardView() {
  const router = useRouter();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [marketFilter, setMarketFilter] = useState<'all' | MarketType>('all');

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard', { cache: 'no-store' });
      if (redirectIfUnauthorized(res, router)) return;
      if (!res.ok) throw new Error('خطا در دریافت داده‌ها');
      const json = (await res.json()) as DashboardPayload;
      setError(null);
      setData(json);
    } catch {
      setError('بارگذاری اطلاعات داشبورد با خطا مواجه شد.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/dashboard', { cache: 'no-store' })
      .then(async (res) => {
        if (redirectIfUnauthorized(res, router)) return null;
        if (!res.ok) throw new Error('Failed');
        return (await res.json()) as DashboardPayload;
      })
      .then((json) => {
        if (!cancelled && json) {
          setError(null);
          setData(json);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('بارگذاری اطلاعات داشبورد با خطا مواجه شد.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const filteredPrices =
    data?.latest_prices.filter((p) => {
      if (p.slug === 'cash_irt') return false;
      return marketFilter === 'all' ? true : p.market === marketFilter;
    }) ?? [];

  const trendPoints =
    data?.trend.map((t) => ({
      label: formatJalaliDate(t.date),
      value: t.total_value_irt,
    })) ?? [];

  useAppShellPage({
    title: 'نمای کلی مالی',
    subtitle: 'خلاصه دارایی‌ها، بدهی‌ها، سررسیدهای نزدیک و نرخ لحظه‌ای بازار',
    syncMeta: data?.sync_meta,
    onRefreshComplete: () => void loadDashboard(),
  });

  return (
    <>
      {error && (
        <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {data?.auto_refresh_warnings && data.auto_refresh_warnings.length > 0 && (
        <div className="rounded-xl border border-amber-800/70 bg-amber-950/50 px-4 py-3 text-xs sm:text-sm text-amber-200">
          {data.auto_refresh_warnings[0]}
        </div>
      )}

      {/* Compact 7-Day Due Alert Section */}
      {!loading && (
        <section
          aria-label="هشدار سررسید ۷ روز آینده"
          className="rounded-2xl border border-slate-800/90 bg-slate-900/95 p-4 sm:p-5 shadow-lg shadow-slate-950/40 space-y-3.5"
        >
          {(data?.due_alerts.length ?? 0) === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2.5 text-slate-200">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-semibold text-slate-100">
                    وضعیت سررسید ۷ روز آینده عادی است
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    هیچ قسط، چک، قرض شخصی یا مورد تکرارشونده‌ای در ۷ روز پیش‌رو سررسید نمی‌شود.
                  </div>
                </div>
              </div>
              <Link
                href="/obligations"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-teal-300 hover:bg-slate-800 hover:text-teal-200 whitespace-nowrap transition-colors"
              >
                <span>مدیریت اقساط و چک‌ها</span>
                <ChevronLeft className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            (() => {
              const alerts = data?.due_alerts ?? [];
              const hasUrgent = alerts.some((a) => a.days_until_due <= 0);
              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                          hasUrgent
                            ? 'bg-rose-500/12 border-rose-500/25 text-rose-400'
                            : 'bg-amber-500/12 border-amber-500/25 text-amber-400'
                        }`}
                      >
                        <AlertTriangle className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm sm:text-base font-bold text-slate-100 flex flex-wrap items-center gap-2">
                          <span>هشدار سررسید اقساط، چک‌ها و موارد ماهانه (۷ روز آینده)</span>
                          <span
                            className={`text-xs font-semibold tabular-nums ${
                              hasUrgent ? 'text-rose-400' : 'text-amber-300'
                            }`}
                          >
                            ({toPersianDigits(alerts.length)} مورد)
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          مرور سریع چک‌ها، اقساط و یادآورهای هزینه و درآمد ماهانه
                        </div>
                      </div>
                    </div>

                    <Link
                      href="/obligations"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-teal-300 hover:bg-slate-800 hover:text-teal-200 whitespace-nowrap transition-colors shrink-0"
                    >
                      <span>مشاهده و ثبت پرداخت</span>
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  <div
                    className={`grid gap-2.5 ${
                      alerts.length > 1
                        ? 'grid-cols-1 md:grid-cols-2'
                        : 'grid-cols-1'
                    }`}
                  >
                    {alerts.map((alert) => {
                      const isOverdue = alert.days_until_due < 0;
                      const isToday = alert.days_until_due === 0;
                      const isReceivable =
                        alert.kind === 'check_receivable' ||
                        alert.kind === 'debt_receivable' ||
                        alert.kind === 'recurring_income';
                      const isRecurring =
                        alert.kind === 'recurring_expense' ||
                        alert.kind === 'recurring_income';
                      const isPayableFlow =
                        alert.kind === 'check_payable' ||
                        alert.kind === 'debt_payable';
                      const kindLabel =
                        alert.kind === 'installment'
                          ? 'قسط'
                          : alert.kind === 'check_payable'
                          ? 'چک پرداختی'
                          : alert.kind === 'check_receivable'
                          ? 'چک دریافتی'
                          : alert.kind === 'debt_payable'
                          ? 'بدهی شخصی'
                          : alert.kind === 'debt_receivable'
                          ? 'طلب شخصی'
                          : alert.kind === 'recurring_expense'
                          ? 'هزینه تکرارشونده'
                          : 'درآمد تکرارشونده';
                      const targetHref =
                        alert.kind === 'recurring_expense'
                          ? '/expenses'
                          : alert.kind === 'recurring_income'
                          ? '/salary'
                          : alert.kind === 'debt_payable' ||
                            alert.kind === 'debt_receivable'
                          ? '/obligations?tab=debts'
                          : '/obligations';
                      const dueLabel = isOverdue
                        ? `${toPersianDigits(Math.abs(alert.days_until_due))} روز تاخیر`
                        : isToday
                        ? 'سررسید امروز'
                        : `${toPersianDigits(alert.days_until_due)} روز مانده`;

                      const compactAmount =
                        alert.amount >= 1_000_000_000
                          ? `${formatNumberFa(Number((alert.amount / 1_000_000_000).toFixed(2)), 2)} میلیارد`
                          : alert.amount >= 1_000_000
                          ? `${formatNumberFa(Number((alert.amount / 1_000_000).toFixed(1)), 1)} میلیون`
                          : null;

                      return (
                        <Link
                          key={`top-${alert.kind}-${alert.id}`}
                          href={targetHref}
                          className={`block rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                            isOverdue
                              ? 'border-rose-800/60 bg-rose-950/20 hover:border-rose-700/70'
                              : isReceivable
                              ? 'border-emerald-800/50 bg-emerald-950/15 hover:border-emerald-700/60'
                              : 'border-slate-800/90 bg-slate-950/65 hover:border-slate-700/90'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <div
                                className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                                  isOverdue
                                    ? 'bg-rose-500/12 border-rose-500/25 text-rose-400'
                                    : isReceivable
                                    ? 'bg-emerald-500/12 border-emerald-500/25 text-emerald-400'
                                    : 'bg-amber-500/12 border-amber-500/25 text-amber-400'
                                }`}
                              >
                                {isOverdue ? (
                                  <AlertTriangle className="w-4 h-4" />
                                ) : isRecurring ? (
                                  <Repeat className="w-4 h-4" />
                                ) : isReceivable ? (
                                  <ArrowDownLeft className="w-4 h-4" />
                                ) : isPayableFlow ? (
                                  <ArrowUpRight className="w-4 h-4" />
                                ) : (
                                  <CalendarClock className="w-4 h-4" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-slate-100 truncate">
                                  {alert.title}
                                </div>
                                <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                                  {kindLabel} · {alert.subtitle}
                                </div>
                              </div>
                            </div>

                            <span
                              className={`text-[11px] font-bold whitespace-nowrap shrink-0 tabular-nums ${
                                isOverdue
                                  ? 'text-rose-400'
                                  : isToday
                                  ? 'text-amber-300'
                                  : isReceivable
                                  ? 'text-emerald-400'
                                  : 'text-amber-300'
                              }`}
                            >
                              {dueLabel}
                            </span>
                          </div>

                          <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
                            <div className="flex items-baseline gap-2 min-w-0">
                              <span
                                className={`text-sm sm:text-base font-extrabold ${
                                  isReceivable ? 'text-emerald-300' : 'text-slate-50'
                                }`}
                              >
                                {formatToman(alert.amount)}
                              </span>
                              {compactAmount && (
                                <span className="text-[11px] text-slate-400">
                                  ({compactAmount})
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] font-medium text-slate-300 whitespace-nowrap">
                              سررسید: {formatJalaliDate(alert.due_date)}
                            </span>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </>
              );
            })()
          )}
        </section>
      )}

      {/* Primary KPI Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-xs text-slate-400 mb-1">خالص وضعیت مالی</div>
          {loading ? (
            <div className="h-7 w-36 bg-slate-800 rounded animate-pulse" />
          ) : (
            <div
              className={`text-xl font-bold tabular-nums ${
                (data?.summary.net_worth_irt ?? 0) >= 0
                  ? 'text-slate-50'
                  : 'text-rose-400'
              }`}
            >
              {formatToman(data?.summary.net_worth_irt ?? 0)}
            </div>
          )}
          <div className="mt-2 text-xs text-slate-400">
            دارایی + چک و طلب شخصی − بدهی‌ها
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-xs text-slate-400 mb-1">ارزش کل دارایی‌ها</div>
          {loading ? (
            <div className="h-7 w-36 bg-slate-800 rounded animate-pulse" />
          ) : (
            <div className="text-xl font-bold text-slate-50 tabular-nums">
              {formatToman(data?.summary.total_assets_value_irt ?? 0)}
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 text-xs tabular-nums">
            <span
              className={`font-medium inline-flex items-center gap-0.5 ${
                (data?.summary.total_unrealized_pnl_irt ?? 0) >= 0
                  ? 'text-emerald-400'
                  : 'text-rose-400'
              }`}
            >
              {(data?.summary.total_unrealized_pnl_irt ?? 0) >= 0 ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowDownLeft className="w-3.5 h-3.5" />
              )}
              {formatToman(data?.summary.total_unrealized_pnl_irt ?? 0)} (
              {formatPercentFa(data?.summary.total_unrealized_pnl_percent ?? 0)})
            </span>
            {(data?.summary.total_bank_balance_irt ?? 0) !== 0 && (
              <Link
                href="/accounts"
                className="text-[11px] text-teal-400 hover:text-teal-300"
              >
                بانکی: {formatToman(data?.summary.total_bank_balance_irt ?? 0, false)}
              </Link>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-xs text-slate-400 mb-1">کل بدهی باقیمانده</div>
          {loading ? (
            <div className="h-7 w-32 bg-slate-800 rounded animate-pulse" />
          ) : (
            <div className="text-xl font-bold text-slate-50 tabular-nums">
              {formatToman(data?.summary.total_liabilities_irt ?? 0)}
            </div>
          )}
          <div className="mt-2 text-xs text-slate-400 tabular-nums">
            اقساط: {formatToman(data?.summary.total_installments_debt_irt ?? 0, false)} · چک:{' '}
            {formatToman(data?.summary.total_payable_checks_irt ?? 0, false)}
            {(data?.summary.total_personal_payable_irt ?? 0) > 0 && (
              <> · قرض شخصی: {formatToman(data?.summary.total_personal_payable_irt ?? 0, false)}</>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-xs text-slate-400 mb-1">چک دریافتی و طلب‌های شخصی</div>
          {loading ? (
            <div className="h-7 w-32 bg-slate-800 rounded animate-pulse" />
          ) : (
            <div className="text-xl font-bold text-teal-400 tabular-nums">
              {formatToman(
                (data?.summary.total_receivable_checks_irt ?? 0) +
                  (data?.summary.total_personal_receivable_irt ?? 0)
              )}
            </div>
          )}
          <div className="mt-2 text-xs text-slate-400 tabular-nums">
            {(data?.summary.total_personal_receivable_irt ?? 0) > 0 ? (
              <>
                چک: {formatToman(data?.summary.total_receivable_checks_irt ?? 0, false)} · طلب:{' '}
                {formatToman(data?.summary.total_personal_receivable_irt ?? 0, false)}
              </>
            ) : (
              <>سود تحقق‌یافته فروش: {formatToman(data?.summary.total_realized_pnl_irt ?? 0)}</>
            )}
          </div>
        </div>
      </section>

      {/* Liquidity Forecast Card */}
      <LiquidityForecastCard
        salaryOverview={data?.salary_overview}
        expensesSummary={data?.expenses_summary}
        loading={loading}
      />

      {/* Visual Monthly Due Calendar Widget */}
      <MonthlyDueCalendar
        initialData={data?.calendar}
        parentLoading={loading}
      />

      {/* Portfolio Composition Donut Chart */}
      <PortfolioCompositionChart
        composition={data?.composition ?? []}
        totalAssetsValueIrt={data?.summary.total_assets_value_irt ?? 0}
        loading={loading}
      />

      {/* Middle Section: Trend Chart + Due Soon Alerts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-100">
                روند ارزش کل پرتفوی
              </h2>
              <p className="text-xs text-slate-400">
                بر اساس تاریخچه قیمت‌های ثبت‌شده در دیتابیس محلی
              </p>
            </div>
            <Link
              href="/pnl"
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-400 hover:text-teal-300 whitespace-nowrap"
            >
              <span>گزارش کامل سود و زیان</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </Link>
          </div>
          <TrendChart
            points={trendPoints}
            emptyMessage="پس از ثبت حداقل یک دارایی و ذخیره قیمت‌های روز، نمودار روند ارزش پرتفوی نمایش داده می‌شود."
          />
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm sm:text-base font-semibold text-slate-100">
              سررسیدهای نزدیک و معوق (تا ۷ روز)
            </h2>
            <Link
              href="/obligations"
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-400 hover:text-teal-300 whitespace-nowrap"
            >
              <span>مدیریت همه</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </Link>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              <div className="h-14 bg-slate-800 rounded-lg animate-pulse" />
              <div className="h-14 bg-slate-800 rounded-lg animate-pulse" />
            </div>
          ) : (data?.due_alerts.length ?? 0) === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 rounded-lg border border-dashed border-slate-700 bg-slate-950/40">
              <p className="text-xs sm:text-sm text-slate-300 mb-3">
                در ۷ روز آینده قسط، چک، قرض یا مورد تکرارشونده‌ای در انتظار نیست.
              </p>
              <Link
                href="/obligations"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>ثبت قسط یا چک</span>
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {data?.due_alerts.map((alert) => {
                const isOverdue = alert.days_until_due < 0;
                const isToday = alert.days_until_due === 0;
                const isReceivable =
                  alert.kind === 'check_receivable' ||
                  alert.kind === 'debt_receivable' ||
                  alert.kind === 'recurring_income';
                const isRecurring =
                  alert.kind === 'recurring_expense' ||
                  alert.kind === 'recurring_income';
                const isPayableFlow =
                  alert.kind === 'check_payable' ||
                  alert.kind === 'debt_payable';
                const kindLabel =
                  alert.kind === 'installment'
                    ? 'قسط'
                    : alert.kind === 'check_payable'
                    ? 'چک پرداختی'
                    : alert.kind === 'check_receivable'
                    ? 'چک دریافتی'
                    : alert.kind === 'debt_payable'
                    ? 'بدهی شخصی'
                    : alert.kind === 'debt_receivable'
                    ? 'طلب شخصی'
                    : alert.kind === 'recurring_expense'
                    ? 'هزینه تکرارشونده'
                    : 'درآمد تکرارشونده';
                const targetHref =
                  alert.kind === 'recurring_expense'
                    ? '/expenses'
                    : alert.kind === 'recurring_income'
                    ? '/salary'
                    : alert.kind === 'debt_payable' ||
                      alert.kind === 'debt_receivable'
                    ? '/obligations?tab=debts'
                    : '/obligations';
                const dueLabel = isOverdue
                  ? `${toPersianDigits(Math.abs(alert.days_until_due))} روز تاخیر`
                  : isToday
                  ? 'سررسید امروز'
                  : `${toPersianDigits(alert.days_until_due)} روز مانده`;

                const compactAmount =
                  alert.amount >= 1_000_000_000
                    ? `${formatNumberFa(Number((alert.amount / 1_000_000_000).toFixed(2)), 2)} میلیارد`
                    : alert.amount >= 1_000_000
                    ? `${formatNumberFa(Number((alert.amount / 1_000_000).toFixed(1)), 1)} میلیون`
                    : null;

                const cardSurfaceClass = isOverdue
                  ? 'border-rose-800/60 bg-rose-950/20 hover:border-rose-700/70'
                  : isReceivable
                  ? 'border-emerald-800/50 bg-emerald-950/15 hover:border-emerald-700/60'
                  : 'border-slate-800/90 bg-slate-950/65 hover:border-slate-700/90';

                const iconBoxClass = isOverdue
                  ? 'bg-rose-500/12 border-rose-500/25 text-rose-400'
                  : isReceivable
                  ? 'bg-emerald-500/12 border-emerald-500/25 text-emerald-400'
                  : 'bg-amber-500/12 border-amber-500/25 text-amber-400';

                return (
                  <Link
                    key={`${alert.kind}-${alert.id}`}
                    href={targetHref}
                    className={`block rounded-xl border p-3.5 transition-colors space-y-2.5 ${cardSurfaceClass}`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${iconBoxClass}`}
                        >
                          {isOverdue ? (
                            <AlertTriangle className="w-4 h-4" />
                          ) : isRecurring ? (
                            <Repeat className="w-4 h-4" />
                          ) : isReceivable ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : isPayableFlow ? (
                            <ArrowUpRight className="w-4 h-4" />
                          ) : (
                            <CalendarClock className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-100 truncate">
                            {alert.title}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                            {kindLabel} · {alert.subtitle}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`text-[11px] font-bold whitespace-nowrap shrink-0 tabular-nums ${
                          isOverdue
                            ? 'text-rose-400'
                            : isToday
                            ? 'text-amber-300'
                            : isReceivable
                            ? 'text-emerald-400'
                            : 'text-amber-300'
                        }`}
                      >
                        {dueLabel}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span
                          className={`text-sm sm:text-base font-extrabold ${
                            isReceivable ? 'text-emerald-300' : 'text-slate-50'
                          }`}
                        >
                          {formatToman(alert.amount)}
                        </span>
                        {compactAmount && (
                          <span className="text-[11px] text-slate-400">
                            ({compactAmount})
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-medium text-slate-300 whitespace-nowrap">
                        سررسید: {formatJalaliDate(alert.due_date)}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Market Prices Table / Grid */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-100">
              نرخ‌های بازار ذخیره‌شده
            </h2>
            <p className="text-xs text-slate-400">
              نمایش آخرین قیمت هر دارایی با تاریخ و ساعت دقیق ثبت در SQLite
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
              {(
                [
                  ['all', 'همه'],
                  ['iran', 'ایران'],
                  ['global', 'جهانی'],
                  ['crypto', 'رمزارز'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMarketFilter(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    marketFilter === key
                      ? 'bg-slate-800 text-slate-50 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <Link
              href="/prices"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700 whitespace-nowrap"
            >
              <span>ثبت قیمت دستی / تاریخچه</span>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredPrices.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 flex flex-col justify-between gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-100 truncate">
                    {item.name}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {MARKET_LABELS[item.market]} · واحد: {item.unit}
                  </div>
                </div>
                {item.latest_price_usd !== null && (
                  <span
                    className="text-xs font-mono text-slate-300 tabular-nums shrink-0"
                    dir="ltr"
                  >
                    {formatUsd(item.latest_price_usd)}
                  </span>
                )}
              </div>

              <div className="flex items-baseline justify-between gap-2 pt-2 border-t border-slate-800">
                <span className="text-sm font-bold text-slate-50 tabular-nums">
                  {item.latest_price_irt !== null
                    ? formatToman(item.latest_price_irt)
                    : 'ثبت نشده'}
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums truncate">
                  {item.price_recorded_at
                    ? formatJalaliDateTime(item.price_recorded_at)
                    : 'نیاز به بروزرسانی'}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
