import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getTehranIsoDate, isoDateToJalali } from '@/lib/jalali';
import { getBankAccountById } from '@/server/accounts-service';
import {
  createRecurringTransaction,
  getRecurringTransactionsOverview,
  isValidCategoryForKind,
  isValidRecurringKind,
  isValidRecurringMode,
  processDueRecurringTransactions,
} from '@/server/recurring-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const rawKind = req.nextUrl.searchParams.get('kind');
    const kindFilter = isValidRecurringKind(rawKind) ? rawKind : null;
    const autoRecordedNow = processDueRecurringTransactions();
    const overview = getRecurringTransactionsOverview(
      kindFilter,
      kindFilter
        ? autoRecordedNow.filter((item) => item.kind === kindFilter)
        : autoRecordedNow
    );
    return NextResponse.json(overview);
  } catch (error) {
    console.error('Recurring GET error:', error);
    return NextResponse.json(
      { error: 'خطا در دریافت لیست موارد تکرارشونده ماهانه' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      kind?: unknown;
      title?: unknown;
      category?: unknown;
      amount_irt?: unknown;
      mode?: unknown;
      jalali_day?: unknown;
      start_date?: unknown;
      is_active?: unknown;
      account_id?: unknown;
      notes?: unknown;
      scope?: unknown;
    };

    if (!isValidRecurringKind(body.kind)) {
      return NextResponse.json(
        { error: 'نوع آیتم تکرارشونده (هزینه یا درآمد) نامعتبر است.' },
        { status: 400 }
      );
    }

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 120) {
      return NextResponse.json(
        { error: 'عنوان را به‌صورت معتبر (حداکثر ۱۲۰ کاراکتر) وارد کنید.' },
        { status: 400 }
      );
    }

    if (!isValidCategoryForKind(body.kind, body.category)) {
      return NextResponse.json(
        { error: 'دسته‌بندی انتخاب‌شده معتبر نیست.' },
        { status: 400 }
      );
    }

    const amount = Number(body.amount_irt);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000) {
      return NextResponse.json(
        { error: 'مبلغ باید بزرگ‌تر از صفر و معتبر باشد.' },
        { status: 400 }
      );
    }

    if (!isValidRecurringMode(body.mode)) {
      return NextResponse.json(
        { error: 'روش اجرا (ثبت خودکار یا یادآوری) نامعتبر است.' },
        { status: 400 }
      );
    }

    const startDate =
      typeof body.start_date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(body.start_date.slice(0, 10))
        ? body.start_date.slice(0, 10)
        : getTehranIsoDate();

    const defaultDay = isoDateToJalali(startDate).jd;
    const rawDay =
      body.jalali_day !== undefined ? Number(body.jalali_day) : defaultDay;
    if (!Number.isInteger(rawDay) || rawDay < 1 || rawDay > 31) {
      return NextResponse.json(
        { error: 'روز سررسید در ماه شمسی باید بین ۱ تا ۳۱ باشد.' },
        { status: 400 }
      );
    }

    let accountId: number | null = null;
    if (body.account_id !== undefined && body.account_id !== null && body.account_id !== '') {
      const parsedAccountId = Number(body.account_id);
      if (!Number.isInteger(parsedAccountId) || parsedAccountId <= 0) {
        return NextResponse.json(
          { error: 'حساب بانکی انتخاب‌شده نامعتبر است.' },
          { status: 400 }
        );
      }
      if (!getBankAccountById(parsedAccountId)) {
        return NextResponse.json(
          { error: 'حساب بانکی انتخاب‌شده یافت نشد.' },
          { status: 404 }
        );
      }
      accountId = parsedAccountId;
    }

    const isActive =
      typeof body.is_active === 'boolean' ? body.is_active : true;
    const notes =
      typeof body.notes === 'string' && body.notes.trim().length > 0
        ? body.notes.trim().slice(0, 400)
        : null;

    const result = createRecurringTransaction({
      kind: body.kind,
      title,
      category: body.category,
      amount_irt: Math.round(amount),
      mode: body.mode,
      jalali_day: rawDay,
      start_date: startDate,
      is_active: isActive,
      account_id: accountId,
      notes,
    });

    const scopeKind = isValidRecurringKind(body.scope) ? body.scope : null;
    const overview = getRecurringTransactionsOverview(
      scopeKind,
      scopeKind
        ? result.autoRecordedNow.filter((item) => item.kind === scopeKind)
        : result.autoRecordedNow
    );

    return NextResponse.json(
      {
        created_id: result.id,
        overview,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Recurring POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ثبت مورد تکرارشونده جدید' },
      { status: 500 }
    );
  }
}
