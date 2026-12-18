'use client';

import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CalendarPlus,
  CheckCircle2,
  Coins,
  Download,
  Edit3,
  MinusCircle,
  PlusCircle,
  RotateCcw,
  Save,
  TrendingUp,
  X,
} from 'lucide-react';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import { redirectIfUnauthorized } from '@/lib/client-api';
import { downloadCsv } from '@/lib/csv-export';
import {
  formatNumberFa,
  formatToman,
  getTehranIsoDate,
  JALALI_MONTH_NAMES,
  toPersianDigits,
} from '@/lib/jalali';
import type {
  MonthlySalaryLedgerEntry,
  MonthlySalaryOverview,
} from '@/types/finance';

interface MonthlyIncomeHistorySectionProps {
  overview: MonthlySalaryOverview | null;
  loading: boolean;
  onOverviewUpdate: (next: MonthlySalaryOverview) => void;
}

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

interface ChartMonthDatum {
  monthKey: string;
  monthLabel: string;
  shortLabel: string;
  baseSalaryIrt: number;
  overtimeBonusIrt: number;
  recurringIncomeIrt: number;
  deductionIrt: number;
  netIncomeIrt: number;
  notes: string | null;
  isCurrentMonth: boolean;
  isCustomized: boolean;
  barColor: string;
}

interface MonthlyChartTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ChartMonthDatum }>;
}

function MonthlyIncomeTooltip({ active, payload }: MonthlyChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div
      dir="rtl"
      className="min-w-[220px] max-w-[280px] rounded-xl border border-slate-600/90 bg-slate-900 px-3.5 py-3 text-xs shadow-2xl shadow-black/80 space-y-2"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-1.5">
        <span className="font-bold text-slate-100">{item.monthLabel}</span>
        <span className="text-[11px] text-slate-400">
          {item.isCurrentMonth
            ? 'ماه جاری'
            : item.isCustomized
            ? 'تنظیم اختصاصی'
            : 'حقوق پیش‌فرض'}
        </span>
      </div>

      <div className="space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">حقوق پایه:</span>
          <span className="font-medium text-slate-200">
            {formatToman(item.baseSalaryIrt)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">اضافه‌کاری / پاداش:</span>
          <span
            className={
              item.overtimeBonusIrt > 0
                ? 'font-semibold text-emerald-400'
                : 'text-slate-500'
            }
          >
            {item.overtimeBonusIrt > 0
              ? `+${formatToman(item.overtimeBonusIrt)}`
              : '—'}
          </span>
        </div>
        {item.recurringIncomeIrt > 0 && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-400">درآمدهای تکرارشونده:</span>
            <span className="font-semibold text-teal-300">
              +{formatToman(item.recurringIncomeIrt)}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-400">کسری:</span>
          <span
            className={
              item.deductionIrt > 0
                ? 'font-semibold text-rose-400'
                : 'text-slate-500'
            }
          >
            {item.deductionIrt > 0
              ? `−${formatToman(item.deductionIrt)}`
              : '—'}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between gap-4 border-t border-slate-800 pt-1.5 tabular-nums">
        <span className="font-semibold text-slate-200">خالص دریافتی:</span>
        <span className="font-extrabold text-teal-300">
          {formatToman(item.netIncomeIrt)}
        </span>
      </div>

      {item.notes && (
        <p className="text-[11px] text-slate-400 leading-5 border-t border-slate-800/70 pt-1.5 break-words">
          {item.notes}
        </p>
      )}
    </div>
  );
}

function formatCompactTomanAxis(value: number): string {
  if (value >= 1_000_000_000) {
    return `${formatNumberFa(Number((value / 1_000_000_000).toFixed(1)), 1)} م.د`;
  }
  if (value >= 1_000_000) {
    return `${formatNumberFa(Number((value / 1_000_000).toFixed(1)), 1)} م`;
  }
  if (value >= 1_000) {
    return `${formatNumberFa(Math.round(value / 1_000))} ه‍`;
  }
  return formatNumberFa(value);
}

function parseCurrentMonthParts(monthKey: string): { jy: number; jm: number } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthKey);
  if (match) {
    return { jy: Number(match[1]), jm: Number(match[2]) };
  }
  return { jy: 1405, jm: 1 };
}

function buildMonthKey(jy: number, jm: number): string {
  return `${jy}-${String(jm).padStart(2, '0')}`;
}

export default function MonthlyIncomeHistorySection({
  overview,
  loading,
  onOverviewUpdate,
}: MonthlyIncomeHistorySectionProps) {
  const router = useRouter();
  const isClient = useIsClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [isCustomMonthMode, setIsCustomMonthMode] = useState(false);
  const [selectedJy, setSelectedJy] = useState(1405);
  const [selectedJm, setSelectedJm] = useState(1);
  const [baseSalaryStr, setBaseSalaryStr] = useState('');
  const [overtimeStr, setOvertimeStr] = useState('');
  const [deductionStr, setDeductionStr] = useState('');
  const [monthNotes, setMonthNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [revertingKey, setRevertingKey] = useState<string | null>(null);
  const [confirmRevertKey, setConfirmRevertKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const ledger = useMemo(
    () => overview?.monthly_ledger ?? [],
    [overview?.monthly_ledger]
  );

  const defaultBaseSalary = overview?.config.amount_irt ?? 0;

  const yearOptions = useMemo(() => {
    const current = parseCurrentMonthParts(
      overview?.current_month_key ?? '1405-01'
    ).jy;
    const minYear = Math.min(current - 4, 1400);
    const maxYear = Math.max(current + 1, 1406);
    const years: number[] = [];
    for (let y = maxYear; y >= minYear; y -= 1) {
      years.push(y);
    }
    return years;
  }, [overview?.current_month_key]);

  const chartData = useMemo<ChartMonthDatum[]>(() => {
    const chronological = [...ledger].reverse().slice(-14);
    return chronological.map((entry) => {
      const totalExtra =
        entry.overtime_bonus_irt + (entry.recurring_income_irt ?? 0);
      const hasNetGain = totalExtra > entry.deduction_irt;
      const hasNetLoss = entry.deduction_irt > totalExtra;
      const barColor = hasNetGain
        ? '#10b981'
        : hasNetLoss
        ? '#f59e0b'
        : '#14b8a6';

      return {
        monthKey: entry.month_key,
        monthLabel: entry.month_label,
        shortLabel: `${JALALI_MONTH_NAMES[entry.jm - 1] ?? ''} ${toPersianDigits(String(entry.jy).slice(-2))}`,
        baseSalaryIrt: entry.base_salary_irt,
        overtimeBonusIrt: entry.overtime_bonus_irt,
        recurringIncomeIrt: entry.recurring_income_irt ?? 0,
        deductionIrt: entry.deduction_irt,
        netIncomeIrt: entry.net_income_irt,
        notes: entry.notes,
        isCurrentMonth: entry.is_current_month,
        isCustomized: entry.is_customized,
        barColor,
      };
    });
  }, [ledger]);

  const openEditModal = (entry: MonthlySalaryLedgerEntry) => {
    setIsCustomMonthMode(false);
    setSelectedJy(entry.jy);
    setSelectedJm(entry.jm);
    setBaseSalaryStr(
      entry.base_salary_irt > 0 ? String(entry.base_salary_irt) : '0'
    );
    setOvertimeStr(
      entry.overtime_bonus_irt > 0 ? String(entry.overtime_bonus_irt) : ''
    );
    setDeductionStr(
      entry.deduction_irt > 0 ? String(entry.deduction_irt) : ''
    );
    setMonthNotes(entry.notes ?? '');
    setActionError(null);
    setModalOpen(true);
  };

  const hydrateModalForMonth = (jy: number, jm: number) => {
    const key = buildMonthKey(jy, jm);
    const existing = ledger.find((item) => item.month_key === key);
    if (existing) {
      setBaseSalaryStr(
        existing.base_salary_irt > 0 ? String(existing.base_salary_irt) : '0'
      );
      setOvertimeStr(
        existing.overtime_bonus_irt > 0
          ? String(existing.overtime_bonus_irt)
          : ''
      );
      setDeductionStr(
        existing.deduction_irt > 0 ? String(existing.deduction_irt) : ''
      );
      setMonthNotes(existing.notes ?? '');
    } else {
      setBaseSalaryStr(defaultBaseSalary > 0 ? String(defaultBaseSalary) : '');
      setOvertimeStr('');
      setDeductionStr('');
      setMonthNotes('');
    }
  };

  const openCustomMonthModal = () => {
    const current = parseCurrentMonthParts(
      overview?.current_month_key ?? '1405-01'
    );
    setIsCustomMonthMode(true);
    setSelectedJy(current.jy);
    setSelectedJm(current.jm);
    hydrateModalForMonth(current.jy, current.jm);
    setActionError(null);
    setModalOpen(true);
  };

  const handleCustomYearChange = (jy: number) => {
    setSelectedJy(jy);
    hydrateModalForMonth(jy, selectedJm);
  };

  const handleCustomMonthChange = (jm: number) => {
    setSelectedJm(jm);
    hydrateModalForMonth(selectedJy, jm);
  };

  const parsedBase = Math.max(0, Math.round(Number(baseSalaryStr || '0') || 0));
  const parsedOvertime = Math.max(
    0,
    Math.round(Number(overtimeStr || '0') || 0)
  );
  const parsedDeduction = Math.max(
    0,
    Math.round(Number(deductionStr || '0') || 0)
  );
  const previewNet = Math.max(0, parsedBase + parsedOvertime - parsedDeduction);
  const deductionExceeds = parsedDeduction > parsedBase + parsedOvertime;
  const activeMonthKey = buildMonthKey(selectedJy, selectedJm);
  const activeMonthLabel = `${JALALI_MONTH_NAMES[selectedJm - 1] ?? ''} ${toPersianDigits(selectedJy)}`;

  const handleSaveMonth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    setSaving(true);
    setActionError(null);
    setActionNotice(null);

    try {
      const res = await fetch('/api/salary/monthly', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month_key: activeMonthKey,
          base_salary_irt: parsedBase,
          overtime_bonus_irt: parsedOvertime,
          deduction_irt: parsedDeduction,
          notes: monthNotes.trim() || null,
        }),
      });

      if (redirectIfUnauthorized(res, router)) {
        return;
      }

      const json = (await res.json()) as MonthlySalaryOverview & {
        error?: string;
      };
      if (!res.ok) {
        setActionError(json.error || 'خطا در ثبت اطلاعات حقوق این ماه.');
        return;
      }

      onOverviewUpdate(json);
      setModalOpen(false);
      setActionNotice(
        `درآمد ${activeMonthLabel} (${formatToman(previewNet)}) با موفقیت ذخیره شد.`
      );
    } catch {
      setActionError('خطا در ارتباط با سرور هنگام ذخیره اطلاعات ماهانه.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevertMonth = async (entry: MonthlySalaryLedgerEntry) => {
    if (confirmRevertKey !== entry.month_key) {
      setConfirmRevertKey(entry.month_key);
      return;
    }
    if (revertingKey) return;

    setRevertingKey(entry.month_key);
    setActionError(null);
    setActionNotice(null);

    try {
      const res = await fetch(
        `/api/salary/monthly?month_key=${encodeURIComponent(entry.month_key)}`,
        { method: 'DELETE' }
      );
      if (redirectIfUnauthorized(res, router)) {
        return;
      }
      const json = (await res.json()) as MonthlySalaryOverview & {
        error?: string;
      };
      if (!res.ok) {
        setActionError(json.error || 'خطا در بازگردانی حقوق این ماه.');
        return;
      }
      onOverviewUpdate(json);
      setConfirmRevertKey(null);
      setActionNotice(
        `حقوق ${entry.month_label} به مقدار پیش‌فرض حقوق ثابت بازگردانده شد.`
      );
    } catch {
      setActionError('خطا در ارتباط با سرور هنگام بازگردانی حقوق ماهانه.');
    } finally {
      setRevertingKey(null);
    }
  };

  const hasChartData = chartData.some((d) => d.netIncomeIrt > 0);

  const handleExportLedgerCsv = () => {
    if (ledger.length === 0) return;
    const headers = [
      'ماه شمسی',
      'کد ماه',
      'وضعیت تنظیم',
      'حقوق پایه (تومان)',
      'اضافه‌کاری / پاداش (تومان)',
      'درآمدهای تکرارشونده (تومان)',
      'کسری (تومان)',
      'درآمد خالص ماه (تومان)',
      'توضیحات',
    ];
    const rows = ledger.map((entry) => [
      entry.month_label,
      entry.month_key,
      entry.is_customized ? 'ویرایش‌شده اختصاصی' : 'پیش‌فرض حقوق ثابت',
      entry.base_salary_irt,
      entry.overtime_bonus_irt,
      entry.recurring_income_irt ?? 0,
      entry.deduction_irt,
      entry.net_income_irt,
      entry.notes ?? '',
    ]);
    downloadCsv(`hesabyar-salary-ledger-${getTehranIsoDate()}`, headers, rows);
  };

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-slate-900/90 shadow-lg shadow-slate-950/40 overflow-hidden">
      {/* Header */}
      <div className="px-4 sm:px-5 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
            <Coins className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-100">
              دفتر درآمد ماهانه، اضافه‌کاری و کسورات
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed sm:leading-normal">
              مبلغ هر ماه به‌صورت پیش‌فرض برابر حقوق ثابت است؛ در صورت اضافه‌کاری، پاداش یا کسری می‌توانید همان ماه را ویرایش کنید
            </p>
          </div>
        </div>

        <div className="w-full sm:w-auto flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 sm:shrink-0">
          {ledger.length > 0 && (
            <button
              type="button"
              onClick={handleExportLedgerCsv}
              className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:border-teal-500/50 hover:text-teal-300 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>خروجی اکسل (CSV)</span>
            </button>
          )}
          <button
            type="button"
            onClick={openCustomMonthModal}
            className="w-full sm:w-auto min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-500 transition-colors cursor-pointer"
          >
            <CalendarPlus className="w-4 h-4 shrink-0" />
            <span>ثبت / ویرایش ماه دلخواه</span>
          </button>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {actionError && !modalOpen && (
          <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-3.5 text-xs text-rose-200">
            {actionError}
          </div>
        )}

        {actionNotice && (
          <div className="rounded-xl border border-emerald-800/70 bg-emerald-950/40 p-3.5 text-xs text-emerald-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{actionNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="text-slate-400 hover:text-slate-200 cursor-pointer"
              aria-label="بستن پیام"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span>مجموع دریافتی واقعی</span>
              <TrendingUp className="w-3.5 h-3.5 text-teal-400" />
            </div>
            {loading ? (
              <div className="h-6 w-32 bg-slate-800 rounded animate-pulse mt-2" />
            ) : (
              <>
                <div className="text-base font-bold text-slate-50 tabular-nums mt-1.5">
                  {formatToman(overview?.total_accrued_salary_irt ?? 0)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                  در {formatNumberFa(overview?.elapsed_months ?? 0)} ماه ثبت‌شده
                </div>
              </>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span>میانگین درآمد ماهانه</span>
              <Coins className="w-3.5 h-3.5 text-slate-400" />
            </div>
            {loading ? (
              <div className="h-6 w-32 bg-slate-800 rounded animate-pulse mt-2" />
            ) : (
              <>
                <div className="text-base font-bold text-slate-100 tabular-nums mt-1.5">
                  {formatToman(overview?.average_monthly_income_irt ?? 0)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                  پایه پیش‌فرض: {formatToman(defaultBaseSalary)}
                </div>
              </>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span>جمع اضافه‌کاری و پاداش</span>
              <PlusCircle className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            {loading ? (
              <div className="h-6 w-32 bg-slate-800 rounded animate-pulse mt-2" />
            ) : (
              <>
                <div className="text-base font-bold text-emerald-400 tabular-nums mt-1.5">
                  + {formatToman(overview?.total_overtime_irt ?? 0)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  مجموع اضافه‌دریافتی‌های ثبت‌شده
                </div>
              </>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
              <span>جمع کسورات</span>
              <MinusCircle className="w-3.5 h-3.5 text-rose-400" />
            </div>
            {loading ? (
              <div className="h-6 w-32 bg-slate-800 rounded animate-pulse mt-2" />
            ) : (
              <>
                <div className="text-base font-bold text-rose-400 tabular-nums mt-1.5">
                  − {formatToman(overview?.total_deductions_irt ?? 0)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1">
                  مجموع کسری‌های ثبت‌شده در ماه‌ها
                </div>
              </>
            )}
          </div>
        </div>

        {/* Monthly BarChart */}
        {!loading && hasChartData && (
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-200">
                روند درآمد واقعی هر ماه (خالص دریافتی)
              </span>
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-teal-500" />
                  <span>مطابق حقوق ثابت</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                  <span>دارای اضافه‌کاری خالص</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
                  <span>دارای کسری خالص</span>
                </span>
              </div>
            </div>

            <div className="w-full h-[220px]" dir="ltr">
              {isClient ? (
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart
                    data={chartData}
                    margin={{ top: 10, right: 12, left: 6, bottom: 4 }}
                  >
                    <CartesianGrid
                      stroke="#1e293b"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="shortLabel"
                      tick={{ fill: '#94a3b8', fontSize: 11 }}
                      axisLine={{ stroke: '#334155' }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={formatCompactTomanAxis}
                      tick={{ fill: '#94a3b8', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={52}
                    />
                    {defaultBaseSalary > 0 && (
                      <ReferenceLine
                        y={defaultBaseSalary}
                        stroke="#64748b"
                        strokeDasharray="4 4"
                      />
                    )}
                    <Tooltip
                      cursor={{ fill: 'rgba(15, 23, 42, 0.55)' }}
                      content={<MonthlyIncomeTooltip />}
                      allowEscapeViewBox={{ x: true, y: true }}
                      wrapperStyle={{ zIndex: 60, pointerEvents: 'none' }}
                    />
                    <Bar dataKey="netIncomeIrt" radius={[6, 6, 0, 0]} maxBarSize={44}>
                      {chartData.map((entry) => (
                        <Cell key={entry.monthKey} fill={entry.barColor} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="w-full h-full rounded-xl bg-slate-800/50 animate-pulse" />
              )}
            </div>
          </div>
        )}

        {/* Ledger Table / Cards */}
        {loading ? (
          <div className="space-y-3">
            <div className="h-12 bg-slate-800 rounded-lg animate-pulse" />
            <div className="h-12 bg-slate-800 rounded-lg animate-pulse" />
          </div>
        ) : ledger.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/40 p-6 text-center text-sm text-slate-400">
            هنوز سابقه ماهانه‌ای برای نمایش وجود ندارد. حقوق ثابت را تنظیم کنید یا از دکمه بالا یک ماه ثبت نمایید.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-right text-sm border-collapse">
                <thead className="bg-slate-950/90 border-b border-slate-800 text-xs font-semibold text-slate-300">
                  <tr>
                    <th className="py-3.5 px-4 whitespace-nowrap">ماه شمسی</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">حقوق پایه</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">اضافه‌کاری / پاداش</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">کسری</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">درآمد خالص ماه</th>
                    <th className="py-3.5 px-4 whitespace-nowrap text-left">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {ledger.map((entry) => {
                    const isConfirming = confirmRevertKey === entry.month_key;
                    const isReverting = revertingKey === entry.month_key;

                    return (
                      <tr
                        key={entry.month_key}
                        className="bg-slate-900/40 even:bg-slate-950/35 hover:bg-teal-950/20 transition-colors"
                      >
                        <td className="py-3.5 px-4 align-middle">
                          <div className="font-semibold text-slate-100">
                            {entry.month_label}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                            {entry.is_current_month && (
                              <span className="text-teal-300 font-medium">
                                ماه جاری
                              </span>
                            )}
                            <span>
                              {entry.is_customized
                                ? 'ویرایش‌شده اختصاصی'
                                : 'پیش‌فرض حقوق ثابت'}
                            </span>
                            {entry.notes && (
                              <span className="text-slate-500 truncate max-w-[220px]">
                                · {entry.notes}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums text-slate-200">
                          {formatToman(entry.base_salary_irt)}
                        </td>

                        <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums">
                          {entry.overtime_bonus_irt > 0 ? (
                            <span className="font-semibold text-emerald-400">
                              +{formatToman(entry.overtime_bonus_irt)}
                            </span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums">
                          {entry.deduction_irt > 0 ? (
                            <span className="font-semibold text-rose-400">
                              −{formatToman(entry.deduction_irt)}
                            </span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums">
                          <span className="font-bold text-slate-50">
                            {formatToman(entry.net_income_irt)}
                          </span>
                          {(entry.recurring_income_irt ?? 0) > 0 && (
                            <div className="text-[11px] text-teal-300 mt-0.5">
                              شامل +{formatToman(entry.recurring_income_irt, false)}{' '}
                              تکرارشونده
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(entry)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-teal-500/60 hover:text-teal-300 transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>اضافه‌کاری / کسری</span>
                            </button>

                            {entry.is_customized && (
                              <button
                                type="button"
                                onClick={() => void handleRevertMonth(entry)}
                                disabled={isReverting}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                                  isConfirming
                                    ? 'border-amber-600 bg-amber-600 text-white hover:bg-amber-500'
                                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-600/60 hover:text-amber-300'
                                }`}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>
                                  {isReverting
                                    ? 'در حال بازگشت...'
                                    : isConfirming
                                    ? 'تایید بازگشت به پیش‌فرض'
                                    : 'بازگشت به پیش‌فرض'}
                                </span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {ledger.map((entry) => {
                const isConfirming = confirmRevertKey === entry.month_key;
                const isReverting = revertingKey === entry.month_key;

                return (
                  <div
                    key={entry.month_key}
                    className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm text-slate-100">
                          {entry.month_label}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {entry.is_current_month ? 'ماه جاری · ' : ''}
                          {entry.is_customized
                            ? 'تنظیم اختصاصی'
                            : 'پیش‌فرض حقوق ثابت'}
                        </div>
                      </div>
                      <div className="text-left tabular-nums">
                        <span className="text-[11px] text-slate-400 block">
                          خالص دریافتی
                        </span>
                        <span className="font-bold text-sm text-teal-300">
                          {formatToman(entry.net_income_irt)}
                        </span>
                        {(entry.recurring_income_irt ?? 0) > 0 && (
                          <span className="block text-[10px] text-emerald-300 mt-0.5">
                            +{formatToman(entry.recurring_income_irt, false)} تکرارشونده
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800/80 tabular-nums">
                      <div>
                        <span className="text-[11px] text-slate-400 block">
                          پایه
                        </span>
                        <span className="font-medium text-slate-200">
                          {formatToman(entry.base_salary_irt, false)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block">
                          اضافه‌کاری
                        </span>
                        <span
                          className={
                            entry.overtime_bonus_irt > 0
                              ? 'font-semibold text-emerald-400'
                              : 'text-slate-500'
                          }
                        >
                          {entry.overtime_bonus_irt > 0
                            ? `+${formatToman(entry.overtime_bonus_irt, false)}`
                            : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block">
                          کسری
                        </span>
                        <span
                          className={
                            entry.deduction_irt > 0
                              ? 'font-semibold text-rose-400'
                              : 'text-slate-500'
                          }
                        >
                          {entry.deduction_irt > 0
                            ? `−${formatToman(entry.deduction_irt, false)}`
                            : '—'}
                        </span>
                      </div>
                    </div>

                    {entry.notes && (
                      <p className="text-[11px] text-slate-400 leading-5 border-t border-slate-800/60 pt-2">
                        {entry.notes}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(entry)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-100 hover:border-teal-500/60 hover:text-teal-300 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>اضافه‌کاری / کسری</span>
                      </button>

                      {entry.is_customized && (
                        <button
                          type="button"
                          onClick={() => void handleRevertMonth(entry)}
                          disabled={isReverting}
                          className={`inline-flex items-center justify-center gap-1 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                            isConfirming
                              ? 'border-amber-600 bg-amber-600 text-white'
                              : 'border-slate-700 bg-slate-900 text-slate-300'
                          }`}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>
                            {isReverting
                              ? 'در حال بازگشت...'
                              : isConfirming
                              ? 'تایید'
                              : 'پیش‌فرض'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Month Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ثبت یا ویرایش حقوق و اضافه‌کاری ماهانه"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-100">
                  {isCustomMonthMode
                    ? 'ثبت یا ویرایش درآمد ماهانه'
                    : `تنظیم حقوق و کسورات ${activeMonthLabel}`}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  مقدار پیش‌فرض حقوق پایه برابر حقوق ثابت ماهانه ({formatToman(defaultBaseSalary)}) است
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                aria-label="بستن پنجره"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMonth} className="p-5 space-y-4">
              {actionError && (
                <div className="rounded-lg border border-rose-800/70 bg-rose-950/50 p-3 text-xs text-rose-200">
                  {actionError}
                </div>
              )}

              {isCustomMonthMode && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="custom-salary-month"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      ماه شمسی
                    </label>
                    <select
                      id="custom-salary-month"
                      value={selectedJm}
                      onChange={(e) =>
                        handleCustomMonthChange(Number(e.target.value))
                      }
                      className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                    >
                      {JALALI_MONTH_NAMES.map((name, idx) => (
                        <option key={name} value={idx + 1}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="custom-salary-year"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      سال شمسی
                    </label>
                    <select
                      id="custom-salary-year"
                      value={selectedJy}
                      onChange={(e) =>
                        handleCustomYearChange(Number(e.target.value))
                      }
                      className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                    >
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>
                          {toPersianDigits(y)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="month-base-salary"
                    className="text-xs font-medium text-slate-300"
                  >
                    حقوق پایه این ماه (تومان)
                  </label>
                  {defaultBaseSalary > 0 && parsedBase !== defaultBaseSalary && (
                    <button
                      type="button"
                      onClick={() =>
                        setBaseSalaryStr(String(defaultBaseSalary))
                      }
                      className="text-[11px] text-teal-400 hover:text-teal-300 cursor-pointer"
                    >
                      اعمال حقوق ثابت پیش‌فرض
                    </button>
                  )}
                </div>
                <FormattedNumberInput
                  id="month-base-salary"
                  value={baseSalaryStr}
                  onChange={setBaseSalaryStr}
                  allowDecimal={false}
                  showTomanWords={true}
                  placeholder="مثلاً: 45,000,000"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="month-overtime"
                    className="block text-xs font-medium text-emerald-300 mb-1.5"
                  >
                    اضافه‌کاری / پاداش (تومان)
                  </label>
                  <FormattedNumberInput
                    id="month-overtime"
                    value={overtimeStr}
                    onChange={setOvertimeStr}
                    allowDecimal={false}
                    showTomanWords={true}
                    placeholder="۰"
                  />
                </div>

                <div>
                  <label
                    htmlFor="month-deduction"
                    className="block text-xs font-medium text-rose-300 mb-1.5"
                  >
                    کسری / جریمه / مرخصی (تومان)
                  </label>
                  <FormattedNumberInput
                    id="month-deduction"
                    value={deductionStr}
                    onChange={setDeductionStr}
                    allowDecimal={false}
                    showTomanWords={true}
                    placeholder="۰"
                  />
                </div>
              </div>

              {/* Net Income Preview */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-300">
                    خالص دریافتی {activeMonthLabel}:
                  </span>
                  <span className="text-base font-extrabold text-teal-300 tabular-nums">
                    {formatToman(previewNet)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  محاسبه: {formatToman(parsedBase, false)} پایه +{' '}
                  {formatToman(parsedOvertime, false)} اضافه‌کاری −{' '}
                  {formatToman(parsedDeduction, false)} کسری
                </div>
                {deductionExceeds && (
                  <p className="text-[11px] text-amber-400">
                    توجه: مبلغ کسری از جمع حقوق پایه و اضافه‌کاری بیشتر است، بنابراین خالص دریافتی صفر در نظر گرفته می‌شود.
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="month-notes"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  توضیحات این ماه (اختیاری)
                </label>
                <input
                  id="month-notes"
                  type="text"
                  value={monthNotes}
                  onChange={(e) => setMonthNotes(e.target.value)}
                  maxLength={400}
                  placeholder="مثلاً: ۲۰ ساعت اضافه‌کاری پروژه یا ۲ روز مرخصی بدون حقوق"
                  className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-500 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'در حال ذخیره...' : 'ذخیره درآمد این ماه'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
