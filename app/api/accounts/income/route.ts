import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getTehranIsoDate } from '@/lib/jalali';
import { isValidIncomeCategoryKey } from '@/lib/recurring-utils';
import {
  createManualIncomeDeposit,
  getBankAccountById,
  getBankAccountsOverview,
} from '@/server/accounts-service';
import { getMonthlySalaryOverview } from '@/server/salary-service';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      title?: unknown;
      category?: unknown;
      amount_irt?: unknown;
      income_date?: unknown;
      account_id?: unknown;
      notes?: unknown;
    };

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (!title || title.length > 120) {
      return NextResponse.json(
        { error: 'عنوان واریز یا درآمد را معتبر (حداکثر ۱۲۰ کاراکتر) وارد کنید.' },
        { status: 400 }
      );
    }

    const category = isValidIncomeCategoryKey(body.category)
      ? body.category
      : 'other_income';

    const amount = Number(body.amount_irt);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000_000_000) {
      return NextResponse.json(
        { error: 'مبلغ درآمد باید بزرگ‌تر از صفر و معتبر باشد.' },
        { status: 400 }
      );
    }

    const incomeDate =
      typeof body.income_date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(body.income_date.slice(0, 10))
        ? body.income_date.slice(0, 10)
        : getTehranIsoDate();

    let accountId: number | null = null;
    if (body.account_id !== undefined && body.account_id !== null && body.account_id !== '') {
      const parsedAccountId = Number(body.account_id);
      if (!Number.isInteger(parsedAccountId) || parsedAccountId <= 0) {
        return NextResponse.json(
          { error: 'حساب بانکی انتخاب‌شده نامعتبر است.' },
          { status: 400 }
        );
      }
      const existingAccount = getBankAccountById(parsedAccountId);
      if (!existingAccount) {
        return NextResponse.json(
          { error: 'حساب بانکی انتخاب‌شده یافت نشد.' },
          { status: 404 }
        );
      }
      accountId = parsedAccountId;
    }

    const notes = typeof body.notes === 'string' ? body.notes : null;

    const entry = createManualIncomeDeposit({
      title,
      category,
      amount_irt: Math.round(amount),
      income_date: incomeDate,
      account_id: accountId,
      notes,
    });

    return NextResponse.json(
      {
        entry,
        accounts_overview: getBankAccountsOverview(),
        salary_overview: getMonthlySalaryOverview(),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Manual income POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ثبت واریز و درآمد' },
      { status: 500 }
    );
  }
}
