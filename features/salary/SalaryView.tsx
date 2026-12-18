'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Plus,
  ReceiptText,
  Save,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useAppShellPage } from '@/components/layout/AppShell';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import JalaliDatePicker from '@/components/ui/JalaliDatePicker';
import RecurringTransactionsPanel from '@/features/recurring/RecurringTransactionsPanel';
import MonthlyIncomeHistorySection from '@/features/salary/MonthlyIncomeHistorySection';
import SalaryObligationsChart from '@/features/salary/SalaryObligationsChart';
import { redirectIfUnauthorized } from '@/lib/client-api';
import {
  formatJalaliDate,
  formatNumberFa,
  formatPercentFa,
  formatToman,
  getTehranIsoDate,
  toPersianDigits,
} from '@/lib/jalali';
import {
  getRecurringCategoryMeta,
  INCOME_CATEGORY_ITEMS,
} from '@/lib/recurring-utils';
import type {
  BankAccount,
  BankAccountsOverview,
  IncomeCategoryKey,
  MonthlySalaryOverview,
} from '@/types/finance';

export default function SalaryView() {
  const router = useRouter();
  const [data, setData] = useState<MonthlySalaryOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);

  // Form states
  const [title, setTitle] = useState('حقوق ثابت ماهانه');
  const [amountStr, setAmountStr] = useState('');
  const [payDay, setPayDay] = useState(1);
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [defaultAccountId, setDefaultAccountId] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [notes, setNotes] = useState('');

  // Quick salary deposit & manual income deposit
  const [creditAccountOverrideId, setCreditAccountOverrideId] = useState('');
  const [creditingSalary, setCreditingSalary] = useState(false);

  const [incomeModalOpen, setIncomeModalOpen] = useState(false);
  const [incomeSubmitting, setIncomeSubmitting] = useState(false);
  const [incomeFormError, setIncomeFormError] = useState<string | null>(null);
  const [incomeForm, setIncomeForm] = useState({
    title: '',
    category: 'other' as IncomeCategoryKey,
    amount_irt: '',
    income_date: getTehranIsoDate(),
    account_id: '',
    notes: '',
  });
  const [confirmDeleteIncomeId, setConfirmDeleteIncomeId] = useState<string | null>(null);
  const [deletingIncomeId, setDeletingIncomeId] = useState<string | null>(null);

  const hydrateForm = useCallback((overview: MonthlySalaryOverview) => {
    setTitle(overview.config.title || 'حقوق ثابت ماهانه');
    setAmountStr(
      overview.config.amount_irt > 0 ? String(overview.config.amount_irt) : ''
    );
    setPayDay(overview.config.pay_day || 1);
    setEffectiveFrom(overview.config.effective_from || '');
    setDefaultAccountId(
      overview.config.default_account_id
        ? String(overview.config.default_account_id)
        : ''
    );
    setIsActive(overview.config.is_active);
    setNotes(overview.config.notes || '');
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [salRes, accRes] = await Promise.all([
        fetch('/api/salary', { cache: 'no-store' }),
        fetch('/api/accounts', { cache: 'no-store' }),
      ]);
      if (redirectIfUnauthorized(salRes, router)) return;
      if (!salRes.ok) throw new Error('Failed');
      const json = (await salRes.json()) as MonthlySalaryOverview;
      setData(json);
      hydrateForm(json);
      if (accRes.ok) {
        const accJson = (await accRes.json()) as BankAccountsOverview;
        setBankAccounts(accJson.accounts ?? []);
      }
      setError(null);
    } catch {
      setError('خطا در دریافت اطلاعات حقوق ماهانه.');
    } finally {
      setLoading(false);
    }
  }, [hydrateForm, router]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/salary', { cache: 'no-store' }),
      fetch('/api/accounts', { cache: 'no-store' }),
    ])
      .then(async ([salRes, accRes]) => {
        if (redirectIfUnauthorized(salRes, router)) return null;
        if (!salRes.ok) throw new Error('Failed');
        const salJson = (await salRes.json()) as MonthlySalaryOverview;
        const accJson = accRes.ok
          ? ((await accRes.json()) as BankAccountsOverview)
          : null;
        return { salJson, accJson };
      })
      .then((res) => {
        if (!cancelled && res) {
          setData(res.salJson);
          hydrateForm(res.salJson);
          if (res.accJson) {
            setBankAccounts(res.accJson.accounts ?? []);
          }
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('خطا در دریافت اطلاعات حقوق ماهانه.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hydrateForm, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const parsedAmount = Number(amountStr || '0');
    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError('لطفاً مبلغ حقوق ماهانه را به صورت عدد معتبر وارد کنید.');
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    setConfirmReset(false);

    try {
      const res = await fetch('/api/salary', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          amount_irt: Math.round(parsedAmount),
          pay_day: payDay,
          effective_from: effectiveFrom,
          default_account_id: defaultAccountId ? Number(defaultAccountId) : null,
          is_active: isActive,
          notes: notes.trim() || null,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        router.replace('/login');
        router.refresh();
        return;
      }
      const json = (await res.json()) as MonthlySalaryOverview & {
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || 'خطا در ذخیره‌سازی حقوق ماهانه.');
        return;
      }
      setData(json);
      hydrateForm(json);
      setNotice(
        'مبلغ حقوق ماهانه با موفقیت ذخیره شد و در گزارش‌های سود و زیان لحاظ گردید.'
      );
    } catch {
      setError('خطا در ارتباط با سرور هنگام ذخیره حقوق ماهانه.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    if (deleting) return;
    setDeleting(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch('/api/salary', { method: 'DELETE' });
      if (res.status === 401 || res.status === 403) {
        router.replace('/login');
        router.refresh();
        return;
      }
      if (!res.ok) throw new Error('Failed');
      const json = (await res.json()) as MonthlySalaryOverview;
      setData(json);
      hydrateForm(json);
      setConfirmReset(false);
      setNotice('اطلاعات حقوق ماهانه پاک شد.');
    } catch {
      setError('خطا در حذف اطلاعات حقوق ماهانه.');
    } finally {
      setDeleting(false);
    }
  };

  const activeBankAccounts = useMemo(
    () => bankAccounts.filter((a) => a.is_active),
    [bankAccounts]
  );

  const fallbackBankAccountId = useMemo(() => {
    if (defaultAccountId && activeBankAccounts.some((a) => String(a.id) === defaultAccountId)) {
      return defaultAccountId;
    }
    const chosen =
      activeBankAccounts.find((a) => a.is_default) ?? activeBankAccounts[0] ?? null;
    return chosen ? String(chosen.id) : '';
  }, [activeBankAccounts, defaultAccountId]);

  const effectiveCreditAccountId = creditAccountOverrideId || fallbackBankAccountId;

  const handleCreditMonthlySalary = async () => {
    if (creditingSalary || !effectiveCreditAccountId) return;
    setCreditingSalary(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/accounts/salary-credit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          account_id: Number(effectiveCreditAccountId),
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        salary_overview?: MonthlySalaryOverview;
        accounts_overview?: BankAccountsOverview;
        error?: string;
      };
      if (!res.ok) {
        setError(json.error || 'خطا در ثبت واریز حقوق به حساب بانکی');
        return;
      }
      if (json.salary_overview) {
        setData(json.salary_overview);
        hydrateForm(json.salary_overview);
      }
      if (json.accounts_overview) {
        setBankAccounts(json.accounts_overview.accounts ?? []);
      }
      setNotice('واریز حقوق این ماه با موفقیت به موجودی حساب بانکی اضافه شد.');
    } catch {
      setError('خطا در ارتباط با سرور هنگام واریز حقوق');
    } finally {
      setCreditingSalary(false);
    }
  };

  const openManualIncomeModal = () => {
    setIncomeFormError(null);
    setIncomeForm({
      title: '',
      category: 'other',
      amount_irt: '',
      income_date: getTehranIsoDate(),
      account_id: fallbackBankAccountId,
      notes: '',
    });
    setIncomeModalOpen(true);
  };

  const handleSaveManualIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (incomeSubmitting) return;
    const amount = Number(incomeForm.amount_irt);
    if (!incomeForm.title.trim()) {
      setIncomeFormError('عنوان درآمد یا واریز را وارد کنید.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setIncomeFormError('مبلغ باید بزرگ‌تر از صفر باشد.');
      return;
    }

    setIncomeSubmitting(true);
    setIncomeFormError(null);
    setNotice(null);

    try {
      const res = await fetch('/api/accounts/income', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: incomeForm.title.trim(),
          category: incomeForm.category,
          amount_irt: Math.round(amount),
          income_date: incomeForm.income_date,
          account_id: incomeForm.account_id ? Number(incomeForm.account_id) : null,
          notes: incomeForm.notes.trim() || null,
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as {
        salary_overview?: MonthlySalaryOverview;
        accounts_overview?: BankAccountsOverview;
        error?: string;
      };
      if (!res.ok) {
        setIncomeFormError(json.error || 'خطا در ثبت درآمد');
        return;
      }
      if (json.salary_overview) {
        setData(json.salary_overview);
        hydrateForm(json.salary_overview);
      }
      if (json.accounts_overview) {
        setBankAccounts(json.accounts_overview.accounts ?? []);
      }
      setIncomeModalOpen(false);
      setNotice('واریز درآمد جدید در دفتر درآمد و حساب بانکی مرتبط ثبت شد.');
    } catch {
      setIncomeFormError('خطا در ارتباط با سرور');
    } finally {
      setIncomeSubmitting(false);
    }
  };

  const handleDeleteIncomeEntry = async (id: string) => {
    if (confirmDeleteIncomeId !== id) {
      setConfirmDeleteIncomeId(id);
      return;
    }
    if (deletingIncomeId) return;
    setDeletingIncomeId(id);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch(
        `/api/recurring/income-entries/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'خطا در حذف ردیف درآمد');
        return;
      }
      setConfirmDeleteIncomeId(null);
      setNotice('ردیف درآمد حذف و در صورت اتصال، مبلغ آن از حساب بانکی کسر/برگشت شد.');
      await loadData();
    } catch {
      setError('خطا در ارتباط با سرور');
    } finally {
      setDeletingIncomeId(null);
    }
  };

  const displayCurrentSalaryIrt = data?.config.is_active
    ? data.current_month_income_irt ?? data.active_salary_irt ?? 0
    : 0;
  const currentSurplusIrt =
    displayCurrentSalaryIrt - (data?.monthly_installments_irt ?? 0);
  const surplusPositive = currentSurplusIrt >= 0;
  const installmentRatio =
    displayCurrentSalaryIrt > 0
      ? Number(
          (
            ((data?.monthly_installments_irt ?? 0) / displayCurrentSalaryIrt) *
            100
          ).toFixed(1)
        )
      : null;
  const clampedRatio = Math.min(100, Math.max(0, installmentRatio ?? 0));
  const currentMonthDiffFromBase =
    displayCurrentSalaryIrt - (data?.active_salary_irt ?? 0);

  useAppShellPage({
    title: 'حقوق و درآمد ماهانه',
    subtitle: 'مدیریت حقوق ثابت، ثبت اضافه‌کاری و کسورات هر ماه، گزارش درآمد ماهانه و محاسبه مانده پس از اقساط',
    onRefreshComplete: () => void loadData(),
  });

  return (
    <>
      {error && (
        <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-800/70 bg-emerald-950/40 p-4 text-sm text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{notice}</span>
          </div>
          <Link
            href="/pnl"
            className="text-xs font-semibold text-teal-300 hover:text-teal-200 underline shrink-0"
          >
            مشاهده گزارش سود و زیان
          </Link>
        </div>
      )}

      {/* KPI Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 mb-1.5 sm:mb-1">
            <span className="text-sm sm:text-xs font-medium sm:font-normal text-slate-200 sm:text-slate-400">
              درآمد {data?.current_month_label ?? 'ماه جاری'}
            </span>
            <Banknote className="w-4 h-4 text-teal-400 shrink-0" />
          </div>
          {loading ? (
            <div className="h-7 w-36 bg-slate-800 rounded animate-pulse mt-1" />
          ) : (
            <>
              <div className="text-xl sm:text-lg font-bold text-slate-50 tabular-nums break-words">
                {displayCurrentSalaryIrt > 0
                  ? formatToman(displayCurrentSalaryIrt)
                  : data?.is_configured && !data.config.is_active
                  ? 'غیرفعال در محاسبه'
                  : 'ثبت نشده'}
              </div>
              <div className="text-xs leading-relaxed text-slate-300 sm:text-slate-400 mt-1.5 sm:mt-1 tabular-nums break-words">
                {(data?.current_month_recurring_income_irt ?? 0) > 0
                  ? `شامل ${formatToman(data?.current_month_recurring_income_irt ?? 0)} درآمد تکرارشونده`
                  : currentMonthDiffFromBase !== 0 && data?.config.is_active
                  ? `حقوق ثابت: ${formatToman(data.active_salary_irt)} (${
                      currentMonthDiffFromBase > 0 ? '+' : '−'
                    }${formatToman(Math.abs(currentMonthDiffFromBase), false)})`
                  : data?.next_pay_date
                  ? `واریز بعدی: ${formatJalaliDate(data.next_pay_date)} (${toPersianDigits(data.days_until_payday ?? 0)} روز مانده)`
                  : `حقوق ثابت ماهانه: ${formatToman(data?.config.amount_irt ?? 0)}`}
              </div>
            </>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 mb-1.5 sm:mb-1">
            <span className="text-sm sm:text-xs font-medium sm:font-normal text-slate-200 sm:text-slate-400">
              مجموع اقساط ماهانه
            </span>
            <ReceiptText className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          {loading ? (
            <div className="h-7 w-36 bg-slate-800 rounded animate-pulse mt-1" />
          ) : (
            <>
              <div className="text-xl sm:text-lg font-bold text-slate-50 tabular-nums break-words">
                {formatToman(data?.monthly_installments_irt ?? 0)}
              </div>
              <div className="text-xs leading-relaxed text-slate-300 sm:text-slate-400 mt-1.5 sm:mt-1 tabular-nums">
                {formatNumberFa(data?.active_installments_count ?? 0)} تعهد قسط فعال
              </div>
            </>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 mb-1.5 sm:mb-1">
            <span className="text-sm sm:text-xs font-medium sm:font-normal text-slate-200 sm:text-slate-400">
              مانده آزاد این ماه پس از اقساط
            </span>
            {surplusPositive ? (
              <ArrowUpRight className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <ArrowDownLeft className="w-4 h-4 text-rose-400 shrink-0" />
            )}
          </div>
          {loading ? (
            <div className="h-7 w-36 bg-slate-800 rounded animate-pulse mt-1" />
          ) : (
            <>
              <div
                className={`text-xl sm:text-lg font-bold tabular-nums break-words ${
                  surplusPositive ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatToman(currentSurplusIrt)}
              </div>
              <div className="text-xs leading-relaxed text-slate-300 sm:text-slate-400 mt-1.5 sm:mt-1 tabular-nums break-words">
                {installmentRatio !== null
                  ? `سهم اقساط از درآمد این ماه: ${formatPercentFa(installmentRatio).replace('+', '')}`
                  : 'برای محاسبه سهم، حقوق را ثبت کنید'}
              </div>
            </>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 mb-1.5 sm:mb-1">
            <span className="text-sm sm:text-xs font-medium sm:font-normal text-slate-200 sm:text-slate-400">
              مجموع کل حقوق و درآمد دریافتی
            </span>
            <CalendarClock className="w-4 h-4 text-teal-400 shrink-0" />
          </div>
          {loading ? (
            <div className="h-7 w-36 bg-slate-800 rounded animate-pulse mt-1" />
          ) : (
            <>
              <div className="text-xl sm:text-lg font-bold text-emerald-400 tabular-nums break-words">
                {formatToman(data?.total_accrued_salary_irt ?? 0)}
              </div>
              <div className="text-xs leading-relaxed text-slate-300 sm:text-slate-400 mt-1.5 sm:mt-1 tabular-nums break-words">
                {formatNumberFa(data?.elapsed_months ?? 0)} ماه · میانگین{' '}
                {formatToman(data?.average_monthly_income_irt ?? 0)}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Bank Account Salary Deposit & Manual Income Strip */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/95 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
            <CreditCard className="w-4 h-4 text-teal-400 shrink-0" />
            <span>اتصال و واریز حقوق {data?.current_month_label ?? 'ماه جاری'} به حساب بانکی</span>
          </div>
          {data?.current_month_salary_credited ? (
            <p className="text-xs text-emerald-300 leading-relaxed tabular-nums">
              واریز حقوق {data.current_month_label} به مبلغ{' '}
              <strong>
                {formatToman(data.current_month_salary_credited_amount_irt ?? 0)}
              </strong>{' '}
              به حساب «
              {data.current_month_salary_credited_account_title ?? 'حساب بانکی'}» ثبت شده
              است.
            </p>
          ) : activeBankAccounts.length === 0 ? (
            <p className="text-xs text-slate-400 leading-relaxed">
              برای افزایش خودکار موجودی کارت با دریافت حقوق یا درآمدها، ابتدا از بخش{' '}
              <Link href="/accounts" className="text-teal-400 underline">
                حساب‌های بانکی
              </Link>{' '}
              حداقل یک حساب تعریف کنید.
            </p>
          ) : (data?.active_salary_irt ?? 0) <= 0 ? (
            <p className="text-xs text-slate-400">
              ابتدا مبلغ حقوق ثابت ماهانه را در فرم پایین تنظیم و ذخیره کنید تا امکان واریز یک‌کلیکی فعال شود.
            </p>
          ) : (
            <p className="text-xs text-slate-400 tabular-nums">
              با یک کلیک حقوق {formatToman(data?.active_salary_irt ?? 0)} به موجودی حساب انتخاب‌شده اضافه می‌شود.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!data?.current_month_salary_credited &&
            activeBankAccounts.length > 0 &&
            (data?.active_salary_irt ?? 0) > 0 && (
              <>
                <select
                  aria-label="انتخاب حساب واریز حقوق"
                  value={effectiveCreditAccountId}
                  onChange={(e) => setCreditAccountOverrideId(e.target.value)}
                  className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
                >
                  {activeBankAccounts.map((acc) => (
                    <option key={acc.id} value={String(acc.id)}>
                      {acc.title} ({formatToman(acc.balance_irt, false)})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={creditingSalary}
                  onClick={() => void handleCreditMonthlySalary()}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {creditingSalary ? 'در حال ثبت...' : 'ثبت واریز حقوق این ماه به حساب'}
                  </span>
                </button>
              </>
            )}

          <button
            type="button"
            onClick={openManualIncomeModal}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-700/60 bg-emerald-500/10 px-3 py-2 text-xs sm:text-sm font-medium text-emerald-300 hover:bg-emerald-500/20 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ثبت واریز / درآمد جدید</span>
          </button>
        </div>
      </section>

      {/* Recurring Monthly Incomes & Reminders */}
      <RecurringTransactionsPanel
        scope="income"
        onDataChanged={() => void loadData()}
      />

      {/* Recorded Recurring & Manual Income Entries */}
      {(data?.recurring_income_entries.length ?? 0) > 0 && (
        <section className="rounded-2xl border border-slate-800/90 bg-slate-900/90 overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-100">
                سابقه واریزهای متفرقه و درآمدهای تکرارشونده ثبت‌شده
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                حذف هر مورد به‌صورت خودکار موجودی حساب بانکی متصل را نیز اصلاح می‌کند
              </p>
            </div>
            <span className="text-xs text-slate-400 tabular-nums">
              {toPersianDigits(data?.recurring_income_entries.length ?? 0)} مورد
            </span>
          </div>

          <div className="divide-y divide-slate-800/80">
            {data?.recurring_income_entries.slice(0, 12).map((entry) => {
              const cat = getRecurringCategoryMeta('income', entry.category);
              const isConfirming = confirmDeleteIncomeId === entry.id;
              const isDeleting = deletingIncomeId === entry.id;
              return (
                <div
                  key={entry.id}
                  className="p-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="text-sm font-bold text-slate-100 truncate">
                        {entry.title}
                      </span>
                    </div>
                    <div className="text-slate-400 flex flex-wrap items-center gap-1.5 tabular-nums">
                      <span>{cat.label}</span>
                      <span>·</span>
                      <span>{formatJalaliDate(entry.income_date)}</span>
                      {entry.account_title && (
                        <>
                          <span>·</span>
                          <span className="text-teal-300">
                            واریز به: {entry.account_title}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
                    <span className="text-sm font-extrabold text-emerald-400 tabular-nums">
                      +{formatToman(entry.amount_irt)}
                    </span>
                    {isConfirming ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void handleDeleteIncomeEntry(entry.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                        >
                          تایید حذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteIncomeId(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                        >
                          لغو
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteIncomeId(entry.id)}
                        title="حذف و برگشت از حساب"
                        className="p-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Monthly Income Ledger (Defaults + Overtime + Deductions + Monthly History Chart) */}
      <MonthlyIncomeHistorySection
        overview={data}
        loading={loading}
        onOverviewUpdate={(next) => {
          setData(next);
        }}
      />

      {/* Recharts Income vs Installments Ratio Progress Visualization */}
      <SalaryObligationsChart
        activeSalaryIrt={displayCurrentSalaryIrt}
        monthlyInstallmentsIrt={data?.monthly_installments_irt ?? 0}
        monthlySurplusIrt={currentSurplusIrt}
        installmentRatioPercent={installmentRatio}
        activeInstallmentsCount={data?.active_installments_count ?? 0}
        isConfigured={data?.is_configured ?? false}
        isActive={data?.config.is_active ?? true}
        loading={loading}
      />

      {/* Main Grid: Salary Form + Installment Coverage */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Form */}
        <div className="xl:col-span-5 rounded-2xl border border-slate-800/90 bg-slate-900/90 p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-100">
                  تنظیم حقوق ثابت ماهانه
                </h2>
                <p className="text-xs text-slate-400">
                  این مبلغ در محاسبه تراز اقساط و سود و زیان (PnL) استفاده می‌شود
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="salary-title"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                عنوان درآمد ماهانه
              </label>
              <input
                id="salary-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثلاً: حقوق ثابت ماهانه"
                maxLength={80}
                className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
              />
            </div>

            <div>
              <label
                htmlFor="salary-amount"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                مبلغ دریافتی ثابت ماهانه (تومان)
              </label>
              <FormattedNumberInput
                id="salary-amount"
                value={amountStr}
                onChange={setAmountStr}
                allowDecimal={false}
                showTomanWords={true}
                placeholder="مثلاً: 45,000,000"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="salary-pay-day"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  روز واریز در ماه شمسی
                </label>
                <select
                  id="salary-pay-day"
                  value={payDay}
                  onChange={(e) => setPayDay(Number(e.target.value))}
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                >
                  {Array.from({ length: 31 }, (_, idx) => idx + 1).map((d) => (
                    <option key={d} value={d}>
                      روز {toPersianDigits(d)} هر ماه
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <JalaliDatePicker
                  id="salary-effective-from"
                  label="شروع محاسبه در سود و زیان"
                  value={effectiveFrom}
                  onChange={setEffectiveFrom}
                  placeholder="انتخاب تاریخ شروع"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="salary-default-account"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                حساب بانکی پیش‌فرض برای واریز حقوق
              </label>
              <select
                id="salary-default-account"
                value={defaultAccountId}
                onChange={(e) => setDefaultAccountId(e.target.value)}
                className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              >
                <option value="">بدون حساب پیش‌فرض</option>
                {bankAccounts
                  .filter((a) => a.is_active || String(a.id) === defaultAccountId)
                  .map((acc) => (
                    <option key={acc.id} value={String(acc.id)}>
                      {acc.title} — موجودی: {formatToman(acc.balance_irt, false)} تومان
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="salary-notes"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                توضیحات (اختیاری)
              </label>
              <textarea
                id="salary-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                maxLength={500}
                placeholder="مثلاً: حقوق خالص واریزی به بانک ملت پس از کسورات"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
              />
            </div>

            <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3 cursor-pointer">
              <div>
                <span className="text-xs font-semibold text-slate-100 block">
                  لحاظ شدن در گزارش‌های سود و زیان (PnL)
                </span>
                <span className="text-[11px] text-slate-400">
                  در صورت غیرفعال شدن، حقوق موقتاً در محاسبه سود و زیان منظور نمی‌شود
                </span>
              </div>
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-teal-500 focus:ring-teal-500"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'در حال ذخیره...' : 'ذخیره حقوق ماهانه'}</span>
              </button>

              {data?.is_configured && (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={deleting}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                    confirmReset
                      ? 'border-rose-700 bg-rose-600 text-white hover:bg-rose-500'
                      : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-rose-800/70 hover:bg-rose-950/40 hover:text-rose-200'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {deleting
                      ? 'در حال حذف...'
                      : confirmReset
                      ? 'تایید حذف حقوق'
                      : 'حذف'}
                  </span>
                </button>
              )}
            </div>
          </form>

          <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
            <Link
              href="/pnl"
              className="inline-flex items-center gap-1.5 text-teal-400 hover:text-teal-300 font-medium"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>مشاهده تاثیر در گزارش سود و زیان</span>
            </Link>
            <Link
              href="/obligations"
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-slate-100"
            >
              <ReceiptText className="w-3.5 h-3.5" />
              <span>مدیریت اقساط</span>
            </Link>
          </div>
        </div>

        {/* Installments Impact Breakdown */}
        <div className="xl:col-span-7 rounded-2xl border border-slate-800/90 bg-slate-900/90 shadow-lg shadow-slate-950/40 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-100">
                  پوشش اقساط ماهانه از محل حقوق
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  مقایسه مبلغ هر قسط فعال با حقوق ثابت ماهانه شما
                </p>
              </div>
              <div className="text-xs tabular-nums font-semibold">
                <span className="text-slate-400 ml-1.5">مانده این ماه:</span>
                <span
                  className={
                    surplusPositive ? 'text-emerald-400' : 'text-rose-400'
                  }
                >
                  {formatToman(currentSurplusIrt)}
                </span>
              </div>
            </div>

            {/* Coverage Bar */}
            {displayCurrentSalaryIrt > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                  <span>
                    نسبت اقساط به درآمد این ماه:{' '}
                    <strong className="text-slate-200">
                      {formatPercentFa(installmentRatio ?? 0).replace('+', '')}
                    </strong>
                  </span>
                  <span>
                    {formatToman(data?.monthly_installments_irt ?? 0)} از{' '}
                    {formatToman(displayCurrentSalaryIrt)}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-950 border border-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      (installmentRatio ?? 0) > 100
                        ? 'bg-rose-500'
                        : (installmentRatio ?? 0) > 70
                        ? 'bg-amber-500'
                        : 'bg-teal-500'
                    }`}
                    style={{ width: `${clampedRatio}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-11 bg-slate-800 rounded-lg animate-pulse" />
              <div className="h-11 bg-slate-800 rounded-lg animate-pulse" />
            </div>
          ) : (data?.installments_breakdown.length ?? 0) === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <p className="text-sm text-slate-400">
                در حال حاضر هیچ قسط فعالی برای کسر از حقوق ماهانه ثبت نشده است.
              </p>
              <Link
                href="/obligations"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-400 hover:text-teal-300"
              >
                <ReceiptText className="w-3.5 h-3.5" />
                <span>ثبت قسط جدید در بخش اقساط و چک</span>
              </Link>
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-right text-sm border-collapse">
                  <thead className="bg-slate-950/90 border-b border-slate-800 text-xs font-semibold text-slate-300">
                    <tr>
                      <th className="py-3.5 px-4 whitespace-nowrap">عنوان قسط</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">مبلغ هر قسط</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">معادل ماهانه</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">سهم از حقوق</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">باقی‌مانده</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">سررسید بعدی</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data?.installments_breakdown.map((inst) => (
                      <tr
                        key={inst.id}
                        className="bg-slate-900/40 even:bg-slate-950/35 hover:bg-teal-950/25 transition-colors duration-150"
                      >
                        <td className="py-3.5 px-4 align-middle font-semibold text-slate-100">
                          {inst.title}
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums text-slate-200">
                          {formatToman(inst.amount_per_installment)}
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums font-medium text-amber-300">
                          {formatToman(inst.monthly_equivalent_irt)}
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums text-slate-300">
                          {inst.share_of_salary_percent !== null
                            ? formatPercentFa(inst.share_of_salary_percent).replace(
                                '+',
                                ''
                              )
                            : '—'}
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums text-slate-300">
                          {formatNumberFa(inst.remaining_count)} قسط
                        </td>
                        <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums text-slate-300">
                          {formatJalaliDate(inst.next_due_date)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-800">
                {data?.installments_breakdown.map((inst) => (
                  <div key={inst.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm text-slate-100">
                        {inst.title}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {formatNumberFa(inst.remaining_count)} قسط مانده
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div>
                        <span className="text-slate-400 block">معادل ماهانه</span>
                        <span className="font-semibold text-amber-300 tabular-nums">
                          {formatToman(inst.monthly_equivalent_irt)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">سهم از حقوق</span>
                        <span className="font-medium text-slate-200 tabular-nums">
                          {inst.share_of_salary_percent !== null
                            ? formatPercentFa(inst.share_of_salary_percent).replace(
                                '+',
                                ''
                              )
                            : '—'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-slate-800/70 text-slate-400 tabular-nums">
                      <span>سررسید بعدی:</span>
                      <span className="text-slate-200">
                        {formatJalaliDate(inst.next_due_date)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Manual Income Deposit Modal */}
      {incomeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-slate-100">
                ثبت واریز / درآمد جدید
              </h3>
              <button
                type="button"
                onClick={() => setIncomeModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {incomeFormError && (
              <div className="mb-3 rounded-lg border border-rose-800/70 bg-rose-950/50 p-2.5 text-xs text-rose-200">
                {incomeFormError}
              </div>
            )}

            <form onSubmit={handleSaveManualIncome} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  عنوان درآمد / واریز
                </label>
                <input
                  type="text"
                  value={incomeForm.title}
                  onChange={(e) =>
                    setIncomeForm({ ...incomeForm, title: e.target.value })
                  }
                  placeholder="مثلاً: پاداش، پروژه جانبی یا سود سپرده"
                  maxLength={120}
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    دسته‌بندی درآمد
                  </label>
                  <select
                    value={incomeForm.category}
                    onChange={(e) =>
                      setIncomeForm({
                        ...incomeForm,
                        category: e.target.value as IncomeCategoryKey,
                      })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    {INCOME_CATEGORY_ITEMS.map((cat) => (
                      <option key={cat.key} value={cat.key}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    واریز به حساب بانکی
                  </label>
                  <select
                    value={incomeForm.account_id}
                    onChange={(e) =>
                      setIncomeForm({ ...incomeForm, account_id: e.target.value })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="">فقط ثبت درآمد (بدون اتصال به حساب)</option>
                    {activeBankAccounts.map((acc) => (
                      <option key={acc.id} value={String(acc.id)}>
                        {acc.title} ({formatToman(acc.balance_irt, false)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    مبلغ (تومان)
                  </label>
                  <FormattedNumberInput
                    value={incomeForm.amount_irt}
                    onChange={(val) =>
                      setIncomeForm({ ...incomeForm, amount_irt: val })
                    }
                    allowDecimal={false}
                    showTomanWords={true}
                    placeholder="مثلاً: 5,000,000"
                    required
                  />
                </div>
                <JalaliDatePicker
                  label="تاریخ واریز (شمسی)"
                  value={incomeForm.income_date}
                  onChange={(iso) =>
                    setIncomeForm({ ...incomeForm, income_date: iso })
                  }
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  توضیحات (اختیاری)
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={incomeForm.notes}
                  onChange={(e) =>
                    setIncomeForm({ ...incomeForm, notes: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIncomeModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={incomeSubmitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                >
                  {incomeSubmitting ? 'در حال ثبت...' : 'ثبت درآمد'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
