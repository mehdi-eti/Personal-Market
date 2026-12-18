import crypto from 'node:crypto';
import { getDb } from '@/lib/db';
import {
  getTehranIsoDate,
  isoDateToJalali,
  jalaliMonthLength,
  jalaliToIsoDate,
} from '@/lib/jalali';
import type {
  AccountTransaction,
  AccountTransactionDirection,
  AccountTransactionSourceType,
  BankAccount,
  BankAccountType,
  BankAccountsOverview,
  BankTransfer,
  RecurringIncomeEntry,
} from '@/types/finance';

export const BANK_ACCOUNT_TYPE_LABELS: Record<BankAccountType, string> = {
  checking: 'حساب جاری / کارت بانکی',
  savings: 'حساب پس‌انداز / سپرده',
  cash: 'پول نقد / صندوق',
  wallet: 'کیف پول الکترونیکی',
};

export const BANK_ACCOUNT_COLORS = [
  '#14b8a6',
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
  '#64748b',
];

const ACCOUNT_TYPE_SET = new Set<BankAccountType>([
  'checking',
  'savings',
  'cash',
  'wallet',
]);

const SOURCE_TYPE_SET = new Set<AccountTransactionSourceType>([
  'opening',
  'manual_adjust',
  'expense',
  'income',
  'salary_monthly',
  'transfer_out',
  'transfer_in',
  'transfer_fee',
  'installment',
  'check_cleared',
  'personal_debt',
  'reversal',
]);

export function isValidBankAccountType(value: unknown): value is BankAccountType {
  return typeof value === 'string' && ACCOUNT_TYPE_SET.has(value as BankAccountType);
}

export function isValidAccountSourceType(
  value: unknown
): value is AccountTransactionSourceType {
  return (
    typeof value === 'string' &&
    SOURCE_TYPE_SET.has(value as AccountTransactionSourceType)
  );
}

interface RawBankAccountRow {
  id: number;
  title: string;
  bank_name: string;
  account_type: BankAccountType;
  card_last4: string | null;
  balance_irt: number;
  color: string;
  is_default: number;
  is_active: number;
  notes: string | null;
  transaction_count?: number;
  created_at: string;
  updated_at: string;
}

function mapRawAccount(row: RawBankAccountRow): BankAccount {
  return {
    id: row.id,
    title: row.title,
    bank_name: row.bank_name,
    account_type: row.account_type,
    card_last4: row.card_last4,
    balance_irt: Math.round(row.balance_irt),
    color: row.color || '#14b8a6',
    is_default: row.is_default === 1,
    is_active: row.is_active === 1,
    notes: row.notes,
    transaction_count: Number(row.transaction_count ?? 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function listBankAccounts(activeOnly = false): BankAccount[] {
  const db = getDb();
  const whereClause = activeOnly ? 'WHERE ba.is_active = 1' : '';
  const rows = db
    .prepare(
      `SELECT ba.*,
              (SELECT COUNT(*) FROM account_transactions t WHERE t.account_id = ba.id) AS transaction_count
       FROM bank_accounts ba
       ${whereClause}
       ORDER BY ba.is_active DESC, ba.is_default DESC, ba.id ASC`
    )
    .all() as RawBankAccountRow[];
  return rows.map(mapRawAccount);
}

export function getBankAccountById(id: number): BankAccount | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT ba.*,
              (SELECT COUNT(*) FROM account_transactions t WHERE t.account_id = ba.id) AS transaction_count
       FROM bank_accounts ba
       WHERE ba.id = ?`
    )
    .get(id) as RawBankAccountRow | undefined;
  return row ? mapRawAccount(row) : null;
}

export function getTotalActiveBankBalanceIrt(): number {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(balance_irt), 0) AS total
       FROM bank_accounts
       WHERE is_active = 1`
    )
    .get() as { total: number };
  return Math.round(Number(row.total ?? 0));
}

export function getAccountTitlesMap(): Map<number, string> {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, title FROM bank_accounts')
    .all() as Array<{ id: number; title: string }>;
  return new Map(rows.map((r) => [r.id, r.title]));
}

export function applyAccountMovement(input: {
  accountId: number;
  direction: AccountTransactionDirection;
  amountIrt: number;
  sourceType: AccountTransactionSourceType;
  sourceRefId?: string | null;
  title: string;
  txDate: string;
  notes?: string | null;
  ignoreIfMissing?: boolean;
}): {
  accountId: number;
  accountTitle: string;
  balanceAfterIrt: number;
  transactionId: number;
} | null {
  const db = getDb();
  const roundedAmount = Math.round(input.amountIrt);
  if (!Number.isFinite(roundedAmount) || roundedAmount <= 0) {
    return null;
  }

  const account = db
    .prepare('SELECT id, title, balance_irt, is_active FROM bank_accounts WHERE id = ?')
    .get(input.accountId) as
    | { id: number; title: string; balance_irt: number; is_active: number }
    | undefined;

  if (!account) {
    if (input.ignoreIfMissing) return null;
    throw new Error('حساب بانکی انتخاب‌شده یافت نشد.');
  }

  const delta = input.direction === 'credit' ? roundedAmount : -roundedAmount;
  const nextBalance = Math.round(account.balance_irt) + delta;

  db.prepare(
    `UPDATE bank_accounts
     SET balance_irt = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(nextBalance, account.id);

  const info = db
    .prepare(
      `INSERT INTO account_transactions
         (account_id, direction, amount_irt, balance_after_irt, source_type, source_ref_id, title, tx_date, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      account.id,
      input.direction,
      roundedAmount,
      nextBalance,
      input.sourceType,
      input.sourceRefId ?? null,
      input.title.trim().slice(0, 140),
      input.txDate.slice(0, 10),
      input.notes?.trim() ? input.notes.trim().slice(0, 400) : null
    );

  return {
    accountId: account.id,
    accountTitle: account.title,
    balanceAfterIrt: nextBalance,
    transactionId: Number(info.lastInsertRowid),
  };
}

export function createBankAccount(input: {
  title: string;
  bank_name: string;
  account_type: BankAccountType;
  card_last4?: string | null;
  initial_balance_irt?: number;
  color?: string;
  is_default?: boolean;
  notes?: string | null;
}): BankAccount {
  const db = getDb();
  const todayIso = getTehranIsoDate();
  const cleanTitle = input.title.trim().slice(0, 80);
  const cleanBankName = input.bank_name.trim().slice(0, 80);
  const cleanLast4 = input.card_last4?.trim()
    ? input.card_last4.replace(/\D/g, '').slice(-4) || null
    : null;
  const initialBalance = Math.round(Number(input.initial_balance_irt ?? 0) || 0);
  const cleanColor =
    input.color && /^#[0-9a-fA-F]{6}$/.test(input.color)
      ? input.color
      : BANK_ACCOUNT_COLORS[0];
  const cleanNotes = input.notes?.trim() ? input.notes.trim().slice(0, 400) : null;

  const tx = db.transaction(() => {
    const existingCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM bank_accounts').get() as {
        cnt: number;
      }
    ).cnt;

    const shouldBeDefault =
      input.is_default === true || (existingCount === 0 && input.is_default !== false);

    if (shouldBeDefault) {
      db.prepare('UPDATE bank_accounts SET is_default = 0').run();
    }

    const info = db
      .prepare(
        `INSERT INTO bank_accounts
           (title, bank_name, account_type, card_last4, balance_irt, color, is_default, is_active, notes)
         VALUES (?, ?, ?, ?, 0, ?, ?, 1, ?)`
      )
      .run(
        cleanTitle,
        cleanBankName,
        input.account_type,
        cleanLast4,
        cleanColor,
        shouldBeDefault ? 1 : 0,
        cleanNotes
      );

    const accountId = Number(info.lastInsertRowid);

    if (initialBalance !== 0) {
      applyAccountMovement({
        accountId,
        direction: initialBalance > 0 ? 'credit' : 'debit',
        amountIrt: Math.abs(initialBalance),
        sourceType: 'opening',
        sourceRefId: String(accountId),
        title: 'موجودی اولیه حساب',
        txDate: todayIso,
        notes: cleanNotes,
      });
    }

    return accountId;
  });

  const newId = tx();
  return getBankAccountById(newId)!;
}

export function updateBankAccount(
  id: number,
  updates: {
    title?: string;
    bank_name?: string;
    account_type?: BankAccountType;
    card_last4?: string | null;
    color?: string;
    is_default?: boolean;
    is_active?: boolean;
    notes?: string | null;
  }
): BankAccount | null {
  const db = getDb();
  const existing = getBankAccountById(id);
  if (!existing) return null;

  const tx = db.transaction(() => {
    const nextTitle =
      updates.title !== undefined ? updates.title.trim().slice(0, 80) : existing.title;
    const nextBankName =
      updates.bank_name !== undefined
        ? updates.bank_name.trim().slice(0, 80)
        : existing.bank_name;
    const nextType = updates.account_type ?? existing.account_type;
    const nextLast4 =
      updates.card_last4 !== undefined
        ? updates.card_last4?.trim()
          ? updates.card_last4.replace(/\D/g, '').slice(-4) || null
          : null
        : existing.card_last4;
    const nextColor =
      updates.color && /^#[0-9a-fA-F]{6}$/.test(updates.color)
        ? updates.color
        : existing.color;
    const nextActive =
      updates.is_active !== undefined ? updates.is_active : existing.is_active;
    const nextDefault =
      updates.is_default === true
        ? true
        : !nextActive
        ? false
        : updates.is_default !== undefined
        ? updates.is_default
        : existing.is_default;
    const nextNotes =
      updates.notes !== undefined
        ? updates.notes?.trim()
          ? updates.notes.trim().slice(0, 400)
          : null
        : existing.notes;

    if (nextDefault) {
      db.prepare('UPDATE bank_accounts SET is_default = 0').run();
    }

    db.prepare(
      `UPDATE bank_accounts
       SET title = ?, bank_name = ?, account_type = ?, card_last4 = ?,
           color = ?, is_default = ?, is_active = ?, notes = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextTitle,
      nextBankName,
      nextType,
      nextLast4,
      nextColor,
      nextDefault ? 1 : 0,
      nextActive ? 1 : 0,
      nextNotes,
      id
    );
  });

  tx();
  return getBankAccountById(id);
}

export function adjustBankAccountBalance(
  id: number,
  input: {
    mode: 'set' | 'delta';
    amount_irt: number;
    direction?: AccountTransactionDirection;
    title?: string;
    tx_date?: string;
    notes?: string | null;
  }
): BankAccount | null {
  const db = getDb();
  const existing = getBankAccountById(id);
  if (!existing) return null;

  const txDate =
    input.tx_date && /^\d{4}-\d{2}-\d{2}$/.test(input.tx_date.slice(0, 10))
      ? input.tx_date.slice(0, 10)
      : getTehranIsoDate();

  const tx = db.transaction(() => {
    if (input.mode === 'set') {
      const targetBalance = Math.round(input.amount_irt);
      const delta = targetBalance - Math.round(existing.balance_irt);
      if (delta === 0) return;

      applyAccountMovement({
        accountId: id,
        direction: delta > 0 ? 'credit' : 'debit',
        amountIrt: Math.abs(delta),
        sourceType: 'manual_adjust',
        title: input.title?.trim() || 'اصلاح دستی موجودی حساب',
        txDate,
        notes: input.notes ?? null,
      });
      return;
    }

    const amount = Math.round(Math.abs(input.amount_irt));
    if (amount <= 0) return;

    const dir: AccountTransactionDirection =
      input.direction === 'debit' ? 'debit' : 'credit';

    applyAccountMovement({
      accountId: id,
      direction: dir,
      amountIrt: amount,
      sourceType: 'manual_adjust',
      title:
        input.title?.trim() ||
        (dir === 'credit' ? 'افزایش دستی موجودی' : 'کاهش دستی موجودی'),
      txDate,
      notes: input.notes ?? null,
    });
  });

  tx();
  return getBankAccountById(id);
}

export function deleteBankAccount(id: number): boolean {
  const db = getDb();
  const tx = db.transaction(() => {
    const existing = getBankAccountById(id);
    if (!existing) return false;

    db.prepare('DELETE FROM bank_accounts WHERE id = ?').run(id);

    if (existing.is_default) {
      const nextDefault = db
        .prepare(
          `SELECT id FROM bank_accounts
           WHERE is_active = 1
           ORDER BY id ASC
           LIMIT 1`
        )
        .get() as { id: number } | undefined;
      if (nextDefault) {
        db.prepare('UPDATE bank_accounts SET is_default = 1 WHERE id = ?').run(
          nextDefault.id
        );
      }
    }
    return true;
  });

  return tx();
}

export function createBankTransfer(input: {
  from_account_id: number;
  to_account_id: number;
  amount_irt: number;
  fee_irt?: number;
  transfer_date: string;
  notes?: string | null;
}): BankTransfer {
  const db = getDb();
  if (input.from_account_id === input.to_account_id) {
    throw new Error('حساب مبدا و مقصد نمی‌توانند یکسان باشند.');
  }

  const amount = Math.round(input.amount_irt);
  const fee = Math.max(0, Math.round(input.fee_irt ?? 0));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('مبلغ انتقال باید بزرگ‌تر از صفر باشد.');
  }

  const transferDate = input.transfer_date.slice(0, 10);
  const cleanNotes = input.notes?.trim() ? input.notes.trim().slice(0, 400) : null;

  const tx = db.transaction(() => {
    const fromAccount = getBankAccountById(input.from_account_id);
    const toAccount = getBankAccountById(input.to_account_id);
    if (!fromAccount || !toAccount) {
      throw new Error('حساب مبدا یا مقصد یافت نشد.');
    }

    const info = db
      .prepare(
        `INSERT INTO bank_transfers
           (from_account_id, to_account_id, amount_irt, fee_irt, transfer_date, notes)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(fromAccount.id, toAccount.id, amount, fee, transferDate, cleanNotes);

    const transferId = Number(info.lastInsertRowid);

    applyAccountMovement({
      accountId: fromAccount.id,
      direction: 'debit',
      amountIrt: amount,
      sourceType: 'transfer_out',
      sourceRefId: String(transferId),
      title: `انتقال به ${toAccount.title}`,
      txDate: transferDate,
      notes: cleanNotes,
    });

    applyAccountMovement({
      accountId: toAccount.id,
      direction: 'credit',
      amountIrt: amount,
      sourceType: 'transfer_in',
      sourceRefId: String(transferId),
      title: `دریافت از ${fromAccount.title}`,
      txDate: transferDate,
      notes: cleanNotes,
    });

    if (fee > 0) {
      applyAccountMovement({
        accountId: fromAccount.id,
        direction: 'debit',
        amountIrt: fee,
        sourceType: 'transfer_fee',
        sourceRefId: String(transferId),
        title: `کارمزد انتقال به ${toAccount.title}`,
        txDate: transferDate,
        notes: cleanNotes,
      });
    }

    return transferId;
  });

  const transferId = tx();
  const created = db
    .prepare(
      `SELECT t.*,
              fa.title AS from_account_title,
              ta.title AS to_account_title
       FROM bank_transfers t
       JOIN bank_accounts fa ON fa.id = t.from_account_id
       JOIN bank_accounts ta ON ta.id = t.to_account_id
       WHERE t.id = ?`
    )
    .get(transferId) as BankTransfer;
  return created;
}

export function deleteBankTransfer(transferId: number): boolean {
  const db = getDb();
  const todayIso = getTehranIsoDate();

  const tx = db.transaction(() => {
    const transfer = db
      .prepare(
        `SELECT t.*,
                fa.title AS from_account_title,
                ta.title AS to_account_title
         FROM bank_transfers t
         JOIN bank_accounts fa ON fa.id = t.from_account_id
         JOIN bank_accounts ta ON ta.id = t.to_account_id
         WHERE t.id = ?`
      )
      .get(transferId) as BankTransfer | undefined;

    if (!transfer) return false;

    applyAccountMovement({
      accountId: transfer.from_account_id,
      direction: 'credit',
      amountIrt: Math.round(transfer.amount_irt + (transfer.fee_irt ?? 0)),
      sourceType: 'reversal',
      sourceRefId: `transfer:${transfer.id}`,
      title: `بازگشت انتقال لغوشده به ${transfer.to_account_title}`,
      txDate: todayIso,
      notes: transfer.notes,
      ignoreIfMissing: true,
    });

    applyAccountMovement({
      accountId: transfer.to_account_id,
      direction: 'debit',
      amountIrt: Math.round(transfer.amount_irt),
      sourceType: 'reversal',
      sourceRefId: `transfer:${transfer.id}`,
      title: `برگشت وجه انتقال لغوشده از ${transfer.from_account_title}`,
      txDate: todayIso,
      notes: transfer.notes,
      ignoreIfMissing: true,
    });

    db.prepare('DELETE FROM bank_transfers WHERE id = ?').run(transferId);
    return true;
  });

  return tx();
}

export function createManualIncomeDeposit(input: {
  title: string;
  category: string;
  amount_irt: number;
  income_date: string;
  account_id?: number | null;
  notes?: string | null;
}): RecurringIncomeEntry {
  const db = getDb();
  const cleanDate = input.income_date.slice(0, 10);
  const j = isoDateToJalali(cleanDate);
  const monthKey = `${j.jy}-${String(j.jm).padStart(2, '0')}`;
  const amount = Math.round(input.amount_irt);
  const cleanTitle = input.title.trim().slice(0, 120);
  const cleanNotes = input.notes?.trim() ? input.notes.trim().slice(0, 400) : null;
  const accountId =
    typeof input.account_id === 'number' && Number.isInteger(input.account_id) && input.account_id > 0
      ? input.account_id
      : null;

  const tx = db.transaction(() => {
    const id = crypto.randomUUID();

    let accountTitle: string | null = null;
    if (accountId !== null) {
      const moved = applyAccountMovement({
        accountId,
        direction: 'credit',
        amountIrt: amount,
        sourceType: 'income',
        sourceRefId: id,
        title: `واریز درآمد: ${cleanTitle}`,
        txDate: cleanDate,
        notes: cleanNotes,
      });
      accountTitle = moved?.accountTitle ?? null;
    }

    db.prepare(
      `INSERT INTO recurring_income_entries
         (id, recurring_id, title, category, amount_irt, income_date, month_key, account_id, notes)
       VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      cleanTitle,
      input.category,
      amount,
      cleanDate,
      monthKey,
      accountId,
      cleanNotes
    );

    const row = db
      .prepare('SELECT * FROM recurring_income_entries WHERE id = ?')
      .get(id) as RecurringIncomeEntry;

    return {
      ...row,
      account_title: accountTitle,
    };
  });

  return tx();
}

export function getMonthlySalaryCreditStatus(monthKey: string): {
  credited: boolean;
  amount_irt: number;
  account_title: string | null;
} {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT t.amount_irt, ba.title AS account_title
       FROM account_transactions t
       JOIN bank_accounts ba ON ba.id = t.account_id
       WHERE t.source_type = 'salary_monthly' AND t.source_ref_id = ?
       ORDER BY t.id DESC
       LIMIT 1`
    )
    .get(monthKey) as { amount_irt: number; account_title: string } | undefined;

  if (!row) {
    return { credited: false, amount_irt: 0, account_title: null };
  }

  return {
    credited: true,
    amount_irt: Math.round(row.amount_irt),
    account_title: row.account_title,
  };
}

export function creditMonthlySalaryToAccount(input: {
  month_key: string;
  account_id: number;
  amount_irt: number;
  title?: string;
  tx_date?: string;
  notes?: string | null;
}): {
  ok: boolean;
  alreadyCredited?: boolean;
  error?: string;
} {
  const db = getDb();
  const amount = Math.round(input.amount_irt);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'مبلغ حقوق برای واریز باید بزرگ‌تر از صفر باشد.' };
  }

  const txDate =
    input.tx_date && /^\d{4}-\d{2}-\d{2}$/.test(input.tx_date.slice(0, 10))
      ? input.tx_date.slice(0, 10)
      : getTehranIsoDate();

  const tx = db.transaction(() => {
    const existing = db
      .prepare(
        `SELECT id FROM account_transactions
         WHERE source_type = 'salary_monthly' AND source_ref_id = ?
         LIMIT 1`
      )
      .get(input.month_key) as { id: number } | undefined;

    if (existing) {
      return {
        ok: false,
        alreadyCredited: true,
        error: 'واریز حقوق این ماه قبلاً به حساب بانکی ثبت شده است.',
      };
    }

    applyAccountMovement({
      accountId: input.account_id,
      direction: 'credit',
      amountIrt: amount,
      sourceType: 'salary_monthly',
      sourceRefId: input.month_key,
      title: input.title?.trim() || 'واریز حقوق ماهانه',
      txDate,
      notes: input.notes ?? null,
    });

    return { ok: true };
  });

  return tx();
}

export function convertCashAssetToBankAccount(assetId: number): BankAccount {
  const db = getDb();
  const todayIso = getTehranIsoDate();

  const tx = db.transaction(() => {
    const row = db
      .prepare(
        `SELECT a.id, a.title, a.quantity, a.buy_date, a.notes, ac.slug,
                COALESCE((SELECT SUM(s.sold_quantity) FROM asset_sales s WHERE s.asset_id = a.id), 0) AS sold_quantity
         FROM assets a
         JOIN asset_categories ac ON ac.id = a.category_id
         WHERE a.id = ?`
      )
      .get(assetId) as
      | {
          id: number;
          title: string;
          quantity: number;
          sold_quantity: number;
          buy_date: string;
          notes: string | null;
          slug: string;
        }
      | undefined;

    if (!row) {
      throw new Error('دارایی مورد نظر یافت نشد.');
    }
    if (row.slug !== 'cash_irt') {
      throw new Error('فقط دارایی‌های نقدی (تومان) قابل تبدیل به حساب بانکی متصل هستند.');
    }

    const remaining = Math.max(0, Math.round(row.quantity - row.sold_quantity));

    const existingCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM bank_accounts').get() as {
        cnt: number;
      }
    ).cnt;

    const info = db
      .prepare(
        `INSERT INTO bank_accounts
           (title, bank_name, account_type, balance_irt, color, is_default, is_active, notes)
         VALUES (?, ?, 'checking', 0, '#14b8a6', ?, 1, ?)`
      )
      .run(
        row.title.trim().slice(0, 80),
        'حساب بانکی',
        existingCount === 0 ? 1 : 0,
        row.notes
      );

    const newAccountId = Number(info.lastInsertRowid);

    if (remaining > 0) {
      applyAccountMovement({
        accountId: newAccountId,
        direction: 'credit',
        amountIrt: remaining,
        sourceType: 'opening',
        sourceRefId: `asset:${row.id}`,
        title: `انتقال موجودی از بخش دارایی‌ها (${row.title})`,
        txDate: todayIso,
        notes: row.notes,
      });
    }

    db.prepare('DELETE FROM assets WHERE id = ?').run(row.id);

    return newAccountId;
  });

  const newId = tx();
  return getBankAccountById(newId)!;
}

export function getBankAccountsOverview(filters?: {
  accountId?: number | null;
  sourceType?: AccountTransactionSourceType | null;
  direction?: AccountTransactionDirection | null;
  limit?: number;
}): BankAccountsOverview {
  const db = getDb();
  const accounts = listBankAccounts(false);

  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.accountId) {
    clauses.push('t.account_id = ?');
    params.push(filters.accountId);
  }
  if (filters?.sourceType) {
    clauses.push('t.source_type = ?');
    params.push(filters.sourceType);
  }
  if (filters?.direction) {
    clauses.push('t.direction = ?');
    params.push(filters.direction);
  }

  const whereClause = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limit = Math.min(400, Math.max(20, filters?.limit ?? 150));

  const transactions = db
    .prepare(
      `SELECT t.*,
              ba.title AS account_title,
              ba.bank_name AS account_bank_name,
              ba.color AS account_color
       FROM account_transactions t
       JOIN bank_accounts ba ON ba.id = t.account_id
       ${whereClause}
       ORDER BY t.tx_date DESC, t.id DESC
       LIMIT ?`
    )
    .all(...params, limit) as AccountTransaction[];

  const transfers = db
    .prepare(
      `SELECT tr.*,
              fa.title AS from_account_title,
              ta.title AS to_account_title
       FROM bank_transfers tr
       JOIN bank_accounts fa ON fa.id = tr.from_account_id
       JOIN bank_accounts ta ON ta.id = tr.to_account_id
       ORDER BY tr.transfer_date DESC, tr.id DESC
       LIMIT 100`
    )
    .all() as BankTransfer[];

  const todayIso = getTehranIsoDate();
  const todayJ = isoDateToJalali(todayIso);
  const monthStartIso = jalaliToIsoDate(todayJ.jy, todayJ.jm, 1);
  const monthEndIso = jalaliToIsoDate(
    todayJ.jy,
    todayJ.jm,
    jalaliMonthLength(todayJ.jy, todayJ.jm)
  );

  const monthStats = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN direction = 'credit' AND source_type NOT IN ('transfer_in', 'opening') THEN amount_irt ELSE 0 END), 0) AS inflow,
         COALESCE(SUM(CASE WHEN direction = 'debit' AND source_type != 'transfer_out' THEN amount_irt ELSE 0 END), 0) AS outflow
       FROM account_transactions
       WHERE tx_date >= ? AND tx_date <= ?`
    )
    .get(monthStartIso, monthEndIso) as { inflow: number; outflow: number };

  const monthTransfersRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM bank_transfers
       WHERE transfer_date >= ? AND transfer_date <= ?`
    )
    .get(monthStartIso, monthEndIso) as { cnt: number };

  const activeAccounts = accounts.filter((a) => a.is_active);
  const totalBalance = activeAccounts.reduce((s, a) => s + a.balance_irt, 0);
  const defaultAccount =
    activeAccounts.find((a) => a.is_default) ?? activeAccounts[0] ?? null;

  return {
    accounts,
    transactions,
    transfers,
    summary: {
      total_balance_irt: Math.round(totalBalance),
      active_accounts_count: activeAccounts.length,
      total_accounts_count: accounts.length,
      default_account_id: defaultAccount?.id ?? null,
      month_inflow_irt: Math.round(monthStats?.inflow ?? 0),
      month_outflow_irt: Math.round(monthStats?.outflow ?? 0),
      month_transfers_count: Number(monthTransfersRow?.cnt ?? 0),
    },
  };
}
