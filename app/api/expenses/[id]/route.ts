import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { getBankAccountById } from '@/server/accounts-service';
import {
  deleteExpenseRecord,
  getExpensesOverview,
  isValidExpenseCategory,
  updateExpenseRecord,
} from '@/server/expenses-service';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = requireAuth(req);
  if ('errorResponse' in auth) return auth.errorResponse;

  try {
    const { id } = await context.params;
    if (!id || id.length > 80) {
      return NextResponse.json({ error: 'شناسه هزینه نامعتبر است.' }, { status: 400 });
    }

    const body = (await req.json()) as {
      title?: unknown;
      category?: unknown;
      amount_irt?: unknown;
      expense_date?: unknown;
      account_id?: unknown;
      notes?: unknown;
      active_month?: unknown;
    };

    const updates: {
      title?: string;
      category?: Parameters<typeof updateExpenseRecord>[1]['category'];
      amount_irt?: number;
      expense_date?: string;
      account_id?: number | null;
      notes?: string | null;
    } = {};

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 120) {
        return NextResponse.json({ error: 'عنوان هزینه نامعتبر است.' }, { status: 400 });
      }
      updates.title = body.title.trim();
    }

    if (body.category !== undefined) {
      if (!isValidExpenseCategory(body.category)) {
        return NextResponse.json({ error: 'دسته‌بندی هزینه نامعتبر است.' }, { status: 400 });
      }
      updates.category = body.category;
    }

    if (body.amount_irt !== undefined) {
      const amount = Number(body.amount_irt);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000_000) {
        return NextResponse.json({ error: 'مبلغ هزینه نامعتبر است.' }, { status: 400 });
      }
      updates.amount_irt = amount;
    }

    if (body.expense_date !== undefined) {
      if (
        typeof body.expense_date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(body.expense_date.slice(0, 10))
      ) {
        return NextResponse.json({ error: 'تاریخ هزینه نامعتبر است.' }, { status: 400 });
      }
      updates.expense_date = body.expense_date.slice(0, 10);
    }

    if (body.account_id !== undefined) {
      if (body.account_id === null || body.account_id === '') {
        updates.account_id = null;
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
        updates.account_id = parsedAccountId;
      }
    }

    if (body.notes !== undefined) {
      updates.notes = typeof body.notes === 'string' ? body.notes : null;
    }

    const updated = updateExpenseRecord(id, updates);
    if (!updated) {
      return NextResponse.json({ error: 'هزینه مورد نظر یافت نشد.' }, { status: 404 });
    }

    const activeMonth =
      typeof body.active_month === 'string' ? body.active_month : null;
    return NextResponse.json(getExpensesOverview(activeMonth));
  } catch (error) {
    console.error('Expense PATCH error:', error);
    return NextResponse.json(
      { error: 'خطا در ویرایش هزینه' },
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
    if (!id || id.length > 80) {
      return NextResponse.json({ error: 'شناسه هزینه نامعتبر است.' }, { status: 400 });
    }

    const deleted = deleteExpenseRecord(id);
    if (!deleted) {
      return NextResponse.json({ error: 'هزینه مورد نظر یافت نشد.' }, { status: 404 });
    }

    const month = req.nextUrl.searchParams.get('month');
    return NextResponse.json(getExpensesOverview(month));
  } catch (error) {
    console.error('Expense DELETE error:', error);
    return NextResponse.json(
      { error: 'خطا در حذف هزینه' },
      { status: 500 }
    );
  }
}
