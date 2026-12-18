'use client';

import React, { useId, useMemo, useState, useSyncExternalStore } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import {
  formatNumberFa,
  formatPercentFa,
  formatToman,
  formatUsd,
} from '@/lib/jalali';

export interface TrendPoint {
  label: string;
  value: number;
  subLabel?: string;
  usdValue?: number | null;
}

interface TrendChartProps {
  points: TrendPoint[];
  emptyMessage?: string;
  accentColor?: string;
  height?: number;
  tradingMode?: boolean;
  currency?: 'IRT' | 'USD';
  showMovingAverage?: boolean;
}

interface EnrichedChartPoint extends TrendPoint {
  index: number;
  axisLabel: string;
  diffFromStart: number;
  diffFromStartPct: number;
  diffFromPrev: number;
  sma: number | null;
}

interface CustomTooltipPayloadItem {
  payload?: EnrichedChartPoint;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}

interface RechartsMouseState {
  activeTooltipIndex?: number | string | null;
}

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

function formatYAxisTick(
  value: number,
  range: number,
  maxVal: number,
  currency: 'IRT' | 'USD'
): string {
  if (!Number.isFinite(value)) return '';
  const abs = Math.abs(value);
  const tightRange = maxVal > 0 && range / maxVal < 0.03;

  if (currency === 'USD') {
    if (abs >= 1_000_000) {
      return `$${(value / 1_000_000).toFixed(tightRange ? 2 : 1)}M`;
    }
    if (abs >= 1_000) {
      return `$${(value / 1_000).toFixed(tightRange && abs < 100_000 ? 1 : 0)}K`;
    }
    return formatUsd(value);
  }

  if (abs >= 1_000_000_000) {
    const billions = value / 1_000_000_000;
    const decimals = tightRange ? 3 : abs < 10_000_000_000 ? 2 : 1;
    return `${formatNumberFa(Number(billions.toFixed(decimals)), decimals)} میلیارد`;
  }
  if (abs >= 1_000_000) {
    const millions = value / 1_000_000;
    const decimals = tightRange ? 2 : abs < 20_000_000 ? 2 : 1;
    return `${formatNumberFa(Number(millions.toFixed(decimals)), decimals)} م`;
  }
  if (abs >= 1_000) {
    const thousands = value / 1_000;
    const decimals = tightRange && abs < 100_000 ? 1 : 0;
    return `${formatNumberFa(Number(thousands.toFixed(decimals)), decimals)} هـ`;
  }
  return formatNumberFa(Math.round(value));
}

function TradingChartTooltip({
  active,
  payload,
  currency = 'IRT',
}: CustomTooltipProps & { currency?: 'IRT' | 'USD' }) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const isUp = point.diffFromStart >= 0;

  return (
    <div
      dir="rtl"
      className="rounded-xl border border-slate-700/90 bg-slate-950/95 px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-sm space-y-1.5 min-w-[180px]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-1.5 text-[11px] text-slate-400 tabular-nums">
        <span className="font-medium text-slate-200">{point.label}</span>
        {point.subLabel && <span>ساعت {point.subLabel}</span>}
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <span className="text-slate-400">قیمت:</span>
        <span
          className="font-bold text-sm text-slate-50 tabular-nums"
          dir={currency === 'USD' ? 'ltr' : 'rtl'}
        >
          {currency === 'USD' ? formatUsd(point.value) : formatToman(point.value)}
        </span>
      </div>

      {currency === 'IRT' &&
        point.usdValue !== null &&
        point.usdValue !== undefined && (
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-slate-400">نرخ دلاری:</span>
            <span className="font-mono text-slate-300 tabular-nums" dir="ltr">
              {formatUsd(point.usdValue)}
            </span>
          </div>
        )}

      {point.sma !== null && (
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-amber-300/90">میانگین متحرک:</span>
          <span
            className="font-semibold text-amber-300 tabular-nums"
            dir={currency === 'USD' ? 'ltr' : 'rtl'}
          >
            {currency === 'USD' ? formatUsd(point.sma) : formatToman(point.sma)}
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-800/80 tabular-nums">
        <span className="text-[11px] text-slate-400">تغییر در بازه:</span>
        <span
          className={`font-semibold inline-flex items-center gap-0.5 ${
            isUp ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {isUp ? (
            <ArrowUpRight className="w-3 h-3 shrink-0" />
          ) : (
            <ArrowDownLeft className="w-3 h-3 shrink-0" />
          )}
          <span>{formatPercentFa(point.diffFromStartPct)}</span>
        </span>
      </div>
    </div>
  );
}

export default function TrendChart({
  points,
  emptyMessage = 'داده کافی برای رسم نمودار وجود ندارد.',
  accentColor,
  height = 230,
  tradingMode = true,
  currency = 'IRT',
  showMovingAverage = false,
}: TrendChartProps) {
  const isClient = useIsClient();
  const rawId = useId();
  const gradientId = `trendGrad_${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const stats = useMemo(() => {
    if (points.length === 0) return null;

    const firstVal = points[0].value;
    const lastVal = points[points.length - 1].value;
    const vals = points.map((p) => p.value);
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const rawRange = maxVal - minVal;
    const padding = rawRange > 0 ? rawRange * 0.14 : Math.max(maxVal * 0.02, 1);

    const uniqueDates = new Set(points.map((p) => p.label));
    const singleDaySeries = uniqueDates.size === 1 && points.every((p) => Boolean(p.subLabel));
    const smaWindow = Math.min(7, Math.max(3, Math.floor(points.length / 3)));

    const enriched: EnrichedChartPoint[] = points.map((p, index) => {
      const prevVal = index > 0 ? points[index - 1].value : p.value;
      const diffFromStart = p.value - firstVal;
      const diffFromStartPct =
        firstVal > 0 ? Number(((diffFromStart / firstVal) * 100).toFixed(2)) : 0;

      let sma: number | null = null;
      if (showMovingAverage && points.length >= 3) {
        const startIdx = Math.max(0, index - smaWindow + 1);
        const slice = points.slice(startIdx, index + 1);
        const avg = slice.reduce((acc, item) => acc + item.value, 0) / slice.length;
        sma = currency === 'USD' ? Number(avg.toFixed(2)) : Math.round(avg);
      }

      return {
        ...p,
        index,
        axisLabel: singleDaySeries && p.subLabel ? p.subLabel : p.label,
        diffFromStart,
        diffFromStartPct,
        diffFromPrev: p.value - prevVal,
        sma,
      };
    });

    const periodDiff = lastVal - firstVal;
    const periodDiffPct =
      firstVal > 0 ? Number(((periodDiff / firstVal) * 100).toFixed(2)) : 0;

    const lineColor = accentColor
      ? accentColor
      : tradingMode
      ? periodDiff >= 0
        ? '#10b981'
        : '#f43f5e'
      : '#2dd4bf';

    return {
      firstVal,
      lastVal,
      minVal,
      maxVal,
      rawRange,
      domainMin: Math.max(0, minVal - padding),
      domainMax: maxVal + padding,
      periodDiff,
      periodDiffPct,
      lineColor,
      enriched,
    };
  }, [points, accentColor, tradingMode, showMovingAverage, currency]);

  if (!stats || points.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 rounded-xl border border-dashed border-slate-700 bg-slate-950/50 text-xs text-slate-400 px-4 text-center">
        {emptyMessage}
      </div>
    );
  }

  const activePoint =
    hoveredIdx !== null && stats.enriched[hoveredIdx]
      ? stats.enriched[hoveredIdx]
      : stats.enriched[stats.enriched.length - 1];

  const isPositive = activePoint.diffFromStart >= 0;

  const handleMouseMove = (state: RechartsMouseState) => {
    const rawIndex = state.activeTooltipIndex;
    if (rawIndex === undefined || rawIndex === null) return;
    const parsed = typeof rawIndex === 'number' ? rawIndex : Number(rawIndex);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed < stats.enriched.length) {
      setHoveredIdx(parsed);
    }
  };

  return (
    <div className="w-full select-none space-y-2.5">
      {/* Live Trading Readout Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/90 bg-slate-950/75 px-3 py-2 text-xs">
        <div className="flex items-center gap-2 text-slate-300 tabular-nums">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: stats.lineColor }}
          />
          <span className="font-medium text-slate-200">{activePoint.label}</span>
          {activePoint.subLabel && (
            <span className="text-slate-400">· {activePoint.subLabel}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 tabular-nums">
          <span
            className="font-bold text-slate-50 text-sm whitespace-nowrap"
            dir={currency === 'USD' ? 'ltr' : 'rtl'}
          >
            {currency === 'USD' ? (
              formatUsd(activePoint.value)
            ) : (
              <>
                {formatToman(activePoint.value, false)}
                <span className="text-[11px] font-normal text-slate-400 mr-1">
                  تومان
                </span>
              </>
            )}
          </span>
          {points.length > 1 && (
            <span
              className={`inline-flex items-center gap-0.5 font-semibold text-[11px] whitespace-nowrap ${
                isPositive ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {isPositive ? (
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {currency === 'USD'
                  ? formatUsd(activePoint.diffFromStart)
                  : formatToman(activePoint.diffFromStart, false)}
              </span>
              <span>({formatPercentFa(activePoint.diffFromStartPct)})</span>
            </span>
          )}
        </div>
      </div>

      {/* Trading Terminal Area Chart Canvas */}
      <div
        className="w-full rounded-xl border border-slate-800/90 bg-slate-950/80 pt-3 pb-1 px-1.5"
        style={{ height }}
        dir="ltr"
      >
        {isClient ? (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <ComposedChart
              data={stats.enriched}
              margin={{ top: 8, right: 4, left: 6, bottom: 2 }}
              onMouseMove={handleMouseMove}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={stats.lineColor} stopOpacity={0.32} />
                  <stop offset="85%" stopColor={stats.lineColor} stopOpacity={0.04} />
                  <stop offset="100%" stopColor={stats.lineColor} stopOpacity={0} />
                </linearGradient>
              </defs>

              <CartesianGrid
                stroke="#1e293b"
                strokeDasharray="3 3"
                strokeOpacity={0.75}
                vertical={true}
                horizontal={true}
              />

              <XAxis
                dataKey="axisLabel"
                tick={{ fill: '#94a3b8', fontSize: 10 }}
                axisLine={{ stroke: '#334155' }}
                tickLine={false}
                minTickGap={34}
                tickMargin={6}
              />

              <YAxis
                orientation="right"
                domain={[stats.domainMin, stats.domainMax]}
                width={80}
                tick={{ fill: '#94a3b8', fontSize: 10 }}
                axisLine={{ stroke: '#334155' }}
                tickLine={false}
                tickCount={5}
                tickFormatter={(val: number) =>
                  formatYAxisTick(val, stats.rawRange, stats.maxVal, currency)
                }
              />

              {points.length > 1 && (
                <ReferenceLine
                  y={stats.firstVal}
                  stroke="#64748b"
                  strokeDasharray="4 4"
                  strokeOpacity={0.65}
                />
              )}

              <ReferenceLine
                y={stats.lastVal}
                stroke={stats.lineColor}
                strokeDasharray="2 3"
                strokeOpacity={0.55}
              />

              <Tooltip
                cursor={{
                  stroke: '#94a3b8',
                  strokeWidth: 1,
                  strokeDasharray: '4 4',
                }}
                content={<TradingChartTooltip currency={currency} />}
                wrapperStyle={{ zIndex: 50, pointerEvents: 'none' }}
              />

              <Area
                type="monotone"
                dataKey="value"
                stroke={stats.lineColor}
                strokeWidth={2.2}
                fill={`url(#${gradientId})`}
                dot={
                  points.length <= 2
                    ? {
                        r: 4,
                        fill: '#020617',
                        stroke: stats.lineColor,
                        strokeWidth: 2,
                      }
                    : false
                }
                activeDot={{
                  r: 5,
                  fill: '#020617',
                  stroke: stats.lineColor,
                  strokeWidth: 2.5,
                }}
                isAnimationActive={false}
              />

              {showMovingAverage && points.length >= 3 && (
                <Line
                  type="monotone"
                  dataKey="sma"
                  stroke="#f59e0b"
                  strokeWidth={1.6}
                  strokeDasharray="4 3"
                  dot={false}
                  isAnimationActive={false}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <div className="w-full h-full rounded-lg bg-slate-900/60 animate-pulse" />
        )}
      </div>

      {/* Period OHLC-style Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-px rounded-xl border border-slate-800/90 bg-slate-800/75 overflow-hidden tabular-nums">
        <div className="flex items-center justify-between gap-2 bg-slate-950/90 px-3.5 py-2.5">
          <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
            شروع بازه
          </span>
          <span
            className="text-xs font-semibold text-slate-100 whitespace-nowrap"
            dir={currency === 'USD' ? 'ltr' : 'rtl'}
          >
            {currency === 'USD' ? (
              formatUsd(stats.firstVal)
            ) : (
              <>
                {formatToman(stats.firstVal, false)}
                <span className="text-[10px] font-normal text-slate-500 mr-1">
                  تومان
                </span>
              </>
            )}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 bg-slate-950/90 px-3.5 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            <span>سقف بازه</span>
          </span>
          <span
            className="text-xs font-semibold text-emerald-300 whitespace-nowrap"
            dir={currency === 'USD' ? 'ltr' : 'rtl'}
          >
            {currency === 'USD' ? (
              formatUsd(stats.maxVal)
            ) : (
              <>
                {formatToman(stats.maxVal, false)}
                <span className="text-[10px] font-normal text-emerald-500/70 mr-1">
                  تومان
                </span>
              </>
            )}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 bg-slate-950/90 px-3.5 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
            <span>کف بازه</span>
          </span>
          <span
            className="text-xs font-semibold text-rose-300 whitespace-nowrap"
            dir={currency === 'USD' ? 'ltr' : 'rtl'}
          >
            {currency === 'USD' ? (
              formatUsd(stats.minVal)
            ) : (
              <>
                {formatToman(stats.minVal, false)}
                <span className="text-[10px] font-normal text-rose-500/70 mr-1">
                  تومان
                </span>
              </>
            )}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 bg-slate-950/90 px-3.5 py-2.5">
          <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
            بازده کل بازه
          </span>
          <span
            className={`inline-flex items-center gap-1 text-xs font-bold whitespace-nowrap ${
              stats.periodDiff >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {stats.periodDiff >= 0 ? (
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{formatPercentFa(stats.periodDiffPct)}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
