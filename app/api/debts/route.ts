import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getTehranIsoDate } from '@/lib/jalali';
import { getBankAccountById } from '@/server/accounts-service';
import {
  createPersonalDebt,
  getPersonalDebtsOverview,
  isValidPersonalDebtDirection,
} from '@/server/debts-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    return NextResponse.json(getPersonalDebtsOverview());
  } catch (error) {
    console.error('Personal debts GET error:', error);
    return NextResponse.json(
      { error: 'خطا در دریافت لیست طلب و بدهی‌های شخصی' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      direction?: unknown;
      counterparty?: unknown;
      title?: unknown;
      original_amount_irt?: unknown;
      debt_date?: unknown;
      due_date?: unknown;
      account_id?: unknown;
      notes?: unknown;
    };

    if (!isValidPersonalDebtDirection(body.direction)) {
      return NextResponse.json(
        { error: 'نوع رکورد (طلب یا بدهی) نامعتبر است.' },
        { status: 400 }
      );
    }

    const counterparty =
      typeof body.counterparty === 'string' ? body.counterparty.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const amount = Number(body.original_amount_irt);

    if (!counterparty || counterparty.length > 120) {
      return NextResponse.json(
        { error: 'نام طرف حساب را به‌صورت معتبر (حداکثر ۱۲۰ کاراکتر) وارد کنید.' },
        { status: 400 }
      );
    }
    if (!title || title.length > 120) {
      return NextResponse.json(
        { error: 'موضوع یا بابت قرض را وارد کنید.' },
        { status: 400 }
      );
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000) {
      return NextResponse.json(
        { error: 'مبلغ باید بزرگ‌تر از صفر باشد.' },
        { status: 400 }
      );
    }

    const debtDate =
      typeof body.debt_date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(body.debt_date.slice(0, 10))
        ? body.debt_date.slice(0, 10)
        : getTehranIsoDate();

    const dueDate =
      typeof body.due_date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(body.due_date.slice(0, 10))
        ? body.due_date.slice(0, 10)
        : null;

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

    const overview = createPersonalDebt({
      direction: body.direction,
      counterparty,
      title,
      original_amount_irt: amount,
      debt_date: debtDate,
      due_date: dueDate,
      account_id: accountId,
      notes,
    });

    return NextResponse.json(overview, { status: 201 });
  } catch (error) {
    console.error('Personal debts POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ثبت طلب یا بدهی شخصی' },
      { status: 500 }
    );
  }
}
