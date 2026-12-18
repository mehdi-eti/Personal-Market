'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarRange,
  Plus,
  TrendingUp,
  X,
} from 'lucide-react';
import { useAppShellPage } from '@/components/layout/AppShell';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import JalaliDatePicker from '@/components/ui/JalaliDatePicker';
import TrendChart from '@/components/ui/TrendChart';
import { redirectIfUnauthorized } from '@/lib/client-api';
import {
  formatJalaliDate,
  formatNumberFa,
  formatPercentFa,
  formatToman,
  formatUsd,
  getTehranIsoDate,
  getTehranTimeString,
  toPersianDigits,
} from '@/lib/jalali';
import type {
  LatestCategoryPrice,
  MarketType,
  PriceHistoryEntry,
  PriceSyncMeta,
} from '@/types/finance';

interface PricesPayload {
  history: PriceHistoryEntry[];
  latest_prices: LatestCategoryPrice[];
  series_by_category: Record<number, PriceHistoryEntry[]>;
  sync_meta: PriceSyncMeta;
}

type ChartRangeKey =
  | '24h'
  | '7d'
  | '30d'
  | '90d'
  | '180d'
  | '365d'
  | 'all'
  | 'custom';

type ChartResolution = 'all_ticks' | 'daily_close';
type ChartCurrencyMode = 'IRT' | 'USD';

interface PerChartRangeState {
  preset: ChartRangeKey;
  from: string;
  to: string;
}

const RANGE_OPTIONS: Array<{ key: ChartRangeKey; label: string }> = [
  { key: '24h', label: '۲۴س' },
  { key: '7d', label: '۷ر' },
  { key: '30d', label: '۱م' },
  { key: '90d', label: '۳م' },
  { key: '180d', label: '۶م' },
  { key: '365d', label: '۱س' },
  { key: 'all', label: 'همه' },
  { key: 'custom', label: 'بازه' },
];

const MARKET_BADGE_LABELS: Record<MarketType, string> = {
  iran: 'بازار ایران',
  global: 'بازار جهانی',
  crypto: 'رمزارز',
};

function formatCompactTomanScale(value: number): string | null {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) {
    return `≈ ${formatNumberFa(Number((value / 1_000_000_000).toFixed(2)), 2)} میلیارد تومان`;
  }
  if (abs >= 1_000_000) {
    return `≈ ${formatNumberFa(Number((value / 1_000_000).toFixed(2)), 2)} میلیون تومان`;
  }
  return null;
}

function getTehranHourNumber(isoTimestamp: string): number {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return 0;
  const str = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    hour12: false,
  }).format(d);
  return Number(str);
}

function CategoryPriceChartCard({
  category,
  rawSeries,
  nowMs,
  globalHourFrom,
  globalHourTo,
  onQuickManualAdd,
}: {
  category: LatestCategoryPrice;
  rawSeries: PriceHistoryEntry[];
  nowMs: number;
  globalHourFrom: number;
  globalHourTo: number;
  onQuickManualAdd: (categoryId: number) => void;
}) {
  const [rangeState, setRangeState] = useState<PerChartRangeState>({
    preset: '90d',
    from: '',
    to: '',
  });
  const [resolution, setResolution] = useState<ChartResolution>('all_ticks');
  const [currencyMode, setCurrencyMode] = useState<ChartCurrencyMode>('IRT');
  const [showSma, setShowSma] = useState<boolean>(false);

  const hasUsdSeries = useMemo(
    () =>
      rawSeries.some(
        (row) => row.price_usd !== null && row.price_usd !== undefined
      ),
    [rawSeries]
  );

  const effectiveCurrency: ChartCurrencyMode =
    currencyMode === 'USD' && hasUsdSeries ? 'USD' : 'IRT';

  const filteredSeries = useMemo(() => {
    const baseFiltered = rawSeries.filter((row) => {
      const hr = getTehranHourNumber(row.recorded_at);
      if (hr < globalHourFrom || hr > globalHourTo) return false;

      if (effectiveCurrency === 'USD' && row.price_usd === null) {
        return false;
      }

      if (rangeState.preset === 'all') return true;
      if (rangeState.preset === 'custom') {
        if (rangeState.from && row.recorded_date < rangeState.from) return false;
        if (rangeState.to && row.recorded_date > rangeState.to) return false;
        return true;
      }

      const rowMs = new Date(row.recorded_at).getTime();
      if (Number.isNaN(rowMs)) return true;

      const hoursWindow =
        rangeState.preset === '24h'
          ? 24
          : rangeState.preset === '7d'
          ? 24 * 7
          : rangeState.preset === '30d'
          ? 24 * 30
          : rangeState.preset === '90d'
          ? 24 * 90
          : rangeState.preset === '180d'
          ? 24 * 180
          : 24 * 365;

      return nowMs - rowMs <= hoursWindow * 3_600_000;
    });

    if (resolution === 'all_ticks') {
      return baseFiltered;
    }

    // Keep the closing (latest) tick per Jalali/ISO day for clean daily close view
    const byDate = new Map<string, PriceHistoryEntry>();
    for (const row of baseFiltered) {
      byDate.set(row.recorded_date, row);
    }
    return Array.from(byDate.values());
  }, [
    rawSeries,
    rangeState,
    nowMs,
    globalHourFrom,
    globalHourTo,
    resolution,
    effectiveCurrency,
  ]);

  const chartPoints = useMemo(
    () =>
      filteredSeries.map((row) => ({
        label: formatJalaliDate(row.recorded_date),
        subLabel:
          resolution === 'daily_close'
            ? undefined
            : getTehranTimeString(row.recorded_at),
        value:
          effectiveCurrency === 'USD' && row.price_usd !== null
            ? row.price_usd
            : row.price_irt,
        usdValue: row.price_usd,
      })),
    [filteredSeries, effectiveCurrency, resolution]
  );

  const firstVal = chartPoints[0]?.value ?? null;
  const lastVal = chartPoints[chartPoints.length - 1]?.value ?? null;
  const diffVal =
    firstVal !== null && lastVal !== null && chartPoints.length > 1
      ? lastVal - firstVal
      : null;
  const changePct =
    firstVal !== null &&
    lastVal !== null &&
    firstVal > 0 &&
    chartPoints.length > 1
      ? Number((((lastVal - firstVal) / firstVal) * 100).toFixed(2))
      : null;

  const fallbackPriceIrt = category.latest_price_irt;
  const fallbackPriceUsd = category.latest_price_usd;
  const heroPrice =
    lastVal !== null
      ? lastVal
      : effectiveCurrency === 'USD'
      ? fallbackPriceUsd
      : fallbackPriceIrt;
  const compactScaleHint =
    effectiveCurrency === 'IRT' && heroPrice !== null
      ? formatCompactTomanScale(heroPrice)
      : null;

  return (
    <div className="rounded-xl border border-slate-800/90 bg-slate-900/95 p-4 sm:p-5 flex flex-col gap-3.5 shadow-lg shadow-slate-950/30">
      <div className="space-y-3 border-b border-slate-800/80 pb-3.5">
        {/* Tier 1: Ticker Identity & Large-Number Readout */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-slate-50 truncate">
                {category.name}
              </h3>
              {category.symbol_code && (
                <span
                  dir="ltr"
                  className="text-[10px] font-mono font-semibold text-slate-400 bg-slate-950 border border-slate-800 rounded px-1.5 py-0.5 uppercase"
                >
                  {category.symbol_code}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 tabular-nums">
              <span>{MARKET_BADGE_LABELS[category.market]}</span>
              <span>·</span>
              <span>واحد: {category.unit}</span>
              <span>·</span>
              <span>{formatNumberFa(chartPoints.length)} نقطه</span>
            </div>
          </div>

          <div className="flex flex-col sm:items-end gap-1 shrink-0">
            <div className="flex items-center sm:justify-end gap-2 flex-wrap">
              <div
                className="text-base sm:text-lg font-extrabold text-slate-50 tabular-nums whitespace-nowrap"
                dir={effectiveCurrency === 'USD' ? 'ltr' : 'rtl'}
              >
                {heroPrice !== null ? (
                  effectiveCurrency === 'USD' ? (
                    formatUsd(heroPrice)
                  ) : (
                    <>
                      {formatToman(heroPrice, false)}
                      <span className="text-[11px] font-medium text-slate-400 mr-1">
                        تومان
                      </span>
                    </>
                  )
                ) : (
                  <span className="text-xs font-normal text-slate-400">
                    هنوز قیمتی ثبت نشده
                  </span>
                )}
              </div>

              {changePct !== null && diffVal !== null && (
                <span
                  className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                    changePct >= 0
                      ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
                      : 'border-rose-500/25 bg-rose-500/10 text-rose-400'
                  }`}
                >
                  {changePct >= 0 ? (
                    <ArrowUpRight className="w-3 h-3 shrink-0" />
                  ) : (
                    <ArrowDownLeft className="w-3 h-3 shrink-0" />
                  )}
                  <span>{formatPercentFa(changePct)}</span>
                </span>
              )}
            </div>

            {(compactScaleHint ||
              (effectiveCurrency === 'IRT' &&
                category.latest_price_usd !== null)) && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 tabular-nums">
                {compactScaleHint && (
                  <span className="text-slate-300 font-medium">
                    {compactScaleHint}
                  </span>
                )}
                {effectiveCurrency === 'IRT' &&
                  category.latest_price_usd !== null && (
                    <span className="font-mono text-slate-400" dir="ltr">
                      {formatUsd(category.latest_price_usd)}
                    </span>
                  )}
              </div>
            )}
          </div>
        </div>

        {/* Tier 2: Trading Filter Toolbar */}
        <div className="rounded-xl border border-slate-800/90 bg-slate-950/90 p-2 sm:p-1.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-2">
          <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1 sm:gap-0.5">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() =>
                  setRangeState((prev) => ({
                    ...prev,
                    preset: opt.key,
                  }))
                }
                className={`min-h-[34px] sm:min-h-0 inline-flex items-center justify-center px-2 py-1.5 sm:py-1 text-xs sm:text-[11px] font-medium rounded-lg sm:rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  rangeState.preset === opt.key
                    ? 'bg-teal-500/15 text-teal-200 sm:text-teal-300 border border-teal-500/35 sm:border-teal-500/30'
                    : 'bg-slate-900/70 sm:bg-transparent text-slate-300 sm:text-slate-400 hover:text-slate-100 sm:hover:text-slate-200 hover:bg-slate-900 border border-slate-800/70 sm:border-transparent'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 sm:gap-1.5 pt-2 sm:pt-0 border-t border-slate-800/80 sm:border-t-0 sm:border-r sm:border-slate-800/90 sm:pr-2">
            {/* Resolution Filter: Intraday vs Daily Close */}
            <div
              role="group"
              aria-label="نحوه نمایش نقاط نمودار"
              className="inline-flex items-center rounded-lg bg-slate-900/90 p-0.5 border border-slate-800/80"
            >
              <button
                type="button"
                onClick={() => setResolution('all_ticks')}
                className={`min-h-[32px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-xs sm:text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  resolution === 'all_ticks'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                لحظه‌ای
              </button>
              <button
                type="button"
                onClick={() => setResolution('daily_close')}
                className={`min-h-[32px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-xs sm:text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  resolution === 'daily_close'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                روزانه
              </button>
            </div>

            {/* Moving Average Indicator Toggle */}
            <button
              type="button"
              onClick={() => setShowSma((prev) => !prev)}
              title="نمایش خط میانگین متحرک (SMA)"
              className={`min-h-[34px] sm:min-h-0 inline-flex items-center gap-1 rounded-lg border px-2.5 sm:px-2 py-1 text-xs sm:text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                showSma
                  ? 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                  : 'border-slate-800 bg-slate-900/90 text-slate-300 sm:text-slate-400 hover:text-slate-200'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
              <span>میانگین</span>
            </button>

            {/* Currency Switch when USD data is available */}
            {hasUsdSeries && (
              <div
                role="group"
                aria-label="واحد ارزی نمودار"
                className="inline-flex items-center rounded-lg bg-slate-900/90 p-0.5 border border-slate-800/80"
              >
                <button
                  type="button"
                  onClick={() => setCurrencyMode('IRT')}
                  className={`min-h-[32px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-xs sm:text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    effectiveCurrency === 'IRT'
                      ? 'bg-slate-800 text-teal-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  تومان
                </button>
                <button
                  type="button"
                  onClick={() => setCurrencyMode('USD')}
                  className={`min-h-[32px] sm:min-h-0 px-2.5 sm:px-2 py-1 text-xs sm:text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    effectiveCurrency === 'USD'
                      ? 'bg-slate-800 text-teal-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  دلار
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => onQuickManualAdd(category.id)}
              title={`ثبت قیمت دستی برای ${category.name}`}
              className="min-h-[34px] sm:min-h-0 inline-flex items-center gap-1 rounded-lg border border-teal-500/30 bg-teal-500/10 px-2.5 sm:px-2 py-1 text-xs sm:text-[11px] font-medium text-teal-300 hover:bg-teal-500/20 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
              <span>ثبت</span>
            </button>
          </div>
        </div>
      </div>

      {rangeState.preset === 'custom' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 rounded-lg border border-slate-800 bg-slate-950/60">
          <JalaliDatePicker
            label="از تاریخ"
            value={rangeState.from}
            onChange={(iso) =>
              setRangeState((prev) => ({ ...prev, from: iso }))
            }
            placeholder="شروع بازه"
            allowClear
          />
          <JalaliDatePicker
            label="تا تاریخ"
            value={rangeState.to}
            onChange={(iso) =>
              setRangeState((prev) => ({ ...prev, to: iso }))
            }
            placeholder="پایان بازه"
            allowClear
          />
        </div>
      )}

      {chartPoints.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-44 rounded-lg border border-dashed border-slate-700 bg-slate-950/40 text-xs text-slate-400 px-4 text-center gap-2">
          <span>در این بازه زمانی قیمتی برای «{category.name}» ثبت نشده است.</span>
          <button
            type="button"
            onClick={() => onQuickManualAdd(category.id)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>ثبت دستی قیمت</span>
          </button>
        </div>
      ) : (
        <TrendChart
          points={chartPoints}
          height={240}
          currency={effectiveCurrency}
          showMovingAverage={showSma}
        />
      )}
    </div>
  );
}

export default function PriceHistoryView() {
  const router = useRouter();
  const [data, setData] = useState<PricesPayload | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [categoryId, setCategoryId] = useState<string>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [hourFrom, setHourFrom] = useState<string>('0');
  const [hourTo, setHourTo] = useState<string>('23');

  const [manualOpen, setManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    category_id: '',
    price_irt: '',
    price_usd: '',
    recorded_date: getTehranIsoDate(),
    recorded_time: '12:00',
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const buildQueryString = useCallback(() => {
    const params = new URLSearchParams();
    if (categoryId) params.set('categoryId', categoryId);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    if (hourFrom !== '') params.set('hourFrom', hourFrom);
    if (hourTo !== '') params.set('hourTo', hourTo);
    return params.toString();
  }, [categoryId, dateFrom, dateTo, hourFrom, hourTo]);

  const loadPrices = useCallback(async () => {
    try {
      const res = await fetch(`/api/prices?${buildQueryString()}`, {
        cache: 'no-store',
      });
      if (redirectIfUnauthorized(res, router)) return;
      if (!res.ok) throw new Error('Failed');
      const json = (await res.json()) as PricesPayload;
      setError(null);
      setNowMs(Date.now());
      setData(json);
    } catch {
      setError('خطا در بارگذاری تاریخچه قیمت‌ها');
    } finally {
      setLoading(false);
    }
  }, [buildQueryString, router]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/prices?${buildQueryString()}`, { cache: 'no-store' })
      .then(async (res) => {
        if (redirectIfUnauthorized(res, router)) return null;
        if (!res.ok) throw new Error('Failed');
        return (await res.json()) as PricesPayload;
      })
      .then((json) => {
        if (!cancelled && json) {
          setError(null);
          setNowMs(Date.now());
          setData(json);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('خطا در بارگذاری تاریخچه قیمت‌ها');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [buildQueryString, router]);

  const openManualModal = (overrideCatId?: number) => {
    const marketCats =
      data?.latest_prices.filter((c) => c.slug !== 'cash_irt') ?? [];
    const defaultId = overrideCatId
      ? String(overrideCatId)
      : categoryId || (marketCats[0] ? String(marketCats[0].id) : '');
    setFormError(null);
    setManualForm({
      category_id: defaultId,
      price_irt: '',
      price_usd: '',
      recorded_date: getTehranIsoDate(),
      recorded_time: new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Tehran',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(new Date()),
    });
    setManualOpen(true);
  };

  const handleSaveManualPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch('/api/prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category_id: Number(manualForm.category_id),
          price_irt: Number(manualForm.price_irt),
          price_usd: manualForm.price_usd ? Number(manualForm.price_usd) : null,
          recorded_date: manualForm.recorded_date,
          recorded_time: manualForm.recorded_time,
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFormError(json.error || 'خطا در ثبت قیمت');
        return;
      }
      setManualOpen(false);
      await loadPrices();
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const marketCategories = useMemo(
    () => (data?.latest_prices ?? []).filter((c) => c.slug !== 'cash_irt'),
    [data]
  );

  const visibleChartCategories = useMemo(() => {
    if (!categoryId) return marketCategories;
    return marketCategories.filter((c) => String(c.id) === categoryId);
  }, [marketCategories, categoryId]);

  const parsedHourFrom = Number(hourFrom || '0');
  const parsedHourTo = Number(hourTo || '23');

  useAppShellPage({
    title: 'تاریخچه قیمت و نمودار بازار',
    subtitle: 'نمودار روند هر دارایی با انتخاب بازه زمانی مستقل، فیلتر ساعت/روز و ثبت دستی قیمت',
    syncMeta: data?.sync_meta,
    onRefreshComplete: () => void loadPrices(),
  });

  return (
    <>
      {error && (
        <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Filter Panel */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <CalendarRange className="w-4 h-4 text-teal-400" />
            <h2>فیلتر کلی نمودارها</h2>
          </div>
          <button
            type="button"
            onClick={() => openManualModal()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-teal-500 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ثبت قیمت دستی</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              دارایی / بازار
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            >
              <option value="">همه دارایی‌ها</option>
              {marketCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <JalaliDatePicker
            label="از تاریخ (جدول)"
            value={dateFrom}
            onChange={(iso) => setDateFrom(iso)}
            placeholder="همه تاریخ‌ها"
            allowClear
          />

          <JalaliDatePicker
            label="تا تاریخ (جدول)"
            value={dateTo}
            onChange={(iso) => setDateTo(iso)}
            placeholder="تا امروز"
            allowClear
          />

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              از ساعت (تهران)
            </label>
            <select
              value={hourFrom}
              onChange={(e) => setHourFrom(e.target.value)}
              className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 tabular-nums"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  ساعت {toPersianDigits(String(h).padStart(2, '0'))}:۰۰
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              تا ساعت (تهران)
            </label>
            <select
              value={hourTo}
              onChange={(e) => setHourTo(e.target.value)}
              className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 tabular-nums"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  ساعت {toPersianDigits(String(h).padStart(2, '0'))}:۵۹
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Per-Item Charts Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-semibold text-slate-100">
            نمودار روند قیمت هر دارایی
          </h2>
          <span className="text-xs text-slate-400">
            بازه هر نمودار را می‌توانید جداگانه تغییر دهید
          </span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="h-64 rounded-xl border border-slate-800 bg-slate-900 animate-pulse" />
            <div className="h-64 rounded-xl border border-slate-800 bg-slate-900 animate-pulse" />
          </div>
        ) : (
          <div
            className={`grid gap-4 ${
              visibleChartCategories.length === 1
                ? 'grid-cols-1'
                : 'grid-cols-1 lg:grid-cols-2'
            }`}
          >
            {visibleChartCategories.map((cat) => (
              <CategoryPriceChartCard
                key={cat.id}
                category={cat}
                rawSeries={data?.series_by_category?.[cat.id] ?? []}
                nowMs={nowMs}
                globalHourFrom={parsedHourFrom}
                globalHourTo={parsedHourTo}
                onQuickManualAdd={(cid) => openManualModal(cid)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Manual Price Modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-slate-100">ثبت قیمت دستی در تاریخچه</h3>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-3 rounded-lg border border-rose-800/70 bg-rose-950/50 p-2.5 text-xs text-rose-200">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveManualPrice} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  دسته‌بندی دارایی
                </label>
                <select
                  value={manualForm.category_id}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, category_id: e.target.value })
                  }
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  required
                >
                  {marketCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    قیمت (تومان)
                  </label>
                  <FormattedNumberInput
                    value={manualForm.price_irt}
                    onChange={(val) =>
                      setManualForm({ ...manualForm, price_irt: val })
                    }
                    allowDecimal={false}
                    showTomanWords={true}
                    placeholder="مثال: 4,850,000"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    قیمت دلاری (اختیاری)
                  </label>
                  <FormattedNumberInput
                    value={manualForm.price_usd}
                    onChange={(val) =>
                      setManualForm({ ...manualForm, price_usd: val })
                    }
                    allowDecimal={true}
                    placeholder="مثال: 2,650.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <JalaliDatePicker
                  label="تاریخ ثبت (شمسی)"
                  value={manualForm.recorded_date}
                  onChange={(iso) =>
                    setManualForm({ ...manualForm, recorded_date: iso })
                  }
                />
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    ساعت (۲۴ ساعته)
                  </label>
                  <input
                    type="time"
                    value={manualForm.recorded_time}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, recorded_time: e.target.value })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 tabular-nums"
                    dir="ltr"
                    required
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60"
                >
                  {submitting ? 'در حال ثبت...' : 'ثبت قیمت'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
