'use client';

import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile, { type Sheet, type SheetData } from 'write-excel-file/browser';
import { getTehranIsoDate, jalaliToIsoDate } from '@/lib/jalali';
import type { BankAccount, ExpenseCategoryKey } from '@/types/finance';

export interface ParsedExpenseDraft {
  id: string;
  selected: boolean;
  title: string;
  category: ExpenseCategoryKey;
  amount_irt: number;
  original_amount_raw: number;
  detected_currency: 'IRR' | 'IRT' | null;
  expense_date: string;
  account_id: string;
  detected_bank: string | null;
  detected_card_last4: string | null;
  notes: string;
  is_deposit_warning: boolean;
  raw_snippet: string;
}

export const MAX_EXPENSE_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_EXPENSE_IMPORT_ROWS = 300;

export function normalizePersianDigits(input: string): string {
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  let out = input
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/٬/g, ',')
    .replace(/٫/g, '.');
  for (let i = 0; i < 10; i += 1) {
    out = out.replaceAll(persian[i], String(i)).replaceAll(arabic[i], String(i));
  }
  return out;
}

const KNOWN_BANKS = [
  'بلوبانک',
  'بلو',
  'ملی',
  'ملت',
  'صادرات',
  'تجارت',
  'سپه',
  'پاسارگاد',
  'سامان',
  'پارسیان',
  'اقتصاد نوین',
  'کشاورزی',
  'مسکن',
  'رفاه',
  'شهر',
  'سینا',
  'آینده',
  'رسالت',
  'مهر ایران',
  'پست بانک',
  'گردشگری',
  'ایران زمین',
  'خاورمیانه',
  'سرمایه',
  'کارآفرین',
  'دی',
] as const;

const CATEGORY_KEYWORDS: Array<{
  category: ExpenseCategoryKey;
  keywords: string[];
}> = [
  {
    category: 'food',
    keywords: [
      'سوپرمارکت',
      'سوپر',
      'هایپر',
      'فروشگاه مواد',
      'نانوایی',
      'نان',
      'میوه',
      'تره بار',
      'پروتئین',
      'قصابی',
      'مرغ',
      'لبنیات',
      'افق کوروش',
      'جانبو',
      'رفاه',
      'شهروند',
      'اسنپ فود',
      'اکالا',
      'خوراک',
      'شیرینی',
    ],
  },
  {
    category: 'entertainment',
    keywords: [
      'رستوران',
      'کافه',
      'قهوه',
      'فست فود',
      'پیتزا',
      'ساندویچ',
      'کباب',
      'سینما',
      'تئاتر',
      'پارک',
      'هتل',
      'سفر',
      'گردش',
      'تور',
      'اسنپ تریپ',
      'علی بابا',
      'تفریح',
    ],
  },
  {
    category: 'transport',
    keywords: [
      'اسنپ',
      'تپسی',
      'ماکسیم',
      'تاکسی',
      'مترو',
      'اتوبوس',
      'پمپ بنزین',
      'بنزین',
      'سوخت',
      'جایگاه',
      'خودرو',
      'تعمیرگاه',
      'تعویض روغن',
      'پارکینگ',
      'عوارض',
      'آزادراه',
      'بلیت قطار',
      'پرواز',
    ],
  },
  {
    category: 'utilities',
    keywords: [
      'اینترنت',
      'ایرانسل',
      'همراه اول',
      'رایتل',
      'مخابرات',
      'شاتل',
      'آسیاتک',
      'پارس آنلاین',
      'مبین نت',
      'قبض',
      'آب',
      'برق',
      'گاز',
      'تلفن',
      'شارژ سیم',
      'بسته اینترنت',
    ],
  },
  {
    category: 'housing',
    keywords: [
      'اجاره',
      'رهن',
      'شارژ ساختمان',
      'آپارتمان',
      'مسکن',
      'تاسیسات',
      'لوله کشی',
      'سرایدار',
      'ملک',
    ],
  },
  {
    category: 'health',
    keywords: [
      'داروخانه',
      'دارو',
      'پزشک',
      'دکتر',
      'کلینیک',
      'درمانگاه',
      'بیمارستان',
      'آزمایشگاه',
      'دندانپزشک',
      'بیمه درمان',
      'سلامت',
      'عینک',
    ],
  },
  {
    category: 'shopping',
    keywords: [
      'دیجی کالا',
      'دیجیکالا',
      'بانی مد',
      'پوشاک',
      'لباس',
      'کفش',
      'کیف',
      'آرایشی',
      'لوازم خانگی',
      'موبایل',
      'لپ تاپ',
      'فروشگاه',
      'پاساژ',
    ],
  },
  {
    category: 'education',
    keywords: [
      'کتاب',
      'کتابفروشی',
      'آموزش',
      'دوره',
      'کلاس',
      'دانشگاه',
      'شهریه',
      'مدرسه',
      'لوازم تحریر',
      'نشر',
    ],
  },
];

export function suggestExpenseCategory(text: string): ExpenseCategoryKey {
  const normalized = normalizePersianDigits(text).toLowerCase();
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.keywords.some((kw) => normalized.includes(kw))) {
      return entry.category;
    }
  }
  return 'other';
}

export function normalizeExpenseCategoryInput(raw: string): ExpenseCategoryKey {
  const normalized = normalizePersianDigits(raw).trim().toLowerCase();
  if (!normalized) return 'other';
  const directKeys: ExpenseCategoryKey[] = [
    'food',
    'housing',
    'utilities',
    'transport',
    'health',
    'entertainment',
    'shopping',
    'education',
    'other',
  ];
  if (directKeys.includes(normalized as ExpenseCategoryKey)) {
    return normalized as ExpenseCategoryKey;
  }
  if (normalized.includes('خوراک') || normalized.includes('سوپر') || normalized.includes('غذا')) {
    return 'food';
  }
  if (normalized.includes('مسکن') || normalized.includes('اجاره') || normalized.includes('ساختمان')) {
    return 'housing';
  }
  if (normalized.includes('قبض') || normalized.includes('قبوض') || normalized.includes('اینترنت') || normalized.includes('برق')) {
    return 'utilities';
  }
  if (normalized.includes('حمل') || normalized.includes('خودرو') || normalized.includes('تاکسی')) {
    return 'transport';
  }
  if (normalized.includes('درمان') || normalized.includes('سلامت') || normalized.includes('دارو')) {
    return 'health';
  }
  if (normalized.includes('تفریح') || normalized.includes('سفر') || normalized.includes('رستوران')) {
    return 'entertainment';
  }
  if (normalized.includes('پوشاک') || normalized.includes('خرید')) {
    return 'shopping';
  }
  if (normalized.includes('آموزش') || normalized.includes('کتاب')) {
    return 'education';
  }
  return suggestExpenseCategory(normalized);
}

export function parseFlexibleDateToIso(raw: string, fallbackIso: string): string {
  const clean = normalizePersianDigits(raw).trim();
  if (!clean) return fallbackIso;

  // ISO Gregorian YYYY-MM-DD or YYYY/MM/DD where year >= 1900
  const isoMatch = clean.match(/\b(19\d{2}|20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Jalali YYYY/MM/DD or YY/MM/DD (e.g. 1404/02/15 or 04/02/15)
  const jalaliFull = clean.match(/\b(1[34]\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (jalaliFull) {
    const jy = Number(jalaliFull[1]);
    const jm = Number(jalaliFull[2]);
    const jd = Number(jalaliFull[3]);
    if (jy >= 1350 && jy <= 1450 && jm >= 1 && jm <= 12 && jd >= 1 && jd <= 31) {
      try {
        return jalaliToIsoDate(jy, jm, jd);
      } catch {
        return fallbackIso;
      }
    }
  }

  const jalaliShort = clean.match(/(?:^|[^\d])([09]\d)[-/](\d{1,2})[-/](\d{1,2})(?:[^\d]|$)/);
  if (jalaliShort) {
    const shortYear = Number(jalaliShort[1]);
    const jy = shortYear >= 90 ? 1300 + shortYear : 1400 + shortYear;
    const jm = Number(jalaliShort[2]);
    const jd = Number(jalaliShort[3]);
    if (jm >= 1 && jm <= 12 && jd >= 1 && jd <= 31) {
      try {
        return jalaliToIsoDate(jy, jm, jd);
      } catch {
        return fallbackIso;
      }
    }
  }

  return fallbackIso;
}

function matchBankAccount(
  bankAccounts: BankAccount[],
  detectedBank: string | null,
  cardLast4: string | null
): string {
  const active = bankAccounts.filter((a) => a.is_active);
  const pool = active.length > 0 ? active : bankAccounts;
  if (pool.length === 0) return '';

  if (cardLast4) {
    const byLast4 = pool.find((acc) => acc.card_last4 === cardLast4);
    if (byLast4) return String(byLast4.id);
  }

  if (detectedBank) {
    const byBank = pool.find(
      (acc) =>
        acc.bank_name.includes(detectedBank) ||
        acc.title.includes(detectedBank)
    );
    if (byBank) return String(byBank.id);
  }

  const defaultAcc = pool.find((a) => a.is_default) ?? pool[0];
  return defaultAcc ? String(defaultAcc.id) : '';
}

function splitMultiSms(rawText: string): string[] {
  const normalized = normalizePersianDigits(rawText).trim();
  if (!normalized) return [];

  // First split on explicit separators or double newlines
  const coarseBlocks = normalized
    .split(/\n\s*(?:[-=_*]{3,}\s*\n|\n+)/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (coarseBlocks.length > 1) {
    return coarseBlocks;
  }

  // If user pasted multiple single-line/adjacent SMS without blank lines,
  // detect repeating bank SMS starters when multiple amount lines exist
  const lines = normalized.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const amountLineCount = lines.filter((l) =>
    /(مبلغ|برداشت|خرید|انتقال|پرداخت)/.test(l)
  ).length;
  if (amountLineCount <= 1) {
    return [normalized];
  }

  const chunks: string[] = [];
  let current: string[] = [];
  for (const line of lines) {
    const looksLikeNewHeader =
      current.length >= 2 &&
      (/^(بانک|بلوبانک|کارت|حساب|خرید|برداشت|انتقال)/.test(line) ||
        KNOWN_BANKS.some((b) => line.startsWith(`بانک ${b}`) || line.startsWith(b)));
    if (looksLikeNewHeader) {
      chunks.push(current.join('\n'));
      current = [line];
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) {
    chunks.push(current.join('\n'));
  }

  return chunks.length > 0 ? chunks : [normalized];
}

function extractAmountFromSms(block: string): {
  rawAmount: number;
  currency: 'IRR' | 'IRT' | null;
} {
  const lines = block
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Exclude balance lines ("مانده", "موجودی", "باقیمانده")
  const nonBalanceLines = lines.filter(
    (line) => !/(مانده|موجودی|باقیمانده|قابل برداشت)/.test(line)
  );
  const candidateLines = nonBalanceLines.length > 0 ? nonBalanceLines : lines;

  // 1. Prioritize lines containing transaction amount keywords
  const priorityPatterns = [
    /(?:مبلغ|برداشت|خرید|پرداخت|انتقال|کسر)\s*[:：]?\s*([+-]?\d[\d,٬.]{2,})[-−]?\s*(ریال|تومان|تومن|irr|irt)?/i,
    /([+-]?\d[\d,٬.]{2,})[-−]?\s*(ریال|تومان|تومن|irr|irt)/i,
  ];

  for (const line of candidateLines) {
    if (/(مانده|موجودی|باقیمانده)/.test(line)) continue;
    for (const pattern of priorityPatterns) {
      const m = line.match(pattern);
      if (m && m[1]) {
        const digitsOnly = m[1].replace(/[^\d]/g, '');
        const num = Number(digitsOnly);
        if (Number.isFinite(num) && num > 0) {
          const unitRaw = (m[2] ?? '').toLowerCase();
          const currency: 'IRR' | 'IRT' | null =
            unitRaw.includes('تومان') || unitRaw.includes('تومن') || unitRaw === 'irt'
              ? 'IRT'
              : unitRaw.includes('ریال') || unitRaw === 'irr'
              ? 'IRR'
              : null;
          return { rawAmount: num, currency };
        }
      }
    }
  }

  // 2. Fallback: look for a line with a number containing thousand separators
  for (const line of candidateLines) {
    if (/(مانده|موجودی|شماره کارت|کارت|حساب|پیگیری|ارجاع)/.test(line)) continue;
    const m = line.match(/(\d{1,3}(?:[,٬]\d{3})+|\d{4,12})/);
    if (m && m[1]) {
      const num = Number(m[1].replace(/[^\d]/g, ''));
      if (Number.isFinite(num) && num >= 100) {
        return { rawAmount: num, currency: null };
      }
    }
  }

  return { rawAmount: 0, currency: null };
}

function extractTitleFromSms(block: string, detectedBank: string | null): string {
  const lines = block
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Look for explicit merchant/description keys
  for (const line of lines) {
    const m = line.match(/(?:پذیرنده|فروشگاه|بابت|شرح|مقصد|دریافت‌کننده|به نام)\s*[:：]?\s*(.+)$/);
    if (m && m[1]) {
      const cleaned = m[1].replace(/\d{2}:\d{2}(:\d{2})?/, '').trim();
      if (cleaned.length >= 2) {
        return cleaned.slice(0, 80);
      }
    }
  }

  if (/(کارت به کارت|کارت‌به‌کارت|انتقال وجه|ساتنا|پایا)/.test(block)) {
    return detectedBank ? `انتقال / کارت‌به‌کارت (${detectedBank})` : 'انتقال وجه بانکی';
  }
  if (/(خرید اینترنتی|پرداخت اینترنتی|درگاه)/.test(block)) {
    return detectedBank ? `خرید اینترنتی (${detectedBank})` : 'خرید اینترنتی';
  }
  if (/(خرید از پایانه|پایانه فروش|پوز|خرید با کارت|خرید)/.test(block)) {
    return detectedBank ? `خرید کارتی (${detectedBank})` : 'خرید با کارت بانکی';
  }
  if (/(قبض|شارژ)/.test(block)) {
    return 'پرداخت قبض / شارژ';
  }
  if (/(برداشت)/.test(block)) {
    return detectedBank ? `برداشت از حساب ${detectedBank}` : 'برداشت بانکی';
  }

  return detectedBank ? `تراکنش بانکی (${detectedBank})` : 'هزینه ثبت‌شده از پیامک';
}

export function parseBankSmsText(
  rawText: string,
  bankAccounts: BankAccount[]
): ParsedExpenseDraft[] {
  const todayIso = getTehranIsoDate();
  const blocks = splitMultiSms(rawText);

  return blocks
    .map((block, index) => {
      const normalized = normalizePersianDigits(block);
      const { rawAmount, currency } = extractAmountFromSms(normalized);
      // Iranian bank SMSes default to Rials unless "تومان" is explicitly stated
      const isRial = currency === 'IRR' || (currency === null && rawAmount >= 1000);
      const amountIrt =
        rawAmount > 0 ? Math.max(1, Math.round(isRial ? rawAmount / 10 : rawAmount)) : 0;

      const detectedBank =
        KNOWN_BANKS.find((bank) => normalized.includes(bank)) ?? null;

      let detectedCardLast4: string | null = null;
      const cardMatch =
        normalized.match(/(?:کارت|حساب)?\s*(?:\d{4}[-*\s]+){1,3}[*x×]{2,8}[-*\s]*(\d{4})/i) ??
        normalized.match(/(?:کارت|شماره کارت|حساب)\s*[:：]?\s*[*.\-\s]*(\d{4})\b/);
      if (cardMatch && cardMatch[1]) {
        detectedCardLast4 = cardMatch[1];
      }

      const expenseDate = parseFlexibleDateToIso(normalized, todayIso);
      const title = extractTitleFromSms(normalized, detectedBank);
      const category = suggestExpenseCategory(`${normalized} ${title}`);
      const accountId = matchBankAccount(
        bankAccounts,
        detectedBank,
        detectedCardLast4
      );

      const hasDepositWord = /(واریز|بستانکار|افزایش موجودی)/.test(normalized);
      const hasDebitWord = /(برداشت|خرید|کسر|بدهکار|پرداخت)/.test(normalized);
      const isDepositWarning = hasDepositWord && !hasDebitWord;

      const compactSnippet = normalized.replace(/\s+/g, ' ').trim().slice(0, 140);

      return {
        id: `sms-${index}-${Math.random().toString(36).slice(2, 8)}`,
        selected: amountIrt > 0 && !isDepositWarning,
        title,
        category,
        amount_irt: amountIrt,
        original_amount_raw: rawAmount,
        detected_currency: currency ?? (isRial ? 'IRR' : 'IRT'),
        expense_date: expenseDate,
        account_id: accountId,
        detected_bank: detectedBank,
        detected_card_last4: detectedCardLast4,
        notes: compactSnippet ? `ثبت از پیامک: ${compactSnippet}` : '',
        is_deposit_warning: isDepositWarning,
        raw_snippet: compactSnippet,
      };
    })
    .filter((item) => item.original_amount_raw > 0 || item.raw_snippet.length > 0);
}

function cellToCleanString(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) {
    if (Number.isNaN(cell.getTime())) return '';
    return cell.toISOString().slice(0, 10);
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

  return rows.filter((r) => r.some((cell) => cell.length > 0));
}

export async function parseExpenseSpreadsheetFile(
  file: File,
  bankAccounts: BankAccount[]
): Promise<{ rows: ParsedExpenseDraft[]; truncated: boolean }> {
  if (file.size > MAX_EXPENSE_IMPORT_BYTES) {
    throw new Error('حجم فایل اکسل نباید بیشتر از ۵ مگابایت باشد.');
  }

  const lowerName = file.name.toLowerCase();
  let matrix: string[][] = [];

  if (lowerName.endsWith('.xlsx')) {
    const rawSheet = await readSheet(file);
    matrix = rawSheet.map((row) => row.map(cellToCleanString));
  } else if (lowerName.endsWith('.csv') || lowerName.endsWith('.txt')) {
    const text = await file.text();
    matrix = parseCsvText(text);
  } else {
    throw new Error('فرمت فایل پشتیبانی نمی‌شود. لطفاً فایل .xlsx یا .csv انتخاب کنید.');
  }

  matrix = matrix.filter((r) => r.some((c) => c.trim().length > 0));
  if (matrix.length < 2) {
    throw new Error('فایل باید شامل ردیف سرستون و حداقل یک ردیف هزینه باشد.');
  }

  const headers = matrix[0].map((h) => normalizePersianDigits(h).toLowerCase().trim());
  const dataRows = matrix.slice(1);
  const truncated = dataRows.length > MAX_EXPENSE_IMPORT_ROWS;
  const boundedRows = dataRows.slice(0, MAX_EXPENSE_IMPORT_ROWS);

  const findCol = (patterns: string[]): number =>
    headers.findIndex((h) => patterns.some((p) => h.includes(p)));

  const titleCol = findCol(['عنوان', 'شرح هزینه', 'شرح', 'title', 'description', 'name']);
  const amountCol = findCol(['مبلغ', 'قیمت', 'هزینه', 'amount', 'price', 'cost']);
  const currencyCol = findCol(['واحد', 'ارز', 'currency', 'unit']);
  const categoryCol = findCol(['دسته', 'دسته‌بندی', 'گروه', 'category']);
  const dateCol = findCol(['تاریخ', 'date']);
  const accountCol = findCol(['حساب', 'کارت', 'بانک', 'account', 'bank']);
  const notesCol = findCol(['توضیح', 'یادداشت', 'note']);

  const amountHeaderIsRial =
    amountCol !== -1 && headers[amountCol].includes('ریال');

  const todayIso = getTehranIsoDate();
  const parsed: ParsedExpenseDraft[] = [];

  for (let i = 0; i < boundedRows.length; i += 1) {
    const row = boundedRows[i];
    const titleRaw =
      titleCol !== -1 ? row[titleCol]?.trim() : row[0]?.trim() ?? '';
    const amountStr =
      amountCol !== -1
        ? row[amountCol] ?? ''
        : row.find((c) => /^\d[\d,٬.\s]+$/.test(normalizePersianDigits(c))) ?? '';
    const digitsOnly = normalizePersianDigits(amountStr).replace(/[^\d]/g, '');
    const rawNum = Number(digitsOnly);

    if (!titleRaw && (!Number.isFinite(rawNum) || rawNum <= 0)) {
      continue;
    }

    const currencyCell =
      currencyCol !== -1
        ? normalizePersianDigits(row[currencyCol] ?? '').toLowerCase()
        : '';
    const isRial =
      currencyCell.includes('ریال') ||
      currencyCell.includes('irr') ||
      (!currencyCell && amountHeaderIsRial);
    const amountIrt =
      Number.isFinite(rawNum) && rawNum > 0
        ? Math.max(1, Math.round(isRial ? rawNum / 10 : rawNum))
        : 0;

    const categoryRaw = categoryCol !== -1 ? row[categoryCol] ?? '' : '';
    const category = categoryRaw
      ? normalizeExpenseCategoryInput(categoryRaw)
      : suggestExpenseCategory(titleRaw);

    const dateRaw = dateCol !== -1 ? row[dateCol] ?? '' : '';
    const expenseDate = parseFlexibleDateToIso(dateRaw, todayIso);

    const accountRaw = accountCol !== -1 ? normalizePersianDigits(row[accountCol] ?? '') : '';
    const last4Match = accountRaw.match(/(\d{4})/);
    const bankMatch = KNOWN_BANKS.find((b) => accountRaw.includes(b)) ?? null;
    const matchedAccountId = matchBankAccount(
      bankAccounts,
      bankMatch ?? (accountRaw || null),
      last4Match ? last4Match[1] : null
    );

    const notes = notesCol !== -1 ? (row[notesCol] ?? '').trim().slice(0, 400) : '';

    parsed.push({
      id: `xl-${i}-${Math.random().toString(36).slice(2, 8)}`,
      selected: amountIrt > 0 && Boolean(titleRaw),
      title: (titleRaw || 'هزینه اکسل').slice(0, 120),
      category,
      amount_irt: amountIrt,
      original_amount_raw: Number.isFinite(rawNum) ? rawNum : 0,
      detected_currency: isRial ? 'IRR' : 'IRT',
      expense_date: expenseDate,
      account_id: matchedAccountId,
      detected_bank: bankMatch,
      detected_card_last4: last4Match ? last4Match[1] : null,
      notes,
      is_deposit_warning: false,
      raw_snippet: row.filter(Boolean).join(' | ').slice(0, 120),
    });
  }

  if (parsed.length === 0) {
    throw new Error('هیچ ردیف هزینه معتبری در فایل یافت نشد.');
  }

  return { rows: parsed, truncated };
}

export async function downloadExpenseTemplateXlsx(): Promise<void> {
  const data: SheetData = [
    [
      { value: 'عنوان هزینه', fontWeight: 'bold' },
      { value: 'مبلغ (تومان)', fontWeight: 'bold' },
      { value: 'دسته‌بندی', fontWeight: 'bold' },
      { value: 'تاریخ شمسی', fontWeight: 'bold' },
      { value: 'حساب بانکی یا ۴ رقم آخر کارت', fontWeight: 'bold' },
      { value: 'توضیحات', fontWeight: 'bold' },
    ],
    [
      { value: 'خرید سوپرمارکت هفتگی', type: String },
      { value: 850000, type: Number },
      { value: 'خوراک و سوپرمارکت', type: String },
      { value: '1404/01/20', type: String },
      { value: 'بلوبانک', type: String },
      { value: 'خرید میوه و لبنیات', type: String },
    ],
    [
      { value: 'شارژ اینترنت خانگی', type: String },
      { value: 320000, type: Number },
      { value: 'قبوض، آب، برق و اینترنت', type: String },
      { value: '1404/01/18', type: String },
      { value: '', type: String },
      { value: 'بسته ۶ ماهه', type: String },
    ],
  ];

  const sheets: Sheet<Blob>[] = [
    {
      data,
      sheet: 'هزینه‌ها',
      rightToLeft: true,
      stickyRowsCount: 1,
      columns: [
        { width: 26 },
        { width: 18 },
        { width: 24 },
        { width: 16 },
        { width: 28 },
        { width: 28 },
      ],
    },
  ];

  const blob = await writeXlsxFile(sheets, {
    fontFamily: 'Tahoma',
    fontSize: 10,
  }).toBlob();

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'hesabyar-expenses-template.xlsx';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
