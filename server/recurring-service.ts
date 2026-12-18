import crypto from 'node:crypto';
import { getDb } from '@/lib/db';
import {
  diffDaysFromToday,
  getTehranIsoDate,
  toPersianDigits,
} from '@/lib/jalali';
import {
  computeFirstNextDueDate,
  computeNextMonthlyDueDate,
  formatJalaliMonthKeyFromIso,
  formatJalaliMonthLabelFromKey,
  getRecurringCategoryMeta,
  isValidExpenseCategoryKey,
  isValidIncomeCategoryKey,
  RECURRING_MODE_LABELS,
} from '@/lib/recurring-utils';
import {
  applyAccountMovement,
  getAccountTitlesMap,
} from '@/server/accounts-service';
import { createExpenseRecord } from '@/server/expenses-service';
import type {
  DueAlertItem,
  ExpenseCategoryKey,
  RecurringAutoRecordedItem,
  RecurringIncomeEntry,
  RecurringKind,
  RecurringMode,
  RecurringTransaction,
  RecurringTransactionsOverview,
} from '@/types/finance';

interface RawRecurringRow {
  id: number;
  kind: RecurringKind;
  title: string;
  category: string;
  amount_irt: number;
  mode: RecurringMode;
  jalali_day: number;
  start_date: string;
  next_due_date: string;
  last_processed_month: string | null;
  last_processed_date: string | null;
  is_active: number;
  account_id: number | null;
  notes: string | null;
  occurrence_count?: number;
  created_at: string;
  updated_at: string;
}

export function isValidRecurringKind(value: unknown): value is RecurringKind {
  return value === 'expense' || value === 'income';
}

export function isValidRecurringMode(value: unknown): value is RecurringMode {
  return value === 'auto_record' || value === 'reminder';
}

export function isValidCategoryForKind(
  kind: RecurringKind,
  category: unknown
): category is string {
  return kind === 'expense'
    ? isValidExpenseCategoryKey(category)
    : isValidIncomeCategoryKey(category);
}

function mapRawRecurring(
  row: RawRecurringRow,
  accountTitlesMap?: Map<number, string>
): RecurringTransaction {
  const daysUntil = diffDaysFromToday(row.next_due_date);
  const nextDueMonthKey = formatJalaliMonthKeyFromIso(row.next_due_date);
  const accountId = row.account_id ?? null;
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    category: row.category,
    amount_irt: Math.round(row.amount_irt),
    mode: row.mode,
    jalali_day: row.jalali_day,
    start_date: row.start_date,
    next_due_date: row.next_due_date,
    next_due_month_key: nextDueMonthKey,
    next_due_month_label: formatJalaliMonthLabelFromKey(nextDueMonthKey),
    days_until_due: daysUntil,
    is_due_or_overdue: row.is_active === 1 && daysUntil <= 0,
    is_due_soon: row.is_active === 1 && daysUntil <= 5,
    last_processed_month: row.last_processed_month,
    last_processed_date: row.last_processed_date,
    is_active: row.is_active === 1,
    account_id: accountId,
    account_title: accountId ? (accountTitlesMap?.get(accountId) ?? null) : null,
    notes: row.notes,
    occurrence_count: Number(row.occurrence_count ?? 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function insertRecordedTarget(input: {
  kind: RecurringKind;
  recurringId: number;
  title: string;
  category: string;
  amountIrt: number;
  recordDateIso: string;
  monthKey: string;
  accountId?: number | null;
  notes: string | null;
  isAutoRecorded: boolean;
}): string {
  const db = getDb();
  const normalizedAccountId =
    typeof input.accountId === 'number' &&
    Number.isInteger(input.accountId) &&
    input.accountId > 0
      ? input.accountId
      : null;

  if (input.kind === 'expense') {
    const validCat: ExpenseCategoryKey = isValidExpenseCategoryKey(input.category)
      ? input.category
      : 'other';
    const suffix = input.isAutoRecorded
      ? 'ثبت خودکار ماهانه'
      : 'ثبت از یادآور ماهانه';
    const combinedNotes = input.notes?.trim()
      ? `${input.notes.trim()} (${suffix})`
      : suffix;

    const created = createExpenseRecord({
      title: input.title,
      category: validCat,
      amount_irt: input.amountIrt,
      expense_date: input.recordDateIso,
      notes: combinedNotes,
      account_id: normalizedAccountId,
      recurring_id: input.recurringId,
      is_auto_recorded: input.isAutoRecorded,
    });
    return created.id;
  }

  const incomeId = crypto.randomUUID();
  const suffix = input.isAutoRecorded
    ? 'ثبت خودکار ماهانه'
    : 'ثبت از یادآور ماهانه';
  const combinedNotes = input.notes?.trim()
    ? `${input.notes.trim()} (${suffix})`
    : suffix;

  db.prepare(
    `INSERT INTO recurring_income_entries
       (id, recurring_id, title, category, amount_irt, income_date, month_key, account_id, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    incomeId,
    input.recurringId,
    input.title.trim().slice(0, 120),
    input.category,
    Math.round(input.amountIrt),
    input.recordDateIso,
    input.monthKey,
    normalizedAccountId,
    combinedNotes.slice(0, 400)
  );

  if (normalizedAccountId !== null) {
    applyAccountMovement({
      accountId: normalizedAccountId,
      direction: 'credit',
      amountIrt: Math.round(input.amountIrt),
      sourceType: 'income',
      sourceRefId: incomeId,
      title: `درآمد تکرارشونده: ${input.title.trim()}`,
      txDate: input.recordDateIso,
      notes: combinedNotes,
      ignoreIfMissing: true,
    });
  }

  return incomeId;
}

/**
 * Atomically processes all active `auto_record` recurring rules whose
 * `next_due_date <= todayIso`. Uses `recurring_occurrences(recurring_id, cycle_month_key)`
 * UNIQUE constraint to guarantee strict idempotency per Jalali month.
 */
export function processDueRecurringTransactions(): RecurringAutoRecordedItem[] {
  const db = getDb();
  const todayIso = getTehranIsoDate();

  const dueRules = db
    .prepare(
      `SELECT * FROM recurring_transactions
       WHERE is_active = 1 AND mode = 'auto_record' AND next_due_date <= ?
       ORDER BY next_due_date ASC, id ASC`
    )
    .all(todayIso) as RawRecurringRow[];

  if (dueRules.length === 0) {
    return [];
  }

  const recordedNow: RecurringAutoRecordedItem[] = [];

  const checkOccurrenceStmt = db.prepare(
    `SELECT id FROM recurring_occurrences
     WHERE recurring_id = ? AND cycle_month_key = ?
     LIMIT 1`
  );
  const insertOccurrenceStmt = db.prepare(
    `INSERT INTO recurring_occurrences
       (recurring_id, cycle_month_key, due_date, action, recorded_amount_irt, recorded_date, target_record_id, notes)
     VALUES (?, ?, ?, 'recorded', ?, ?, ?, ?)`
  );
  const updateRuleStmt = db.prepare(
    `UPDATE recurring_transactions
     SET next_due_date = ?, last_processed_month = ?, last_processed_date = ?, updated_at = datetime('now')
     WHERE id = ?`
  );

  const tx = db.transaction(() => {
    for (const rule of dueRules) {
      let currentDue = rule.next_due_date;
      let lastProcessedMonth = rule.last_processed_month;
      let lastProcessedDate = rule.last_processed_date;
      let guard = 0;

      while (currentDue <= todayIso && guard < 12) {
        const cycleMonthKey = formatJalaliMonthKeyFromIso(currentDue);
        const existingOcc = checkOccurrenceStmt.get(rule.id, cycleMonthKey) as
          | { id: number }
          | undefined;

        if (!existingOcc) {
          const targetId = insertRecordedTarget({
            kind: rule.kind,
            recurringId: rule.id,
            title: rule.title,
            category: rule.category,
            amountIrt: Math.round(rule.amount_irt),
            recordDateIso: currentDue,
            monthKey: cycleMonthKey,
            accountId: rule.account_id ?? null,
            notes: rule.notes,
            isAutoRecorded: true,
          });

          insertOccurrenceStmt.run(
            rule.id,
            cycleMonthKey,
            currentDue,
            Math.round(rule.amount_irt),
            currentDue,
            targetId,
            'ثبت خودکار در سررسید ماهانه'
          );

          lastProcessedMonth = cycleMonthKey;
          lastProcessedDate = currentDue;

          recordedNow.push({
            recurring_id: rule.id,
            kind: rule.kind,
            title: rule.title,
            amount_irt: Math.round(rule.amount_irt),
            recorded_date: currentDue,
            cycle_month_key: cycleMonthKey,
            cycle_month_label: formatJalaliMonthLabelFromKey(cycleMonthKey),
          });
        }

        currentDue = computeNextMonthlyDueDate(currentDue, rule.jalali_day);
        guard += 1;
      }

      if (currentDue !== rule.next_due_date) {
        updateRuleStmt.run(
          currentDue,
          lastProcessedMonth,
          lastProcessedDate,
          rule.id
        );
      }
    }
  });

  tx();
  return recordedNow;
}

export function getRecurringTransactionsOverview(
  kindFilter?: RecurringKind | null,
  autoRecordedNow: RecurringAutoRecordedItem[] = []
): RecurringTransactionsOverview {
  const db = getDb();

  const whereClause = kindFilter ? 'WHERE r.kind = ?' : '';
  const params = kindFilter ? [kindFilter] : [];

  const rows = db
    .prepare(
      `SELECT r.*,
              (SELECT COUNT(*) FROM recurring_occurrences o WHERE o.recurring_id = r.id AND o.action = 'recorded') AS occurrence_count
       FROM recurring_transactions r
       ${whereClause}
       ORDER BY r.is_active DESC, r.next_due_date ASC, r.id DESC`
    )
    .all(...params) as RawRecurringRow[];

  const accountTitlesMap = getAccountTitlesMap();
  const items = rows.map((row) => mapRawRecurring(row, accountTitlesMap));

  const dueReminders = items.filter(
    (item) => item.is_active && item.mode === 'reminder' && item.days_until_due <= 5
  );

  const rawIncomeEntries = db
    .prepare(
      `SELECT id, recurring_id, title, category, amount_irt, income_date, month_key, account_id, notes, created_at
       FROM recurring_income_entries
       ORDER BY income_date DESC, created_at DESC
       LIMIT 60`
    )
    .all() as RecurringIncomeEntry[];

  const incomeEntries: RecurringIncomeEntry[] = rawIncomeEntries.map((entry) => ({
    ...entry,
    account_id: entry.account_id ?? null,
    account_title: entry.account_id
      ? (accountTitlesMap.get(entry.account_id) ?? null)
      : null,
  }));

  let activeExpenseCount = 0;
  let activeIncomeCount = 0;
  let activeExpenseMonthlyIrt = 0;
  let activeIncomeMonthlyIrt = 0;
  let autoRecordCount = 0;
  let reminderCount = 0;

  for (const item of items) {
    if (!item.is_active) continue;
    if (item.kind === 'expense') {
      activeExpenseCount += 1;
      activeExpenseMonthlyIrt += item.amount_irt;
    } else {
      activeIncomeCount += 1;
      activeIncomeMonthlyIrt += item.amount_irt;
    }
    if (item.mode === 'auto_record') {
      autoRecordCount += 1;
    } else {
      reminderCount += 1;
    }
  }

  return {
    items,
    due_reminders: dueReminders,
    auto_recorded_now: autoRecordedNow,
    income_entries: incomeEntries,
    summary: {
      active_expense_count: activeExpenseCount,
      active_income_count: activeIncomeCount,
      active_expense_monthly_irt: activeExpenseMonthlyIrt,
      active_income_monthly_irt: activeIncomeMonthlyIrt,
      auto_record_count: autoRecordCount,
      reminder_count: reminderCount,
      due_reminders_count: dueReminders.length,
    },
  };
}

export function getDueRecurringAlerts(windowDays = 7): DueAlertItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM recurring_transactions
       WHERE is_active = 1 AND mode = 'reminder'
       ORDER BY next_due_date ASC, id ASC`
    )
    .all() as RawRecurringRow[];

  const alerts: DueAlertItem[] = [];
  for (const row of rows) {
    const daysUntil = diffDaysFromToday(row.next_due_date);
    if (daysUntil > windowDays) continue;

    const catMeta = getRecurringCategoryMeta(row.kind, row.category);
    alerts.push({
      kind: row.kind === 'expense' ? 'recurring_expense' : 'recurring_income',
      id: row.id,
      title: row.title,
      amount: Math.round(row.amount_irt),
      due_date: row.next_due_date,
      days_until_due: daysUntil,
      subtitle: `${catMeta.label} · روز ${toPersianDigits(row.jalali_day)} هر ماه`,
    });
  }

  return alerts;
}

export function createRecurringTransaction(input: {
  kind: RecurringKind;
  title: string;
  category: string;
  amount_irt: number;
  mode: RecurringMode;
  jalali_day: number;
  start_date: string;
  is_active?: boolean;
  account_id?: number | null;
  notes?: string | null;
}): { id: number; autoRecordedNow: RecurringAutoRecordedItem[] } {
  const db = getDb();
  const cleanTitle = input.title.trim().slice(0, 120);
  const safeDay = Math.min(31, Math.max(1, Math.round(input.jalali_day)));
  const cleanStart = input.start_date.slice(0, 10);
  const nextDue = computeFirstNextDueDate(cleanStart, safeDay);
  const activeFlag = input.is_active === false ? 0 : 1;
  const cleanAccountId =
    typeof input.account_id === 'number' &&
    Number.isInteger(input.account_id) &&
    input.account_id > 0
      ? input.account_id
      : null;
  const cleanNotes = input.notes?.trim() ? input.notes.trim().slice(0, 400) : null;

  const info = db
    .prepare(
      `INSERT INTO recurring_transactions
         (kind, title, category, amount_irt, mode, jalali_day, start_date, next_due_date, is_active, account_id, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.kind,
      cleanTitle,
      input.category,
      Math.round(input.amount_irt),
      input.mode,
      safeDay,
      cleanStart,
      nextDue,
      activeFlag,
      cleanAccountId,
      cleanNotes
    );

  const newId = Number(info.lastInsertRowid);
  const autoRecordedNow =
    activeFlag === 1 && input.mode === 'auto_record'
      ? processDueRecurringTransactions()
      : [];

  return { id: newId, autoRecordedNow };
}

/**
 * Used when the user creates a one-time expense and simultaneously toggles
 * "تکرار ماهانه" — records the current occurrence immediately against the newly
 * created ExpenseRecord so the first auto-run schedules for next Jalali month.
 */
export function createRecurringRuleFromExistingExpense(input: {
  expense_id: string;
  title: string;
  category: ExpenseCategoryKey;
  amount_irt: number;
  expense_date: string;
  mode: RecurringMode;
  jalali_day: number;
  account_id?: number | null;
  notes?: string | null;
}): number {
  const db = getDb();
  const safeDay = Math.min(31, Math.max(1, Math.round(input.jalali_day)));
  const cleanDate = input.expense_date.slice(0, 10);
  const cycleMonthKey = formatJalaliMonthKeyFromIso(cleanDate);
  const nextDue = computeNextMonthlyDueDate(cleanDate, safeDay);
  const cleanAccountId =
    typeof input.account_id === 'number' &&
    Number.isInteger(input.account_id) &&
    input.account_id > 0
      ? input.account_id
      : null;
  const cleanNotes = input.notes?.trim() ? input.notes.trim().slice(0, 400) : null;

  const tx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO recurring_transactions
           (kind, title, category, amount_irt, mode, jalali_day, start_date, next_due_date, last_processed_month, last_processed_date, is_active, account_id, notes)
         VALUES ('expense', ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
      )
      .run(
        input.title.trim().slice(0, 120),
        input.category,
        Math.round(input.amount_irt),
        input.mode,
        safeDay,
        cleanDate,
        nextDue,
        cycleMonthKey,
        cleanDate,
        cleanAccountId,
        cleanNotes
      );

    const recurringId = Number(info.lastInsertRowid);
    db.prepare(
      `INSERT INTO recurring_occurrences
         (recurring_id, cycle_month_key, due_date, action, recorded_amount_irt, recorded_date, target_record_id, notes)
       VALUES (?, ?, ?, 'recorded', ?, ?, ?, ?)`
    ).run(
      recurringId,
      cycleMonthKey,
      cleanDate,
      Math.round(input.amount_irt),
      cleanDate,
      input.expense_id,
      `ایجاد همزمان با ثبت هزینه (${RECURRING_MODE_LABELS[input.mode]})`
    );

    return recurringId;
  });

  return tx();
}

export function updateRecurringTransaction(
  id: number,
  updates: {
    title?: string;
    category?: string;
    amount_irt?: number;
    mode?: RecurringMode;
    jalali_day?: number;
    next_due_date?: string;
    is_active?: boolean;
    account_id?: number | null;
    notes?: string | null;
  }
): {
  updated: boolean;
  error?: string;
  autoRecordedNow: RecurringAutoRecordedItem[];
} {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM recurring_transactions WHERE id = ?')
    .get(id) as RawRecurringRow | undefined;

  if (!existing) {
    return { updated: false, error: 'آیتم تکرارشونده یافت نشد.', autoRecordedNow: [] };
  }

  const nextTitle =
    updates.title !== undefined
      ? updates.title.trim().slice(0, 120)
      : existing.title;
  const nextCategory =
    updates.category !== undefined ? updates.category : existing.category;
  if (!isValidCategoryForKind(existing.kind, nextCategory)) {
    return { updated: false, error: 'دسته‌بندی انتخاب‌شده معتبر نیست.', autoRecordedNow: [] };
  }

  const nextAmount =
    updates.amount_irt !== undefined
      ? Math.round(updates.amount_irt)
      : Math.round(existing.amount_irt);
  const nextMode = updates.mode !== undefined ? updates.mode : existing.mode;
  const nextJalaliDay =
    updates.jalali_day !== undefined
      ? Math.min(31, Math.max(1, Math.round(updates.jalali_day)))
      : existing.jalali_day;

  let nextDueDate = existing.next_due_date;
  if (updates.next_due_date !== undefined) {
    nextDueDate = updates.next_due_date.slice(0, 10);
  } else if (updates.jalali_day !== undefined && updates.jalali_day !== existing.jalali_day) {
    nextDueDate = computeFirstNextDueDate(getTehranIsoDate(), nextJalaliDay);
  }

  const nextIsActive =
    updates.is_active !== undefined
      ? updates.is_active
        ? 1
        : 0
      : existing.is_active;
  const nextAccountId =
    updates.account_id !== undefined
      ? typeof updates.account_id === 'number' &&
        Number.isInteger(updates.account_id) &&
        updates.account_id > 0
        ? updates.account_id
        : null
      : (existing.account_id ?? null);
  const nextNotes =
    updates.notes !== undefined
      ? updates.notes?.trim()
        ? updates.notes.trim().slice(0, 400)
        : null
      : existing.notes;

  db.prepare(
    `UPDATE recurring_transactions
     SET title = ?, category = ?, amount_irt = ?, mode = ?, jalali_day = ?,
         next_due_date = ?, is_active = ?, account_id = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    nextTitle,
    nextCategory,
    nextAmount,
    nextMode,
    nextJalaliDay,
    nextDueDate,
    nextIsActive,
    nextAccountId,
    nextNotes,
    id
  );

  const autoRecordedNow =
    nextIsActive === 1 && nextMode === 'auto_record'
      ? processDueRecurringTransactions()
      : [];

  return { updated: true, autoRecordedNow };
}

export function deleteRecurringTransaction(id: number): boolean {
  const db = getDb();
  const res = db
    .prepare('DELETE FROM recurring_transactions WHERE id = ?')
    .run(id);
  return res.changes > 0;
}

export function triggerRecurringOccurrence(
  id: number,
  input: {
    action: 'record' | 'skip';
    amount_irt?: number;
    record_date?: string;
    account_id?: number | null;
    notes?: string | null;
  }
): {
  ok: boolean;
  error?: string;
  recorded_amount_irt?: number;
  cycle_month_label?: string;
  next_due_date?: string;
} {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM recurring_transactions WHERE id = ?')
    .get(id) as RawRecurringRow | undefined;

  if (!existing) {
    return { ok: false, error: 'آیتم تکرارشونده یافت نشد.' };
  }

  const dueDate = existing.next_due_date;
  const cycleMonthKey = formatJalaliMonthKeyFromIso(dueDate);
  const cycleMonthLabel = formatJalaliMonthLabelFromKey(cycleMonthKey);
  const todayIso = getTehranIsoDate();
  const effectiveRecordDate =
    input.record_date && /^\d{4}-\d{2}-\d{2}$/.test(input.record_date.slice(0, 10))
      ? input.record_date.slice(0, 10)
      : dueDate <= todayIso
      ? dueDate
      : todayIso;

  const effectiveAmount =
    input.amount_irt !== undefined &&
    Number.isFinite(input.amount_irt) &&
    input.amount_irt > 0
      ? Math.round(input.amount_irt)
      : Math.round(existing.amount_irt);

  const effectiveAccountId =
    input.account_id !== undefined
      ? input.account_id
      : (existing.account_id ?? null);

  const nextDueDate = computeNextMonthlyDueDate(dueDate, existing.jalali_day);

  const tx = db.transaction(() => {
    const already = db
      .prepare(
        `SELECT id FROM recurring_occurrences
         WHERE recurring_id = ? AND cycle_month_key = ?
         LIMIT 1`
      )
      .get(id, cycleMonthKey) as { id: number } | undefined;

    let targetId: string | null = null;

    if (input.action === 'record' && !already) {
      targetId = insertRecordedTarget({
        kind: existing.kind,
        recurringId: existing.id,
        title: existing.title,
        category: existing.category,
        amountIrt: effectiveAmount,
        recordDateIso: effectiveRecordDate,
        monthKey: cycleMonthKey,
        accountId: effectiveAccountId,
        notes: input.notes !== undefined ? input.notes : existing.notes,
        isAutoRecorded: false,
      });
    }

    if (!already) {
      db.prepare(
        `INSERT INTO recurring_occurrences
           (recurring_id, cycle_month_key, due_date, action, recorded_amount_irt, recorded_date, target_record_id, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        cycleMonthKey,
        dueDate,
        input.action === 'record' ? 'recorded' : 'skipped',
        input.action === 'record' ? effectiveAmount : 0,
        input.action === 'record' ? effectiveRecordDate : null,
        targetId,
        input.action === 'skip' ? 'رد کردن نوبت ماهانه' : 'تایید و ثبت نوبت ماهانه'
      );
    }

    db.prepare(
      `UPDATE recurring_transactions
       SET next_due_date = ?, last_processed_month = ?, last_processed_date = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextDueDate, cycleMonthKey, effectiveRecordDate, id);
  });

  tx();

  return {
    ok: true,
    recorded_amount_irt: input.action === 'record' ? effectiveAmount : 0,
    cycle_month_label: cycleMonthLabel,
    next_due_date: nextDueDate,
  };
}

export function deleteRecurringIncomeEntry(id: string): boolean {
  const db = getDb();
  const todayIso = getTehranIsoDate();

  const tx = db.transaction(() => {
    const existing = db
      .prepare(
        `SELECT id, title, amount_irt, account_id
         FROM recurring_income_entries
         WHERE id = ?`
      )
      .get(id) as
      | { id: string; title: string; amount_irt: number; account_id: number | null }
      | undefined;

    if (!existing) {
      return false;
    }

    if (existing.account_id !== null && existing.account_id > 0) {
      applyAccountMovement({
        accountId: existing.account_id,
        direction: 'debit',
        amountIrt: Math.round(existing.amount_irt),
        sourceType: 'reversal',
        sourceRefId: existing.id,
        title: `بازگشت درآمد حذف‌شده: ${existing.title}`,
        txDate: todayIso,
        ignoreIfMissing: true,
      });
    }

    const res = db
      .prepare('DELETE FROM recurring_income_entries WHERE id = ?')
      .run(id);
    return res.changes > 0;
  });

  return tx();
}
