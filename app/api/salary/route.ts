import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getBankAccountById } from '@/server/accounts-service';
import { processDueRecurringTransactions } from '@/server/recurring-service';
import {
  clearMonthlySalaryConfig,
  getDefaultEffectiveFromIso,
  getMonthlySalaryOverview,
  saveMonthlySalaryConfig,
} from '@/server/salary-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    processDueRecurringTransactions();
    return NextResponse.json(getMonthlySalaryOverview());
  } catch (error) {
    console.error('Salary GET error:', error);
    return NextResponse.json(
      { error: 'خطا در دریافت اطلاعات حقوق ماهانه' },
      { status: 500 }
    );
  }
}

async function handleUpsert(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      title?: unknown;
      amount_irt?: unknown;
      pay_day?: unknown;
      effective_from?: unknown;
      is_active?: unknown;
      default_account_id?: unknown;
      notes?: unknown;
    };

    const amountIrt = Number(body.amount_irt);
    if (!Number.isFinite(amountIrt) || amountIrt < 0) {
      return NextResponse.json(
        { error: 'مبلغ حقوق ماهانه باید عددی غیرمنفی و معتبر باشد.' },
        { status: 400 }
      );
    }

    const payDayRaw = body.pay_day === undefined ? 1 : Number(body.pay_day);
    if (!Number.isInteger(payDayRaw) || payDayRaw < 1 || payDayRaw > 31) {
      return NextResponse.json(
        { error: 'روز واریز ماهانه باید بین ۱ تا ۳۱ باشد.' },
        { status: 400 }
      );
    }

    const effectiveFrom =
      typeof body.effective_from === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(body.effective_from)
        ? body.effective_from
        : getDefaultEffectiveFromIso();

    const title =
      typeof body.title === 'string' && body.title.trim().length > 0
        ? body.title.trim().slice(0, 80)
        : 'حقوق ثابت ماهانه';

    const isActive =
      typeof body.is_active === 'boolean' ? body.is_active : true;

    let defaultAccountId: number | null = null;
    if (
      body.default_account_id !== undefined &&
      body.default_account_id !== null &&
      body.default_account_id !== ''
    ) {
      const parsedAccountId = Number(body.default_account_id);
      if (!Number.isInteger(parsedAccountId) || parsedAccountId <= 0) {
        return NextResponse.json(
          { error: 'حساب بانکی پیش‌فرض حقوق نامعتبر است.' },
          { status: 400 }
        );
      }
      if (!getBankAccountById(parsedAccountId)) {
        return NextResponse.json(
          { error: 'حساب بانکی انتخاب‌شده یافت نشد.' },
          { status: 404 }
        );
      }
      defaultAccountId = parsedAccountId;
    }

    const notes =
      typeof body.notes === 'string' && body.notes.trim().length > 0
        ? body.notes.trim().slice(0, 500)
        : null;

    saveMonthlySalaryConfig({
      title,
      amount_irt: Math.round(amountIrt),
      pay_day: payDayRaw,
      effective_from: effectiveFrom,
      is_active: isActive,
      default_account_id: defaultAccountId,
      notes,
    });

    return NextResponse.json(getMonthlySalaryOverview());
  } catch (error) {
    console.error('Salary upsert error:', error);
    return NextResponse.json(
      { error: 'خطا در ذخیره‌سازی اطلاعات حقوق ماهانه' },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  return handleUpsert(req);
}

export async function POST(req: NextRequest) {
  return handleUpsert(req);
}

export async function DELETE(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;
  try {
    clearMonthlySalaryConfig();
    return NextResponse.json(getMonthlySalaryOverview());
  } catch (error) {
    console.error('Salary DELETE error:', error);
    return NextResponse.json(
      { error: 'خطا در حذف تنظیمات حقوق ماهانه' },
      { status: 500 }
    );
  }
}
