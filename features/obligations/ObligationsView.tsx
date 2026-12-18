'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  BellRing,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  HandCoins,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useAppShellPage } from '@/components/layout/AppShell';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import JalaliDatePicker from '@/components/ui/JalaliDatePicker';
import {
  useDueNotifications,
  type DueAlertWindowHours,
} from '@/features/notifications/useDueNotifications';
import MonthlyDueCalendar from '@/components/obligations/MonthlyDueCalendar';
import PersonalDebtsPanel from '@/features/obligations/PersonalDebtsPanel';
import { redirectIfUnauthorized } from '@/lib/client-api';
import { downloadCsv } from '@/lib/csv-export';
import {
  formatJalaliDate,
  formatNumberFa,
  formatToman,
  getTehranIsoDate,
  isoDateToJalali,
  toPersianDigits,
} from '@/lib/jalali';
import type {
  BankAccount,
  BankAccountsOverview,
  CheckDirection,
  CheckItem,
  CheckStatus,
  Installment,
  InstallmentScheduleMode,
  PersonalDebtsOverview,
} from '@/types/finance';

function formatCompactTomanLabel(value: number): string | null {
  if (value >= 1_000_000_000) {
    return `${formatNumberFa(Number((value / 1_000_000_000).toFixed(2)), 2)} میلیارد تومان`;
  }
  if (value >= 1_000_000) {
    return `${formatNumberFa(Number((value / 1_000_000).toFixed(1)), 1)} میلیون تومان`;
  }
  return null;
}

export default function ObligationsView({
  initialTab = 'installments',
}: {
  initialTab?: 'installments' | 'checks' | 'debts' | 'calendar' | 'due_soon';
}) {
  const router = useRouter();
  const [installments, setInstallments] = useState<Installment[]>([]);
  const [checks, setChecks] = useState<CheckItem[]>([]);
  const [debtsOverview, setDebtsOverview] =
    useState<PersonalDebtsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<
    'installments' | 'checks' | 'debts' | 'calendar' | 'due_soon'
  >(initialTab);
  const [debtCreateOpen, setDebtCreateOpen] = useState(false);
  const [calendarRefreshKey, setCalendarRefreshKey] = useState(0);

  // Search & filters
  const [instSearch, setInstSearch] = useState('');
  const [instStatusFilter, setInstStatusFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [checkSearch, setCheckSearch] = useState('');
  const [checkDirectionFilter, setCheckDirectionFilter] = useState<'all' | CheckDirection>('all');
  const [checkStatusFilter, setCheckStatusFilter] = useState<'all' | CheckStatus>('all');

  const [instModalOpen, setInstModalOpen] = useState(false);
  const [editingInst, setEditingInst] = useState<Installment | null>(null);
  const [instForm, setInstForm] = useState({
    title: '',
    amount_per_installment: '',
    total_count: '12',
    paid_count: '0',
    next_due_date: getTehranIsoDate(),
    schedule_mode: 'jalali_monthly' as InstallmentScheduleMode,
    jalali_day: String(isoDateToJalali(getTehranIsoDate()).jd),
    interval_days: '30',
    notes: '',
  });

  const [checkModalOpen, setCheckModalOpen] = useState(false);
  const [editingCheck, setEditingCheck] = useState<CheckItem | null>(null);
  const [checkForm, setCheckForm] = useState({
    direction: 'payable' as CheckDirection,
    amount: '',
    due_date: getTehranIsoDate(),
    counterparty: '',
    check_number: '',
    status: 'pending' as CheckStatus,
    notes: '',
  });

  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [paymentModal, setPaymentModal] = useState<
    | { kind: 'installment'; inst: Installment; accountId: string }
    | { kind: 'check'; chk: CheckItem; accountId: string }
    | null
  >(null);
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    supported: notifSupported,
    permission: notifPermission,
    enabled: notifEnabled,
    alertWindowHours,
    items: urgentWindowItems,
    statusMessage: notifStatusMessage,
    enableNotifications,
    disableNotifications,
    setAlertWindowHours,
    sendManualCheckOrTest,
    refreshDueItems,
  } = useDueNotifications();

  const loadData = useCallback(async () => {
    try {
      const [instRes, chkRes, accRes, debtRes] = await Promise.all([
        fetch('/api/installments', { cache: 'no-store' }),
        fetch('/api/checks', { cache: 'no-store' }),
        fetch('/api/accounts', { cache: 'no-store' }),
        fetch('/api/debts', { cache: 'no-store' }),
      ]);
      if (
        redirectIfUnauthorized(instRes, router) ||
        redirectIfUnauthorized(chkRes, router)
      ) {
        return;
      }
      if (!instRes.ok || !chkRes.ok) throw new Error('Failed');
      const instJson = (await instRes.json()) as { installments: Installment[] };
      const chkJson = (await chkRes.json()) as { checks: CheckItem[] };
      setError(null);
      setInstallments(instJson.installments);
      setChecks(chkJson.checks);
      if (accRes.ok) {
        const accJson = (await accRes.json()) as BankAccountsOverview;
        setBankAccounts(accJson.accounts ?? []);
      }
      if (debtRes.ok) {
        const debtJson = (await debtRes.json()) as PersonalDebtsOverview;
        setDebtsOverview(debtJson);
      }
      setCalendarRefreshKey((k) => k + 1);
      void refreshDueItems();
    } catch {
      setError('خطا در بارگذاری اقساط، چک‌ها و قرض‌های شخصی');
    } finally {
      setLoading(false);
    }
  }, [refreshDueItems, router]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/api/installments', { cache: 'no-store' }),
      fetch('/api/checks', { cache: 'no-store' }),
      fetch('/api/accounts', { cache: 'no-store' }),
      fetch('/api/debts', { cache: 'no-store' }),
    ])
      .then(async ([instRes, chkRes, accRes, debtRes]) => {
        if (
          redirectIfUnauthorized(instRes, router) ||
          redirectIfUnauthorized(chkRes, router)
        ) {
          return null;
        }
        if (!instRes.ok || !chkRes.ok) throw new Error('Failed');
        const instJson = (await instRes.json()) as { installments: Installment[] };
        const chkJson = (await chkRes.json()) as { checks: CheckItem[] };
        const accJson = accRes.ok
          ? ((await accRes.json()) as BankAccountsOverview)
          : null;
        const debtJson = debtRes.ok
          ? ((await debtRes.json()) as PersonalDebtsOverview)
          : null;
        return { instJson, chkJson, accJson, debtJson };
      })
      .then((res) => {
        if (!cancelled && res) {
          setError(null);
          setInstallments(res.instJson.installments);
          setChecks(res.chkJson.checks);
          if (res.accJson) {
            setBankAccounts(res.accJson.accounts ?? []);
          }
          if (res.debtJson) {
            setDebtsOverview(res.debtJson);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('خطا در بارگذاری اقساط، چک‌ها و قرض‌های شخصی');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const activeBankAccounts = useMemo(
    () => bankAccounts.filter((a) => a.is_active),
    [bankAccounts]
  );

  const defaultBankAccountId = useMemo(() => {
    const found =
      activeBankAccounts.find((a) => a.is_default) ?? activeBankAccounts[0] ?? null;
    return found ? String(found.id) : '';
  }, [activeBankAccounts]);

  const activeInstallmentsCount = useMemo(
    () => installments.filter((i) => i.status === 'active').length,
    [installments]
  );

  const payablePendingCount = useMemo(
    () =>
      checks.filter(
        (c) => c.direction === 'payable' && c.status === 'pending'
      ).length,
    [checks]
  );

  const receivablePendingCount = useMemo(
    () =>
      checks.filter(
        (c) => c.direction === 'receivable' && c.status === 'pending'
      ).length,
    [checks]
  );

  const totalInstallmentDebt = useMemo(
    () =>
      installments
        .filter((i) => i.status === 'active')
        .reduce((sum, i) => sum + i.remaining_debt_irt, 0),
    [installments]
  );

  const totalPayablePending = useMemo(
    () =>
      checks
        .filter((c) => c.direction === 'payable' && c.status === 'pending')
        .reduce((sum, c) => sum + c.amount, 0),
    [checks]
  );

  const totalReceivablePending = useMemo(
    () =>
      checks
        .filter((c) => c.direction === 'receivable' && c.status === 'pending')
        .reduce((sum, c) => sum + c.amount, 0),
    [checks]
  );

  const dueSoonList = useMemo(() => {
    const items: Array<{
      kind: 'installment' | 'check' | 'debt';
      id: number;
      title: string;
      subtitle: string;
      amount: number;
      due_date: string;
      days_until_due: number;
    }> = [];

    for (const inst of installments) {
      if (inst.status === 'active' && inst.days_until_due <= 10) {
        items.push({
          kind: 'installment',
          id: inst.id,
          title: inst.title,
          subtitle: `قسط ${toPersianDigits(inst.paid_count + 1)} از ${toPersianDigits(
            inst.total_count
          )}`,
          amount: inst.amount_per_installment,
          due_date: inst.next_due_date,
          days_until_due: inst.days_until_due,
        });
      }
    }

    for (const chk of checks) {
      if (chk.status === 'pending' && chk.days_until_due <= 10) {
        items.push({
          kind: 'check',
          id: chk.id,
          title:
            chk.direction === 'payable'
              ? `چک پرداختی به ${chk.counterparty}`
              : `چک دریافتی از ${chk.counterparty}`,
          subtitle: chk.check_number ? `شماره ${chk.check_number}` : 'چک در انتظار',
          amount: chk.amount,
          due_date: chk.due_date,
          days_until_due: chk.days_until_due,
        });
      }
    }

    for (const debt of debtsOverview?.items ?? []) {
      if (
        debt.status !== 'settled' &&
        debt.due_date &&
        debt.days_until_due !== null &&
        debt.days_until_due <= 10
      ) {
        items.push({
          kind: 'debt',
          id: debt.id,
          title:
            debt.direction === 'receivable'
              ? `طلب شخصی از ${debt.counterparty}`
              : `بدهی شخصی به ${debt.counterparty}`,
          subtitle: debt.title,
          amount: debt.remaining_amount_irt,
          due_date: debt.due_date,
          days_until_due: debt.days_until_due,
        });
      }
    }

    return items.sort((a, b) => a.days_until_due - b.days_until_due);
  }, [installments, checks, debtsOverview?.items]);

  const openAddInstallment = () => {
    const todayIso = getTehranIsoDate();
    setEditingInst(null);
    setFormError(null);
    setInstForm({
      title: '',
      amount_per_installment: '',
      total_count: '12',
      paid_count: '0',
      next_due_date: todayIso,
      schedule_mode: 'jalali_monthly',
      jalali_day: String(isoDateToJalali(todayIso).jd),
      interval_days: '30',
      notes: '',
    });
    setInstModalOpen(true);
  };

  const openEditInstallment = (inst: Installment) => {
    setEditingInst(inst);
    setFormError(null);
    setInstForm({
      title: inst.title,
      amount_per_installment: String(inst.amount_per_installment),
      total_count: String(inst.total_count),
      paid_count: String(inst.paid_count),
      next_due_date: inst.next_due_date,
      schedule_mode: inst.schedule_mode ?? 'fixed_days',
      jalali_day: String(
        inst.jalali_day ?? isoDateToJalali(inst.next_due_date).jd
      ),
      interval_days: String(inst.interval_days || 30),
      notes: inst.notes ?? '',
    });
    setInstModalOpen(true);
  };

  const handleSaveInstallment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        title: instForm.title.trim(),
        amount_per_installment: Number(instForm.amount_per_installment),
        total_count: Number(instForm.total_count),
        paid_count: Number(instForm.paid_count),
        next_due_date: instForm.next_due_date,
        schedule_mode: instForm.schedule_mode,
        jalali_day:
          instForm.schedule_mode === 'jalali_monthly'
            ? Number(instForm.jalali_day || isoDateToJalali(instForm.next_due_date).jd)
            : null,
        interval_days:
          instForm.schedule_mode === 'fixed_days'
            ? Math.max(1, Number(instForm.interval_days || '30'))
            : 30,
        notes: instForm.notes,
      };
      const url = editingInst ? `/api/installments/${editingInst.id}` : '/api/installments';
      const method = editingInst ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFormError(json.error || 'خطا در ذخیره قسط');
        return;
      }
      setInstModalOpen(false);
      await loadData();
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInstallmentAction = async (
    id: number,
    action: 'pay_one' | 'undo_one',
    accountId?: number | null
  ) => {
    const res = await fetch(`/api/installments/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        ...(accountId !== undefined ? { account_id: accountId } : {}),
      }),
    });
    if (redirectIfUnauthorized(res, router)) return;
    if (res.ok) {
      await loadData();
    }
  };

  const triggerPayInstallment = (inst: Installment) => {
    if (activeBankAccounts.length > 0) {
      setPaymentModal({
        kind: 'installment',
        inst,
        accountId: defaultBankAccountId,
      });
      return;
    }
    void handleInstallmentAction(inst.id, 'pay_one', null);
  };

  const handleDeleteInstallment = async (id: number) => {
    const res = await fetch(`/api/installments/${id}`, { method: 'DELETE' });
    if (redirectIfUnauthorized(res, router)) return;
    if (res.ok) await loadData();
  };

  const openAddCheck = () => {
    setEditingCheck(null);
    setFormError(null);
    setCheckForm({
      direction: 'payable',
      amount: '',
      due_date: getTehranIsoDate(),
      counterparty: '',
      check_number: '',
      status: 'pending',
      notes: '',
    });
    setCheckModalOpen(true);
  };

  const openEditCheck = (chk: CheckItem) => {
    setEditingCheck(chk);
    setFormError(null);
    setCheckForm({
      direction: chk.direction,
      amount: String(chk.amount),
      due_date: chk.due_date,
      counterparty: chk.counterparty,
      check_number: chk.check_number ?? '',
      status: chk.status,
      notes: chk.notes ?? '',
    });
    setCheckModalOpen(true);
  };

  const handleSaveCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const payload = {
        direction: checkForm.direction,
        amount: Number(checkForm.amount),
        due_date: checkForm.due_date,
        counterparty: checkForm.counterparty.trim(),
        check_number: checkForm.check_number.trim(),
        status: checkForm.status,
        notes: checkForm.notes,
      };
      const url = editingCheck ? `/api/checks/${editingCheck.id}` : '/api/checks';
      const method = editingCheck ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (redirectIfUnauthorized(res, router)) return;
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setFormError(json.error || 'خطا در ذخیره چک');
        return;
      }
      setCheckModalOpen(false);
      await loadData();
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateCheckStatus = async (
    id: number,
    status: CheckStatus,
    accountId?: number | null
  ) => {
    const res = await fetch(`/api/checks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status,
        ...(accountId !== undefined ? { account_id: accountId } : {}),
      }),
    });
    if (redirectIfUnauthorized(res, router)) return;
    if (res.ok) await loadData();
  };

  const triggerCheckStatusChange = (chk: CheckItem, nextStatus: CheckStatus) => {
    if (
      nextStatus === 'cleared' &&
      chk.status !== 'cleared' &&
      activeBankAccounts.length > 0
    ) {
      setPaymentModal({
        kind: 'check',
        chk,
        accountId: defaultBankAccountId,
      });
      return;
    }
    void handleUpdateCheckStatus(chk.id, nextStatus);
  };

  const handleConfirmAccountObligation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModal || paymentSubmitting) return;
    setPaymentSubmitting(true);
    try {
      const parsedAcc = paymentModal.accountId
        ? Number(paymentModal.accountId)
        : null;
      if (paymentModal.kind === 'installment') {
        await handleInstallmentAction(
          paymentModal.inst.id,
          'pay_one',
          parsedAcc
        );
      } else {
        await handleUpdateCheckStatus(paymentModal.chk.id, 'cleared', parsedAcc);
      }
      setPaymentModal(null);
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const handleDeleteCheck = async (id: number) => {
    const res = await fetch(`/api/checks/${id}`, { method: 'DELETE' });
    if (redirectIfUnauthorized(res, router)) return;
    if (res.ok) await loadData();
  };

  const filteredInstallments = useMemo(() => {
    const q = instSearch.trim().toLowerCase();
    return installments.filter((inst) => {
      if (instStatusFilter !== 'all' && inst.status !== instStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        inst.title.toLowerCase().includes(q) ||
        (inst.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [installments, instSearch, instStatusFilter]);

  const filteredChecks = useMemo(() => {
    const q = checkSearch.trim().toLowerCase();
    return checks.filter((c) => {
      if (checkDirectionFilter !== 'all' && c.direction !== checkDirectionFilter) {
        return false;
      }
      if (checkStatusFilter !== 'all' && c.status !== checkStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.counterparty.toLowerCase().includes(q) ||
        (c.check_number ?? '').toLowerCase().includes(q) ||
        (c.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [checks, checkDirectionFilter, checkStatusFilter, checkSearch]);

  const handleExportInstallmentsCsv = () => {
    const rows = filteredInstallments.map((inst) => [
      inst.title,
      inst.amount_per_installment,
      inst.paid_count,
      inst.total_count,
      inst.remaining_count,
      inst.remaining_debt_irt,
      inst.schedule_mode === 'jalali_monthly'
        ? `ماهانه شمسی (روز ${inst.jalali_day ?? isoDateToJalali(inst.next_due_date).jd} هر ماه)`
        : `هر ${inst.interval_days} روز`,
      formatJalaliDate(inst.next_due_date),
      inst.status === 'completed' ? 'تکمیل شده' : 'فعال',
      inst.notes ?? '',
    ]);
    downloadCsv(
      `hesabyar-installments-${getTehranIsoDate()}`,
      [
        'عنوان قسط / وام',
        'مبلغ هر قسط (تومان)',
        'پرداخت‌شده',
        'تعداد کل',
        'اقساط مانده',
        'مانده بدهی (تومان)',
        'الگوی سررسید',
        'سررسید بعدی (شمسی)',
        'وضعیت',
        'توضیحات',
      ],
      rows
    );
  };

  const handleExportChecksCsv = () => {
    const rows = filteredChecks.map((chk) => [
      chk.direction === 'payable' ? 'پرداختی' : 'دریافتی',
      chk.counterparty,
      chk.amount,
      chk.check_number ?? '',
      formatJalaliDate(chk.due_date),
      chk.status === 'cleared'
        ? 'وصول‌شده'
        : chk.status === 'bounced'
        ? 'برگشتی'
        : 'در انتظار',
      chk.notes ?? '',
    ]);
    downloadCsv(
      `hesabyar-checks-${getTehranIsoDate()}`,
      [
        'نوع چک',
        'طرف حساب',
        'مبلغ (تومان)',
        'شماره چک',
        'تاریخ سررسید (شمسی)',
        'وضعیت',
        'توضیحات',
      ],
      rows
    );
  };

  const renderDueText = (days: number, isCompleted: boolean) => {
    if (isCompleted) return <span className="text-emerald-400">تکمیل شده</span>;
    if (days < 0)
      return (
        <span className="text-rose-400 font-medium inline-flex items-center gap-1">
          <AlertTriangle className="w-3.5 h-3.5" />
          {toPersianDigits(Math.abs(days))} روز تاخیر
        </span>
      );
    if (days === 0)
      return <span className="text-amber-400 font-medium">سررسید امروز</span>;
    if (days <= 7)
      return (
        <span className="text-amber-400 font-medium">
          {toPersianDigits(days)} روز مانده
        </span>
      );
    return <span className="text-slate-400">{toPersianDigits(days)} روز مانده</span>;
  };

  useAppShellPage({
    title: 'اقساط، چک‌ها و قرض شخصی',
    subtitle:
      'پیگیری اقساط ماهانه، چک‌ها، طلب و بدهی‌های شخصی و هشدار سررسیدها',
    onRefreshComplete: () => void loadData(),
  });

  return (
    <>
      {error && (
        <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/95 p-4 sm:p-5 shadow-lg shadow-slate-950/40 space-y-2.5 sm:space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm sm:text-xs font-semibold sm:font-medium text-slate-200 sm:text-slate-400">
              مانده بدهی اقساط
            </span>
            <div className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg bg-amber-500/12 border border-amber-500/25 flex items-center justify-center text-amber-400 shrink-0">
              <CalendarClock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-slate-50 tabular-nums break-words">
            {formatToman(totalInstallmentDebt)}
          </div>
          <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-[11px] text-slate-300 sm:text-slate-400 tabular-nums">
            <span>{toPersianDigits(activeInstallmentsCount)} قسط فعال</span>
            {formatCompactTomanLabel(totalInstallmentDebt) && (
              <span>{formatCompactTomanLabel(totalInstallmentDebt)}</span>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/95 p-4 sm:p-5 shadow-lg shadow-slate-950/40 space-y-2.5 sm:space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm sm:text-xs font-semibold sm:font-medium text-slate-200 sm:text-slate-400">
              چک‌های پرداختی در انتظار
            </span>
            <div className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg bg-rose-500/12 border border-rose-500/25 flex items-center justify-center text-rose-400 shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-rose-400 tabular-nums break-words">
            {formatToman(totalPayablePending)}
          </div>
          <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-[11px] text-slate-300 sm:text-slate-400 tabular-nums">
            <span>{toPersianDigits(payablePendingCount)} چک در انتظار</span>
            {formatCompactTomanLabel(totalPayablePending) && (
              <span>{formatCompactTomanLabel(totalPayablePending)}</span>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/95 p-4 sm:p-5 shadow-lg shadow-slate-950/40 space-y-2.5 sm:space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm sm:text-xs font-semibold sm:font-medium text-slate-200 sm:text-slate-400">
              چک‌های دریافتی در انتظار
            </span>
            <div className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-extrabold text-emerald-400 tabular-nums break-words">
            {formatToman(totalReceivablePending)}
          </div>
          <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-[11px] text-slate-300 sm:text-slate-400 tabular-nums">
            <span>{toPersianDigits(receivablePendingCount)} چک در انتظار</span>
            {formatCompactTomanLabel(totalReceivablePending) && (
              <span>{formatCompactTomanLabel(totalReceivablePending)}</span>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/95 p-4 sm:p-5 shadow-lg shadow-slate-950/40 space-y-2.5 sm:space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm sm:text-xs font-semibold sm:font-medium text-slate-200 sm:text-slate-400">
              طلب و بدهی شخصی (غیربانکی)
            </span>
            <div className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg bg-teal-500/12 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
              <HandCoins className="w-4 h-4" />
            </div>
          </div>
          <div
            className={`text-xl font-extrabold tabular-nums break-words ${
              (debtsOverview?.summary.net_personal_balance_irt ?? 0) >= 0
                ? 'text-teal-300'
                : 'text-rose-400'
            }`}
          >
            {formatToman(debtsOverview?.summary.net_personal_balance_irt ?? 0)}
          </div>
          <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-[11px] text-slate-300 sm:text-slate-400 tabular-nums">
            <span className="text-emerald-400">
              طلب:{' '}
              {formatToman(
                debtsOverview?.summary.total_receivable_remaining_irt ?? 0,
                false
              )}
            </span>
            <span className="text-rose-400">
              بدهی:{' '}
              {formatToman(
                debtsOverview?.summary.total_payable_remaining_irt ?? 0,
                false
              )}
            </span>
          </div>
        </div>
      </section>

      {/* Browser Notification Control Bar with Dynamic Window */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                notifEnabled
                  ? 'bg-teal-500/12 border-teal-500/30 text-teal-400'
                  : 'bg-slate-800 border-slate-700 text-slate-300'
              }`}
            >
              {notifEnabled ? (
                <BellRing className="w-4 h-4" />
              ) : (
                <Bell className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-bold text-slate-100 flex flex-wrap items-center gap-2">
                <span>
                  نوتیفیکیشن مرورگر برای سررسیدهای {toPersianDigits(alertWindowHours)} ساعت آینده
                </span>
                {urgentWindowItems.length > 0 && (
                  <span className="text-xs font-semibold text-amber-300 tabular-nums">
                    ({toPersianDigits(urgentWindowItems.length)} مورد در بازه فعلی)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {!notifSupported
                  ? 'مرورگر فعلی از ارسال نوتیفیکیشن پشتیبانی نمی‌کند.'
                  : notifPermission === 'denied'
                  ? 'دسترسی نوتیفیکیشن در مرورگر مسدود شده است؛ لطفاً از تنظیمات سایت کنار نوار آدرس اجازه دهید.'
                  : notifEnabled
                  ? `فعال — اقساط و چک‌هایی که تا ${toPersianDigits(alertWindowHours)} ساعت آینده سررسید شوند یادآوری می‌شوند.`
                  : 'بازه هشدار را انتخاب کنید و برای دریافت یادآور سررسید فعال نمایید.'}
              </p>
            </div>
          </div>

          <div className="w-full sm:w-auto flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 lg:shrink-0">
            <div
              role="group"
              aria-label="بازه هشدار سررسید"
              className="grid grid-cols-3 sm:inline-flex items-center gap-1 sm:gap-0.5 p-1 rounded-lg bg-slate-950 border border-slate-800"
            >
              {([24, 48, 72] as DueAlertWindowHours[]).map((hours) => (
                <button
                  key={hours}
                  type="button"
                  onClick={() => setAlertWindowHours(hours)}
                  className={`min-h-[36px] sm:min-h-0 inline-flex items-center justify-center px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                    alertWindowHours === hours
                      ? 'bg-teal-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {toPersianDigits(hours)} ساعت
                </button>
              ))}
            </div>

            {notifSupported && (
              <>
                {notifEnabled && (
                  <button
                    type="button"
                    onClick={() => void sendManualCheckOrTest()}
                    className="w-full sm:w-auto min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs font-medium text-teal-300 hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>ارسال هشدار / تست</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    notifEnabled
                      ? disableNotifications()
                      : void enableNotifications()
                  }
                  className={`w-full sm:w-auto min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    notifEnabled
                      ? 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                      : 'bg-teal-600 text-white hover:bg-teal-500'
                  }`}
                >
                  {notifEnabled
                    ? 'غیرفعال کردن نوتیفیکیشن'
                    : `فعال‌سازی هشدار ${toPersianDigits(alertWindowHours)} ساعته`}
                </button>
              </>
            )}
          </div>
        </div>

        {notifStatusMessage && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs ${
              notifStatusMessage.type === 'warning'
                ? 'border-amber-800/70 bg-amber-950/40 text-amber-200'
                : notifStatusMessage.type === 'success'
                ? 'border-emerald-800/70 bg-emerald-950/40 text-emerald-200'
                : 'border-slate-700 bg-slate-950/60 text-slate-300'
            }`}
          >
            {notifStatusMessage.text}
          </div>
        )}
      </div>

      {/* Tabs & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800 self-start">
          {(
            [
              ['installments', `اقساط (${toPersianDigits(installments.length)})`],
              ['checks', `چک‌ها (${toPersianDigits(checks.length)})`],
              [
                'debts',
                `طلب و بدهی شخصی (${toPersianDigits(
                  debtsOverview?.items.length ?? 0
                )})`,
              ],
              ['calendar', 'تقویم ماهانه'],
              ['due_soon', `نزدیک به سررسید (${toPersianDigits(dueSoonList.length)})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === key
                  ? 'bg-slate-800 text-slate-50 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openAddInstallment}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-xs sm:text-sm font-medium text-white hover:bg-teal-500 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ثبت قسط</span>
          </button>
          <button
            type="button"
            onClick={openAddCheck}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs sm:text-sm font-medium text-slate-100 hover:bg-slate-700 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ثبت چک</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('debts');
              setDebtCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700/60 bg-teal-500/15 px-3 py-2 text-xs sm:text-sm font-medium text-teal-200 hover:bg-teal-500/25 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ثبت طلب / بدهی شخصی</span>
          </button>
        </div>
      </div>

      {/* Tab 1: Installments */}
      {tab === 'installments' && (
        <section className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
          {!loading && installments.length > 0 && (
            <div className="p-4 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={instSearch}
                    onChange={(e) => setInstSearch(e.target.value)}
                    placeholder="جستجو در عنوان یا توضیحات قسط..."
                    className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 pr-9 pl-3 py-1.5 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500"
                  />
                </div>

                <select
                  aria-label="فیلتر وضعیت قسط"
                  value={instStatusFilter}
                  onChange={(e) =>
                    setInstStatusFilter(
                      e.target.value as 'all' | 'active' | 'completed'
                    )
                  }
                  className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                >
                  <option value="all">همه اقساط</option>
                  <option value="active">اقساط فعال</option>
                  <option value="completed">تکمیل‌شده</option>
                </select>
              </div>

              <button
                type="button"
                onClick={handleExportInstallmentsCsv}
                disabled={filteredInstallments.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap cursor-pointer shrink-0 self-start sm:self-auto"
              >
                <Download className="w-3.5 h-3.5" />
                <span>خروجی اکسل (CSV)</span>
              </button>
            </div>
          )}

          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-12 bg-slate-800 rounded animate-pulse" />
              <div className="h-12 bg-slate-800 rounded animate-pulse" />
            </div>
          ) : installments.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              هنوز هیچ قسطی ثبت نشده است.
            </div>
          ) : filteredInstallments.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <p className="text-sm text-slate-400">
                هیچ قسطی با فیلتر یا عبارت جستجو‌شده یافت نشد.
              </p>
              <button
                type="button"
                onClick={() => {
                  setInstSearch('');
                  setInstStatusFilter('all');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                پاک کردن فیلترها
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-800">
              {filteredInstallments.map((inst) => {
                const anchorDay =
                  inst.jalali_day ?? isoDateToJalali(inst.next_due_date).jd;
                const scheduleText =
                  inst.schedule_mode === 'jalali_monthly'
                    ? `ماهانه شمسی (روز ${toPersianDigits(anchorDay)} هر ماه)`
                    : `هر ${toPersianDigits(inst.interval_days)} روز`;
                return (
                  <div
                    key={inst.id}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-100">{inst.title}</span>
                        <span className="text-xs text-slate-400 tabular-nums">
                          ({toPersianDigits(inst.paid_count)} از{' '}
                          {toPersianDigits(inst.total_count)} قسط پرداخت شده)
                        </span>
                        <span className="text-[11px] text-teal-300/90 tabular-nums">
                          · {scheduleText}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 pt-1.5 sm:pt-0 text-xs text-slate-300 tabular-nums">
                        <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-2 sm:p-0 sm:border-0 sm:bg-transparent sm:rounded-none">
                          <span className="text-[11px] text-slate-400 block sm:hidden">مبلغ هر قسط</span>
                          <span className="font-semibold sm:font-normal text-slate-100 sm:text-slate-300 block sm:inline mt-0.5 sm:mt-0">
                            <span className="hidden sm:inline">مبلغ هر قسط: </span>
                            {formatToman(inst.amount_per_installment)}
                          </span>
                        </div>
                        <span className="hidden sm:inline text-slate-600">·</span>
                        <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-2 sm:p-0 sm:border-0 sm:bg-transparent sm:rounded-none">
                          <span className="text-[11px] text-slate-400 block sm:hidden">مانده بدهی</span>
                          <span className="font-semibold sm:font-normal text-slate-100 sm:text-slate-300 block sm:inline mt-0.5 sm:mt-0">
                            <span className="hidden sm:inline">مانده بدهی: </span>
                            {formatToman(inst.remaining_debt_irt)}
                          </span>
                        </div>
                        <span className="hidden sm:inline text-slate-600">·</span>
                        <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-2 sm:p-0 sm:border-0 sm:bg-transparent sm:rounded-none">
                          <span className="text-[11px] text-slate-400 block sm:hidden">سررسید بعدی</span>
                          <span className="font-medium sm:font-normal text-slate-200 sm:text-slate-300 block sm:inline mt-0.5 sm:mt-0">
                            <span className="hidden sm:inline">سررسید بعدی: </span>
                            {formatJalaliDate(inst.next_due_date)}
                          </span>
                        </div>
                        <span className="hidden sm:inline text-slate-600">·</span>
                        <div className="rounded-lg border border-slate-800/80 bg-slate-950/60 p-2 sm:p-0 sm:border-0 sm:bg-transparent sm:rounded-none">
                          <span className="text-[11px] text-slate-400 block sm:hidden">وضعیت</span>
                          <span className="block sm:inline mt-0.5 sm:mt-0">
                            {renderDueText(inst.days_until_due, inst.status === 'completed')}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {inst.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => triggerPayInstallment(inst)}
                          className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-500 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>پرداخت این قسط</span>
                        </button>
                      )}
                      {inst.paid_count > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleInstallmentAction(inst.id, 'undo_one')}
                          title="بازگردانی آخرین قسط پرداخت‌شده"
                          className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditInstallment(inst)}
                        className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteInstallment(inst.id)}
                        className="p-1.5 rounded-lg border border-slate-700 text-rose-400 hover:bg-rose-950/60 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Checks */}
      {tab === 'checks' && (
        <section className="space-y-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-950 border border-slate-800">
                {(
                  [
                    ['all', 'همه'],
                    ['payable', 'پرداختی'],
                    ['receivable', 'دریافتی'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setCheckDirectionFilter(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                      checkDirectionFilter === key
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
                  value={checkSearch}
                  onChange={(e) => setCheckSearch(e.target.value)}
                  placeholder="جستجوی طرف حساب یا شماره چک..."
                  className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 pr-9 pl-3 py-1.5 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <select
                aria-label="فیلتر وضعیت چک"
                value={checkStatusFilter}
                onChange={(e) =>
                  setCheckStatusFilter(e.target.value as 'all' | CheckStatus)
                }
                className="min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="all">همه وضعیت‌ها</option>
                <option value="pending">در انتظار</option>
                <option value="cleared">وصول‌شده</option>
                <option value="bounced">برگشتی</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportChecksCsv}
              disabled={filteredChecks.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap cursor-pointer shrink-0 self-start lg:self-auto"
            >
              <Download className="w-3.5 h-3.5" />
              <span>خروجی اکسل (CSV)</span>
            </button>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
            {filteredChecks.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                چکی با این فیلتر یا جستجو یافت نشد.
              </div>
            ) : (
              <div className="divide-y divide-slate-800">
                {filteredChecks.map((chk) => {
                  const statusLabel =
                    chk.status === 'cleared'
                      ? 'وصول‌شده'
                      : chk.status === 'bounced'
                      ? 'برگشتی'
                      : 'در انتظار';
                  return (
                    <div
                      key={chk.id}
                      className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-100">
                          <span>
                            {chk.direction === 'payable' ? 'چک پرداختی به' : 'چک دریافتی از'}{' '}
                            {chk.counterparty}
                          </span>
                          <span className="text-xs font-normal text-slate-400">
                            · {statusLabel}
                          </span>
                        </div>
                        <div className="text-xs text-slate-300 tabular-nums flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-100">
                            {formatToman(chk.amount)}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span>سررسید: {formatJalaliDate(chk.due_date)}</span>
                          {chk.check_number && (
                            <>
                              <span className="text-slate-600">·</span>
                              <span>شماره: {toPersianDigits(chk.check_number)}</span>
                            </>
                          )}
                          <span className="text-slate-600">·</span>
                          {chk.status === 'pending' ? (
                            renderDueText(chk.days_until_due, false)
                          ) : (
                            <span
                              className={
                                chk.status === 'cleared'
                                  ? 'text-emerald-400 font-medium'
                                  : 'text-rose-400 font-medium'
                              }
                            >
                              {statusLabel}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label="تغییر وضعیت چک"
                          value={chk.status}
                          onChange={(e) =>
                            triggerCheckStatusChange(chk, e.target.value as CheckStatus)
                          }
                          className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-100"
                        >
                          <option value="pending">در انتظار</option>
                          <option value="cleared">وصول‌شده</option>
                          <option value="bounced">برگشتی</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => openEditCheck(chk)}
                          className="p-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteCheck(chk.id)}
                          className="p-1.5 rounded-lg border border-slate-700 text-rose-400 hover:bg-rose-950/60 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Tab 3: Personal Debts & Receivables */}
      {tab === 'debts' && (
        <PersonalDebtsPanel
          debtsOverview={debtsOverview}
          loading={loading}
          bankAccounts={bankAccounts}
          createModalOpen={debtCreateOpen}
          onCreateModalOpenChange={setDebtCreateOpen}
          onUpdated={(next) => {
            setDebtsOverview(next);
            setCalendarRefreshKey((k) => k + 1);
            void refreshDueItems();
          }}
          onAccountChanged={() => void loadData()}
        />
      )}

      {/* Tab 4: Monthly Calendar */}
      {tab === 'calendar' && (
        <MonthlyDueCalendar
          refreshKey={calendarRefreshKey}
          onNavigateTab={(targetTab) => setTab(targetTab)}
        />
      )}

      {/* Tab 5: Due Soon */}
      {tab === 'due_soon' && (
        <section className="rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
          {dueSoonList.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              موردی با سررسید نزدیک (کمتر از ۱۰ روز) یا معوق وجود ندارد.
            </div>
          ) : (
            <div className="divide-y divide-slate-800">
              {dueSoonList.map((item) => (
                <div
                  key={`${item.kind}-${item.id}`}
                  className="p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-100">{item.title}</div>
                    <div className="text-xs text-slate-300 tabular-nums mt-0.5">
                      {item.subtitle} · سررسید: {formatJalaliDate(item.due_date)} ·{' '}
                      {renderDueText(item.days_until_due, false)}
                    </div>
                  </div>
                  <div className="text-sm font-bold text-slate-100 tabular-nums">
                    {formatToman(item.amount)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Installment Modal */}
      {instModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-slate-100">
                {editingInst ? 'ویرایش قسط' : 'ثبت قسط جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setInstModalOpen(false)}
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

            <form onSubmit={handleSaveInstallment} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  عنوان قسط / وام
                </label>
                <input
                  type="text"
                  value={instForm.title}
                  onChange={(e) => setInstForm({ ...instForm, title: e.target.value })}
                  placeholder="مثال: وام بانک مسکن یا قسط لپ‌تاپ"
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  مبلغ هر قسط (تومان)
                </label>
                <FormattedNumberInput
                  value={instForm.amount_per_installment}
                  onChange={(val) =>
                    setInstForm({ ...instForm, amount_per_installment: val })
                  }
                  allowDecimal={false}
                  showTomanWords={true}
                  placeholder="مثال: 3,500,000"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    تعداد کل اقساط
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={instForm.total_count}
                    onChange={(e) =>
                      setInstForm({ ...instForm, total_count: e.target.value })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 tabular-nums"
                    dir="ltr"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    پرداخت‌شده تا الان
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={instForm.paid_count}
                    onChange={(e) =>
                      setInstForm({ ...instForm, paid_count: e.target.value })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 tabular-nums"
                    dir="ltr"
                    required
                  />
                </div>
              </div>

              <JalaliDatePicker
                label="سررسید قسط بعدی (شمسی)"
                value={instForm.next_due_date}
                onChange={(iso) => {
                  const j = isoDateToJalali(iso);
                  setInstForm((prev) => ({
                    ...prev,
                    next_due_date: iso,
                    jalali_day: !editingInst ? String(j.jd) : prev.jalali_day,
                  }));
                }}
              />

              {/* Installment Schedule Mode Selector */}
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-3">
                <label className="block text-xs font-semibold text-slate-200">
                  الگوی تکرار سررسید اقساط بعدی
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setInstForm((prev) => ({
                        ...prev,
                        schedule_mode: 'jalali_monthly',
                      }))
                    }
                    className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      instForm.schedule_mode === 'jalali_monthly'
                        ? 'border-teal-500 bg-teal-500/15 text-teal-300'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    ماهانه شمسی ثابت
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setInstForm((prev) => ({
                        ...prev,
                        schedule_mode: 'fixed_days',
                      }))
                    }
                    className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      instForm.schedule_mode === 'fixed_days'
                        ? 'border-teal-500 bg-teal-500/15 text-teal-300'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    بازه ثابت روزانه
                  </button>
                </div>

                {instForm.schedule_mode === 'jalali_monthly' ? (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      روز سررسید ثابت در هر ماه شمسی (در ماه‌های ۲۹ یا ۳۰ روزه به آخرین روز ماه تنظیم می‌شود)
                    </label>
                    <select
                      value={instForm.jalali_day}
                      onChange={(e) =>
                        setInstForm({ ...instForm, jalali_day: e.target.value })
                      }
                      className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 tabular-nums"
                    >
                      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={String(d)}>
                          روز {toPersianDigits(d)} هر ماه شمسی
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">
                      فاصله بین اقساط (تعداد روز)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="366"
                      value={instForm.interval_days}
                      onChange={(e) =>
                        setInstForm({ ...instForm, interval_days: e.target.value })
                      }
                      className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 tabular-nums"
                      dir="ltr"
                      required
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInstModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60"
                >
                  {submitting ? 'در حال ذخیره...' : 'ذخیره قسط'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Check Modal */}
      {checkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <h3 className="text-base font-bold text-slate-100">
                {editingCheck ? 'ویرایش چک' : 'ثبت چک جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setCheckModalOpen(false)}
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

            <form onSubmit={handleSaveCheck} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    نوع چک
                  </label>
                  <select
                    value={checkForm.direction}
                    onChange={(e) =>
                      setCheckForm({
                        ...checkForm,
                        direction: e.target.value as CheckDirection,
                      })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="payable">پرداختی (بدهی)</option>
                    <option value="receivable">دریافتی (طلب)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    وضعیت چک
                  </label>
                  <select
                    value={checkForm.status}
                    onChange={(e) =>
                      setCheckForm({
                        ...checkForm,
                        status: e.target.value as CheckStatus,
                      })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="pending">در انتظار</option>
                    <option value="cleared">وصول‌شده</option>
                    <option value="bounced">برگشتی</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  طرف حساب
                </label>
                <input
                  type="text"
                  value={checkForm.counterparty}
                  onChange={(e) =>
                    setCheckForm({ ...checkForm, counterparty: e.target.value })
                  }
                  placeholder="نام شخص یا شرکت"
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    مبلغ چک (تومان)
                  </label>
                  <FormattedNumberInput
                    value={checkForm.amount}
                    onChange={(val) =>
                      setCheckForm({ ...checkForm, amount: val })
                    }
                    allowDecimal={false}
                    showTomanWords={true}
                    placeholder="مثال: 20,000,000"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    شماره چک (اختیاری)
                  </label>
                  <input
                    type="text"
                    value={checkForm.check_number}
                    onChange={(e) =>
                      setCheckForm({ ...checkForm, check_number: e.target.value })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 tabular-nums"
                    dir="ltr"
                  />
                </div>
              </div>

              <JalaliDatePicker
                label="تاریخ سررسید (شمسی)"
                value={checkForm.due_date}
                onChange={(iso) => setCheckForm({ ...checkForm, due_date: iso })}
              />

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCheckModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60"
                >
                  {submitting ? 'در حال ذخیره...' : 'ذخیره چک'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bank Account Selection Modal for Paying Installment / Clearing Check */}
      {paymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-teal-400 shrink-0" />
                <h3 className="text-base font-bold text-slate-100">
                  {paymentModal.kind === 'installment'
                    ? 'ثبت پرداخت قسط و کسر از حساب'
                    : paymentModal.chk.direction === 'receivable'
                    ? 'ثبت وصول چک و واریز به حساب'
                    : 'ثبت پاس چک و برداشت از حساب'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPaymentModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmAccountObligation} className="space-y-4">
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-1 text-xs tabular-nums">
                <div className="font-bold text-slate-100">
                  {paymentModal.kind === 'installment'
                    ? paymentModal.inst.title
                    : `${
                        paymentModal.chk.direction === 'receivable'
                          ? 'چک دریافتی از'
                          : 'چک پرداختی به'
                      } ${paymentModal.chk.counterparty}`}
                </div>
                <div className="text-slate-400">
                  مبلغ:{' '}
                  <strong
                    className={
                      paymentModal.kind === 'check' &&
                      paymentModal.chk.direction === 'receivable'
                        ? 'text-emerald-400'
                        : 'text-rose-300'
                    }
                  >
                    {formatToman(
                      paymentModal.kind === 'installment'
                        ? paymentModal.inst.amount_per_installment
                        : paymentModal.chk.amount
                    )}
                  </strong>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    {paymentModal.kind === 'check' &&
                    paymentModal.chk.direction === 'receivable'
                      ? 'واریز به حساب بانکی'
                      : 'برداشت از حساب بانکی'}
                  </label>
                  <Link
                    href="/accounts"
                    className="text-[11px] text-teal-400 hover:text-teal-300"
                  >
                    حساب‌های بانکی
                  </Link>
                </div>
                <select
                  value={paymentModal.accountId}
                  onChange={(e) =>
                    setPaymentModal({
                      ...paymentModal,
                      accountId: e.target.value,
                    })
                  }
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                >
                  <option value="">ثبت بدون تغییر موجودی حساب بانکی</option>
                  {activeBankAccounts.map((acc) => (
                    <option key={acc.id} value={String(acc.id)}>
                      {acc.title} — موجودی: {formatToman(acc.balance_irt, false)} تومان
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPaymentModal(null)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={paymentSubmitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                >
                  {paymentSubmitting ? 'در حال ثبت...' : 'تایید و ثبت'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
