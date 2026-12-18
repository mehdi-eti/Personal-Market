import { getDb } from '@/lib/db';
import { diffDaysFromToday, getTehranIsoDate } from '@/lib/jalali';
import {
  applyAccountMovement,
  getAccountTitlesMap,
} from '@/server/accounts-service';
import type {
  DueAlertItem,
  PersonalDebtDirection,
  PersonalDebtItem,
  PersonalDebtPayment,
  PersonalDebtsOverview,
  PersonalDebtStatus,
} from '@/types/finance';

const DEBT_DIRECTIONS = new Set<PersonalDebtDirection>(['receivable', 'payable']);

export function isValidPersonalDebtDirection(
  value: unknown
): value is PersonalDebtDirection {
  return (
    typeof value === 'string' &&
    DEBT_DIRECTIONS.has(value as PersonalDebtDirection)
  );
}

interface RawPersonalDebtRow {
  id: number;
  direction: PersonalDebtDirection;
  counterparty: string;
  title: string;
  original_amount_irt: number;
  paid_amount_irt: number;
  debt_date: string;
  due_date: string | null;
  status: PersonalDebtStatus;
  initial_account_id: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface RawPersonalDebtPaymentRow {
  id: number;
  debt_id: number;
  amount_irt: number;
  payment_date: string;
  account_id: number | null;
  notes: string | null;
  created_at: string;
}

function resolveDebtStatus(
  originalAmount: number,
  paidAmount: number
): PersonalDebtStatus {
  const orig = Math.round(originalAmount);
  const paid = Math.round(paidAmount);
  if (paid >= orig && orig > 0) return 'settled';
  if (paid > 0) return 'partial';
  return 'open';
}

export function getPersonalDebtsOverview(): PersonalDebtsOverview {
  const db = getDb();
  const accountTitles = getAccountTitlesMap();

  const debtRows = db
    .prepare(
      `SELECT * FROM personal_debts
       ORDER BY
         CASE WHEN status = 'settled' THEN 1 ELSE 0 END ASC,
         CASE WHEN due_date IS NULL THEN 1 ELSE 0 END ASC,
         due_date ASC,
         debt_date DESC,
         id DESC`
    )
    .all() as RawPersonalDebtRow[];

  const paymentRows = db
    .prepare(
      `SELECT * FROM personal_debt_payments
       ORDER BY payment_date DESC, id DESC`
    )
    .all() as RawPersonalDebtPaymentRow[];

  const paymentsByDebt = new Map<number, PersonalDebtPayment[]>();
  for (const p of paymentRows) {
    const arr = paymentsByDebt.get(p.debt_id) ?? [];
    arr.push({
      id: p.id,
      debt_id: p.debt_id,
      amount_irt: Math.round(p.amount_irt),
      payment_date: p.payment_date,
      account_id: p.account_id,
      account_title: p.account_id
        ? accountTitles.get(p.account_id) ?? null
        : null,
      notes: p.notes,
      created_at: p.created_at,
    });
    paymentsByDebt.set(p.debt_id, arr);
  }

  let totalReceivableRemaining = 0;
  let totalPayableRemaining = 0;
  let openReceivableCount = 0;
  let openPayableCount = 0;
  let settledCount = 0;
  let overdueCount = 0;

  const items: PersonalDebtItem[] = debtRows.map((row) => {
    const original = Math.round(row.original_amount_irt);
    const paid = Math.min(original, Math.max(0, Math.round(row.paid_amount_irt)));
    const remaining = Math.max(0, original - paid);
    const computedStatus = resolveDebtStatus(original, paid);
    const progressPercent =
      original > 0
        ? Math.min(100, Number(((paid / original) * 100).toFixed(1)))
        : 0;
    const daysUntilDue = row.due_date ? diffDaysFromToday(row.due_date) : null;

    if (computedStatus === 'settled') {
      settledCount += 1;
    } else {
      if (row.direction === 'receivable') {
        totalReceivableRemaining += remaining;
        openReceivableCount += 1;
      } else {
        totalPayableRemaining += remaining;
        openPayableCount += 1;
      }
      if (daysUntilDue !== null && daysUntilDue < 0) {
        overdueCount += 1;
      }
    }

    return {
      id: row.id,
      direction: row.direction,
      counterparty: row.counterparty,
      title: row.title,
      original_amount_irt: original,
      paid_amount_irt: paid,
      remaining_amount_irt: remaining,
      progress_percent: progressPercent,
      debt_date: row.debt_date,
      due_date: row.due_date,
      days_until_due: daysUntilDue,
      status: computedStatus,
      initial_account_id: row.initial_account_id,
      initial_account_title: row.initial_account_id
        ? accountTitles.get(row.initial_account_id) ?? null
        : null,
      notes: row.notes,
      created_at: row.created_at,
      updated_at: row.updated_at,
      payments: paymentsByDebt.get(row.id) ?? [],
    };
  });

  return {
    items,
    summary: {
      total_receivable_remaining_irt: totalReceivableRemaining,
      total_payable_remaining_irt: totalPayableRemaining,
      net_personal_balance_irt: totalReceivableRemaining - totalPayableRemaining,
      open_receivable_count: openReceivableCount,
      open_payable_count: openPayableCount,
      settled_count: settledCount,
      overdue_count: overdueCount,
    },
  };
}

export function getPersonalDebtTotals(): {
  totalReceivableRemainingIrt: number;
  totalPayableRemainingIrt: number;
} {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT direction,
              COALESCE(SUM(MAX(0, original_amount_irt - paid_amount_irt)), 0) AS total_remaining
       FROM personal_debts
       WHERE status != 'settled' AND original_amount_irt > paid_amount_irt
       GROUP BY direction`
    )
    .all() as Array<{ direction: PersonalDebtDirection; total_remaining: number }>;

  let totalReceivableRemainingIrt = 0;
  let totalPayableRemainingIrt = 0;

  for (const r of rows) {
    if (r.direction === 'receivable') {
      totalReceivableRemainingIrt = Math.round(r.total_remaining);
    } else if (r.direction === 'payable') {
      totalPayableRemainingIrt = Math.round(r.total_remaining);
    }
  }

  return { totalReceivableRemainingIrt, totalPayableRemainingIrt };
}

export function getDuePersonalDebtAlerts(windowDays = 7): DueAlertItem[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, direction, counterparty, title, original_amount_irt, paid_amount_irt, due_date
       FROM personal_debts
       WHERE status != 'settled' AND due_date IS NOT NULL AND original_amount_irt > paid_amount_irt`
    )
    .all() as Array<{
    id: number;
    direction: PersonalDebtDirection;
    counterparty: string;
    title: string;
    original_amount_irt: number;
    paid_amount_irt: number;
    due_date: string;
  }>;

  const alerts: DueAlertItem[] = [];
  for (const row of rows) {
    const days = diffDaysFromToday(row.due_date);
    if (days <= windowDays) {
      const remaining = Math.max(
        0,
        Math.round(row.original_amount_irt - row.paid_amount_irt)
      );
      if (remaining <= 0) continue;
      alerts.push({
        kind:
          row.direction === 'receivable' ? 'debt_receivable' : 'debt_payable',
        id: row.id,
        title:
          row.direction === 'receivable'
            ? `طلب از ${row.counterparty} (${row.title})`
            : `بدهی به ${row.counterparty} (${row.title})`,
        amount: remaining,
        due_date: row.due_date,
        days_until_due: days,
        subtitle:
          row.paid_amount_irt > 0
            ? 'مانده پس از پرداخت جزئی'
            : row.direction === 'receivable'
            ? 'سررسید دریافت طلب شخصی'
            : 'سررسید بازپرداخت بدهی شخصی',
      });
    }
  }

  return alerts;
}

export function createPersonalDebt(input: {
  direction: PersonalDebtDirection;
  counterparty: string;
  title: string;
  original_amount_irt: number;
  debt_date: string;
  due_date: string | null;
  account_id: number | null;
  notes: string | null;
}): PersonalDebtsOverview {
  const db = getDb();
  const cleanAmount = Math.round(input.original_amount_irt);
  const cleanAccountId =
    typeof input.account_id === 'number' &&
    Number.isInteger(input.account_id) &&
    input.account_id > 0
      ? input.account_id
      : null;

  const tx = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO personal_debts
           (direction, counterparty, title, original_amount_irt, paid_amount_irt, debt_date, due_date, status, initial_account_id, notes)
         VALUES (?, ?, ?, ?, 0, ?, ?, 'open', ?, ?)`
      )
      .run(
        input.direction,
        input.counterparty.trim().slice(0, 120),
        input.title.trim().slice(0, 120),
        cleanAmount,
        input.debt_date.slice(0, 10),
        input.due_date ? input.due_date.slice(0, 10) : null,
        cleanAccountId,
        input.notes?.trim() ? input.notes.trim().slice(0, 400) : null
      );

    const debtId = Number(info.lastInsertRowid);

    if (cleanAccountId !== null) {
      // Receivable: lent money out -> debit account
      // Payable: borrowed money into account -> credit account
      applyAccountMovement({
        accountId: cleanAccountId,
        direction: input.direction === 'receivable' ? 'debit' : 'credit',
        amountIrt: cleanAmount,
        sourceType: 'personal_debt',
        sourceRefId: `debt:${debtId}`,
        title:
          input.direction === 'receivable'
            ? `پرداخت قرض / ثبت طلب از ${input.counterparty.trim()}`
            : `دریافت قرض / ثبت بدهی به ${input.counterparty.trim()}`,
        txDate: input.debt_date.slice(0, 10),
        notes: input.title.trim().slice(0, 120),
      });
    }
  });

  tx();
  return getPersonalDebtsOverview();
}

export function updatePersonalDebt(
  id: number,
  input: {
    direction?: PersonalDebtDirection;
    counterparty?: string;
    title?: string;
    original_amount_irt?: number;
    debt_date?: string;
    due_date?: string | null;
    notes?: string | null;
  }
): { overview: PersonalDebtsOverview } | { error: string; status: number } {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM personal_debts WHERE id = ?')
    .get(id) as RawPersonalDebtRow | undefined;

  if (!existing) {
    return { error: 'رکورد طلب یا بدهی مورد نظر یافت نشد.', status: 404 };
  }

  const nextOriginal =
    input.original_amount_irt !== undefined
      ? Math.round(input.original_amount_irt)
      : Math.round(existing.original_amount_irt);

  const paidAmount = Math.round(existing.paid_amount_irt);
  if (nextOriginal < paidAmount) {
    return {
      error:
        'مبلغ کل نمی‌تواند کمتر از مجموع پرداخت‌های جزئی ثبت‌شده باشد.',
      status: 400,
    };
  }

  const nextDirection = input.direction ?? existing.direction;
  const nextCounterparty =
    input.counterparty !== undefined
      ? input.counterparty.trim().slice(0, 120)
      : existing.counterparty;
  const nextTitle =
    input.title !== undefined
      ? input.title.trim().slice(0, 120)
      : existing.title;
  const nextDebtDate =
    input.debt_date !== undefined
      ? input.debt_date.slice(0, 10)
      : existing.debt_date;
  const nextDueDate =
    input.due_date !== undefined
      ? input.due_date
        ? input.due_date.slice(0, 10)
        : null
      : existing.due_date;
  const nextNotes =
    input.notes !== undefined
      ? input.notes?.trim()
        ? input.notes.trim().slice(0, 400)
        : null
      : existing.notes;

  const nextStatus = resolveDebtStatus(nextOriginal, paidAmount);

  db.prepare(
    `UPDATE personal_debts
     SET direction = ?,
         counterparty = ?,
         title = ?,
         original_amount_irt = ?,
         debt_date = ?,
         due_date = ?,
         status = ?,
         notes = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    nextDirection,
    nextCounterparty,
    nextTitle,
    nextOriginal,
    nextDebtDate,
    nextDueDate,
    nextStatus,
    nextNotes,
    id
  );

  return { overview: getPersonalDebtsOverview() };
}

export function deletePersonalDebt(
  id: number
): { overview: PersonalDebtsOverview } | { error: string; status: number } {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM personal_debts WHERE id = ?')
    .get(id) as RawPersonalDebtRow | undefined;

  if (!existing) {
    return { error: 'رکورد مورد نظر یافت نشد.', status: 404 };
  }

  const payments = db
    .prepare('SELECT * FROM personal_debt_payments WHERE debt_id = ?')
    .all(id) as RawPersonalDebtPaymentRow[];

  const tx = db.transaction(() => {
    const todayIso = getTehranIsoDate();

    // Reverse linked partial payment movements
    for (const pay of payments) {
      if (pay.account_id) {
        // When recording a payment: receivable had 'credit', payable had 'debit'.
        // Reversing does the opposite.
        applyAccountMovement({
          accountId: pay.account_id,
          direction: existing.direction === 'receivable' ? 'debit' : 'credit',
          amountIrt: Math.round(pay.amount_irt),
          sourceType: 'reversal',
          sourceRefId: `debt:${id}:payment:${pay.id}`,
          title: `برگشت پرداخت حذف‌شده (${existing.counterparty})`,
          txDate: todayIso,
          notes: existing.title,
          ignoreIfMissing: true,
        });
      }
    }

    // Reverse initial account movement if debt was created with a bank account link
    if (existing.initial_account_id) {
      applyAccountMovement({
        accountId: existing.initial_account_id,
        direction: existing.direction === 'receivable' ? 'credit' : 'debit',
        amountIrt: Math.round(existing.original_amount_irt),
        sourceType: 'reversal',
        sourceRefId: `debt:${id}`,
        title: `برگشت ثبت حذف‌شده (${existing.counterparty})`,
        txDate: todayIso,
        notes: existing.title,
        ignoreIfMissing: true,
      });
    }

    db.prepare('DELETE FROM personal_debts WHERE id = ?').run(id);
  });

  tx();
  return { overview: getPersonalDebtsOverview() };
}

export function recordPersonalDebtPayment(
  debtId: number,
  input: {
    amount_irt: number;
    payment_date: string;
    account_id: number | null;
    notes: string | null;
  }
): { overview: PersonalDebtsOverview } | { error: string; status: number } {
  const db = getDb();
  const cleanAmount = Math.round(input.amount_irt);
  const cleanAccountId =
    typeof input.account_id === 'number' &&
    Number.isInteger(input.account_id) &&
    input.account_id > 0
      ? input.account_id
      : null;

  const tx = db.transaction(
    (): { ok: true } | { error: string; status: number } => {
      const debt = db
        .prepare('SELECT * FROM personal_debts WHERE id = ?')
        .get(debtId) as RawPersonalDebtRow | undefined;

      if (!debt) {
        return { error: 'رکورد طلب یا بدهی یافت نشد.', status: 404 };
      }

      const remaining = Math.max(
        0,
        Math.round(debt.original_amount_irt - debt.paid_amount_irt)
      );
      if (remaining <= 0) {
        return { error: 'این حساب قبلاً به‌طور کامل تسویه شده است.', status: 400 };
      }
      if (cleanAmount > remaining) {
        return {
          error: `مبلغ پرداختی نمی‌تواند بیشتر از مانده باقیمانده (${remaining.toLocaleString('fa-IR')} تومان) باشد.`,
          status: 400,
        };
      }

      const cleanDate = input.payment_date.slice(0, 10);
      const cleanNotes = input.notes?.trim()
        ? input.notes.trim().slice(0, 400)
        : null;

      const payInfo = db
        .prepare(
          `INSERT INTO personal_debt_payments
             (debt_id, amount_irt, payment_date, account_id, notes)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(debtId, cleanAmount, cleanDate, cleanAccountId, cleanNotes);

      const paymentId = Number(payInfo.lastInsertRowid);
      const sumRow = db
        .prepare(
          'SELECT COALESCE(SUM(amount_irt), 0) AS total_paid FROM personal_debt_payments WHERE debt_id = ?'
        )
        .get(debtId) as { total_paid: number };

      const nextPaid = Math.min(
        Math.round(debt.original_amount_irt),
        Math.round(sumRow.total_paid)
      );
      const nextStatus = resolveDebtStatus(debt.original_amount_irt, nextPaid);

      db.prepare(
        `UPDATE personal_debts
         SET paid_amount_irt = ?,
             status = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextPaid, nextStatus, debtId);

      if (cleanAccountId !== null) {
        // Receivable collected -> credit account; Payable paid back -> debit account
        applyAccountMovement({
          accountId: cleanAccountId,
          direction: debt.direction === 'receivable' ? 'credit' : 'debit',
          amountIrt: cleanAmount,
          sourceType: 'personal_debt',
          sourceRefId: `debt:${debtId}:payment:${paymentId}`,
          title:
            debt.direction === 'receivable'
              ? `دریافت قسط / تسویه طلب از ${debt.counterparty}`
              : `پرداخت قسط / تسویه بدهی به ${debt.counterparty}`,
          txDate: cleanDate,
          notes: cleanNotes ?? debt.title,
        });
      }

      return { ok: true };
    }
  );

  const result = tx();
  if ('error' in result) return result;
  return { overview: getPersonalDebtsOverview() };
}

export function deletePersonalDebtPayment(
  debtId: number,
  paymentId: number
): { overview: PersonalDebtsOverview } | { error: string; status: number } {
  const db = getDb();

  const tx = db.transaction(
    (): { ok: true } | { error: string; status: number } => {
      const debt = db
        .prepare('SELECT * FROM personal_debts WHERE id = ?')
        .get(debtId) as RawPersonalDebtRow | undefined;
      if (!debt) {
        return { error: 'رکورد طلب یا بدهی یافت نشد.', status: 404 };
      }

      const payment = db
        .prepare(
          'SELECT * FROM personal_debt_payments WHERE id = ? AND debt_id = ?'
        )
        .get(paymentId, debtId) as RawPersonalDebtPaymentRow | undefined;

      if (!payment) {
        return { error: 'پرداخت جزئی مورد نظر یافت نشد.', status: 404 };
      }

      if (payment.account_id) {
        applyAccountMovement({
          accountId: payment.account_id,
          direction: debt.direction === 'receivable' ? 'debit' : 'credit',
          amountIrt: Math.round(payment.amount_irt),
          sourceType: 'reversal',
          sourceRefId: `debt:${debtId}:payment:${paymentId}`,
          title: `برگشت پرداخت جزئی (${debt.counterparty})`,
          txDate: getTehranIsoDate(),
          notes: debt.title,
          ignoreIfMissing: true,
        });
      }

      db.prepare('DELETE FROM personal_debt_payments WHERE id = ?').run(
        paymentId
      );

      const sumRow = db
        .prepare(
          'SELECT COALESCE(SUM(amount_irt), 0) AS total_paid FROM personal_debt_payments WHERE debt_id = ?'
        )
        .get(debtId) as { total_paid: number };

      const nextPaid = Math.min(
        Math.round(debt.original_amount_irt),
        Math.round(sumRow.total_paid)
      );
      const nextStatus = resolveDebtStatus(debt.original_amount_irt, nextPaid);

      db.prepare(
        `UPDATE personal_debts
         SET paid_amount_irt = ?,
             status = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextPaid, nextStatus, debtId);

      return { ok: true };
    }
  );

  const result = tx();
  if ('error' in result) return result;
  return { overview: getPersonalDebtsOverview() };
}
