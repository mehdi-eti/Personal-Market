import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getTehranIsoDate } from '@/lib/jalali';
import { getBankAccountById } from '@/server/accounts-service';
import {
  deletePersonalDebtPayment,
  recordPersonalDebtPayment,
} from '@/server/debts-service';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { id: rawId } = await context.params;
    const debtId = Number(rawId);
    if (!Number.isInteger(debtId) || debtId <= 0) {
      return NextResponse.json({ error: 'شناسه نامعتبر است.' }, { status: 400 });
    }

    const body = (await req.json()) as {
      amount_irt?: unknown;
      payment_date?: unknown;
      account_id?: unknown;
      notes?: unknown;
    };

    const amount = Number(body.amount_irt);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000) {
      return NextResponse.json(
        { error: 'مبلغ پرداخت جزئی باید بزرگ‌تر از صفر باشد.' },
        { status: 400 }
      );
    }

    const paymentDate =
      typeof body.payment_date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(body.payment_date.slice(0, 10))
        ? body.payment_date.slice(0, 10)
        : getTehranIsoDate();

    let accountId: number | null = null;
    if (
      body.account_id !== undefined &&
      body.account_id !== null &&
      body.account_id !== ''
    ) {
      const parsedAcc = Number(body.account_id);
      if (!Number.isInteger(parsedAcc) || parsedAcc <= 0) {
        return NextResponse.json(
          { error: 'حساب بانکی انتخاب‌شده نامعتبر است.' },
          { status: 400 }
        );
      }
      if (!getBankAccountById(parsedAcc)) {
        return NextResponse.json(
          { error: 'حساب بانکی انتخاب‌شده یافت نشد.' },
          { status: 404 }
        );
      }
      accountId = parsedAcc;
    }

    const notes = typeof body.notes === 'string' ? body.notes : null;

    const result = recordPersonalDebtPayment(debtId, {
      amount_irt: amount,
      payment_date: paymentDate,
      account_id: accountId,
      notes,
    });

    if ('error' in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(result.overview, { status: 201 });
  } catch (error) {
    console.error('Personal debt payment POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ثبت پرداخت جزئی' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { id: rawId } = await context.params;
    const debtId = Number(rawId);
    const paymentId = Number(req.nextUrl.searchParams.get('paymentId'));

    if (
      !Number.isInteger(debtId) ||
      debtId <= 0 ||
      !Number.isInteger(paymentId) ||
      paymentId <= 0
    ) {
      return NextResponse.json({ error: 'شناسه نامعتبر است.' }, { status: 400 });
    }

    const result = deletePersonalDebtPayment(debtId, paymentId);
    if ('error' in result) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }

    return NextResponse.json(result.overview);
  } catch (error) {
    console.error('Personal debt payment DELETE error:', error);
    return NextResponse.json(
      { error: 'خطا در حذف پرداخت جزئی' },
      { status: 500 }
    );
  }
}
