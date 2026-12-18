'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  FileSpreadsheet,
  MessageSquareText,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import FormattedNumberInput from '@/components/ui/FormattedNumberInput';
import JalaliDatePicker from '@/components/ui/JalaliDatePicker';
import { redirectIfUnauthorized } from '@/lib/client-api';
import {
  downloadExpenseTemplateXlsx,
  type ParsedExpenseDraft,
  parseBankSmsText,
  parseExpenseSpreadsheetFile,
} from '@/lib/expense-parser';
import { formatToman, toPersianDigits } from '@/lib/jalali';
import type {
  BankAccount,
  ExpenseCategoryKey,
  ExpensesOverview,
} from '@/types/finance';

const SAMPLE_BANK_SMS = `بانک ملت
برداشت: 1,850,000 ریال
کارت: 6104-****-****-4821
فروشگاه سوپرمارکت شهروند
تاریخ: 1404/01/20
مانده: 24,500,000 ریال

---
بلوبانک
خرید اینترنتی مبلغ 3,400,000 ریال
پذیرنده: اسنپ فود
1404/01/21`;

const CATEGORY_OPTIONS: Array<{ key: ExpenseCategoryKey; label: string }> = [
  { key: 'food', label: 'خوراک و سوپرمارکت' },
  { key: 'housing', label: 'مسکن، اجاره و شارژ' },
  { key: 'utilities', label: 'قبوض، آب، برق و اینترنت' },
  { key: 'transport', label: 'حمل‌ونقل و خودرو' },
  { key: 'health', label: 'درمان و سلامت' },
  { key: 'entertainment', label: 'تفریح، سفر و رستوران' },
  { key: 'shopping', label: 'پوشاک و خرید شخصی' },
  { key: 'education', label: 'آموزش و کتاب' },
  { key: 'other', label: 'سایر هزینه‌ها' },
];

interface FastExpenseImportModalProps {
  open: boolean;
  onClose: () => void;
  bankAccounts: BankAccount[];
  activeMonthKey: string;
  onImported: (overview: ExpensesOverview, importedCount: number) => void;
}

export default function FastExpenseImportModal({
  open,
  onClose,
  bankAccounts,
  activeMonthKey,
  onImported,
}: FastExpenseImportModalProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<'sms' | 'excel'>('sms');
  const [smsText, setSmsText] = useState('');
  const [drafts, setDrafts] = useState<ParsedExpenseDraft[]>([]);
  const [parseNotice, setParseNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const selectedDrafts = useMemo(
    () =>
      drafts.filter(
        (d) =>
          d.selected &&
          d.title.trim().length > 0 &&
          Number.isFinite(d.amount_irt) &&
          d.amount_irt > 0
      ),
    [drafts]
  );

  const selectedTotalIrt = useMemo(
    () => selectedDrafts.reduce((sum, item) => sum + Math.round(item.amount_irt), 0),
    [selectedDrafts]
  );

  if (!open) return null;

  const handlePasteClipboard = async () => {
    setError(null);
    try {
      if (!navigator.clipboard?.readText) {
        setError('مرورگر دسترسی خودکار به کلیپ‌بورد ندارد؛ متن را دستی Paste کنید.');
        return;
      }
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setError('متنی در کلیپ‌بورد وجود ندارد.');
        return;
      }
      setSmsText((prev) => (prev.trim() ? `${prev.trim()}\n\n---\n${clip.trim()}` : clip.trim()));
    } catch {
      setError('دسترسی به کلیپ‌بورد مجاز نبود؛ متن پیامک را در کادر زیر جای‌گذاری کنید.');
    }
  };

  const handleParseSms = () => {
    setError(null);
    setParseNotice(null);
    if (!smsText.trim()) {
      setError('لطفاً متن یک یا چند پیامک بانکی را وارد کنید.');
      return;
    }
    const parsed = parseBankSmsText(smsText, bankAccounts);
    if (parsed.length === 0) {
      setError('مبلغ معتبری در متن پیامک یافت نشد. از وجود مبلغ در پیامک مطمئن شوید.');
      return;
    }
    setDrafts(parsed);
    const depositWarnings = parsed.filter((p) => p.is_deposit_warning).length;
    setParseNotice(
      depositWarnings > 0
        ? `${toPersianDigits(parsed.length)} پیامک تحلیل شد (${toPersianDigits(depositWarnings)} مورد شبیه واریز تشخیص داده شد و به‌صورت پیش‌فرض غیرفعال است).`
        : `${toPersianDigits(parsed.length)} هزینه از پیامک استخراج شد. مقادیر را بررسی و در صورت نیاز ویرایش کنید.`
    );
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setParseNotice(null);
    setParsingFile(true);
    try {
      const { rows, truncated } = await parseExpenseSpreadsheetFile(file, bankAccounts);
      setDrafts(rows);
      setParseNotice(
        truncated
          ? `${toPersianDigits(rows.length)} ردیف اول استخراج شد (حداکثر ۳۰۰ ردیف در هر مرحله).`
          : `${toPersianDigits(rows.length)} ردیف هزینه از فایل «${file.name}» خوانده شد.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در خواندن فایل اکسل');
    } finally {
      setParsingFile(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const updateDraft = (id: string, patch: Partial<ParsedExpenseDraft>) => {
    setDrafts((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const removeDraft = (id: string) => {
    setDrafts((prev) => prev.filter((row) => row.id !== id));
  };

  const toggleAllSelected = (selectAll: boolean) => {
    setDrafts((prev) => prev.map((row) => ({ ...row, selected: selectAll })));
  };

  const scaleSelectedAmounts = (factor: 0.1 | 10) => {
    setDrafts((prev) =>
      prev.map((row) =>
        row.selected && row.amount_irt > 0
          ? {
              ...row,
              amount_irt: Math.max(1, Math.round(row.amount_irt * factor)),
            }
          : row
      )
    );
  };

  const handleBulkSubmit = async () => {
    if (submitting) return;
    if (selectedDrafts.length === 0) {
      setError('حداقل یک ردیف معتبر را برای ثبت انتخاب کنید.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/expenses/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          active_month: activeMonthKey || undefined,
          items: selectedDrafts.map((item) => ({
            title: item.title.trim(),
            category: item.category,
            amount_irt: Math.round(item.amount_irt),
            expense_date: item.expense_date,
            account_id: item.account_id ? Number(item.account_id) : null,
            notes: item.notes.trim() || null,
          })),
        }),
      });

      if (redirectIfUnauthorized(res, router)) return;

      const json = (await res.json()) as {
        imported_count?: number;
        overview?: ExpensesOverview;
        error?: string;
      };

      if (!res.ok || !json.overview) {
        setError(json.error || 'خطا در ثبت گروهی هزینه‌ها');
        return;
      }

      const count = json.imported_count ?? selectedDrafts.length;
      setDrafts([]);
      setSmsText('');
      setParseNotice(null);
      onImported(json.overview, count);
      onClose();
    } catch {
      setError('خطا در ارتباط با سرور هنگام ثبت گروهی هزینه‌ها');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-5xl rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-400 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-100 truncate">
                ورود سریع و گروهی هزینه‌ها
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                تجزیه هوشمند پیامک بانکی (ریال به تومان خودکار) یا بارگذاری فایل اکسل و CSV
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره ورود سریع"
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* Tabs */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-950/70 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setTab('sms');
                setError(null);
              }}
              className={`min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                tab === 'sms'
                  ? 'bg-teal-600 text-white shadow'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <MessageSquareText className="w-4 h-4 shrink-0" />
              <span>تجزیه متن پیامک بانکی</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('excel');
                setError(null);
              }}
              className={`min-h-[42px] inline-flex items-center justify-center gap-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                tab === 'excel'
                  ? 'bg-teal-600 text-white shadow'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>ورود گروهی از اکسل / CSV</span>
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-800/70 bg-rose-950/50 p-3 text-xs text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {parseNotice && (
            <div className="rounded-xl border border-teal-800/60 bg-teal-950/40 p-3 text-xs text-teal-200 flex items-center gap-2">
              <Check className="w-4 h-4 text-teal-400 shrink-0" />
              <span>{parseNotice}</span>
            </div>
          )}

          {tab === 'sms' ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-200">
                  متن پیامک یا چند پیامک بانکی (با خط خالی یا --- جدا کنید)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePasteClipboard}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-teal-400" />
                    <span>خواندن از کلیپ‌بورد</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSmsText(SAMPLE_BANK_SMS);
                      setError(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-teal-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <span>درج پیامک نمونه</span>
                  </button>
                </div>
              </div>

              <textarea
                rows={5}
                value={smsText}
                onChange={(e) => setSmsText(e.target.value)}
                placeholder={`مثال:\nبانک ملت\nبرداشت: 1,850,000 ریال\nکارت: 6104-****-****-4821\nتاریخ: 1404/01/20`}
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 leading-relaxed"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">
                  مبالغ ریالی به‌صورت خودکار به تومان تبدیل و خط «مانده» نادیده گرفته می‌شود.
                </span>
                <button
                  type="button"
                  onClick={handleParseSms}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-teal-500 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>تجزیه پیامک‌ها</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-100">
                    انتخاب فایل اکسل (.xlsx) یا CSV هزینه‌ها
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    ستون‌های پیشنهادی: عنوان، مبلغ، دسته‌بندی، تاریخ شمسی، حساب بانکی و توضیحات (حداکثر ۳۰۰ ردیف)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void downloadExpenseTemplateXlsx()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-teal-300 hover:bg-slate-800 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>دانلود فایل نمونه اکسل (.xlsx)</span>
                </button>
              </div>

              <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-700 bg-slate-900/70 hover:border-teal-500/60 hover:bg-slate-900 px-4 py-6 cursor-pointer transition-colors">
                <Upload className="w-6 h-6 text-teal-400" />
                <span className="text-xs sm:text-sm font-medium text-slate-200">
                  {parsingFile
                    ? 'در حال خواندن فایل...'
                    : 'برای انتخاب فایل .xlsx یا .csv کلیک کنید'}
                </span>
                <span className="text-[11px] text-slate-400">
                  حداکثر حجم فایل: ۵ مگابایت · تاریخ شمسی (۱۴۰۴/۰۱/۲۰) و میلادی پشتیبانی می‌شود
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.csv,.txt"
                  onChange={(e) => void handleFileChange(e.target.files?.[0])}
                  className="hidden"
                />
              </label>
            </div>
          )}

          {/* Parsed Drafts Preview */}
          {drafts.length > 0 && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/40 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 bg-slate-950/80 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-slate-100">
                    پیش‌نمایش ({toPersianDigits(selectedDrafts.length)} از{' '}
                    {toPersianDigits(drafts.length)} ردیف انتخاب‌شده)
                  </span>
                  <span className="text-teal-300 font-semibold tabular-nums">
                    جمع کل: {formatToman(selectedTotalIrt)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => toggleAllSelected(true)}
                    className="px-2.5 py-1 rounded-md border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer"
                  >
                    انتخاب همه
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleAllSelected(false)}
                    className="px-2.5 py-1 rounded-md border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    لغو انتخاب
                  </button>
                  <button
                    type="button"
                    onClick={() => scaleSelectedAmounts(0.1)}
                    title="تبدیل مبالغ انتخاب‌شده از ریال به تومان (تقسیم بر ۱۰)"
                    className="px-2.5 py-1 rounded-md border border-slate-700 bg-slate-900 text-amber-300 hover:bg-slate-800 cursor-pointer tabular-nums"
                  >
                    ریال ← تومان (÷۱۰)
                  </button>
                  <button
                    type="button"
                    onClick={() => scaleSelectedAmounts(10)}
                    title="تبدیل مبالغ انتخاب‌شده از تومان به ریال‌برعکس (ضربدر ۱۰)"
                    className="px-2.5 py-1 rounded-md border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 cursor-pointer tabular-nums"
                  >
                    ×۱۰
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-800/80 max-h-[360px] overflow-y-auto p-3 space-y-3">
                {drafts.map((row) => (
                  <div
                    key={row.id}
                    className={`rounded-xl border p-3 space-y-2.5 transition-colors ${
                      row.selected
                        ? 'border-slate-700 bg-slate-900/90'
                        : 'border-slate-800/60 bg-slate-950/50 opacity-65'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-200">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) =>
                            updateDraft(row.id, { selected: e.target.checked })
                          }
                          className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-teal-500"
                        />
                        <span>شامل در ثبت گروهی</span>
                      </label>

                      <div className="flex flex-wrap items-center gap-2">
                        {row.is_deposit_warning && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-950/70 border border-amber-700/60 px-2 py-0.5 text-[11px] text-amber-300">
                            <AlertTriangle className="w-3 h-3" />
                            <span>این پیامک شبیه واریز است</span>
                          </span>
                        )}
                        {row.detected_bank && (
                          <span className="text-[11px] text-slate-400">
                            بانک تشخیص‌داده‌شده: {row.detected_bank}
                            {row.detected_card_last4
                              ? ` (کارت *${toPersianDigits(row.detected_card_last4)})`
                              : ''}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => removeDraft(row.id)}
                          aria-label="حذف ردیف"
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-rose-950/50 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          عنوان هزینه
                        </label>
                        <input
                          type="text"
                          maxLength={120}
                          value={row.title}
                          onChange={(e) =>
                            updateDraft(row.id, { title: e.target.value })
                          }
                          className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          دسته‌بندی
                        </label>
                        <select
                          value={row.category}
                          onChange={(e) =>
                            updateDraft(row.id, {
                              category: e.target.value as ExpenseCategoryKey,
                            })
                          }
                          className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                        >
                          {CATEGORY_OPTIONS.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] text-slate-400">
                            مبلغ (تومان)
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(row.id, {
                                  amount_irt: Math.max(1, Math.round(row.amount_irt / 10)),
                                })
                              }
                              className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 hover:bg-slate-700 cursor-pointer tabular-nums"
                            >
                              ÷۱۰
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateDraft(row.id, {
                                  amount_irt: Math.round(row.amount_irt * 10),
                                })
                              }
                              className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer tabular-nums"
                            >
                              ×۱۰
                            </button>
                          </div>
                        </div>
                        <FormattedNumberInput
                          value={row.amount_irt > 0 ? String(row.amount_irt) : ''}
                          onChange={(val) =>
                            updateDraft(row.id, {
                              amount_irt: Math.max(0, Number(val || '0')),
                            })
                          }
                          allowDecimal={false}
                          showTomanWords={false}
                          placeholder="مبلغ به تومان"
                        />
                      </div>

                      <JalaliDatePicker
                        label="تاریخ (شمسی)"
                        value={row.expense_date}
                        onChange={(iso) =>
                          updateDraft(row.id, { expense_date: iso })
                        }
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          حساب / کارت بانکی مرتبط
                        </label>
                        <select
                          value={row.account_id}
                          onChange={(e) =>
                            updateDraft(row.id, { account_id: e.target.value })
                          }
                          className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                        >
                          <option value="">بدون کسر از حساب بانکی</option>
                          {bankAccounts.map((acc) => (
                            <option key={acc.id} value={String(acc.id)}>
                              {acc.title} — {formatToman(acc.balance_irt, false)} تومان
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          توضیحات
                        </label>
                        <input
                          type="text"
                          maxLength={400}
                          value={row.notes}
                          onChange={(e) =>
                            updateDraft(row.id, { notes: e.target.value })
                          }
                          placeholder="یادداشت..."
                          className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-xs text-slate-400 tabular-nums">
            {selectedDrafts.length > 0
              ? `${toPersianDigits(selectedDrafts.length)} ردیف آماده ثبت (${formatToman(selectedTotalIrt)})`
              : 'ابتدا پیامک یا فایل اکسل را پردازش کنید'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-700 text-xs sm:text-sm text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="button"
              disabled={submitting || selectedDrafts.length === 0}
              onClick={handleBulkSubmit}
              className="px-5 py-2 rounded-lg bg-teal-600 text-xs sm:text-sm font-medium text-white hover:bg-teal-500 disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? 'در حال ثبت گروهی...'
                : `ثبت قطعی (${toPersianDigits(selectedDrafts.length)} هزینه)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
