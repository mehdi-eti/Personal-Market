'use client';

import React, { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { ChevronLeft, PieChart as PieChartIcon, Plus } from 'lucide-react';
import { formatNumberFa, formatToman, toPersianDigits } from '@/lib/jalali';
import type { MarketType, PortfolioCompositionItem } from '@/types/finance';

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

const MARKET_LABELS: Record<MarketType, string> = {
  iran: 'بازار ایران',
  global: 'بازار جهانی',
  crypto: 'رمزارز',
};

function formatCompactToman(value: number): string | null {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) {
    return `${formatNumberFa(Number((value / 1_000_000_000).toFixed(2)), 2)} میلیارد`;
  }
  if (abs >= 1_000_000) {
    return `${formatNumberFa(Number((value / 1_000_000).toFixed(1)), 1)} میلیون`;
  }
  return null;
}

interface CompositionTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: PortfolioCompositionItem }>;
}

function CompositionTooltip({ active, payload }: CompositionTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  const compact = formatCompactToman(item.value_irt);

  return (
    <div
      dir="rtl"
      className="min-w-[195px] rounded-xl border border-slate-600/90 bg-slate-900 px-3.5 py-2.5 text-xs shadow-2xl shadow-black/80 space-y-1.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 font-semibold text-slate-100">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: item.color }}
          />
          <span>{item.category_name}</span>
        </div>
        <span className="font-extrabold text-slate-50 tabular-nums">
          {formatNumberFa(item.percent, 1)}٪
        </span>
      </div>
      <div className="pt-1 border-t border-slate-800 space-y-0.5 tabular-nums">
        <div className="font-bold text-teal-300">{formatToman(item.value_irt)}</div>
        {compact && (
          <div className="text-[11px] text-slate-400">معادل {compact} تومان</div>
        )}
        <div className="text-[11px] text-slate-400">
          {MARKET_LABELS[item.market]} · {toPersianDigits(item.assets_count)} دارایی
        </div>
      </div>
    </div>
  );
}

interface PortfolioCompositionChartProps {
  composition: PortfolioCompositionItem[];
  totalAssetsValueIrt: number;
  loading: boolean;
}

export default function PortfolioCompositionChart({
  composition,
  totalAssetsValueIrt,
  loading,
}: PortfolioCompositionChartProps) {
  const isClient = useIsClient();
  const compactTotal = formatCompactToman(totalAssetsValueIrt);
  const totalAssetsCount = composition.reduce((sum, item) => sum + item.assets_count, 0);

  return (
    <section
      aria-label="نمودار ترکیب دارایی‌ها"
      className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
            <PieChartIcon className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-100">
              ترکیب سبد دارایی‌ها
            </h2>
            <p className="text-xs text-slate-400">
              توزیع ارزش فعلی پرتفوی بر اساس نوع دارایی (طلا، ارز، رمزارز، نقد و...)
            </p>
          </div>
        </div>

        <Link
          href="/assets"
          className="inline-flex items-center gap-1 text-xs font-medium text-teal-400 hover:text-teal-300 whitespace-nowrap"
        >
          <span>مدیریت دارایی‌ها</span>
          <ChevronLeft className="w-3.5 h-3.5" />
        </Link>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-5 flex justify-center">
            <div className="w-[210px] h-[210px] rounded-full border-[18px] border-slate-800 animate-pulse" />
          </div>
          <div className="lg:col-span-7 space-y-2.5">
            <div className="h-14 rounded-lg bg-slate-800 animate-pulse" />
            <div className="h-14 rounded-lg bg-slate-800 animate-pulse" />
            <div className="h-14 rounded-lg bg-slate-800 animate-pulse" />
          </div>
        </div>
      ) : composition.length === 0 || totalAssetsValueIrt <= 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/40 p-6 text-center space-y-3">
          <p className="text-xs sm:text-sm text-slate-300">
            هنوز دارایی ارزش‌گذاری‌شده‌ای در سبد شما وجود ندارد. پس از ثبت دارایی و دریافت نرخ، ترکیب پرتفوی نمایش داده می‌شود.
          </p>
          <Link
            href="/assets"
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-500 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>ثبت دارایی جدید</span>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Donut Panel */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center gap-3 lg:border-l lg:border-slate-800/80 lg:pl-6">
            <div
              className="relative w-[224px] h-[224px] flex items-center justify-center"
              dir="ltr"
            >
              {/* Center Readout (z-0, strictly behind Recharts tooltip zIndex 60) */}
              <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center">
                <div className="w-[134px] h-[134px] rounded-full bg-slate-950/90 border border-slate-800/90 shadow-inner flex flex-col items-center justify-center text-center px-3">
                  <span className="text-[10px] font-medium text-slate-400">
                    ارزش کل سبد
                  </span>
                  <span className="text-base sm:text-lg font-extrabold text-teal-300 tabular-nums leading-tight mt-1">
                    {compactTotal ?? formatToman(totalAssetsValueIrt, false)}
                  </span>
                  <span className="text-[10px] text-slate-400 tabular-nums mt-1">
                    {compactTotal ? 'تومان · ' : ''}
                    {toPersianDigits(composition.length)} دسته
                  </span>
                </div>
              </div>

              {/* Recharts Layer */}
              <div className="relative z-20 w-full h-full">
                {isClient ? (
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <PieChart>
                      <Pie
                        data={composition}
                        dataKey="value_irt"
                        nameKey="category_name"
                        cx="50%"
                        cy="50%"
                        innerRadius={72}
                        outerRadius={96}
                        startAngle={90}
                        endAngle={-270}
                        paddingAngle={composition.length > 1 ? 1.5 : 0}
                        cornerRadius={4}
                        stroke="#090f1d"
                        strokeWidth={1.5}
                        isAnimationActive={false}
                      >
                        {composition.map((entry) => (
                          <Cell key={entry.category_id} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        content={<CompositionTooltip />}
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

            <div className="text-xs text-slate-400 tabular-nums text-center">
              مجموع{' '}
              <span className="font-semibold text-slate-200">
                {toPersianDigits(totalAssetsCount)}
              </span>{' '}
              دارایی فعال به ارزش{' '}
              <span className="font-semibold text-slate-100">
                {formatToman(totalAssetsValueIrt)}
              </span>
            </div>
          </div>

          {/* Breakdown Rows */}
          <div className="lg:col-span-7 space-y-2.5 min-w-0">
            {composition.map((item) => {
              const barWidth = Math.min(100, Math.max(0, item.percent));
              const compactVal = formatCompactToman(item.value_irt);
              return (
                <div
                  key={item.category_id}
                  className="rounded-xl border border-slate-800/90 bg-slate-950/60 px-3.5 py-2.5 space-y-2 hover:border-slate-700/90 transition-colors"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="text-xs sm:text-sm font-semibold text-slate-100 truncate">
                        {item.category_name}
                      </span>
                      <span className="text-[11px] text-slate-400 hidden sm:inline shrink-0">
                        · {MARKET_LABELS[item.market]}
                      </span>
                    </div>

                    <span className="text-sm font-extrabold text-slate-50 tabular-nums shrink-0">
                      {formatNumberFa(item.percent, 1)}٪
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${barWidth}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <span className="font-semibold text-teal-300">
                      {formatToman(item.value_irt)}
                      {compactVal && (
                        <span className="text-[11px] font-normal text-slate-400 mr-1.5">
                          ({compactVal} تومان)
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {toPersianDigits(item.assets_count)} قلم دارایی
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
