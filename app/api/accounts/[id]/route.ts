import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import {
  adjustBankAccountBalance,
  deleteBankAccount,
  getBankAccountsOverview,
  isValidBankAccountType,
  updateBankAccount,
} from '@/server/accounts-service';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const accountId = Number(id);
    if (!Number.isInteger(accountId) || accountId <= 0) {
      return NextResponse.json({ error: 'شناسه حساب نامعتبر است.' }, { status: 400 });
    }

    const body = (await req.json()) as {
      action?: unknown;
      mode?: unknown;
      amount_irt?: unknown;
      direction?: unknown;
      tx_date?: unknown;
      title?: unknown;
      bank_name?: unknown;
      account_type?: unknown;
      card_last4?: unknown;
      color?: unknown;
      is_default?: unknown;
      is_active?: unknown;
      notes?: unknown;
    };

    if (body.action === 'adjust') {
      const mode = body.mode === 'delta' ? 'delta' : 'set';
      const amount = Number(body.amount_irt);
      if (
        !Number.isFinite(amount) ||
        Math.abs(amount) > 10_000_000_000_000 ||
        (mode === 'delta' && amount <= 0)
      ) {
        return NextResponse.json(
          { error: 'مبلغ اصلاح موجودی نامعتبر است.' },
          { status: 400 }
        );
      }

      const direction = body.direction === 'debit' ? 'debit' : 'credit';
      const title =
        typeof body.title === 'string' && body.title.trim()
          ? body.title.trim()
          : undefined;
      const txDate =
        typeof body.tx_date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(body.tx_date.slice(0, 10))
          ? body.tx_date.slice(0, 10)
          : undefined;
      const notes = typeof body.notes === 'string' ? body.notes : null;

      const updated = adjustBankAccountBalance(accountId, {
        mode,
        amount_irt: Math.round(amount),
        direction,
        title,
        tx_date: txDate,
        notes,
      });

      if (!updated) {
        return NextResponse.json({ error: 'حساب بانکی یافت نشد.' }, { status: 404 });
      }

      return NextResponse.json({
        account: updated,
        overview: getBankAccountsOverview(),
      });
    }

    const updates: Parameters<typeof updateBankAccount>[1] = {};

    if (body.title !== undefined) {
      if (
        typeof body.title !== 'string' ||
        !body.title.trim() ||
        body.title.trim().length > 80
      ) {
        return NextResponse.json({ error: 'عنوان حساب نامعتبر است.' }, { status: 400 });
      }
      updates.title = body.title.trim();
    }

    if (body.bank_name !== undefined) {
      if (
        typeof body.bank_name !== 'string' ||
        !body.bank_name.trim() ||
        body.bank_name.trim().length > 80
      ) {
        return NextResponse.json({ error: 'نام بانک نامعتبر است.' }, { status: 400 });
      }
      updates.bank_name = body.bank_name.trim();
    }

    if (body.account_type !== undefined) {
      if (!isValidBankAccountType(body.account_type)) {
        return NextResponse.json({ error: 'نوع حساب نامعتبر است.' }, { status: 400 });
      }
      updates.account_type = body.account_type;
    }

    if (body.card_last4 !== undefined) {
      updates.card_last4 =
        typeof body.card_last4 === 'string' ? body.card_last4 : null;
    }

    if (body.color !== undefined && typeof body.color === 'string') {
      updates.color = body.color;
    }

    if (body.is_default !== undefined) {
      if (typeof body.is_default !== 'boolean') {
        return NextResponse.json(
          { error: 'مقدار حساب پیش‌فرض نامعتبر است.' },
          { status: 400 }
        );
      }
      updates.is_default = body.is_default;
    }

    if (body.is_active !== undefined) {
      if (typeof body.is_active !== 'boolean') {
        return NextResponse.json(
          { error: 'مقدار وضعیت حساب نامعتبر است.' },
          { status: 400 }
        );
      }
      updates.is_active = body.is_active;
    }

    if (body.notes !== undefined) {
      updates.notes = typeof body.notes === 'string' ? body.notes : null;
    }

    const updated = updateBankAccount(accountId, updates);
    if (!updated) {
      return NextResponse.json({ error: 'حساب بانکی یافت نشد.' }, { status: 404 });
    }

    return NextResponse.json({
      account: updated,
      overview: getBankAccountsOverview(),
    });
  } catch (error) {
    console.error('Account PATCH error:', error);
    return NextResponse.json(
      { error: 'خطا در بروزرسانی حساب بانکی' },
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
    const { id } = await context.params;
    const accountId = Number(id);
    if (!Number.isInteger(accountId) || accountId <= 0) {
      return NextResponse.json({ error: 'شناسه حساب نامعتبر است.' }, { status: 400 });
    }

    const deleted = deleteBankAccount(accountId);
    if (!deleted) {
      return NextResponse.json({ error: 'حساب بانکی یافت نشد.' }, { status: 404 });
    }

    return NextResponse.json({ overview: getBankAccountsOverview() });
  } catch (error) {
    console.error('Account DELETE error:', error);
    return NextResponse.json(
      { error: 'خطا در حذف حساب بانکی' },
      { status: 500 }
    );
  }
}
