'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  Landmark,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Star,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useAppShellPage } from '@/components/layout/AppShell';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import JalaliDatePicker from '@/components/ui/JalaliDatePicker';
import {
  ACCOUNT_TX_SOURCE_LABELS,
  BANK_ACCOUNT_COLORS,
  BANK_ACCOUNT_TYPE_LABELS,
} from '@/lib/accounts-constants';
import { redirectIfUnauthorized } from '@/lib/client-api';
import { downloadCsv } from '@/lib/csv-export';
import {
  formatJalaliDate,
  formatToman,
  getTehranIsoDate,
  toPersianDigits,
} from '@/lib/jalali';
import { INCOME_CATEGORY_ITEMS } from '@/lib/recurring-utils';
import type {
  AccountTransactionDirection,
  AccountTransactionSourceType,
  BankAccount,
  BankAccountsOverview,
  BankAccountType,
  IncomeCategoryKey,
} from '@/types/finance';

const SOURCE_TYPE_OPTIONS: AccountTransactionSourceType[] = [
  'expense',
  'income',
  'salary_monthly',
  'transfer_out',
  'transfer_in',
  'transfer_fee',
  'installment',
  'check_cleared',
  'personal_debt',
  'manual_adjust',
  'opening',
  'reversal',
];

export default function AccountsView() {
  const router = useRouter();
  const [data, setData] = useState<BankAccountsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters & Tabs
  const [activeTab, setActiveTab] = useState<'transactions' | 'transfers'>('transactions');
  const [filterAccountId, setFilterAccountId] = useState<string>('');
  const [filterDirection, setFilterDirection] = useState<'' | AccountTransactionDirection>('');
  const [filterSourceType, setFilterSourceType] = useState<'' | AccountTransactionSourceType>('');

  // Inline confirmations
  const [confirmDeleteAccountId, setConfirmDeleteAccountId] = useState<number | null>(null);
  const [confirmReverseTransferId, setConfirmReverseTransferId] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Modal 1: Add / Edit Account
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<BankAccount | null>(null);
  const [accountForm, setAccountForm] = useState({
    title: '',
    bank_name: '',
    account_type: 'checking' as BankAccountType,
    card_last4: '',
    initial_balance_irt: '',
    color: BANK_ACCOUNT_COLORS[0] as string,
    is_default: false,
    is_active: true,
    notes: '',
  });

  // Modal 2: Adjust Balance
  const [adjustingAccount, setAdjustingAccount] = useState<BankAccount | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    mode: 'set' as 'set' | 'delta',
    direction: 'credit' as AccountTransactionDirection,
    amount_irt: '',
    title: '',
    tx_date: getTehranIsoDate(),
    notes: '',
  });

  // Modal 3: Transfer
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({
    from_account_id: '',
    to_account_id: '',
    amount_irt: '',
    fee_irt: '',
    transfer_date: getTehranIsoDate(),
    notes: '',
  });

  // Modal 4: Manual Income Deposit
  const [incomeModalOpen, setIncomeModalOpen] = useState(false);
  const [incomeForm, setIncomeForm] = useState({
    title: '',
    category: 'other' as IncomeCategoryKey,
    amount_irt: '',
    income_date: getTehranIsoDate(),
    account_id: '',
    notes: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const buildQueryString = useCallback(
    (
      accId = filterAccountId,
      dir = filterDirection,
      src = filterSourceType
    ): string => {
      const params = new URLSearchParams();
      if (accId) params.set('account_id', accId);
      if (dir) params.set('direction', dir);
      if (src) params.set('source_type', src);
      const str = params.toString();
      return str ? `?${str}` : '';
    },
    [filterAccountId, filterDirection, filterSourceType]
  );

  const loadAccounts = useCallback(async () => {
    try {
      const qs = buildQueryString();
      const res = await fetch(`/api/accounts${qs}`, { cache: 'no-store' });
      if (redirectIfUnauthorized(res, router)) return;
      if (!res.ok) throw new Error('Failed');
      const json = (await res.json()) as BankAccountsOverview;
      setData(json);
      setError(null);
    } catch {
      setError('خطا در دریافت اطلاعات حساب‌های بانکی و گردش تراکنش‌ها');
    } finally {
      setLoading(false);
    }
  }, [buildQueryString, router]);

  useEffect(() => {
    let cancelled = false;
    const qs = buildQueryString();
    fetch(`/api/accounts${qs}`, { cache: 'no-store' })
      .then(async (res) => {
        if (redirectIfUnauthorized(res, router)) return null;
        if (!res.ok) throw new Error('Failed');
        return (await res.json()) as BankAccountsOverview;
      })
      .then((json) => {
        if (!cancelled && json) {
          setData(json);
          setError(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('خطا در دریافت اطلاعات حساب‌های بانکی و گردش تراکنش‌ها');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [buildQueryString, router]);

  const accounts = useMemo(() => data?.accounts ?? [], [data?.accounts]);
  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.is_active),
    [accounts]
  );
  const transactions = useMemo(() => data?.transactions ?? [], [data?.transactions]);
  const transfers = useMemo(() => data?.transfers ?? [], [data?.transfers]);

  const defaultAccount = useMemo(
    () =>
      accounts.find((a) => a.is_active && a.is_default) ??
      accounts.find((a) => a.is_active) ??
      null,
    [accounts]
  );

  // Open Modal Handlers
  const openAddAccount = () => {
    setEditingAccount(null);
    setFormError(null);
    setAccountForm({
      title: '',
      bank_name: '',
      account_type: 'checking',
      card_last4: '',
      initial_balance_irt: '',
      color: BANK_ACCOUNT_COLORS[accounts.length % BANK_ACCOUNT_COLORS.length],
      is_default: accounts.length === 0,
      is_active: true,
      notes: '',
    });
    setAccountModalOpen(true);
  };

  const openEditAccount = (acc: BankAccount) => {
    setEditingAccount(acc);
    setFormError(null);
    setAccountForm({
      title: acc.title,
      bank_name: acc.bank_name,
      account_type: acc.account_type,
      card_last4: acc.card_last4 ?? '',
      initial_balance_irt: '',
      color: acc.color || BANK_ACCOUNT_COLORS[0],
      is_default: acc.is_default,
      is_active: acc.is_active,
      notes: acc.notes ?? '',
    });
    setAccountModalOpen(true);
  };

  const openAdjustAccount = (acc: BankAccount) => {
    setAdjustingAccount(acc);
    setFormError(null);
    setAdjustForm({
      mode: 'set',
      direction: 'credit',
      amount_irt: String(acc.balance_irt),
      title: '',
      tx_date: getTehranIsoDate(),
      notes: '',
    });
  };

  const openTransferModal = (fromAccId?: number) => {
    if (activeAccounts.length < 2) {
      setError('برای انجام انتقال بین‌حسابی، حداقل باید دو حساب بانکی فعال داشته باشید.');
      return;
    }
    const chosenFrom =
      fromAccId && activeAccounts.some((a) => a.id === fromAccId)
        ? fromAccId
        : defaultAccount?.id ?? activeAccounts[0].id;
    const chosenTo =
      activeAccounts.find((a) => a.id !== chosenFrom)?.id ?? activeAccounts[0].id;

    setFormError(null);
    setTransferForm({
      from_account_id: String(chosenFrom),
      to_account_id: String(chosenTo),
      amount_irt: '',
      fee_irt: '',
      transfer_date: getTehranIsoDate(),
      notes: '',
    });
    setTransferModalOpen(true);
  };

  const openIncomeModal = (preselectedAccId?: number) => {
    if (activeAccounts.length === 0) {
      setError('ابتدا حداقل یک حساب بانکی فعال اضافه کنید.');
      return;
    }
    const accId = preselectedAccId ?? defaultAccount?.id ?? activeAccounts[0].id;
    setFormError(null);
    setIncomeForm({
      title: '',
      category: 'other',
      amount_irt: '',
      income_date: getTehranIsoDate(),
      account_id: String(accId),
      notes: '',
    });
    setIncomeModalOpen(true);
  };

  // Submit Handlers
  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFormError(null);
    setNotice(null);

    try {
      const cleanTitle = accountForm.title.trim();
      const cleanBank = accountForm.bank_name.trim();
      if (!cleanTitle || !cleanBank) {
        setFormError('عنوان حساب و نام بانک الزامی است.');
        setSubmitting(false);
        return;
      }

      const url = editingAccount
        ? `/api/accounts/${editingAccount.id}`
        : '/api/accounts';
      const method = editingAccount ? 'PATCH' : 'POST';

      const payload = editingAccount
        ? {
            title: cleanTitle,
            bank_name: cleanBank,
            account_type: accountForm.account_type,
            card_last4: accountForm.card_last4.trim() || null,
            color: accountForm.color,
            is_default: accountForm.is_default,
            is_active: accountForm.is_active,
            notes: accountForm.notes.trim() || null,
          }
        : {
            title: cleanTitle,
            bank_name: cleanBank,
            account_type: accountForm.account_type,
            card_last4: accountForm.card_last4.trim() || null,
            initial_balance_irt: accountForm.initial_balance_irt
              ? Math.round(Number(accountForm.initial_balance_irt))
              : 0,
            color: accountForm.color,
            is_default: accountForm.is_default,
            notes: accountForm.notes.trim() || null,
          };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (redirectIfUnauthorized(res, router)) return;

      const json = (await res.json()) as {
        overview?: BankAccountsOverview;
        error?: string;
      };
      if (!res.ok) {
        setFormError(json.error || 'خطا در ذخیره‌سازی حساب بانکی');
        return;
      }

      setAccountModalOpen(false);
      setNotice(
        editingAccount
          ? `اطلاعات حساب «${cleanTitle}» بروزرسانی شد.`
          : `حساب بانکی «${cleanTitle}» با موفقیت ایجاد شد.`
      );
      await loadAccounts();
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetDefaultAccount = async (acc: BankAccount) => {
    if (busyAction || acc.is_default) return;
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/accounts/${acc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_default: true }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'خطا در تغییر حساب پیش‌فرض');
        return;
      }
      setNotice(`حساب «${acc.title}» به عنوان حساب پیش‌فرض انتخاب شد.`);
      await loadAccounts();
    } catch {
      setError('خطا در ارتباط با سرور');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteAccount = async (id: number) => {
    if (confirmDeleteAccountId !== id) {
      setConfirmDeleteAccountId(id);
      return;
    }
    if (busyAction) return;
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/accounts/${id}`, { method: 'DELETE' });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'خطا در حذف حساب بانکی');
        return;
      }
      setConfirmDeleteAccountId(null);
      if (filterAccountId === String(id)) {
        setFilterAccountId('');
      }
      setNotice('حساب بانکی حذف شد.');
      await loadAccounts();
    } catch {
      setError('خطا در ارتباط با سرور هنگام حذف حساب');
    } finally {
      setBusyAction(false);
    }
  };

  const handleAdjustBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingAccount || submitting) return;

    const amount = Number(adjustForm.amount_irt);
    if (!Number.isFinite(amount) || (adjustForm.mode === 'delta' && amount <= 0)) {
      setFormError('لطفاً مبلغ معتبر وارد کنید.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setNotice(null);

    try {
      const res = await fetch(`/api/accounts/${adjustingAccount.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'adjust',
          mode: adjustForm.mode,
          direction: adjustForm.direction,
          amount_irt: Math.round(amount),
          title: adjustForm.title.trim() || undefined,
          tx_date: adjustForm.tx_date,
          notes: adjustForm.notes.trim() || null,
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFormError(json.error || 'خطا در اصلاح موجودی حساب');
        return;
      }
      const targetTitle = adjustingAccount.title;
      setAdjustingAccount(null);
      setNotice(`موجودی حساب «${targetTitle}» با موفقیت اصلاح و در تاریخچه ثبت شد.`);
      await loadAccounts();
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const fromId = Number(transferForm.from_account_id);
    const toId = Number(transferForm.to_account_id);
    const amount = Number(transferForm.amount_irt);
    const fee = transferForm.fee_irt ? Number(transferForm.fee_irt) : 0;

    if (!fromId || !toId || fromId === toId) {
      setFormError('حساب مبدا و مقصد باید معتبر و متفاوت باشند.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('مبلغ انتقال باید بزرگ‌تر از صفر باشد.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setNotice(null);

    try {
      const res = await fetch('/api/accounts/transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from_account_id: fromId,
          to_account_id: toId,
          amount_irt: Math.round(amount),
          fee_irt: Math.round(fee || 0),
          transfer_date: transferForm.transfer_date,
          notes: transferForm.notes.trim() || null,
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFormError(json.error || 'خطا در ثبت انتقال بین‌حسابی');
        return;
      }

      setTransferModalOpen(false);
      setNotice(
        `انتقال مبلغ ${formatToman(Math.round(amount))} با موفقیت ثبت و موجودی حساب‌ها به‌روزرسانی شد.`
      );
      await loadAccounts();
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReverseTransfer = async (id: number) => {
    if (confirmReverseTransferId !== id) {
      setConfirmReverseTransferId(id);
      return;
    }
    if (busyAction) return;
    setBusyAction(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/accounts/transfers/${id}`, {
        method: 'DELETE',
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'خطا در لغو و برگشت انتقال');
        return;
      }
      setConfirmReverseTransferId(null);
      setNotice('انتقال بین‌حسابی لغو شد و موجودی هر دو حساب برگشت داده شد.');
      await loadAccounts();
    } catch {
      setError('خطا در ارتباط با سرور');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveManualIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const amount = Number(incomeForm.amount_irt);
    if (!incomeForm.title.trim()) {
      setFormError('عنوان واریز یا درآمد را وارد کنید.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('مبلغ واریز باید بزرگ‌تر از صفر باشد.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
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
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFormError(json.error || 'خطا در ثبت واریز درآمد');
        return;
      }

      setIncomeModalOpen(false);
      setNotice(
        `واریز «${incomeForm.title.trim()}» به مبلغ ${formatToman(
          Math.round(amount)
        )} در دفتر درآمد و موجودی حساب ثبت شد.`
      );
      await loadAccounts();
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportTransactionsCsv = () => {
    if (transactions.length === 0) return;
    const rows = transactions.map((tx) => [
      tx.title,
      tx.account_title,
      ACCOUNT_TX_SOURCE_LABELS[tx.source_type] ?? tx.source_type,
      tx.direction === 'credit' ? 'واریز / افزایش' : 'برداشت / کاهش',
      tx.amount_irt,
      tx.balance_after_irt,
      formatJalaliDate(tx.tx_date),
      tx.tx_date,
      tx.notes ?? '',
    ]);
    downloadCsv(
      `hesabyar-account-transactions-${getTehranIsoDate()}`,
      [
        'عنوان تراکنش',
        'حساب بانکی',
        'منبع',
        'نوع گردش',
        'مبلغ (تومان)',
        'مانده پس از تراکنش (تومان)',
        'تاریخ شمسی',
        'تاریخ میلادی',
        'توضیحات',
      ],
      rows
    );
  };

  // Previews inside modals
  const adjustPreviewBalance = useMemo(() => {
    if (!adjustingAccount) return 0;
    const val = Number(adjustForm.amount_irt || '0');
    if (!Number.isFinite(val)) return adjustingAccount.balance_irt;
    if (adjustForm.mode === 'set') return Math.round(val);
    return adjustForm.direction === 'credit'
      ? adjustingAccount.balance_irt + Math.round(val)
      : adjustingAccount.balance_irt - Math.round(val);
  }, [adjustForm.amount_irt, adjustForm.direction, adjustForm.mode, adjustingAccount]);

  const transferSourceAccount = useMemo(
    () =>
      activeAccounts.find((a) => String(a.id) === transferForm.from_account_id) ??
      null,
    [activeAccounts, transferForm.from_account_id]
  );

  const transferDestAccount = useMemo(
    () =>
      activeAccounts.find((a) => String(a.id) === transferForm.to_account_id) ??
      null,
    [activeAccounts, transferForm.to_account_id]
  );

  const transferAmountNum = Number(transferForm.amount_irt || '0') || 0;
  const transferFeeNum = Number(transferForm.fee_irt || '0') || 0;
  const transferTotalDebit = transferAmountNum + transferFeeNum;
  const transferExceedsSource =
    transferSourceAccount !== null &&
    transferTotalDebit > transferSourceAccount.balance_irt;

  useAppShellPage({
    title: 'حساب‌های بانکی و کارت‌به‌کارت',
    subtitle: 'مدیریت حساب‌های بانکی، موجودی لحظه‌ای، انتقال بین‌حسابی و گردش تراکنش‌ها',
    onRefreshComplete: () => void loadAccounts(),
  });

  return (
    <>
      {error && (
        <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-4 text-sm text-rose-200 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs underline shrink-0 cursor-pointer"
          >
            بستن
          </button>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-800/70 bg-emerald-950/40 p-4 text-sm text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-slate-400 hover:text-slate-200 shrink-0 cursor-pointer"
            aria-label="بستن پیام"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1">
            <span>مجموع موجودی حساب‌های فعال</span>
            <Landmark className="w-4 h-4 text-teal-400 shrink-0" />
          </div>
          {loading ? (
            <div className="h-7 w-36 bg-slate-800 rounded animate-pulse mt-1" />
          ) : (
            <>
              <div
                className={`text-lg sm:text-xl font-bold tabular-nums ${
                  (data?.summary.total_balance_irt ?? 0) >= 0
                    ? 'text-slate-50'
                    : 'text-rose-400'
                }`}
              >
                {formatToman(data?.summary.total_balance_irt ?? 0)}
              </div>
              <div className="text-xs text-slate-400 mt-1 tabular-nums">
                {toPersianDigits(data?.summary.active_accounts_count ?? 0)} حساب فعال از{' '}
                {toPersianDigits(data?.summary.total_accounts_count ?? 0)} حساب
              </div>
            </>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1">
            <span>حساب پیش‌فرض</span>
            <Star className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          {loading ? (
            <div className="h-7 w-32 bg-slate-800 rounded animate-pulse mt-1" />
          ) : defaultAccount ? (
            <>
              <div className="text-base font-bold text-slate-100 truncate mt-0.5">
                {defaultAccount.title}
              </div>
              <div className="text-xs text-slate-400 mt-1 tabular-nums truncate">
                {defaultAccount.bank_name}
                {defaultAccount.card_last4
                  ? ` · کارت ${toPersianDigits(defaultAccount.card_last4)}`
                  : ''}{' '}
                · {formatToman(defaultAccount.balance_irt, false)}
              </div>
            </>
          ) : (
            <div className="text-sm font-medium text-slate-400 mt-1">
              هنوز حسابی ثبت نشده
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1">
            <span>ورودی حساب‌ها در این ماه</span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          {loading ? (
            <div className="h-7 w-32 bg-slate-800 rounded animate-pulse mt-1" />
          ) : (
            <>
              <div className="text-lg sm:text-xl font-bold text-emerald-400 tabular-nums">
                {formatToman(data?.summary.month_inflow_irt ?? 0)}
              </div>
              <div className="text-xs text-slate-400 mt-1">
                شامل حقوق، درآمدها، چک وصولی و اصلاحات مثبت
              </div>
            </>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400 mb-1">
            <span>خروجی و انتقال‌های این ماه</span>
            <ArrowUpRight className="w-4 h-4 text-rose-400 shrink-0" />
          </div>
          {loading ? (
            <div className="h-7 w-32 bg-slate-800 rounded animate-pulse mt-1" />
          ) : (
            <>
              <div className="text-lg sm:text-xl font-bold text-rose-300 tabular-nums">
                {formatToman(data?.summary.month_outflow_irt ?? 0)}
              </div>
              <div className="text-xs text-slate-400 mt-1 tabular-nums">
                {toPersianDigits(data?.summary.month_transfers_count ?? 0)} انتقال
                بین‌حسابی در این ماه
              </div>
            </>
          )}
        </div>
      </section>

      {/* Action Toolbar */}
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-100">
            حساب‌ها، کارت‌های بانکی و کیف پول‌ها
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            با اتصال هزینه‌ها، درآمدها، اقساط و چک‌ها به این حساب‌ها، موجودی شما به‌صورت خودکار به‌روز می‌شود.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openIncomeModal()}
            disabled={activeAccounts.length === 0}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-700/60 bg-emerald-500/10 px-3 py-2 text-xs sm:text-sm font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <ArrowDownLeft className="w-4 h-4" />
            <span>ثبت واریز / درآمد</span>
          </button>

          <button
            type="button"
            onClick={() => openTransferModal()}
            disabled={activeAccounts.length < 2}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs sm:text-sm font-medium text-teal-300 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <ArrowLeftRight className="w-4 h-4" />
            <span>کارت‌به‌کارت / انتقال</span>
          </button>

          <button
            type="button"
            onClick={openAddAccount}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-teal-500 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>افزودن حساب / کارت</span>
          </button>
        </div>
      </section>

      {/* Connected Bank Accounts Grid */}
      {loading ? (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          <div className="h-44 bg-slate-900 border border-slate-800 rounded-2xl animate-pulse" />
          <div className="h-44 bg-slate-900 border border-slate-800 rounded-2xl animate-pulse" />
        </section>
      ) : accounts.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/70 p-8 sm:p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 mx-auto">
            <CreditCard className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-100">
            هنوز هیچ حساب یا کارت بانکی متصل نشده است
          </h3>
          <p className="text-xs sm:text-sm text-slate-400 max-w-lg mx-auto leading-relaxed">
            حساب‌های جاری، کارت‌های بانکی، صندوق نقد یا کیف پول خود را اضافه کنید تا هنگام ثبت هزینه، حقوق، قسط، چک یا انتقال کارت‌به‌کارت، موجودی به‌طور خودکار محاسبه شود.
          </p>
          <button
            type="button"
            onClick={openAddAccount}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-500 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ثبت اولین حساب بانکی</span>
          </button>
        </section>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {accounts.map((acc) => {
            const isConfirmingDelete = confirmDeleteAccountId === acc.id;
            const negativeBalance = acc.balance_irt < 0;

            return (
              <div
                key={acc.id}
                className={`rounded-2xl border border-slate-800/90 bg-slate-900/95 overflow-hidden flex flex-col justify-between transition-opacity ${
                  !acc.is_active ? 'opacity-65' : ''
                }`}
              >
                <div
                  className="h-1.5 w-full"
                  style={{ backgroundColor: acc.color || '#14b8a6' }}
                />
                <div className="p-4 sm:p-5 space-y-4 flex-1 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl border border-slate-700/80 bg-slate-950/70 flex items-center justify-center shrink-0"
                          style={{ color: acc.color || '#14b8a6' }}
                        >
                          {acc.account_type === 'cash' ? (
                            <Wallet className="w-5 h-5" />
                          ) : (
                            <CreditCard className="w-5 h-5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3 className="text-sm sm:text-base font-bold text-slate-50 truncate">
                              {acc.title}
                            </h3>
                            {acc.is_default && (
                              <span className="text-[11px] font-semibold text-amber-300 shrink-0">
                                · پیش‌فرض
                              </span>
                            )}
                            {!acc.is_active && (
                              <span className="text-[11px] font-medium text-slate-400 shrink-0">
                                · غیرفعال
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5 truncate">
                            {acc.bank_name} · {BANK_ACCOUNT_TYPE_LABELS[acc.account_type]}
                          </div>
                        </div>
                      </div>

                      {acc.card_last4 && (
                        <span
                          dir="ltr"
                          className="font-mono text-xs text-slate-300 tabular-nums shrink-0 pt-0.5"
                        >
                          •••• {toPersianDigits(acc.card_last4)}
                        </span>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] text-slate-400 block">
                          موجودی فعلی
                        </span>
                        <span
                          className={`text-lg font-extrabold tabular-nums mt-0.5 block ${
                            negativeBalance ? 'text-rose-400' : 'text-slate-50'
                          }`}
                        >
                          {formatToman(acc.balance_irt)}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {toPersianDigits(acc.transaction_count)} تراکنش
                      </span>
                    </div>

                    {acc.notes && (
                      <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                        {acc.notes}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5">
                    {acc.is_active && activeAccounts.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => openTransferModal(acc.id)}
                        className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1 rounded-lg border border-teal-700/50 bg-teal-500/10 px-2.5 text-xs font-medium text-teal-300 hover:bg-teal-500/20 whitespace-nowrap cursor-pointer"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        <span>انتقال</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openAdjustAccount(acc)}
                      className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>اصلاح موجودی</span>
                    </button>

                    {acc.is_active && !acc.is_default && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleSetDefaultAccount(acc)}
                        title="تنظیم به عنوان حساب پیش‌فرض"
                        className="min-h-[38px] px-2.5 rounded-lg border border-slate-700 bg-slate-950/70 text-amber-300 hover:bg-slate-800 cursor-pointer"
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openEditAccount(acc)}
                      title="ویرایش حساب"
                      className="min-h-[38px] px-2.5 rounded-lg border border-slate-700 bg-slate-950/70 text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    {isConfirmingDelete ? (
                      <div className="inline-flex items-center gap-1 w-full sm:w-auto mt-1 sm:mt-0">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleDeleteAccount(acc.id)}
                          className="flex-1 sm:flex-none min-h-[38px] px-3 rounded-lg bg-rose-600 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                        >
                          تایید حذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAccountId(null)}
                          className="min-h-[38px] px-2.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                        >
                          لغو
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAccountId(acc.id)}
                        title="حذف حساب"
                        className="min-h-[38px] px-2.5 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Ledger & Transfer History Section */}
      <section className="rounded-2xl border border-slate-800/90 bg-slate-900/90 shadow-lg shadow-slate-950/40 overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800 self-start">
            <button
              type="button"
              onClick={() => setActiveTab('transactions')}
              className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'transactions'
                  ? 'bg-slate-800 text-slate-50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              گردش حساب و تراکنش‌ها ({toPersianDigits(transactions.length)})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('transfers')}
              className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'transfers'
                  ? 'bg-slate-800 text-slate-50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              انتقال‌های بین‌حسابی ({toPersianDigits(transfers.length)})
            </button>
          </div>

          {activeTab === 'transactions' && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="فیلتر حساب بانکی"
                value={filterAccountId}
                onChange={(e) => setFilterAccountId(e.target.value)}
                className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="">همه حساب‌ها</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={String(acc.id)}>
                    {acc.title}
                  </option>
                ))}
              </select>

              <select
                aria-label="فیلتر نوع گردش"
                value={filterDirection}
                onChange={(e) =>
                  setFilterDirection(e.target.value as '' | AccountTransactionDirection)
                }
                className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="">همه گردش‌ها</option>
                <option value="credit">فقط واریز (افزایش)</option>
                <option value="debit">فقط برداشت (کاهش)</option>
              </select>

              <select
                aria-label="فیلتر منبع تراکنش"
                value={filterSourceType}
                onChange={(e) =>
                  setFilterSourceType(
                    e.target.value as '' | AccountTransactionSourceType
                  )
                }
                className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="">همه منابع</option>
                {SOURCE_TYPE_OPTIONS.map((src) => (
                  <option key={src} value={src}>
                    {ACCOUNT_TX_SOURCE_LABELS[src]}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleExportTransactionsCsv}
                disabled={transactions.length === 0}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>خروجی اکسل (CSV)</span>
              </button>
            </div>
          )}
        </div>

        {/* Tab 1: Transactions Ledger */}
        {activeTab === 'transactions' && (
          <>
            {transactions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                هنوز هیچ گردش مالی برای حساب‌های بانکی (یا با فیلترهای فعلی) ثبت نشده است.
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-right text-sm border-collapse">
                    <thead className="bg-slate-950/90 border-b border-slate-800 text-xs font-semibold text-slate-300">
                      <tr>
                        <th className="py-3.5 px-4 whitespace-nowrap">عنوان تراکنش</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">حساب بانکی</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">نوع / منبع</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">تاریخ</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">مبلغ</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">مانده بعد از تراکنش</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {transactions.map((tx) => {
                        const isCredit = tx.direction === 'credit';
                        return (
                          <tr
                            key={tx.id}
                            className="bg-slate-900/40 even:bg-slate-950/35 hover:bg-teal-950/20 transition-colors"
                          >
                            <td className="py-3.5 px-4 align-middle">
                              <div className="font-semibold text-slate-100">
                                {tx.title}
                              </div>
                              {tx.notes && (
                                <div className="text-xs text-slate-400 mt-0.5 truncate max-w-xs">
                                  {tx.notes}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 align-middle whitespace-nowrap text-xs text-slate-200">
                              <div className="inline-flex items-center gap-1.5">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: tx.account_color || '#14b8a6' }}
                                />
                                <span>{tx.account_title}</span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 align-middle whitespace-nowrap text-xs text-slate-300">
                              {ACCOUNT_TX_SOURCE_LABELS[tx.source_type] ?? tx.source_type}
                            </td>
                            <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums text-xs text-slate-300">
                              {formatJalaliDate(tx.tx_date)}
                            </td>
                            <td
                              className={`py-3.5 px-4 align-middle whitespace-nowrap tabular-nums font-bold ${
                                isCredit ? 'text-emerald-400' : 'text-rose-300'
                              }`}
                            >
                              {isCredit ? '+' : '−'}
                              {formatToman(tx.amount_irt)}
                            </td>
                            <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums text-xs font-semibold text-slate-200">
                              {formatToman(tx.balance_after_irt)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden divide-y divide-slate-800">
                  {transactions.map((tx) => {
                    const isCredit = tx.direction === 'credit';
                    return (
                      <div key={tx.id} className="p-4 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-100">
                              {tx.title}
                            </div>
                            <div className="text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: tx.account_color || '#14b8a6' }}
                              />
                              <span>{tx.account_title}</span>
                              <span>·</span>
                              <span>
                                {ACCOUNT_TX_SOURCE_LABELS[tx.source_type] ?? tx.source_type}
                              </span>
                            </div>
                          </div>
                          <div
                            className={`text-sm font-extrabold tabular-nums shrink-0 ${
                              isCredit ? 'text-emerald-400' : 'text-rose-300'
                            }`}
                          >
                            {isCredit ? '+' : '−'}
                            {formatToman(tx.amount_irt)}
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/70 text-slate-400 tabular-nums">
                          <span>{formatJalaliDate(tx.tx_date)}</span>
                          <span>
                            مانده:{' '}
                            <strong className="text-slate-200">
                              {formatToman(tx.balance_after_irt)}
                            </strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}

        {/* Tab 2: Bank Transfers History */}
        {activeTab === 'transfers' && (
          <>
            {transfers.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-slate-400">
                  هنوز هیچ انتقال بین‌حسابی یا کارت‌به‌کارتی ثبت نشده است.
                </p>
                {activeAccounts.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => openTransferModal()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-500 cursor-pointer"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                    <span>ثبت اولین انتقال بین‌حسابی</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-right text-sm border-collapse">
                    <thead className="bg-slate-950/90 border-b border-slate-800 text-xs font-semibold text-slate-300">
                      <tr>
                        <th className="py-3.5 px-4 whitespace-nowrap">از حساب (مبدا)</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">به حساب (مقصد)</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">تاریخ</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">مبلغ انتقال</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">کارمزد</th>
                        <th className="py-3.5 px-4 whitespace-nowrap text-left">عملیات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {transfers.map((tr) => {
                        const isConfirming = confirmReverseTransferId === tr.id;
                        return (
                          <tr
                            key={tr.id}
                            className="bg-slate-900/40 even:bg-slate-950/35 hover:bg-teal-950/20 transition-colors"
                          >
                            <td className="py-3.5 px-4 align-middle font-semibold text-slate-100">
                              <div>{tr.from_account_title}</div>
                              {tr.notes && (
                                <div className="text-xs font-normal text-slate-400 mt-0.5 truncate max-w-xs">
                                  {tr.notes}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 align-middle font-semibold text-teal-300">
                              {tr.to_account_title}
                            </td>
                            <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums text-xs text-slate-300">
                              {formatJalaliDate(tr.transfer_date)}
                            </td>
                            <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums font-bold text-slate-50">
                              {formatToman(tr.amount_irt)}
                            </td>
                            <td className="py-3.5 px-4 align-middle whitespace-nowrap tabular-nums text-xs text-amber-300">
                              {tr.fee_irt > 0 ? formatToman(tr.fee_irt) : 'بدون کارمزد'}
                            </td>
                            <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                {isConfirming ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={busyAction}
                                      onClick={() => void handleReverseTransfer(tr.id)}
                                      className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                                    >
                                      تایید برگشت
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmReverseTransferId(null)}
                                      className="px-2 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                                    >
                                      لغو
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmReverseTransferId(tr.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 text-xs text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>لغو و برگشت</span>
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

                <div className="md:hidden divide-y divide-slate-800">
                  {transfers.map((tr) => {
                    const isConfirming = confirmReverseTransferId === tr.id;
                    return (
                      <div key={tr.id} className="p-4 space-y-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-100">
                              {tr.from_account_title} ← {tr.to_account_title}
                            </div>
                            <div className="text-slate-400 mt-0.5 tabular-nums">
                              {formatJalaliDate(tr.transfer_date)}
                              {tr.fee_irt > 0
                                ? ` · کارمزد: ${formatToman(tr.fee_irt, false)}`
                                : ''}
                            </div>
                          </div>
                          <div className="text-sm font-extrabold text-slate-50 tabular-nums shrink-0">
                            {formatToman(tr.amount_irt)}
                          </div>
                        </div>
                        {tr.notes && <p className="text-slate-400">{tr.notes}</p>}
                        <div className="flex items-center gap-2 pt-1">
                          {isConfirming ? (
                            <>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => void handleReverseTransfer(tr.id)}
                                className="flex-1 min-h-[38px] rounded-lg bg-rose-600 text-white font-medium cursor-pointer"
                              >
                                تایید لغو و برگشت موجودی
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmReverseTransferId(null)}
                                className="min-h-[38px] px-3 rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
                              >
                                لغو
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmReverseTransferId(tr.id)}
                              className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-300 font-medium cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>لغو و برگشت انتقال</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}
      </section>

      {/* Modal 1: Add / Edit Bank Account */}
      {accountModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-slate-100">
                {editingAccount ? 'ویرایش حساب بانکی' : 'افزودن حساب / کارت بانکی جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setAccountModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-3 rounded-lg border border-rose-800/70 bg-rose-950/50 p-2.5 text-xs text-rose-200">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveAccount} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  عنوان حساب
                </label>
                <input
                  type="text"
                  value={accountForm.title}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, title: e.target.value })
                  }
                  placeholder="مثلاً: کارت روزمره ملت یا حساب حقوق"
                  maxLength={80}
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    نام بانک / صندوق
                  </label>
                  <input
                    type="text"
                    value={accountForm.bank_name}
                    onChange={(e) =>
                      setAccountForm({ ...accountForm, bank_name: e.target.value })
                    }
                    placeholder="مثلاً: ملت، سامان، بلو"
                    maxLength={80}
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    نوع حساب
                  </label>
                  <select
                    value={accountForm.account_type}
                    onChange={(e) =>
                      setAccountForm({
                        ...accountForm,
                        account_type: e.target.value as BankAccountType,
                      })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    {(Object.keys(BANK_ACCOUNT_TYPE_LABELS) as BankAccountType[]).map(
                      (key) => (
                        <option key={key} value={key}>
                          {BANK_ACCOUNT_TYPE_LABELS[key]}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    ۴ رقم آخر کارت (اختیاری)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    dir="ltr"
                    value={accountForm.card_last4}
                    onChange={(e) =>
                      setAccountForm({
                        ...accountForm,
                        card_last4: e.target.value.replace(/\D/g, '').slice(0, 4),
                      })
                    }
                    placeholder="مثلاً: 4812"
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 font-mono tabular-nums placeholder:text-slate-500"
                  />
                </div>

                {!editingAccount && (
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      موجودی فعلی / اولیه (تومان)
                    </label>
                    <FormattedNumberInput
                      value={accountForm.initial_balance_irt}
                      onChange={(val) =>
                        setAccountForm({ ...accountForm, initial_balance_irt: val })
                      }
                      allowDecimal={false}
                      showTomanWords={true}
                      placeholder="مثلاً: 25,000,000"
                    />
                  </div>
                )}
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-300 mb-1.5">
                  رنگ شاخص کارت
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {BANK_ACCOUNT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setAccountForm({ ...accountForm, color: hex })}
                      aria-label={`انتخاب رنگ ${hex}`}
                      className={`w-7 h-7 rounded-full border-2 transition-transform cursor-pointer ${
                        accountForm.color === hex
                          ? 'border-white scale-110'
                          : 'border-transparent opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 cursor-pointer">
                <span className="text-xs font-medium text-slate-200">
                  تنظیم به عنوان حساب پیش‌فرض
                </span>
                <input
                  type="checkbox"
                  checked={accountForm.is_default}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, is_default: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-teal-500"
                />
              </label>

              {editingAccount && (
                <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 cursor-pointer">
                  <span className="text-xs font-medium text-slate-200">
                    حساب فعال است (در لیست انتخاب‌ها و جمع نقدینگی لحاظ شود)
                  </span>
                  <input
                    type="checkbox"
                    checked={accountForm.is_active}
                    onChange={(e) =>
                      setAccountForm({ ...accountForm, is_active: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-teal-500"
                  />
                </label>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  توضیحات (اختیاری)
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={accountForm.notes}
                  onChange={(e) =>
                    setAccountForm({ ...accountForm, notes: e.target.value })
                  }
                  placeholder="شماره شبا، توضیحات حساب یا کاربرد..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAccountModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'در حال ذخیره...' : 'ذخیره حساب'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Adjust Balance */}
      {adjustingAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-100">
                  اصلاح موجودی «{adjustingAccount.title}»
                </h3>
                <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                  موجودی فعلی: {formatToman(adjustingAccount.balance_irt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustingAccount(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-3 rounded-lg border border-rose-800/70 bg-rose-950/50 p-2.5 text-xs text-rose-200">
                {formError}
              </div>
            )}

            <form onSubmit={handleAdjustBalance} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setAdjustForm({
                      ...adjustForm,
                      mode: 'set',
                      amount_irt: String(adjustingAccount.balance_irt),
                    })
                  }
                  className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                    adjustForm.mode === 'set'
                      ? 'border-teal-500 bg-teal-500/15 text-teal-300'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                >
                  تنظیم موجودی دقیق جدید
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setAdjustForm({
                      ...adjustForm,
                      mode: 'delta',
                      amount_irt: '',
                    })
                  }
                  className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                    adjustForm.mode === 'delta'
                      ? 'border-teal-500 bg-teal-500/15 text-teal-300'
                      : 'border-slate-700 bg-slate-950 text-slate-300'
                  }`}
                >
                  افزایش / کاهش مبلغ
                </button>
              </div>

              {adjustForm.mode === 'delta' && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setAdjustForm({ ...adjustForm, direction: 'credit' })
                    }
                    className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                      adjustForm.direction === 'credit'
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    + افزایش موجودی
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setAdjustForm({ ...adjustForm, direction: 'debit' })
                    }
                    className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                      adjustForm.direction === 'debit'
                        ? 'border-rose-500 bg-rose-500/15 text-rose-300'
                        : 'border-slate-700 bg-slate-950 text-slate-300'
                    }`}
                  >
                    − کاهش موجودی
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {adjustForm.mode === 'set'
                    ? 'موجودی جدید حساب (تومان)'
                    : 'مبلغ تغییر (تومان)'}
                </label>
                <FormattedNumberInput
                  value={adjustForm.amount_irt}
                  onChange={(val) =>
                    setAdjustForm({ ...adjustForm, amount_irt: val })
                  }
                  allowDecimal={false}
                  showTomanWords={true}
                  required
                />
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 flex items-center justify-between text-xs tabular-nums">
                <span className="text-slate-400">موجودی پس از اصلاح:</span>
                <span
                  className={`font-bold ${
                    adjustPreviewBalance >= 0 ? 'text-teal-300' : 'text-rose-400'
                  }`}
                >
                  {formatToman(adjustPreviewBalance)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    عنوان در گردش حساب (اختیاری)
                  </label>
                  <input
                    type="text"
                    value={adjustForm.title}
                    onChange={(e) =>
                      setAdjustForm({ ...adjustForm, title: e.target.value })
                    }
                    placeholder="مثلاً: تطبیق با موجودی بانک"
                    maxLength={100}
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                  />
                </div>
                <JalaliDatePicker
                  label="تاریخ"
                  value={adjustForm.tx_date}
                  onChange={(iso) => setAdjustForm({ ...adjustForm, tx_date: iso })}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  توضیحات (اختیاری)
                </label>
                <input
                  type="text"
                  value={adjustForm.notes}
                  onChange={(e) =>
                    setAdjustForm({ ...adjustForm, notes: e.target.value })
                  }
                  placeholder="دلیل اصلاح موجودی..."
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustingAccount(null)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'در حال ثبت...' : 'ثبت اصلاح موجودی'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Bank Transfer (Card-to-Card) */}
      {transferModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-slate-100">
                انتقال بین‌حسابی / کارت‌به‌کارت
              </h3>
              <button
                type="button"
                onClick={() => setTransferModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-3 rounded-lg border border-rose-800/70 bg-rose-950/50 p-2.5 text-xs text-rose-200">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateTransfer} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  از حساب (مبدا)
                </label>
                <select
                  value={transferForm.from_account_id}
                  onChange={(e) => {
                    const nextFrom = e.target.value;
                    const nextTo =
                      nextFrom === transferForm.to_account_id
                        ? String(
                            activeAccounts.find((a) => String(a.id) !== nextFrom)
                              ?.id ?? ''
                          )
                        : transferForm.to_account_id;
                    setTransferForm({
                      ...transferForm,
                      from_account_id: nextFrom,
                      to_account_id: nextTo,
                    });
                  }}
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                >
                  {activeAccounts.map((acc) => (
                    <option key={acc.id} value={String(acc.id)}>
                      {acc.title} ({formatToman(acc.balance_irt, false)} تومان)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  به حساب (مقصد)
                </label>
                <select
                  value={transferForm.to_account_id}
                  onChange={(e) =>
                    setTransferForm({ ...transferForm, to_account_id: e.target.value })
                  }
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                >
                  {activeAccounts
                    .filter((acc) => String(acc.id) !== transferForm.from_account_id)
                    .map((acc) => (
                      <option key={acc.id} value={String(acc.id)}>
                        {acc.title} ({formatToman(acc.balance_irt, false)} تومان)
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    مبلغ انتقال (تومان)
                  </label>
                  <FormattedNumberInput
                    value={transferForm.amount_irt}
                    onChange={(val) =>
                      setTransferForm({ ...transferForm, amount_irt: val })
                    }
                    allowDecimal={false}
                    showTomanWords={true}
                    placeholder="مثلاً: 5,000,000"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    کارمزد بانکی (اختیاری - تومان)
                  </label>
                  <FormattedNumberInput
                    value={transferForm.fee_irt}
                    onChange={(val) =>
                      setTransferForm({ ...transferForm, fee_irt: val })
                    }
                    allowDecimal={false}
                    showTomanWords={true}
                    placeholder="مثلاً: 720"
                  />
                </div>
              </div>

              <JalaliDatePicker
                label="تاریخ انتقال (شمسی)"
                value={transferForm.transfer_date}
                onChange={(iso) =>
                  setTransferForm({ ...transferForm, transfer_date: iso })
                }
              />

              {transferSourceAccount && transferDestAccount && transferAmountNum > 0 && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1.5 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">
                      مانده «{transferSourceAccount.title}» بعد از انتقال:
                    </span>
                    <span
                      className={`font-bold ${
                        transferExceedsSource ? 'text-amber-300' : 'text-slate-100'
                      }`}
                    >
                      {formatToman(
                        transferSourceAccount.balance_irt - transferTotalDebit
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">
                      مانده «{transferDestAccount.title}» بعد از انتقال:
                    </span>
                    <span className="font-bold text-emerald-400">
                      {formatToman(
                        transferDestAccount.balance_irt + transferAmountNum
                      )}
                    </span>
                  </div>
                  {transferExceedsSource && (
                    <p className="text-[11px] text-amber-300 pt-1">
                      توجه: مبلغ انتقال و کارمزد از موجودی فعلی حساب مبدا بیشتر است (امکان ثبت با تراز منفی وجود دارد).
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  توضیحات (اختیاری)
                </label>
                <input
                  type="text"
                  value={transferForm.notes}
                  onChange={(e) =>
                    setTransferForm({ ...transferForm, notes: e.target.value })
                  }
                  placeholder="مثلاً: شارژ کارت روزمره برای مخارج هفته"
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTransferModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'در حال ثبت...' : 'انجام انتقال'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 4: Manual Income / Deposit */}
      {incomeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-slate-100">
                ثبت واریز / درآمد جدید به حساب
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

            {formError && (
              <div className="mb-3 rounded-lg border border-rose-800/70 bg-rose-950/50 p-2.5 text-xs text-rose-200">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveManualIncome} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  عنوان واریز / درآمد
                </label>
                <input
                  type="text"
                  value={incomeForm.title}
                  onChange={(e) =>
                    setIncomeForm({ ...incomeForm, title: e.target.value })
                  }
                  placeholder="مثلاً: حق‌الزحمه پروژه، فروش کالا، هدیه یا سود"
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
                    required
                  >
                    {activeAccounts.map((acc) => (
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
                    مبلغ واریز (تومان)
                  </label>
                  <FormattedNumberInput
                    value={incomeForm.amount_irt}
                    onChange={(val) =>
                      setIncomeForm({ ...incomeForm, amount_irt: val })
                    }
                    allowDecimal={false}
                    showTomanWords={true}
                    placeholder="مثلاً: 10,000,000"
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
                  placeholder="جزئیات واریزکننده..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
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
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'در حال ثبت...' : 'ثبت واریز'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
