import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { hashSecret } from '@/lib/crypto-hash';
import {
  encryptVaultField,
  hashVaultFingerprint,
  isEncryptedVaultValue,
} from '@/lib/vault-crypto';

const globalForDb = globalThis as unknown as {
  __hesabyarDb?: Database.Database;
  __hesabyarMigrated?: boolean;
};

function resolveDbPath(): string {
  const custom = process.env.SQLITE_DB_PATH?.trim();
  if (custom) {
    return path.isAbsolute(custom) ? custom : path.join(process.cwd(), custom);
  }
  return path.join(process.cwd(), 'data', 'hesabyar.db');
}

function runMigrations(db: Database.Database): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS asset_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      market TEXT NOT NULL CHECK (market IN ('iran', 'global', 'crypto')),
      unit TEXT NOT NULL,
      quote_currency TEXT NOT NULL DEFAULT 'IRT' CHECK (quote_currency IN ('IRT', 'USD')),
      symbol_code TEXT,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL REFERENCES asset_categories(id) ON DELETE RESTRICT,
      title TEXT NOT NULL,
      quantity REAL NOT NULL CHECK (quantity > 0),
      buy_price_per_unit REAL NOT NULL CHECK (buy_price_per_unit >= 0),
      buy_currency TEXT NOT NULL DEFAULT 'IRT' CHECK (buy_currency IN ('IRT', 'USD')),
      buy_date TEXT NOT NULL,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'partial_sold', 'sold')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS asset_sales (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
      sold_quantity REAL NOT NULL CHECK (sold_quantity > 0),
      sell_price_per_unit REAL NOT NULL CHECK (sell_price_per_unit >= 0),
      sell_currency TEXT NOT NULL DEFAULT 'IRT' CHECK (sell_currency IN ('IRT', 'USD')),
      sell_date TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS installments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      amount_per_installment REAL NOT NULL CHECK (amount_per_installment > 0),
      total_count INTEGER NOT NULL CHECK (total_count >= 1),
      paid_count INTEGER NOT NULL DEFAULT 0 CHECK (paid_count >= 0),
      next_due_date TEXT NOT NULL,
      interval_days INTEGER NOT NULL DEFAULT 30,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS checks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      direction TEXT NOT NULL CHECK (direction IN ('receivable', 'payable')),
      amount REAL NOT NULL CHECK (amount > 0),
      due_date TEXT NOT NULL,
      counterparty TEXT NOT NULL,
      check_number TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'cleared', 'bounced')),
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL REFERENCES asset_categories(id) ON DELETE CASCADE,
      price_irt REAL NOT NULL CHECK (price_irt >= 0),
      price_usd REAL,
      source TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      recorded_date TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_price_history_cat_time
      ON price_history (category_id, recorded_at DESC);

    CREATE INDEX IF NOT EXISTS idx_price_history_date
      ON price_history (recorded_date DESC, category_id);

    CREATE INDEX IF NOT EXISTS idx_assets_category
      ON assets (category_id);

    CREATE INDEX IF NOT EXISTS idx_installments_due
      ON installments (status, next_due_date);

    CREATE INDEX IF NOT EXISTS idx_checks_due
      ON checks (status, due_date);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username_hash TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      must_change_credentials INTEGER NOT NULL DEFAULT 1,
      credentials_version INTEGER NOT NULL DEFAULT 1,
      totp_secret TEXT,
      totp_pending_secret TEXT,
      totp_enabled INTEGER NOT NULL DEFAULT 0,
      totp_last_used_step INTEGER,
      vault_key_secret TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS task_lists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#14b8a6',
      is_default INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      list_id INTEGER NOT NULL REFERENCES task_lists(id) ON DELETE CASCADE,
      parent_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      notes TEXT,
      due_date TEXT,
      due_time TEXT,
      is_starred INTEGER NOT NULL DEFAULT 0,
      is_completed INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT,
      priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
      recurrence TEXT NOT NULL DEFAULT 'none' CHECK (recurrence IN ('none', 'daily', 'weekly', 'monthly')),
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_list_order
      ON tasks (list_id, is_completed, sort_order ASC, id DESC);

    CREATE INDEX IF NOT EXISTS idx_tasks_parent
      ON tasks (parent_id, sort_order ASC, id ASC);

    CREATE INDEX IF NOT EXISTS idx_tasks_due
      ON tasks (is_completed, due_date);

    CREATE TABLE IF NOT EXISTS vault_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'other' CHECK (
        category IN (
          'bank_card',
          'bank_account',
          'social_account',
          'website',
          'app',
          'recovery_codes',
          'crypto_wallet',
          'server',
          'other'
        )
      ),
      service_name TEXT,
      url TEXT,
      username TEXT,
      secret_password TEXT,
      pin_code TEXT,
      card_number TEXT,
      iban TEXT,
      account_number TEXT,
      cvv2 TEXT,
      expiry_date TEXT,
      recovery_codes TEXT,
      backup_contact TEXT,
      custom_fields TEXT,
      notes TEXT,
      dedup_hash TEXT,
      secret_digest TEXT,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_vault_entries_fav_cat
      ON vault_entries (is_favorite DESC, category, updated_at DESC);

    CREATE TABLE IF NOT EXISTS recurring_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      amount_irt REAL NOT NULL CHECK (amount_irt > 0),
      mode TEXT NOT NULL DEFAULT 'reminder' CHECK (mode IN ('auto_record', 'reminder')),
      jalali_day INTEGER NOT NULL CHECK (jalali_day >= 1 AND jalali_day <= 31),
      start_date TEXT NOT NULL,
      next_due_date TEXT NOT NULL,
      last_processed_month TEXT,
      last_processed_date TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_recurring_due
      ON recurring_transactions (is_active, next_due_date);

    CREATE TABLE IF NOT EXISTS recurring_occurrences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recurring_id INTEGER NOT NULL REFERENCES recurring_transactions(id) ON DELETE CASCADE,
      cycle_month_key TEXT NOT NULL,
      due_date TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('recorded', 'skipped')),
      recorded_amount_irt REAL NOT NULL DEFAULT 0,
      recorded_date TEXT,
      target_record_id TEXT,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(recurring_id, cycle_month_key)
    );

    CREATE INDEX IF NOT EXISTS idx_recurring_occ_month
      ON recurring_occurrences (cycle_month_key, recurring_id);

    CREATE TABLE IF NOT EXISTS recurring_income_entries (
      id TEXT PRIMARY KEY,
      recurring_id INTEGER REFERENCES recurring_transactions(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      amount_irt REAL NOT NULL CHECK (amount_irt > 0),
      income_date TEXT NOT NULL,
      month_key TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_recurring_income_month
      ON recurring_income_entries (month_key, income_date DESC);

    CREATE TABLE IF NOT EXISTS bank_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      bank_name TEXT NOT NULL,
      account_type TEXT NOT NULL DEFAULT 'checking' CHECK (account_type IN ('checking', 'savings', 'cash', 'wallet')),
      card_last4 TEXT,
      balance_irt REAL NOT NULL DEFAULT 0,
      color TEXT NOT NULL DEFAULT '#14b8a6',
      is_default INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bank_transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_account_id INTEGER NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
      to_account_id INTEGER NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
      amount_irt REAL NOT NULL CHECK (amount_irt > 0),
      fee_irt REAL NOT NULL DEFAULT 0 CHECK (fee_irt >= 0),
      transfer_date TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_bank_transfers_date
      ON bank_transfers (transfer_date DESC, id DESC);

    CREATE TABLE IF NOT EXISTS account_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
      direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
      amount_irt REAL NOT NULL CHECK (amount_irt > 0),
      balance_after_irt REAL NOT NULL,
      source_type TEXT NOT NULL CHECK (
        source_type IN (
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
          'reversal'
        )
      ),
      source_ref_id TEXT,
      title TEXT NOT NULL,
      tx_date TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_account_tx_account_date
      ON account_transactions (account_id, tx_date DESC, id DESC);

    CREATE INDEX IF NOT EXISTS idx_account_tx_source
      ON account_transactions (source_type, source_ref_id);

    CREATE TABLE IF NOT EXISTS personal_debts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      direction TEXT NOT NULL CHECK (direction IN ('receivable', 'payable')),
      counterparty TEXT NOT NULL,
      title TEXT NOT NULL,
      original_amount_irt REAL NOT NULL CHECK (original_amount_irt > 0),
      paid_amount_irt REAL NOT NULL DEFAULT 0 CHECK (paid_amount_irt >= 0),
      debt_date TEXT NOT NULL,
      due_date TEXT,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'partial', 'settled')),
      initial_account_id INTEGER REFERENCES bank_accounts(id) ON DELETE SET NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_personal_debts_status_due
      ON personal_debts (status, due_date, id DESC);

    CREATE TABLE IF NOT EXISTS personal_debt_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      debt_id INTEGER NOT NULL REFERENCES personal_debts(id) ON DELETE CASCADE,
      amount_irt REAL NOT NULL CHECK (amount_irt > 0),
      payment_date TEXT NOT NULL,
      account_id INTEGER REFERENCES bank_accounts(id) ON DELETE SET NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_personal_debt_payments_debt
      ON personal_debt_payments (debt_id, payment_date DESC, id DESC);

    CREATE TABLE IF NOT EXISTS auto_backup_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      file_name TEXT NOT NULL UNIQUE,
      trigger_type TEXT NOT NULL CHECK (trigger_type IN ('scheduled', 'manual_snapshot', 'pre_restore')),
      backup_date TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      total_records INTEGER NOT NULL DEFAULT 0,
      includes_vault INTEGER NOT NULL DEFAULT 1,
      is_encrypted INTEGER NOT NULL DEFAULT 1,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_auto_backup_snapshots_created
      ON auto_backup_snapshots (created_at DESC, id DESC);
  `);

  const accountTxMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'account_transactions'")
    .get() as { sql?: string } | undefined;
  if (accountTxMeta?.sql && !accountTxMeta.sql.includes("'personal_debt'")) {
    db.pragma('foreign_keys = OFF');
    const migrateAccountTx = db.transaction(() => {
      db.exec(`
        CREATE TABLE account_transactions_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          account_id INTEGER NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
          direction TEXT NOT NULL CHECK (direction IN ('credit', 'debit')),
          amount_irt REAL NOT NULL CHECK (amount_irt > 0),
          balance_after_irt REAL NOT NULL,
          source_type TEXT NOT NULL CHECK (
            source_type IN (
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
              'reversal'
            )
          ),
          source_ref_id TEXT,
          title TEXT NOT NULL,
          tx_date TEXT NOT NULL,
          notes TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO account_transactions_migrated
          (id, account_id, direction, amount_irt, balance_after_irt, source_type, source_ref_id, title, tx_date, notes, created_at)
        SELECT
          id, account_id, direction, amount_irt, balance_after_irt, source_type, source_ref_id, title, tx_date, notes, created_at
        FROM account_transactions;
        DROP TABLE account_transactions;
        ALTER TABLE account_transactions_migrated RENAME TO account_transactions;
        CREATE INDEX IF NOT EXISTS idx_account_tx_account_date
          ON account_transactions (account_id, tx_date DESC, id DESC);
        CREATE INDEX IF NOT EXISTS idx_account_tx_source
          ON account_transactions (source_type, source_ref_id);
      `);
    });
    migrateAccountTx();
    db.pragma('foreign_keys = ON');
  }

  const recurringTxColumns = db
    .prepare('PRAGMA table_info(recurring_transactions)')
    .all() as Array<{ name: string }>;
  if (!recurringTxColumns.some((col) => col.name === 'account_id')) {
    db.exec(
      'ALTER TABLE recurring_transactions ADD COLUMN account_id INTEGER REFERENCES bank_accounts(id) ON DELETE SET NULL'
    );
  }

  const recurringIncomeColumns = db
    .prepare('PRAGMA table_info(recurring_income_entries)')
    .all() as Array<{ name: string }>;
  if (!recurringIncomeColumns.some((col) => col.name === 'account_id')) {
    db.exec(
      'ALTER TABLE recurring_income_entries ADD COLUMN account_id INTEGER REFERENCES bank_accounts(id) ON DELETE SET NULL'
    );
  }

  const taskColumns = db
    .prepare('PRAGMA table_info(tasks)')
    .all() as Array<{ name: string }>;
  if (!taskColumns.some((col) => col.name === 'recurrence')) {
    db.exec(
      `ALTER TABLE tasks ADD COLUMN recurrence TEXT NOT NULL DEFAULT 'none' CHECK (recurrence IN ('none', 'daily', 'weekly', 'monthly'))`
    );
  }

  const authColumns = db
    .prepare('PRAGMA table_info(auth_users)')
    .all() as Array<{ name: string }>;
  const authColumnNames = new Set(authColumns.map((col) => col.name));
  if (!authColumnNames.has('totp_secret')) {
    db.exec('ALTER TABLE auth_users ADD COLUMN totp_secret TEXT');
  }
  if (!authColumnNames.has('totp_pending_secret')) {
    db.exec('ALTER TABLE auth_users ADD COLUMN totp_pending_secret TEXT');
  }
  if (!authColumnNames.has('totp_enabled')) {
    db.exec('ALTER TABLE auth_users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0');
  }
  if (!authColumnNames.has('totp_last_used_step')) {
    db.exec('ALTER TABLE auth_users ADD COLUMN totp_last_used_step INTEGER');
  }
  if (!authColumnNames.has('vault_key_secret')) {
    db.exec('ALTER TABLE auth_users ADD COLUMN vault_key_secret TEXT');
  }

  const vaultTableMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'vault_entries'")
    .get() as { sql?: string } | undefined;
  const vaultColumns = db
    .prepare('PRAGMA table_info(vault_entries)')
    .all() as Array<{ name: string }>;
  const vaultColumnNames = new Set(vaultColumns.map((col) => col.name));

  if (
    vaultTableMeta?.sql &&
    (!vaultTableMeta.sql.includes("'recovery_codes'") ||
      !vaultTableMeta.sql.includes("'social_account'") ||
      !vaultColumnNames.has('recovery_codes') ||
      !vaultColumnNames.has('backup_contact') ||
      !vaultColumnNames.has('custom_fields') ||
      !vaultColumnNames.has('dedup_hash') ||
      !vaultColumnNames.has('secret_digest'))
  ) {
    const recoverySelect = vaultColumnNames.has('recovery_codes') ? 'recovery_codes' : 'NULL';
    const backupSelect = vaultColumnNames.has('backup_contact') ? 'backup_contact' : 'NULL';
    const customFieldsSelect = vaultColumnNames.has('custom_fields') ? 'custom_fields' : 'NULL';
    const dedupSelect = vaultColumnNames.has('dedup_hash') ? 'dedup_hash' : 'NULL';
    const digestSelect = vaultColumnNames.has('secret_digest') ? 'secret_digest' : 'NULL';

    db.pragma('foreign_keys = OFF');
    const migrateVaultTx = db.transaction(() => {
      db.exec(`
        CREATE TABLE vault_entries_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'other' CHECK (
            category IN (
              'bank_card',
              'bank_account',
              'social_account',
              'website',
              'app',
              'recovery_codes',
              'crypto_wallet',
              'server',
              'other'
            )
          ),
          service_name TEXT,
          url TEXT,
          username TEXT,
          secret_password TEXT,
          pin_code TEXT,
          card_number TEXT,
          iban TEXT,
          account_number TEXT,
          cvv2 TEXT,
          expiry_date TEXT,
          recovery_codes TEXT,
          backup_contact TEXT,
          custom_fields TEXT,
          notes TEXT,
          dedup_hash TEXT,
          secret_digest TEXT,
          is_favorite INTEGER NOT NULL DEFAULT 0,
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO vault_entries_migrated (
          id, title, category, service_name, url, username,
          secret_password, pin_code, card_number, iban, account_number,
          cvv2, expiry_date, recovery_codes, backup_contact, custom_fields, notes,
          dedup_hash, secret_digest, is_favorite, sort_order, created_at, updated_at
        )
        SELECT
          id, title, category, service_name, url, username,
          secret_password, pin_code, card_number, iban, account_number,
          cvv2, expiry_date, ${recoverySelect}, ${backupSelect}, ${customFieldsSelect}, notes,
          ${dedupSelect}, ${digestSelect}, is_favorite, sort_order, created_at, updated_at
        FROM vault_entries;
        DROP TABLE vault_entries;
        ALTER TABLE vault_entries_migrated RENAME TO vault_entries;
        CREATE INDEX IF NOT EXISTS idx_vault_entries_fav_cat
          ON vault_entries (is_favorite DESC, category, updated_at DESC);
      `);
    });
    migrateVaultTx();
    db.pragma('foreign_keys = ON');
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_vault_entries_dedup_hash
      ON vault_entries (dedup_hash);
  `);

  const tasksTableMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'tasks'")
    .get() as { sql?: string } | undefined;
  if (tasksTableMeta?.sql && tasksTableMeta.sql.includes("'normal'")) {
    db.pragma('foreign_keys = OFF');
    const migratePriorityTx = db.transaction(() => {
      db.exec(`
        CREATE TABLE tasks_migrated (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          list_id INTEGER NOT NULL REFERENCES task_lists(id) ON DELETE CASCADE,
          parent_id INTEGER REFERENCES tasks_migrated(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          notes TEXT,
          due_date TEXT,
          due_time TEXT,
          is_starred INTEGER NOT NULL DEFAULT 0,
          is_completed INTEGER NOT NULL DEFAULT 0,
          completed_at TEXT,
          priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
          recurrence TEXT NOT NULL DEFAULT 'none' CHECK (recurrence IN ('none', 'daily', 'weekly', 'monthly')),
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO tasks_migrated
          (id, list_id, parent_id, title, notes, due_date, due_time, is_starred, is_completed, completed_at, priority, recurrence, sort_order, created_at, updated_at)
        SELECT
          id, list_id, parent_id, title, notes, due_date, due_time, is_starred, is_completed, completed_at,
          CASE WHEN priority = 'normal' THEN 'medium' ELSE priority END,
          recurrence, sort_order, created_at, updated_at
        FROM tasks;
        DROP TABLE tasks;
        ALTER TABLE tasks_migrated RENAME TO tasks;
        CREATE INDEX IF NOT EXISTS idx_tasks_list_order
          ON tasks (list_id, is_completed, sort_order ASC, id DESC);
        CREATE INDEX IF NOT EXISTS idx_tasks_parent
          ON tasks (parent_id, sort_order ASC, id ASC);
        CREATE INDEX IF NOT EXISTS idx_tasks_due
          ON tasks (is_completed, due_date);
      `);
    });
    migratePriorityTx();
    db.pragma('foreign_keys = ON');
  }

  const defaultCategories = [
    {
      slug: 'cash_irt',
      name: 'موجودی بانک / پول نقد (تومان)',
      market: 'iran',
      unit: 'تومان',
      quote_currency: 'IRT',
      symbol_code: 'IRR_CASH',
    },
    {
      slug: 'usd_irr',
      name: 'دلار آزاد (ایران)',
      market: 'iran',
      unit: 'دلار',
      quote_currency: 'IRT',
      symbol_code: 'usd_sell',
    },
    {
      slug: 'gold_18k',
      name: 'طلای ۱۸ عیار (گرم)',
      market: 'iran',
      unit: 'گرم',
      quote_currency: 'IRT',
      symbol_code: '18ayar',
    },
    {
      slug: 'gold_mithqal',
      name: 'مثقال طلا',
      market: 'iran',
      unit: 'مثقال',
      quote_currency: 'IRT',
      symbol_code: 'abshodeh',
    },
    {
      slug: 'coin_emami',
      name: 'سکه امامی',
      market: 'iran',
      unit: 'عدد',
      quote_currency: 'IRT',
      symbol_code: 'sekkeh',
    },
    {
      slug: 'silver_irr',
      name: 'نقره ۹۹۹ (گرم)',
      market: 'iran',
      unit: 'گرم',
      quote_currency: 'IRT',
      symbol_code: 'silver_gram',
    },
    {
      slug: 'usdt',
      name: 'تتر (USDT)',
      market: 'crypto',
      unit: 'تتر',
      quote_currency: 'USD',
      symbol_code: 'tether',
    },
    {
      slug: 'btc',
      name: 'بیت‌کوین (BTC)',
      market: 'crypto',
      unit: 'واحد',
      quote_currency: 'USD',
      symbol_code: 'bitcoin',
    },
    {
      slug: 'eth',
      name: 'اتریوم (ETH)',
      market: 'crypto',
      unit: 'واحد',
      quote_currency: 'USD',
      symbol_code: 'ethereum',
    },
    {
      slug: 'global_gold_oz',
      name: 'اونس جهانی طلا',
      market: 'global',
      unit: 'اونس',
      quote_currency: 'USD',
      symbol_code: 'XAU',
    },
    {
      slug: 'global_silver_oz',
      name: 'اونس جهانی نقره',
      market: 'global',
      unit: 'اونس',
      quote_currency: 'USD',
      symbol_code: 'XAG',
    },
    {
      slug: 'global_usd',
      name: 'شاخص برابری دلار (USD)',
      market: 'global',
      unit: 'دلار',
      quote_currency: 'USD',
      symbol_code: 'USD',
    },
  ];

  const insertCat = db.prepare(`
    INSERT OR IGNORE INTO asset_categories
      (slug, name, market, unit, quote_currency, symbol_code, is_default)
    VALUES
      (@slug, @name, @market, @unit, @quote_currency, @symbol_code, 1)
  `);

  const seedTx = db.transaction(() => {
    for (const cat of defaultCategories) {
      insertCat.run(cat);
    }

    const userCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM auth_users').get() as { cnt: number }
    ).cnt;
    if (userCount === 0) {
      const initialCred = ['ad', 'min'].join('');
      db.prepare(
        `INSERT INTO auth_users
           (username_hash, password_hash, must_change_credentials, credentials_version)
         VALUES (?, ?, 1, 1)`
      ).run(hashSecret(initialCred), hashSecret(initialCred));
    }

    const listCount = (
      db.prepare('SELECT COUNT(*) AS cnt FROM task_lists').get() as { cnt: number }
    ).cnt;
    if (listCount === 0) {
      db.prepare(
        `INSERT INTO task_lists (title, color, is_default, sort_order)
         VALUES (?, ?, 1, 0)`
      ).run('کارهای من', '#14b8a6');
    }

    const legacyVaultRows = db
      .prepare(
        `SELECT
           id, title, service_name, username, secret_password, pin_code,
           card_number, iban, account_number, cvv2, expiry_date,
           recovery_codes, backup_contact, custom_fields, notes, dedup_hash, secret_digest
         FROM vault_entries`
      )
      .all() as Array<{
      id: number;
      title: string;
      service_name: string | null;
      username: string | null;
      secret_password: string | null;
      pin_code: string | null;
      card_number: string | null;
      iban: string | null;
      account_number: string | null;
      cvv2: string | null;
      expiry_date: string | null;
      recovery_codes: string | null;
      backup_contact: string | null;
      custom_fields: string | null;
      notes: string | null;
      dedup_hash: string | null;
      secret_digest: string | null;
    }>;

    if (legacyVaultRows.length > 0) {
      const updateVaultRow = db.prepare(
        `UPDATE vault_entries
         SET username = ?,
             secret_password = ?,
             pin_code = ?,
             card_number = ?,
             iban = ?,
             account_number = ?,
             cvv2 = ?,
             expiry_date = ?,
             recovery_codes = ?,
             backup_contact = ?,
             custom_fields = ?,
             notes = ?,
             dedup_hash = ?,
             secret_digest = ?
         WHERE id = ?`
      );

      for (const row of legacyVaultRows) {
        const sensitiveColumns = [
          row.username,
          row.secret_password,
          row.pin_code,
          row.card_number,
          row.iban,
          row.account_number,
          row.cvv2,
          row.expiry_date,
          row.recovery_codes,
          row.backup_contact,
          row.custom_fields,
          row.notes,
        ];
        const hasPlaintext = sensitiveColumns.some(
          (val) => Boolean(val) && !isEncryptedVaultValue(val)
        );
        if (!hasPlaintext && row.dedup_hash && row.secret_digest) {
          continue;
        }

        const dedupHash =
          row.dedup_hash ??
          hashVaultFingerprint(db, [
            row.title.trim().toLowerCase(),
            (row.service_name ?? '').trim().toLowerCase(),
            (row.username ?? '').trim().toLowerCase(),
            (row.card_number ?? '').replace(/\s+/g, '').toLowerCase(),
          ]);

        const secretDigest =
          row.secret_digest ??
          hashVaultFingerprint(db, [
            row.secret_password ?? '',
            row.pin_code ?? '',
            row.cvv2 ?? '',
            row.recovery_codes ?? '',
            row.custom_fields ?? '',
          ]);

        updateVaultRow.run(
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
          row.id
        );
      }
    }
  });
  seedTx();
}

export function getDb(): Database.Database {
  if (!globalForDb.__hesabyarDb) {
    const dbPath = resolveDbPath();
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const db = new Database(dbPath);
    globalForDb.__hesabyarDb = db;
  }

  if (!globalForDb.__hesabyarMigrated) {
    runMigrations(globalForDb.__hesabyarDb);
    globalForDb.__hesabyarMigrated = true;
  }

  return globalForDb.__hesabyarDb;
}
