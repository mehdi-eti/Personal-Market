'use client';

import React, { useSyncExternalStore } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  PolarAngleAxis,
  RadialBar,
  RadialBarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, AlertTriangle, CheckCircle2, PieChart } from 'lucide-react';
import { formatNumberFa, formatPercentFa, formatToman } from '@/lib/jalali';

interface SalaryObligationsChartProps {
  activeSalaryIrt: number;
  monthlyInstallmentsIrt: number;
  monthlySurplusIrt: number;
  installmentRatioPercent: number | null;
  activeInstallmentsCount: number;
  isConfigured: boolean;
  isActive: boolean;
  loading: boolean;
}

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

interface BarDatum {
  name: string;
  amount: number;
  percentOfSalary: number;
  color: string;
}

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  payload?: BarDatum & { label?: string };
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}

function CustomComparisonTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div
      dir="rtl"
      className="min-w-[175px] rounded-xl border border-slate-600/90 bg-slate-900 px-3.5 py-2.5 text-xs shadow-2xl shadow-black/80 space-y-1"
    >
      <div className="font-semibold text-slate-100">{item.name}</div>
      <div className="font-bold text-teal-300 tabular-nums">
        {formatToman(item.amount)}
      </div>
      <div className="text-[11px] text-slate-400 tabular-nums">
        نسبت به حقوق: {formatPercentFa(item.percentOfSalary).replace('+', '')}
      </div>
    </div>
  );
}

function CustomRadialTooltip({
  active,
  payload,
  monthlyInstallmentsIrt,
  activeSalaryIrt,
}: CustomTooltipProps & {
  monthlyInstallmentsIrt?: number;
  activeSalaryIrt?: number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const val = payload[0]?.value;
  if (typeof val !== 'number') return null;

  return (
    <div
      dir="rtl"
      className="min-w-[180px] rounded-xl border border-slate-600/90 bg-slate-900 px-3.5 py-2.5 text-xs shadow-2xl shadow-black/80 space-y-1.5"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-slate-300 font-medium">سهم اقساط از حقوق</span>
        <span className="font-extrabold text-slate-50 tabular-nums">
          {formatPercentFa(val).replace('+', '')}
        </span>
      </div>
      {typeof monthlyInstallmentsIrt === 'number' &&
        typeof activeSalaryIrt === 'number' && (
          <div className="pt-1 border-t border-slate-800 space-y-0.5 tabular-nums text-[11px]">
            <div className="text-teal-300 font-semibold">
              اقساط ماهانه: {formatToman(monthlyInstallmentsIrt)}
            </div>
            <div className="text-slate-400">
              از کل حقوق: {formatToman(activeSalaryIrt)}
            </div>
          </div>
        )}
    </div>
  );
}

function formatCompactTomanAxis(value: number): string {
  if (value >= 1_000_000) {
    return `${formatNumberFa(Number((value / 1_000_000).toFixed(1)), 1)}M`;
  }
  if (value >= 1_000) {
    return `${formatNumberFa(Math.round(value / 1_000))}K`;
  }
  return formatNumberFa(value);
}

export default function SalaryObligationsChart({
  activeSalaryIrt,
  monthlyInstallmentsIrt,
  monthlySurplusIrt,
  installmentRatioPercent,
  activeInstallmentsCount,
  isConfigured,
  isActive,
  loading,
}: SalaryObligationsChartProps) {
  const isClient = useIsClient();

  const ratio =
    installmentRatioPercent !== null
      ? installmentRatioPercent
      : activeSalaryIrt > 0
      ? Number(((monthlyInstallmentsIrt / activeSalaryIrt) * 100).toFixed(1))
      : 0;

  const cappedRatio = Math.min(100, Math.max(0, ratio));
  const isOverBudget = ratio > 100;
  const isHighLoad = ratio > 70 && ratio <= 100;

  const progressColor = isOverBudget
    ? '#f43f5e'
    : isHighLoad
    ? '#f59e0b'
    : '#14b8a6';

  const freeRatio = Math.max(0, Number((100 - ratio).toFixed(1)));

  const statusMeta = isOverBudget
    ? {
        label: 'اقساط بیشتر از حقوق ماهانه',
        colorClass: 'text-rose-400',
        Icon: AlertTriangle,
      }
    : isHighLoad
    ? {
        label: 'فشار اقساط بالا (بیش از ۷۰٪ حقوق)',
        colorClass: 'text-amber-400',
        Icon: Activity,
      }
    : {
        label: 'تراز ماهانه سالم و متعادل',
        colorClass: 'text-emerald-400',
        Icon: CheckCircle2,
      };

  const StatusIcon = statusMeta.Icon;

  const radialData = [
    {
      name: 'نسبت اقساط به حقوق',
      value: cappedRatio,
      fill: progressColor,
    },
  ];

  const comparisonData: BarDatum[] = [
    {
      name: 'حقوق ماهانه',
      amount: activeSalaryIrt,
      percentOfSalary: 100,
      color: '#14b8a6',
    },
    {
      name: 'اقساط ماهانه',
      amount: monthlyInstallmentsIrt,
      percentOfSalary: ratio,
      color: progressColor,
    },
    {
      name: monthlySurplusIrt >= 0 ? 'مانده آزاد' : 'کسری ماهانه',
      amount: Math.abs(monthlySurplusIrt),
      percentOfSalary:
        activeSalaryIrt > 0
          ? Number(((Math.abs(monthlySurplusIrt) / activeSalaryIrt) * 100).toFixed(1))
          : 0,
      color: monthlySurplusIrt >= 0 ? '#10b981' : '#f43f5e',
    },
  ];

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-slate-900/90 p-5 shadow-lg shadow-slate-950/40 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
            <PieChart className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-100">
              نمودار نسبت درآمد ماهانه به تعهدات اقساط
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              نمایش سهم مصرف‌شده حقوق توسط {formatNumberFa(activeInstallmentsCount)} قسط فعال و مانده قابل پس‌انداز
            </p>
          </div>
        </div>

        {activeSalaryIrt > 0 && !loading && (
          <div
            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusMeta.colorClass}`}
          >
            <StatusIcon className="w-4 h-4 shrink-0" />
            <span>{statusMeta.label}</span>
          </div>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center py-2">
          <div className="lg:col-span-5 h-56 rounded-xl bg-slate-800/70 animate-pulse" />
          <div className="lg:col-span-7 h-56 rounded-xl bg-slate-800/70 animate-pulse" />
        </div>
      ) : activeSalaryIrt <= 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-6 text-center space-y-2">
          <p className="text-sm font-medium text-slate-300">
            {isConfigured && !isActive
              ? 'حقوق ماهانه شما در حال حاضر غیرفعال است.'
              : 'برای نمایش نمودار پیشرفت نسبت درآمد به اقساط، ابتدا مبلغ حقوق ثابت ماهانه را ثبت کنید.'}
          </p>
          <p className="text-xs text-slate-400 tabular-nums">
            مجموع اقساط ماهانه فعلی شما:{' '}
            <span className="font-semibold text-amber-300">
              {formatToman(monthlyInstallmentsIrt)}
            </span>
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Radial Progress Chart */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="relative w-full h-[220px]" dir="ltr">
              {/* Center Readout (z-0 behind chart tooltip layer) */}
              <div className="pointer-events-none absolute inset-0 z-0 flex flex-col items-center justify-center pt-4 text-center">
                <span className="text-[11px] text-slate-400">
                  سهم اقساط از حقوق
                </span>
                <span
                  className="text-2xl sm:text-3xl font-extrabold tabular-nums mt-0.5"
                  style={{ color: progressColor }}
                >
                  {formatPercentFa(ratio).replace('+', '')}
                </span>
                <span className="text-[11px] text-slate-400 tabular-nums mt-1">
                  {isOverBudget
                    ? `کسری: ${formatToman(Math.abs(monthlySurplusIrt))}`
                    : `مانده آزاد: ${formatPercentFa(freeRatio).replace('+', '')}`}
                </span>
              </div>

              {/* Recharts Layer (z-20 above center readout) */}
              <div className="relative z-20 w-full h-full">
                {isClient ? (
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <RadialBarChart
                      cx="50%"
                      cy="55%"
                      innerRadius="70%"
                      outerRadius="95%"
                      barSize={16}
                      data={radialData}
                      startAngle={215}
                      endAngle={-35}
                    >
                      <PolarAngleAxis
                        type="number"
                        domain={[0, 100]}
                        angleAxisId={0}
                        tick={false}
                      />
                      <RadialBar
                        background={{ fill: '#334155' }}
                        dataKey="value"
                        cornerRadius={10}
                      />
                      <Tooltip
                        content={
                          <CustomRadialTooltip
                            monthlyInstallmentsIrt={monthlyInstallmentsIrt}
                            activeSalaryIrt={activeSalaryIrt}
                          />
                        }
                        allowEscapeViewBox={{ x: true, y: true }}
                        wrapperStyle={{ zIndex: 60, pointerEvents: 'none' }}
                      />
                    </RadialBarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="w-full h-full rounded-xl bg-slate-800/50 animate-pulse" />
                )}
              </div>
            </div>
          </div>

          {/* Horizontal Bar Comparison + Exact Totals */}
          <div className="lg:col-span-7 space-y-4">
            <div className="w-full h-[170px]" dir="ltr">
              {isClient ? (
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart
                    data={comparisonData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid
                      stroke="#1e293b"
                      strokeDasharray="3 3"
                      horizontal={false}
                    />
                    <XAxis
                      type="number"
                      tickFormatter={formatCompactTomanAxis}
                      tick={{ fill: '#94a3b8', fontSize: 11 }}
                      axisLine={{ stroke: '#334155' }}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={92}
                      tick={{ fill: '#cbd5e1', fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(15, 23, 42, 0.55)' }}
                      content={<CustomComparisonTooltip />}
                      wrapperStyle={{ zIndex: 60, pointerEvents: 'none' }}
                    />
                    <Bar dataKey="amount" radius={[0, 6, 6, 0]} barSize={22}>
                      {comparisonData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="w-full h-full rounded-xl bg-slate-800/50 animate-pulse" />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 border-t border-slate-800/80 text-xs">
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
                <div className="flex items-center gap-1.5 text-slate-400">
                  <span className="w-2 h-2 rounded-full bg-teal-500 shrink-0" />
                  <span>حقوق ماهانه</span>
                </div>
                <div className="font-bold text-slate-100 tabular-nums mt-1">
                  {formatToman(activeSalaryIrt)}
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
                <div className="flex items-center gap-1.5 text-slate-400">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: progressColor }}
                  />
                  <span>اقساط ماهانه</span>
                </div>
                <div className="font-bold text-slate-100 tabular-nums mt-1">
                  {formatToman(monthlyInstallmentsIrt)}
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
                <div className="flex items-center gap-1.5 text-slate-400">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      monthlySurplusIrt >= 0 ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  />
                  <span>{monthlySurplusIrt >= 0 ? 'مانده آزاد' : 'کسری ماهانه'}</span>
                </div>
                <div
                  className={`font-bold tabular-nums mt-1 ${
                    monthlySurplusIrt >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {formatToman(Math.abs(monthlySurplusIrt))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
