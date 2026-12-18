'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CalendarClock,
  ChevronLeft,
  Receipt,
  Wallet,
} from 'lucide-react';
import {
  formatJalaliDate,
  formatNumberFa,
  formatPercentFa,
  formatToman,
  toPersianDigits,
} from '@/lib/jalali';
import type { MonthlySalaryOverview } from '@/types/finance';

export interface DashboardExpensesSummary {
  month_key: string;
  month_label: string;
  total_spent_irt: number;
  total_budget_irt: number;
  budget_used_percent: number | null;
  remaining_free_cash_irt: number;
}

interface LiquidityForecastCardProps {
  salaryOverview?: MonthlySalaryOverview | null;
  expensesSummary?: DashboardExpensesSummary | null;
  loading: boolean;
}

export default function LiquidityForecastCard({
  salaryOverview,
  expensesSummary,
  loading,
}: LiquidityForecastCardProps) {
  const hasSavedSalary =
    Boolean(salaryOverview?.is_configured) &&
    (salaryOverview?.config.amount_irt ?? 0) > 0;

  const isPaused = hasSavedSalary && !(salaryOverview?.config.is_active ?? true);
  const effectiveSalaryIrt =
    salaryOverview?.current_month_income_irt ??
    salaryOverview?.active_salary_irt ??
    0;
  const savedSalaryIrt = salaryOverview?.config.amount_irt ?? 0;
  const displaySalaryIrt = isPaused ? savedSalaryIrt : effectiveSalaryIrt;
  const monthAdjustmentDiff = !isPaused
    ? displaySalaryIrt - (salaryOverview?.active_salary_irt ?? 0)
    : 0;

  const monthlyInstallmentsIrt = salaryOverview?.monthly_installments_irt ?? 0;
  const currentMonthExpensesIrt = expensesSummary?.total_spent_irt ?? 0;
  const remainingAfterAllIrt =
    displaySalaryIrt - monthlyInstallmentsIrt - currentMonthExpensesIrt;
  const isSurplus = remainingAfterAllIrt >= 0;

  const totalOutflowIrt = monthlyInstallmentsIrt + currentMonthExpensesIrt;
  const ratioPercent =
    displaySalaryIrt > 0
      ? Number(((totalOutflowIrt / displaySalaryIrt) * 100).toFixed(1))
      : 0;
  const clampedRatio = Math.min(100, Math.max(0, ratioPercent));
  const freePercent = Math.max(0, Number((100 - ratioPercent).toFixed(1)));

  const dueWithin30Days =
    salaryOverview?.installments_breakdown.filter((i) => i.days_until_due <= 30) ??
    [];
  const dueWithin30DaysAmount = dueWithin30Days.reduce(
    (sum, item) => sum + item.amount_per_installment,
    0
  );
  const nearestInstallment = salaryOverview?.installments_breakdown[0] ?? null;

  return (
    <section
      aria-label="پیش‌بینی نقدینگی ماهانه"
      className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-100">
              پیش‌بینی نقدینگی ماهانه
            </h2>
            <p className="text-xs text-slate-400">
              برآورد بودجه آزاد ماهانه پس از کسر اقساط و هزینه‌های جاری ثبت‌شده از درآمد ماه
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/expenses"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-300 hover:text-teal-300 whitespace-nowrap"
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>هزینه‌های ماهانه</span>
          </Link>
          <Link
            href="/salary"
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-400 hover:text-teal-300 whitespace-nowrap"
          >
            <span>{hasSavedSalary ? 'تنظیم حقوق ماهانه' : 'ثبت حقوق ماهانه'}</span>
            <ChevronLeft className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="h-20 bg-slate-800 rounded-lg animate-pulse" />
          <div className="h-20 bg-slate-800 rounded-lg animate-pulse" />
          <div className="h-20 bg-slate-800 rounded-lg animate-pulse" />
          <div className="h-20 bg-slate-800 rounded-lg animate-pulse" />
        </div>
      ) : !hasSavedSalary && displaySalaryIrt <= 0 ? (
        <div className="rounded-lg border border-dashed border-slate-700 bg-slate-950/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 text-xs sm:text-sm">
            <p className="text-slate-200 font-medium">
              برای محاسبه خودکار بودجه باقی‌مانده ماهانه، مبلغ حقوق ثابت خود را وارد کنید.
            </p>
            <p className="text-xs text-slate-400 tabular-nums">
              اقساط ماهانه:{' '}
              <span className="font-semibold text-amber-300">
                {formatToman(monthlyInstallmentsIrt)}
              </span>{' '}
              ({formatNumberFa(salaryOverview?.active_installments_count ?? 0)} قسط فعال)
              {currentMonthExpensesIrt > 0 && (
                <>
                  {' '}
                  · هزینه‌های {expensesSummary?.month_label}:{' '}
                  <span className="font-semibold text-rose-300">
                    {formatToman(currentMonthExpensesIrt)}
                  </span>
                </>
              )}
            </p>
          </div>
          <Link
            href="/salary"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0"
          >
            <Banknote className="w-4 h-4" />
            <span>ثبت حقوق ماهانه</span>
          </Link>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs text-slate-400 mb-1">
                نقدینگی آزاد واقعی این ماه
              </div>
              <div
                className={`text-lg font-bold tabular-nums inline-flex items-center gap-1 ${
                  isSurplus ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {isSurplus ? (
                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                ) : (
                  <ArrowDownLeft className="w-4 h-4 shrink-0" />
                )}
                <span>{formatToman(remainingAfterAllIrt)}</span>
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {isSurplus
                  ? `${formatPercentFa(freePercent).replace('+', '')} از درآمد پس از اقساط و هزینه آزاد است`
                  : 'مجموع اقساط و هزینه‌ها از درآمد بیشتر است'}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs text-slate-400 mb-1">
                درآمد {salaryOverview?.current_month_label ?? 'ماه جاری'}
              </div>
              <div className="text-lg font-bold text-slate-50 tabular-nums">
                {formatToman(displaySalaryIrt)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {isPaused
                  ? 'در محاسبه سود و زیان موقتاً غیرفعال است'
                  : monthAdjustmentDiff !== 0
                  ? `ثابت: ${formatToman(salaryOverview?.active_salary_irt ?? 0)} (${
                      monthAdjustmentDiff > 0 ? '+' : '−'
                    }${formatToman(Math.abs(monthAdjustmentDiff), false)})`
                  : salaryOverview?.next_pay_date
                  ? `واریز بعدی: ${formatJalaliDate(salaryOverview.next_pay_date)} (${toPersianDigits(salaryOverview.days_until_payday ?? 0)} روز مانده)`
                  : `روز واریز: ${toPersianDigits(salaryOverview?.config.pay_day ?? 1)} هر ماه`}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs text-slate-400 mb-1">
                اقساط ماهانه پیش‌رو
              </div>
              <div className="text-lg font-bold text-amber-300 tabular-nums">
                {formatToman(monthlyInstallmentsIrt)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {formatNumberFa(salaryOverview?.active_installments_count ?? 0)} قسط فعال ·{' '}
                {dueWithin30Days.length > 0
                  ? `${formatNumberFa(dueWithin30Days.length)} مورد تا ۳۰ روز (${formatToman(dueWithin30DaysAmount)})`
                  : 'بدون سررسید در ۳۰ روز آینده'}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs text-slate-400 mb-1">
                هزینه‌های جاری ({expensesSummary?.month_label ?? 'ماه جاری'})
              </div>
              <div className="text-lg font-bold text-rose-300 tabular-nums">
                {formatToman(currentMonthExpensesIrt)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {expensesSummary && expensesSummary.total_budget_irt > 0 ? (
                  <>
                    مصرف{' '}
                    <span
                      className={
                        (expensesSummary.budget_used_percent ?? 0) > 100
                          ? 'text-rose-400 font-semibold'
                          : (expensesSummary.budget_used_percent ?? 0) >= 85
                          ? 'text-amber-300 font-semibold'
                          : 'text-teal-300 font-semibold'
                      }
                    >
                      {formatPercentFa(expensesSummary.budget_used_percent ?? 0).replace('+', '')}
                    </span>{' '}
                    از بودجه ({formatToman(expensesSummary.total_budget_irt, false)})
                  </>
                ) : (
                  <Link href="/expenses" className="text-teal-400 hover:text-teal-300">
                    ثبت هزینه یا تعیین سقف بودجه ماهانه
                  </Link>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
              <span>
                سهم کل مخارج (اقساط + هزینه‌ها) از درآمد ماه:{' '}
                <strong className="text-slate-200">
                  {formatPercentFa(ratioPercent).replace('+', '')}
                </strong>
              </span>
              {nearestInstallment && (
                <Link
                  href="/obligations"
                  className="inline-flex items-center gap-1 text-slate-300 hover:text-teal-300 transition-colors"
                >
                  <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                  <span>
                    نزدیک‌ترین قسط: {nearestInstallment.title} (
                    {formatToman(nearestInstallment.amount_per_installment)} ·{' '}
                    {formatJalaliDate(nearestInstallment.next_due_date)})
                  </span>
                </Link>
              )}
            </div>
            <div className="h-2 w-full rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  ratioPercent > 100
                    ? 'bg-rose-500'
                    : ratioPercent > 75
                    ? 'bg-amber-500'
                    : 'bg-teal-500'
                }`}
                style={{ width: `${clampedRatio}%` }}
              />
            </div>
          </div>
        </>
      )}
    </section>
  );
}
