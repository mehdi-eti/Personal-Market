import {
  addJalaliMonthsFixedDay,
  isoDateToJalali,
  JALALI_MONTH_NAMES,
  jalaliMonthLength,
  jalaliToIsoDate,
  toPersianDigits,
} from '@/lib/jalali';
import type {
  ExpenseCategoryKey,
  IncomeCategoryKey,
  RecurringKind,
  RecurringMode,
} from '@/types/finance';

export const EXPENSE_CATEGORY_ITEMS: Array<{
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

export const INCOME_CATEGORY_ITEMS: Array<{
  key: IncomeCategoryKey;
  label: string;
  color: string;
}> = [
  { key: 'rent_income', label: 'اجاره دریافتی', color: '#10b981' },
  { key: 'dividend', label: 'سود سپرده و سرمایه‌گذاری', color: '#14b8a6' },
  { key: 'freelance', label: 'پروژه و حق‌الزحمه ماهانه', color: '#3b82f6' },
  { key: 'salary_extra', label: 'حقوق یا مستمری ثابت', color: '#06b6d4' },
  { key: 'subsidy', label: 'یارانه و کمک‌هزینه', color: '#f59e0b' },
  { key: 'other', label: 'سایر درآمدهای ماهانه', color: '#64748b' },
];

const EXPENSE_CAT_SET = new Set<string>(EXPENSE_CATEGORY_ITEMS.map((c) => c.key));
const INCOME_CAT_SET = new Set<string>(INCOME_CATEGORY_ITEMS.map((c) => c.key));

export function isValidExpenseCategoryKey(value: unknown): value is ExpenseCategoryKey {
  return typeof value === 'string' && EXPENSE_CAT_SET.has(value);
}

export function isValidIncomeCategoryKey(value: unknown): value is IncomeCategoryKey {
  return typeof value === 'string' && INCOME_CAT_SET.has(value);
}

export function getRecurringCategoryMeta(
  kind: RecurringKind,
  category: string
): { label: string; color: string } {
  const list = kind === 'expense' ? EXPENSE_CATEGORY_ITEMS : INCOME_CATEGORY_ITEMS;
  const found = list.find((item) => item.key === category);
  if (found) {
    return { label: found.label, color: found.color };
  }
  return {
    label: kind === 'expense' ? 'سایر هزینه‌ها' : 'سایر درآمدهای ماهانه',
    color: '#64748b',
  };
}

export const RECURRING_MODE_LABELS: Record<RecurringMode, string> = {
  auto_record: 'ثبت خودکار ماهانه',
  reminder: 'یادآوری ماهانه',
};

export interface RecurringQuickTemplate {
  id: string;
  kind: RecurringKind;
  title: string;
  category: string;
  mode: RecurringMode;
  jalali_day: number;
  notes: string;
}

export const RECURRING_QUICK_TEMPLATES: RecurringQuickTemplate[] = [
  {
    id: 'rent_expense',
    kind: 'expense',
    title: 'اجاره خانه',
    category: 'housing',
    mode: 'auto_record',
    jalali_day: 1,
    notes: 'اجاره ماهانه مسکن',
  },
  {
    id: 'building_charge',
    kind: 'expense',
    title: 'شارژ ساختمان',
    category: 'housing',
    mode: 'reminder',
    jalali_day: 1,
    notes: 'شارژ ماهانه ساختمان',
  },
  {
    id: 'internet_bill',
    kind: 'expense',
    title: 'اینترنت خانگی / همراه',
    category: 'utilities',
    mode: 'reminder',
    jalali_day: 1,
    notes: 'بسته یا قبض ماهانه اینترنت',
  },
  {
    id: 'subscription',
    kind: 'expense',
    title: 'اشتراک سرویس‌ها',
    category: 'entertainment',
    mode: 'auto_record',
    jalali_day: 1,
    notes: 'اشتراک ماهانه نرم‌افزار یا سرویس',
  },
  {
    id: 'rent_income',
    kind: 'income',
    title: 'اجاره دریافتی',
    category: 'rent_income',
    mode: 'auto_record',
    jalali_day: 1,
    notes: 'اجاره ماهانه دریافتی',
  },
  {
    id: 'bank_dividend',
    kind: 'income',
    title: 'سود سپرده بانکی',
    category: 'dividend',
    mode: 'auto_record',
    jalali_day: 1,
    notes: 'واریزی سود ماهانه حساب بانکی',
  },
  {
    id: 'retainer_income',
    kind: 'income',
    title: 'حق‌الزحمه ثابت ماهانه',
    category: 'freelance',
    mode: 'reminder',
    jalali_day: 5,
    notes: 'درآمد ثابت پروژه یا مشاوره',
  },
];

export function formatJalaliMonthKeyFromIso(isoDate: string): string {
  const j = isoDateToJalali(isoDate);
  return `${j.jy}-${String(j.jm).padStart(2, '0')}`;
}

export function formatJalaliMonthLabelFromKey(monthKey: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthKey.trim());
  if (!match) return monthKey;
  const jy = Number(match[1]);
  const jm = Number(match[2]);
  return `${JALALI_MONTH_NAMES[jm - 1] ?? ''} ${toPersianDigits(jy)}`;
}

/**
 * Computes the first Jalali monthly due date on or after `startDateIso`
 * targeting `jalaliDay` (clamped safely to month length 29/30/31).
 */
export function computeFirstNextDueDate(
  startDateIso: string,
  jalaliDay: number
): string {
  const cleanStart = startDateIso.slice(0, 10);
  const safeDay = Math.min(31, Math.max(1, Math.round(jalaliDay)));
  const startJ = isoDateToJalali(cleanStart);
  const clampedDay = Math.min(safeDay, jalaliMonthLength(startJ.jy, startJ.jm));
  const candidate = jalaliToIsoDate(startJ.jy, startJ.jm, clampedDay);
  if (candidate >= cleanStart) {
    return candidate;
  }
  return addJalaliMonthsFixedDay(candidate, 1, safeDay);
}

export function computeNextMonthlyDueDate(
  currentDueIso: string,
  jalaliDay: number
): string {
  const safeDay = Math.min(31, Math.max(1, Math.round(jalaliDay)));
  return addJalaliMonthsFixedDay(currentDueIso.slice(0, 10), 1, safeDay);
}
