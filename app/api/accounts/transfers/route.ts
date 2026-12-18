import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getTehranIsoDate } from '@/lib/jalali';
import {
  createBankTransfer,
  getBankAccountsOverview,
} from '@/server/accounts-service';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      from_account_id?: unknown;
      to_account_id?: unknown;
      amount_irt?: unknown;
      fee_irt?: unknown;
      transfer_date?: unknown;
      notes?: unknown;
    };

    const fromId = Number(body.from_account_id);
    const toId = Number(body.to_account_id);
    const amount = Number(body.amount_irt);
    const fee = body.fee_irt !== undefined ? Number(body.fee_irt) : 0;

    if (!Number.isInteger(fromId) || fromId <= 0 || !Number.isInteger(toId) || toId <= 0) {
      return NextResponse.json(
        { error: 'حساب مبدا و مقصد باید به‌درستی انتخاب شوند.' },
        { status: 400 }
      );
    }
    if (fromId === toId) {
      return NextResponse.json(
        { error: 'حساب مبدا و مقصد نمی‌توانند یکسان باشند.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000_000_000) {
      return NextResponse.json(
        { error: 'مبلغ انتقال باید بزرگ‌تر از صفر و معتبر باشد.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(fee) || fee < 0 || fee > 100_000_000_000) {
      return NextResponse.json(
        { error: 'مبلغ کارمزد نامعتبر است.' },
        { status: 400 }
      );
    }

    const transferDate =
      typeof body.transfer_date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(body.transfer_date.slice(0, 10))
        ? body.transfer_date.slice(0, 10)
        : getTehranIsoDate();

    const notes = typeof body.notes === 'string' ? body.notes : null;

    const transfer = createBankTransfer({
      from_account_id: fromId,
      to_account_id: toId,
      amount_irt: Math.round(amount),
      fee_irt: Math.round(fee),
      transfer_date: transferDate,
      notes,
    });

    return NextResponse.json(
      { transfer, overview: getBankAccountsOverview() },
      { status: 201 }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'خطا در ثبت انتقال بین‌حسابی';
    const isClientError =
      message.includes('یافت نشد') ||
      message.includes('یکسان') ||
      message.includes('بزرگ‌تر');
    if (!isClientError) {
      console.error('Bank transfer POST error:', error);
    }
    return NextResponse.json(
      { error: isClientError ? message : 'خطا در ثبت انتقال بین‌حسابی' },
      { status: isClientError ? 400 : 500 }
    );
  }
}
