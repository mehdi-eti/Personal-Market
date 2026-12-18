'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  PieChart as PieChartIcon,
  Plus,
  Printer,
  Receipt,
  Repeat,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useAppShellPage } from '@/components/layout/AppShell';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import JalaliDatePicker from '@/components/ui/JalaliDatePicker';
import FastExpenseImportModal from '@/features/expenses/FastExpenseImportModal';
import RecurringTransactionsPanel from '@/features/recurring/RecurringTransactionsPanel';
import { redirectIfUnauthorized } from '@/lib/client-api';
import { downloadCsv } from '@/lib/csv-export';
import {
  formatJalaliDate,
  formatNumberFa,
  formatPercentFa,
  formatToman,
  getTehranIsoDate,
  isoDateToJalali,
  toPersianDigits,
} from '@/lib/jalali';
import type {
  BankAccount,
  BankAccountsOverview,
  ExpenseCategoryBreakdown,
  ExpenseCategoryKey,
  ExpenseRecord,
  ExpensesOverview,
  RecurringMode,
} from '@/types/finance';

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

const EXPENSE_CATEGORY_OPTIONS: Array<{
  key: ExpenseCategoryKey;
  label: string;
  color: string;
}> = [
  { key: 'food', label: 'خوراک و سوپرمارکت', color: '#14b8a6' },
  { key: 'housing', label: 'مسکن، اجاره و شارژ', color: '#3b82f6' },
  { key: 'utilities', label: 'قبوض، آب، برق و اینترنت', color: '#06b6d4' },
  { key: 'transport', label: 'حمل‌ونقل و خودرو', color: '#f59e0b' },
  { key: 'health', label: 'درمان و سلامت', color: '#10b981' },
  { key: 'entertainment', label: 'تفریح، سفر و رستوران', color: '#ec4899' },
  { key: 'shopping', label: 'پوشاک و خرید شخصی', color: '#8b5cf6' },
  { key: 'education', label: 'آموزش و کتاب', color: '#6366f1' },
  { key: 'other', label: 'سایر هزینه‌ها', color: '#64748b' },
];

const CATEGORY_MAP = new Map(
  EXPENSE_CATEGORY_OPTIONS.map((c) => [c.key, c])
);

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

interface ExpenseTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ExpenseCategoryBreakdown }>;
}

function ExpenseDonutTooltip({ active, payload }: ExpenseTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div
      dir="rtl"
      className="min-w-[190px] rounded-xl border border-slate-600/90 bg-slate-900 px-3.5 py-2.5 text-xs shadow-2xl shadow-black/80 space-y-1.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 font-semibold text-slate-100">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: item.color }}
          />
          <span>{item.label}</span>
        </div>
        <span className="font-extrabold text-slate-50 tabular-nums">
          {formatNumberFa(item.percent_of_total, 1)}٪
        </span>
      </div>
      <div className="pt-1 border-t border-slate-800 space-y-0.5 tabular-nums">
        <div className="font-bold text-teal-300">{formatToman(item.spent_irt)}</div>
        <div className="text-[11px] text-slate-400">
          {toPersianDigits(item.count)} تراکنش ثبت‌شده
        </div>
      </div>
    </div>
  );
}

export default function ExpensesView() {
  const router = useRouter();
  const isClient = useIsClient();

  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [data, setData] = useState<ExpensesOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategoryKey>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [recurringRefreshKey, setRecurringRefreshKey] = useState(0);
  const [openRecurringSignal, setOpenRecurringSignal] = useState(0);

  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [fastImportOpen, setFastImportOpen] = useState(false);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);

  // Expense Add / Edit Modal
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [expenseForm, setExpenseForm] = useState({
    title: '',
    category: 'food' as ExpenseCategoryKey,
    amount_irt: '',
    expense_date: getTehranIsoDate(),
    account_id: '',
    notes: '',
    recurringEnabled: false,
    recurringMode: 'auto_record' as RecurringMode,
    recurringDay: isoDateToJalali(getTehranIsoDate()).jd,
  });

  // Monthly Budget Modal
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [overallBudgetStr, setOverallBudgetStr] = useState('');
  const [categoryBudgetStrs, setCategoryBudgetStrs] = useState<
    Record<ExpenseCategoryKey, string>
  >({
    food: '',
    housing: '',
    utilities: '',
    transport: '',
    health: '',
    entertainment: '',
    shopping: '',
    education: '',
    other: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadExpenses = useCallback(
    async (monthParam?: string) => {
      const target = monthParam ?? selectedMonth;
      try {
        const qs = target ? `?month=${encodeURIComponent(target)}` : '';
        const [expRes, accRes] = await Promise.all([
          fetch(`/api/expenses${qs}`, { cache: 'no-store' }),
          fetch('/api/accounts', { cache: 'no-store' }),
        ]);
        if (redirectIfUnauthorized(expRes, router)) return;
        if (!expRes.ok) throw new Error('Failed');
        const json = (await expRes.json()) as ExpensesOverview;
        setError(null);
        setData(json);
        if (accRes.ok) {
          const accJson = (await accRes.json()) as BankAccountsOverview;
          setBankAccounts(accJson.accounts ?? []);
        }
      } catch {
        setError('خطا در دریافت اطلاعات هزینه‌ها و بودجه ماهانه');
      } finally {
        setLoading(false);
      }
    },
    [router, selectedMonth]
  );

  useEffect(() => {
    let cancelled = false;
    const qs = selectedMonth ? `?month=${encodeURIComponent(selectedMonth)}` : '';
    Promise.all([
      fetch(`/api/expenses${qs}`, { cache: 'no-store' }),
      fetch('/api/accounts', { cache: 'no-store' }),
    ])
      .then(async ([expRes, accRes]) => {
        if (redirectIfUnauthorized(expRes, router)) return null;
        if (!expRes.ok) throw new Error('Failed');
        const expJson = (await expRes.json()) as ExpensesOverview;
        const accJson = accRes.ok
          ? ((await accRes.json()) as BankAccountsOverview)
          : null;
        return { expJson, accJson };
      })
      .then((res) => {
        if (!cancelled && res) {
          setError(null);
          setData(res.expJson);
          if (res.accJson) {
            setBankAccounts(res.accJson.accounts ?? []);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('خطا در دریافت اطلاعات هزینه‌ها و بودجه ماهانه');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [router, selectedMonth]);

  const activeMonthKey = data?.month_key || selectedMonth;

  const filteredItems = useMemo(() => {
    const items = data?.items ?? [];
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const catLabel = CATEGORY_MAP.get(item.category)?.label ?? '';
      return (
        item.title.toLowerCase().includes(q) ||
        catLabel.toLowerCase().includes(q) ||
        (item.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [data?.items, categoryFilter, searchQuery]);

  const spentSlices = useMemo(
    () => (data?.category_breakdown ?? []).filter((c) => c.spent_irt > 0),
    [data?.category_breakdown]
  );

  const activeBankAccounts = useMemo(
    () => bankAccounts.filter((a) => a.is_active),
    [bankAccounts]
  );

  const defaultBankAccountId = useMemo(() => {
    const found =
      activeBankAccounts.find((a) => a.is_default) ?? activeBankAccounts[0] ?? null;
    return found ? String(found.id) : '';
  }, [activeBankAccounts]);

  const openAddExpense = () => {
    const today = getTehranIsoDate();
    setEditingExpense(null);
    setFormError(null);
    setExpenseForm({
      title: '',
      category: 'food',
      amount_irt: '',
      expense_date: today,
      account_id: defaultBankAccountId,
      notes: '',
      recurringEnabled: false,
      recurringMode: 'auto_record',
      recurringDay: isoDateToJalali(today).jd,
    });
    setExpenseModalOpen(true);
  };

  const openEditExpense = (record: ExpenseRecord) => {
    setEditingExpense(record);
    setFormError(null);
    setExpenseForm({
      title: record.title,
      category: record.category,
      amount_irt: String(record.amount_irt),
      expense_date: record.expense_date,
      account_id: record.account_id ? String(record.account_id) : '',
      notes: record.notes ?? '',
      recurringEnabled: false,
      recurringMode: 'auto_record',
      recurringDay: isoDateToJalali(record.expense_date).jd,
    });
    setExpenseModalOpen(true);
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFormError(null);

    try {
      const payload = {
        title: expenseForm.title.trim(),
        category: expenseForm.category,
        amount_irt: Number(expenseForm.amount_irt),
        expense_date: expenseForm.expense_date,
        account_id: expenseForm.account_id ? Number(expenseForm.account_id) : null,
        notes: expenseForm.notes.trim() || null,
        active_month: activeMonthKey || undefined,
        ...(!editingExpense && expenseForm.recurringEnabled
          ? {
              recurring: {
                enabled: true,
                mode: expenseForm.recurringMode,
                jalali_day: expenseForm.recurringDay,
              },
            }
          : {}),
      };
      const url = editingExpense
        ? `/api/expenses/${encodeURIComponent(editingExpense.id)}`
        : '/api/expenses';
      const method = editingExpense ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (redirectIfUnauthorized(res, router)) return;

      const json = (await res.json()) as ExpensesOverview & { error?: string };
      if (!res.ok) {
        setFormError(json.error || 'خطا در ذخیره‌سازی هزینه');
        return;
      }
      setData(json);
      if (!editingExpense && expenseForm.recurringEnabled) {
        setRecurringRefreshKey((prev) => prev + 1);
      }
      void fetch('/api/accounts', { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<BankAccountsOverview>) : null))
        .then((acc) => {
          if (acc) setBankAccounts(acc.accounts ?? []);
        })
        .catch(() => undefined);
      setExpenseModalOpen(false);
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    try {
      const qs = activeMonthKey ? `?month=${encodeURIComponent(activeMonthKey)}` : '';
      const res = await fetch(`/api/expenses/${encodeURIComponent(id)}${qs}`, {
        method: 'DELETE',
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as ExpensesOverview & { error?: string };
      if (!res.ok) {
        setError(json.error || 'خطا در حذف هزینه');
        return;
      }
      setConfirmDeleteId(null);
      setData(json);
      void fetch('/api/accounts', { cache: 'no-store' })
        .then((r) => (r.ok ? (r.json() as Promise<BankAccountsOverview>) : null))
        .then((acc) => {
          if (acc) setBankAccounts(acc.accounts ?? []);
        })
        .catch(() => undefined);
    } catch {
      setError('خطا در ارتباط با سرور هنگام حذف هزینه');
    }
  };

  const openBudgetModal = () => {
    const cfg = data?.budget_config;
    setFormError(null);
    setOverallBudgetStr(
      cfg && cfg.overall_monthly_budget_irt > 0
        ? String(cfg.overall_monthly_budget_irt)
        : ''
    );
    const nextCatStrs: Record<ExpenseCategoryKey, string> = {
      food: '',
      housing: '',
      utilities: '',
      transport: '',
      health: '',
      entertainment: '',
      shopping: '',
      education: '',
      other: '',
    };
    if (cfg?.category_budgets) {
      for (const opt of EXPENSE_CATEGORY_OPTIONS) {
        const val = cfg.category_budgets[opt.key] ?? 0;
        nextCatStrs[opt.key] = val > 0 ? String(val) : '';
      }
    }
    setCategoryBudgetStrs(nextCatStrs);
    setBudgetModalOpen(true);
  };

  const sumCategoryBudgetsPreview = useMemo(() => {
    return EXPENSE_CATEGORY_OPTIONS.reduce((sum, opt) => {
      const n = Number(categoryBudgetStrs[opt.key] || '0');
      return sum + (Number.isFinite(n) && n > 0 ? Math.round(n) : 0);
    }, 0);
  }, [categoryBudgetStrs]);

  const handleSaveBudgets = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFormError(null);

    try {
      const categoryBudgetsPayload: Record<string, number> = {};
      for (const opt of EXPENSE_CATEGORY_OPTIONS) {
        const raw = Number(categoryBudgetStrs[opt.key] || '0');
        categoryBudgetsPayload[opt.key] =
          Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : 0;
      }

      const overallRaw = Number(overallBudgetStr || '0');
      const res = await fetch('/api/expenses', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          overall_monthly_budget_irt:
            Number.isFinite(overallRaw) && overallRaw >= 0
              ? Math.round(overallRaw)
              : 0,
          category_budgets: categoryBudgetsPayload,
          active_month: activeMonthKey || undefined,
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;

      const json = (await res.json()) as ExpensesOverview & { error?: string };
      if (!res.ok) {
        setFormError(json.error || 'خطا در ذخیره‌سازی بودجه');
        return;
      }
      setData(json);
      setBudgetModalOpen(false);
    } catch {
      setFormError('خطا در ارتباط با سرور هنگام ذخیره بودجه');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const rows = filteredItems.map((item) => [
      item.title,
      CATEGORY_MAP.get(item.category)?.label ?? item.category,
      item.amount_irt,
      formatJalaliDate(item.expense_date),
      item.expense_date,
      item.notes ?? '',
    ]);
    downloadCsv(
      `hesabyar-expenses-${data.month_key}`,
      [
        'عنوان هزینه',
        'دسته‌بندی',
        'مبلغ (تومان)',
        'تاریخ شمسی',
        'تاریخ میلادی',
        'توضیحات',
      ],
      rows
    );
  };

  const budgetPct = data?.budget_used_percent;
  const clampedBudgetPct = Math.min(100, Math.max(0, budgetPct ?? 0));
  const isOverBudget = (budgetPct ?? 0) > 100;
  const isNearBudget = (budgetPct ?? 0) >= 85 && !isOverBudget;
  const freeCashPositive = (data?.remaining_free_cash_irt ?? 0) >= 0;

  useAppShellPage({
    title: 'هزینه‌های جاری و بودجه‌بندی ماهانه',
    subtitle: 'ثبت مخارج روزانه، کنترل سقف بودجه دسته‌بندی‌ها و محاسبه نقدینگی آزاد واقعی',
    onRefreshComplete: () => void loadExpenses(),
  });

  return (
    <>
      <div className="space-y-5 print:hidden">
      {error && (
        <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {importSuccessMsg && (
        <div className="rounded-xl border border-emerald-800/70 bg-emerald-950/50 px-4 py-3 text-xs sm:text-sm text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{importSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportSuccessMsg(null)}
            className="text-xs underline shrink-0 cursor-pointer"
          >
            بستن
          </button>
        </div>
      )}

      {/* Header Toolbar */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <select
            aria-label="انتخاب ماه شمسی"
            value={activeMonthKey}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-100"
          >
            {(data?.available_months ?? []).map((m) => (
              <option key={m.month_key} value={m.month_key}>
                {m.month_label} ({formatToman(m.total_spent_irt, false)})
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو در عنوان یا توضیحات..."
              className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 pr-9 pl-3 py-1.5 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <select
            aria-label="فیلتر دسته‌بندی هزینه"
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as 'all' | ExpenseCategoryKey)
            }
            className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs sm:text-sm text-slate-100"
          >
            <option value="all">همه دسته‌ها</option>
            {EXPENSE_CATEGORY_OPTIONS.map((cat) => (
              <option key={cat.key} value={cat.key}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!data || filteredItems.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs sm:text-sm font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>خروجی اکسل (CSV)</span>
          </button>

          <button
            type="button"
            onClick={openBudgetModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs sm:text-sm font-medium text-teal-300 hover:bg-slate-700 whitespace-nowrap cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>تنظیم بودجه ماهانه</span>
          </button>

          <button
            type="button"
            onClick={() => setOpenRecurringSignal((prev) => prev + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs sm:text-sm font-medium text-slate-200 hover:border-teal-500/50 hover:text-teal-300 whitespace-nowrap cursor-pointer"
          >
            <Repeat className="w-4 h-4 text-teal-400" />
            <span>هزینه تکرارشونده</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={!data}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs sm:text-sm font-medium text-slate-200 hover:border-teal-500/50 hover:text-teal-300 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-4 h-4 text-teal-400" />
            <span>خروجی چاپی / PDF ماهانه</span>
          </button>

          <button
            type="button"
            onClick={() => setFastImportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-500/40 bg-teal-950/50 px-3 py-2 text-xs sm:text-sm font-medium text-teal-200 hover:bg-teal-900/60 whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-teal-400" />
            <span>ورود سریع (پیامک / اکسل)</span>
          </button>

          <button
            type="button"
            onClick={openAddExpense}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-teal-500 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ثبت هزینه جدید</span>
          </button>
        </div>
      </section>

      {/* 4 KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1">
            <span>مجموع هزینه {data?.month_label ?? 'این ماه'}</span>
            <Receipt className="w-4 h-4 text-rose-400 shrink-0" />
          </div>
          {loading ? (
            <div className="h-7 w-32 bg-slate-800 rounded animate-pulse mt-1" />
          ) : (
            <>
              <div className="text-lg font-bold text-slate-50 tabular-nums">
                {formatToman(data?.total_spent_irt ?? 0)}
              </div>
              <div className="text-xs text-slate-400 mt-1 tabular-nums flex flex-wrap items-center gap-2">
                <span>
                  میانگین روزانه: {formatToman(data?.average_daily_spend_irt ?? 0)}
                </span>
                {data?.diff_vs_previous_month_percent !== null &&
                  data?.diff_vs_previous_month_percent !== undefined && (
                    <span
                      className={
                        data.diff_vs_previous_month_percent <= 0
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }
                    >
                      ({formatPercentFa(data.diff_vs_previous_month_percent)} نسبت به ماه قبل)
                    </span>
                  )}
              </div>
            </>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1">
            <span>وضعیت بودجه ماهانه</span>
            <PieChartIcon className="w-4 h-4 text-teal-400 shrink-0" />
          </div>
          {loading ? (
            <div className="h-7 w-32 bg-slate-800 rounded animate-pulse mt-1" />
          ) : (data?.total_budget_irt ?? 0) > 0 ? (
            <>
              <div
                className={`text-lg font-bold tabular-nums ${
                  isOverBudget
                    ? 'text-rose-400'
                    : isNearBudget
                    ? 'text-amber-300'
                    : 'text-emerald-400'
                }`}
              >
                {formatNumberFa(budgetPct ?? 0, 1)}٪ مصرف‌شده
              </div>
              <div className="text-xs text-slate-400 mt-1 tabular-nums">
                {(data?.remaining_budget_irt ?? 0) >= 0
                  ? `مانده: ${formatToman(data?.remaining_budget_irt ?? 0)}`
                  : `اضافه‌خرج: ${formatToman(Math.abs(data?.remaining_budget_irt ?? 0))}`}
              </div>
            </>
          ) : (
            <>
              <div className="text-base font-bold text-slate-300 mt-1">
                تنظیم نشده
              </div>
              <button
                type="button"
                onClick={openBudgetModal}
                className="text-xs text-teal-400 hover:text-teal-300 mt-1 cursor-pointer"
              >
                تعیین سقف بودجه ماهانه
              </button>
            </>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1">
            <span>نقدینگی آزاد واقعی این ماه</span>
            {freeCashPositive ? (
              <ArrowUpRight className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <ArrowDownLeft className="w-4 h-4 text-rose-400 shrink-0" />
            )}
          </div>
          {loading ? (
            <div className="h-7 w-32 bg-slate-800 rounded animate-pulse mt-1" />
          ) : (
            <>
              <div
                className={`text-lg font-bold tabular-nums ${
                  freeCashPositive ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatToman(data?.remaining_free_cash_irt ?? 0)}
              </div>
              <div className="text-xs text-slate-400 mt-1 tabular-nums">
                درآمد ماه ({formatToman(data?.current_month_income_irt ?? 0, false)}) − اقساط − هزینه
              </div>
            </>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1">
            <span>بیشترین دسته هزینه</span>
            <Wallet className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          {loading ? (
            <div className="h-7 w-32 bg-slate-800 rounded animate-pulse mt-1" />
          ) : data?.top_category ? (
            <>
              <div className="text-base font-bold text-slate-100 truncate mt-0.5">
                {data.top_category.label}
              </div>
              <div className="text-xs text-slate-400 mt-1 tabular-nums">
                {formatToman(data.top_category.spent_irt)} (
                {formatNumberFa(data.top_category.percent_of_total, 1)}٪ از کل)
              </div>
            </>
          ) : (
            <div className="text-sm font-medium text-slate-400 mt-1">
              هزینه‌ای در این ماه ثبت نشده
            </div>
          )}
        </div>
      </section>

      {/* Recurring Monthly Expenses Section & Reminders */}
      <RecurringTransactionsPanel
        scope="expense"
        externalRefreshKey={recurringRefreshKey}
        openCreateSignal={openRecurringSignal}
        onDataChanged={() => void loadExpenses()}
      />

      {/* Budget Progress & Category Breakdown Section */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 sm:p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-100">
              توزیع هزینه‌ها و وضعیت بودجه دسته‌بندی‌ها
            </h2>
            <p className="text-xs text-slate-400">
              نمای گرافیکی سهم هر دسته از مخارج {data?.month_label ?? 'ماه'} و مقایسه با سقف بودجه تعیین‌شده
            </p>
          </div>
          {(data?.total_budget_irt ?? 0) > 0 && (
            <div className="text-xs text-slate-300 tabular-nums">
              سقف کل بودجه ماه:{' '}
              <span className="font-bold text-slate-100">
                {formatToman(data?.total_budget_irt ?? 0)}
              </span>
            </div>
          )}
        </div>

        {(data?.total_budget_irt ?? 0) > 0 && (
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
              <span className="text-slate-300">
                مصرف کل بودجه ماه:{' '}
                <strong
                  className={
                    isOverBudget
                      ? 'text-rose-400'
                      : isNearBudget
                      ? 'text-amber-300'
                      : 'text-teal-300'
                  }
                >
                  {formatNumberFa(budgetPct ?? 0, 1)}٪
                </strong>
              </span>
              <span className="text-slate-400">
                {formatToman(data?.total_spent_irt ?? 0)} از{' '}
                {formatToman(data?.total_budget_irt ?? 0)}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-300 ${
                  isOverBudget
                    ? 'bg-rose-500'
                    : isNearBudget
                    ? 'bg-amber-500'
                    : 'bg-teal-500'
                }`}
                style={{ width: `${clampedBudgetPct}%` }}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Donut Chart */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center gap-3 lg:border-l lg:border-slate-800/80 lg:pl-6">
            {spentSlices.length === 0 ? (
              <div className="w-full rounded-xl border border-dashed border-slate-700 bg-slate-950/40 p-6 text-center text-xs text-slate-400">
                با ثبت اولین هزینه در این ماه، نمودار سهم دسته‌بندی‌ها رسم می‌شود.
              </div>
            ) : (
              <div
                className="relative w-[220px] h-[220px] flex items-center justify-center"
                dir="ltr"
              >
                <div className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center">
                  <div className="w-[132px] h-[132px] rounded-full bg-slate-950/90 border border-slate-800/90 shadow-inner flex flex-col items-center justify-center text-center px-3">
                    <span className="text-[10px] font-medium text-slate-400">
                      جمع مخارج
                    </span>
                    <span className="text-base font-extrabold text-rose-300 tabular-nums leading-tight mt-1">
                      {formatCompactToman(data?.total_spent_irt ?? 0) ??
                        formatToman(data?.total_spent_irt ?? 0, false)}
                    </span>
                    <span className="text-[10px] text-slate-400 tabular-nums mt-1">
                      {toPersianDigits(data?.items.length ?? 0)} هزینه
                    </span>
                  </div>
                </div>

                <div className="relative z-20 w-full h-full">
                  {isClient ? (
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <PieChart>
                        <Pie
                          data={spentSlices}
                          dataKey="spent_irt"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius={70}
                          outerRadius={94}
                          startAngle={90}
                          endAngle={-270}
                          paddingAngle={spentSlices.length > 1 ? 1.5 : 0}
                          cornerRadius={4}
                          stroke="#090f1d"
                          strokeWidth={1.5}
                          isAnimationActive={false}
                        >
                          {spentSlices.map((entry) => (
                            <Cell key={entry.category} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          content={<ExpenseDonutTooltip />}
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
            )}
          </div>

          {/* Per-Category Breakdown Bars */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(data?.category_breakdown ?? []).map((cat) => {
              const hasBudget = cat.budget_irt > 0;
              const usedPct = cat.budget_used_percent;
              const barPct = hasBudget
                ? Math.min(100, Math.max(0, usedPct ?? 0))
                : Math.min(100, Math.max(0, cat.percent_of_total));
              const barColor =
                hasBudget && (usedPct ?? 0) > 100
                  ? '#f43f5e'
                  : hasBudget && (usedPct ?? 0) >= 85
                  ? '#f59e0b'
                  : cat.color;

              return (
                <div
                  key={cat.category}
                  className="rounded-xl border border-slate-800/90 bg-slate-950/60 px-3 py-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="font-semibold text-slate-100 truncate">
                        {cat.label}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-slate-300 tabular-nums shrink-0">
                      {hasBudget
                        ? `${formatNumberFa(usedPct ?? 0, 0)}٪ بودجه`
                        : `${formatNumberFa(cat.percent_of_total, 1)}٪`}
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${barPct}%`,
                        backgroundColor: barColor,
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
                    <span className="font-medium text-slate-200">
                      {formatToman(cat.spent_irt)}
                    </span>
                    <span>
                      {hasBudget
                        ? `سقف: ${formatToman(cat.budget_irt, false)}`
                        : `${toPersianDigits(cat.count)} مورد`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Expenses List */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/90 shadow-lg shadow-slate-950/40 overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            <div className="h-12 bg-slate-800 rounded-lg animate-pulse" />
            <div className="h-12 bg-slate-800 rounded-lg animate-pulse" />
          </div>
        ) : (data?.items.length ?? 0) === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-300">
              در ماه «{data?.month_label}» هنوز هیچ هزینه‌ای ثبت نشده است.
            </p>
            <button
              type="button"
              onClick={openAddExpense}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-500 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>ثبت اولین هزینه</span>
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-8 text-center space-y-2.5">
            <p className="text-sm text-slate-400">
              هیچ هزینه‌ای با فیلتر یا جستجوی فعلی یافت نشد.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('all');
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
                    <th className="py-3.5 px-4 whitespace-nowrap">عنوان هزینه</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">دسته‌بندی</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">تاریخ</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">مبلغ</th>
                    <th className="py-3.5 px-4 whitespace-nowrap text-left">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredItems.map((item) => {
                    const cat = CATEGORY_MAP.get(item.category);
                    const isConfirming = confirmDeleteId === item.id;
                    return (
                      <tr
                        key={item.id}
                        className="bg-slate-900/40 even:bg-slate-950/35 hover:bg-teal-950/20 transition-colors"
                      >
                        <td className="py-3.5 px-4 align-middle">
                          <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                            <span>{item.title}</span>
                            {item.recurring_id && (
                              <span
                                title="ثبت‌شده از برنامه تکرارشونده ماهانه"
                                className="inline-flex items-center gap-1 text-[11px] font-normal text-teal-300"
                              >
                                <Repeat className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          {item.account_title && (
                            <div className="text-[11px] text-teal-300/90 mt-0.5 inline-flex items-center gap-1">
                              <CreditCard className="w-3 h-3 shrink-0" />
                              <span>برداشت از: {item.account_title}</span>
                            </div>
                          )}
                          {item.notes && (
                            <div className="text-xs text-slate-400 mt-0.5 truncate max-w-xs">
                              {item.notes}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-xs text-slate-200">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: cat?.color ?? '#64748b' }}
                            />
                            <span>{cat?.label ?? item.category}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums text-xs text-slate-300">
                          {formatJalaliDate(item.expense_date)}
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums font-bold text-rose-300">
                          {formatToman(item.amount_irt)}
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditExpense(item)}
                              title="ویرایش هزینه"
                              className="p-2 rounded-lg border border-slate-700/80 bg-slate-800/60 text-slate-300 hover:bg-slate-700 hover:text-slate-100 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {isConfirming ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteExpense(item.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                                >
                                  تایید حذف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                                >
                                  لغو
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(item.id)}
                                title="حذف هزینه"
                                className="p-2 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
            <div className="md:hidden divide-y divide-slate-800">
              {filteredItems.map((item) => {
                const cat = CATEGORY_MAP.get(item.category);
                const isConfirming = confirmDeleteId === item.id;
                return (
                  <div key={item.id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
                          <span>{item.title}</span>
                          {item.recurring_id && (
                            <Repeat className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-400 mt-0.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: cat?.color ?? '#64748b' }}
                          />
                          <span>
                            {cat?.label ?? item.category} ·{' '}
                            {formatJalaliDate(item.expense_date)}
                          </span>
                        </div>
                        {item.account_title && (
                          <div className="text-[11px] text-teal-300/90 mt-1 inline-flex items-center gap-1">
                            <CreditCard className="w-3 h-3 shrink-0" />
                            <span>{item.account_title}</span>
                          </div>
                        )}
                      </div>
                      <div className="text-sm font-extrabold text-rose-300 tabular-nums">
                        {formatToman(item.amount_irt)}
                      </div>
                    </div>
                    {item.notes && (
                      <p className="text-slate-400 leading-5">{item.notes}</p>
                    )}
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditExpense(item)}
                        className="flex-1 min-h-[38px] rounded-lg border border-slate-700 bg-slate-800 text-slate-200 font-medium cursor-pointer"
                      >
                        ویرایش
                      </button>
                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDeleteExpense(item.id)}
                            className="min-h-[38px] px-3 rounded-lg bg-rose-600 text-white font-medium cursor-pointer"
                          >
                            تایید حذف
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[38px] px-3 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
                          >
                            لغو
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="min-h-[38px] px-3 rounded-lg border border-rose-800/70 text-rose-400 font-medium cursor-pointer"
                        >
                          حذف
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Add / Edit Expense Modal */}
      {expenseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-slate-100">
                {editingExpense ? 'ویرایش هزینه' : 'ثبت هزینه روزانه جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-3 rounded-lg border border-rose-800/70 bg-rose-950/50 p-2.5 text-xs text-rose-200">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveExpense} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  عنوان هزینه
                </label>
                <input
                  type="text"
                  value={expenseForm.title}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, title: e.target.value })
                  }
                  placeholder="مثال: خرید سوپرمارکت، قبض برق یا بنزین"
                  maxLength={120}
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  دسته‌بندی هزینه
                </label>
                <select
                  value={expenseForm.category}
                  onChange={(e) =>
                    setExpenseForm({
                      ...expenseForm,
                      category: e.target.value as ExpenseCategoryKey,
                    })
                  }
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                >
                  {EXPENSE_CATEGORY_OPTIONS.map((cat) => (
                    <option key={cat.key} value={cat.key}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    مبلغ هزینه (تومان)
                  </label>
                  <FormattedNumberInput
                    value={expenseForm.amount_irt}
                    onChange={(val) =>
                      setExpenseForm({ ...expenseForm, amount_irt: val })
                    }
                    allowDecimal={false}
                    showTomanWords={true}
                    placeholder="مثال: 850,000"
                    required
                  />
                </div>

                <JalaliDatePicker
                  label="تاریخ هزینه (شمسی)"
                  value={expenseForm.expense_date}
                  onChange={(iso) =>
                    setExpenseForm({
                      ...expenseForm,
                      expense_date: iso,
                      recurringDay: isoDateToJalali(iso).jd,
                    })
                  }
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    برداشت از حساب / کارت بانکی
                  </label>
                  <Link
                    href="/accounts"
                    className="text-[11px] text-teal-400 hover:text-teal-300"
                  >
                    مدیریت حساب‌ها
                  </Link>
                </div>
                <select
                  value={expenseForm.account_id}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, account_id: e.target.value })
                  }
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                >
                  <option value="">بدون اتصال به حساب بانکی (فقط ثبت در دفتر هزینه)</option>
                  {bankAccounts
                    .filter((a) => a.is_active || String(a.id) === expenseForm.account_id)
                    .map((acc) => (
                      <option key={acc.id} value={String(acc.id)}>
                        {acc.title} — موجودی: {formatToman(acc.balance_irt, false)} تومان
                        {!acc.is_active ? ' (غیرفعال)' : ''}
                      </option>
                    ))}
                </select>
                {(() => {
                  if (!expenseForm.account_id) return null;
                  const acc = bankAccounts.find(
                    (a) => String(a.id) === expenseForm.account_id
                  );
                  const amt = Number(expenseForm.amount_irt || '0');
                  if (!acc || !Number.isFinite(amt) || amt <= 0) return null;
                  if (!editingExpense && amt > acc.balance_irt) {
                    return (
                      <p className="text-[11px] text-amber-300 mt-1 tabular-nums">
                        مبلغ هزینه از موجودی فعلی «{acc.title}» (
                        {formatToman(acc.balance_irt)}) بیشتر است.
                      </p>
                    );
                  }
                  return null;
                })()}
              </div>

              {!editingExpense && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-3">
                  <label className="flex items-center justify-between gap-2.5 cursor-pointer">
                    <div className="flex items-center gap-2 min-w-0">
                      <Repeat className="w-4 h-4 text-teal-400 shrink-0" />
                      <div>
                        <span className="text-xs font-semibold text-slate-100 block">
                          تکرار ماهانه (هزینه ثابت)
                        </span>
                        <span className="text-[11px] text-slate-400">
                          مشابه کارهای تکراری، هر ماه ثبت خودکار یا یادآوری شود
                        </span>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={expenseForm.recurringEnabled}
                      onChange={(e) =>
                        setExpenseForm({
                          ...expenseForm,
                          recurringEnabled: e.target.checked,
                        })
                      }
                      className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-teal-500 focus:ring-teal-500 shrink-0"
                    />
                  </label>

                  {expenseForm.recurringEnabled && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800/80">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          روش اجرا در ماه بعد
                        </label>
                        <select
                          value={expenseForm.recurringMode}
                          onChange={(e) =>
                            setExpenseForm({
                              ...expenseForm,
                              recurringMode: e.target.value as RecurringMode,
                            })
                          }
                          className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                        >
                          <option value="auto_record">ثبت خودکار ماهانه</option>
                          <option value="reminder">یادآوری ماهانه</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          روز تکرار در ماه شمسی
                        </label>
                        <select
                          value={expenseForm.recurringDay}
                          onChange={(e) =>
                            setExpenseForm({
                              ...expenseForm,
                              recurringDay: Number(e.target.value),
                            })
                          }
                          className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 tabular-nums"
                        >
                          {Array.from({ length: 31 }, (_, idx) => idx + 1).map(
                            (d) => (
                              <option key={d} value={d}>
                                روز {toPersianDigits(d)} هر ماه
                              </option>
                            )
                          )}
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  توضیحات (اختیاری)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={expenseForm.notes}
                  onChange={(e) =>
                    setExpenseForm({ ...expenseForm, notes: e.target.value })
                  }
                  placeholder="جزئیات خرید یا کارت بانکی..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'در حال ذخیره...' : 'ذخیره هزینه'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Monthly Budget Modal */}
      {budgetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-100">
                  تنظیم سقف بودجه ماهانه
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  سقف کل ماه و بودجه تفکیکی هر دسته را مشخص کنید (خالی یا صفر = بدون محدودیت)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBudgetModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-3 rounded-lg border border-rose-800/70 bg-rose-950/50 p-2.5 text-xs text-rose-200">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveBudgets} className="space-y-4">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-200">
                    سقف کل بودجه مخارج ماهانه (تومان)
                  </label>
                  {sumCategoryBudgetsPreview > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setOverallBudgetStr(String(sumCategoryBudgetsPreview))
                      }
                      className="text-[11px] text-teal-400 hover:text-teal-300 cursor-pointer tabular-nums"
                    >
                      اعمال جمع دسته‌ها ({formatToman(sumCategoryBudgetsPreview)})
                    </button>
                  )}
                </div>
                <FormattedNumberInput
                  value={overallBudgetStr}
                  onChange={setOverallBudgetStr}
                  allowDecimal={false}
                  showTomanWords={true}
                  placeholder="مثلاً: 20,000,000 (در صورت خالی بودن، جمع دسته‌ها ملاک است)"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {EXPENSE_CATEGORY_OPTIONS.map((cat) => (
                  <div key={cat.key}>
                    <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span>{cat.label}</span>
                    </label>
                    <FormattedNumberInput
                      value={categoryBudgetStrs[cat.key]}
                      onChange={(val) =>
                        setCategoryBudgetStrs((prev) => ({
                          ...prev,
                          [cat.key]: val,
                        }))
                      }
                      allowDecimal={false}
                      showTomanWords={true}
                      placeholder="۰ (بدون سقف)"
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setBudgetModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'در حال ذخیره...' : 'ذخیره بودجه ماهانه'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <FastExpenseImportModal
        open={fastImportOpen}
        onClose={() => setFastImportOpen(false)}
        bankAccounts={bankAccounts}
        activeMonthKey={activeMonthKey}
        onImported={(overview, importedCount) => {
          setData(overview);
          setImportSuccessMsg(
            `${toPersianDigits(importedCount)} هزینه جدید با موفقیت به‌صورت گروهی ثبت و موجودی حساب‌ها به‌روزرسانی شد.`
          );
          void fetch('/api/accounts', { cache: 'no-store' })
            .then((r) => (r.ok ? (r.json() as Promise<BankAccountsOverview>) : null))
            .then((acc) => {
              if (acc) setBankAccounts(acc.accounts ?? []);
            })
            .catch(() => undefined);
        }}
      />
      </div>

      {/* Print-Only Clean Light-Paper Monthly Expense Report */}
      {data && (
        <div
          dir="rtl"
          className="hidden print:block bg-white text-slate-900 space-y-5 text-xs"
        >
          <div className="border-b-2 border-slate-300 pb-3 flex items-start justify-between gap-4">
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                گزارش ماهانه هزینه‌ها و بودجه — {data.month_label}
              </h1>
              <p className="text-xs text-slate-600 mt-1">
                حساب‌یار شخصی | تعداد تراکنش‌های فیلترشده: {toPersianDigits(filteredItems.length)} مورد
              </p>
            </div>
            <div className="text-left text-xs text-slate-600 tabular-nums">
              <div>تاریخ تهیه گزارش: {formatJalaliDate(getTehranIsoDate())}</div>
              <div>کد دوره: {toPersianDigits(data.month_key)}</div>
            </div>
          </div>

          {/* Print Summary KPI Grid */}
          <div className="grid grid-cols-3 gap-3 print-avoid-break">
            <div className="rounded-lg border border-slate-300 p-3">
              <div className="text-[11px] text-slate-600">مجموع هزینه ماه</div>
              <div className="text-sm font-bold text-slate-900 mt-1 tabular-nums">
                {formatToman(data.total_spent_irt)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                میانگین روزانه: {formatToman(data.average_daily_spend_irt)}
              </div>
            </div>

            <div className="rounded-lg border border-slate-300 p-3">
              <div className="text-[11px] text-slate-600">وضعیت بودجه ماهانه</div>
              <div className="text-sm font-bold text-slate-900 mt-1 tabular-nums">
                {data.total_budget_irt > 0
                  ? `${formatNumberFa(data.budget_used_percent ?? 0, 1)}٪ از ${formatToman(data.total_budget_irt)}`
                  : 'بودجه‌ای تنظیم نشده'}
              </div>
              {data.total_budget_irt > 0 && (
                <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {data.remaining_budget_irt >= 0
                    ? `مانده بودجه: ${formatToman(data.remaining_budget_irt)}`
                    : `مازاد مصرف: ${formatToman(Math.abs(data.remaining_budget_irt))}`}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-slate-300 p-3">
              <div className="text-[11px] text-slate-600">نقدینگی آزاد باقیمانده</div>
              <div className="text-sm font-bold text-slate-900 mt-1 tabular-nums">
                {formatToman(data.remaining_free_cash_irt)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                درآمد ماه: {formatToman(data.current_month_income_irt, false)} | اقساط:{' '}
                {formatToman(data.monthly_installments_irt, false)}
              </div>
            </div>
          </div>

          {/* Print Category Breakdown */}
          <div className="print-avoid-break space-y-2">
            <h2 className="text-sm font-bold text-slate-900">خلاصه تفکیک دسته‌بندی‌ها</h2>
            <table className="w-full text-right border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100 text-slate-800">
                  <th className="border border-slate-300 px-2.5 py-2">دسته‌بندی</th>
                  <th className="border border-slate-300 px-2.5 py-2">تعداد</th>
                  <th className="border border-slate-300 px-2.5 py-2">مبلغ هزینه (تومان)</th>
                  <th className="border border-slate-300 px-2.5 py-2">سهم از کل</th>
                  <th className="border border-slate-300 px-2.5 py-2">سقف بودجه</th>
                </tr>
              </thead>
              <tbody>
                {data.category_breakdown
                  .filter((c) => c.spent_irt > 0 || c.budget_irt > 0)
                  .map((cat) => (
                    <tr key={cat.category}>
                      <td className="border border-slate-300 px-2.5 py-1.5 font-medium">
                        {cat.label}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 tabular-nums">
                        {toPersianDigits(cat.count)}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 tabular-nums font-semibold">
                        {formatToman(cat.spent_irt)}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 tabular-nums">
                        {formatNumberFa(cat.percent_of_total, 1)}٪
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 tabular-nums">
                        {cat.budget_irt > 0 ? formatToman(cat.budget_irt) : '—'}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>

          {/* Print Full Transactions Table */}
          <div className="space-y-2">
            <h2 className="text-sm font-bold text-slate-900">ریز تراکنش‌های هزینه</h2>
            {filteredItems.length === 0 ? (
              <p className="text-xs text-slate-600 border border-slate-300 rounded p-3">
                تراکنشی در این دوره با فیلتر فعلی ثبت نشده است.
              </p>
            ) : (
              <table className="w-full text-right border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-100 text-slate-800">
                    <th className="border border-slate-300 px-2 py-2">ردیف</th>
                    <th className="border border-slate-300 px-2 py-2">تاریخ</th>
                    <th className="border border-slate-300 px-2 py-2">عنوان هزینه</th>
                    <th className="border border-slate-300 px-2 py-2">دسته‌بندی</th>
                    <th className="border border-slate-300 px-2 py-2">حساب بانکی</th>
                    <th className="border border-slate-300 px-2 py-2">مبلغ (تومان)</th>
                    <th className="border border-slate-300 px-2 py-2">توضیحات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item, idx) => (
                    <tr key={item.id}>
                      <td className="border border-slate-300 px-2 py-1.5 tabular-nums">
                        {toPersianDigits(idx + 1)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 tabular-nums whitespace-nowrap">
                        {formatJalaliDate(item.expense_date)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 font-medium">
                        {item.title}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5">
                        {CATEGORY_MAP.get(item.category)?.label ?? item.category}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5">
                        {item.account_title ?? '—'}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 tabular-nums font-semibold whitespace-nowrap">
                        {formatToman(item.amount_irt, false)}
                      </td>
                      <td className="border border-slate-300 px-2 py-1.5 text-slate-600">
                        {item.notes ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </>
  );
}
