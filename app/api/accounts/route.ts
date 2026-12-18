import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  createBankAccount,
  getBankAccountsOverview,
  isValidAccountSourceType,
  isValidBankAccountType,
} from '@/server/accounts-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const rawAccountId = req.nextUrl.searchParams.get('account_id');
    const accountIdNum = rawAccountId ? Number(rawAccountId) : null;
    const accountId =
      accountIdNum !== null && Number.isInteger(accountIdNum) && accountIdNum > 0
        ? accountIdNum
        : null;

    const rawSourceType = req.nextUrl.searchParams.get('source_type');
    const sourceType = isValidAccountSourceType(rawSourceType)
      ? rawSourceType
      : null;

    const rawDirection = req.nextUrl.searchParams.get('direction');
    const direction =
      rawDirection === 'credit' || rawDirection === 'debit' ? rawDirection : null;

    const overview = getBankAccountsOverview({
      accountId,
      sourceType,
      direction,
    });
    return NextResponse.json(overview);
  } catch (error) {
    console.error('Accounts GET error:', error);
    return NextResponse.json(
      { error: 'خطا در دریافت اطلاعات حساب‌های بانکی' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const body = (await req.json()) as {
      title?: unknown;
      bank_name?: unknown;
      account_type?: unknown;
      card_last4?: unknown;
      initial_balance_irt?: unknown;
      color?: unknown;
      is_default?: unknown;
      notes?: unknown;
    };

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const bankName = typeof body.bank_name === 'string' ? body.bank_name.trim() : '';

    if (!title || title.length > 80) {
      return NextResponse.json(
        { error: 'عنوان حساب را به‌صورت معتبر (حداکثر ۸۰ کاراکتر) وارد کنید.' },
        { status: 400 }
      );
    }
    if (!bankName || bankName.length > 80) {
      return NextResponse.json(
        { error: 'نام بانک یا صندوق را به‌صورت معتبر وارد کنید.' },
        { status: 400 }
      );
    }

    const accountType = isValidBankAccountType(body.account_type)
      ? body.account_type
      : 'checking';

    const initialBalance =
      body.initial_balance_irt !== undefined
        ? Number(body.initial_balance_irt)
        : 0;
    if (
      !Number.isFinite(initialBalance) ||
      Math.abs(initialBalance) > 10_000_000_000_000
    ) {
      return NextResponse.json(
        { error: 'موجودی اولیه واردشده نامعتبر است.' },
        { status: 400 }
      );
    }

    const cardLast4 =
      typeof body.card_last4 === 'string' ? body.card_last4.trim() : null;
    const color = typeof body.color === 'string' ? body.color.trim() : undefined;
    const isDefault =
      typeof body.is_default === 'boolean' ? body.is_default : undefined;
    const notes = typeof body.notes === 'string' ? body.notes : null;

    const account = createBankAccount({
      title,
      bank_name: bankName,
      account_type: accountType,
      card_last4: cardLast4,
      initial_balance_irt: Math.round(initialBalance),
      color,
      is_default: isDefault,
      notes,
    });

    const overview = getBankAccountsOverview();
    return NextResponse.json({ account, overview }, { status: 201 });
  } catch (error) {
    console.error('Accounts POST error:', error);
    return NextResponse.json(
      { error: 'خطا در ایجاد حساب بانکی جدید' },
      { status: 500 }
    );
  }
}
