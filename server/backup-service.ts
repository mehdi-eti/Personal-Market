import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  decryptServerAutoBackup,
  encryptServerAutoBackup,
} from '@/lib/backup-crypto';
import { getDb } from '@/lib/db';
import { getTehranIsoDate } from '@/lib/jalali';
import {
  decryptVaultField,
  encryptVaultField,
  hashVaultFingerprint,
} from '@/lib/vault-crypto';
import type {
  AccountTransactionDirection,
  AccountTransactionSourceType,
  AppBackupPayload,
  AssetCategory,
  AssetStatus,
  AutoBackupConfig,
  AutoBackupFrequency,
  AutoBackupOverview,
  AutoBackupSnapshot,
  AutoBackupTriggerType,
  BackupAccountTransactionRow,
  BackupAssetRow,
  BackupAssetSaleRow,
  BackupBankAccountRow,
  BackupBankTransferRow,
  BackupCheckRow,
  BackupInstallmentRow,
  BackupPersonalDebtPaymentRow,
  BackupPersonalDebtRow,
  BackupPriceHistoryRow,
  BackupRecurringIncomeEntryRow,
  BackupRecurringOccurrenceRow,
  BackupRecurringTransactionRow,
  BackupSettingRow,
  BackupStats,
  BackupTaskListRow,
  BackupTaskRow,
  BackupVaultEntryRow,
  BankAccountType,
  CheckDirection,
  CheckStatus,
  InstallmentStatus,
  MarketType,
  PersonalDebtDirection,
  PersonalDebtStatus,
  QuoteCurrency,
  RecurringKind,
  RecurringMode,
  TodoPriority,
  TodoRecurrence,
} from '@/types/finance';

export const AUTO_BACKUP_CONFIG_KEY = 'auto_backup_config';
const DEFAULT_RETENTION_COUNT = 7;
const MIN_RETENTION_COUNT = 2;
const MAX_RETENTION_COUNT = 30;

const globalForAutoBackup = globalThis as unknown as {
  __hesabyarAutoBackupRunning?: boolean;
};

export class BackupValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupValidationError';
  }
}

function getBackupsDir(): string {
  return path.resolve(process.cwd(), 'data', 'backups');
}

function ensureBackupsDir(): string {
  const dir = getBackupsDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function resolveSafeBackupFilePath(fileName: string): string {
  if (
    typeof fileName !== 'string' ||
    !/^[a-zA-Z0-9._-]+$/.test(fileName) ||
    path.basename(fileName) !== fileName
  ) {
    throw new BackupValidationError('نام فایل بکاپ نامعتبر است.');
  }
  const baseDir = getBackupsDir();
  const resolved = path.resolve(baseDir, fileName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new BackupValidationError('مسیر فایل بکاپ خارج از پوشه مجاز است.');
  }
  return resolved;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isNullablePositiveInt(value: unknown): value is number | null {
  return value === null || value === undefined || isPositiveInt(value);
}

const MARKETS: readonly MarketType[] = ['iran', 'global', 'crypto'];
const CURRENCIES: readonly QuoteCurrency[] = ['IRT', 'USD'];
const ASSET_STATUSES: readonly AssetStatus[] = ['active', 'partial_sold', 'sold'];
const INSTALLMENT_STATUSES: readonly InstallmentStatus[] = ['active', 'completed'];
const CHECK_DIRECTIONS: readonly CheckDirection[] = ['receivable', 'payable'];
const CHECK_STATUSES: readonly CheckStatus[] = ['pending', 'cleared', 'bounced'];
const BANK_ACCOUNT_TYPES: readonly BankAccountType[] = [
  'checking',
  'savings',
  'cash',
  'wallet',
];
const TX_DIRECTIONS: readonly AccountTransactionDirection[] = ['credit', 'debit'];
const TX_SOURCES: readonly AccountTransactionSourceType[] = [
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
];
const PERSONAL_DEBT_DIRECTIONS: readonly PersonalDebtDirection[] = [
  'receivable',
  'payable',
];
const PERSONAL_DEBT_STATUSES: readonly PersonalDebtStatus[] = [
  'open',
  'partial',
  'settled',
];
const RECURRING_KINDS: readonly RecurringKind[] = ['expense', 'income'];
const RECURRING_MODES: readonly RecurringMode[] = ['auto_record', 'reminder'];
const TODO_PRIORITIES: readonly TodoPriority[] = ['low', 'medium', 'high'];
const TODO_RECURRENCES: readonly TodoRecurrence[] = [
  'none',
  'daily',
  'weekly',
  'monthly',
];
const AUTO_FREQUENCIES: readonly AutoBackupFrequency[] = [
  'daily',
  'every_3_days',
  'weekly',
  'monthly',
];

export function isValidAutoBackupFrequency(
  value: unknown
): value is AutoBackupFrequency {
  return (
    typeof value === 'string' &&
    AUTO_FREQUENCIES.includes(value as AutoBackupFrequency)
  );
}

function computeStatsFromPayload(payload: AppBackupPayload): BackupStats {
  const d = payload.data;
  return {
    asset_categories: d.asset_categories.length,
    assets: d.assets.length,
    asset_sales: d.asset_sales.length,
    installments: d.installments.length,
    checks: d.checks.length,
    price_history: d.price_history.length,
    app_settings: d.app_settings.length,
    bank_accounts: d.bank_accounts?.length ?? 0,
    bank_transfers: d.bank_transfers?.length ?? 0,
    account_transactions: d.account_transactions?.length ?? 0,
    recurring_transactions: d.recurring_transactions?.length ?? 0,
    recurring_occurrences: d.recurring_occurrences?.length ?? 0,
    recurring_income_entries: d.recurring_income_entries?.length ?? 0,
    task_lists: d.task_lists?.length ?? 0,
    tasks: d.tasks?.length ?? 0,
    vault_entries: d.vault_entries?.length ?? 0,
    personal_debts: d.personal_debts?.length ?? 0,
    personal_debt_payments: d.personal_debt_payments?.length ?? 0,
  };
}

function sumBackupStats(stats: BackupStats): number {
  return Object.values(stats).reduce((sum, n) => sum + n, 0);
}

export function validateBackupPayload(raw: unknown): AppBackupPayload {
  if (!isPlainObject(raw)) {
    throw new BackupValidationError('فرمت فایل بکاپ نامعتبر است.');
  }

  if (raw.app !== 'hesabyar' || (raw.version !== 1 && raw.version !== 2)) {
    throw new BackupValidationError(
      'این فایل متعلق به نسخه پشتیبانی‌شده حساب‌یار نیست.'
    );
  }

  const version = raw.version;

  if (!isNonEmptyString(raw.exported_at)) {
    throw new BackupValidationError('تاریخ ایجاد بکاپ در فایل معتبر نیست.');
  }

  if (!isPlainObject(raw.data)) {
    throw new BackupValidationError('بخش داده‌ها (data) در فایل بکاپ یافت نشد.');
  }

  const d = raw.data;
  const requiredArrays = [
    'asset_categories',
    'assets',
    'asset_sales',
    'installments',
    'checks',
    'price_history',
    'app_settings',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(d[key])) {
      throw new BackupValidationError(
        `جدول «${key}» در فایل بکاپ وجود ندارد یا نامعتبر است.`
      );
    }
  }

  const categoryIds = new Set<number>();
  const categorySlugs = new Set<string>();
  const categories: AssetCategory[] = [];

  for (const item of d.asset_categories as unknown[]) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError('ساختار یکی از دسته‌بندی‌ها نامعتبر است.');
    }
    if (
      !isPositiveInt(item.id) ||
      !isNonEmptyString(item.slug) ||
      !isNonEmptyString(item.name) ||
      !MARKETS.includes(item.market as MarketType) ||
      !isNonEmptyString(item.unit) ||
      !CURRENCIES.includes(item.quote_currency as QuoteCurrency) ||
      !isNullableString(item.symbol_code ?? null) ||
      (item.is_default !== 0 && item.is_default !== 1) ||
      !isNonEmptyString(item.created_at)
    ) {
      throw new BackupValidationError('اطلاعات یکی از دسته‌بندی‌ها کامل یا معتبر نیست.');
    }
    if (categoryIds.has(item.id) || categorySlugs.has(item.slug)) {
      throw new BackupValidationError('شناسه یا کد تکراری در دسته‌بندی‌ها وجود دارد.');
    }
    categoryIds.add(item.id);
    categorySlugs.add(item.slug);
    categories.push({
      id: item.id,
      slug: item.slug,
      name: item.name,
      market: item.market as MarketType,
      unit: item.unit,
      quote_currency: item.quote_currency as QuoteCurrency,
      symbol_code:
        item.symbol_code === undefined ? null : (item.symbol_code as string | null),
      is_default: item.is_default,
      created_at: item.created_at,
    });
  }

  const assetIds = new Set<number>();
  const assets: BackupAssetRow[] = [];

  for (const item of d.assets as unknown[]) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError('ساختار یکی از دارایی‌ها نامعتبر است.');
    }
    if (
      !isPositiveInt(item.id) ||
      !isPositiveInt(item.category_id) ||
      !categoryIds.has(item.category_id) ||
      typeof item.title !== 'string' ||
      !isFiniteNumber(item.quantity) ||
      item.quantity <= 0 ||
      !isFiniteNumber(item.buy_price_per_unit) ||
      item.buy_price_per_unit < 0 ||
      !CURRENCIES.includes(item.buy_currency as QuoteCurrency) ||
      !isNonEmptyString(item.buy_date) ||
      !isNullableString(item.notes ?? null) ||
      !ASSET_STATUSES.includes(item.status as AssetStatus) ||
      !isNonEmptyString(item.created_at) ||
      !isNonEmptyString(item.updated_at)
    ) {
      throw new BackupValidationError('اطلاعات یکی از دارایی‌ها نامعتبر است.');
    }
    if (assetIds.has(item.id)) {
      throw new BackupValidationError('شناسه تکراری در دارایی‌ها وجود دارد.');
    }
    assetIds.add(item.id);
    assets.push({
      id: item.id,
      category_id: item.category_id,
      title: item.title,
      quantity: item.quantity,
      buy_price_per_unit: item.buy_price_per_unit,
      buy_currency: item.buy_currency as QuoteCurrency,
      buy_date: item.buy_date,
      notes: item.notes === undefined ? null : (item.notes as string | null),
      status: item.status as AssetStatus,
      created_at: item.created_at,
      updated_at: item.updated_at,
    });
  }

  const saleIds = new Set<number>();
  const assetSales: BackupAssetSaleRow[] = [];

  for (const item of d.asset_sales as unknown[]) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError('ساختار یکی از رکوردهای فروش نامعتبر است.');
    }
    if (
      !isPositiveInt(item.id) ||
      !isPositiveInt(item.asset_id) ||
      !assetIds.has(item.asset_id) ||
      !isFiniteNumber(item.sold_quantity) ||
      item.sold_quantity <= 0 ||
      !isFiniteNumber(item.sell_price_per_unit) ||
      item.sell_price_per_unit < 0 ||
      !CURRENCIES.includes(item.sell_currency as QuoteCurrency) ||
      !isNonEmptyString(item.sell_date) ||
      !isNullableString(item.notes ?? null) ||
      !isNonEmptyString(item.created_at)
    ) {
      throw new BackupValidationError('اطلاعات یکی از رکوردهای فروش نامعتبر است.');
    }
    if (saleIds.has(item.id)) {
      throw new BackupValidationError('شناسه تکراری در فروش‌ها وجود دارد.');
    }
    saleIds.add(item.id);
    assetSales.push({
      id: item.id,
      asset_id: item.asset_id,
      sold_quantity: item.sold_quantity,
      sell_price_per_unit: item.sell_price_per_unit,
      sell_currency: item.sell_currency as QuoteCurrency,
      sell_date: item.sell_date,
      notes: item.notes === undefined ? null : (item.notes as string | null),
      created_at: item.created_at,
    });
  }

  const installmentIds = new Set<number>();
  const installments: BackupInstallmentRow[] = [];

  for (const item of d.installments as unknown[]) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError('ساختار یکی از اقساط نامعتبر است.');
    }
    if (
      !isPositiveInt(item.id) ||
      !isNonEmptyString(item.title) ||
      !isFiniteNumber(item.amount_per_installment) ||
      item.amount_per_installment <= 0 ||
      !isPositiveInt(item.total_count) ||
      !isNonNegativeInt(item.paid_count) ||
      !isNonEmptyString(item.next_due_date) ||
      !isFiniteNumber(item.interval_days) ||
      item.interval_days <= 0 ||
      !INSTALLMENT_STATUSES.includes(item.status as InstallmentStatus) ||
      !isNullableString(item.notes ?? null) ||
      !isNonEmptyString(item.created_at)
    ) {
      throw new BackupValidationError('اطلاعات یکی از اقساط نامعتبر است.');
    }
    if (installmentIds.has(item.id)) {
      throw new BackupValidationError('شناسه تکراری در اقساط وجود دارد.');
    }
    installmentIds.add(item.id);
    installments.push({
      id: item.id,
      title: item.title,
      amount_per_installment: item.amount_per_installment,
      total_count: item.total_count,
      paid_count: item.paid_count,
      next_due_date: item.next_due_date,
      interval_days: item.interval_days,
      status: item.status as InstallmentStatus,
      notes: item.notes === undefined ? null : (item.notes as string | null),
      created_at: item.created_at,
    });
  }

  const checkIds = new Set<number>();
  const checks: BackupCheckRow[] = [];

  for (const item of d.checks as unknown[]) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError('ساختار یکی از چک‌ها نامعتبر است.');
    }
    if (
      !isPositiveInt(item.id) ||
      !CHECK_DIRECTIONS.includes(item.direction as CheckDirection) ||
      !isFiniteNumber(item.amount) ||
      item.amount <= 0 ||
      !isNonEmptyString(item.due_date) ||
      !isNonEmptyString(item.counterparty) ||
      !isNullableString(item.check_number ?? null) ||
      !CHECK_STATUSES.includes(item.status as CheckStatus) ||
      !isNullableString(item.notes ?? null) ||
      !isNonEmptyString(item.created_at)
    ) {
      throw new BackupValidationError('اطلاعات یکی از چک‌ها نامعتبر است.');
    }
    if (checkIds.has(item.id)) {
      throw new BackupValidationError('شناسه تکراری در چک‌ها وجود دارد.');
    }
    checkIds.add(item.id);
    checks.push({
      id: item.id,
      direction: item.direction as CheckDirection,
      amount: item.amount,
      due_date: item.due_date,
      counterparty: item.counterparty,
      check_number:
        item.check_number === undefined
          ? null
          : (item.check_number as string | null),
      status: item.status as CheckStatus,
      notes: item.notes === undefined ? null : (item.notes as string | null),
      created_at: item.created_at,
    });
  }

  const priceIds = new Set<number>();
  const priceHistory: BackupPriceHistoryRow[] = [];

  for (const item of d.price_history as unknown[]) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError(
        'ساختار یکی از رکوردهای تاریخچه قیمت نامعتبر است.'
      );
    }
    const priceUsdValid =
      item.price_usd === null ||
      item.price_usd === undefined ||
      isFiniteNumber(item.price_usd);

    if (
      !isPositiveInt(item.id) ||
      !isPositiveInt(item.category_id) ||
      !categoryIds.has(item.category_id) ||
      !isFiniteNumber(item.price_irt) ||
      item.price_irt < 0 ||
      !priceUsdValid ||
      !isNonEmptyString(item.source) ||
      !isNonEmptyString(item.recorded_at) ||
      !isNonEmptyString(item.recorded_date)
    ) {
      throw new BackupValidationError(
        'اطلاعات یکی از رکوردهای تاریخچه قیمت نامعتبر است.'
      );
    }
    if (priceIds.has(item.id)) {
      throw new BackupValidationError('شناسه تکراری در تاریخچه قیمت وجود دارد.');
    }
    priceIds.add(item.id);
    priceHistory.push({
      id: item.id,
      category_id: item.category_id,
      price_irt: item.price_irt,
      price_usd:
        item.price_usd === undefined ? null : (item.price_usd as number | null),
      source: item.source,
      recorded_at: item.recorded_at,
      recorded_date: item.recorded_date,
    });
  }

  const settingKeys = new Set<string>();
  const appSettings: BackupSettingRow[] = [];

  for (const item of d.app_settings as unknown[]) {
    if (!isPlainObject(item)) {
      throw new BackupValidationError(
        'ساختار تنظیمات برنامه در فایل بکاپ نامعتبر است.'
      );
    }
    if (!isNonEmptyString(item.key) || typeof item.value !== 'string') {
      throw new BackupValidationError(
        'مقدار یکی از تنظیمات در فایل بکاپ نامعتبر است.'
      );
    }
    if (item.key === AUTO_BACKUP_CONFIG_KEY) {
      continue;
    }
    if (settingKeys.has(item.key)) {
      throw new BackupValidationError('کلید تکراری در تنظیمات بکاپ وجود دارد.');
    }
    settingKeys.add(item.key);
    appSettings.push({
      key: item.key,
      value: item.value,
    });
  }

  // Optional v2 collections
  const bankAccountIds = new Set<number>();
  const bankAccounts: BackupBankAccountRow[] = [];
  if (d.bank_accounts !== undefined) {
    if (!Array.isArray(d.bank_accounts)) {
      throw new BackupValidationError('جدول حساب‌های بانکی در بکاپ نامعتبر است.');
    }
    for (const item of d.bank_accounts as unknown[]) {
      if (!isPlainObject(item)) {
        throw new BackupValidationError('ساختار یکی از حساب‌های بانکی نامعتبر است.');
      }
      if (
        !isPositiveInt(item.id) ||
        !isNonEmptyString(item.title) ||
        !isNonEmptyString(item.bank_name) ||
        !BANK_ACCOUNT_TYPES.includes(item.account_type as BankAccountType) ||
        !isNullableString(item.card_last4 ?? null) ||
        !isFiniteNumber(item.balance_irt) ||
        !isNonEmptyString(item.color) ||
        (item.is_default !== 0 && item.is_default !== 1) ||
        (item.is_active !== 0 && item.is_active !== 1) ||
        !isNullableString(item.notes ?? null) ||
        !isNonEmptyString(item.created_at) ||
        !isNonEmptyString(item.updated_at)
      ) {
        throw new BackupValidationError('اطلاعات یکی از حساب‌های بانکی نامعتبر است.');
      }
      if (bankAccountIds.has(item.id)) {
        throw new BackupValidationError('شناسه تکراری در حساب‌های بانکی وجود دارد.');
      }
      bankAccountIds.add(item.id);
      bankAccounts.push({
        id: item.id,
        title: item.title,
        bank_name: item.bank_name,
        account_type: item.account_type as BankAccountType,
        card_last4:
          item.card_last4 === undefined ? null : (item.card_last4 as string | null),
        balance_irt: item.balance_irt,
        color: item.color,
        is_default: item.is_default,
        is_active: item.is_active,
        notes: item.notes === undefined ? null : (item.notes as string | null),
        created_at: item.created_at,
        updated_at: item.updated_at,
      });
    }
  }

  const bankTransfers: BackupBankTransferRow[] = [];
  if (d.bank_transfers !== undefined) {
    if (!Array.isArray(d.bank_transfers)) {
      throw new BackupValidationError('جدول انتقال‌های بانکی در بکاپ نامعتبر است.');
    }
    const transferIds = new Set<number>();
    for (const item of d.bank_transfers as unknown[]) {
      if (!isPlainObject(item)) {
        throw new BackupValidationError('ساختار یکی از انتقال‌های بانکی نامعتبر است.');
      }
      if (
        !isPositiveInt(item.id) ||
        !isPositiveInt(item.from_account_id) ||
        !bankAccountIds.has(item.from_account_id) ||
        !isPositiveInt(item.to_account_id) ||
        !bankAccountIds.has(item.to_account_id) ||
        !isFiniteNumber(item.amount_irt) ||
        item.amount_irt <= 0 ||
        !isFiniteNumber(item.fee_irt) ||
        item.fee_irt < 0 ||
        !isNonEmptyString(item.transfer_date) ||
        !isNullableString(item.notes ?? null) ||
        !isNonEmptyString(item.created_at)
      ) {
        throw new BackupValidationError('اطلاعات یکی از انتقال‌های بانکی نامعتبر است.');
      }
      if (transferIds.has(item.id)) {
        throw new BackupValidationError('شناسه تکراری در انتقال‌های بانکی وجود دارد.');
      }
      transferIds.add(item.id);
      bankTransfers.push({
        id: item.id,
        from_account_id: item.from_account_id,
        to_account_id: item.to_account_id,
        amount_irt: item.amount_irt,
        fee_irt: item.fee_irt,
        transfer_date: item.transfer_date,
        notes: item.notes === undefined ? null : (item.notes as string | null),
        created_at: item.created_at,
      });
    }
  }

  const accountTransactions: BackupAccountTransactionRow[] = [];
  if (d.account_transactions !== undefined) {
    if (!Array.isArray(d.account_transactions)) {
      throw new BackupValidationError('جدول تراکنش‌های حساب بانکی نامعتبر است.');
    }
    const txIds = new Set<number>();
    for (const item of d.account_transactions as unknown[]) {
      if (!isPlainObject(item)) {
        throw new BackupValidationError('ساختار یکی از تراکنش‌های حساب نامعتبر است.');
      }
      if (
        !isPositiveInt(item.id) ||
        !isPositiveInt(item.account_id) ||
        !bankAccountIds.has(item.account_id) ||
        !TX_DIRECTIONS.includes(item.direction as AccountTransactionDirection) ||
        !isFiniteNumber(item.amount_irt) ||
        item.amount_irt <= 0 ||
        !isFiniteNumber(item.balance_after_irt) ||
        !TX_SOURCES.includes(item.source_type as AccountTransactionSourceType) ||
        !isNullableString(item.source_ref_id ?? null) ||
        !isNonEmptyString(item.title) ||
        !isNonEmptyString(item.tx_date) ||
        !isNullableString(item.notes ?? null) ||
        !isNonEmptyString(item.created_at)
      ) {
        throw new BackupValidationError('اطلاعات یکی از تراکنش‌های حساب نامعتبر است.');
      }
      if (txIds.has(item.id)) {
        throw new BackupValidationError('شناسه تکراری در تراکنش‌های حساب وجود دارد.');
      }
      txIds.add(item.id);
      accountTransactions.push({
        id: item.id,
        account_id: item.account_id,
        direction: item.direction as AccountTransactionDirection,
        amount_irt: item.amount_irt,
        balance_after_irt: item.balance_after_irt,
        source_type: item.source_type as AccountTransactionSourceType,
        source_ref_id:
          item.source_ref_id === undefined
            ? null
            : (item.source_ref_id as string | null),
        title: item.title,
        tx_date: item.tx_date,
        notes: item.notes === undefined ? null : (item.notes as string | null),
        created_at: item.created_at,
      });
    }
  }

  const recurringIds = new Set<number>();
  const recurringTransactions: BackupRecurringTransactionRow[] = [];
  if (d.recurring_transactions !== undefined) {
    if (!Array.isArray(d.recurring_transactions)) {
      throw new BackupValidationError('جدول تراکنش‌های تکراری نامعتبر است.');
    }
    for (const item of d.recurring_transactions as unknown[]) {
      if (!isPlainObject(item)) {
        throw new BackupValidationError('ساختار یکی از تراکنش‌های تکراری نامعتبر است.');
      }
      if (
        !isPositiveInt(item.id) ||
        !RECURRING_KINDS.includes(item.kind as RecurringKind) ||
        !isNonEmptyString(item.title) ||
        !isNonEmptyString(item.category) ||
        !isFiniteNumber(item.amount_irt) ||
        item.amount_irt <= 0 ||
        !RECURRING_MODES.includes(item.mode as RecurringMode) ||
        !isPositiveInt(item.jalali_day) ||
        item.jalali_day > 31 ||
        !isNonEmptyString(item.start_date) ||
        !isNonEmptyString(item.next_due_date) ||
        !isNullableString(item.last_processed_month ?? null) ||
        !isNullableString(item.last_processed_date ?? null) ||
        (item.is_active !== 0 && item.is_active !== 1) ||
        !isNullablePositiveInt(item.account_id ?? null) ||
        !isNullableString(item.notes ?? null) ||
        !isNonEmptyString(item.created_at) ||
        !isNonEmptyString(item.updated_at)
      ) {
        throw new BackupValidationError('اطلاعات یکی از تراکنش‌های تکراری نامعتبر است.');
      }
      if (recurringIds.has(item.id)) {
        throw new BackupValidationError('شناسه تکراری در تراکنش‌های تکراری وجود دارد.');
      }
      recurringIds.add(item.id);
      recurringTransactions.push({
        id: item.id,
        kind: item.kind as RecurringKind,
        title: item.title,
        category: item.category,
        amount_irt: item.amount_irt,
        mode: item.mode as RecurringMode,
        jalali_day: item.jalali_day,
        start_date: item.start_date,
        next_due_date: item.next_due_date,
        last_processed_month:
          item.last_processed_month === undefined
            ? null
            : (item.last_processed_month as string | null),
        last_processed_date:
          item.last_processed_date === undefined
            ? null
            : (item.last_processed_date as string | null),
        is_active: item.is_active,
        account_id:
          typeof item.account_id === 'number' &&
          bankAccountIds.has(item.account_id)
            ? item.account_id
            : null,
        notes: item.notes === undefined ? null : (item.notes as string | null),
        created_at: item.created_at,
        updated_at: item.updated_at,
      });
    }
  }

  const recurringOccurrences: BackupRecurringOccurrenceRow[] = [];
  if (d.recurring_occurrences !== undefined) {
    if (!Array.isArray(d.recurring_occurrences)) {
      throw new BackupValidationError('جدول تاریخچه تراکنش‌های تکراری نامعتبر است.');
    }
    const occIds = new Set<number>();
    for (const item of d.recurring_occurrences as unknown[]) {
      if (!isPlainObject(item)) {
        throw new BackupValidationError('ساختار یکی از رخدادهای تکراری نامعتبر است.');
      }
      if (
        !isPositiveInt(item.id) ||
        !isPositiveInt(item.recurring_id) ||
        !recurringIds.has(item.recurring_id) ||
        !isNonEmptyString(item.cycle_month_key) ||
        !isNonEmptyString(item.due_date) ||
        (item.action !== 'recorded' && item.action !== 'skipped') ||
        !isFiniteNumber(item.recorded_amount_irt) ||
        !isNullableString(item.recorded_date ?? null) ||
        !isNullableString(item.target_record_id ?? null) ||
        !isNullableString(item.notes ?? null) ||
        !isNonEmptyString(item.created_at)
      ) {
        throw new BackupValidationError('اطلاعات یکی از رخدادهای تکراری نامعتبر است.');
      }
      if (occIds.has(item.id)) {
        throw new BackupValidationError('شناسه تکراری در رخدادهای تکراری وجود دارد.');
      }
      occIds.add(item.id);
      recurringOccurrences.push({
        id: item.id,
        recurring_id: item.recurring_id,
        cycle_month_key: item.cycle_month_key,
        due_date: item.due_date,
        action: item.action,
        recorded_amount_irt: item.recorded_amount_irt,
        recorded_date:
          item.recorded_date === undefined
            ? null
            : (item.recorded_date as string | null),
        target_record_id:
          item.target_record_id === undefined
            ? null
            : (item.target_record_id as string | null),
        notes: item.notes === undefined ? null : (item.notes as string | null),
        created_at: item.created_at,
      });
    }
  }

  const recurringIncomeEntries: BackupRecurringIncomeEntryRow[] = [];
  if (d.recurring_income_entries !== undefined) {
    if (!Array.isArray(d.recurring_income_entries)) {
      throw new BackupValidationError('جدول درآمدهای متفرقه نامعتبر است.');
    }
    const incIds = new Set<string>();
    for (const item of d.recurring_income_entries as unknown[]) {
      if (!isPlainObject(item)) {
        throw new BackupValidationError('ساختار یکی از رکوردهای درآمد نامعتبر است.');
      }
      if (
        !isNonEmptyString(item.id) ||
        !isNullablePositiveInt(item.recurring_id ?? null) ||
        !isNonEmptyString(item.title) ||
        !isNonEmptyString(item.category) ||
        !isFiniteNumber(item.amount_irt) ||
        item.amount_irt <= 0 ||
        !isNonEmptyString(item.income_date) ||
        !isNonEmptyString(item.month_key) ||
        !isNullablePositiveInt(item.account_id ?? null) ||
        !isNullableString(item.notes ?? null) ||
        !isNonEmptyString(item.created_at)
      ) {
        throw new BackupValidationError('اطلاعات یکی از رکوردهای درآمد نامعتبر است.');
      }
      if (incIds.has(item.id)) {
        throw new BackupValidationError('شناسه تکراری در درآمدها وجود دارد.');
      }
      incIds.add(item.id);
      recurringIncomeEntries.push({
        id: item.id,
        recurring_id:
          typeof item.recurring_id === 'number' &&
          recurringIds.has(item.recurring_id)
            ? item.recurring_id
            : null,
        title: item.title,
        category: item.category,
        amount_irt: item.amount_irt,
        income_date: item.income_date,
        month_key: item.month_key,
        account_id:
          typeof item.account_id === 'number' &&
          bankAccountIds.has(item.account_id)
            ? item.account_id
            : null,
        notes: item.notes === undefined ? null : (item.notes as string | null),
        created_at: item.created_at,
      });
    }
  }

  const taskListIds = new Set<number>();
  const taskLists: BackupTaskListRow[] = [];
  if (d.task_lists !== undefined) {
    if (!Array.isArray(d.task_lists)) {
      throw new BackupValidationError('جدول لیست کارها نامعتبر است.');
    }
    for (const item of d.task_lists as unknown[]) {
      if (!isPlainObject(item)) {
        throw new BackupValidationError('ساختار یکی از لیست‌های کار نامعتبر است.');
      }
      if (
        !isPositiveInt(item.id) ||
        !isNonEmptyString(item.title) ||
        !isNonEmptyString(item.color) ||
        (item.is_default !== 0 && item.is_default !== 1) ||
        !isFiniteNumber(item.sort_order) ||
        !isNonEmptyString(item.created_at)
      ) {
        throw new BackupValidationError('اطلاعات یکی از لیست‌های کار نامعتبر است.');
      }
      if (taskListIds.has(item.id)) {
        throw new BackupValidationError('شناسه تکراری در لیست‌های کار وجود دارد.');
      }
      taskListIds.add(item.id);
      taskLists.push({
        id: item.id,
        title: item.title,
        color: item.color,
        is_default: item.is_default,
        sort_order: item.sort_order,
        created_at: item.created_at,
      });
    }
  }

  const taskIds = new Set<number>();
  const tasks: BackupTaskRow[] = [];
  if (d.tasks !== undefined) {
    if (!Array.isArray(d.tasks)) {
      throw new BackupValidationError('جدول کارها در بکاپ نامعتبر است.');
    }
    for (const item of d.tasks as unknown[]) {
      if (!isPlainObject(item)) {
        throw new BackupValidationError('ساختار یکی از کارها نامعتبر است.');
      }
      if (
        !isPositiveInt(item.id) ||
        !isPositiveInt(item.list_id) ||
        !taskListIds.has(item.list_id) ||
        !isNullablePositiveInt(item.parent_id ?? null) ||
        !isNonEmptyString(item.title) ||
        !isNullableString(item.notes ?? null) ||
        !isNullableString(item.due_date ?? null) ||
        !isNullableString(item.due_time ?? null) ||
        (item.is_starred !== 0 && item.is_starred !== 1) ||
        (item.is_completed !== 0 && item.is_completed !== 1) ||
        !isNullableString(item.completed_at ?? null) ||
        !TODO_PRIORITIES.includes(item.priority as TodoPriority) ||
        !TODO_RECURRENCES.includes(item.recurrence as TodoRecurrence) ||
        !isFiniteNumber(item.sort_order) ||
        !isNonEmptyString(item.created_at) ||
        !isNonEmptyString(item.updated_at)
      ) {
        throw new BackupValidationError('اطلاعات یکی از کارها در بکاپ نامعتبر است.');
      }
      if (taskIds.has(item.id)) {
        throw new BackupValidationError('شناسه تکراری در کارها وجود دارد.');
      }
      taskIds.add(item.id);
      tasks.push({
        id: item.id,
        list_id: item.list_id,
        parent_id:
          item.parent_id === undefined ? null : (item.parent_id as number | null),
        title: item.title,
        notes: item.notes === undefined ? null : (item.notes as string | null),
        due_date:
          item.due_date === undefined ? null : (item.due_date as string | null),
        due_time:
          item.due_time === undefined ? null : (item.due_time as string | null),
        is_starred: item.is_starred,
        is_completed: item.is_completed,
        completed_at:
          item.completed_at === undefined
            ? null
            : (item.completed_at as string | null),
        priority: item.priority as TodoPriority,
        recurrence: item.recurrence as TodoRecurrence,
        sort_order: item.sort_order,
        created_at: item.created_at,
        updated_at: item.updated_at,
      });
    }
  }

  const vaultIds = new Set<number>();
  const vaultEntries: BackupVaultEntryRow[] = [];
  if (d.vault_entries !== undefined) {
    if (!Array.isArray(d.vault_entries)) {
      throw new BackupValidationError('جدول گاوصندوق رمزها نامعتبر است.');
    }
    for (const item of d.vault_entries as unknown[]) {
      if (!isPlainObject(item)) {
        throw new BackupValidationError('ساختار یکی از رکوردهای گاوصندوق نامعتبر است.');
      }
      if (
        !isPositiveInt(item.id) ||
        !isNonEmptyString(item.title) ||
        !isNonEmptyString(item.category) ||
        !isNullableString(item.service_name ?? null) ||
        !isNullableString(item.url ?? null) ||
        !isNullableString(item.username ?? null) ||
        !isNullableString(item.secret_password ?? null) ||
        !isNullableString(item.pin_code ?? null) ||
        !isNullableString(item.card_number ?? null) ||
        !isNullableString(item.iban ?? null) ||
        !isNullableString(item.account_number ?? null) ||
        !isNullableString(item.cvv2 ?? null) ||
        !isNullableString(item.expiry_date ?? null) ||
        !isNullableString(item.recovery_codes ?? null) ||
        !isNullableString(item.backup_contact ?? null) ||
        !isNullableString(item.custom_fields ?? null) ||
        !isNullableString(item.notes ?? null) ||
        (item.is_favorite !== 0 && item.is_favorite !== 1) ||
        !isFiniteNumber(item.sort_order) ||
        !isNonEmptyString(item.created_at) ||
        !isNonEmptyString(item.updated_at)
      ) {
        throw new BackupValidationError('اطلاعات یکی از رکوردهای گاوصندوق نامعتبر است.');
      }
      if (vaultIds.has(item.id)) {
        throw new BackupValidationError('شناسه تکراری در گاوصندوق رمزها وجود دارد.');
      }
      vaultIds.add(item.id);
      vaultEntries.push({
        id: item.id,
        title: item.title,
        category: item.category,
        service_name:
          item.service_name === undefined ? null : (item.service_name as string | null),
        url: item.url === undefined ? null : (item.url as string | null),
        username:
          item.username === undefined ? null : (item.username as string | null),
        secret_password:
          item.secret_password === undefined
            ? null
            : (item.secret_password as string | null),
        pin_code:
          item.pin_code === undefined ? null : (item.pin_code as string | null),
        card_number:
          item.card_number === undefined ? null : (item.card_number as string | null),
        iban: item.iban === undefined ? null : (item.iban as string | null),
        account_number:
          item.account_number === undefined
            ? null
            : (item.account_number as string | null),
        cvv2: item.cvv2 === undefined ? null : (item.cvv2 as string | null),
        expiry_date:
          item.expiry_date === undefined ? null : (item.expiry_date as string | null),
        recovery_codes:
          item.recovery_codes === undefined
            ? null
            : (item.recovery_codes as string | null),
        backup_contact:
          item.backup_contact === undefined
            ? null
            : (item.backup_contact as string | null),
        custom_fields:
          item.custom_fields === undefined
            ? null
            : (item.custom_fields as string | null),
        notes: item.notes === undefined ? null : (item.notes as string | null),
        is_favorite: item.is_favorite,
        sort_order: item.sort_order,
        created_at: item.created_at,
        updated_at: item.updated_at,
      });
    }
  }

  const personalDebtIds = new Set<number>();
  const personalDebts: BackupPersonalDebtRow[] = [];
  if (d.personal_debts !== undefined) {
    if (!Array.isArray(d.personal_debts)) {
      throw new BackupValidationError('جدول طلب و بدهی‌های شخصی نامعتبر است.');
    }
    for (const item of d.personal_debts as unknown[]) {
      if (!isPlainObject(item)) {
        throw new BackupValidationError('ساختار یکی از رکوردهای طلب و بدهی شخصی نامعتبر است.');
      }
      if (
        !isPositiveInt(item.id) ||
        !PERSONAL_DEBT_DIRECTIONS.includes(item.direction as PersonalDebtDirection) ||
        !isNonEmptyString(item.counterparty) ||
        !isNonEmptyString(item.title) ||
        !isFiniteNumber(item.original_amount_irt) ||
        item.original_amount_irt <= 0 ||
        !isFiniteNumber(item.paid_amount_irt) ||
        item.paid_amount_irt < 0 ||
        !isNonEmptyString(item.debt_date) ||
        !isNullableString(item.due_date ?? null) ||
        !PERSONAL_DEBT_STATUSES.includes(item.status as PersonalDebtStatus) ||
        !isNullablePositiveInt(item.initial_account_id ?? null) ||
        !isNullableString(item.notes ?? null) ||
        !isNonEmptyString(item.created_at) ||
        !isNonEmptyString(item.updated_at)
      ) {
        throw new BackupValidationError('اطلاعات یکی از رکوردهای طلب و بدهی شخصی نامعتبر است.');
      }
      if (personalDebtIds.has(item.id)) {
        throw new BackupValidationError('شناسه تکراری در طلب و بدهی‌های شخصی وجود دارد.');
      }
      personalDebtIds.add(item.id);
      personalDebts.push({
        id: item.id,
        direction: item.direction as PersonalDebtDirection,
        counterparty: item.counterparty,
        title: item.title,
        original_amount_irt: item.original_amount_irt,
        paid_amount_irt: item.paid_amount_irt,
        debt_date: item.debt_date,
        due_date:
          item.due_date === undefined ? null : (item.due_date as string | null),
        status: item.status as PersonalDebtStatus,
        initial_account_id:
          typeof item.initial_account_id === 'number' &&
          bankAccountIds.has(item.initial_account_id)
            ? item.initial_account_id
            : null,
        notes: item.notes === undefined ? null : (item.notes as string | null),
        created_at: item.created_at,
        updated_at: item.updated_at,
      });
    }
  }

  const personalDebtPayments: BackupPersonalDebtPaymentRow[] = [];
  if (d.personal_debt_payments !== undefined) {
    if (!Array.isArray(d.personal_debt_payments)) {
      throw new BackupValidationError('جدول پرداخت‌های طلب و بدهی شخصی نامعتبر است.');
    }
    const paymentIds = new Set<number>();
    for (const item of d.personal_debt_payments as unknown[]) {
      if (!isPlainObject(item)) {
        throw new BackupValidationError('ساختار یکی از پرداخت‌های طلب و بدهی نامعتبر است.');
      }
      if (
        !isPositiveInt(item.id) ||
        !isPositiveInt(item.debt_id) ||
        !personalDebtIds.has(item.debt_id) ||
        !isFiniteNumber(item.amount_irt) ||
        item.amount_irt <= 0 ||
        !isNonEmptyString(item.payment_date) ||
        !isNullablePositiveInt(item.account_id ?? null) ||
        !isNullableString(item.notes ?? null) ||
        !isNonEmptyString(item.created_at)
      ) {
        throw new BackupValidationError('اطلاعات یکی از پرداخت‌های طلب و بدهی نامعتبر است.');
      }
      if (paymentIds.has(item.id)) {
        throw new BackupValidationError('شناسه تکراری در پرداخت‌های طلب و بدهی وجود دارد.');
      }
      paymentIds.add(item.id);
      personalDebtPayments.push({
        id: item.id,
        debt_id: item.debt_id,
        amount_irt: item.amount_irt,
        payment_date: item.payment_date,
        account_id:
          typeof item.account_id === 'number' &&
          bankAccountIds.has(item.account_id)
            ? item.account_id
            : null,
        notes: item.notes === undefined ? null : (item.notes as string | null),
        created_at: item.created_at,
      });
    }
  }

  const includesVault =
    typeof raw.includes_vault === 'boolean'
      ? raw.includes_vault
      : vaultEntries.length > 0;

  return {
    app: 'hesabyar',
    version,
    exported_at: raw.exported_at,
    includes_vault: includesVault,
    data: {
      asset_categories: categories,
      assets,
      asset_sales: assetSales,
      installments,
      checks,
      price_history: priceHistory,
      app_settings: appSettings,
      ...(d.bank_accounts !== undefined ? { bank_accounts: bankAccounts } : {}),
      ...(d.bank_transfers !== undefined ? { bank_transfers: bankTransfers } : {}),
      ...(d.account_transactions !== undefined
        ? { account_transactions: accountTransactions }
        : {}),
      ...(d.recurring_transactions !== undefined
        ? { recurring_transactions: recurringTransactions }
        : {}),
      ...(d.recurring_occurrences !== undefined
        ? { recurring_occurrences: recurringOccurrences }
        : {}),
      ...(d.recurring_income_entries !== undefined
        ? { recurring_income_entries: recurringIncomeEntries }
        : {}),
      ...(d.task_lists !== undefined ? { task_lists: taskLists } : {}),
      ...(d.tasks !== undefined ? { tasks } : {}),
      ...(d.vault_entries !== undefined ? { vault_entries: vaultEntries } : {}),
      ...(d.personal_debts !== undefined ? { personal_debts: personalDebts } : {}),
      ...(d.personal_debt_payments !== undefined
        ? { personal_debt_payments: personalDebtPayments }
        : {}),
    },
  };
}

export function inspectBackupPayload(rawPayload: unknown): {
  version: 1 | 2;
  exported_at: string;
  includes_vault: boolean;
  counts: BackupStats;
} {
  const validated = validateBackupPayload(rawPayload);
  return {
    version: validated.version,
    exported_at: validated.exported_at,
    includes_vault: Boolean(validated.includes_vault),
    counts: computeStatsFromPayload(validated),
  };
}

export function getBackupStats(): BackupStats {
  const db = getDb();
  const count = (table: string) =>
    (db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as { cnt: number }).cnt;

  return {
    asset_categories: count('asset_categories'),
    assets: count('assets'),
    asset_sales: count('asset_sales'),
    installments: count('installments'),
    checks: count('checks'),
    price_history: count('price_history'),
    app_settings: count('app_settings'),
    bank_accounts: count('bank_accounts'),
    bank_transfers: count('bank_transfers'),
    account_transactions: count('account_transactions'),
    recurring_transactions: count('recurring_transactions'),
    recurring_occurrences: count('recurring_occurrences'),
    recurring_income_entries: count('recurring_income_entries'),
    task_lists: count('task_lists'),
    tasks: count('tasks'),
    vault_entries: count('vault_entries'),
    personal_debts: count('personal_debts'),
    personal_debt_payments: count('personal_debt_payments'),
  };
}

export function exportFullBackup(options?: {
  includeVault?: boolean;
}): AppBackupPayload {
  const includeVault = options?.includeVault ?? false;
  const db = getDb();

  const readSnapshot = db.transaction((): AppBackupPayload => {
    const asset_categories = db
      .prepare('SELECT * FROM asset_categories ORDER BY id ASC')
      .all() as AssetCategory[];
    const assets = db
      .prepare('SELECT * FROM assets ORDER BY id ASC')
      .all() as BackupAssetRow[];
    const asset_sales = db
      .prepare('SELECT * FROM asset_sales ORDER BY id ASC')
      .all() as BackupAssetSaleRow[];
    const installments = db
      .prepare('SELECT * FROM installments ORDER BY id ASC')
      .all() as BackupInstallmentRow[];
    const checks = db
      .prepare('SELECT * FROM checks ORDER BY id ASC')
      .all() as BackupCheckRow[];
    const price_history = db
      .prepare('SELECT * FROM price_history ORDER BY id ASC')
      .all() as BackupPriceHistoryRow[];
    const app_settings = db
      .prepare('SELECT key, value FROM app_settings WHERE key != ? ORDER BY key ASC')
      .all(AUTO_BACKUP_CONFIG_KEY) as BackupSettingRow[];
    const bank_accounts = db
      .prepare('SELECT * FROM bank_accounts ORDER BY id ASC')
      .all() as BackupBankAccountRow[];
    const bank_transfers = db
      .prepare('SELECT * FROM bank_transfers ORDER BY id ASC')
      .all() as BackupBankTransferRow[];
    const account_transactions = db
      .prepare('SELECT * FROM account_transactions ORDER BY id ASC')
      .all() as BackupAccountTransactionRow[];
    const recurring_transactions = db
      .prepare('SELECT * FROM recurring_transactions ORDER BY id ASC')
      .all() as BackupRecurringTransactionRow[];
    const recurring_occurrences = db
      .prepare('SELECT * FROM recurring_occurrences ORDER BY id ASC')
      .all() as BackupRecurringOccurrenceRow[];
    const recurring_income_entries = db
      .prepare('SELECT * FROM recurring_income_entries ORDER BY created_at ASC, id ASC')
      .all() as BackupRecurringIncomeEntryRow[];
    const task_lists = db
      .prepare('SELECT * FROM task_lists ORDER BY id ASC')
      .all() as BackupTaskListRow[];
    const tasks = db
      .prepare('SELECT * FROM tasks ORDER BY id ASC')
      .all() as BackupTaskRow[];
    const personal_debts = db
      .prepare('SELECT * FROM personal_debts ORDER BY id ASC')
      .all() as BackupPersonalDebtRow[];
    const personal_debt_payments = db
      .prepare('SELECT * FROM personal_debt_payments ORDER BY id ASC')
      .all() as BackupPersonalDebtPaymentRow[];

    let vault_entries: BackupVaultEntryRow[] = [];
    if (includeVault) {
      const rawVaultRows = db
        .prepare(
          `SELECT
             id, title, category, service_name, url, username,
             secret_password, pin_code, card_number, iban, account_number,
             cvv2, expiry_date, recovery_codes, backup_contact, custom_fields, notes,
             is_favorite, sort_order, created_at, updated_at
           FROM vault_entries
           ORDER BY id ASC`
        )
        .all() as BackupVaultEntryRow[];

      vault_entries = rawVaultRows.map((row) => ({
        ...row,
        username: decryptVaultField(db, row.username),
        secret_password: decryptVaultField(db, row.secret_password),
        pin_code: decryptVaultField(db, row.pin_code),
        card_number: decryptVaultField(db, row.card_number),
        iban: decryptVaultField(db, row.iban),
        account_number: decryptVaultField(db, row.account_number),
        cvv2: decryptVaultField(db, row.cvv2),
        expiry_date: decryptVaultField(db, row.expiry_date),
        recovery_codes: decryptVaultField(db, row.recovery_codes),
        backup_contact: decryptVaultField(db, row.backup_contact),
        custom_fields: decryptVaultField(db, row.custom_fields),
        notes: decryptVaultField(db, row.notes),
      }));
    }

    return {
      app: 'hesabyar',
      version: 2,
      exported_at: new Date().toISOString(),
      includes_vault: includeVault,
      data: {
        asset_categories,
        assets,
        asset_sales,
        installments,
        checks,
        price_history,
        app_settings,
        bank_accounts,
        bank_transfers,
        account_transactions,
        recurring_transactions,
        recurring_occurrences,
        recurring_income_entries,
        task_lists,
        tasks,
        vault_entries,
        personal_debts,
        personal_debt_payments,
      },
    };
  });

  return readSnapshot();
}

function orderTasksForInsert(tasks: BackupTaskRow[]): BackupTaskRow[] {
  const validIds = new Set(tasks.map((t) => t.id));
  const inserted = new Set<number>();
  const remaining = tasks.map((t) => ({
    ...t,
    parent_id: t.parent_id && validIds.has(t.parent_id) && t.parent_id !== t.id ? t.parent_id : null,
  }));
  const ordered: BackupTaskRow[] = [];

  while (remaining.length > 0) {
    let progressed = false;
    for (let i = remaining.length - 1; i >= 0; i -= 1) {
      const task = remaining[i];
      if (task.parent_id === null || inserted.has(task.parent_id)) {
        ordered.push(task);
        inserted.add(task.id);
        remaining.splice(i, 1);
        progressed = true;
      }
    }
    if (!progressed) {
      // Break any cycle gracefully
      const fallback = remaining.shift()!;
      ordered.push({ ...fallback, parent_id: null });
      inserted.add(fallback.id);
    }
  }

  return ordered;
}

export function restoreFullBackup(
  rawPayload: unknown,
  options?: { skipPreRestoreSnapshot?: boolean }
): { restored_counts: BackupStats } {
  const backup = validateBackupPayload(rawPayload);

  if (!options?.skipPreRestoreSnapshot) {
    try {
      createAutoBackupSnapshot(
        'pre_restore',
        'اسنپ‌شات ایمنی خودکار پیش از بازیابی بکاپ'
      );
    } catch {
      // Do not fail restore if pre-restore snapshot creation fails
    }
  }

  const db = getDb();

  const restoreTx = db.transaction(() => {
    const shouldRestoreV2Modules = backup.version === 2;
    const shouldRestoreVault =
      shouldRestoreV2Modules &&
      backup.includes_vault !== false &&
      backup.data.vault_entries !== undefined;

    if (shouldRestoreV2Modules) {
      db.prepare('DELETE FROM personal_debt_payments').run();
      db.prepare('DELETE FROM personal_debts').run();
      db.prepare('DELETE FROM tasks').run();
      db.prepare('DELETE FROM task_lists').run();
      db.prepare('DELETE FROM recurring_occurrences').run();
      db.prepare('DELETE FROM recurring_income_entries').run();
      db.prepare('DELETE FROM recurring_transactions').run();
      db.prepare('DELETE FROM account_transactions').run();
      db.prepare('DELETE FROM bank_transfers').run();
      db.prepare('DELETE FROM bank_accounts').run();
      if (shouldRestoreVault) {
        db.prepare('DELETE FROM vault_entries').run();
      }
    }

    db.prepare('DELETE FROM asset_sales').run();
    db.prepare('DELETE FROM assets').run();
    db.prepare('DELETE FROM price_history').run();
    db.prepare('DELETE FROM asset_categories').run();
    db.prepare('DELETE FROM installments').run();
    db.prepare('DELETE FROM checks').run();
    db.prepare('DELETE FROM app_settings WHERE key != ?').run(AUTO_BACKUP_CONFIG_KEY);

    const insertCat = db.prepare(`
      INSERT INTO asset_categories
        (id, slug, name, market, unit, quote_currency, symbol_code, is_default, created_at)
      VALUES
        (@id, @slug, @name, @market, @unit, @quote_currency, @symbol_code, @is_default, @created_at)
    `);
    for (const row of backup.data.asset_categories) {
      insertCat.run(row);
    }

    const insertAsset = db.prepare(`
      INSERT INTO assets
        (id, category_id, title, quantity, buy_price_per_unit, buy_currency, buy_date, notes, status, created_at, updated_at)
      VALUES
        (@id, @category_id, @title, @quantity, @buy_price_per_unit, @buy_currency, @buy_date, @notes, @status, @created_at, @updated_at)
    `);
    for (const row of backup.data.assets) {
      insertAsset.run(row);
    }

    const insertSale = db.prepare(`
      INSERT INTO asset_sales
        (id, asset_id, sold_quantity, sell_price_per_unit, sell_currency, sell_date, notes, created_at)
      VALUES
        (@id, @asset_id, @sold_quantity, @sell_price_per_unit, @sell_currency, @sell_date, @notes, @created_at)
    `);
    for (const row of backup.data.asset_sales) {
      insertSale.run(row);
    }

    const insertInstallment = db.prepare(`
      INSERT INTO installments
        (id, title, amount_per_installment, total_count, paid_count, next_due_date, interval_days, status, notes, created_at)
      VALUES
        (@id, @title, @amount_per_installment, @total_count, @paid_count, @next_due_date, @interval_days, @status, @notes, @created_at)
    `);
    for (const row of backup.data.installments) {
      insertInstallment.run(row);
    }

    const insertCheck = db.prepare(`
      INSERT INTO checks
        (id, direction, amount, due_date, counterparty, check_number, status, notes, created_at)
      VALUES
        (@id, @direction, @amount, @due_date, @counterparty, @check_number, @status, @notes, @created_at)
    `);
    for (const row of backup.data.checks) {
      insertCheck.run(row);
    }

    const insertPrice = db.prepare(`
      INSERT INTO price_history
        (id, category_id, price_irt, price_usd, source, recorded_at, recorded_date)
      VALUES
        (@id, @category_id, @price_irt, @price_usd, @source, @recorded_at, @recorded_date)
    `);
    for (const row of backup.data.price_history) {
      insertPrice.run(row);
    }

    const insertSetting = db.prepare(`
      INSERT INTO app_settings (key, value)
      VALUES (@key, @value)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);
    for (const row of backup.data.app_settings) {
      if (row.key === AUTO_BACKUP_CONFIG_KEY) continue;
      insertSetting.run(row);
    }

    if (shouldRestoreV2Modules) {
      const insertBankAccount = db.prepare(`
        INSERT INTO bank_accounts
          (id, title, bank_name, account_type, card_last4, balance_irt, color, is_default, is_active, notes, created_at, updated_at)
        VALUES
          (@id, @title, @bank_name, @account_type, @card_last4, @balance_irt, @color, @is_default, @is_active, @notes, @created_at, @updated_at)
      `);
      for (const row of backup.data.bank_accounts ?? []) {
        insertBankAccount.run(row);
      }

      const insertTransfer = db.prepare(`
        INSERT INTO bank_transfers
          (id, from_account_id, to_account_id, amount_irt, fee_irt, transfer_date, notes, created_at)
        VALUES
          (@id, @from_account_id, @to_account_id, @amount_irt, @fee_irt, @transfer_date, @notes, @created_at)
      `);
      for (const row of backup.data.bank_transfers ?? []) {
        insertTransfer.run(row);
      }

      const insertAccountTx = db.prepare(`
        INSERT INTO account_transactions
          (id, account_id, direction, amount_irt, balance_after_irt, source_type, source_ref_id, title, tx_date, notes, created_at)
        VALUES
          (@id, @account_id, @direction, @amount_irt, @balance_after_irt, @source_type, @source_ref_id, @title, @tx_date, @notes, @created_at)
      `);
      for (const row of backup.data.account_transactions ?? []) {
        insertAccountTx.run(row);
      }

      const insertRecurring = db.prepare(`
        INSERT INTO recurring_transactions
          (id, kind, title, category, amount_irt, mode, jalali_day, start_date, next_due_date, last_processed_month, last_processed_date, is_active, account_id, notes, created_at, updated_at)
        VALUES
          (@id, @kind, @title, @category, @amount_irt, @mode, @jalali_day, @start_date, @next_due_date, @last_processed_month, @last_processed_date, @is_active, @account_id, @notes, @created_at, @updated_at)
      `);
      for (const row of backup.data.recurring_transactions ?? []) {
        insertRecurring.run(row);
      }

      const insertOccurrence = db.prepare(`
        INSERT INTO recurring_occurrences
          (id, recurring_id, cycle_month_key, due_date, action, recorded_amount_irt, recorded_date, target_record_id, notes, created_at)
        VALUES
          (@id, @recurring_id, @cycle_month_key, @due_date, @action, @recorded_amount_irt, @recorded_date, @target_record_id, @notes, @created_at)
      `);
      for (const row of backup.data.recurring_occurrences ?? []) {
        insertOccurrence.run(row);
      }

      const insertIncomeEntry = db.prepare(`
        INSERT INTO recurring_income_entries
          (id, recurring_id, title, category, amount_irt, income_date, month_key, account_id, notes, created_at)
        VALUES
          (@id, @recurring_id, @title, @category, @amount_irt, @income_date, @month_key, @account_id, @notes, @created_at)
      `);
      for (const row of backup.data.recurring_income_entries ?? []) {
        insertIncomeEntry.run(row);
      }

      const insertTaskList = db.prepare(`
        INSERT INTO task_lists
          (id, title, color, is_default, sort_order, created_at)
        VALUES
          (@id, @title, @color, @is_default, @sort_order, @created_at)
      `);
      for (const row of backup.data.task_lists ?? []) {
        insertTaskList.run(row);
      }

      const insertTask = db.prepare(`
        INSERT INTO tasks
          (id, list_id, parent_id, title, notes, due_date, due_time, is_starred, is_completed, completed_at, priority, recurrence, sort_order, created_at, updated_at)
        VALUES
          (@id, @list_id, @parent_id, @title, @notes, @due_date, @due_time, @is_starred, @is_completed, @completed_at, @priority, @recurrence, @sort_order, @created_at, @updated_at)
      `);
      for (const row of orderTasksForInsert(backup.data.tasks ?? [])) {
        insertTask.run(row);
      }

      const insertPersonalDebt = db.prepare(`
        INSERT INTO personal_debts
          (id, direction, counterparty, title, original_amount_irt, paid_amount_irt, debt_date, due_date, status, initial_account_id, notes, created_at, updated_at)
        VALUES
          (@id, @direction, @counterparty, @title, @original_amount_irt, @paid_amount_irt, @debt_date, @due_date, @status, @initial_account_id, @notes, @created_at, @updated_at)
      `);
      for (const row of backup.data.personal_debts ?? []) {
        insertPersonalDebt.run(row);
      }

      const insertPersonalDebtPayment = db.prepare(`
        INSERT INTO personal_debt_payments
          (id, debt_id, amount_irt, payment_date, account_id, notes, created_at)
        VALUES
          (@id, @debt_id, @amount_irt, @payment_date, @account_id, @notes, @created_at)
      `);
      for (const row of backup.data.personal_debt_payments ?? []) {
        insertPersonalDebtPayment.run(row);
      }

      if (shouldRestoreVault) {
        const insertVault = db.prepare(`
          INSERT INTO vault_entries (
            id, title, category, service_name, url, username,
            secret_password, pin_code, card_number, iban, account_number,
            cvv2, expiry_date, recovery_codes, backup_contact, custom_fields, notes,
            dedup_hash, secret_digest, is_favorite, sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        for (const row of backup.data.vault_entries ?? []) {
          const dedupHash = hashVaultFingerprint(db, [
            row.title.trim().toLowerCase(),
            (row.service_name ?? '').trim().toLowerCase(),
            (row.username ?? '').trim().toLowerCase(),
            (row.card_number ?? '').replace(/\s+/g, '').toLowerCase(),
          ]);
          const secretDigest = hashVaultFingerprint(db, [
            row.secret_password ?? '',
            row.pin_code ?? '',
            row.cvv2 ?? '',
            row.recovery_codes ?? '',
            row.custom_fields ?? '',
          ]);

          insertVault.run(
            row.id,
            row.title,
            row.category,
            row.service_name,
            row.url,
            encryptVaultField(db, row.username),
            encryptVaultField(db, row.secret_password),
            encryptVaultField(db, row.pin_code),
            encryptVaultField(db, row.card_number),
            encryptVaultField(db, row.iban),
            encryptVaultField(db, row.account_number),
            encryptVaultField(db, row.cvv2),
            encryptVaultField(db, row.expiry_date),
            encryptVaultField(db, row.recovery_codes),
            encryptVaultField(db, row.backup_contact),
            encryptVaultField(db, row.custom_fields),
            encryptVaultField(db, row.notes),
            dedupHash,
            secretDigest,
            row.is_favorite,
            row.sort_order,
            row.created_at,
            row.updated_at
          );
        }
      }
    }
  });

  restoreTx();

  return {
    restored_counts: getBackupStats(),
  };
}

// ============================================================================
// Periodic Automatic Backups (Encrypted at rest on server with version pruning)
// ============================================================================

function getDefaultAutoBackupConfig(): AutoBackupConfig {
  return {
    enabled: true,
    frequency: 'daily',
    retention_count: DEFAULT_RETENTION_COUNT,
    include_vault: true,
    last_backup_at: null,
    last_backup_date: null,
    last_status: null,
    last_message: null,
    updated_at: null,
  };
}

export function getAutoBackupConfig(): AutoBackupConfig {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(AUTO_BACKUP_CONFIG_KEY) as { value: string } | undefined;

  if (!row) {
    return getDefaultAutoBackupConfig();
  }

  try {
    const parsed = JSON.parse(row.value) as Partial<AutoBackupConfig>;
    const defaults = getDefaultAutoBackupConfig();
    const retention = Number(parsed.retention_count);
    return {
      enabled:
        typeof parsed.enabled === 'boolean' ? parsed.enabled : defaults.enabled,
      frequency: isValidAutoBackupFrequency(parsed.frequency)
        ? parsed.frequency
        : defaults.frequency,
      retention_count:
        Number.isInteger(retention) &&
        retention >= MIN_RETENTION_COUNT &&
        retention <= MAX_RETENTION_COUNT
          ? retention
          : defaults.retention_count,
      include_vault:
        typeof parsed.include_vault === 'boolean'
          ? parsed.include_vault
          : defaults.include_vault,
      last_backup_at:
        typeof parsed.last_backup_at === 'string' ? parsed.last_backup_at : null,
      last_backup_date:
        typeof parsed.last_backup_date === 'string'
          ? parsed.last_backup_date
          : null,
      last_status:
        parsed.last_status === 'success' || parsed.last_status === 'error'
          ? parsed.last_status
          : null,
      last_message:
        typeof parsed.last_message === 'string' ? parsed.last_message : null,
      updated_at:
        typeof parsed.updated_at === 'string' ? parsed.updated_at : null,
    };
  } catch {
    return getDefaultAutoBackupConfig();
  }
}

function saveAutoBackupConfig(config: AutoBackupConfig): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO app_settings (key, value)
     VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(AUTO_BACKUP_CONFIG_KEY, JSON.stringify(config));
}

interface RawSnapshotRow {
  id: number;
  file_name: string;
  trigger_type: AutoBackupTriggerType;
  backup_date: string;
  size_bytes: number;
  total_records: number;
  includes_vault: number;
  is_encrypted: number;
  notes: string | null;
  created_at: string;
}

function mapRawSnapshot(row: RawSnapshotRow): AutoBackupSnapshot {
  return {
    id: row.id,
    file_name: row.file_name,
    trigger_type: row.trigger_type,
    backup_date: row.backup_date,
    size_bytes: row.size_bytes,
    total_records: row.total_records,
    includes_vault: row.includes_vault === 1,
    is_encrypted: row.is_encrypted === 1,
    notes: row.notes,
    created_at: row.created_at,
  };
}

export function listAutoBackupSnapshots(): AutoBackupSnapshot[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, file_name, trigger_type, backup_date, size_bytes, total_records,
              includes_vault, is_encrypted, notes, created_at
       FROM auto_backup_snapshots
       ORDER BY created_at DESC, id DESC`
    )
    .all() as RawSnapshotRow[];

  return rows.map(mapRawSnapshot);
}

export function getAutoBackupOverview(): AutoBackupOverview {
  const config = getAutoBackupConfig();
  const snapshots = listAutoBackupSnapshots();
  const totalStorageBytes = snapshots.reduce((sum, s) => sum + s.size_bytes, 0);

  return {
    config,
    snapshots,
    total_storage_bytes: totalStorageBytes,
  };
}

function pruneAutoBackupSnapshots(retentionCount: number): void {
  const db = getDb();
  const safeLimit = Math.min(
    MAX_RETENTION_COUNT,
    Math.max(MIN_RETENTION_COUNT, Math.round(retentionCount))
  );

  const allSnapshots = db
    .prepare(
      `SELECT id, file_name
       FROM auto_backup_snapshots
       ORDER BY created_at DESC, id DESC`
    )
    .all() as Array<{ id: number; file_name: string }>;

  if (allSnapshots.length <= safeLimit) return;

  const toRemove = allSnapshots.slice(safeLimit);
  const deleteStmt = db.prepare('DELETE FROM auto_backup_snapshots WHERE id = ?');

  for (const item of toRemove) {
    try {
      const filePath = resolveSafeBackupFilePath(item.file_name);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // Continue DB cleanup even if disk file was already removed
    }
    deleteStmt.run(item.id);
  }
}

export function updateAutoBackupConfig(input: {
  enabled?: unknown;
  frequency?: unknown;
  retention_count?: unknown;
  include_vault?: unknown;
}): AutoBackupOverview {
  const current = getAutoBackupConfig();

  const nextEnabled =
    typeof input.enabled === 'boolean' ? input.enabled : current.enabled;
  const nextFrequency = isValidAutoBackupFrequency(input.frequency)
    ? input.frequency
    : current.frequency;

  let nextRetention = current.retention_count;
  if (input.retention_count !== undefined) {
    const num = Number(input.retention_count);
    if (
      !Number.isInteger(num) ||
      num < MIN_RETENTION_COUNT ||
      num > MAX_RETENTION_COUNT
    ) {
      throw new BackupValidationError(
        `تعداد نسخه‌های نگهداری‌شده باید بین ${MIN_RETENTION_COUNT} تا ${MAX_RETENTION_COUNT} باشد.`
      );
    }
    nextRetention = num;
  }

  const nextIncludeVault =
    typeof input.include_vault === 'boolean'
      ? input.include_vault
      : current.include_vault;

  const updated: AutoBackupConfig = {
    ...current,
    enabled: nextEnabled,
    frequency: nextFrequency,
    retention_count: nextRetention,
    include_vault: nextIncludeVault,
    updated_at: new Date().toISOString(),
  };

  saveAutoBackupConfig(updated);
  pruneAutoBackupSnapshots(nextRetention);

  return getAutoBackupOverview();
}

export function createAutoBackupSnapshot(
  triggerType: AutoBackupTriggerType,
  notes?: string
): AutoBackupSnapshot {
  const db = getDb();
  const config = getAutoBackupConfig();
  ensureBackupsDir();

  const payload = exportFullBackup({ includeVault: config.include_vault });
  const envelope = encryptServerAutoBackup(db, payload);
  const serialized = JSON.stringify(envelope);
  const buffer = Buffer.from(serialized, 'utf8');

  const todayIso = getTehranIsoDate();
  const nonce = crypto.randomBytes(4).toString('hex');
  const fileName = `hesabyar-auto-${todayIso}-${Date.now()}-${nonce}.hybackup-auto`;
  const targetPath = resolveSafeBackupFilePath(fileName);

  fs.writeFileSync(targetPath, buffer, { mode: 0o600 });

  const totalRecords = sumBackupStats(computeStatsFromPayload(payload));

  const res = db
    .prepare(
      `INSERT INTO auto_backup_snapshots (
         file_name, trigger_type, backup_date, size_bytes, total_records,
         includes_vault, is_encrypted, notes
       ) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
    )
    .run(
      fileName,
      triggerType,
      todayIso,
      buffer.byteLength,
      totalRecords,
      config.include_vault ? 1 : 0,
      notes ?? null
    );

  const createdRow = db
    .prepare(
      `SELECT id, file_name, trigger_type, backup_date, size_bytes, total_records,
              includes_vault, is_encrypted, notes, created_at
       FROM auto_backup_snapshots
       WHERE id = ?`
    )
    .get(Number(res.lastInsertRowid)) as RawSnapshotRow | undefined;

  pruneAutoBackupSnapshots(config.retention_count);

  if (triggerType === 'scheduled' || triggerType === 'manual_snapshot') {
    saveAutoBackupConfig({
      ...config,
      last_backup_at: new Date().toISOString(),
      last_backup_date: todayIso,
      last_status: 'success',
      last_message:
        triggerType === 'scheduled'
          ? 'بکاپ خودکار دوره‌ای با موفقیت ذخیره شد.'
          : 'اسنپ‌شات بکاپ فوری با موفقیت ذخیره شد.',
    });
  }

  if (!createdRow) {
    throw new Error('Failed to load created auto-backup snapshot');
  }

  return mapRawSnapshot(createdRow);
}

function diffIsoDays(olderIso: string, newerIso: string): number {
  const olderMs = Date.parse(`${olderIso}T00:00:00Z`);
  const newerMs = Date.parse(`${newerIso}T00:00:00Z`);
  if (!Number.isFinite(olderMs) || !Number.isFinite(newerMs)) return 9999;
  return Math.floor((newerMs - olderMs) / 86_400_000);
}

function getFrequencyIntervalDays(frequency: AutoBackupFrequency): number {
  switch (frequency) {
    case 'daily':
      return 1;
    case 'every_3_days':
      return 3;
    case 'weekly':
      return 7;
    case 'monthly':
      return 30;
  }
}

export function ensurePeriodicAutoBackup(): {
  checked: boolean;
  created: boolean;
  snapshot?: AutoBackupSnapshot;
} {
  if (globalForAutoBackup.__hesabyarAutoBackupRunning) {
    return { checked: false, created: false };
  }

  globalForAutoBackup.__hesabyarAutoBackupRunning = true;
  try {
    const config = getAutoBackupConfig();
    if (!config.enabled) {
      return { checked: true, created: false };
    }

    const todayIso = getTehranIsoDate();
    if (config.last_backup_date) {
      const elapsedDays = diffIsoDays(config.last_backup_date, todayIso);
      const requiredDays = getFrequencyIntervalDays(config.frequency);
      if (elapsedDays < requiredDays) {
        return { checked: true, created: false };
      }
    }

    const snapshot = createAutoBackupSnapshot(
      'scheduled',
      'بکاپ خودکار دوره‌ای سیستم'
    );
    return { checked: true, created: true, snapshot };
  } catch (err) {
    try {
      const config = getAutoBackupConfig();
      saveAutoBackupConfig({
        ...config,
        last_status: 'error',
        last_message:
          err instanceof Error ? err.message : 'خطا در تهیه بکاپ خودکار دوره‌ای',
      });
    } catch {
      // Ignore secondary settings save error
    }
    return { checked: true, created: false };
  } finally {
    globalForAutoBackup.__hesabyarAutoBackupRunning = false;
  }
}

export function loadAutoBackupPayload(snapshotId: number): {
  snapshot: AutoBackupSnapshot;
  payload: AppBackupPayload;
} {
  if (!Number.isInteger(snapshotId) || snapshotId <= 0) {
    throw new BackupValidationError('شناسه نسخه پشتیبان نامعتبر است.');
  }

  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, file_name, trigger_type, backup_date, size_bytes, total_records,
              includes_vault, is_encrypted, notes, created_at
       FROM auto_backup_snapshots
       WHERE id = ?`
    )
    .get(snapshotId) as RawSnapshotRow | undefined;

  if (!row) {
    throw new BackupValidationError('نسخه بکاپ موردنظر یافت نشد.');
  }

  const filePath = resolveSafeBackupFilePath(row.file_name);
  if (!fs.existsSync(filePath)) {
    throw new BackupValidationError('فایل فیزیکی این نسخه بکاپ در سرور یافت نشد.');
  }

  const rawText = fs.readFileSync(filePath, 'utf8');
  const envelope = JSON.parse(rawText) as unknown;
  const decryptedRaw = decryptServerAutoBackup(db, envelope);
  const payload = validateBackupPayload(decryptedRaw);

  return {
    snapshot: mapRawSnapshot(row),
    payload,
  };
}

export function restoreFromAutoBackupSnapshot(snapshotId: number): {
  snapshot: AutoBackupSnapshot;
  restored_counts: BackupStats;
} {
  const { snapshot, payload } = loadAutoBackupPayload(snapshotId);
  const restored = restoreFullBackup(payload);
  return {
    snapshot,
    ...restored,
  };
}

export function deleteAutoBackupSnapshot(snapshotId: number): boolean {
  if (!Number.isInteger(snapshotId) || snapshotId <= 0) {
    throw new BackupValidationError('شناسه نسخه پشتیبان نامعتبر است.');
  }
  const db = getDb();
  const row = db
    .prepare('SELECT id, file_name FROM auto_backup_snapshots WHERE id = ?')
    .get(snapshotId) as { id: number; file_name: string } | undefined;

  if (!row) return false;

  try {
    const filePath = resolveSafeBackupFilePath(row.file_name);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Continue DB delete even if file was missing
  }

  const res = db
    .prepare('DELETE FROM auto_backup_snapshots WHERE id = ?')
    .run(snapshotId);

  return res.changes > 0;
}
