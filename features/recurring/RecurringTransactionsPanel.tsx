'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  CreditCard,
  Edit3,
  PauseCircle,
  PlayCircle,
  Plus,
  Repeat,
  SkipForward,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import JalaliDatePicker from '@/components/ui/JalaliDatePicker';
import { redirectIfUnauthorized } from '@/lib/client-api';
import {
  formatJalaliDate,
  formatToman,
  getTehranIsoDate,
  isoDateToJalali,
  toPersianDigits,
} from '@/lib/jalali';
import {
  computeFirstNextDueDate,
  EXPENSE_CATEGORY_ITEMS,
  getRecurringCategoryMeta,
  INCOME_CATEGORY_ITEMS,
  RECURRING_MODE_LABELS,
  RECURRING_QUICK_TEMPLATES,
  type RecurringQuickTemplate,
} from '@/lib/recurring-utils';
import type {
  BankAccount,
  BankAccountsOverview,
  RecurringAutoRecordedItem,
  RecurringKind,
  RecurringMode,
  RecurringTransaction,
  RecurringTransactionsOverview,
} from '@/types/finance';

interface RecurringTransactionsPanelProps {
  scope: RecurringKind;
  onDataChanged?: () => void | Promise<void>;
  externalRefreshKey?: number;
  openCreateSignal?: number;
}

export default function RecurringTransactionsPanel({
  scope,
  onDataChanged,
  externalRefreshKey = 0,
  openCreateSignal = 0,
}: RecurringTransactionsPanelProps) {
  const router = useRouter();

  const [overview, setOverview] = useState<RecurringTransactionsOverview | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [autoRecordedBanner, setAutoRecordedBanner] = useState<
    RecurringAutoRecordedItem[]
  >([]);

  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [editingReminderId, setEditingReminderId] = useState<number | null>(
    null
  );
  const [reminderAmountStr, setReminderAmountStr] = useState('');

  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);

  // Create / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RecurringTransaction | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formState, setFormState] = useState(() => {
    const today = getTehranIsoDate();
    return {
      title: '',
      category: scope === 'expense' ? 'housing' : 'rent_income',
      amount_irt: '',
      mode: 'reminder' as RecurringMode,
      jalali_day: isoDateToJalali(today).jd,
      start_date: today,
      account_id: '',
      is_active: true,
      notes: '',
    };
  });

  const onDataChangedRef = useRef(onDataChanged);
  useEffect(() => {
    onDataChangedRef.current = onDataChanged;
  }, [onDataChanged]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch(`/api/recurring?kind=${encodeURIComponent(scope)}`, {
        cache: 'no-store',
      }),
      fetch('/api/accounts', { cache: 'no-store' }),
    ])
      .then(async ([recRes, accRes]) => {
        if (redirectIfUnauthorized(recRes, router)) return null;
        if (!recRes.ok) throw new Error('Failed');
        const recJson = (await recRes.json()) as RecurringTransactionsOverview;
        const accJson = accRes.ok
          ? ((await accRes.json()) as BankAccountsOverview)
          : null;
        return { recJson, accJson };
      })
      .then(async (res) => {
        if (cancelled || !res) return;
        setOverview(res.recJson);
        if (res.accJson) {
          setBankAccounts(res.accJson.accounts ?? []);
        }
        setError(null);

        if (
          res.recJson.auto_recorded_now &&
          res.recJson.auto_recorded_now.length > 0
        ) {
          setAutoRecordedBanner(res.recJson.auto_recorded_now);
          await onDataChangedRef.current?.();
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('خطا در دریافت لیست موارد تکرارشونده ماهانه');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [router, scope, externalRefreshKey]);

  const defaultBankAccountId = useMemo(() => {
    const active = bankAccounts.filter((a) => a.is_active);
    const chosen = active.find((a) => a.is_default) ?? active[0] ?? null;
    return chosen ? String(chosen.id) : '';
  }, [bankAccounts]);

  const openCreateModal = useCallback(
    (template?: RecurringQuickTemplate) => {
      const today = getTehranIsoDate();
      setEditingRule(null);
      setFormError(null);
      setFormState({
        title: template?.title ?? '',
        category:
          template?.category ??
          (scope === 'expense' ? 'housing' : 'rent_income'),
        amount_irt: '',
        mode: template?.mode ?? 'reminder',
        jalali_day: template?.jalali_day ?? isoDateToJalali(today).jd,
        start_date: today,
        account_id: defaultBankAccountId,
        is_active: true,
        notes: template?.notes ?? '',
      });
      setModalOpen(true);
    },
    [defaultBankAccountId, scope]
  );

  const prevSignalRef = useRef(openCreateSignal);
  useEffect(() => {
    if (openCreateSignal > prevSignalRef.current) {
      prevSignalRef.current = openCreateSignal;
      openCreateModal();
    }
  }, [openCreateModal, openCreateSignal]);

  const openEditModal = (rule: RecurringTransaction) => {
    setEditingRule(rule);
    setFormError(null);
    setFormState({
      title: rule.title,
      category: rule.category,
      amount_irt: String(rule.amount_irt),
      mode: rule.mode,
      jalali_day: rule.jalali_day,
      start_date: rule.next_due_date,
      account_id: rule.account_id ? String(rule.account_id) : '',
      is_active: rule.is_active,
      notes: rule.notes ?? '',
    });
    setModalOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanTitle = formState.title.trim();
    const parsedAmount = Number(formState.amount_irt);
    if (!cleanTitle) {
      setFormError('لطفاً عنوان را وارد کنید.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('مبلغ باید بزرگ‌تر از صفر باشد.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setNotice(null);

    try {
      const isEdit = Boolean(editingRule);
      const url = editingRule
        ? `/api/recurring/${editingRule.id}`
        : '/api/recurring';
      const method = editingRule ? 'PATCH' : 'POST';

      const payload = isEdit
        ? {
            title: cleanTitle,
            category: formState.category,
            amount_irt: Math.round(parsedAmount),
            mode: formState.mode,
            jalali_day: formState.jalali_day,
            next_due_date: formState.start_date,
            account_id: formState.account_id ? Number(formState.account_id) : null,
            is_active: formState.is_active,
            notes: formState.notes.trim() || null,
            scope,
          }
        : {
            kind: scope,
            title: cleanTitle,
            category: formState.category,
            amount_irt: Math.round(parsedAmount),
            mode: formState.mode,
            jalali_day: formState.jalali_day,
            start_date: formState.start_date,
            account_id: formState.account_id ? Number(formState.account_id) : null,
            is_active: formState.is_active,
            notes: formState.notes.trim() || null,
            scope,
          };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (redirectIfUnauthorized(res, router)) return;

      const json = (await res.json()) as {
        overview?: RecurringTransactionsOverview;
        error?: string;
      };
      if (!res.ok || !json.overview) {
        setFormError(json.error || 'خطا در ذخیره‌سازی مورد تکرارشونده');
        return;
      }

      setOverview(json.overview);
      setModalOpen(false);

      if (
        json.overview.auto_recorded_now &&
        json.overview.auto_recorded_now.length > 0
      ) {
        setAutoRecordedBanner(json.overview.auto_recorded_now);
        await onDataChangedRef.current?.();
      } else {
        setNotice(
          isEdit
            ? `تغییرات «${cleanTitle}» ذخیره شد.`
            : `«${cleanTitle}» به فهرست تکرارشونده ماهانه اضافه شد.`
        );
      }
    } catch {
      setFormError('خطا در ارتباط با سرور');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (rule: RecurringTransaction) => {
    if (busyId !== null) return;
    setBusyId(rule.id);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch(`/api/recurring/${rule.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          is_active: !rule.is_active,
          scope,
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;

      const json = (await res.json()) as {
        overview?: RecurringTransactionsOverview;
        error?: string;
      };
      if (!res.ok || !json.overview) {
        setError(json.error || 'خطا در تغییر وضعیت');
        return;
      }

      setOverview(json.overview);
      if (json.overview.auto_recorded_now.length > 0) {
        setAutoRecordedBanner(json.overview.auto_recorded_now);
        await onDataChangedRef.current?.();
      }
    } catch {
      setError('خطا در ارتباط با سرور');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteRule = async (id: number) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    if (busyId !== null) return;
    setBusyId(id);
    setError(null);

    try {
      const res = await fetch(
        `/api/recurring/${id}?kind=${encodeURIComponent(scope)}`,
        { method: 'DELETE' }
      );
      if (redirectIfUnauthorized(res, router)) return;

      const json = (await res.json()) as {
        overview?: RecurringTransactionsOverview;
        error?: string;
      };
      if (!res.ok || !json.overview) {
        setError(json.error || 'خطا در حذف مورد تکرارشونده');
        return;
      }
      setConfirmDeleteId(null);
      setOverview(json.overview);
    } catch {
      setError('خطا در ارتباط با سرور هنگام حذف');
    } finally {
      setBusyId(null);
    }
  };

  const handleTriggerOccurrence = async (
    rule: RecurringTransaction,
    action: 'record' | 'skip',
    customAmount?: number
  ) => {
    if (busyId !== null) return;
    setBusyId(rule.id);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch(`/api/recurring/${rule.id}/trigger`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          amount_irt:
            action === 'record' &&
            customAmount !== undefined &&
            Number.isFinite(customAmount) &&
            customAmount > 0
              ? Math.round(customAmount)
              : undefined,
          scope,
        }),
      });
      if (redirectIfUnauthorized(res, router)) return;

      const json = (await res.json()) as {
        overview?: RecurringTransactionsOverview;
        result?: {
          recorded_amount_irt?: number;
          cycle_month_label?: string;
          next_due_date?: string;
        };
        error?: string;
      };

      if (!res.ok || !json.overview) {
        setError(json.error || 'خطا در انجام عملیات');
        return;
      }

      setOverview(json.overview);
      setEditingReminderId(null);
      setReminderAmountStr('');

      if (action === 'record') {
        setNotice(
          `«${rule.title}» (${formatToman(
            json.result?.recorded_amount_irt ?? rule.amount_irt
          )}) برای ${json.result?.cycle_month_label ?? 'این ماه'} ثبت شد.`
        );
        await onDataChangedRef.current?.();
      } else {
        setNotice(
          `نوبت ${json.result?.cycle_month_label ?? 'این ماه'} «${
            rule.title
          }» رد شد و سررسید به ماه بعد منتقل گردید.`
        );
      }
    } catch {
      setError('خطا در ارتباط با سرور');
    } finally {
      setBusyId(null);
    }
  };

  const items = overview?.items ?? [];
  const dueReminders = overview?.due_reminders ?? [];
  const categoryOptions =
    scope === 'expense' ? EXPENSE_CATEGORY_ITEMS : INCOME_CATEGORY_ITEMS;
  const templates = useMemo(
    () => RECURRING_QUICK_TEMPLATES.filter((t) => t.kind === scope),
    [scope]
  );

  const previewFirstDue = useMemo(
    () =>
      editingRule
        ? formState.start_date
        : computeFirstNextDueDate(formState.start_date, formState.jalali_day),
    [editingRule, formState.jalali_day, formState.start_date]
  );

  const isExpenseScope = scope === 'expense';
  const activeCount = isExpenseScope
    ? overview?.summary.active_expense_count ?? 0
    : overview?.summary.active_income_count ?? 0;
  const activeMonthlyTotal = isExpenseScope
    ? overview?.summary.active_expense_monthly_irt ?? 0
    : overview?.summary.active_income_monthly_irt ?? 0;

  return (
    <section
      aria-label={
        isExpenseScope
          ? 'هزینه‌های ثابت و تکرارشونده ماهانه'
          : 'درآمدهای ثابت و تکرارشونده ماهانه'
      }
      className="space-y-3"
    >
      {/* Auto-Recorded Notification Strip */}
      {autoRecordedBanner.length > 0 && (
        <div className="rounded-xl border border-emerald-800/70 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-100 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <div className="font-bold text-emerald-200">
                {toPersianDigits(autoRecordedBanner.length)} مورد تکرارشونده
                به‌صورت خودکار در لیست ثبت شد
              </div>
              <div className="text-emerald-300/90 leading-relaxed tabular-nums">
                {autoRecordedBanner
                  .map(
                    (it) =>
                      `${it.title} (${formatToman(it.amount_irt)} · ${
                        it.cycle_month_label
                      })`
                  )
                  .join(' · ')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAutoRecordedBanner([])}
            className="p-1 rounded-lg text-emerald-300/80 hover:text-white cursor-pointer shrink-0"
            aria-label="بستن اعلان"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Due / Upcoming Monthly Reminders Action Strip */}
      {dueReminders.length > 0 && (
        <div className="rounded-xl border border-amber-700/60 bg-amber-950/20 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-200">
              <BellRing className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                یادآور سررسید ماهانه ({toPersianDigits(dueReminders.length)}{' '}
                مورد در انتظار تایید)
              </span>
            </div>
            <span className="text-[11px] text-amber-300/80">
              در صورت تغییر مبلغ (مثل قبض یا اینترنت)، پیش از ثبت ویرایش کنید
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {dueReminders.map((rem) => {
              const cat = getRecurringCategoryMeta(rem.kind, rem.category);
              const isOverdue = rem.days_until_due < 0;
              const isToday = rem.days_until_due === 0;
              const isEditingAmount = editingReminderId === rem.id;
              const isBusy = busyId === rem.id;
              const timingLabel = isOverdue
                ? `${toPersianDigits(Math.abs(rem.days_until_due))} روز تاخیر`
                : isToday
                ? 'سررسید امروز'
                : `${toPersianDigits(rem.days_until_due)} روز مانده`;

              return (
                <div
                  key={`rem-${rem.id}`}
                  className="rounded-xl border border-slate-800 bg-slate-900/95 p-3.5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        <span className="text-sm font-bold text-slate-100 truncate">
                          {rem.title}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                        {rem.next_due_month_label} · سررسید{' '}
                        {formatJalaliDate(rem.next_due_date)}
                      </div>
                      {rem.account_title && (
                        <div className="text-[11px] text-teal-300/90 mt-0.5 inline-flex items-center gap-1">
                          <CreditCard className="w-3 h-3 shrink-0" />
                          <span>
                            {isExpenseScope ? 'برداشت از:' : 'واریز به:'}{' '}
                            {rem.account_title}
                          </span>
                        </div>
                      )}
                    </div>
                    <span
                      className={`text-[11px] font-bold whitespace-nowrap tabular-nums inline-flex items-center gap-1 ${
                        isOverdue ? 'text-rose-400' : 'text-amber-300'
                      }`}
                    >
                      {isOverdue && <AlertTriangle className="w-3 h-3" />}
                      <span>{timingLabel}</span>
                    </span>
                  </div>

                  {isEditingAmount ? (
                    <div className="space-y-2 pt-1 border-t border-slate-800">
                      <FormattedNumberInput
                        value={reminderAmountStr}
                        onChange={setReminderAmountStr}
                        allowDecimal={false}
                        showTomanWords={true}
                        placeholder="مبلغ جدید به تومان"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleTriggerOccurrence(
                              rem,
                              'record',
                              Number(reminderAmountStr)
                            )
                          }
                          className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>ثبت با مبلغ جدید</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingReminderId(null);
                            setReminderAmountStr('');
                          }}
                          className="min-h-[38px] px-3 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                        >
                          لغو
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-800/80">
                      <span
                        className={`text-sm font-extrabold tabular-nums ${
                          isExpenseScope ? 'text-rose-300' : 'text-emerald-300'
                        }`}
                      >
                        {formatToman(rem.amount_irt)}
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleTriggerOccurrence(rem, 'record')
                          }
                          className="flex-1 sm:flex-none min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-500 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>ثبت این ماه</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setEditingReminderId(rem.id);
                            setReminderAmountStr(String(rem.amount_irt));
                          }}
                          title="ویرایش مبلغ پیش از ثبت"
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer"
                        >
                          تغییر مبلغ
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleTriggerOccurrence(rem, 'skip')
                          }
                          title="رد کردن این ماه"
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-xs text-slate-400 hover:text-slate-200 cursor-pointer inline-flex items-center gap-1"
                        >
                          <SkipForward className="w-3.5 h-3.5" />
                          <span>رد</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Recurring Management Card */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/90 overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-500/10 border border-teal-500/25 flex items-center justify-center text-teal-400 shrink-0">
              <Repeat className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-100">
                {isExpenseScope
                  ? 'هزینه‌های ثابت و تکرارشونده ماهانه'
                  : 'درآمدهای ثابت و تکرارشونده ماهانه'}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums leading-relaxed">
                {activeCount > 0 ? (
                  <>
                    {toPersianDigits(activeCount)} مورد فعال · جمع ماهانه:{' '}
                    <span
                      className={`font-semibold ${
                        isExpenseScope ? 'text-rose-300' : 'text-emerald-300'
                      }`}
                    >
                      {formatToman(activeMonthlyTotal)}
                    </span>{' '}
                    · {toPersianDigits(overview?.summary.auto_record_count ?? 0)}{' '}
                    ثبت خودکار ·{' '}
                    {toPersianDigits(overview?.summary.reminder_count ?? 0)}{' '}
                    یادآوری
                  </>
                ) : isExpenseScope ? (
                  'ثبت خودکار یا یادآوری ماهانه برای اجاره، اینترنت، شارژ ساختمان و اشتراک‌ها'
                ) : (
                  'ثبت خودکار یا یادآوری ماهانه برای اجاره دریافتی، سود سپرده و درآمدهای ثابت'
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openCreateModal()}
            className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-teal-500 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>
              {isExpenseScope
                ? 'افزودن هزینه تکرارشونده'
                : 'افزودن درآمد تکرارشونده'}
            </span>
          </button>
        </div>

        {/* Status / Error feedback */}
        {error && (
          <div className="mx-4 sm:mx-5 mt-3 rounded-xl border border-rose-800/70 bg-rose-950/50 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}
        {notice && (
          <div className="mx-4 sm:mx-5 mt-3 rounded-xl border border-emerald-800/70 bg-emerald-950/40 p-3 text-xs text-emerald-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{notice}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-slate-400 hover:text-slate-200 cursor-pointer"
              aria-label="بستن پیام"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Quick Preset Actions */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-800/60 bg-slate-950/35 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-slate-400 ml-1">
            افزودن سریع:
          </span>
          {templates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => openCreateModal(tpl)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 hover:border-teal-500/50 hover:text-teal-300 transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3 text-teal-400" />
              <span>{tpl.title}</span>
            </button>
          ))}
        </div>

        {/* Body */}
        {loading ? (
          <div className="p-4 sm:p-5 space-y-2.5">
            <div className="h-12 bg-slate-800 rounded-lg animate-pulse" />
            <div className="h-12 bg-slate-800 rounded-lg animate-pulse" />
          </div>
        ) : items.length === 0 ? (
          <div className="p-6 text-center space-y-2 text-xs sm:text-sm text-slate-400">
            <p className="text-slate-300 font-medium">
              {isExpenseScope
                ? 'هنوز هیچ هزینه تکرارشونده ماهانه‌ای تعریف نشده است.'
                : 'هنوز هیچ درآمد تکرارشونده ماهانه‌ای تعریف نشده است.'}
            </p>
            <p className="text-xs text-slate-500">
              می‌توانید از دکمه‌های افزودن سریع بالا استفاده کنید تا هر ماه سر
              تاریخ مشخص ثبت خودکار یا یادآوری دریافت کنید.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right text-sm border-collapse">
                <thead className="bg-slate-950/80 border-b border-slate-800 text-xs font-semibold text-slate-300">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">عنوان و دسته</th>
                    <th className="py-3 px-4 whitespace-nowrap">روش اجرا</th>
                    <th className="py-3 px-4 whitespace-nowrap">برنامه و سررسید بعدی</th>
                    <th className="py-3 px-4 whitespace-nowrap">مبلغ ماهانه</th>
                    <th className="py-3 px-4 whitespace-nowrap text-left">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {items.map((rule) => {
                    const cat = getRecurringCategoryMeta(rule.kind, rule.category);
                    const isConfirming = confirmDeleteId === rule.id;
                    const isBusy = busyId === rule.id;

                    return (
                      <tr
                        key={rule.id}
                        className={`bg-slate-900/40 even:bg-slate-950/35 transition-colors ${
                          !rule.is_active ? 'opacity-60' : 'hover:bg-teal-950/15'
                        }`}
                      >
                        <td className="py-3 px-4 align-middle">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: cat.color }}
                            />
                            <span className="font-semibold text-slate-100">
                              {rule.title}
                            </span>
                            {!rule.is_active && (
                              <span className="text-[11px] text-slate-400">
                                · متوقف‌شده
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5 truncate max-w-xs">
                            {cat.label}
                            {rule.account_title ? ` · حساب: ${rule.account_title}` : ''}
                            {rule.notes ? ` · ${rule.notes}` : ''}
                          </div>
                        </td>

                        <td className="py-3 px-4 align-middle whitespace-nowrap text-xs">
                          {rule.mode === 'auto_record' ? (
                            <span className="inline-flex items-center gap-1.5 text-teal-300 font-medium">
                              <Zap className="w-3.5 h-3.5" />
                              <span>ثبت خودکار</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                              <BellRing className="w-3.5 h-3.5" />
                              <span>یادآوری ماهانه</span>
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 align-middle whitespace-nowrap text-xs tabular-nums">
                          <div className="text-slate-200 flex items-center gap-1.5">
                            <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                            <span>
                              روز {toPersianDigits(rule.jalali_day)} هر ماه · بعدی:{' '}
                              {formatJalaliDate(rule.next_due_date)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {rule.occurrence_count > 0
                              ? `${toPersianDigits(rule.occurrence_count)} نوبت ثبت‌شده`
                              : 'هنوز ثبتی انجام نشده'}
                          </div>
                        </td>

                        <td
                          className={`py-3 px-4 align-middle whitespace-nowrap font-bold tabular-nums ${
                            isExpenseScope ? 'text-rose-300' : 'text-emerald-300'
                          }`}
                        >
                          {formatToman(rule.amount_irt)}
                        </td>

                        <td className="py-3 px-4 align-middle whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            {rule.is_active && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleTriggerOccurrence(rule, 'record')
                                }
                                title="ثبت دستی نوبت جاری همین الان"
                                className="px-2.5 py-1.5 rounded-lg border border-teal-700/60 bg-teal-500/10 text-xs font-medium text-teal-300 hover:bg-teal-500/20 disabled:opacity-50 cursor-pointer"
                              >
                                ثبت این ماه
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleActive(rule)}
                              title={
                                rule.is_active ? 'توقف موقت تکرار' : 'فعال‌سازی مجدد'
                              }
                              className="p-2 rounded-lg border border-slate-700/80 bg-slate-800/60 text-slate-300 hover:bg-slate-700 hover:text-slate-100 cursor-pointer"
                            >
                              {rule.is_active ? (
                                <PauseCircle className="w-3.5 h-3.5" />
                              ) : (
                                <PlayCircle className="w-3.5 h-3.5 text-emerald-400" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditModal(rule)}
                              title="ویرایش"
                              className="p-2 rounded-lg border border-slate-700/80 bg-slate-800/60 text-slate-300 hover:bg-slate-700 hover:text-slate-100 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {isConfirming ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeleteRule(rule.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                                >
                                  تایید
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
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(rule.id)}
                                title="حذف"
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
              {items.map((rule) => {
                const cat = getRecurringCategoryMeta(rule.kind, rule.category);
                const isConfirming = confirmDeleteId === rule.id;
                const isBusy = busyId === rule.id;

                return (
                  <div
                    key={rule.id}
                    className={`p-4 space-y-3 text-xs ${
                      !rule.is_active ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          <span className="text-sm font-bold text-slate-100 truncate">
                            {rule.title}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap items-center gap-1.5">
                          <span>{cat.label}</span>
                          <span>·</span>
                          <span
                            className={
                              rule.mode === 'auto_record'
                                ? 'text-teal-300'
                                : 'text-amber-300'
                            }
                          >
                            {RECURRING_MODE_LABELS[rule.mode]}
                          </span>
                          {rule.account_title && (
                            <>
                              <span>·</span>
                              <span className="text-teal-300/90">
                                {rule.account_title}
                              </span>
                            </>
                          )}
                          {!rule.is_active && (
                            <>
                              <span>·</span>
                              <span className="text-slate-400">متوقف‌شده</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div
                        className={`text-sm font-extrabold tabular-nums shrink-0 ${
                          isExpenseScope ? 'text-rose-300' : 'text-emerald-300'
                        }`}
                      >
                        {formatToman(rule.amount_irt)}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-800/80 bg-slate-950/50 p-2.5 tabular-nums">
                      <div>
                        <span className="text-[11px] text-slate-400 block">
                          روز تکرار ماهانه
                        </span>
                        <span className="font-semibold text-slate-200">
                          روز {toPersianDigits(rule.jalali_day)} هر ماه
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-400 block">
                          سررسید بعدی
                        </span>
                        <span className="font-semibold text-slate-200">
                          {formatJalaliDate(rule.next_due_date)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {rule.is_active && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleTriggerOccurrence(rule, 'record')
                          }
                          className="flex-1 min-h-[38px] rounded-lg border border-teal-700/60 bg-teal-500/15 px-3 text-teal-300 font-semibold cursor-pointer"
                        >
                          ثبت این ماه
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleActive(rule)}
                        className="min-h-[38px] px-3 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 font-medium cursor-pointer"
                      >
                        {rule.is_active ? 'توقف' : 'فعال‌سازی'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => openEditModal(rule)}
                        className="min-h-[38px] px-3 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 font-medium cursor-pointer"
                      >
                        ویرایش
                      </button>
                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteRule(rule.id)}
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
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(rule.id)}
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
      </div>

      {/* Create / Edit Recurring Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-100">
                  {editingRule
                    ? `ویرایش ${isExpenseScope ? 'هزینه' : 'درآمد'} تکرارشونده`
                    : `افزودن ${isExpenseScope ? 'هزینه' : 'درآمد'} تکرارشونده ماهانه`}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  تنظیم ثبت خودکار یا یادآوری ماهانه طبق تقویم شمسی
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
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

            {!editingRule && (
              <div className="mb-4 flex flex-wrap items-center gap-1.5">
                {templates.map((tpl) => (
                  <button
                    key={`modal-tpl-${tpl.id}`}
                    type="button"
                    onClick={() =>
                      setFormState((prev) => ({
                        ...prev,
                        title: tpl.title,
                        category: tpl.category,
                        mode: tpl.mode,
                        jalali_day: tpl.jalali_day,
                        notes: tpl.notes,
                      }))
                    }
                    className="rounded-lg border border-slate-700 bg-slate-950/80 px-2.5 py-1 text-[11px] text-slate-300 hover:border-teal-500/50 hover:text-teal-300 cursor-pointer"
                  >
                    {tpl.title}
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleSaveRule} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  عنوان {isExpenseScope ? 'هزینه ثابت' : 'درآمد ثابت'}
                </label>
                <input
                  type="text"
                  value={formState.title}
                  onChange={(e) =>
                    setFormState({ ...formState, title: e.target.value })
                  }
                  placeholder={
                    isExpenseScope
                      ? 'مثلاً: اجاره خانه، اینترنت فیبر نوری، شارژ ساختمان'
                      : 'مثلاً: اجاره واحد، سود سپرده، حق‌الزحمه ماهانه'
                  }
                  maxLength={120}
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    دسته‌بندی
                  </label>
                  <select
                    value={formState.category}
                    onChange={(e) =>
                      setFormState({ ...formState, category: e.target.value })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    {categoryOptions.map((cat) => (
                      <option key={cat.key} value={cat.key}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    مبلغ ماهانه (تومان)
                  </label>
                  <FormattedNumberInput
                    value={formState.amount_irt}
                    onChange={(val) =>
                      setFormState({ ...formState, amount_irt: val })
                    }
                    allowDecimal={false}
                    showTomanWords={true}
                    placeholder="مثلاً: 12,000,000"
                    required
                  />
                </div>
              </div>

              {/* Execution Mode Picker */}
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-300">
                  نحوه اجرا در سررسید هر ماه
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setFormState({ ...formState, mode: 'auto_record' })
                    }
                    className={`text-right rounded-xl border p-3 transition-colors cursor-pointer space-y-1 ${
                      formState.mode === 'auto_record'
                        ? 'border-teal-500 bg-teal-500/10'
                        : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-100">
                      <Zap
                        className={`w-3.5 h-3.5 ${
                          formState.mode === 'auto_record'
                            ? 'text-teal-400'
                            : 'text-slate-400'
                        }`}
                      />
                      <span>ثبت خودکار ماهانه</span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      در روز مشخص به‌طور خودکار در دفتر ماهانه ثبت می‌شود (مناسب
                      اجاره و اشتراک ثابت).
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setFormState({ ...formState, mode: 'reminder' })
                    }
                    className={`text-right rounded-xl border p-3 transition-colors cursor-pointer space-y-1 ${
                      formState.mode === 'reminder'
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-100">
                      <BellRing
                        className={`w-3.5 h-3.5 ${
                          formState.mode === 'reminder'
                            ? 'text-amber-400'
                            : 'text-slate-400'
                        }`}
                      />
                      <span>یادآوری ماهانه</span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      در سررسید یادآوری می‌دهد تا با یک کلیک یا تغییر مبلغ تایید
                      کنید (مناسب قبض و اینترنت).
                    </p>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    روز سررسید در ماه شمسی
                  </label>
                  <select
                    value={formState.jalali_day}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        jalali_day: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 tabular-nums"
                  >
                    {Array.from({ length: 31 }, (_, idx) => idx + 1).map(
                      (day) => (
                        <option key={day} value={day}>
                          روز {toPersianDigits(day)} هر ماه
                        </option>
                      )
                    )}
                  </select>
                </div>

                <JalaliDatePicker
                  label={editingRule ? 'تاریخ سررسید بعدی' : 'شروع از تاریخ'}
                  value={formState.start_date}
                  onChange={(iso) =>
                    setFormState({ ...formState, start_date: iso })
                  }
                />
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-300 flex items-center justify-between gap-2 tabular-nums">
                <span className="text-slate-400">اولین / بعدی نوبت سررسید:</span>
                <span className="font-bold text-teal-300">
                  {formatJalaliDate(previewFirstDue, true)}
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  {isExpenseScope
                    ? 'برداشت از حساب بانکی (اختیاری)'
                    : 'واریز به حساب بانکی (اختیاری)'}
                </label>
                <select
                  value={formState.account_id}
                  onChange={(e) =>
                    setFormState({ ...formState, account_id: e.target.value })
                  }
                  className="w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                >
                  <option value="">بدون اتصال به حساب بانکی</option>
                  {bankAccounts
                    .filter((a) => a.is_active || String(a.id) === formState.account_id)
                    .map((acc) => (
                      <option key={acc.id} value={String(acc.id)}>
                        {acc.title} — موجودی: {formatToman(acc.balance_irt, false)} تومان
                        {!acc.is_active ? ' (غیرفعال)' : ''}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  توضیحات (اختیاری)
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={formState.notes}
                  onChange={(e) =>
                    setFormState({ ...formState, notes: e.target.value })
                  }
                  placeholder="جزئیات قرارداد، شماره اشتراک یا حساب..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-teal-600 text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? 'در حال ذخیره...' : 'ذخیره برنامه ماهانه'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
