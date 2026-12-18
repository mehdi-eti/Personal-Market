import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getTehranIsoDate, isoDateToJalali } from '@/lib/jalali';
import {
  creditMonthlySalaryToAccount,
  getBankAccountById,
  getBankAccountsOverview,
} from '@/server/accounts-service';
import {
  formatJalaliMonthKey,
  getMonthlySalaryOverview,
  getStoredSalaryConfig,
  parseJalaliMonthKey,
} from '@/server/salary-service';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      account_id?: unknown;
      month_key?: unknown;
      amount_irt?: unknown;
      title?: unknown;
      tx_date?: unknown;
      notes?: unknown;
    };

    const { config } = getStoredSalaryConfig();
    const rawAccountId =
      body.account_id !== undefined && body.account_id !== null
        ? Number(body.account_id)
        : config.default_account_id ?? 0;

    if (!Number.isInteger(rawAccountId) || rawAccountId <= 0) {
      return NextResponse.json(
        { error: 'لطفاً یک حساب بانکی معتبر برای واریز حقوق انتخاب کنید.' },
        { status: 400 }
      );
    }

    const account = getBankAccountById(rawAccountId);
    if (!account) {
      return NextResponse.json(
        { error: 'حساب بانکی انتخاب‌شده یافت نشد.' },
        { status: 404 }
      );
    }

    const todayIso = getTehranIsoDate();
    const todayJ = isoDateToJalali(todayIso);
    const defaultMonthKey = formatJalaliMonthKey(todayJ.jy, todayJ.jm);

    let monthKey = defaultMonthKey;
    if (typeof body.month_key === 'string' && body.month_key.trim()) {
      const parsed = parseJalaliMonthKey(body.month_key);
      if (!parsed) {
        return NextResponse.json(
          { error: 'فرمت ماه شمسی نامعتبر است.' },
          { status: 400 }
        );
      }
      monthKey = formatJalaliMonthKey(parsed.jy, parsed.jm);
    }

    const amountIrt =
      body.amount_irt !== undefined
        ? Number(body.amount_irt)
        : config.amount_irt;
    if (!Number.isFinite(amountIrt) || amountIrt <= 0 || amountIrt > 10_000_000_000_000) {
      return NextResponse.json(
        { error: 'مبلغ حقوق برای واریز به حساب باید بزرگ‌تر از صفر باشد.' },
        { status: 400 }
      );
    }

    const txDate =
      typeof body.tx_date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(body.tx_date.slice(0, 10))
        ? body.tx_date.slice(0, 10)
        : todayIso;

    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim()
        : config.title;

    const notes = typeof body.notes === 'string' ? body.notes : null;

    const result = creditMonthlySalaryToAccount({
      month_key: monthKey,
      account_id: rawAccountId,
      amount_irt: Math.round(amountIrt),
      title,
      tx_date: txDate,
      notes,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error || 'خطا در واریز حقوق به حساب بانکی' },
        { status: result.alreadyCredited ? 409 : 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      salary_overview: getMonthlySalaryOverview(),
      accounts_overview: getBankAccountsOverview(),
    });
  } catch (error) {
    console.error('Salary credit POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ثبت واریز حقوق به حساب بانکی' },
      { status: 500 }
    );
  }
}
