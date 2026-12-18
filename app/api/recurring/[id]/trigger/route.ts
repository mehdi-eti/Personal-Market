import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getBankAccountById } from '@/server/accounts-service';
import {
  getRecurringTransactionsOverview,
  isValidRecurringKind,
  triggerRecurringOccurrence,
} from '@/server/recurring-service';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return NextResponse.json({ error: 'شناسه نامعتبر است.' }, { status: 400 });
    }

    const body = (await req.json()) as {
      action?: unknown;
      amount_irt?: unknown;
      record_date?: unknown;
      account_id?: unknown;
      notes?: unknown;
      scope?: unknown;
    };

    if (body.action !== 'record' && body.action !== 'skip') {
      return NextResponse.json(
        { error: 'عملیات درخواستی معتبر نیست.' },
        { status: 400 }
      );
    }

    let amountOverride: number | undefined;
    if (body.amount_irt !== undefined) {
      const parsed = Number(body.amount_irt);
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 1_000_000_000_000) {
        return NextResponse.json(
          { error: 'مبلغ واردشده معتبر نیست.' },
          { status: 400 }
        );
      }
      amountOverride = Math.round(parsed);
    }

    let recordDate: string | undefined;
    if (body.record_date !== undefined) {
      if (
        typeof body.record_date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(body.record_date.slice(0, 10))
      ) {
        return NextResponse.json(
          { error: 'تاریخ ثبت نامعتبر است.' },
          { status: 400 }
        );
      }
      recordDate = body.record_date.slice(0, 10);
    }

    const notes =
      body.notes !== undefined
        ? typeof body.notes === 'string'
          ? body.notes.trim().slice(0, 400)
          : null
        : undefined;

    let accountIdOverride: number | null | undefined;
    if (body.account_id !== undefined) {
      if (body.account_id === null || body.account_id === '') {
        accountIdOverride = null;
      } else {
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
        accountIdOverride = parsedAccountId;
      }
    }

    const result = triggerRecurringOccurrence(numericId, {
      action: body.action,
      amount_irt: amountOverride,
      record_date: recordDate,
      account_id: accountIdOverride,
      notes,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || 'خطا در اجرای عملیات تکرارشونده' },
        { status: 404 }
      );
    }

    const scopeKind = isValidRecurringKind(body.scope) ? body.scope : null;
    const overview = getRecurringTransactionsOverview(scopeKind);

    return NextResponse.json({
      result,
      overview,
    });
  } catch (error) {
    console.error('Recurring trigger POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ثبت یا رد کردن نوبت تکرارشونده' },
      { status: 500 }
    );
  }
}
