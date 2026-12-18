import crypto from 'node:crypto';
import type Database from 'better-sqlite3';
import { getDb } from '@/lib/db';
import {
  decryptVaultField,
  encryptVaultField,
  hashVaultFingerprint,
} from '@/lib/vault-crypto';
import type {
  VaultCategory,
  VaultCustomField,
  VaultEntry,
  VaultEntryInput,
} from '@/types/vault';

const ALLOWED_CATEGORIES: readonly VaultCategory[] = [
  'bank_card',
  'bank_account',
  'social_account',
  'website',
  'app',
  'recovery_codes',
  'crypto_wallet',
  'server',
  'other',
];

export class VaultValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VaultValidationError';
  }
}

function normalizeOptionalString(
  raw: unknown,
  maxLength: number,
  fieldLabel: string
): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new VaultValidationError(`مقدار فیلد «${fieldLabel}» نامعتبر است.`);
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    throw new VaultValidationError(
      `طول فیلد «${fieldLabel}» نباید بیشتر از ${maxLength} کاراکتر باشد.`
    );
  }
  return trimmed;
}

function normalizeOptionalSecret(
  raw: unknown,
  maxLength: number,
  fieldLabel: string
): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new VaultValidationError(`مقدار فیلد «${fieldLabel}» نامعتبر است.`);
  }
  if (raw.length === 0) return null;
  if (raw.length > maxLength) {
    throw new VaultValidationError(
      `طول فیلد «${fieldLabel}» نباید بیشتر از ${maxLength} کاراکتر باشد.`
    );
  }
  return raw;
}

function normalizeMultilineSecret(
  raw: unknown,
  maxLength: number,
  fieldLabel: string
): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new VaultValidationError(`مقدار فیلد «${fieldLabel}» نامعتبر است.`);
  }
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (!normalized) return null;
  if (normalized.length > maxLength) {
    throw new VaultValidationError(
      `طول فیلد «${fieldLabel}» نباید بیشتر از ${maxLength} کاراکتر باشد.`
    );
  }
  return normalized;
}

function normalizeSafeUrl(raw: unknown): string | null {
  const val = normalizeOptionalString(raw, 500, 'آدرس وب‌سایت');
  if (!val) return null;

  const candidate = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(val)
    ? val
    : `https://${val}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new VaultValidationError(
        'آدرس وب‌سایت باید فقط با http:// یا https:// شروع شود.'
      );
    }
    return parsed.toString();
  } catch (err) {
    if (err instanceof VaultValidationError) throw err;
    throw new VaultValidationError('فرمت آدرس وب‌سایت معتبر نیست.');
  }
}

function normalizeCustomFields(raw: unknown): VaultCustomField[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new VaultValidationError('فرمت فیلدهای سفارشی نامعتبر است.');
  }
  if (raw.length > 30) {
    throw new VaultValidationError('حداکثر ۳۰ فیلد سفارشی برای هر رکورد مجاز است.');
  }

  const normalized: VaultCustomField[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new VaultValidationError(`ساختار فیلد سفارشی ردیف ${i + 1} نامعتبر است.`);
    }
    const obj = item as Record<string, unknown>;
    const label = typeof obj.label === 'string' ? obj.label.trim() : '';
    const value = typeof obj.value === 'string' ? obj.value : '';

    if (!label && !value.trim()) {
      continue;
    }
    if (!label) {
      throw new VaultValidationError(
        `برای فیلد سفارشی ردیف ${i + 1} وارد کردن نام فیلد الزامی است.`
      );
    }
    if (label.length > 80) {
      throw new VaultValidationError(
        `نام فیلد «${label.slice(0, 20)}...» نباید بیشتر از ۸۰ کاراکتر باشد.`
      );
    }
    if (value.length > 2000) {
      throw new VaultValidationError(
        `مقدار فیلد «${label}» نباید بیشتر از ۲۰۰۰ کاراکتر باشد.`
      );
    }

    const rawId =
      typeof obj.id === 'string' && obj.id.trim().length > 0 && obj.id.trim().length <= 64
        ? obj.id.trim()
        : crypto.randomUUID();

    normalized.push({
      id: rawId,
      label,
      value,
      is_secret: Boolean(obj.is_secret),
    });
  }

  return normalized;
}

function serializeCustomFields(fields: VaultCustomField[] | undefined): string | null {
  if (!fields || fields.length === 0) return null;
  return JSON.stringify(fields);
}

function parseCustomFields(raw: string | null | undefined): VaultCustomField[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const result: VaultCustomField[] = [];
    for (const item of parsed) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.label !== 'string' || !obj.label.trim()) continue;
      result.push({
        id:
          typeof obj.id === 'string' && obj.id.trim()
            ? obj.id.trim()
            : crypto.randomUUID(),
        label: obj.label.trim(),
        value: typeof obj.value === 'string' ? obj.value : '',
        is_secret: Boolean(obj.is_secret),
      });
    }
    return result;
  } catch {
    return [];
  }
}

export function validateVaultEntryInput(raw: unknown): VaultEntryInput {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new VaultValidationError('ساختار درخواست نامعتبر است.');
  }
  const body = raw as Record<string, unknown>;

  const title = normalizeOptionalString(body.title, 120, 'عنوان');
  if (!title) {
    throw new VaultValidationError('وارد کردن عنوان برای رکورد الزامی است.');
  }

  const categoryRaw = body.category;
  const category: VaultCategory =
    typeof categoryRaw === 'string' &&
    ALLOWED_CATEGORIES.includes(categoryRaw as VaultCategory)
      ? (categoryRaw as VaultCategory)
      : 'other';

  return {
    title,
    category,
    service_name: normalizeOptionalString(body.service_name, 120, 'نام بانک یا سرویس'),
    url: normalizeSafeUrl(body.url),
    username: normalizeOptionalString(body.username, 200, 'نام کاربری / شناسه'),
    secret_password: normalizeOptionalSecret(body.secret_password, 2000, 'رمز عبور'),
    pin_code: normalizeOptionalSecret(body.pin_code, 200, 'رمز اول / پین‌کد'),
    card_number: normalizeOptionalString(body.card_number, 32, 'شماره کارت'),
    iban: normalizeOptionalString(body.iban, 64, 'شماره شبا'),
    account_number: normalizeOptionalString(body.account_number, 64, 'شماره حساب'),
    cvv2: normalizeOptionalSecret(body.cvv2, 16, 'CVV2'),
    expiry_date: normalizeOptionalString(body.expiry_date, 20, 'تاریخ انقضا'),
    recovery_codes: normalizeMultilineSecret(
      body.recovery_codes,
      6000,
      'کدهای ریکاوری و بکاپ'
    ),
    backup_contact: normalizeOptionalString(
      body.backup_contact,
      250,
      'ایمیل یا شماره بازیابی'
    ),
    custom_fields: normalizeCustomFields(body.custom_fields),
    notes: normalizeOptionalString(body.notes, 4000, 'توضیحات'),
    is_favorite: Boolean(body.is_favorite),
  };
}

interface RawVaultDbRow extends Omit<VaultEntry, 'custom_fields'> {
  custom_fields: string | null;
}

function decryptVaultRow(db: Database.Database, row: RawVaultDbRow): VaultEntry {
  const decryptedCustomFields = decryptVaultField(db, row.custom_fields);
  return {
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
    custom_fields: parseCustomFields(decryptedCustomFields),
    notes: decryptVaultField(db, row.notes),
  };
}

function computeEntryHashes(
  db: Database.Database,
  entry: {
    title: string;
    service_name?: string | null;
    username?: string | null;
    card_number?: string | null;
    secret_password?: string | null;
    pin_code?: string | null;
    cvv2?: string | null;
    recovery_codes?: string | null;
    custom_fields?: VaultCustomField[];
  }
): { dedupHash: string; secretDigest: string } {
  const dedupHash = hashVaultFingerprint(db, [
    entry.title.trim().toLowerCase(),
    (entry.service_name ?? '').trim().toLowerCase(),
    (entry.username ?? '').trim().toLowerCase(),
    (entry.card_number ?? '').replace(/\s+/g, '').toLowerCase(),
  ]);

  const secretDigest = hashVaultFingerprint(db, [
    entry.secret_password ?? '',
    entry.pin_code ?? '',
    entry.cvv2 ?? '',
    entry.recovery_codes ?? '',
    serializeCustomFields(entry.custom_fields) ?? '',
  ]);

  return { dedupHash, secretDigest };
}

export function listVaultEntries(): VaultEntry[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
         id, title, category, service_name, url, username,
         secret_password, pin_code, card_number, iban, account_number,
         cvv2, expiry_date, recovery_codes, backup_contact, custom_fields, notes,
         is_favorite, sort_order, created_at, updated_at
       FROM vault_entries
       ORDER BY is_favorite DESC, updated_at DESC, id DESC`
    )
    .all() as RawVaultDbRow[];

  return rows.map((row) => decryptVaultRow(db, row));
}

export function getVaultEntryById(id: number): VaultEntry | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
         id, title, category, service_name, url, username,
         secret_password, pin_code, card_number, iban, account_number,
         cvv2, expiry_date, recovery_codes, backup_contact, custom_fields, notes,
         is_favorite, sort_order, created_at, updated_at
       FROM vault_entries
       WHERE id = ?`
    )
    .get(id) as RawVaultDbRow | undefined;

  return row ? decryptVaultRow(db, row) : null;
}

export function createVaultEntry(input: VaultEntryInput): VaultEntry {
  const db = getDb();
  const { dedupHash, secretDigest } = computeEntryHashes(db, input);
  const customFieldsJson = serializeCustomFields(input.custom_fields);

  const res = db
    .prepare(
      `INSERT INTO vault_entries (
         title, category, service_name, url, username,
         secret_password, pin_code, card_number, iban, account_number,
         cvv2, expiry_date, recovery_codes, backup_contact, custom_fields, notes,
         dedup_hash, secret_digest, is_favorite
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.title,
      input.category,
      input.service_name ?? null,
      input.url ?? null,
      encryptVaultField(db, input.username),
      encryptVaultField(db, input.secret_password),
      encryptVaultField(db, input.pin_code),
      encryptVaultField(db, input.card_number),
      encryptVaultField(db, input.iban),
      encryptVaultField(db, input.account_number),
      encryptVaultField(db, input.cvv2),
      encryptVaultField(db, input.expiry_date),
      encryptVaultField(db, input.recovery_codes),
      encryptVaultField(db, input.backup_contact),
      encryptVaultField(db, customFieldsJson),
      encryptVaultField(db, input.notes),
      dedupHash,
      secretDigest,
      input.is_favorite ? 1 : 0
    );

  const created = getVaultEntryById(Number(res.lastInsertRowid));
  if (!created) {
    throw new Error('Failed to load created vault entry');
  }
  return created;
}

export function updateVaultEntry(id: number, input: VaultEntryInput): VaultEntry | null {
  const db = getDb();
  const existing = getVaultEntryById(id);
  if (!existing) return null;

  const { dedupHash, secretDigest } = computeEntryHashes(db, input);
  const customFieldsJson = serializeCustomFields(input.custom_fields);

  db.prepare(
    `UPDATE vault_entries
     SET title = ?,
         category = ?,
         service_name = ?,
         url = ?,
         username = ?,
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
         secret_digest = ?,
         is_favorite = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    input.title,
    input.category,
    input.service_name ?? null,
    input.url ?? null,
    encryptVaultField(db, input.username),
    encryptVaultField(db, input.secret_password),
    encryptVaultField(db, input.pin_code),
    encryptVaultField(db, input.card_number),
    encryptVaultField(db, input.iban),
    encryptVaultField(db, input.account_number),
    encryptVaultField(db, input.cvv2),
    encryptVaultField(db, input.expiry_date),
    encryptVaultField(db, input.recovery_codes),
    encryptVaultField(db, input.backup_contact),
    encryptVaultField(db, customFieldsJson),
    encryptVaultField(db, input.notes),
    dedupHash,
    secretDigest,
    input.is_favorite ? 1 : 0,
    id
  );

  return getVaultEntryById(id);
}

export function toggleVaultEntryFavorite(
  id: number,
  isFavorite: boolean
): VaultEntry | null {
  const db = getDb();
  const res = db
    .prepare(
      `UPDATE vault_entries
       SET is_favorite = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    )
    .run(isFavorite ? 1 : 0, id);

  if (res.changes === 0) return null;
  return getVaultEntryById(id);
}

export function deleteVaultEntry(id: number): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM vault_entries WHERE id = ?').run(id);
  return res.changes > 0;
}

export function importVaultEntries(
  rawEntries: unknown[],
  options?: { skipDuplicates?: boolean }
): {
  imported_count: number;
  skipped_count: number;
  entries: VaultEntry[];
} {
  if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
    throw new VaultValidationError('هیچ ردیفی برای ورود به گاوصندوق ارسال نشده است.');
  }
  if (rawEntries.length > 500) {
    throw new VaultValidationError(
      'حداکثر ۵۰۰ رکورد در هر مرحله قابل ورود از فایل اکسل است.'
    );
  }

  const validatedList: VaultEntryInput[] = [];
  for (let i = 0; i < rawEntries.length; i += 1) {
    try {
      validatedList.push(validateVaultEntryInput(rawEntries[i]));
    } catch (err) {
      const msg =
        err instanceof VaultValidationError
          ? err.message
          : 'اطلاعات ردیف نامعتبر است.';
      throw new VaultValidationError(`ردیف ${i + 1}: ${msg}`);
    }
  }

  const db = getDb();
  const skipDuplicates = options?.skipDuplicates ?? true;

  const tx = db.transaction(() => {
    const existingHashes = new Set<string>();
    if (skipDuplicates) {
      const existingRows = db
        .prepare(
          'SELECT title, service_name, username, card_number, dedup_hash FROM vault_entries'
        )
        .all() as Array<{
        title: string;
        service_name: string | null;
        username: string | null;
        card_number: string | null;
        dedup_hash: string | null;
      }>;
      for (const row of existingRows) {
        if (row.dedup_hash) {
          existingHashes.add(row.dedup_hash);
        } else {
          const { dedupHash } = computeEntryHashes(db, {
            title: row.title,
            service_name: row.service_name,
            username: decryptVaultField(db, row.username),
            card_number: decryptVaultField(db, row.card_number),
          });
          existingHashes.add(dedupHash);
        }
      }
    }

    const insertStmt = db.prepare(
      `INSERT INTO vault_entries (
         title, category, service_name, url, username,
         secret_password, pin_code, card_number, iban, account_number,
         cvv2, expiry_date, recovery_codes, backup_contact, custom_fields, notes,
         dedup_hash, secret_digest, is_favorite
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const insertedIds: number[] = [];
    let skippedCount = 0;

    for (const item of validatedList) {
      const { dedupHash, secretDigest } = computeEntryHashes(db, item);
      if (skipDuplicates && existingHashes.has(dedupHash)) {
        skippedCount += 1;
        continue;
      }
      existingHashes.add(dedupHash);

      const customFieldsJson = serializeCustomFields(item.custom_fields);

      const res = insertStmt.run(
        item.title,
        item.category,
        item.service_name ?? null,
        item.url ?? null,
        encryptVaultField(db, item.username),
        encryptVaultField(db, item.secret_password),
        encryptVaultField(db, item.pin_code),
        encryptVaultField(db, item.card_number),
        encryptVaultField(db, item.iban),
        encryptVaultField(db, item.account_number),
        encryptVaultField(db, item.cvv2),
        encryptVaultField(db, item.expiry_date),
        encryptVaultField(db, item.recovery_codes),
        encryptVaultField(db, item.backup_contact),
        encryptVaultField(db, customFieldsJson),
        encryptVaultField(db, item.notes),
        dedupHash,
        secretDigest,
        item.is_favorite ? 1 : 0
      );
      insertedIds.push(Number(res.lastInsertRowid));
    }

    return {
      imported_count: insertedIds.length,
      skipped_count: skippedCount,
      entries: listVaultEntries(),
    };
  });

  return tx();
}
