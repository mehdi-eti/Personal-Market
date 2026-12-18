'use client';

import React, { useSyncExternalStore } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { formatNumberFa, formatToman } from '@/lib/jalali';
import type { FinancialGoalProgress } from '@/types/finance';

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

interface GoalSliceDatum {
  name: string;
  value: number;
  amountIrt: number;
  percent: number;
  color: string;
}

interface PieTooltipPayloadItem {
  payload?: GoalSliceDatum;
}

interface CustomPieTooltipProps {
  active?: boolean;
  payload?: PieTooltipPayloadItem[];
}

function GoalSliceTooltip({ active, payload }: CustomPieTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const isTrack = item.color === '#334155' || item.color === '#1e293b';
  const dotColor = isTrack ? '#64748b' : item.color;
  const compact = formatCompactTomanLabel(item.amountIrt);

  return (
    <div
      dir="rtl"
      className="min-w-[180px] rounded-xl border border-slate-600/90 bg-slate-900 px-3.5 py-2.5 text-xs shadow-2xl shadow-black/80 space-y-1.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 font-semibold text-slate-100">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: dotColor }}
          />
          <span>{item.name}</span>
        </div>
        <span className="font-extrabold text-slate-50 tabular-nums">
          {formatNumberFa(item.percent, 1)}٪
        </span>
      </div>
      <div className="pt-1 border-t border-slate-800 space-y-0.5 tabular-nums">
        <div className="font-bold text-teal-300">
          {formatToman(item.amountIrt)}
        </div>
        {compact && (
          <div className="text-[11px] text-slate-400">معادل {compact}</div>
        )}
      </div>
    </div>
  );
}

function PortfolioDonutTooltip({ active, payload }: CustomPieTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const isUnallocated = item.color === '#334155' || item.color === '#1e293b';
  const dotColor = isUnallocated ? '#64748b' : item.color;
  const compact = formatCompactTomanLabel(item.amountIrt);

  return (
    <div
      dir="rtl"
      className="min-w-[185px] rounded-xl border border-slate-600/90 bg-slate-900 px-3.5 py-2.5 text-xs shadow-2xl shadow-black/80 space-y-1.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 font-semibold text-slate-100">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: dotColor }}
          />
          <span>{item.name}</span>
        </div>
        <span className="font-extrabold text-slate-50 tabular-nums">
          {formatNumberFa(item.percent, 1)}٪
        </span>
      </div>
      <div className="pt-1 border-t border-slate-800 space-y-0.5 tabular-nums">
        <div className="font-bold text-teal-300">
          {formatToman(item.amountIrt)}
        </div>
        {compact && (
          <div className="text-[11px] text-slate-400">معادل {compact}</div>
        )}
      </div>
    </div>
  );
}

interface GoalProgressDonutProps {
  goal: FinancialGoalProgress;
}

export function GoalProgressDonut({ goal }: GoalProgressDonutProps) {
  const isClient = useIsClient();

  const effectiveColor = goal.is_completed ? '#10b981' : goal.color;
  const displayPercent = goal.has_target
    ? goal.progress_percent
    : goal.allocation_percent;

  const slices: GoalSliceDatum[] = goal.has_target
    ? (() => {
        const achieved = Math.max(0, goal.allocated_amount_irt);
        const remaining = Math.max(0, goal.target_amount_irt - achieved);
        const safeAchieved = achieved === 0 && remaining === 0 ? 0 : achieved;
        const safeRemaining = achieved === 0 && remaining === 0 ? 1 : remaining;
        return [
          {
            name: 'محقق‌شده از دارایی',
            value: safeAchieved,
            amountIrt: achieved,
            percent: goal.raw_progress_percent,
            color: effectiveColor,
          },
          {
            name: 'باقی‌مانده تا هدف',
            value: safeRemaining,
            amountIrt: remaining,
            percent: Math.max(0, Number((100 - goal.progress_percent).toFixed(1))),
            color: '#334155',
          },
        ];
      })()
    : [
        {
          name: 'تخصیص‌یافته به این هدف',
          value: Math.max(0, goal.allocation_percent),
          amountIrt: goal.allocated_amount_irt,
          percent: goal.allocation_percent,
          color: effectiveColor,
        },
        {
          name: 'مابقی دارایی پایه',
          value: Math.max(0, Number((100 - goal.allocation_percent).toFixed(2))),
          amountIrt: Math.max(0, goal.base_value_irt - goal.allocated_amount_irt),
          percent: Math.max(0, Number((100 - goal.allocation_percent).toFixed(1))),
          color: '#334155',
        },
      ];

  const hasNonZeroSlice = slices.some((s) => s.value > 0);
  const chartData = hasNonZeroSlice
    ? slices
    : [
        {
          name: 'بدون موجودی',
          value: 1,
          amountIrt: 0,
          percent: 0,
          color: '#334155',
        },
      ];

  return (
    <div
      className="relative w-[166px] h-[166px] shrink-0 mx-auto flex items-center justify-center"
      dir="ltr"
    >
      {/* Center Dial (z-0 so Recharts tooltip ALWAYS paints cleanly on top) */}
      <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center">
        <div className="w-[100px] h-[100px] rounded-full bg-slate-950/90 border border-slate-800/90 shadow-inner flex flex-col items-center justify-center text-center px-2">
          <span
            className="text-xl font-black tabular-nums leading-none"
            style={{ color: effectiveColor }}
          >
            {formatNumberFa(displayPercent, 1)}٪
          </span>
          <span className="text-[10px] font-medium text-slate-400 mt-1.5 leading-tight">
            {goal.has_target
              ? goal.is_completed
                ? 'هدف تکمیل شد'
                : 'پیشرفت هدف'
              : 'سهم تخصیص'}
          </span>
        </div>
      </div>

      {/* Recharts Layer (z-20 above center dial) */}
      <div className="relative z-20 w-full h-full">
        {isClient ? (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <PieChart>
              <Pie
                data={chartData}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius={54}
                outerRadius={73}
                startAngle={90}
                endAngle={-270}
                stroke="#090f1d"
                strokeWidth={1.5}
                cornerRadius={4}
                paddingAngle={displayPercent > 0 && displayPercent < 100 ? 1.5 : 0}
                isAnimationActive={false}
              >
                {chartData.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip
                content={<GoalSliceTooltip />}
                allowEscapeViewBox={{ x: true, y: true }}
                wrapperStyle={{ zIndex: 60, pointerEvents: 'none' }}
              />
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <div className="w-full h-full rounded-full border-[14px] border-slate-800 animate-pulse" />
        )}
      </div>
    </div>
  );
}

function formatCompactTomanLabel(value: number): string | null {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) {
    return `${formatNumberFa(Number((value / 1_000_000_000).toFixed(2)), 2)} میلیارد تومان`;
  }
  if (abs >= 1_000_000) {
    return `${formatNumberFa(Number((value / 1_000_000).toFixed(1)), 1)} میلیون تومان`;
  }
  return null;
}

interface PortfolioAllocationPieChartProps {
  goals: FinancialGoalProgress[];
  totalPortfolioValueIrt: number;
  totalPortfolioAllocatedPercent: number;
  unallocatedPortfolioPercent: number;
}

export function PortfolioAllocationPieChart({
  goals,
  totalPortfolioValueIrt,
  totalPortfolioAllocatedPercent,
  unallocatedPortfolioPercent,
}: PortfolioAllocationPieChartProps) {
  const isClient = useIsClient();
  const portfolioGoals = goals
    .filter((g) => g.scope === 'portfolio')
    .slice()
    .sort((a, b) => b.allocation_percent - a.allocation_percent);

  const assetGoals = goals.filter((g) => g.scope === 'asset');

  const allocatedTotalIrt = portfolioGoals.reduce(
    (sum, g) => sum + g.allocated_amount_irt,
    0
  );

  const slices: Array<GoalSliceDatum & { isUnallocated?: boolean }> =
    portfolioGoals.map((goal) => ({
      name: goal.title,
      value: goal.allocation_percent,
      amountIrt: goal.allocated_amount_irt,
      percent: goal.allocation_percent,
      color: goal.color,
    }));

  if (unallocatedPortfolioPercent > 0 || slices.length === 0) {
    const unallocatedAmount = Math.max(
      0,
      totalPortfolioValueIrt - allocatedTotalIrt
    );
    slices.push({
      name: 'سهم تخصیص‌نیافته (آزاد)',
      value: slices.length === 0 ? 100 : unallocatedPortfolioPercent,
      amountIrt: unallocatedAmount,
      percent: unallocatedPortfolioPercent,
      color: '#334155',
      isUnallocated: true,
    });
  }

  const unallocatedAmountIrt = Math.max(
    0,
    totalPortfolioValueIrt - allocatedTotalIrt
  );
  const compactAllocatedCenter =
    allocatedTotalIrt > 0 ? formatCompactTomanLabel(allocatedTotalIrt) : null;
  const compactUnallocatedLabel =
    unallocatedAmountIrt > 0
      ? formatCompactTomanLabel(unallocatedAmountIrt)
      : null;

  return (
    <div className="rounded-xl border border-slate-800/90 bg-slate-950/65 p-3 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-center">
      {/* Donut Ring Panel */}
      <div className="lg:col-span-5 flex flex-col items-center justify-center gap-4 lg:border-l lg:border-slate-800/80 lg:pl-6">
        <div className="relative w-[228px] h-[228px] flex items-center justify-center" dir="ltr">
          {/* Center Dial (z-0, sits strictly behind chart tooltip layer) */}
          <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center">
            <div className="w-[136px] h-[136px] rounded-full bg-slate-900/90 border border-slate-800/90 shadow-inner flex flex-col items-center justify-center text-center px-3">
              <span className="text-[10px] font-medium text-slate-400">
                نرخ تخصیص
              </span>
              <span
                className={`text-2xl sm:text-[26px] font-black tabular-nums tracking-tight leading-tight mt-0.5 ${
                  totalPortfolioAllocatedPercent > 0
                    ? 'text-teal-400'
                    : 'text-slate-200'
                }`}
              >
                {formatNumberFa(totalPortfolioAllocatedPercent, 1)}٪
              </span>
              <span className="text-[10px] font-semibold text-slate-300 tabular-nums mt-1 leading-tight">
                {compactAllocatedCenter ??
                  (allocatedTotalIrt > 0
                    ? formatToman(allocatedTotalIrt)
                    : 'بدون تخصیص')}
              </span>
            </div>
          </div>

          {/* Recharts Layer (z-20 so tooltip ALWAYS paints above center dial) */}
          <div className="relative z-20 w-full h-full">
            {isClient ? (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <PieChart>
                  <Pie
                    data={slices}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={74}
                    outerRadius={98}
                    startAngle={90}
                    endAngle={-270}
                    paddingAngle={slices.length > 1 ? 1.5 : 0}
                    cornerRadius={4}
                    stroke="#090f1d"
                    strokeWidth={1.5}
                    isAnimationActive={false}
                  >
                    {slices.map((entry, idx) => (
                      <Cell key={`${entry.name}-${idx}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={<PortfolioDonutTooltip />}
                    allowEscapeViewBox={{ x: true, y: true }}
                    wrapperStyle={{ zIndex: 60, pointerEvents: 'none' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="w-full h-full rounded-full border-[18px] border-slate-800 animate-pulse" />
            )}
          </div>
        </div>

        {/* Executive Two-Card Balance Summary Below Chart */}
        <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2.5 sm:px-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-[11px] font-medium text-slate-400">
                <span className="w-2 h-2 rounded-full bg-teal-400 shrink-0" />
                <span>تخصیص‌یافته</span>
              </span>
              <span className="font-extrabold text-teal-300 tabular-nums">
                {formatNumberFa(totalPortfolioAllocatedPercent, 1)}٪
              </span>
            </div>
            <div className="font-bold text-slate-100 tabular-nums text-xs break-words sm:truncate">
              {compactAllocatedCenter ?? formatToman(allocatedTotalIrt)}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/90 px-3.5 py-2.5 sm:px-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs sm:text-[11px] font-medium text-slate-400">
                <span className="w-2 h-2 rounded-full bg-slate-500 shrink-0" />
                <span>سهم آزاد</span>
              </span>
              <span className="font-extrabold text-slate-200 tabular-nums">
                {formatNumberFa(unallocatedPortfolioPercent, 1)}٪
              </span>
            </div>
            <div className="font-bold text-slate-300 tabular-nums text-xs break-words sm:truncate">
              {compactUnallocatedLabel ?? formatToman(unallocatedAmountIrt)}
            </div>
          </div>
        </div>
      </div>

      {/* Allocation Breakdown Rows */}
      <div className="lg:col-span-7 space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
          <h3 className="text-xs sm:text-sm font-bold text-slate-100">
            ترکیب تخصیص کل پرتفوی دارایی‌ها
          </h3>
          <div className="text-xs text-slate-400 tabular-nums">
            ارزش مبنا:{' '}
            <span className="font-semibold text-slate-200">
              {formatCompactTomanLabel(totalPortfolioValueIrt) ??
                formatToman(totalPortfolioValueIrt)}
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          {slices.map((slice, idx) => {
            const compactAmount = formatCompactTomanLabel(slice.amountIrt);
            const barWidth = Math.min(100, Math.max(0, slice.percent));

            return (
              <div
                key={`${slice.name}-${idx}`}
                className="rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5 space-y-2 transition-colors hover:border-slate-700/90"
              >
                <div className="flex items-start sm:items-center justify-between gap-2 sm:gap-3">
                  <div className="flex items-start sm:items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 mt-1 sm:mt-0"
                      style={{
                        backgroundColor: slice.isUnallocated
                          ? '#64748b'
                          : slice.color,
                      }}
                    />
                    <span
                      className={`text-xs sm:text-sm font-semibold leading-snug break-words sm:truncate ${
                        slice.isUnallocated ? 'text-slate-300' : 'text-slate-100'
                      }`}
                    >
                      {slice.name}
                    </span>
                  </div>

                  <span
                    className={`text-sm sm:text-base font-extrabold tabular-nums shrink-0 ${
                      slice.isUnallocated ? 'text-slate-300' : 'text-slate-50'
                    }`}
                  >
                    {formatNumberFa(slice.percent, 1)}٪
                  </span>
                </div>

                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${barWidth}%`,
                      backgroundColor: slice.isUnallocated
                        ? '#475569'
                        : slice.color,
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                  <span
                    className={`font-semibold ${
                      slice.isUnallocated ? 'text-slate-300' : 'text-teal-300'
                    }`}
                  >
                    {formatToman(slice.amountIrt)}
                  </span>
                  {compactAmount && (
                    <span className="text-[11px] text-slate-400">
                      معادل {compactAmount}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {assetGoals.length > 0 && (
          <div className="rounded-lg border border-slate-800/80 bg-slate-900/50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
            <span>
              + {formatNumberFa(assetGoals.length)} هدف متصل به دارایی مشخص (خارج از درصد کل پرتفوی)
            </span>
            <span className="font-semibold text-teal-300 tabular-nums">
              {formatToman(
                assetGoals.reduce((sum, g) => sum + g.allocated_amount_irt, 0)
              )}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
