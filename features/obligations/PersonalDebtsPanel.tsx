'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  CreditCard,
  Download,
  Edit3,
  HandCoins,
  History,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import JalaliDatePicker from '@/components/ui/JalaliDatePicker';
import { redirectIfUnauthorized } from '@/lib/client-api';
import { downloadCsv } from '@/lib/csv-export';
import {
  formatJalaliDate,
  formatToman,
  getTehranIsoDate,
  toPersianDigits,
} from '@/lib/jalali';
import type {
  BankAccount,
  PersonalDebtDirection,
  PersonalDebtItem,
  PersonalDebtsOverview,
} from '@/types/finance';

interface PersonalDebtsPanelProps {
  debtsOverview: PersonalDebtsOverview | null;
  loading: boolean;
  bankAccounts: BankAccount[];
  createModalOpen: boolean;
  onCreateModalOpenChange: (open: boolean) => void;
  onUpdated: (next: PersonalDebtsOverview) => void;
  onAccountChanged?: () => void;
}

function getStatusBadge(item: PersonalDebtItem): {
  label: string;
  className: string;
} {
  if (item.status === 'settled') {
    return {
      label: 'تسویه‌شده',
      className: 'border-emerald-700/60 bg-emerald-500/15 text-emerald-300',
    };
  }
  if (item.status === 'partial') {
    return {
      label: 'پرداخت جزئی',
      className: 'border-sky-700/60 bg-sky-500/15 text-sky-300',
    };
  }
  return {
    label: 'باز',
    className: 'border-amber-700/60 bg-amber-500/15 text-amber-300',
  };
}

function renderDebtDueStatus(item: PersonalDebtItem) {
  if (item.status === 'settled') {
    return <span className="text-emerald-400 font-medium">تسویه کامل</span>;
  }
  if (!item.due_date || item.days_until_due === null) {
    return <span className="text-slate-400">بدون سررسید مشخص</span>;
  }
  const days = item.days_until_due;
  if (days < 0) {
    return (
      <span className="text-rose-400 font-semibold inline-flex items-center gap-1">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        {toPersianDigits(Math.abs(days))} روز تاخیر
      </span>
    );
  }
  if (days === 0) {
    return <span className="text-amber-300 font-semibold">سررسید امروز</span>;
  }
  if (days <= 7) {
    return (
      <span className="text-amber-300 font-semibold">
        {toPersianDigits(days)} روز مانده
      </span>
    );
  }
  return (
    <span className="text-slate-300">{toPersianDigits(days)} روز مانده</span>
  );
}

interface DebtFormModalProps {
  mode: 'create' | 'edit';
  initialDebt?: PersonalDebtItem;
  activeBankAccounts: BankAccount[];
  onClose: () => void;
  onSaved: (overview: PersonalDebtsOverview, touchedBank: boolean) => void;
}

function DebtFormModal({
  mode,
  initialDebt,
  activeBankAccounts,
  onClose,
  onSaved,
}: DebtFormModalProps) {
  const router = useRouter();
  const [direction, setDirection] = useState<PersonalDebtDirection>(
    initialDebt?.direction ?? 'payable'
  );
  const [counterparty, setCounterparty] = useState(
    initialDebt?.counterparty ?? ''
  );
  const [title, setTitle] = useState(initialDebt?.title ?? '');
  const [amount, setAmount] = useState(
    initialDebt ? String(initialDebt.original_amount_irt) : ''
  );
  const [debtDate, setDebtDate] = useState(
    initialDebt?.debt_date ?? getTehranIsoDate()
  );
  const [dueDate, setDueDate] = useState(initialDebt?.due_date ?? '');
  const [accountId, setAccountId] = useState('');
  const [notes, setNotes] = useState(initialDebt?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const numericAmount = Number(amount);
    if (!counterparty.trim()) {
      setFormError('نام شخص یا طرف حساب را وارد کنید.');
      return;
    }
    if (!title.trim()) {
      setFormError('موضوع یا بابت قرض را وارد کنید.');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('مبلغ باید بزرگ‌تر از صفر باشد.');
      return;
    }

    setSubmitting(true);
    try {
      const payload =
        mode === 'create'
          ? {
              direction,
              counterparty: counterparty.trim(),
              title: title.trim(),
              original_amount_irt: numericAmount,
              debt_date: debtDate,
              due_date: dueDate || null,
              account_id: accountId ? Number(accountId) : null,
              notes: notes.trim() || null,
            }
          : {
              direction,
              counterparty: counterparty.trim(),
              title: title.trim(),
              original_amount_irt: numericAmount,
              debt_date: debtDate,
              due_date: dueDate || null,
              notes: notes.trim() || null,
            };

      const res = await fetch(
        mode === 'create' ? '/api/debts' : `/api/debts/${initialDebt!.id}`,
        {
          method: mode === 'create' ? 'POST' : 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );

      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as PersonalDebtsOverview & {
        error?: string;
      };
      if (!res.ok) {
        setFormError(json.error || 'خطا در ذخیره اطلاعات طلب و بدهی');
        return;
      }

      onSaved(json, mode === 'create' && Boolean(accountId));
      onClose();
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
          <div className="flex items-center gap-2">
            <HandCoins className="w-4 h-4 text-teal-400 shrink-0" />
            <h3 className="text-base font-bold text-slate-100">
              {mode === 'create'
                ? 'ثبت طلب یا بدهی شخصی جدید'
                : 'ویرایش طلب / بدهی شخصی'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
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

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              نوع حساب‌کتاب
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDirection('payable')}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  direction === 'payable'
                    ? 'border-rose-500/70 bg-rose-500/15 text-rose-200'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <ArrowUpRight className="w-4 h-4 shrink-0" />
                <span>بدهی من به شخص</span>
              </button>
              <button
                type="button"
                onClick={() => setDirection('receivable')}
                className={`rounded-xl border px-3 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  direction === 'receivable'
                    ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <ArrowDownLeft className="w-4 h-4 shrink-0" />
                <span>طلب من از شخص</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                نام شخص / طرف حساب
              </label>
              <input
                type="text"
                value={counterparty}
                onChange={(e) => setCounterparty(e.target.value)}
                placeholder="مثال: علی رضایی یا همکار"
                className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                موضوع / بابت
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: قرض دستی یا سهم سفر"
                className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              مبلغ کل (تومان)
            </label>
            <FormattedNumberInput
              value={amount}
              onChange={setAmount}
              allowDecimal={false}
              showTomanWords={true}
              placeholder="مثال: 10,000,000"
              required
            />
            {mode === 'edit' &&
              initialDebt &&
              initialDebt.paid_amount_irt > 0 && (
                <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                  تاکنون {formatToman(initialDebt.paid_amount_irt)} پرداخت شده؛
                  مبلغ کل نمی‌تواند کمتر از مبلغ پرداخت‌شده باشد.
                </p>
              )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <JalaliDatePicker
              label="تاریخ ایجاد / قرض (شمسی)"
              value={debtDate}
              onChange={setDebtDate}
            />
            <JalaliDatePicker
              label="تاریخ سررسید تسویه (اختیاری)"
              value={dueDate}
              onChange={setDueDate}
              allowClear={true}
              placeholder="بدون سررسید مشخص"
            />
          </div>

          {mode === 'create' && activeBankAccounts.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-300">
                  تغییر همزمان موجودی حساب بانکی (اختیاری)
                </label>
                <Link
                  href="/accounts"
                  className="text-[11px] text-teal-400 hover:text-teal-300"
                >
                  حساب‌های بانکی
                </Link>
              </div>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
              >
                <option value="">بدون تغییر موجودی حساب بانکی</option>
                {activeBankAccounts.map((acc) => (
                  <option key={acc.id} value={String(acc.id)}>
                    {acc.title} — موجودی: {formatToman(acc.balance_irt, false)}{' '}
                    تومان
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {direction === 'receivable'
                  ? 'در صورت انتخاب حساب، چون به شخص قرض داده‌اید، مبلغ از موجودی آن حساب کسر می‌شود.'
                  : 'در صورت انتخاب حساب، چون از شخص قرض گرفته‌اید، مبلغ به موجودی آن حساب واریز می‌شود.'}
              </p>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              توضیحات (اختیاری)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="یادداشت یا شرایط بازپرداخت..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
            >
              {submitting
                ? 'در حال ذخیره...'
                : mode === 'create'
                ? 'ثبت رکورد'
                : 'ذخیره تغییرات'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DebtPaymentModalProps {
  debt: PersonalDebtItem;
  activeBankAccounts: BankAccount[];
  defaultAccountId: string;
  onClose: () => void;
  onSaved: (overview: PersonalDebtsOverview, touchedBank: boolean) => void;
}

function DebtPaymentModal({
  debt,
  activeBankAccounts,
  defaultAccountId,
  onClose,
  onSaved,
}: DebtPaymentModalProps) {
  const router = useRouter();
  const [amount, setAmount] = useState(String(debt.remaining_amount_irt));
  const [paymentDate, setPaymentDate] = useState(getTehranIsoDate());
  const [accountId, setAccountId] = useState(defaultAccountId);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('مبلغ پرداخت جزئی باید بزرگ‌تر از صفر باشد.');
      return;
    }
    if (numericAmount > debt.remaining_amount_irt) {
      setFormError(
        `مبلغ پرداخت نمی‌تواند از مانده فعلی (${formatToman(
          debt.remaining_amount_irt
        )}) بیشتر باشد.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/debts/${debt.id}/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount_irt: numericAmount,
          payment_date: paymentDate,
          account_id: accountId ? Number(accountId) : null,
          notes: notes.trim() || null,
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as PersonalDebtsOverview & {
        error?: string;
      };
      if (!res.ok) {
        setFormError(json.error || 'خطا در ثبت پرداخت جزئی');
        return;
      }
      onSaved(json, Boolean(accountId));
      onClose();
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const isReceivable = debt.direction === 'receivable';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-teal-400 shrink-0" />
            <h3 className="text-base font-bold text-slate-100">
              {isReceivable
                ? 'ثبت دریافت جزئی / تسویه طلب'
                : 'ثبت پرداخت جزئی / تسویه بدهی'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mb-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1 text-xs tabular-nums">
          <div className="font-bold text-slate-100">
            {isReceivable ? 'طلب از' : 'بدهی به'} {debt.counterparty} —{' '}
            {debt.title}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-400 pt-1">
            <span>
              مانده فعلی:{' '}
              <strong
                className={isReceivable ? 'text-emerald-300' : 'text-rose-300'}
              >
                {formatToman(debt.remaining_amount_irt)}
              </strong>
            </span>
            <span>مبلغ کل: {formatToman(debt.original_amount_irt)}</span>
          </div>
        </div>

        {formError && (
          <div className="mb-3 rounded-lg border border-rose-800/70 bg-rose-950/50 p-2.5 text-xs text-rose-200">
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-medium text-slate-300">
                مبلغ پرداختی (تومان)
              </label>
              <button
                type="button"
                onClick={() => setAmount(String(debt.remaining_amount_irt))}
                className="text-[11px] font-medium text-teal-400 hover:text-teal-300 cursor-pointer"
              >
                تسویه کامل مانده
              </button>
            </div>
            <FormattedNumberInput
              value={amount}
              onChange={setAmount}
              allowDecimal={false}
              showTomanWords={true}
              placeholder="مثال: 2,000,000"
              required
            />
          </div>

          <JalaliDatePicker
            label="تاریخ پرداخت / دریافت (شمسی)"
            value={paymentDate}
            onChange={setPaymentDate}
          />

          {activeBankAccounts.length > 0 && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <CreditCard className="w-3.5 h-3.5 text-teal-400" />
                  <span>
                    {isReceivable
                      ? 'واریز به حساب بانکی'
                      : 'برداشت از حساب بانکی'}
                  </span>
                </label>
                <Link
                  href="/accounts"
                  className="text-[11px] text-teal-400 hover:text-teal-300"
                >
                  حساب‌های بانکی
                </Link>
              </div>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
              >
                <option value="">ثبت بدون تغییر موجودی حساب بانکی</option>
                {activeBankAccounts.map((acc) => (
                  <option key={acc.id} value={String(acc.id)}>
                    {acc.title} — موجودی: {formatToman(acc.balance_irt, false)}{' '}
                    تومان
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              توضیحات پرداخت (اختیاری)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="مثال: قسط اول یا کارت‌به‌کارت"
              className="w-full min-h-[40px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'در حال ثبت...' : 'تایید و ثبت پرداخت'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function PersonalDebtsPanel({
  debtsOverview,
  loading,
  bankAccounts,
  createModalOpen,
  onCreateModalOpenChange,
  onUpdated,
  onAccountChanged,
}: PersonalDebtsPanelProps) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [directionFilter, setDirectionFilter] = useState<
    'all' | PersonalDebtDirection
  >('all');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'settled'
  >('all');
  const [editingDebt, setEditingDebt] = useState<PersonalDebtItem | null>(null);
  const [payingDebt, setPayingDebt] = useState<PersonalDebtItem | null>(null);
  const [expandedDebtIds, setExpandedDebtIds] = useState<Record<number, boolean>>(
    {}
  );
  const [confirmDeleteDebtId, setConfirmDeleteDebtId] = useState<number | null>(
    null
  );
  const [confirmDeletePaymentId, setConfirmDeletePaymentId] = useState<
    number | null
  >(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const activeBankAccounts = useMemo(
    () => bankAccounts.filter((a) => a.is_active),
    [bankAccounts]
  );

  const defaultBankAccountId = useMemo(() => {
    const found =
      activeBankAccounts.find((a) => a.is_default) ??
      activeBankAccounts[0] ??
      null;
    return found ? String(found.id) : '';
  }, [activeBankAccounts]);

  const items = useMemo(
    () => debtsOverview?.items ?? [],
    [debtsOverview?.items]
  );
  const summary = debtsOverview?.summary;

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (directionFilter !== 'all' && item.direction !== directionFilter) {
        return false;
      }
      if (statusFilter === 'active' && item.status === 'settled') {
        return false;
      }
      if (statusFilter === 'settled' && item.status !== 'settled') {
        return false;
      }
      if (!q) return true;
      return (
        item.counterparty.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        (item.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, directionFilter, statusFilter, search]);

  const toggleHistory = (debtId: number) => {
    setExpandedDebtIds((prev) => ({ ...prev, [debtId]: !prev[debtId] }));
  };

  const handleSaved = (next: PersonalDebtsOverview, touchedBank: boolean) => {
    setActionError(null);
    onUpdated(next);
    if (touchedBank) {
      onAccountChanged?.();
    }
  };

  const handleDeleteDebt = async (debt: PersonalDebtItem) => {
    setActionError(null);
    setBusyActionId(`debt-${debt.id}`);
    try {
      const res = await fetch(`/api/debts/${debt.id}`, { method: 'DELETE' });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as PersonalDebtsOverview & {
        error?: string;
      };
      if (!res.ok) {
        setActionError(json.error || 'خطا در حذف رکورد');
        return;
      }
      setConfirmDeleteDebtId(null);
      const hadLinkedAccounts =
        Boolean(debt.initial_account_id) ||
        debt.payments.some((p) => Boolean(p.account_id));
      onUpdated(json);
      if (hadLinkedAccounts) {
        onAccountChanged?.();
      }
    } catch {
      setActionError('خطا در ارتباط با سرور هنگام حذف');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleDeletePayment = async (
    debtId: number,
    paymentId: number,
    hadAccount: boolean
  ) => {
    setActionError(null);
    setBusyActionId(`pay-${paymentId}`);
    try {
      const res = await fetch(
        `/api/debts/${debtId}/payments?paymentId=${paymentId}`,
        { method: 'DELETE' }
      );
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as PersonalDebtsOverview & {
        error?: string;
      };
      if (!res.ok) {
        setActionError(json.error || 'خطا در حذف پرداخت جزئی');
        return;
      }
      setConfirmDeletePaymentId(null);
      onUpdated(json);
      if (hadAccount) {
        onAccountChanged?.();
      }
    } catch {
      setActionError('خطا در ارتباط با سرور هنگام حذف پرداخت');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleExportCsv = () => {
    const rows = filteredItems.map((item) => [
      item.direction === 'receivable' ? 'طلب از شخص' : 'بدهی به شخص',
      item.counterparty,
      item.title,
      item.original_amount_irt,
      item.paid_amount_irt,
      item.remaining_amount_irt,
      formatJalaliDate(item.debt_date),
      item.due_date ? formatJalaliDate(item.due_date) : 'بدون سررسید',
      getStatusBadge(item).label,
      item.notes ?? '',
    ]);
    downloadCsv(
      `hesabyar-personal-debts-${getTehranIsoDate()}`,
      [
        'نوع',
        'طرف حساب',
        'موضوع',
        'مبلغ کل (تومان)',
        'پرداخت‌شده (تومان)',
        'مانده (تومان)',
        'تاریخ ایجاد (شمسی)',
        'تاریخ سررسید (شمسی)',
        'وضعیت',
        'توضیحات',
      ],
      rows
    );
  };

  return (
    <section className="space-y-4">
      {/* Mini Summary Row */}
      {!loading && summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-emerald-900/50 bg-slate-900/90 p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-400">کل طلب از اشخاص</div>
              <div className="text-base sm:text-lg font-extrabold text-emerald-400 tabular-nums mt-0.5">
                {formatToman(summary.total_receivable_remaining_irt)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                {toPersianDigits(summary.open_receivable_count)} مورد باز
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
          </div>

          <div className="rounded-xl border border-rose-900/50 bg-slate-900/90 p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-400">کل بدهی به اشخاص</div>
              <div className="text-base sm:text-lg font-extrabold text-rose-400 tabular-nums mt-0.5">
                {formatToman(summary.total_payable_remaining_irt)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                {toPersianDigits(summary.open_payable_count)} مورد باز
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-rose-500/12 border border-rose-500/25 flex items-center justify-center text-rose-400 shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-400">
                تراز خالص حساب‌کتاب شخصی
              </div>
              <div
                className={`text-base sm:text-lg font-extrabold tabular-nums mt-0.5 ${
                  summary.net_personal_balance_irt >= 0
                    ? 'text-teal-300'
                    : 'text-amber-300'
                }`}
              >
                {formatToman(summary.net_personal_balance_irt)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                {toPersianDigits(summary.settled_count)} تسویه‌شده
                {summary.overdue_count > 0 &&
                  ` · ${toPersianDigits(summary.overdue_count)} معوق`}
              </div>
            </div>
            <div className="w-9 h-9 rounded-lg bg-teal-500/12 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
        </div>
      )}

      {actionError && (
        <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-3 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-300 hover:text-rose-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filters & Export Bar */}
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
            {(
              [
                ['all', 'همه'],
                ['receivable', 'طلب از اشخاص'],
                ['payable', 'بدهی به اشخاص'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDirectionFilter(key)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  directionFilter === key
                    ? 'bg-slate-800 text-slate-50 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی نام شخص یا موضوع..."
              className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 pr-9 pl-3 py-1.5 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <select
            aria-label="فیلتر وضعیت تسویه"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | 'active' | 'settled')
            }
            className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
          >
            <option value="all">همه وضعیت‌ها</option>
            <option value="active">باز و در جریان</option>
            <option value="settled">تسویه‌شده</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredItems.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>خروجی اکسل (CSV)</span>
          </button>
        </div>
      </div>

      {/* Main List */}
      <div className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            <div className="h-16 bg-slate-800 rounded-lg animate-pulse" />
            <div className="h-16 bg-slate-800 rounded-lg animate-pulse" />
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center text-teal-400 mx-auto">
              <HandCoins className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-200">
                هنوز هیچ طلب یا بدهی شخصی ثبت نشده است.
              </p>
              <p className="text-xs text-slate-400">
                برای پیگیری قرض‌های دستی با دوستان، خانواده یا همکاران و ثبت
                پرداخت‌های جزئی یک مورد جدید ثبت کنید.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onCreateModalOpenChange(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-teal-500 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>ثبت اولین طلب یا بدهی</span>
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-8 text-center space-y-2.5">
            <p className="text-sm text-slate-400">
              موردی با این فیلتر یا عبارت جستجو یافت نشد.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDirectionFilter('all');
                setStatusFilter('all');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              پاک کردن فیلترها
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {filteredItems.map((debt) => {
              const isReceivable = debt.direction === 'receivable';
              const statusBadge = getStatusBadge(debt);
              const isExpanded = Boolean(expandedDebtIds[debt.id]);
              const isConfirmingDelete = confirmDeleteDebtId === debt.id;

              return (
                <div key={debt.id} className="p-4 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                    <div className="space-y-2 flex-1 min-w-0">
                      {/* Header line */}
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                            isReceivable
                              ? 'border-emerald-700/60 bg-emerald-500/15 text-emerald-300'
                              : 'border-rose-700/60 bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {isReceivable ? (
                            <ArrowDownLeft className="w-3 h-3" />
                          ) : (
                            <ArrowUpRight className="w-3 h-3" />
                          )}
                          <span>
                            {isReceivable ? 'طلب از شخص' : 'بدهی به شخص'}
                          </span>
                        </span>

                        <span className="text-sm font-bold text-slate-100">
                          {debt.counterparty}
                        </span>
                        <span className="text-slate-600">—</span>
                        <span className="text-xs sm:text-sm font-medium text-slate-300">
                          {debt.title}
                        </span>

                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusBadge.className}`}
                        >
                          {statusBadge.label}
                        </span>
                      </div>

                      {/* Amounts & Dates Grid */}
                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 text-xs text-slate-300 tabular-nums">
                        <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-2 sm:p-0 sm:border-0 sm:bg-transparent">
                          <span className="text-[11px] text-slate-400 block sm:hidden">
                            مانده باقیمانده
                          </span>
                          <span
                            className={`font-bold sm:font-semibold block sm:inline ${
                              debt.status === 'settled'
                                ? 'text-emerald-400'
                                : isReceivable
                                ? 'text-emerald-300'
                                : 'text-rose-300'
                            }`}
                          >
                            <span className="hidden sm:inline text-slate-400 font-normal">
                              مانده:{' '}
                            </span>
                            {formatToman(debt.remaining_amount_irt)}
                          </span>
                        </div>

                        <span className="hidden sm:inline text-slate-700">·</span>

                        <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-2 sm:p-0 sm:border-0 sm:bg-transparent">
                          <span className="text-[11px] text-slate-400 block sm:hidden">
                            کل قرض / پرداخت‌شده
                          </span>
                          <span className="text-slate-300 block sm:inline">
                            <span className="hidden sm:inline text-slate-400">
                              کل:{' '}
                            </span>
                            {formatToman(debt.original_amount_irt)}
                            {debt.paid_amount_irt > 0 && (
                              <span className="text-slate-400">
                                {' '}
                                (پرداختی: {formatToman(debt.paid_amount_irt, false)})
                              </span>
                            )}
                          </span>
                        </div>

                        <span className="hidden sm:inline text-slate-700">·</span>

                        <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-2 sm:p-0 sm:border-0 sm:bg-transparent">
                          <span className="text-[11px] text-slate-400 block sm:hidden">
                            تاریخ ثبت
                          </span>
                          <span className="text-slate-300 block sm:inline">
                            <span className="hidden sm:inline text-slate-400">
                              ثبت:{' '}
                            </span>
                            {formatJalaliDate(debt.debt_date)}
                          </span>
                        </div>

                        <span className="hidden sm:inline text-slate-700">·</span>

                        <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-2 sm:p-0 sm:border-0 sm:bg-transparent">
                          <span className="text-[11px] text-slate-400 block sm:hidden">
                            سررسید تسویه
                          </span>
                          <span className="inline-flex flex-wrap items-center gap-1.5">
                            {debt.due_date ? (
                              <>
                                <CalendarClock className="w-3.5 h-3.5 text-slate-400 hidden sm:inline" />
                                <span className="text-slate-300">
                                  {formatJalaliDate(debt.due_date)}
                                </span>
                                <span className="text-slate-600">·</span>
                              </>
                            ) : null}
                            {renderDebtDueStatus(debt)}
                          </span>
                        </div>
                      </div>

                      {/* Progress Bar */}
                      <div className="max-w-md space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                          <span>پیشرفت تسویه</span>
                          <span>
                            {toPersianDigits(debt.progress_percent)}٪
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              debt.status === 'settled'
                                ? 'bg-emerald-500'
                                : isReceivable
                                ? 'bg-teal-400'
                                : 'bg-amber-400'
                            }`}
                            style={{ width: `${debt.progress_percent}%` }}
                          />
                        </div>
                      </div>

                      {(debt.notes || debt.initial_account_title) && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                          {debt.initial_account_title && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-950/70 px-2 py-0.5 text-slate-300">
                              <CreditCard className="w-3 h-3 text-teal-400" />
                              حساب اولیه: {debt.initial_account_title}
                            </span>
                          )}
                          {debt.notes && <span>توضیح: {debt.notes}</span>}
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {debt.status !== 'settled' && (
                        <button
                          type="button"
                          onClick={() => setPayingDebt(debt)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-500 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>پرداخت جزئی / تسویه</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => toggleHistory(debt.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-950/70 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer tabular-nums"
                      >
                        <History className="w-3.5 h-3.5 text-slate-400" />
                        <span>
                          پرداخت‌ها ({toPersianDigits(debt.payments.length)})
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setEditingDebt(debt)}
                        title="ویرایش"
                        className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busyActionId === `debt-${debt.id}`}
                            onClick={() => void handleDeleteDebt(debt)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-[11px] font-medium text-white hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
                          >
                            {busyActionId === `debt-${debt.id}`
                              ? '...'
                              : 'حذف قطعی'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteDebtId(null)}
                            className="px-2 py-1.5 rounded-lg border border-slate-700 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                          >
                            لغو
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDebtId(debt.id)}
                          title="حذف رکورد"
                          className="p-1.5 rounded-lg border border-slate-700 text-rose-400 hover:bg-rose-950/60 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expandable Partial Payment History */}
                  {isExpanded && (
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-300">
                        <span>تاریخچه پرداخت‌های جزئی / تسویه</span>
                        {debt.status !== 'settled' && (
                          <button
                            type="button"
                            onClick={() => setPayingDebt(debt)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-400 hover:text-teal-300 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>افزودن پرداخت</span>
                          </button>
                        )}
                      </div>

                      {debt.payments.length === 0 ? (
                        <p className="text-xs text-slate-400 py-2">
                          هنوز هیچ پرداخت جزئی برای این مورد ثبت نشده است.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-800/80">
                          {debt.payments.map((payment) => {
                            const isConfirmingPay =
                              confirmDeletePaymentId === payment.id;
                            return (
                              <div
                                key={payment.id}
                                className="py-2 first:pt-1 last:pb-1 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums"
                              >
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                  <span className="font-bold text-slate-100">
                                    {formatToman(payment.amount_irt)}
                                  </span>
                                  <span className="text-slate-600">·</span>
                                  <span className="text-slate-300">
                                    {formatJalaliDate(payment.payment_date)}
                                  </span>
                                  {payment.account_title && (
                                    <>
                                      <span className="text-slate-600">·</span>
                                      <span className="text-teal-300/90 inline-flex items-center gap-1">
                                        <CreditCard className="w-3 h-3" />
                                        {payment.account_title}
                                      </span>
                                    </>
                                  )}
                                  {payment.notes && (
                                    <>
                                      <span className="text-slate-600">·</span>
                                      <span className="text-slate-400">
                                        {payment.notes}
                                      </span>
                                    </>
                                  )}
                                </div>

                                {isConfirmingPay ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={
                                        busyActionId === `pay-${payment.id}`
                                      }
                                      onClick={() =>
                                        void handleDeletePayment(
                                          debt.id,
                                          payment.id,
                                          Boolean(payment.account_id)
                                        )
                                      }
                                      className="px-2 py-1 rounded bg-rose-600 text-[11px] font-medium text-white hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
                                    >
                                      {busyActionId === `pay-${payment.id}`
                                        ? '...'
                                        : 'تایید لغو پرداخت'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmDeletePaymentId(null)
                                      }
                                      className="px-2 py-1 rounded border border-slate-700 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                                    >
                                      انصراف
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmDeletePaymentId(payment.id)
                                    }
                                    title="حذف و برگشت این پرداخت"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-800 text-[11px] text-rose-400 hover:bg-rose-950/60 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>لغو پرداخت</span>
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Modal */}
      {createModalOpen && (
        <DebtFormModal
          mode="create"
          activeBankAccounts={activeBankAccounts}
          onClose={() => onCreateModalOpenChange(false)}
          onSaved={handleSaved}
        />
      )}

      {/* Edit Modal */}
      {editingDebt && (
        <DebtFormModal
          mode="edit"
          initialDebt={editingDebt}
          activeBankAccounts={activeBankAccounts}
          onClose={() => setEditingDebt(null)}
          onSaved={handleSaved}
        />
      )}

      {/* Partial Payment / Settlement Modal */}
      {payingDebt && (
        <DebtPaymentModal
          debt={payingDebt}
          activeBankAccounts={activeBankAccounts}
          defaultAccountId={defaultBankAccountId}
          onClose={() => setPayingDebt(null)}
          onSaved={handleSaved}
        />
      )}
    </section>
  );
}
