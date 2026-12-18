import crypto from 'node:crypto';
import { getDb } from '@/lib/db';
import {
  getTehranIsoDate,
  isoDateToJalali,
  jalaliMonthLength,
} from '@/lib/jalali';
import {
  applyAccountMovement,
  getAccountTitlesMap,
} from '@/server/accounts-service';
import {
  formatJalaliMonthKey,
  formatJalaliMonthLabel,
  getMonthlySalaryOverview,
  parseJalaliMonthKey,
} from '@/server/salary-service';
import type {
  ExpenseBudgetConfig,
  ExpenseCategoryBreakdown,
  ExpenseCategoryKey,
  ExpenseRecord,
  ExpensesOverview,
} from '@/types/finance';

export const EXPENSE_RECORDS_KEY = 'expense_records';
export const EXPENSE_BUDGETS_KEY = 'expense_budgets';

export const EXPENSE_CATEGORIES: Array<{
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

const EXPENSE_CATEGORY_KEYS = new Set<ExpenseCategoryKey>(
  EXPENSE_CATEGORIES.map((c) => c.key)
);

export function isValidExpenseCategory(value: unknown): value is ExpenseCategoryKey {
  return typeof value === 'string' && EXPENSE_CATEGORY_KEYS.has(value as ExpenseCategoryKey);
}

function buildDefaultBudgetConfig(): ExpenseBudgetConfig {
  return {
    overall_monthly_budget_irt: 0,
    category_budgets: {
      food: 0,
      housing: 0,
      utilities: 0,
      transport: 0,
      health: 0,
      entertainment: 0,
      shopping: 0,
      education: 0,
      other: 0,
    },
    updated_at: null,
  };
}

export function getStoredExpenseRecords(): ExpenseRecord[] {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(EXPENSE_RECORDS_KEY) as { value: string } | undefined;

  if (!row) return [];

  try {
    const parsed = JSON.parse(row.value) as unknown;
    if (!Array.isArray(parsed)) return [];

    const result: ExpenseRecord[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Partial<ExpenseRecord>;
      if (
        typeof r.id !== 'string' ||
        !r.id.trim() ||
        typeof r.title !== 'string' ||
        !r.title.trim() ||
        !isValidExpenseCategory(r.category) ||
        typeof r.amount_irt !== 'number' ||
        !Number.isFinite(r.amount_irt) ||
        r.amount_irt <= 0 ||
        typeof r.expense_date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(r.expense_date)
      ) {
        continue;
      }

      result.push({
        id: r.id,
        title: r.title.trim().slice(0, 120),
        category: r.category,
        amount_irt: Math.round(r.amount_irt),
        expense_date: r.expense_date,
        notes:
          typeof r.notes === 'string' && r.notes.trim().length > 0
            ? r.notes.trim().slice(0, 400)
            : null,
        account_id:
          typeof r.account_id === 'number' &&
          Number.isInteger(r.account_id) &&
          r.account_id > 0
            ? r.account_id
            : null,
        account_title:
          typeof r.account_title === 'string' && r.account_title.trim().length > 0
            ? r.account_title.trim().slice(0, 80)
            : null,
        recurring_id:
          typeof r.recurring_id === 'number' && Number.isInteger(r.recurring_id)
            ? r.recurring_id
            : null,
        is_auto_recorded: r.is_auto_recorded === true,
        created_at:
          typeof r.created_at === 'string' ? r.created_at : new Date().toISOString(),
        updated_at:
          typeof r.updated_at === 'string' ? r.updated_at : new Date().toISOString(),
      });
    }

    return result.sort((a, b) => {
      if (a.expense_date !== b.expense_date) {
        return b.expense_date.localeCompare(a.expense_date);
      }
      return b.created_at.localeCompare(a.created_at);
    });
  } catch {
    return [];
  }
}

function writeExpenseRecords(records: ExpenseRecord[]): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO app_settings (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(EXPENSE_RECORDS_KEY, JSON.stringify(records));
}

export function getStoredExpenseBudgetConfig(): ExpenseBudgetConfig {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(EXPENSE_BUDGETS_KEY) as { value: string } | undefined;

  const defaults = buildDefaultBudgetConfig();
  if (!row) return defaults;

  try {
    const parsed = JSON.parse(row.value) as Partial<ExpenseBudgetConfig>;
    const overall = Number(parsed.overall_monthly_budget_irt);
    const catBudgets = { ...defaults.category_budgets };

    if (parsed.category_budgets && typeof parsed.category_budgets === 'object') {
      for (const cat of EXPENSE_CATEGORIES) {
        const rawVal = Number(
          (parsed.category_budgets as Record<string, unknown>)[cat.key]
        );
        if (Number.isFinite(rawVal) && rawVal >= 0) {
          catBudgets[cat.key] = Math.round(rawVal);
        }
      }
    }

    return {
      overall_monthly_budget_irt:
        Number.isFinite(overall) && overall >= 0 ? Math.round(overall) : 0,
      category_budgets: catBudgets,
      updated_at:
        typeof parsed.updated_at === 'string' ? parsed.updated_at : null,
    };
  } catch {
    return defaults;
  }
}

export function saveExpenseBudgetConfig(input: {
  overall_monthly_budget_irt: number;
  category_budgets: Partial<Record<ExpenseCategoryKey, number>>;
}): ExpenseBudgetConfig {
  const db = getDb();
  const defaults = buildDefaultBudgetConfig();
  const catBudgets = { ...defaults.category_budgets };

  for (const cat of EXPENSE_CATEGORIES) {
    const val = Number(input.category_budgets[cat.key] ?? 0);
    catBudgets[cat.key] =
      Number.isFinite(val) && val >= 0 ? Math.round(val) : 0;
  }

  const nextConfig: ExpenseBudgetConfig = {
    overall_monthly_budget_irt: Math.max(
      0,
      Math.round(Number(input.overall_monthly_budget_irt) || 0)
    ),
    category_budgets: catBudgets,
    updated_at: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO app_settings (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(EXPENSE_BUDGETS_KEY, JSON.stringify(nextConfig));

  return nextConfig;
}

export function createExpenseRecord(input: {
  title: string;
  category: ExpenseCategoryKey;
  amount_irt: number;
  expense_date: string;
  notes: string | null;
  account_id?: number | null;
  recurring_id?: number | null;
  is_auto_recorded?: boolean;
}): ExpenseRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const cleanAccountId =
    typeof input.account_id === 'number' &&
    Number.isInteger(input.account_id) &&
    input.account_id > 0
      ? input.account_id
      : null;

  const next: ExpenseRecord = {
    id: crypto.randomUUID(),
    title: input.title.trim().slice(0, 120),
    category: input.category,
    amount_irt: Math.round(input.amount_irt),
    expense_date: input.expense_date.slice(0, 10),
    notes: input.notes?.trim() ? input.notes.trim().slice(0, 400) : null,
    account_id: cleanAccountId,
    account_title: null,
    recurring_id: input.recurring_id ?? null,
    is_auto_recorded: input.is_auto_recorded === true,
    created_at: now,
    updated_at: now,
  };

  const tx = db.transaction(() => {
    if (cleanAccountId !== null) {
      const moved = applyAccountMovement({
        accountId: cleanAccountId,
        direction: 'debit',
        amountIrt: next.amount_irt,
        sourceType: 'expense',
        sourceRefId: next.id,
        title: `هزینه: ${next.title}`,
        txDate: next.expense_date,
        notes: next.notes,
        ignoreIfMissing: input.is_auto_recorded === true,
      });
      if (moved) {
        next.account_title = moved.accountTitle;
      } else {
        next.account_id = null;
      }
    }

    const existing = getStoredExpenseRecords();
    writeExpenseRecords([next, ...existing]);
  });

  tx();
  return next;
}

export interface BulkExpenseCreateItem {
  title: string;
  category: ExpenseCategoryKey;
  amount_irt: number;
  expense_date: string;
  notes: string | null;
  account_id?: number | null;
}

export function createBulkExpenseRecords(
  items: BulkExpenseCreateItem[]
): ExpenseRecord[] {
  if (items.length === 0) return [];
  const db = getDb();
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    const existing = getStoredExpenseRecords();
    const created: ExpenseRecord[] = [];

    for (const item of items) {
      const cleanAccountId =
        typeof item.account_id === 'number' &&
        Number.isInteger(item.account_id) &&
        item.account_id > 0
          ? item.account_id
          : null;

      const record: ExpenseRecord = {
        id: crypto.randomUUID(),
        title: item.title.trim().slice(0, 120),
        category: item.category,
        amount_irt: Math.round(item.amount_irt),
        expense_date: item.expense_date.slice(0, 10),
        notes: item.notes?.trim() ? item.notes.trim().slice(0, 400) : null,
        account_id: cleanAccountId,
        account_title: null,
        recurring_id: null,
        is_auto_recorded: false,
        created_at: now,
        updated_at: now,
      };

      if (cleanAccountId !== null) {
        const moved = applyAccountMovement({
          accountId: cleanAccountId,
          direction: 'debit',
          amountIrt: record.amount_irt,
          sourceType: 'expense',
          sourceRefId: record.id,
          title: `هزینه: ${record.title}`,
          txDate: record.expense_date,
          notes: record.notes,
        });
        if (moved) {
          record.account_title = moved.accountTitle;
        } else {
          record.account_id = null;
        }
      }

      created.push(record);
    }

    writeExpenseRecords([...created.reverse(), ...existing]);
    return created;
  });

  return tx();
}

export function updateExpenseRecord(
  id: string,
  input: {
    title?: string;
    category?: ExpenseCategoryKey;
    amount_irt?: number;
    expense_date?: string;
    notes?: string | null;
    account_id?: number | null;
  }
): ExpenseRecord | null {
  const db = getDb();

  const tx = db.transaction(() => {
    const existing = getStoredExpenseRecords();
    const idx = existing.findIndex((item) => item.id === id);
    if (idx === -1) return null;

    const prev = existing[idx];
    const prevAccountId = prev.account_id ?? null;
    const nextAccountId =
      input.account_id !== undefined
        ? typeof input.account_id === 'number' &&
          Number.isInteger(input.account_id) &&
          input.account_id > 0
          ? input.account_id
          : null
        : prevAccountId;

    const nextAmount =
      input.amount_irt !== undefined
        ? Math.round(input.amount_irt)
        : prev.amount_irt;
    const nextTitle =
      input.title !== undefined ? input.title.trim().slice(0, 120) : prev.title;
    const nextDate =
      input.expense_date !== undefined
        ? input.expense_date.slice(0, 10)
        : prev.expense_date;
    const nextNotes =
      input.notes !== undefined
        ? input.notes?.trim()
          ? input.notes.trim().slice(0, 400)
          : null
        : prev.notes;

    let resolvedAccountTitle: string | null = prev.account_title ?? null;

    if (prevAccountId === nextAccountId) {
      if (prevAccountId !== null && nextAmount !== prev.amount_irt) {
        const delta = nextAmount - prev.amount_irt;
        const moved = applyAccountMovement({
          accountId: prevAccountId,
          direction: delta > 0 ? 'debit' : 'credit',
          amountIrt: Math.abs(delta),
          sourceType: delta > 0 ? 'expense' : 'reversal',
          sourceRefId: prev.id,
          title:
            delta > 0
              ? `افزایش مبلغ هزینه: ${nextTitle}`
              : `کاهش مبلغ هزینه: ${nextTitle}`,
          txDate: nextDate,
          notes: nextNotes,
          ignoreIfMissing: true,
        });
        if (moved) resolvedAccountTitle = moved.accountTitle;
      }
    } else {
      if (prevAccountId !== null) {
        applyAccountMovement({
          accountId: prevAccountId,
          direction: 'credit',
          amountIrt: prev.amount_irt,
          sourceType: 'reversal',
          sourceRefId: prev.id,
          title: `برگشت هزینه (تغییر حساب): ${prev.title}`,
          txDate: nextDate,
          notes: nextNotes,
          ignoreIfMissing: true,
        });
      }
      if (nextAccountId !== null) {
        const moved = applyAccountMovement({
          accountId: nextAccountId,
          direction: 'debit',
          amountIrt: nextAmount,
          sourceType: 'expense',
          sourceRefId: prev.id,
          title: `هزینه: ${nextTitle}`,
          txDate: nextDate,
          notes: nextNotes,
        });
        resolvedAccountTitle = moved?.accountTitle ?? null;
      } else {
        resolvedAccountTitle = null;
      }
    }

    const updated: ExpenseRecord = {
      ...prev,
      title: nextTitle,
      category: input.category ?? prev.category,
      amount_irt: nextAmount,
      expense_date: nextDate,
      notes: nextNotes,
      account_id: nextAccountId,
      account_title: resolvedAccountTitle,
      updated_at: new Date().toISOString(),
    };

    const nextList = [...existing];
    nextList[idx] = updated;
    writeExpenseRecords(nextList);
    return updated;
  });

  return tx();
}

export function deleteExpenseRecord(id: string): boolean {
  const db = getDb();

  const tx = db.transaction(() => {
    const existing = getStoredExpenseRecords();
    const target = existing.find((item) => item.id === id);
    if (!target) return false;

    if (target.account_id) {
      applyAccountMovement({
        accountId: target.account_id,
        direction: 'credit',
        amountIrt: target.amount_irt,
        sourceType: 'reversal',
        sourceRefId: target.id,
        title: `برگشت هزینه حذف‌شده: ${target.title}`,
        txDate: getTehranIsoDate(),
        notes: target.notes,
        ignoreIfMissing: true,
      });
    }

    const nextList = existing.filter((item) => item.id !== id);
    writeExpenseRecords(nextList);
    return true;
  });

  return tx();
}

function getPreviousJalaliMonthKey(jy: number, jm: number): string {
  if (jm === 1) {
    return formatJalaliMonthKey(jy - 1, 12);
  }
  return formatJalaliMonthKey(jy, jm - 1);
}

export function getExpensesOverview(requestedMonthKey?: string | null): ExpensesOverview {
  const todayIso = getTehranIsoDate();
  const todayJ = isoDateToJalali(todayIso);
  const currentMonthKey = formatJalaliMonthKey(todayJ.jy, todayJ.jm);

  const parsedRequested = requestedMonthKey
    ? parseJalaliMonthKey(requestedMonthKey)
    : null;
  const targetJ = parsedRequested ?? { jy: todayJ.jy, jm: todayJ.jm };
  const targetMonthKey = formatJalaliMonthKey(targetJ.jy, targetJ.jm);
  const prevMonthKey = getPreviousJalaliMonthKey(targetJ.jy, targetJ.jm);

  const allRecords = getStoredExpenseRecords();
  const budgetConfig = getStoredExpenseBudgetConfig();

  const monthTotalsMap = new Map<string, number>();
  monthTotalsMap.set(currentMonthKey, 0);
  monthTotalsMap.set(targetMonthKey, 0);

  const monthItems: ExpenseRecord[] = [];
  let prevMonthSpent = 0;

  for (const rec of allRecords) {
    const j = isoDateToJalali(rec.expense_date);
    const mk = formatJalaliMonthKey(j.jy, j.jm);
    monthTotalsMap.set(mk, (monthTotalsMap.get(mk) ?? 0) + rec.amount_irt);
    if (mk === targetMonthKey) {
      monthItems.push(rec);
    } else if (mk === prevMonthKey) {
      prevMonthSpent += rec.amount_irt;
    }
  }

  const totalSpent = monthItems.reduce((sum, item) => sum + item.amount_irt, 0);
  const diffVsPrevPercent =
    prevMonthSpent > 0
      ? Number((((totalSpent - prevMonthSpent) / prevMonthSpent) * 100).toFixed(1))
      : null;

  const categoryTotals = new Map<
    ExpenseCategoryKey,
    { spent: number; count: number }
  >();
  for (const item of monthItems) {
    const cur = categoryTotals.get(item.category) ?? { spent: 0, count: 0 };
    cur.spent += item.amount_irt;
    cur.count += 1;
    categoryTotals.set(item.category, cur);
  }

  const categoryBreakdown: ExpenseCategoryBreakdown[] = EXPENSE_CATEGORIES.map(
    (cat) => {
      const stats = categoryTotals.get(cat.key) ?? { spent: 0, count: 0 };
      const budget = budgetConfig.category_budgets[cat.key] ?? 0;
      const percentOfTotal =
        totalSpent > 0
          ? Number(((stats.spent / totalSpent) * 100).toFixed(1))
          : 0;
      const budgetUsedPercent =
        budget > 0
          ? Number(((stats.spent / budget) * 100).toFixed(1))
          : null;

      return {
        category: cat.key,
        label: cat.label,
        color: cat.color,
        spent_irt: stats.spent,
        budget_irt: budget,
        percent_of_total: percentOfTotal,
        budget_used_percent: budgetUsedPercent,
        count: stats.count,
      };
    }
  ).sort((a, b) => b.spent_irt - a.spent_irt || b.budget_irt - a.budget_irt);

  const sumCategoryBudgets = Object.values(budgetConfig.category_budgets).reduce(
    (s, v) => s + v,
    0
  );
  const totalBudgetIrt =
    budgetConfig.overall_monthly_budget_irt > 0
      ? budgetConfig.overall_monthly_budget_irt
      : sumCategoryBudgets;

  const remainingBudgetIrt = totalBudgetIrt > 0 ? totalBudgetIrt - totalSpent : 0;
  const budgetUsedPercent =
    totalBudgetIrt > 0
      ? Number(((totalSpent / totalBudgetIrt) * 100).toFixed(1))
      : null;

  const daysDivisor =
    targetMonthKey === currentMonthKey
      ? Math.max(1, todayJ.jd)
      : jalaliMonthLength(targetJ.jy, targetJ.jm);
  const averageDailySpendIrt = Math.round(totalSpent / daysDivisor);

  const topCategory =
    categoryBreakdown.find((c) => c.spent_irt > 0) ?? null;

  const salaryOverview = getMonthlySalaryOverview();
  const targetLedgerEntry = salaryOverview.monthly_ledger.find(
    (m) => m.month_key === targetMonthKey
  );
  const monthIncomeIrt =
    targetLedgerEntry?.net_income_irt ?? salaryOverview.active_salary_irt;
  const monthlyInstallmentsIrt = salaryOverview.monthly_installments_irt;
  const remainingFreeCashIrt =
    monthIncomeIrt - monthlyInstallmentsIrt - totalSpent;

  const accountTitlesMap = getAccountTitlesMap();
  const enrichedMonthItems = monthItems.map((item) => ({
    ...item,
    account_title: item.account_id
      ? accountTitlesMap.get(item.account_id) ?? item.account_title ?? null
      : null,
  }));

  const availableMonths = Array.from(monthTotalsMap.entries())
    .map(([key, spent]) => {
      const parsed = parseJalaliMonthKey(key);
      if (!parsed) return null;
      return {
        month_key: key,
        month_label: formatJalaliMonthLabel(parsed.jy, parsed.jm),
        total_spent_irt: spent,
      };
    })
    .filter(
      (
        m
      ): m is {
        month_key: string;
        month_label: string;
        total_spent_irt: number;
      } => m !== null
    )
    .sort((a, b) => b.month_key.localeCompare(a.month_key));

  return {
    month_key: targetMonthKey,
    month_label: formatJalaliMonthLabel(targetJ.jy, targetJ.jm),
    current_month_key: currentMonthKey,
    total_spent_irt: totalSpent,
    previous_month_spent_irt: prevMonthSpent,
    diff_vs_previous_month_percent: diffVsPrevPercent,
    total_budget_irt: totalBudgetIrt,
    remaining_budget_irt: remainingBudgetIrt,
    budget_used_percent: budgetUsedPercent,
    average_daily_spend_irt: averageDailySpendIrt,
    top_category: topCategory,
    current_month_income_irt: monthIncomeIrt,
    monthly_installments_irt: monthlyInstallmentsIrt,
    remaining_free_cash_irt: remainingFreeCashIrt,
    items: enrichedMonthItems,
    category_breakdown: categoryBreakdown,
    budget_config: budgetConfig,
    available_months: availableMonths,
  };
}
