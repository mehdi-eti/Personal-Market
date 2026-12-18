'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Coins,
  CreditCard,
  Download,
  Edit3,
  FolderPlus,
  Landmark,
  Plus,
  Search,
  ShoppingBag,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { useAppShellPage } from '@/components/layout/AppShell';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import JalaliDatePicker from '@/components/ui/JalaliDatePicker';
import FinancialGoalsTab from '@/features/assets/FinancialGoalsTab';
import { redirectIfUnauthorized } from '@/lib/client-api';
import { downloadCsv } from '@/lib/csv-export';
import {
  formatJalaliDate,
  formatNumberFa,
  formatPercentFa,
  formatToman,
  formatUsd,
  getTehranIsoDate,
} from '@/lib/jalali';
import type {
  AssetSale,
  AssetStatus,
  AssetWithValuation,
  BankAccountsOverview,
  LatestCategoryPrice,
  MarketType,
  QuoteCurrency,
} from '@/types/finance';

interface AssetsPayload {
  assets: AssetWithValuation[];
  sales: AssetSale[];
  categories: LatestCategoryPrice[];
}

export default function AssetsView() {
  const router = useRouter();
  const [data, setData] = useState<AssetsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'active' | 'sales' | 'categories' | 'goals'>('active');
  const [goalsCount, setGoalsCount] = useState(0);
  const [goalsRefreshSignal, setGoalsRefreshSignal] = useState(0);
  const [bankOverview, setBankOverview] = useState<BankAccountsOverview | null>(null);
  const [confirmConvertAssetId, setConfirmConvertAssetId] = useState<number | null>(null);
  const [convertingAssetId, setConvertingAssetId] = useState<number | null>(null);

  // Filters & search
  const [assetSearch, setAssetSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AssetStatus>('all');
  const [marketFilter, setMarketFilter] = useState<'all' | MarketType>('all');
  const [salesSearch, setSalesSearch] = useState('');

  const [assetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetWithValuation | null>(null);
  const [assetForm, setAssetForm] = useState({
    category_id: '',
    title: '',
    quantity: '',
    buy_price_per_unit: '',
    buy_currency: 'IRT' as QuoteCurrency,
    buy_date: getTehranIsoDate(),
    notes: '',
  });

  const [sellingAsset, setSellingAsset] = useState<AssetWithValuation | null>(null);
  const [sellForm, setSellForm] = useState({
    sold_quantity: '',
    sell_price_per_unit: '',
    sell_currency: 'IRT' as QuoteCurrency,
    sell_date: getTehranIsoDate(),
    notes: '',
  });

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catForm, setCatForm] = useState({
    name: '',
    market: 'iran' as MarketType,
    unit: 'واحد',
    quote_currency: 'IRT' as QuoteCurrency,
    symbol_code: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadAssets = useCallback(async () => {
    try {
      const [assetsRes, accRes] = await Promise.all([
        fetch('/api/assets', { cache: 'no-store' }),
        fetch('/api/accounts', { cache: 'no-store' }),
      ]);
      if (redirectIfUnauthorized(assetsRes, router)) return;
      if (!assetsRes.ok) throw new Error('خطا در دریافت دارایی‌ها');
      const json = (await assetsRes.json()) as AssetsPayload;
      setError(null);
      setData(json);
      if (accRes.ok) {
        const accJson = (await accRes.json()) as BankAccountsOverview;
        setBankOverview(accJson);
      }
      setGoalsRefreshSignal((s) => s + 1);
    } catch {
      setError('بارگذاری لیست دارایی‌ها با خطا مواجه شد.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/assets', { cache: 'no-store' }),
      fetch('/api/goals', { cache: 'no-store' }),
      fetch('/api/accounts', { cache: 'no-store' }),
    ])
      .then(async ([assetsRes, goalsRes, accRes]) => {
        if (
          redirectIfUnauthorized(assetsRes, router) ||
          redirectIfUnauthorized(goalsRes, router)
        ) {
          return null;
        }
        if (!assetsRes.ok) throw new Error('Failed');
        const assetsJson = (await assetsRes.json()) as AssetsPayload;
        const goalsJson = goalsRes.ok
          ? ((await goalsRes.json()) as { goals?: unknown[] })
          : null;
        const accJson = accRes.ok
          ? ((await accRes.json()) as BankAccountsOverview)
          : null;
        return { assetsJson, goalsJson, accJson };
      })
      .then((result) => {
        if (!cancelled && result) {
          setError(null);
          setData(result.assetsJson);
          if (result.goalsJson && Array.isArray(result.goalsJson.goals)) {
            setGoalsCount(result.goalsJson.goals.length);
          }
          if (result.accJson) {
            setBankOverview(result.accJson);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('بارگذاری لیست دارایی‌ها با خطا مواجه شد.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const categories = data?.categories ?? [];
  const selectedCategory = categories.find(
    (c) => String(c.id) === assetForm.category_id
  );
  const isCashSelected = selectedCategory?.slug === 'cash_irt';

  const openAddAsset = () => {
    const targetCat =
      categories.find((c) => c.slug !== 'cash_irt') ?? categories[0];
    const targetIsCash = targetCat?.slug === 'cash_irt';

    setEditingAsset(null);
    setFormError(null);
    setAssetForm({
      category_id: targetCat ? String(targetCat.id) : '',
      title: '',
      quantity: '',
      buy_price_per_unit: targetIsCash
        ? '1'
        : targetCat?.latest_price_irt
        ? String(targetCat.latest_price_irt)
        : '',
      buy_currency: 'IRT',
      buy_date: getTehranIsoDate(),
      notes: '',
    });
    setAssetModalOpen(true);
  };

  const openEditAsset = (asset: AssetWithValuation) => {
    setEditingAsset(asset);
    setFormError(null);
    setAssetForm({
      category_id: String(asset.category_id),
      title: asset.title,
      quantity: String(asset.quantity),
      buy_price_per_unit:
        asset.category_slug === 'cash_irt' ? '1' : String(asset.buy_price_per_unit),
      buy_currency: asset.category_slug === 'cash_irt' ? 'IRT' : asset.buy_currency,
      buy_date: asset.buy_date,
      notes: asset.notes ?? '',
    });
    setAssetModalOpen(true);
  };

  const openSellAsset = (asset: AssetWithValuation) => {
    const isCash = asset.category_slug === 'cash_irt';
    setSellingAsset(asset);
    setFormError(null);
    setSellForm({
      sold_quantity: String(asset.remaining_quantity),
      sell_price_per_unit: isCash
        ? '1'
        : asset.current_unit_price_irt
        ? String(asset.current_unit_price_irt)
        : String(asset.buy_price_per_unit),
      sell_currency: 'IRT',
      sell_date: getTehranIsoDate(),
      notes: '',
    });
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        category_id: Number(assetForm.category_id),
        title: assetForm.title.trim(),
        quantity: Number(assetForm.quantity),
        buy_price_per_unit: isCashSelected ? 1 : Number(assetForm.buy_price_per_unit),
        buy_currency: isCashSelected ? 'IRT' : assetForm.buy_currency,
        buy_date: assetForm.buy_date,
        notes: assetForm.notes,
      };
      const url = editingAsset ? `/api/assets/${editingAsset.id}` : '/api/assets';
      const method = editingAsset ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFormError(json.error || 'خطا در ذخیره دارایی');
        return;
      }
      setAssetModalOpen(false);
      await loadAssets();
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteAsset = async (id: number) => {
    try {
      const res = await fetch(`/api/assets/${id}`, { method: 'DELETE' });
      if (redirectIfUnauthorized(res, router)) return;
      if (res.ok) {
        await loadAssets();
      }
    } catch {
      setError('خطا در حذف دارایی');
    }
  };

  const handleConvertCashAsset = async (assetId: number) => {
    if (confirmConvertAssetId !== assetId) {
      setConfirmConvertAssetId(assetId);
      return;
    }
    if (convertingAssetId !== null) return;
    setConvertingAssetId(assetId);
    setError(null);
    try {
      const res = await fetch('/api/accounts/import-cash-asset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ asset_id: assetId }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        accounts_overview?: BankAccountsOverview;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || 'خطا در تبدیل موجودی نقدی به حساب بانکی متصل');
        return;
      }
      setConfirmConvertAssetId(null);
      if (json.accounts_overview) {
        setBankOverview(json.accounts_overview);
      }
      await loadAssets();
    } catch {
      setError('خطا در ارتباط با سرور هنگام تبدیل موجودی نقدی');
    } finally {
      setConvertingAssetId(null);
    }
  };

  const handleRecordSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellingAsset) return;
    setSubmitting(true);
    setFormError(null);
    const isCash = sellingAsset.category_slug === 'cash_irt';
    try {
      const res = await fetch(`/api/assets/${sellingAsset.id}/sell`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sold_quantity: Number(sellForm.sold_quantity),
          sell_price_per_unit: isCash ? 1 : Number(sellForm.sell_price_per_unit),
          sell_currency: isCash ? 'IRT' : sellForm.sell_currency,
          sell_date: sellForm.sell_date,
          notes: sellForm.notes,
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFormError(json.error || 'خطا در ثبت فروش');
        return;
      }
      setSellingAsset(null);
      await loadAssets();
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await fetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(catForm),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFormError(json.error || 'خطا در افزودن دسته‌بندی');
        return;
      }
      setCatModalOpen(false);
      setCatForm({
        name: '',
        market: 'iran',
        unit: 'واحد',
        quote_currency: 'IRT',
        symbol_code: '',
      });
      await loadAssets();
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCategory = async (id: number) => {
    setError(null);
    const res = await fetch(`/api/categories/${id}`, { method: 'DELETE' });
    if (redirectIfUnauthorized(res, router)) return;
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(json.error || 'امکان حذف دسته‌بندی وجود ندارد');
      return;
    }
    await loadAssets();
  };

  const assets = useMemo(() => data?.assets ?? [], [data?.assets]);
  const sales = useMemo(() => data?.sales ?? [], [data?.sales]);

  const filteredAssets = useMemo(() => {
    const q = assetSearch.trim().toLowerCase();
    return assets.filter((asset) => {
      if (categoryFilter !== 'all' && String(asset.category_id) !== categoryFilter) {
        return false;
      }
      if (statusFilter !== 'all' && asset.status !== statusFilter) {
        return false;
      }
      if (marketFilter !== 'all' && asset.market !== marketFilter) {
        return false;
      }
      if (!q) return true;
      return (
        asset.title.toLowerCase().includes(q) ||
        asset.category_name.toLowerCase().includes(q) ||
        (asset.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [assets, assetSearch, categoryFilter, statusFilter, marketFilter]);

  const filteredSales = useMemo(() => {
    const q = salesSearch.trim().toLowerCase();
    if (!q) return sales;
    return sales.filter(
      (sale) =>
        (sale.asset_title ?? '').toLowerCase().includes(q) ||
        (sale.category_name ?? '').toLowerCase().includes(q) ||
        (sale.notes ?? '').toLowerCase().includes(q)
    );
  }, [sales, salesSearch]);

  const handleExportAssetsCsv = () => {
    const rows = filteredAssets.map((a) => [
      a.title,
      a.category_name,
      a.market === 'iran' ? 'ایران' : a.market === 'crypto' ? 'رمزارز' : 'جهانی',
      a.remaining_quantity,
      a.unit,
      a.buy_price_per_unit,
      a.buy_currency,
      formatJalaliDate(a.buy_date),
      a.current_value_irt ?? '',
      a.unrealized_pnl_irt ?? '',
      a.status === 'sold'
        ? 'تکمیل/فروخته‌شده'
        : a.status === 'partial_sold'
        ? 'فروش جزئی'
        : 'فعال',
      a.notes ?? '',
    ]);
    downloadCsv(
      `hesabyar-assets-${getTehranIsoDate()}`,
      [
        'عنوان دارایی',
        'دسته‌بندی',
        'بازار',
        'مقدار باقیمانده',
        'واحد',
        'قیمت خرید واحد',
        'ارز خرید',
        'تاریخ خرید (شمسی)',
        'ارزش فعلی (تومان)',
        'سود/زیان (تومان)',
        'وضعیت',
        'یادداشت',
      ],
      rows
    );
  };

  const handleExportSalesCsv = () => {
    const rows = filteredSales.map((s) => [
      s.asset_title ?? '',
      s.category_name ?? '',
      s.sold_quantity,
      s.unit ?? '',
      s.sell_price_per_unit,
      s.sell_currency,
      formatJalaliDate(s.sell_date),
      s.realized_pnl_irt ?? 0,
      s.notes ?? '',
    ]);
    downloadCsv(
      `hesabyar-sales-${getTehranIsoDate()}`,
      [
        'دارایی / حساب',
        'دسته‌بندی',
        'مقدار فروش / برداشت',
        'واحد',
        'قیمت واحد',
        'ارز فروش',
        'تاریخ (شمسی)',
        'سود/زیان تحقق‌یافته (تومان)',
        'یادداشت',
      ],
      rows
    );
  };

  useAppShellPage({
    title: 'مدیریت دارایی‌ها',
    subtitle: 'ثبت دارایی‌ها، موجودی حساب بانکی، فروش و دسته‌بندی‌ها',
    onRefreshComplete: () => void loadAssets(),
  });

  return (
    <>
      {error && (
        <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Connected Bank Accounts Liquidity Banner */}
      {bankOverview && bankOverview.summary.total_accounts_count > 0 && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/95 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-500/12 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
              <CreditCard className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-slate-100 tabular-nums">
                موجودی حساب‌های بانکی متصل:{' '}
                <span className="text-teal-300">
                  {formatToman(bankOverview.summary.total_balance_irt)}
                </span>
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                {formatNumberFa(bankOverview.summary.active_accounts_count)} حساب فعال ·
                در ارزش کل دارایی‌ها و خالص ثروت به‌صورت خودکار محاسبه می‌شود
              </div>
            </div>
          </div>

          <Link
            href="/accounts"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-teal-700/50 bg-teal-500/10 px-3 py-2 text-xs font-medium text-teal-300 hover:bg-teal-500/20 whitespace-nowrap shrink-0"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>مدیریت حساب‌ها و کارت‌به‌کارت</span>
          </Link>
        </section>
      )}

      {/* Action & Tab Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800 self-start">
          {(
            [
              ['active', `دارایی‌ها (${formatNumberFa(assets.length)})`],
              ['goals', `اهداف مالی (${formatNumberFa(goalsCount)})`],
              ['sales', `فروش / برداشت (${formatNumberFa(sales.length)})`],
              ['categories', `دسته‌بندی‌ها (${formatNumberFa(categories.length)})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === key
                  ? 'bg-slate-800 text-slate-50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {key === 'goals' && <Target className="w-3.5 h-3.5 text-teal-400" />}
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setCatModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs sm:text-sm font-medium text-slate-100 hover:bg-slate-700 whitespace-nowrap cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            <span>دسته‌بندی جدید</span>
          </button>
          <button
            type="button"
            onClick={() => openAddAsset()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-teal-500 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ثبت دارایی جدید</span>
          </button>
        </div>
      </div>

      {/* Tab 1: Assets */}
      {activeTab === 'active' && (
        <section className="rounded-2xl border border-slate-800/90 bg-slate-900/90 shadow-lg shadow-slate-950/40 overflow-hidden">
          {!loading && assets.length > 0 && (
            <div className="p-3.5 sm:p-4 border-b border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2 flex-1">
                <div className="relative col-span-2 sm:col-span-1 sm:flex-1 sm:min-w-[180px] sm:max-w-xs">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={assetSearch}
                    onChange={(e) => setAssetSearch(e.target.value)}
                    placeholder="جستجو در نام دارایی، دسته یا یادداشت..."
                    className="w-full min-h-[42px] sm:min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 pr-9 pl-3 py-2 sm:py-1.5 text-sm text-slate-100 placeholder:text-slate-500"
                  />
                </div>

                <select
                  aria-label="فیلتر دسته‌بندی دارایی"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-3 sm:px-2.5 py-2 sm:py-1.5 text-xs text-slate-100"
                >
                  <option value="all">همه دسته‌ها</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={String(cat.id)}>
                      {cat.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="فیلتر وضعیت دارایی"
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'all' | AssetStatus)
                  }
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-3 sm:px-2.5 py-2 sm:py-1.5 text-xs text-slate-100"
                >
                  <option value="all">همه وضعیت‌ها</option>
                  <option value="active">فعال</option>
                  <option value="partial_sold">فروش / برداشت جزئی</option>
                  <option value="sold">فروخته / برداشت کامل</option>
                </select>

                <select
                  aria-label="فیلتر بازار"
                  value={marketFilter}
                  onChange={(e) =>
                    setMarketFilter(e.target.value as 'all' | MarketType)
                  }
                  className="col-span-2 sm:col-span-1 w-full sm:w-auto min-h-[42px] sm:min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-3 sm:px-2.5 py-2 sm:py-1.5 text-xs text-slate-100"
                >
                  <option value="all">همه بازارها</option>
                  <option value="iran">بازار ایران</option>
                  <option value="crypto">رمزارز</option>
                  <option value="global">بازار جهانی</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 shrink-0">
                <span className="text-xs text-slate-400 tabular-nums">
                  نمایش {formatNumberFa(filteredAssets.length)} از{' '}
                  {formatNumberFa(assets.length)}
                </span>
                <button
                  type="button"
                  onClick={handleExportAssetsCsv}
                  disabled={filteredAssets.length === 0}
                  className="min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>خروجی اکسل (CSV)</span>
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-12 bg-slate-800 rounded-lg animate-pulse" />
              <div className="h-12 bg-slate-800 rounded-lg animate-pulse" />
            </div>
          ) : assets.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-slate-300">
                هنوز هیچ دارایی ثبت نکرده‌اید. می‌توانید دارایی‌هایی مثل موجودی بانک، دلار، طلا، سکه یا رمزارز اضافه کنید.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => openAddAsset()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-500 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>ثبت اولین دارایی</span>
                </button>
              </div>
            </div>
          ) : filteredAssets.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <p className="text-sm text-slate-400">
                هیچ دارایی با جستجو یا فیلترهای انتخاب‌شده پیدا نشد.
              </p>
              <button
                type="button"
                onClick={() => {
                  setAssetSearch('');
                  setCategoryFilter('all');
                  setStatusFilter('all');
                  setMarketFilter('all');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                پاک کردن فیلترها
              </button>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-right text-sm border-collapse">
                  <thead className="bg-slate-950/90 border-b border-slate-800 text-xs font-semibold text-slate-300">
                    <tr>
                      <th className="py-3.5 px-4 whitespace-nowrap">دارایی / حساب</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">مقدار باقیمانده</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">قیمت خرید واحد</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">تاریخ ثبت / خرید</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">ارزش فعلی</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">سود / زیان</th>
                      <th className="py-3.5 px-4 whitespace-nowrap text-left">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredAssets.map((asset) => {
                      const isCash = asset.category_slug === 'cash_irt';
                      const pnl = asset.unrealized_pnl_irt;
                      const isPositive = (pnl ?? 0) >= 0;
                      return (
                        <tr
                          key={asset.id}
                          className="bg-slate-900/40 even:bg-slate-950/35 hover:bg-teal-950/25 transition-colors duration-150"
                        >
                          <td className="py-4 px-4 align-middle">
                            <div className="flex items-center gap-3 min-w-[180px]">
                              <div
                                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                                  isCash
                                    ? 'bg-teal-500/10 border-teal-500/25 text-teal-400'
                                    : 'bg-slate-800/80 border-slate-700/70 text-amber-400'
                                }`}
                              >
                                {isCash ? (
                                  <Landmark className="w-4 h-4" />
                                ) : (
                                  <Coins className="w-4 h-4" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-50 truncate">
                                  {asset.title}
                                </div>
                                <div className="text-xs text-slate-400 mt-0.5 truncate">
                                  {asset.category_name}
                                  {asset.status === 'sold' &&
                                    (isCash ? ' · برداشت کامل' : ' · فروخته‌شده کامل')}
                                  {asset.status === 'partial_sold' &&
                                    (isCash ? ' · برداشت جزئی' : ' · فروش جزئی')}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums">
                            <div>
                              <span className="font-semibold text-slate-100">
                                {formatNumberFa(asset.remaining_quantity, isCash ? 0 : 6)}
                              </span>{' '}
                              <span className="text-xs text-slate-400">{asset.unit}</span>
                            </div>
                            {asset.sold_quantity > 0 && (
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                از کل {formatNumberFa(asset.quantity, isCash ? 0 : 6)}
                              </div>
                            )}
                          </td>
                          <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums text-slate-200">
                            {isCash ? (
                              <span className="text-xs text-slate-400">نقد (تومان)</span>
                            ) : asset.buy_currency === 'USD' ? (
                              <span dir="ltr" className="font-mono text-xs sm:text-sm">
                                {formatUsd(asset.buy_price_per_unit)}
                              </span>
                            ) : (
                              formatToman(asset.buy_price_per_unit)
                            )}
                          </td>
                          <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums text-xs sm:text-sm text-slate-300">
                            {formatJalaliDate(asset.buy_date)}
                          </td>
                          <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums font-bold text-slate-50">
                            {asset.remaining_quantity <= 0
                              ? '۰ تومان'
                              : asset.current_value_irt !== null
                              ? formatToman(asset.current_value_irt)
                              : (
                                <span className="text-xs font-normal text-slate-400">
                                  بدون قیمت لحظه‌ای
                                </span>
                              )}
                          </td>
                          <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums">
                            {isCash ? (
                              <span className="text-xs text-slate-400">موجودی نقد</span>
                            ) : asset.remaining_quantity <= 0 ? (
                              <span className="text-xs text-slate-300">
                                سود فروش: {formatToman(asset.realized_pnl_irt)}
                              </span>
                            ) : pnl !== null ? (
                              <div
                                className={`font-semibold ${
                                  isPositive ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                <div className="inline-flex items-center gap-1">
                                  {isPositive ? (
                                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                                  ) : (
                                    <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span>{formatToman(pnl)}</span>
                                </div>
                                <div className="text-xs font-medium opacity-90 mt-0.5">
                                  {formatPercentFa(asset.unrealized_pnl_percent)}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-4 px-4 align-middle whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              {isCash && asset.remaining_quantity > 0 && (
                                confirmConvertAssetId === asset.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={convertingAssetId === asset.id}
                                      onClick={() => void handleConvertCashAsset(asset.id)}
                                      className="px-2.5 py-1.5 rounded-lg bg-teal-600 text-xs font-medium text-white hover:bg-teal-500 cursor-pointer"
                                    >
                                      تایید تبدیل
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmConvertAssetId(null)}
                                      className="px-2 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                                    >
                                      لغو
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmConvertAssetId(asset.id)}
                                    title="انتقال این موجودی به بخش حساب‌های بانکی متصل تا با هر هزینه و واریز خودکار به‌روز شود"
                                    className="px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                                  >
                                    <CreditCard className="w-3.5 h-3.5" />
                                    <span>تبدیل به حساب متصل</span>
                                  </button>
                                )
                              )}
                              {asset.remaining_quantity > 0 && (
                                <button
                                  type="button"
                                  onClick={() => openSellAsset(asset)}
                                  title={isCash ? 'ثبت برداشت' : 'ثبت فروش'}
                                  className="px-2.5 py-1.5 rounded-lg border border-teal-500/30 bg-teal-500/10 text-teal-300 hover:bg-teal-500/20 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                  <ShoppingBag className="w-3.5 h-3.5" />
                                  <span>{isCash ? 'برداشت' : 'فروش'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditAsset(asset)}
                                title="ویرایش"
                                className="p-2 rounded-lg border border-slate-700/80 bg-slate-800/60 text-slate-300 hover:bg-slate-700 hover:text-slate-100 transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteAsset(asset.id)}
                                title="حذف"
                                className="p-2 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden p-3 space-y-3">
                {filteredAssets.map((asset) => {
                  const isCash = asset.category_slug === 'cash_irt';
                  const pnl = asset.unrealized_pnl_irt;
                  const isPositive = (pnl ?? 0) >= 0;
                  const statusLabel =
                    asset.status === 'sold'
                      ? isCash
                        ? 'برداشت کامل'
                        : 'فروخته‌شده کامل'
                      : asset.status === 'partial_sold'
                      ? isCash
                        ? 'برداشت جزئی'
                        : 'فروش جزئی'
                      : null;

                  return (
                    <div
                      key={asset.id}
                      className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-4 space-y-3"
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                            isCash
                              ? 'bg-teal-500/10 border-teal-500/25 text-teal-400'
                              : 'bg-slate-800/80 border-slate-700/70 text-amber-400'
                          }`}
                        >
                          {isCash ? (
                            <Landmark className="w-4 h-4" />
                          ) : (
                            <Coins className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-slate-50 leading-snug break-words">
                            {asset.title}
                          </div>
                          <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span>{asset.category_name}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {formatJalaliDate(asset.buy_date)}
                            </span>
                            {statusLabel && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-300 font-medium">
                                  {statusLabel}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-800/80 bg-slate-900/75 divide-y divide-slate-800/70 text-xs">
                        <div className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <span className="text-slate-400">مقدار باقیمانده</span>
                          <div className="text-left tabular-nums">
                            <span className="text-sm font-bold text-slate-100">
                              {formatNumberFa(asset.remaining_quantity, isCash ? 0 : 6)}{' '}
                              <span className="text-xs font-medium text-slate-300">
                                {asset.unit}
                              </span>
                            </span>
                            {asset.sold_quantity > 0 && (
                              <span className="block text-[11px] text-slate-400">
                                از کل {formatNumberFa(asset.quantity, isCash ? 0 : 6)}
                              </span>
                            )}
                          </div>
                        </div>

                        {!isCash && (
                          <div className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <span className="text-slate-400">قیمت خرید واحد</span>
                            <span className="font-semibold text-slate-200 tabular-nums">
                              {asset.buy_currency === 'USD' ? (
                                <span dir="ltr" className="font-mono text-xs">
                                  {formatUsd(asset.buy_price_per_unit)}
                                </span>
                              ) : (
                                formatToman(asset.buy_price_per_unit)
                              )}
                            </span>
                          </div>
                        )}

                        <div className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <span className="text-slate-400">ارزش فعلی</span>
                          <span className="text-sm font-bold text-slate-50 tabular-nums">
                            {asset.remaining_quantity <= 0
                              ? '۰ تومان'
                              : asset.current_value_irt !== null
                              ? formatToman(asset.current_value_irt)
                              : 'بدون قیمت لحظه‌ای'}
                          </span>
                        </div>

                        {!isCash && (
                          <div className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <span className="text-slate-400">سود / زیان</span>
                            {asset.remaining_quantity <= 0 ? (
                              <span className="font-semibold text-slate-200 tabular-nums">
                                سود فروش: {formatToman(asset.realized_pnl_irt)}
                              </span>
                            ) : pnl !== null ? (
                              <span
                                className={`inline-flex items-center gap-1 font-bold tabular-nums ${
                                  isPositive ? 'text-emerald-400' : 'text-rose-400'
                                }`}
                              >
                                {isPositive ? (
                                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span>{formatToman(pnl)}</span>
                                <span className="text-[11px] font-semibold opacity-90">
                                  ({formatPercentFa(asset.unrealized_pnl_percent)})
                                </span>
                              </span>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </div>
                        )}
                      </div>

                      {asset.notes && (
                        <p className="rounded-lg border border-slate-800/70 bg-slate-900/50 px-3 py-2 text-xs text-slate-300 leading-relaxed break-words">
                          {asset.notes}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {isCash && asset.remaining_quantity > 0 && (
                          confirmConvertAssetId === asset.id ? (
                            <div className="w-full flex items-center gap-2">
                              <button
                                type="button"
                                disabled={convertingAssetId === asset.id}
                                onClick={() => void handleConvertCashAsset(asset.id)}
                                className="flex-1 min-h-[42px] rounded-lg bg-teal-600 text-xs font-semibold text-white hover:bg-teal-500 cursor-pointer"
                              >
                                تایید انتقال به حساب بانکی متصل
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmConvertAssetId(null)}
                                className="min-h-[42px] px-3 rounded-lg border border-slate-700 text-xs text-slate-300 cursor-pointer"
                              >
                                لغو
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmConvertAssetId(asset.id)}
                              className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                            >
                              <CreditCard className="w-3.5 h-3.5 shrink-0" />
                              <span>تبدیل به حساب بانکی متصل</span>
                            </button>
                          )
                        )}
                        {asset.remaining_quantity > 0 && (
                          <button
                            type="button"
                            onClick={() => openSellAsset(asset)}
                            className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-teal-500/35 bg-teal-500/12 px-3 text-xs font-semibold text-teal-300 hover:bg-teal-500/20 cursor-pointer"
                          >
                            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                            <span>{isCash ? 'ثبت برداشت' : 'ثبت فروش'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditAsset(asset)}
                          className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 px-3 text-xs font-semibold text-slate-100 hover:bg-slate-700 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 shrink-0" />
                          <span>ویرایش</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteAsset(asset.id)}
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>حذف</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>
      )}

      {/* Tab 2: Sales History */}
      {activeTab === 'sales' && (
        <section className="rounded-2xl border border-slate-800/90 bg-slate-900/90 shadow-lg shadow-slate-950/40 overflow-hidden">
          {sales.length > 0 && (
            <div className="p-3.5 sm:p-4 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
              <div className="relative w-full sm:flex-1 sm:min-w-[200px] sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={salesSearch}
                  onChange={(e) => setSalesSearch(e.target.value)}
                  placeholder="جستجو در سابقه فروش و برداشت..."
                  className="w-full min-h-[42px] sm:min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 pr-9 pl-3 py-2 sm:py-1.5 text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>
              <button
                type="button"
                onClick={handleExportSalesCsv}
                disabled={filteredSales.length === 0}
                className="w-full sm:w-auto min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>خروجی اکسل (CSV)</span>
              </button>
            </div>
          )}

          {sales.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              هنوز فروش یا برداشتی ثبت نشده است.
            </div>
          ) : filteredSales.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              موردی با عبارت جستجو‌شده در فروش‌ها یافت نشد.
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-right text-sm border-collapse">
                  <thead className="bg-slate-950/90 border-b border-slate-800 text-xs font-semibold text-slate-300">
                    <tr>
                      <th className="py-3.5 px-4 whitespace-nowrap">دارایی / حساب</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">مقدار</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">قیمت واحد</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">تاریخ</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">سود / زیان تحقق‌یافته</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredSales.map((sale) => (
                      <tr
                        key={sale.id}
                        className="bg-slate-900/40 even:bg-slate-950/35 hover:bg-teal-950/25 transition-colors duration-150"
                      >
                        <td className="py-4 px-4 align-middle">
                          <div className="font-semibold text-slate-50">{sale.asset_title}</div>
                          <div className="text-xs text-slate-400 mt-0.5">{sale.category_name}</div>
                        </td>
                        <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums text-slate-200">
                          <span className="font-medium text-slate-100">
                            {formatNumberFa(sale.sold_quantity, 6)}
                          </span>{' '}
                          <span className="text-xs text-slate-400">{sale.unit}</span>
                        </td>
                        <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums text-slate-200">
                          {sale.sell_currency === 'USD' ? (
                            <span dir="ltr" className="font-mono text-xs sm:text-sm">
                              {formatUsd(sale.sell_price_per_unit)}
                            </span>
                          ) : (
                            formatToman(sale.sell_price_per_unit)
                          )}
                        </td>
                        <td className="py-4 px-4 align-middle whitespace-nowrap tabular-nums text-xs sm:text-sm text-slate-300">
                          {formatJalaliDate(sale.sell_date)}
                        </td>
                        <td
                          className={`py-4 px-4 align-middle whitespace-nowrap tabular-nums font-semibold ${
                            (sale.realized_pnl_irt ?? 0) >= 0
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {formatToman(sale.realized_pnl_irt ?? 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden p-3 space-y-3">
                {filteredSales.map((sale) => (
                  <div
                    key={sale.id}
                    className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-4 space-y-3"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-50 leading-snug break-words">
                        {sale.asset_title}
                      </div>
                      <div className="text-xs text-slate-400 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span>{sale.category_name}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatJalaliDate(sale.sell_date)}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-800/80 bg-slate-900/75 divide-y divide-slate-800/70 text-xs">
                      <div className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <span className="text-slate-400">مقدار</span>
                        <span className="text-sm font-bold text-slate-100 tabular-nums">
                          {formatNumberFa(sale.sold_quantity, 6)}{' '}
                          <span className="text-xs font-medium text-slate-300">
                            {sale.unit}
                          </span>
                        </span>
                      </div>
                      <div className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <span className="text-slate-400">قیمت واحد</span>
                        <span className="font-semibold text-slate-200 tabular-nums">
                          {sale.sell_currency === 'USD' ? (
                            <span dir="ltr" className="font-mono text-xs">
                              {formatUsd(sale.sell_price_per_unit)}
                            </span>
                          ) : (
                            formatToman(sale.sell_price_per_unit)
                          )}
                        </span>
                      </div>
                      <div className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <span className="text-slate-400">سود / زیان تحقق‌یافته</span>
                        <span
                          className={`text-sm font-bold tabular-nums ${
                            (sale.realized_pnl_irt ?? 0) >= 0
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {formatToman(sale.realized_pnl_irt ?? 0)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* Tab 3: Categories */}
      {activeTab === 'categories' && (
        <section className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
          <div className="divide-y divide-slate-800">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-100">{cat.name}</div>
                  <div className="text-xs text-slate-400">
                    بازار: {cat.market === 'iran' ? 'ایران' : cat.market === 'global' ? 'جهانی' : 'رمزارز'} ·
                    واحد: {cat.unit}
                    {cat.symbol_code ? ` · کد: ${cat.symbol_code}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs sm:text-sm font-medium text-slate-200 tabular-nums">
                    {cat.slug === 'cash_irt'
                      ? '۱ تومان (نقد)'
                      : cat.latest_price_irt !== null
                      ? formatToman(cat.latest_price_irt)
                      : 'بدون قیمت'}
                  </span>
                  {cat.is_default === 0 && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteCategory(cat.id)}
                      className="p-1.5 rounded-md border border-slate-700 text-rose-400 hover:bg-rose-950/60"
                      title="حذف دسته‌بندی"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tab 4: Financial Goals & Allocation */}
      {activeTab === 'goals' && (
        <FinancialGoalsTab
          refreshSignal={goalsRefreshSignal}
          onGoalsCountChange={setGoalsCount}
        />
      )}

      {/* Add/Edit Asset Modal */}
      {assetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-slate-100">
                {editingAsset
                  ? isCashSelected
                    ? 'ویرایش موجودی بانک'
                    : 'ویرایش دارایی'
                  : isCashSelected
                  ? 'ثبت موجودی حساب بانکی / پول نقد'
                  : 'ثبت دارایی جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setAssetModalOpen(false)}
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

            <form onSubmit={handleSaveAsset} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  دسته‌بندی دارایی
                </label>
                <select
                  value={assetForm.category_id}
                  onChange={(e) => {
                    const id = e.target.value;
                    const cat = categories.find((c) => String(c.id) === id);
                    const nextIsCash = cat?.slug === 'cash_irt';
                    setAssetForm((prev) => ({
                      ...prev,
                      category_id: id,
                      buy_currency: nextIsCash ? 'IRT' : prev.buy_currency,
                      buy_price_per_unit: nextIsCash
                        ? '1'
                        : !editingAsset && cat?.latest_price_irt
                        ? String(cat.latest_price_irt)
                        : prev.buy_price_per_unit,
                    }));
                  }}
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  required
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name.includes(`(${cat.unit})`)
                        ? cat.name
                        : `${cat.name} (${cat.unit})`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {isCashSelected
                    ? 'نام بانک یا حساب (مثال: بانک ملت، بلوبانک)'
                    : 'عنوان دلخواه (اختیاری)'}
                </label>
                <input
                  type="text"
                  value={assetForm.title}
                  onChange={(e) => setAssetForm({ ...assetForm, title: e.target.value })}
                  placeholder={
                    isCashSelected
                      ? 'مثال: حساب جاری بانک ملت یا پس‌انداز بلوبانک'
                      : 'مثال: خرید طلا آبان یا کیف پول اصلی'
                  }
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                  required={isCashSelected}
                />
              </div>

              {isCashSelected ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      مبلغ موجودی (تومان)
                    </label>
                    <FormattedNumberInput
                      value={assetForm.quantity}
                      onChange={(val) =>
                        setAssetForm({ ...assetForm, quantity: val })
                      }
                      allowDecimal={false}
                      showTomanWords={true}
                      placeholder="مثال: 25,000,000"
                      required
                    />
                  </div>
                  <JalaliDatePicker
                    label="تاریخ ثبت / موجودی (شمسی)"
                    value={assetForm.buy_date}
                    onChange={(iso) => setAssetForm({ ...assetForm, buy_date: iso })}
                  />
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        مقدار / تعداد
                      </label>
                      <FormattedNumberInput
                        value={assetForm.quantity}
                        onChange={(val) =>
                          setAssetForm({ ...assetForm, quantity: val })
                        }
                        allowDecimal={true}
                        placeholder="مثال: 10 یا 0.05"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        ارز قیمت خرید
                      </label>
                      <select
                        value={assetForm.buy_currency}
                        onChange={(e) =>
                          setAssetForm({
                            ...assetForm,
                            buy_currency: e.target.value as QuoteCurrency,
                          })
                        }
                        className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                      >
                        <option value="IRT">تومان (IRT)</option>
                        <option value="USD">دلار (USD)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        قیمت خرید هر واحد ({assetForm.buy_currency === 'USD' ? 'دلار' : 'تومان'})
                      </label>
                      <FormattedNumberInput
                        value={assetForm.buy_price_per_unit}
                        onChange={(val) =>
                          setAssetForm({
                            ...assetForm,
                            buy_price_per_unit: val,
                          })
                        }
                        allowDecimal={true}
                        showTomanWords={assetForm.buy_currency === 'IRT'}
                        placeholder={
                          assetForm.buy_currency === 'USD'
                            ? 'مثال: 1,250.5'
                            : 'مثال: 4,500,000'
                        }
                        required
                      />
                    </div>
                    <JalaliDatePicker
                      label="تاریخ خرید (شمسی)"
                      value={assetForm.buy_date}
                      onChange={(iso) => setAssetForm({ ...assetForm, buy_date: iso })}
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  توضیحات (اختیاری)
                </label>
                <textarea
                  rows={2}
                  value={assetForm.notes}
                  onChange={(e) => setAssetForm({ ...assetForm, notes: e.target.value })}
                  placeholder={
                    isCashSelected
                      ? 'شماره کارت، هدف پس‌انداز یا یادداشت...'
                      : 'محل نگهداری، صرافی یا یادداشت شخصی...'
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssetModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60"
                >
                  {submitting
                    ? 'در حال ذخیره...'
                    : editingAsset
                    ? 'ذخیره تغییرات'
                    : isCashSelected
                    ? 'ثبت موجودی بانک'
                    : 'ثبت دارایی'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Sale / Withdrawal Modal */}
      {sellingAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-slate-100">
                {sellingAsset.category_slug === 'cash_irt'
                  ? `ثبت برداشت: ${sellingAsset.title}`
                  : `ثبت فروش: ${sellingAsset.title}`}
              </h3>
              <button
                type="button"
                onClick={() => setSellingAsset(null)}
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

            <form onSubmit={handleRecordSale} className="space-y-3.5">
              <div className="text-xs text-slate-300 tabular-nums">
                موجودی فعلی: {formatNumberFa(sellingAsset.remaining_quantity, sellingAsset.category_slug === 'cash_irt' ? 0 : 6)}{' '}
                {sellingAsset.unit}
              </div>

              {sellingAsset.category_slug === 'cash_irt' ? (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    مبلغ برداشت (تومان)
                  </label>
                  <FormattedNumberInput
                    value={sellForm.sold_quantity}
                    onChange={(val) =>
                      setSellForm({ ...sellForm, sold_quantity: val })
                    }
                    allowDecimal={false}
                    showTomanWords={true}
                    placeholder="مثال: 5,000,000"
                    required
                  />
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        مقدار فروش
                      </label>
                      <FormattedNumberInput
                        value={sellForm.sold_quantity}
                        onChange={(val) =>
                          setSellForm({ ...sellForm, sold_quantity: val })
                        }
                        allowDecimal={true}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        ارز فروش
                      </label>
                      <select
                        value={sellForm.sell_currency}
                        onChange={(e) =>
                          setSellForm({
                            ...sellForm,
                            sell_currency: e.target.value as QuoteCurrency,
                          })
                        }
                        className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                      >
                        <option value="IRT">تومان</option>
                        <option value="USD">دلار</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      قیمت فروش هر واحد
                    </label>
                    <FormattedNumberInput
                      value={sellForm.sell_price_per_unit}
                      onChange={(val) =>
                        setSellForm({ ...sellForm, sell_price_per_unit: val })
                      }
                      allowDecimal={true}
                      showTomanWords={sellForm.sell_currency === 'IRT'}
                      required
                    />
                  </div>
                </>
              )}

              <JalaliDatePicker
                label={
                  sellingAsset.category_slug === 'cash_irt'
                    ? 'تاریخ برداشت (شمسی)'
                    : 'تاریخ فروش (شمسی)'
                }
                value={sellForm.sell_date}
                onChange={(iso) => setSellForm({ ...sellForm, sell_date: iso })}
              />

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  یادداشت (اختیاری)
                </label>
                <input
                  type="text"
                  value={sellForm.notes}
                  onChange={(e) => setSellForm({ ...sellForm, notes: e.target.value })}
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSellingAsset(null)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60"
                >
                  {submitting
                    ? 'در حال ثبت...'
                    : sellingAsset.category_slug === 'cash_irt'
                    ? 'تایید برداشت'
                    : 'تایید فروش'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Category Modal */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-slate-100">
                افزودن دسته‌بندی دارایی جدید
              </h3>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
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

            <form onSubmit={handleSaveCategory} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  نام دسته‌بندی
                </label>
                <input
                  type="text"
                  value={catForm.name}
                  onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                  placeholder="مثال: سولانا، ربع سکه یا شمش طلا"
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    بازار
                  </label>
                  <select
                    value={catForm.market}
                    onChange={(e) =>
                      setCatForm({ ...catForm, market: e.target.value as MarketType })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="iran">بازار ایران</option>
                    <option value="crypto">رمزارز</option>
                    <option value="global">بازار جهانی</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    واحد شمارش
                  </label>
                  <input
                    type="text"
                    value={catForm.unit}
                    onChange={(e) => setCatForm({ ...catForm, unit: e.target.value })}
                    placeholder="گرم، عدد، واحد..."
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                    required
                  />
                </div>
              </div>

              {catForm.market === 'crypto' && (
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    شناسه رمزارز در TGJU (اختیاری - برای دریافت خودکار قیمت)
                  </label>
                  <input
                    type="text"
                    value={catForm.symbol_code}
                    onChange={(e) =>
                      setCatForm({ ...catForm, symbol_code: e.target.value })
                    }
                    placeholder="مثال: solana یا toncoin"
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-slate-100 placeholder:text-slate-500"
                    dir="ltr"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60"
                >
                  {submitting ? 'در حال ثبت...' : 'ایجاد دسته‌بندی'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
