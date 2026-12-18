'use client';

import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile, { type Sheet, type SheetData } from 'write-excel-file/browser';
import type { VaultCategory, VaultEntryInput } from '@/types/vault';
import { normalizeDigits } from '@/features/vault/vault-utils';

export type VaultImportFieldKey =
  | 'ignore'
  | 'title'
  | 'category'
  | 'service_name'
  | 'username'
  | 'secret_password'
  | 'pin_code'
  | 'card_number'
  | 'cvv2'
  | 'expiry_date'
  | 'account_number'
  | 'iban'
  | 'recovery_codes'
  | 'backup_contact'
  | 'url'
  | 'notes'
  | 'is_favorite';

export const VAULT_IMPORT_FIELD_OPTIONS: ReadonlyArray<{
  value: VaultImportFieldKey;
  label: string;
}> = [
  { value: 'ignore', label: 'نادیده گرفتن این ستون' },
  { value: 'title', label: 'عنوان رکورد (اجباری)' },
  { value: 'category', label: 'مدل / دسته‌بندی' },
  { value: 'service_name', label: 'نام بانک، سایت یا سرویس' },
  { value: 'username', label: 'نام کاربری / ایمیل / موبایل' },
  { value: 'secret_password', label: 'رمز عبور اصلی' },
  { value: 'pin_code', label: 'پین‌کد / رمز اول یا دوم' },
  { value: 'card_number', label: 'شماره کارت ۱۶ رقمی' },
  { value: 'cvv2', label: 'CVV2' },
  { value: 'expiry_date', label: 'تاریخ انقضا' },
  { value: 'account_number', label: 'شماره حساب' },
  { value: 'iban', label: 'شماره شبا (IBAN)' },
  { value: 'recovery_codes', label: 'کدهای ریکاوری / بکاپ' },
  { value: 'backup_contact', label: 'ایمیل یا شماره بازیابی' },
  { value: 'url', label: 'آدرس ورود (URL)' },
  { value: 'notes', label: 'توضیحات / نکات امنیتی' },
  { value: 'is_favorite', label: 'برگزیده (بله/خیر)' },
];

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_ROWS = 500;

export interface ParsedSpreadsheet {
  headers: string[];
  rows: string[][];
}

function cellToCleanString(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) {
    if (Number.isNaN(cell.getTime())) return '';
    return cell.toISOString().slice(0, 10);
  }
  if (typeof cell === 'boolean') {
    return cell ? 'بله' : 'خیر';
  }
  return String(cell).trim();
}

function detectCsvDelimiter(firstLine: string): ',' | ';' | '\t' {
  const counts = {
    ',': (firstLine.match(/,/g) ?? []).length,
    ';': (firstLine.match(/;/g) ?? []).length,
    '\t': (firstLine.match(/\t/g) ?? []).length,
  };
  if (counts[';'] > counts[','] && counts[';'] >= counts['\t']) return ';';
  if (counts['\t'] > counts[','] && counts['\t'] > counts[';']) return '\t';
  return ',';
}

function parseCsvText(rawText: string): string[][] {
  const cleanText = rawText.replace(/^\uFEFF/, '');
  const firstBreak = cleanText.search(/\r?\n/);
  const firstLine = firstBreak === -1 ? cleanText : cleanText.slice(0, firstBreak);
  const delimiter = detectCsvDelimiter(firstLine);

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim());
      rows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell.length > 0));
}

export async function parseVaultSpreadsheetFile(
  file: File
): Promise<ParsedSpreadsheet> {
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error('حجم فایل نباید بیشتر از ۵ مگابایت باشد.');
  }

  const lowerName = file.name.toLowerCase();
  let matrix: string[][] = [];

  if (lowerName.endsWith('.csv')) {
    const text = await file.text();
    matrix = parseCsvText(text);
  } else if (lowerName.endsWith('.xlsx')) {
    const sheetRows = await readSheet(file);
    matrix = sheetRows
      .map((row) => row.map((cell) => cellToCleanString(cell)))
      .filter((row) => row.some((cell) => cell.length > 0));
  } else if (lowerName.endsWith('.xls')) {
    throw new Error(
      'فرمت قدیمی .xls پشتیبانی نمی‌شود؛ لطفاً فایل را در اکسل با فرمت .xlsx یا .csv (UTF-8) ذخیره و دوباره انتخاب کنید.'
    );
  } else {
    throw new Error('فقط فایل‌های اکسل با پسوند .xlsx یا .csv پشتیبانی می‌شوند.');
  }

  if (matrix.length < 2) {
    throw new Error(
      'فایل باید حداقل شامل یک ردیف سرتیتر (Header) و یک ردیف داده باشد.'
    );
  }

  const rawHeaders = matrix[0];
  const maxCols = Math.max(
    rawHeaders.length,
    ...matrix.slice(1).map((r) => r.length)
  );
  const headers = Array.from({ length: maxCols }, (_, idx) => {
    const label = rawHeaders[idx]?.trim();
    return label || `ستون ${idx + 1}`;
  });

  const dataRows = matrix.slice(1, MAX_IMPORT_ROWS + 1).map((row) =>
    Array.from({ length: maxCols }, (_, idx) => row[idx] ?? '')
  );

  return {
    headers,
    rows: dataRows,
  };
}

function normalizeHeaderToken(header: string): string {
  return normalizeDigits(header)
    .toLowerCase()
    .replace(/[\u200c\u0640\-_/().:،]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function autoMapVaultHeaders(
  headers: string[]
): VaultImportFieldKey[] {
  const used = new Set<VaultImportFieldKey>();

  return headers.map((header) => {
    const h = normalizeHeaderToken(header);
    let matched: VaultImportFieldKey = 'ignore';

    if (
      h.startsWith('عنوان') ||
      h === 'نام' ||
      h === 'title' ||
      h === 'name' ||
      h === 'label' ||
      h === 'account name'
    ) {
      matched = 'title';
    } else if (
      h.includes('دسته') ||
      h.includes('مدل') ||
      h === 'category' ||
      h === 'group' ||
      h === 'type' ||
      h === 'نوع'
    ) {
      matched = 'category';
    } else if (
      h.includes('نام بانک') ||
      h.includes('سرویس') ||
      h === 'بانک' ||
      h === 'bank' ||
      h === 'service' ||
      h === 'service name' ||
      h === 'provider'
    ) {
      matched = 'service_name';
    } else if (
      h.includes('ریکاوری') ||
      h.includes('بکاپ') ||
      h.includes('پشتیبان') ||
      h.includes('recovery') ||
      h.includes('backup code') ||
      h.includes('seed')
    ) {
      matched = 'recovery_codes';
    } else if (
      h.includes('بازیابی') ||
      h.includes('backup email') ||
      h.includes('backup phone') ||
      h.includes('backup contact') ||
      h.includes('recovery email')
    ) {
      matched = 'backup_contact';
    } else if (
      h.includes('نام کاربری') ||
      h.includes('شناسه') ||
      h.includes('ایمیل') ||
      h === 'کاربری' ||
      h === 'username' ||
      h === 'user' ||
      h === 'login' ||
      h === 'email'
    ) {
      matched = 'username';
    } else if (
      h.includes('پین') ||
      h.includes('رمز اول') ||
      h.includes('رمز دوم') ||
      h.includes('pin')
    ) {
      matched = 'pin_code';
    } else if (
      h.includes('رمز عبور') ||
      h.includes('پسورد') ||
      h === 'رمز' ||
      h === 'password' ||
      h === 'pass' ||
      h === 'secret'
    ) {
      matched = 'secret_password';
    } else if (
      h.includes('شماره کارت') ||
      h === 'کارت' ||
      h === 'card' ||
      h === 'card number' ||
      h === 'card_number'
    ) {
      matched = 'card_number';
    } else if (h.includes('cvv')) {
      matched = 'cvv2';
    } else if (
      h.includes('انقضا') ||
      h.includes('expir') ||
      h === 'exp'
    ) {
      matched = 'expiry_date';
    } else if (
      h.includes('شماره حساب') ||
      h === 'حساب' ||
      h === 'account' ||
      h === 'account number' ||
      h === 'account_number'
    ) {
      matched = 'account_number';
    } else if (
      h.includes('شبا') ||
      h.includes('iban') ||
      h.includes('sheba')
    ) {
      matched = 'iban';
    } else if (
      h.includes('آدرس') ||
      h.includes('لینک') ||
      h.includes('وب') ||
      h === 'url' ||
      h === 'website' ||
      h === 'site'
    ) {
      matched = 'url';
    } else if (
      h.includes('توضیح') ||
      h.includes('یادداشت') ||
      h.includes('نکته') ||
      h === 'notes' ||
      h === 'note' ||
      h === 'description'
    ) {
      matched = 'notes';
    } else if (
      h.includes('برگزیده') ||
      h.includes('ستاره') ||
      h.includes('fav')
    ) {
      matched = 'is_favorite';
    }

    if (matched !== 'ignore' && used.has(matched)) {
      return 'ignore';
    }
    if (matched !== 'ignore') {
      used.add(matched);
    }
    return matched;
  });
}

export function normalizeVaultCategory(
  rawValue: string | undefined,
  hints?: { hasCardNumber?: boolean; hasRecoveryCodes?: boolean; hasPassword?: boolean }
): VaultCategory {
  const val = normalizeHeaderToken(rawValue ?? '');
  if (!val) {
    if (hints?.hasCardNumber) return 'bank_card';
    if (hints?.hasRecoveryCodes && !hints?.hasPassword) return 'recovery_codes';
    return 'other';
  }

  if (val === 'bank_card' || val.includes('کارت') || val.includes('card')) {
    return 'bank_card';
  }
  if (
    val === 'bank_account' ||
    val.includes('اینترنت بانک') ||
    val.includes('حساب بانکی') ||
    val.includes('بانک') ||
    val.includes('bank')
  ) {
    return 'bank_account';
  }
  if (
    val === 'recovery_codes' ||
    val.includes('ریکاوری') ||
    val.includes('بکاپ') ||
    val.includes('بازیابی') ||
    val.includes('recovery') ||
    val.includes('backup')
  ) {
    return 'recovery_codes';
  }
  if (
    val === 'social_account' ||
    val.includes('شبکه اجتماعی') ||
    val.includes('حساب اینترنتی') ||
    val.includes('فیس بوک') ||
    val.includes('اینستاگرام') ||
    val.includes('تلگرام') ||
    val.includes('social') ||
    val.includes('facebook') ||
    val.includes('instagram') ||
    val.includes('gmail')
  ) {
    return 'social_account';
  }
  if (
    val === 'website' ||
    val.includes('سایت') ||
    val.includes('پنل') ||
    val.includes('وب') ||
    val.includes('web') ||
    val.includes('site')
  ) {
    return 'website';
  }
  if (
    val === 'app' ||
    val.includes('اپلیکیشن') ||
    val.includes('اپ') ||
    val.includes('نرم افزار') ||
    val.includes('برنامه')
  ) {
    return 'app';
  }
  if (
    val === 'crypto_wallet' ||
    val.includes('کیف پول') ||
    val.includes('رمز ارز') ||
    val.includes('رمزارز') ||
    val.includes('صرافی') ||
    val.includes('crypto') ||
    val.includes('wallet')
  ) {
    return 'crypto_wallet';
  }
  if (
    val === 'server' ||
    val.includes('سرور') ||
    val.includes('شبکه') ||
    val.includes('server') ||
    val.includes('ssh')
  ) {
    return 'server';
  }
  return 'other';
}

function parseFavoriteFlag(rawValue: string | undefined): boolean {
  if (!rawValue) return false;
  const val = rawValue.trim().toLowerCase();
  return (
    val === '1' ||
    val === 'true' ||
    val === 'yes' ||
    val === 'بله' ||
    val === 'آری' ||
    val === '★' ||
    val === '*'
  );
}

function normalizeImportedRecoveryCodes(rawValue: string | undefined): string | null {
  if (!rawValue) return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return null;
  if (!trimmed.includes('\n') && trimmed.includes('|')) {
    return trimmed
      .split(/\s*\|\s*/)
      .map((part) => part.trim())
      .filter(Boolean)
      .join('\n');
  }
  return trimmed;
}

export interface PreviewImportRow {
  rowNumber: number;
  entry: VaultEntryInput;
  warning: string | null;
  error: string | null;
}

export function buildVaultImportPreview(
  rows: string[][],
  mapping: VaultImportFieldKey[]
): PreviewImportRow[] {
  return rows.map((row, idx) => {
    const record: Partial<Record<Exclude<VaultImportFieldKey, 'ignore'>, string>> =
      {};

    mapping.forEach((fieldKey, colIdx) => {
      if (fieldKey === 'ignore') return;
      const cell = row[colIdx] ?? '';
      if (cell.trim()) {
        record[fieldKey] = cell.trim();
      }
    });

    const title = record.title?.trim() ?? '';
    const cardNumber = record.card_number?.trim() || null;
    const recoveryCodes = normalizeImportedRecoveryCodes(record.recovery_codes);
    const category = normalizeVaultCategory(record.category, {
      hasCardNumber: Boolean(cardNumber),
      hasRecoveryCodes: Boolean(recoveryCodes),
      hasPassword: Boolean(record.secret_password?.trim()),
    });

    let urlValue: string | null = record.url?.trim() || null;
    let warning: string | null = null;

    if (urlValue) {
      const candidate = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(urlValue)
        ? urlValue
        : `https://${urlValue}`;
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          urlValue = null;
          warning = 'آدرس اینترنتی نامعتبر حذف شد';
        } else {
          urlValue = parsed.toString();
        }
      } catch {
        urlValue = null;
        warning = 'فرمت آدرس وب‌سایت نامعتبر بود و نادیده گرفته شد';
      }
    }

    const entry: VaultEntryInput = {
      title,
      category,
      service_name: record.service_name || null,
      url: urlValue,
      username: record.username || null,
      secret_password: record.secret_password || null,
      pin_code: record.pin_code || null,
      card_number: cardNumber,
      iban: record.iban || null,
      account_number: record.account_number || null,
      cvv2: record.cvv2 || null,
      expiry_date: record.expiry_date || null,
      recovery_codes: recoveryCodes,
      backup_contact: record.backup_contact || null,
      notes: record.notes || null,
      is_favorite: parseFavoriteFlag(record.is_favorite),
    };

    const error = !title ? 'عنوان رکورد خالی است' : null;

    return {
      rowNumber: idx + 2,
      entry,
      warning,
      error,
    };
  });
}

export function buildVaultTemplateSheets<FileContent = Blob>(): Sheet<FileContent>[] {
  const headers = [
    'عنوان رکورد (اجباری)',
    'مدل / دسته‌بندی',
    'نام بانک، سایت یا سرویس',
    'نام کاربری / ایمیل / موبایل',
    'رمز عبور اصلی',
    'پین‌کد / رمز اول یا دوم',
    'شماره کارت ۱۶ رقمی',
    'CVV2',
    'تاریخ انقضا',
    'شماره حساب',
    'شماره شبا (IBAN)',
    'کدهای ریکاوری / بکاپ',
    'ایمیل یا شماره بازیابی',
    'آدرس ورود (URL)',
    'توضیحات / نکات امنیتی',
    'برگزیده (بله/خیر)',
  ];

  const headerRow = headers.map((label) => ({
    value: label,
    type: String,
    fontWeight: 'bold' as const,
    fontSize: 11,
    backgroundColor: '#0F766E',
    textColor: '#FFFFFF',
    align: 'center' as const,
    alignVertical: 'center' as const,
    wrap: true,
    height: 34,
    borderColor: '#0D9488',
    borderStyle: 'thin' as const,
  }));

  const makeSampleRow = (
    values: string[],
    rowIndex: number,
    rowHeight = 28
  ) => {
    const bg = rowIndex % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
    const ltrColumns = new Set([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);

    return values.map((val, colIdx) => ({
      value: val,
      type: String,
      fontSize: 10,
      backgroundColor: bg,
      textColor: '#0F172A',
      align: (colIdx === 15 ? 'center' : ltrColumns.has(colIdx) ? 'left' : 'right') as
        | 'left'
        | 'center'
        | 'right',
      alignVertical: 'center' as const,
      wrap: true,
      height: rowHeight,
      borderColor: '#CBD5E1',
      borderStyle: 'thin' as const,
    }));
  };

  const sampleRows = [
    makeSampleRow(
      [
        'کارت حقوق بانک ملت',
        'کارت بانکی',
        'بانک ملت',
        '',
        'MellatWeb#1405',
        '1234',
        '6104337800001111',
        '567',
        '1408/06',
        '1234567890',
        'IR120120000000123456789000',
        '',
        '09120001122',
        'https://ebanking.bankmellat.ir',
        'کارت اصلی دریافت حقوق',
        'بله',
      ],
      0,
      30
    ),
    makeSampleRow(
      [
        'حساب فیس‌بوک شخصی',
        'حساب اینترنتی / شبکه اجتماعی',
        'Facebook',
        'ali.rezaei@gmail.com',
        'FbStrong!2026#99',
        '',
        '',
        '',
        '',
        '',
        '',
        '8492 1044 | 3920 5518 | 7741 9032',
        'backup.ali@yahoo.com',
        'https://www.facebook.com',
        'ورود دو مرحله‌ای با Authenticator فعال است',
        'بله',
      ],
      1,
      40
    ),
    makeSampleRow(
      [
        'کدهای ریکاوری جیمیل کاری',
        'کدهای ریکاوری و بکاپ',
        'Google Account',
        'work.team@gmail.com',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '4819-2034\n9501-7723\n6182-4490\n2739-8815',
        '09123456789',
        'https://myaccount.google.com/security',
        'کدهای یک‌بارمصرف بازیابی ورود دو مرحله‌ای',
        'خیر',
      ],
      2,
      54
    ),
    makeSampleRow(
      [
        'اپلیکیشن همراه بانک پاسارگاد',
        'اپلیکیشن و نرم‌افزار',
        'بانک پاسارگاد',
        '09121112233',
        'PasargadApp@88',
        '2580',
        '',
        '',
        '',
        '201-810-123456-1',
        'IR850570020181001234567001',
        '',
        'ali.rezaei@gmail.com',
        '',
        'رمز دوم و رمز اپلیکیشن موبایل',
        'خیر',
      ],
      3,
      30
    ),
  ];

  const mainSheetData: SheetData = [headerRow, ...sampleRows];

  const guideHeader = [
    'نام ستون در برگه اول',
    'الزام',
    'کاربرد و توضیحات',
    'مثال یا مقادیر مجاز',
  ].map((label) => ({
    value: label,
    type: String,
    fontWeight: 'bold' as const,
    fontSize: 11,
    backgroundColor: '#1E293B',
    textColor: '#FFFFFF',
    align: 'center' as const,
    alignVertical: 'center' as const,
    wrap: true,
    height: 30,
    borderColor: '#334155',
    borderStyle: 'thin' as const,
  }));

  const guideEntries: Array<[string, string, string, string]> = [
    [
      'عنوان رکورد (اجباری)',
      'اجباری',
      'نام نمایشی رکورد در لیست گاوصندوق (تنها ستون اجباری)',
      'کارت ملت / حساب فیس‌بوک',
    ],
    [
      'مدل / دسته‌بندی',
      'توصیه‌شده',
      'نوع قالب نگهداری رمز را مشخص می‌کند تا فیلدهای متناسب نمایش داده شوند',
      'کارت بانکی | حساب و اینترنت‌بانک | حساب اینترنتی / شبکه اجتماعی | سایت و پنل وب | اپلیکیشن و نرم‌افزار | کدهای ریکاوری و بکاپ | کیف پول رمزارز و صرافی | سرور و شبکه | سایر',
    ],
    [
      'نام بانک، سایت یا سرویس',
      'اختیاری',
      'نام بانک، شبکه اجتماعی، برنامه یا ارائه‌دهنده سرویس',
      'بانک ملت / Facebook / Instagram / Google',
    ],
    [
      'نام کاربری / ایمیل / موبایل',
      'اختیاری',
      'شناسه ورود به حساب اینترنتی، ایمیل یا شماره موبایل ثبت‌شده',
      'user@gmail.com یا 09120001122',
    ],
    [
      'رمز عبور اصلی',
      'اختیاری',
      'رمز ورود حساب، اینترنت‌بانک یا برنامه (در دیتابیس رمزنگاری و هش می‌شود)',
      'StrongPass!2026',
    ],
    [
      'پین‌کد / رمز اول یا دوم',
      'اختیاری',
      'رمز ۴ رقمی کارت عابربانک، پین برنامه یا رمز دوم ثابت',
      '1234',
    ],
    [
      'شماره کارت ۱۶ رقمی',
      'اختیاری',
      'مخصوص مدل کارت بانکی (برای جلوگیری از تبدیل به عدد علمی، فرمت متنی بگذارید)',
      '6104337800001111',
    ],
    [
      'CVV2 و تاریخ انقضا',
      'اختیاری',
      'کد امنیتی پشت کارت و تاریخ انقضای کارت بانکی',
      'CVV2: 567 · انقضا: 1408/06',
    ],
    [
      'شماره حساب و شبا',
      'اختیاری',
      'شماره حساب بانکی و کد ۲۶ کاراکتری شبا',
      'IR120120000000123456789000',
    ],
    [
      'کدهای ریکاوری / بکاپ',
      'اختیاری',
      'کدهای بازیابی 2FA، بکاپ کدها یا عبارت بازیابی (می‌توانید با | یا خط جدید جدا کنید)',
      '4819-2034 | 9501-7723',
    ],
    [
      'ایمیل یا شماره بازیابی',
      'اختیاری',
      'ایمیل پشتیبان یا شماره موبایل متصل برای بازیابی حساب',
      'backup@yahoo.com',
    ],
    [
      'برگزیده (بله/خیر)',
      'اختیاری',
      'نمایش در لیست موارد برگزیده با علامت ستاره',
      'بله یا خیر',
    ],
  ];

  const guideRows = guideEntries.map((row, idx) =>
    row.map((val, colIdx) => ({
      value: val,
      type: String,
      fontSize: 10,
      backgroundColor: idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC',
      textColor: '#0F172A',
      align: (colIdx === 1 ? 'center' : 'right') as 'center' | 'right',
      alignVertical: 'center' as const,
      wrap: true,
      height: colIdx === 3 && idx === 1 ? 46 : 34,
      borderColor: '#CBD5E1',
      borderStyle: 'thin' as const,
    }))
  );

  const guideSheetData: SheetData = [guideHeader, ...guideRows];

  return [
    {
      data: mainSheetData,
      sheet: 'رمزها و کارت‌ها',
      rightToLeft: true,
      stickyRowsCount: 1,
      columns: [
        { width: 25 },
        { width: 26 },
        { width: 22 },
        { width: 25 },
        { width: 20 },
        { width: 20 },
        { width: 22 },
        { width: 11 },
        { width: 13 },
        { width: 20 },
        { width: 29 },
        { width: 32 },
        { width: 24 },
        { width: 30 },
        { width: 28 },
        { width: 15 },
      ],
    },
    {
      data: guideSheetData,
      sheet: 'راهنمای پر کردن',
      rightToLeft: true,
      stickyRowsCount: 1,
      columns: [
        { width: 26 },
        { width: 14 },
        { width: 46 },
        { width: 52 },
      ],
    },
  ];
}

export async function downloadVaultExcelTemplate(): Promise<void> {
  const sheets = buildVaultTemplateSheets<Blob>();
  const blob = await writeXlsxFile(sheets, {
    fontFamily: 'Tahoma',
    fontSize: 10,
  }).toBlob();

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'hesabyar-vault-template.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
