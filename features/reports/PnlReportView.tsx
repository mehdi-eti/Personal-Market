'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDownLeft, ArrowUpRight, Banknote, Download, Printer } from 'lucide-react';
import { useAppShellPage } from '@/components/layout/AppShell';
import JalaliDatePicker from '@/components/ui/JalaliDatePicker';
import { redirectIfUnauthorized } from '@/lib/client-api';
import { downloadCsv } from '@/lib/csv-export';
import {
  formatJalaliDate,
  formatNumberFa,
  formatPercentFa,
  formatToman,
  getTehranIsoDate,
  toPersianDigits,
} from '@/lib/jalali';
import type { PnlReportResponse } from '@/types/finance';

function shiftDays(isoDate: string, deltaDays: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export default function PnlReportView() {
  const router = useRouter();
  const [compareDate, setCompareDate] = useState<string>('');
  const [report, setReport] = useState<PnlReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async (targetDate: string) => {
    try {
      const qs = targetDate ? `?compareDate=${encodeURIComponent(targetDate)}` : '';
      const res = await fetch(`/api/reports/pnl${qs}`, { cache: 'no-store' });
      if (redirectIfUnauthorized(res, router)) {
        return;
      }
      if (!res.ok) throw new Error('Failed');
      const json = (await res.json()) as PnlReportResponse;
      setError(null);
      setReport(json);
    } catch {
      setError('خطا در بارگذاری گزارش سود و زیان');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    const qs = compareDate ? `?compareDate=${encodeURIComponent(compareDate)}` : '';
    fetch(`/api/reports/pnl${qs}`, { cache: 'no-store' })
      .then(async (res) => {
        if (redirectIfUnauthorized(res, router)) {
          return null;
        }
        if (!res.ok) throw new Error('Failed');
        return (await res.json()) as PnlReportResponse;
      })
      .then((json) => {
        if (!cancelled && json) {
          setError(null);
          setReport(json);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('خطا در بارگذاری گزارش سود و زیان');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [compareDate, router]);

  const todayIso = getTehranIsoDate();

  const handleExportCsv = () => {
    const items = report?.compare_items ?? [];
    if (items.length === 0) return;

    const baseHeaders = [
      'دارایی',
      'دسته‌بندی',
      'مقدار باقیمانده',
      'واحد',
      'ارزش خرید (تومان)',
      'ارزش فعلی (تومان)',
      'سود / زیان کل (تومان)',
      'درصد سود / زیان',
    ];
    const headers = compareDate
      ? [
          ...baseHeaders,
          `ارزش در ${formatJalaliDate(compareDate)} (تومان)`,
          'تغییر نسبت به تاریخ مقایسه (تومان)',
          'درصد تغییر نسبت به تاریخ مقایسه',
        ]
      : baseHeaders;

    const rows = items.map((row) => {
      const baseRow: Array<string | number | null | undefined> = [
        row.title,
        row.category_name,
        row.remaining_quantity,
        row.unit,
        row.cost_basis_irt,
        row.current_value_irt ?? '',
        row.unrealized_pnl_irt ?? '',
        row.unrealized_pnl_percent ?? '',
      ];
      if (compareDate) {
        baseRow.push(
          row.compare_value_irt ?? '',
          row.diff_vs_compare_irt ?? '',
          row.diff_vs_compare_percent ?? ''
        );
      }
      return baseRow;
    });

    downloadCsv(`hesabyar-pnl-${todayIso}`, headers, rows);
  };

  useAppShellPage({
    title: 'گزارش سود و زیان',
    subtitle: 'ارزش فعلی دارایی‌ها در برابر قیمت خرید و مقایسه با هر روز دلخواه',
    onRefreshComplete: () => void loadReport(compareDate),
  });

  return (
    <>
      <div className="space-y-5 print:hidden">
      {error && (
        <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Portfolio P&L KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-sm sm:text-xs font-medium sm:font-normal text-slate-200 sm:text-slate-400 mb-1.5 sm:mb-1">
            بهای تمام‌شده کل (خرید)
          </div>
          <div className="text-xl sm:text-lg font-bold text-slate-50 tabular-nums break-words">
            {formatToman(report?.summary.total_cost_basis_irt ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-sm sm:text-xs font-medium sm:font-normal text-slate-200 sm:text-slate-400 mb-1.5 sm:mb-1">
            ارزش فعلی پرتفوی
          </div>
          <div className="text-xl sm:text-lg font-bold text-slate-50 tabular-nums break-words">
            {formatToman(report?.summary.total_assets_value_irt ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-sm sm:text-xs font-medium sm:font-normal text-slate-200 sm:text-slate-400 mb-1.5 sm:mb-1">
            سود / زیان دارایی‌های فعال
          </div>
          <div
            className={`text-xl sm:text-lg font-bold tabular-nums break-words ${
              (report?.summary.total_unrealized_pnl_irt ?? 0) >= 0
                ? 'text-emerald-400'
                : 'text-rose-400'
            }`}
          >
            {formatToman(report?.summary.total_unrealized_pnl_irt ?? 0)}
          </div>
          <div className="text-xs text-slate-300 sm:text-slate-400 tabular-nums mt-1 sm:mt-0.5">
            {formatPercentFa(report?.summary.total_unrealized_pnl_percent ?? 0)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="text-sm sm:text-xs font-medium sm:font-normal text-slate-200 sm:text-slate-400 mb-1.5 sm:mb-1">
            سود / زیان فروش‌های انجام‌شده
          </div>
          <div
            className={`text-xl sm:text-lg font-bold tabular-nums break-words ${
              (report?.summary.total_realized_pnl_irt ?? 0) >= 0
                ? 'text-emerald-400'
                : 'text-rose-400'
            }`}
          >
            {formatToman(report?.summary.total_realized_pnl_irt ?? 0)}
          </div>
        </div>
      </section>

      {/* Monthly Salary Impact on P&L */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
              <Banknote className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                تاثیر حقوق ثابت ماهانه و اقساط در سود و زیان
              </h2>
              <p className="text-xs text-slate-400">
                {report?.salary_impact?.monthly_salary_irt
                  ? `${report.salary_impact.title} · محاسبه خودکار از تاریخ ${formatJalaliDate(report.salary_impact.effective_from)}`
                  : 'تلفیق دریافتی ثابت ماهانه و تعهدات اقساط با سود و زیان پرتفوی'}
              </p>
            </div>
          </div>

          <Link
            href="/salary"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-teal-300 hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <Banknote className="w-3.5 h-3.5" />
            <span>
              {report?.salary_impact?.is_configured
                ? 'مدیریت حقوق ماهانه'
                : 'ثبت حقوق ماهانه'}
            </span>
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="h-20 bg-slate-800 rounded-lg animate-pulse" />
            <div className="h-20 bg-slate-800 rounded-lg animate-pulse" />
            <div className="h-20 bg-slate-800 rounded-lg animate-pulse" />
            <div className="h-20 bg-slate-800 rounded-lg animate-pulse" />
          </div>
        ) : report?.salary_impact && report.salary_impact.monthly_salary_irt > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs text-slate-400 mb-1">حقوق ثابت ماهانه</div>
              <div className="text-base font-bold text-slate-50 tabular-nums">
                {formatToman(report.salary_impact.monthly_salary_irt)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                روز واریز: {toPersianDigits(report.salary_impact.pay_day)} هر ماه
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs text-slate-400 mb-1">
                خالص ماهانه پس از اقساط
              </div>
              <div
                className={`text-base font-bold tabular-nums ${
                  report.salary_impact.monthly_net_after_installments_irt >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {formatToman(report.salary_impact.monthly_net_after_installments_irt)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                اقساط ماهانه: {formatToman(report.salary_impact.monthly_installments_irt)}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs text-slate-400 mb-1">
                حقوق لحاظ‌شده در گزارش
              </div>
              <div className="text-base font-bold text-teal-300 tabular-nums">
                {formatToman(report.salary_impact.accrued_salary_since_start_irt)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                {formatNumberFa(report.salary_impact.elapsed_months)} دوره ماهانه ثبت‌شده
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="text-xs text-slate-400 mb-1">
                سود و زیان کل (دارایی + حقوق)
              </div>
              <div
                className={`text-base font-bold tabular-nums ${
                  report.salary_impact.combined_pnl_with_accrued_salary_irt >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                {formatToman(
                  report.salary_impact.combined_pnl_with_accrued_salary_irt
                )}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                سود/زیان دارایی‌ها:{' '}
                {formatToman(report.salary_impact.portfolio_total_pnl_irt)}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-slate-800 bg-slate-950/50 p-3.5 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2">
            <span>
              {report?.salary_impact?.is_configured &&
              !report.salary_impact.is_active
                ? 'حقوق ماهانه شما در حال حاضر غیرفعال است و در محاسبه سود و زیان لحاظ نمی‌شود.'
                : 'هنوز مبلغ حقوق ثابت ماهانه‌ای ثبت نشده است. با ثبت حقوق، مانده پس از اقساط و سود و زیان تجمعی نمایش داده می‌شود.'}
            </span>
            <Link
              href="/salary"
              className="text-teal-400 hover:text-teal-300 font-medium underline"
            >
              رفتن به صفحه حقوق ماهانه
            </Link>
          </div>
        )}
      </section>

      {/* Historical Date Comparison Controls */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="w-full md:w-72">
            <JalaliDatePicker
              label="مقایسه ارزش پرتفوی با تاریخ مشخص (شمسی)"
              value={compareDate}
              onChange={(iso) => setCompareDate(iso)}
              placeholder="انتخاب تاریخ برای مقایسه"
              allowClear
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setCompareDate(shiftDays(todayIso, -1))}
              className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-800 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              دیروز
            </button>
            <button
              type="button"
              onClick={() => setCompareDate(shiftDays(todayIso, -7))}
              className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-800 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              ۷ روز پیش
            </button>
            <button
              type="button"
              onClick={() => setCompareDate(shiftDays(todayIso, -30))}
              className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-800 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              ۳۰ روز پیش
            </button>
          </div>
        </div>

        {compareDate && (
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-sm space-y-2.5">
            {report?.compare_totals ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-slate-300">
                    تغییر ارزش دارایی‌ها از{' '}
                    <span className="font-semibold text-slate-100">
                      {formatJalaliDate(compareDate)}
                    </span>{' '}
                    تا امروز:
                  </div>
                  <div
                    className={`font-bold tabular-nums inline-flex items-center gap-1 ${
                      report.compare_totals.diff_irt >= 0
                        ? 'text-emerald-400'
                        : 'text-rose-400'
                    }`}
                  >
                    {report.compare_totals.diff_irt >= 0 ? (
                      <ArrowUpRight className="w-4 h-4" />
                    ) : (
                      <ArrowDownLeft className="w-4 h-4" />
                    )}
                    <span>{formatToman(report.compare_totals.diff_irt)}</span>
                    <span>({formatPercentFa(report.compare_totals.diff_percent)})</span>
                  </div>
                </div>
                {report.salary_impact.monthly_salary_irt > 0 &&
                  report.salary_impact.compare_period_salary_irt !== null && (
                    <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="text-slate-400">
                        با احتساب حقوق ثابت بازه (
                        {formatNumberFa(report.salary_impact.compare_period_days ?? 0)}{' '}
                        روز:{' '}
                        <span className="text-teal-300 font-medium tabular-nums">
                          {formatToman(
                            report.salary_impact.compare_period_salary_irt
                          )}
                        </span>
                        ):
                      </div>
                      <div
                        className={`font-bold tabular-nums ${
                          report.compare_totals.diff_irt +
                            report.salary_impact.compare_period_salary_irt >=
                          0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }`}
                      >
                        {formatToman(
                          report.compare_totals.diff_irt +
                            report.salary_impact.compare_period_salary_irt
                        )}
                      </div>
                    </div>
                  )}
              </>
            ) : (
              <div className="text-xs text-slate-400">
                برای تاریخ {formatJalaliDate(compareDate)} (یا پیش از آن) قیمتی در دیتابیس ثبت نشده است.
              </div>
            )}
          </div>
        )}
      </section>

      {/* Detailed P&L Table */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/90 shadow-lg shadow-slate-950/40 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-100">
              جزئیات سود و زیان دارایی‌های فعال
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              مقایسه بهای تمام‌شده هر دارایی با ارزش روز و بازه انتخابی
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!report}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-500/50 hover:text-teal-300 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-teal-400" />
              <span>چاپ / PDF گزارش</span>
            </button>
            {(report?.compare_items.length ?? 0) > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-500/50 hover:text-teal-300 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>خروجی اکسل (CSV)</span>
              </button>
            )}
          </div>
        </div>
        {loading ? (
          <div className="p-6 space-y-3">
            <div className="h-12 bg-slate-800 rounded-lg animate-pulse" />
            <div className="h-12 bg-slate-800 rounded-lg animate-pulse" />
          </div>
        ) : (report?.compare_items.length ?? 0) === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            هیچ دارایی فعالی برای گزارش‌گیری وجود ندارد.
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right text-sm border-collapse">
                <thead className="bg-slate-950/90 border-b border-slate-800 text-xs font-semibold text-slate-300">
                  <tr>
                    <th className="py-3.5 px-4 whitespace-nowrap">دارایی</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">مقدار</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">ارزش خرید</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">ارزش فعلی</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">سود / زیان کل</th>
                    {compareDate && (
                      <>
                        <th className="py-3.5 px-4 whitespace-nowrap">
                          ارزش در {formatJalaliDate(compareDate)}
                        </th>
                        <th className="py-3.5 px-4 whitespace-nowrap">تغییر نسبت به تاریخ</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {report?.compare_items.map((row) => {
                    const pnlPos = (row.unrealized_pnl_irt ?? 0) >= 0;
                    const cmpPos = (row.diff_vs_compare_irt ?? 0) >= 0;
                    return (
                      <tr
                        key={row.asset_id}
                        className="bg-slate-900/40 even:bg-slate-950/35 hover:bg-teal-950/25 transition-colors duration-150"
                      >
                        <td className="py-4 px-4 align-middle">
                          <div className="font-semibold text-slate-50">{row.title}</div>
                          <div className="text-xs text-slate-400 mt-0.5">{row.category_name}</div>
                        </td>
                        <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums text-slate-200">
                          <span className="font-medium text-slate-100">
                            {formatNumberFa(row.remaining_quantity, 6)}
                          </span>{' '}
                          <span className="text-xs text-slate-400">{row.unit}</span>
                        </td>
                        <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums text-slate-200">
                          {formatToman(row.cost_basis_irt)}
                        </td>
                        <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums font-bold text-slate-50">
                          {row.current_value_irt !== null ? (
                            formatToman(row.current_value_irt)
                          ) : (
                            <span className="text-xs font-normal text-slate-400">بدون قیمت</span>
                          )}
                        </td>
                        <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums">
                          {row.unrealized_pnl_irt !== null ? (
                            <div
                              className={`font-semibold ${
                                pnlPos ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              <div className="inline-flex items-center gap-1">
                                {pnlPos ? (
                                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span>{formatToman(row.unrealized_pnl_irt)}</span>
                              </div>
                              <div className="text-xs font-medium opacity-90 mt-0.5">
                                {formatPercentFa(row.unrealized_pnl_percent)}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        {compareDate && (
                          <>
                            <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums text-slate-200">
                              {row.compare_value_irt !== null ? (
                                formatToman(row.compare_value_irt)
                              ) : (
                                <span className="text-xs text-slate-400">داده نیست</span>
                              )}
                            </td>
                            <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums">
                              {row.diff_vs_compare_irt !== null ? (
                                <div
                                  className={`font-semibold ${
                                    cmpPos ? 'text-emerald-400' : 'text-rose-400'
                                  }`}
                                >
                                  <div className="inline-flex items-center gap-1">
                                    {cmpPos ? (
                                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                                    ) : (
                                      <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                                    )}
                                    <span>{formatToman(row.diff_vs_compare_irt)}</span>
                                  </div>
                                  <div className="text-xs font-medium opacity-90 mt-0.5">
                                    {formatPercentFa(row.diff_vs_compare_percent)}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-500">—</span>
                              )}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden p-3 space-y-3">
              {report?.compare_items.map((row) => {
                const pnlPos = (row.unrealized_pnl_irt ?? 0) >= 0;
                const cmpPos = (row.diff_vs_compare_irt ?? 0) >= 0;
                return (
                  <div
                    key={row.asset_id}
                    className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-3.5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-50 leading-snug break-words">
                          {row.title}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {row.category_name}
                        </div>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-200 tabular-nums shrink-0">
                        {formatNumberFa(row.remaining_quantity, 6)}{' '}
                        <span className="text-[11px] text-slate-400">{row.unit}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-lg border border-slate-800/80 bg-slate-900/70 p-2.5 space-y-1">
                        <span className="text-[11px] text-slate-400 block">ارزش خرید</span>
                        <span className="text-xs sm:text-sm font-semibold text-slate-200 tabular-nums block break-words">
                          {formatToman(row.cost_basis_irt)}
                        </span>
                      </div>
                      <div className="rounded-lg border border-slate-800/80 bg-slate-900/70 p-2.5 space-y-1">
                        <span className="text-[11px] text-slate-400 block">ارزش فعلی</span>
                        <span className="text-xs sm:text-sm font-bold text-slate-50 tabular-nums block break-words">
                          {row.current_value_irt !== null
                            ? formatToman(row.current_value_irt)
                            : 'بدون قیمت'}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-800/80 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <span className="text-slate-400">سود / زیان کل:</span>
                        {row.unrealized_pnl_irt !== null ? (
                          <span
                            className={`inline-flex flex-wrap items-center gap-1 font-bold tabular-nums ${
                              pnlPos ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {pnlPos ? (
                              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{formatToman(row.unrealized_pnl_irt)}</span>
                            <span className="text-[11px] font-medium opacity-90">
                              ({formatPercentFa(row.unrealized_pnl_percent)})
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </div>

                      {compareDate && (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                            <span className="text-slate-400">
                              ارزش در {formatJalaliDate(compareDate)}:
                            </span>
                            <span className="font-medium text-slate-200 tabular-nums">
                              {row.compare_value_irt !== null
                                ? formatToman(row.compare_value_irt)
                                : 'داده نیست'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                            <span className="text-slate-400">تغییر نسبت به تاریخ:</span>
                            {row.diff_vs_compare_irt !== null ? (
                              <span
                                className={`inline-flex flex-wrap items-center gap-1 font-bold tabular-nums ${
                                  cmpPos ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {cmpPos ? (
                                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span>{formatToman(row.diff_vs_compare_irt)}</span>
                                <span className="text-[11px] font-medium opacity-90">
                                  ({formatPercentFa(row.diff_vs_compare_percent)})
                                </span>
                              </span>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
      </div>

      {/* Print-Only Clean Light-Paper P&L Report */}
      {report && (
        <div
          dir="rtl"
          className="hidden print:block bg-white text-slate-900 space-y-5 text-xs"
        >
          <div className="border-b-2 border-slate-300 pb-3 flex items-start justify-between gap-4">
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                گزارش سود و زیان دارایی‌ها و پرتفوی
              </h1>
              <p className="text-xs text-slate-600 mt-1">
                حساب‌یار شخصی
                {compareDate ? ` | تاریخ مقایسه: ${formatJalaliDate(compareDate)}` : ''}
              </p>
            </div>
            <div className="text-left text-xs text-slate-600 tabular-nums">
              تاریخ تهیه گزارش: {formatJalaliDate(todayIso)}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3 print-avoid-break">
            <div className="rounded-lg border border-slate-300 p-2.5">
              <div className="text-[11px] text-slate-600">بهای تمام‌شده کل</div>
              <div className="text-xs font-bold mt-1 tabular-nums">
                {formatToman(report.summary.total_cost_basis_irt)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-300 p-2.5">
              <div className="text-[11px] text-slate-600">ارزش فعلی پرتفوی</div>
              <div className="text-xs font-bold mt-1 tabular-nums">
                {formatToman(report.summary.total_assets_value_irt)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-300 p-2.5">
              <div className="text-[11px] text-slate-600">سود/زیان دارایی فعال</div>
              <div className="text-xs font-bold mt-1 tabular-nums">
                {formatToman(report.summary.total_unrealized_pnl_irt)} (
                {formatPercentFa(report.summary.total_unrealized_pnl_percent)})
              </div>
            </div>
            <div className="rounded-lg border border-slate-300 p-2.5">
              <div className="text-[11px] text-slate-600">سود/زیان تحقق‌یافته</div>
              <div className="text-xs font-bold mt-1 tabular-nums">
                {formatToman(report.summary.total_realized_pnl_irt)}
              </div>
            </div>
          </div>

          <table className="w-full text-right border-collapse border border-slate-300">
            <thead>
              <tr className="bg-slate-100 text-slate-800">
                <th className="border border-slate-300 px-2 py-2">دارایی</th>
                <th className="border border-slate-300 px-2 py-2">مقدار</th>
                <th className="border border-slate-300 px-2 py-2">ارزش خرید</th>
                <th className="border border-slate-300 px-2 py-2">ارزش فعلی</th>
                <th className="border border-slate-300 px-2 py-2">سود / زیان کل</th>
              </tr>
            </thead>
            <tbody>
              {report.compare_items.map((row) => (
                <tr key={row.asset_id}>
                  <td className="border border-slate-300 px-2 py-1.5 font-medium">
                    {row.title} ({row.category_name})
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 tabular-nums">
                    {formatNumberFa(row.remaining_quantity, 6)} {row.unit}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 tabular-nums">
                    {formatToman(row.cost_basis_irt)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 tabular-nums font-semibold">
                    {row.current_value_irt !== null ? formatToman(row.current_value_irt) : '—'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 tabular-nums">
                    {row.unrealized_pnl_irt !== null
                      ? `${formatToman(row.unrealized_pnl_irt)} (${formatPercentFa(row.unrealized_pnl_percent)})`
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
